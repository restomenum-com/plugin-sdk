// table.close — Masa (dine-in) hesabı kapatılmadan ÖNCE sorulan senkron gate. Scope: hooks:table.close.
// Gövde (GERÇEK): { type:"hook", event:"table.close", stage:"before", tenantId, target:{type:"table",id},
//   data?(includeData:true ise KAPANIŞ-ANI snapshot'ı — SDK TableCloseData):
//     { tableId, tableName, docNo, desing, location, personCount,
//       currency("TRY"), amountExponent(2),                     ← özet uçlarında YOK, gate'te VAR
//       orders:[{ id, title, quantity, lineTotalDecimal, vatRate, amounts:{ base, options, extra, discount,
//                 timer, gross, net, vat, perVat? }, … }],
//       payments:[{ methodId, title, amount, isDiscount }],     ← tables/get DE döner (orada + cash)
//       total, paid, totalDiscount },
//   SATIR ALANLARI (okuma uçlarıyla AYNI modelden üretilir):
//     data.type = MASA'da daima "dine_in" · orders[].lineId/metadata · payments[].lineId/metadata
//     metadata = YAZAR DAMGALI [{ key, value, by }] DİZİSİ (düz map DEĞİL) → kendi öğelerini `by` ile
//        AYIKLA. Görünürlük her kanalda aynı: orders:read YETERLİ, müşteri-PII rızası GEREKMEZ ve alan
//        gate gövdesinden SİLİNMEZ (note/paymentNote/reason ise rıza kapısında kalır).
//        payments[].lineId ≠ methodId; eski/panel satırlarında null.
//   reopenedFrom?: GERİ AÇILMIŞ satışın yeniden kapanışıysa önceki kapanışa bağ ({ saleId, docNo,
//     closedAt } — *.reopened olayındakiyle AYNI şekil). ⚠️ GARANTİ EDİLMEZ: savunmacı oku — VARSA
//     yerine geçen fişe atıf bas ("<docNo> nolu belge yerine"), YOKSA hiçbir şey değiştirme
//     (yokluğu "geri açılma yok" SAYMA; kesin zincir *.reopened olayındadır).
//   formData?(ui.kind form/iframe ise), actor, timeoutMs(manifest'ten; table.close varsayılanı 10000),
//   sequence?/sequenceScope? (YALNIZ *.close gate'lerinde; zarftakiyle AYNI sözleşme),
//   occurredAt, hookId }
//
// SIRA BİLGİSİ GATE'TE DE VAR: aynı satış hattının hangi neslinde olduğunu burada da bilirsin.
//   ⚠️ Hook kapanıştan ÖNCE çalışır ve kapanışın kendisi bir mutasyondur → aynı kapanışın ZARFINDAKİ
//   numara buradakinden BÜYÜK olabilir (ikisi AYNI scope'ta). Alanlar OPSİYONELDİR: sayaç çözülemezse
//   HİÇ KONMAZ (null da gelmez) → karşılaştırmayı o çağrı için ATLA.
// Yanıt: { decision:"allow"|"deny", message? } — deny ⇒ kapatma DURUR, message personele gösterilir.
//
// receiptExtras: allow ile birlikte dönen öğeler kapanış yazılmadan ÖNCE adisyona işlenir
// ve FİŞE basılabilir hale gelir → mali belge kestiysen ikinci bir API çağrısı YAPMA, aynı yanıtta ver.
// Sahiplik: `tse.*` yalnız capability:fiscal.de:provide olan eklentide yazılır (yoksa SESSİZCE düşer,
// verified işareti almaz). Yalnız allow'da yazılır; bir key bir kez yazılır (üzerine yazılmaz).
import { gateResponse, receiptExtra, RECEIPT_EXTRA_LIMITS, vatBreakdown } from '@restomenum/plugin-sdk';

