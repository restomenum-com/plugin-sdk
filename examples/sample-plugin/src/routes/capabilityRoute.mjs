// POST /capability — SAĞLAYICI tarafı: eklentiler-arası yetenek isteği (capability:<id>:provide).
// Platform, tenant'ın bu yeteneğin sağlayıcısı olarak bağladığı eklentinin actionUrl'üne (yoksa webhookUrl'e)
// imzalı `type:"capability"` POST atar. İmza webhook ile AYNI şema → SDK verifyAndParseCapability.
//
// Bu örnek TEK uçtan ÜÇ yeteneği de sağlar (request.capability ile ayrılır) — gerçek bir eklenti genelde
// yalnız bir yeteneği sağlar; buradaki switch, jenerik sağlayıcı desenini gösterir:
//   messaging.send → mesaj kuyruğa al  → 'accepted' (teslim DEĞİL; DLR sonra api/messaging/reportStatus ile)
//   notify.staff   → personele ilet    → 'sent'     (FIRE-AND-FORGET; asenkron durum yok)
//   invoice.issue  → GİB'e fatura kes  → 'issued'   (nihai durum ASENKRON: api/invoice/reportInvoiceStatus)
//   fiscal.de      → fişi TSE'ye imzalat → 'signed' (SENKRON biter; asenkron durum YOK, /status → 404)
//
// ZORUNLU DEDUPE (review kriteri): aynı requestId tekrar gelirse işi (mesaj/bildirim/fatura) YENİDEN YAPMA,
// önceki providerMessageId ile AYNI yanıtı dön. capabilityResponse<Status> her yetenekte kendi durum kümesini alır.
import {
  verifyAndParseCapability, capabilityResponse, fiscalResponse, fiscalSaleKey, receiptExtra,
  isMessageTemplateId, messageTemplateFields,
} from '@restomenum/plugin-sdk';
import { readRawBody, sendJson } from '../lib/http.mjs';

// Yetenek → bu sağlayıcının döndürdüğü senkron BAŞARI durumu (capability spec responseStatuses eksi 'failed').
const SUCCESS_STATUS = {
  'messaging.send': 'accepted', // kuyruğa alındı (accepted ≠ delivered)
  'notify.staff': 'sent',       // personele iletildi (fire-and-forget)
  'invoice.issue': 'issued',    // GİB'e kesildi (nihai paid/void ASENKRON)
  'fiscal.de': 'signed',        // TSE imzaladı (mali blok hazır) — arıza hâli için 'ausfall', aşağı bkz.
};

