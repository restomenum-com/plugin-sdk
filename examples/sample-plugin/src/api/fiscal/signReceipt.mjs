// POST /plugin-api/capabilities/fiscal.de/invoke — TÜKETİCİ: fişi tenant'ın bağladığı TSE sağlayıcısına
// imzalatır (Almanya KassenSichV). Scope: capability:fiscal.de:consume.
// SDK: client.capabilities.invoke('fiscal.de', input) -> { requestId, status, providerMessageId?, receiptExtras? }
//
// ⚠️ invoice.issue ile KARIŞTIRMA: o e-fatura/e-arşiv BELGESİ keser (GİB, ASENKRON invoice.status event'i).
//    fiscal.de fişi TSE ile İMZALAR — SENKRONDUR: sonuç yanıtta biter, durum event'i YOKTUR
//    (/capabilities/fiscal.de/status → 404; capabilities.reportStatus bu capability'de çağrılmaz).
// ⚠️ TUTAR GÖNDERMEZSİN. KDV ve ödeme kırılımını PLATFORM satış kaydından türetir (satırlar × SATIRIN
//    KDV oranı — sepette taxRate verdiysen o; payments[] + yöntemin `cash` bayrağı → CASH/NON_CASH,
//    indirim satırları tahsilat sayılmaz) ve sağlayıcıya öyle iletir. Gönderirsen sessizce yok sayılır.
//    Neden: mali kayıt POS kaydıyla BİREBİR tutmak zorunda (AO §146a / DSFinV-K) — senin beyanınla
//    POS kaydı ayrışırsa yanlış Zahlart/ciro beyanı doğar. Sen yalnız HANGİ SATIŞ olduğunu söylersin.
// ⚠️ FAIL-CLOSED: oran/ödeme yöntemi çözülemezse, satış satırsız/tahsilatsızsa, indirim ciroyu aşıyorsa
//    ya da Σ KDV ≠ Σ tahsilat ise İMZA ATILMAZ (400 plugin.fiscal.vatUnresolved / paymentUnresolved /
//    saleEmpty / saleUnpaid / amountsInvalid). Storno/iade bu kanaldan imzalanamaz.
import { ApiError } from '@restomenum/plugin-sdk';

export async function signReceipt(client, { sale, docNo, registerId }) {
  // idempotencyKey ZORUNLU: aynı fişin iki kez imzalanması TSE'de mükerrer işlem = mali/yasal sorun.
  // İş-anlamlı ve KARARLI bir key üret (aynı fiş → aynı key); aynı key + FARKLI içerik → 409.
  const input = {
    // ZORUNLU + TİPLİ satış referansı: { type: 'packet'|'table', id }. Sağlayıcı tekleme anahtarını
    // (saleKey) bundan türetir → aynı adisyonun POS kapanışı ikinci Kassenbeleg kesmez (tek Vorgang).
    // Tip öneki (packet:) anahtarı ileride tip eklendiğinde de çarpışmaya kapalı tutar.
    // Platform bu satışın senin tenant'ında var olduğunu doğrular (yoksa 404).
    // ⚠️ type:'table' kullanıyorsan: tableId KALICIDIR (masa kapanıp aynı id ile yeniden açılır) →
    //    sağlayıcı anahtarına oturum ayracı (docNo + iş günü) eklemezse dünkü fişin QR'ı bugüne basılır.
    // id ≤100 + doküman id'si olarak kullanılabilir olmalı ("/", ".", "..", "__x__" yasak).
    sale, // { type: 'packet' | 'table', id } — İKİSİ DE kabul edilir (table için yukarıdaki uyarı)
    // registerId (ops., ≤64, OPAK): kasa/terminal kimliği. Platform YORUMLAMAZ, sağlayıcıya olduğu gibi
    // iletir; sağlayıcı kendi kasa kaydına (DSFinV-K Z_KASSE_ID) eşler. Tanınmayan değer imzayı
    // ENGELLEMEZ (varsayılan kasaya düşer) — tek kasalı kurulumda hiç göndermeyebilirsin.
    // ⚠️ BU DEĞER SENİN BEYANINDIR: platform kasa kimliği TÜRETMEZ. (Zarftaki origin.deviceId
    // sözleşmeden çıktı; "doğrulanmış cihaz kimliğinden kasa atfı" yolu ARTIK YOK.) Personel/cihaz →
    // kasa eşlemesini kendi ayarlarında tut.
    ...(registerId ? { registerId } : {}),
    // Parmak izi receiptType + sale: aynı key + FARKLI satış → 409 idempotencyKeyReused.
    // docNo anahtarda BİLEREK var: geri açılan satış yeniden kapanınca sayaçtan YENİ numara alır →
    // key değişir → yerine geçen belge için YENİ imza istenir (aynı fişin kopyası değil, yeni belge).
    idempotencyKey: `close-${sale.type}-${sale.id}-${docNo}`, // ops değil: ZORUNLU, ≤64
  };

  try {
    const r = await client.capabilities.invoke('fiscal.de', input);
    // status: signed | ausfall | accepted | failed · providerMessageId = Beleg-Nr
    // ⚠️ accepted TERMİNAL DEĞİLDİR: sonuç taşımaz ve aynı key ile yeni çağrı sağlayıcıya TEKRAR gider.
    // Aynı key ile 2. çağrı bir sonuç kaydına düştüyse yanıt idempotentReplay:true ile döner (blok dahil,
    // satış silinmiş olsa bile) — platform RETRY YAPMAZ, tekrar denemek senin sorumluluğun.

    // MALİ BLOK: signed'da dolu, ausfall'da tek öğe (tse.ausfall), failed'da YOK.
    // ⚠️ receiptExtras OLDUĞU GİBİ basılır — tse.qr BYTE-KESİN: kırpma/escape/normalize YASAK.
    // Kırpılmış QR geçerli GÖRÜNÜR ama doğrulanamaz; hiç QR olmamasından kötüdür.
    if (r.status === 'ausfall') {
      // ⚠️ HATA DEĞİL: TSE arızası/erişilemez; işlem GEÇERLİ şekilde arıza modunda tamamlandı.
      // KassenSichV fişe "Ausfall" basılmasını ister → işlemi geri sarma, fişi arıza işaretiyle bastır.
      return { ...r, ausfall: true };
    }
    return r;
  } catch (e) {
    // Sağlayıcı bağlı değilse plugin.fiscal.noProvider (424) — önkoşul eksikliği, HATA DEĞİL: özelliği
    // gizle, RETRY ETME. Timeout (504) belirsiz sonuçtur → AYNI idempotencyKey ile tekrar dene; o da
    // düşerse Ausfall basmadan ÖNCE packets/get ile belgeyi yokla (imza atılmış, yanıt kaybolmuş olabilir).
    if (e instanceof ApiError && e.code === 'plugin.fiscal.noProvider') return null;
    throw e;
  }
}