export async function onTableClose(hook, ctx = {}) {
  const tableId = hook.target?.id;
  ctx.log?.(`gate table.close: masa=${tableId} actor=${hook.actor?.userId} bütçe=${hook.timeoutMs ?? 5000}ms`);

  // Sıra bilgisi (opsiyonel) — hangi nesli imzaladığını defterine yaz; sonra gelen zarfla
  // eşleştirirken AYNI scope içinde karşılaştır (numara eşit değil, BÜYÜK olabilir).
  if (hook.sequenceScope && typeof hook.sequence === 'number') {
    ctx.log?.(`  hat=${hook.sequenceScope} nesil=${hook.sequence} (kapanış zarfı DAHA BÜYÜK numara taşıyabilir)`);
  }

  // Kararı timeoutMs İÇİNDE ver (aşarsan yanıtın değerlendirilmez, failMode uygulanır).
  // Dolu hesap lazımsa manifest'te includeData:true aç → hook.data. Ödeme kırılımı okuma ucunda DA var
  // (tables/get · packets/get), fark ZAMANLAMA: masa kapanınca tables/get 404 döner → kapanış-anı
  // görüntüsünü karar anında yalnız buradan alabilirsin (kaybolan-kaynak yarışı yok).
  const { orders = [], payments = [], total, paid, currency, amountExponent } = hook.data ?? {};
  ctx.log?.(`  satır=${orders.length} ödeme=${payments.length} total=${total} paid=${paid}`);

  // Mali matrah kırılımı: satırların amounts'ından türet (TAMSAYI minor unit → yuvarlama artığı yok).
  // Karışık oranlı satırda amounts.perVat kovaları kullanılır; tek oranlı satırda satırın vatRate'i.
  // null → bir satırın amounts'ı ya da oranı yok: oran TAHMİN ETME, kırılımı kendi kaynağından kur.
  const vat = vatBreakdown(orders);
  ctx.log?.(
    vat
      ? `  kdv kırılımı (${currency ?? '—'}, üs=${amountExponent ?? '—'}): ` +
        vat.map((b) => `%${b.rate}→${b.gross}`).join(' ')
      : '  kdv kırılımı türetilemedi (amounts/vatRate eksik) — oran tahmin edilmez',
  );

  // Nakit/nakit-dışı ayrımını methodId METNİNDEN ÇIKARMA ("29-cash" gibi id'ler tenant'a özeldir).
  // Okuma uçlarında satırın kendisi `cash` bayrağını taşır; gate gövdesinde doğrulanmadı → yoksa
  // payment-methods/list'ten yöntemleri çek ve `cash` ile eşle (scope payment_methods:read).
  //   const methods = await ctx.client.paymentMethods.list();
  //   const isCash = (line) => line.cash ?? methods.find((m) => m.id === line.methodId)?.cash === true;
  // fiscal.de tüketicisiysen (v2) tutar GÖNDERMEZSİN — platform satırları kendi kaydından okur; sen
  // yalnız ödeme kırılımını beyan edersin: payments:[{ methodId, amount }] (CENT). Bkz. api/fiscal/.

  // Gerçek eklentide burada mali belge kesilir (TSE/e-arşiv); bu örnek kesim sonucunu taklit eder.
  const fiscal = await issueFiscalDocument(hook, ctx);

  if (!fiscal.ok) {
    // Belge KESİLMEDİ → deny. receiptExtras GÖNDERME: fiş kesilmediyse o key'ler belgeye girmemeli.
    return gateResponse('deny', { message: 'Ödeme mali cihazla eşlenemedi — tekrar deneyin.' });
  }

  // Belge kesildi → allow + fişe basılacak alanlar. value HER ZAMAN string (gösterim verisi; sayı gönderme).
  return gateResponse('allow', {
    receiptExtras: [
      // QR ölçümde 341–363 karakter → 2000'lik sınır bunun için; platform uzun değeri KIRPMAZ, reddeder.
      receiptExtra('tse.qr', fiscal.qr.slice(0, RECEIPT_EXTRA_LIMITS.valueMaxLength), { type: 'qr' }),
      receiptExtra('tse.txNumber', String(fiscal.txNumber), { label: 'Beleg-Nr' }),
      receiptExtra('tse.signatureCounter', String(fiscal.signatureCounter), { label: 'Sig-Zähler' }),
      receiptExtra('tse.timeStart', String(fiscal.timeStart), { label: 'TSE-Start' }),
      receiptExtra('tse.status', 'signed'),
    ],
  });
}

// — Demo: gerçek TSE/e-arşiv entegrasyonunun yerine geçen sahte kesim —
// Gerçekte: kendi mali cihaz/entegratör istemcin. Sonucu KENDİ tarafında sakla: receiptExtras'ın
// geri okuma ucu YOKTUR (tables/get bu alanları dönmez), yeniden basım/denetim sorgusu senden çekilir.
async function issueFiscalDocument(hook, ctx) {
  ctx.log?.(`  mali belge kesiliyor (hookId=${hook.hookId})…`);
  return {
    ok: true,
    qr: 'V0;KassenSN;Kassenbeleg-V1;…',
    txNumber: 366,
    signatureCounter: 774,
    timeStart: 1785438065,
  };
}