export function makeCapabilityRoute({ installStore, sentMessageStore }) {
  return async function capabilityRoute(req, res) {
    let rawBody;
    try {
      rawBody = await readRawBody(req, res);
    } catch {
      return; // 413 / transport hatası
    }

    // İmza + şekil doğrulama SDK'da (tenantId + environment → o kurulumun webhookSecret'i).
    const request = await verifyAndParseCapability(rawBody, req.headers['x-restomenum-signature'], {
      getSecret: (tenantId, environment) => installStore.find(tenantId, environment)?.webhookSecret,
    });
    if (!request) return sendJson(res, 401, { error: 'invalid_signature' });

    const successStatus = SUCCESS_STATUS[request.capability];
    if (!successStatus) {
      // Bu eklenti bu yeteneği sağlamıyor (platform normalde yalnız bağlı yeteneği yönlendirir).
      return sendJson(res, 200, capabilityResponse('failed', { error: { code: 'unsupported_capability' } }));
    }

    // İDEMPOTENT DEDUPE (zorunlu): aynı requestId → önceki sonucu dön, işi YENİDEN yapma.
    // ⚠️ fiscal.de'de yanıt MALİ BLOK taşır → replay'i de blokla dönmek ZORUNDA (jenerik
    // capabilityResponse bloğu düşürür; tüketici retry'da QR'sız fiş basardı).
    const seen = sentMessageStore.find(request.requestId);
    if (seen) {
      return sendJson(res, 200, request.capability === 'fiscal.de'
        ? fiscalResponse(seen.status, { providerMessageId: seen.providerMessageId, receiptExtras: seen.receiptExtras })
        : capabilityResponse(seen.status, { providerMessageId: seen.providerMessageId }));
    }

    // fiscal.de: mali blok SENKRON YANITTA döner (gate yolunun muadili) — ayrı ele alınır.
    if (request.capability === 'fiscal.de') {
      return sendJson(res, 200, handleFiscal(request, sentMessageStore));
    }

    // ŞABLON ÖN DOĞRULAMASI (messaging.send): desteklemediğin ya da eksik parametreli bir şablonla
    // İŞ YAPMA — upstream'e gitmeden 'failed' dön. Dedupe'tan SONRA, iş yapmadan ÖNCE çalışır.
    const templateProblem = checkTemplate(request);
    if (templateProblem) {
      return sendJson(res, 200, capabilityResponse('failed', { error: templateProblem }));
    }

    // Demo "işlem": gerçek sağlayıcı burada upstream'e gider (WhatsApp/Twilio / push / GİB entegratörü / TSE).
    // to.customerId OPAK → telefon/VKN için client.customers.get(customerId) (customers:read + PII consent).
    const providerMessageId = `demo_${request.capability.split('.')[0]}_${request.requestId.slice(4, 14)}`;
    try {
      logDemoWork(request);
    } catch (e) {
      // İş hatası → status:'failed' (HTTP 200; transport değil iş sonucu). Tüketici retry edebilir.
      return sendJson(res, 200, capabilityResponse('failed', { error: { code: 'provider_error', message: String(e?.message ?? e) } }));
    }

    sentMessageStore.save(request.requestId, { providerMessageId, status: successStatus });

    // invoice.issue: senkron 'issued' döndük; nihai GİB durumu (paid/void/failed) dakikalar sonra gelince
    //   api/invoice/reportInvoiceStatus.mjs ile ASENKRON raporla → platform istek sahibine invoice.status event'i.
    // messaging.send: 'accepted' döndük; upstream DLR gelince api/messaging/reportStatus.mjs ile raporla.
    // notify.staff: 'sent' terminal (asenkron yok).
    return sendJson(res, 200, capabilityResponse(successStatus, { providerMessageId }));
  };
}

/**
 * fiscal.de sağlayıcı mantığı — mali blok SENKRON YANITTA döner.
 *
 * ⚠️ Jenerik `capabilityResponse()` yalnız { status, providerMessageId, error } kurar → onunla yanıt
 *    üreten sağlayıcı receiptExtras'ı KENDİ ELİNDE DÜŞÜRÜR. fiscal.de'de `fiscalResponse()` kullan.
 * ⚠️ tse.qr BYTE-KESİN taşınır (kırpma/escape/normalize YOK) ve `verified` GÖNDERİLMEZ — platform üretir.
 */
function handleFiscal(request, sentMessageStore) {
  const { amountsPerVatRate = [], amountsPerPaymentType = [], sale, lines, linesOmitted } = request.payload ?? {};

  // SATIR LİSTESİ: DSFinV-K satır ayrıntısı (ARTIKELTEXT vb.) gerekiyorsa buradan
  // okunur; şekli kapanış gövdesindeki orders[] ile BİREBİR aynıdır. ⚠️ YA TAM YA HİÇ: 200 satırı aşan
  // satışta liste HİÇ KONMAZ ve linesOmitted:'too_many_lines' gelir → alanın YOKLUĞUNU "satır yok"
  // SAYMA (eksik fiş imzalarsın); ayrıntı gerekiyorsa tables/get · packets/get ile çek.
  // KDV/tahsilat kırılımı yine amountsPerVatRate/amountsPerPaymentType'tan gelir — satır listesi onların
  // yerine GEÇMEZ, yanlarında durur.
  if (linesOmitted) {
    // Gerçek sağlayıcıda: satır ayrıntısını okuma ucundan tamamla (ya da fişi satırsız basma kararını
    // BİLİNÇLİ ver). Burada yalnız görünür kılıyoruz.
    console.warn(`[fiscal.de] satır listesi verilmedi (${linesOmitted}) — ayrıntı okuma ucundan çekilmeli`);
  }

  // SATIŞ ANAHTARI: tipli referanstan kurulur (`packet:pkt_123`). Elle string birleştirme YOK —
  // tip öneki atlanırsa adı "5" olan masa ile id'si "5" olan paket aynı Vorgang sanılır.
  // Anahtar zorunludur: anahtarsız istek teklenemez, aynı fiş iki kez imzalanabilirdi.
  // ⚠️ `type`'ı da DOĞRULA: yalnız `id`'ye bakmak `{id:'5'}` gibi bozuk bir payload'ı "undefined:5"
  // anahtarına düşürür → farklı bozuk istekler aynı anahtarı paylaşır. Platform bunu zaten reddeder;
  // sağlayıcı yine de kendi kapısını tutar (savunma katmanı).
  // sale.id ≤100 ve doküman id'si olarak kullanılabilir olmalı ("/", ".", "..", "__x__" yasak) —
  // platform bunu zaten 400 plugin.fiscal.saleRequired ile eler; burada savunma katmanı.
  if (!sale || !SALE_TYPES.includes(sale.type) || typeof sale.id !== 'string' || !sale.id || sale.id.length > 100) {
    return fiscalResponse('failed', { error: { code: 'missing_sale' } });
  }
  // ⚠️ 'table' kanalında bu anahtar TEK BAŞINA yetmez: tableId kalıcıdır (masa kapanıp aynı id ile
  //    yeniden açılır) → oturum ayracı gerekir. Gerçek sağlayıcıda: docNo + iş günü ekle.
  //    'packet' kanalında sorun yok (paket id'si işlem-tekil).
  const saleKey = fiscalSaleKey(sale);

  // KDV oranı DSFinV-K tanımlı olmalı — liste dışı oran TAHMİN EDİLMEZ, iş reddi ('failed').
  // (Platform 0–100 arası her oranı taşıyabilir: sepet satırındaki taxRate ürünün oranını ezebiliyor.
  //  DSFinV-K daralması SAĞLAYICININ kuralıdır; error.code sağlayıcıya aittir — platformun
  //  plugin.fiscal.* ailesiyle karıştırma, oradaki invalidVatRates kodu sözleşmeden KALDIRILDI.)
  if (!amountsPerVatRate.every((r) => DSFINVK_VAT_RATES.includes(r.vatRate))) {
    return fiscalResponse('failed', { error: { code: 'unrecognized_vat_rate' } });   // blok TAŞINMAZ
  }
  // SAVUNMA KATMANI: platform Σ KDV == Σ tahsilat dengesini GARANTİ eder (≤2 kuruş artık en büyük KDV
  // kovasına emilir; üzeri imza atılmadan 400 plugin.fiscal.amountsInvalid alır) — yani dengesiz bir
  // istek buraya normalde HİÇ gelmez. Kontrolü yine de tut: kendi kapını başkasının garantisine bırakma.
  const sum = (rows) => rows.reduce((t, r) => t + (r.amount ?? 0), 0);
  if (sum(amountsPerVatRate) !== sum(amountsPerPaymentType)) {
    return fiscalResponse('failed', { error: { code: 'unbalanced_receipt' } });
  }

  // AYNI SATIŞ İKİNCİ KEZ: POS kapanışı da aynı adisyonu imzalatmaya gelirse aynı Beleg dönülür
  // (Rechnungsdoppel — yeni Vorgang doğmaz). requestId dedupe'u YETMEZ: farklı requestId ile gelen
  // ikinci istek aynı saleKey'e düşer. ⚠️ ARIZA DALINDAN ÖNCE: aksi halde TSE düştüğünde imzalanmış
  // bir satışa ikinci (Ausfall damgalı) belge üretilirdi.
  const priorSale = sentMessageStore.find(saleKey);
  if (priorSale) {
    return fiscalResponse(priorSale.status, {
      providerMessageId: priorSale.providerMessageId,
      receiptExtras: priorSale.receiptExtras,
    });
  }

  if (!tseReachable()) {
    // ⚠️ 'failed' DÖNME: TSE arızası işlemi geçersiz kılmaz. KassenSichV fişe "Ausfall" ister;
    // imza sonradan telafi edilir. Blok TEK öğedir. Ausfall da saleKey altında saklanır — aynı
    // satışın ikinci kapanışı yeni bir Ausfall belgesi ÜRETMEZ.
    const fallbackId = `ausfall_${request.requestId.slice(4, 14)}`;
    const ausfallExtras = [receiptExtra('tse.ausfall', 'TSE-Ausfall: Beleg ohne TSE-Signatur')];
    const record = { providerMessageId: fallbackId, status: 'ausfall', receiptExtras: ausfallExtras };
    sentMessageStore.save(request.requestId, record);
    sentMessageStore.save(saleKey, record);
    return fiscalResponse('ausfall', { providerMessageId: fallbackId, receiptExtras: ausfallExtras });
  }

  // Gerçek sağlayıcıda: TSE'ye imzalat → Beleg-Nr + Sig-Zähler + QR. providerMessageId = Beleg-Nr.
  // Kasa (Z_KASSE_ID) atfı consumer.pluginId'den çözülür; bağ yoksa varsayılan kasaya düşülür.
  // ⚠️ MONOTON sayaç: her gerçek imza YENİ numara alır. (Deterministik bir numara üretici,
  // "replay mi yoksa yeniden imza mı" ayrımını testlerde ölçülemez kılardı.)
  const belegNr = String(nextBelegNr());
  const receiptExtras = [
      receiptExtra('tse.qr', demoQr(request.requestId), { type: 'qr' }),
      receiptExtra('tse.txNumber', belegNr, { label: 'Beleg-Nr' }),
      receiptExtra('tse.signatureCounter', '1088', { label: 'Sig-Zähler' }),
      receiptExtra('tse.timeStart', '2026-08-14T15:12:03Z', { label: 'TSE-Start' }),
    receiptExtra('tse.timeEnd', '2026-08-14T15:12:04Z', { label: 'TSE-Ende' }),
  ];
  const record = { providerMessageId: belegNr, status: 'signed', receiptExtras };
  sentMessageStore.save(request.requestId, record);
  sentMessageStore.save(saleKey, record); // saleKey teklemesi (Rechnungsdoppel)
  return fiscalResponse('signed', { providerMessageId: belegNr, receiptExtras });
}

// Demo Beleg-Nr üretici — gerçek sağlayıcıda TSE'nin döndürdüğü tx numarası.
let belegCounter = 400;
function nextBelegNr() {
  return ++belegCounter;
}

// Platformun kabul ettiği satış tipleri (ikisi de geçerli).
const SALE_TYPES = ['packet', 'table'];

// DSFinV-K tanımlı KDV oranları (DE) — bunun dışındaki oran reddedilir.
const DSFINVK_VAT_RATES = [19, 7, 10.7, 5.5, 0];

function demoQr(requestId) {
  return `V0;demo;Kassenbeleg-V1;${requestId}`;
}

/**
 * Bu sağlayıcının KARŞILADIĞI platform şablonları — manifest'teki
 * provides[{ capability:"messaging.send", templates:[…] }] beyanıyla AYNI liste olmalı.
 * (Gerçek sağlayıcıda: her id ↔ kanal-onaylı şablon eşlemesi + dil sürümleri.)
 */
const SUPPORTED_TEMPLATES = ['order.confirmed', 'order.ready', 'order.on_way'];

/**
 * messaging.send şablon ön doğrulaması. Sorun varsa capability hata nesnesi, yoksa null döner.
 * Sözlük DIŞI id'ler (sağlayıcıya özgü) bu örnekte desteklenmez — gerçek sağlayıcı kendi
 * id'lerini burada tanıyabilir (kaçış kapısı).
 */
function checkTemplate(request) {
  if (request.capability !== 'messaging.send') return null;
  const t = request.payload?.template;
  if (!t) return null; // text ile gönderim — şablon doğrulaması yok

  if (!SUPPORTED_TEMPLATES.includes(t.id)) {
    return { code: 'invalid_template', message: `Desteklenmeyen şablon: ${t.id}` };
  }
  // Sözlükteki id için beklenen parametreler SDK'dan gelir → elle liste tutma (drift olmasın).
  const missing = messageTemplateFields(t.id).filter((f) => t.params?.[f] === undefined);
  if (missing.length) {
    return { code: 'invalid_template', message: `Eksik parametre: ${missing.join(', ')}` };
  }
  return null;
}

// Demo günlük — gerçek sağlayıcıda burası upstream çağrısıdır (yan etki). payload capability'ye göre değişir.
function logDemoWork(request) {
  const { capability, tenantId, consumer, payload } = request;
  const base = `capability: ${capability} tenant=${tenantId} consumer=${consumer.pluginId}`;
  if (capability === 'messaging.send') {
    // to TİPLİ BİRLİK: {customerId} | {packetId} (opak). Gerçek sağlayıcı telefonu api/messaging/resolvePhone.mjs
    // (SDK resolveRecipientPhone) ile çözer — kaynağa göre customers.get / packets.get.
    const target = payload.to?.customerId ? `customer:${payload.to.customerId}` : `packet:${payload.to?.packetId}`;

    // ── ŞABLON: sağlayıcı sorumluluğu (MessagingTemplateRef = { id, language?, params? }) ──
    // 1) `id` PLATFORM SÖZLÜĞÜNDEN gelebilir (order.confirmed, order.on_way… — taşınabilir; tenant
    //    sağlayıcı değiştirse de tüketici kodu değişmez) ya da SANA ÖZGÜ serbest bir id olabilir.
    //    Karşıladığın sözlük id'lerini manifest'te beyan et: provides[{capability, templates:[…]}].
    // 2) `language` (BCP-47) VERİLMİŞSE o dilin KANAL-ONAYLI sürümünü seç; verilmemişse tenant dili.
    //    ⚠️ Dili koda SABİTLEME — çok dilli tenant'ta yanlış dil = gönderim hatası.
    // 3) `params` anahtarları sözlükteki `fields` ile eşleşir → messageTemplateFields(id) ile doğrula.
    // 4) Desteklemediğin/eksik parametreli bir id gelirse iş YAPMA (aşağıda templateProblem).
    const t = payload.template;
    const templateInfo = t
      ? `template=${t.id}${isMessageTemplateId(t.id) ? ' (sözlük)' : ' (sağlayıcıya özgü)'} `
        + `lang=${t.language ?? '(tenant varsayılanı)'} params=${Object.keys(t.params ?? {}).join(',') || '—'}`
      : `textLen=${payload.text?.length ?? 0}`;
    console.log(`${base} to=${target} channel=${payload.channel ?? 'auto'} ${templateInfo}`);
    // Gerçek sağlayıcıda burada: (id, language) → kendi kanal-onaylı şablonuna EŞLE ve upstream'e gönder.
  } else if (capability === 'notify.staff') {
    console.log(`${base} to=${payload.to?.userId ? `user:${payload.to.userId}` : `role:${payload.to?.role}`} title="${payload.title}"`);
  } else if (capability === 'invoice.issue') {
    console.log(`${base} to=${payload.to?.customerId ? `customer:${payload.to.customerId}` : 'walk-in'} `
      + `amount=${payload.amount?.total}kr ${payload.amount?.currency ?? 'TRY'} items=${payload.items?.length ?? 0}`);
  }
  // NOT: fiscal.de buraya HİÇ gelmez — yukarıda handleFiscal ile erken dönülür (mali blok, saleKey
  // teklemesi ve ausfall kuralları o yeteneğe özgüdür).
}

// Demo: gerçek sağlayıcıda TSE/bulut imzalayıcıya erişim kontrolü (health/timeout).
function tseReachable() {
  return true;
}
