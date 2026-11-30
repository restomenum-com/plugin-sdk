// POST /plugin-api/packets/create — Yeni paket/delivery siparişi oluştur. Scope: orders:write.
// SDK: client.packets.create(body) -> { packetId, docNo, docNoDate, businessDate }  (koddan teyitli)
// ⚠️ Alan adı packetId — SDK tipi bir dönem `uuid` diyordu, YANLIŞTI (iç modelde uuid, dış sözleşmede packetId).
// Gövde (gerçek, bkz. docs/api/packets-create):
//   { customer:{ id, name, address, region?, addressDescription?, phone?, call? },  // id/name/address ZORUNLU
//     cart:[ { product(ürün id ≤128), quantity(0.001..9999), options?(≤50 seçenek: { id } | { title } | "ad"; FİYAT BEYAN EDİLEMEZ),
//             discount?(≥0), note?(≤500), taxRate?(0-100), lineId?, metadata? } ], // 1..200 kalem
// ⚠️ Satır opsiyonel `taxRate` (0-100) taşıyabilir: verilirse ÜRÜNÜN oranını EZER ve satırda
//    DONDURULUR (yerinde tüketim %19 / götürü %7 ayrımı). Geçersiz değer → 400 (sessizce ürüne
//    DÜŞMEZ). fiscal.de KDV kırılımının (amountsPerVatRate) kaynağı budur. Beyan SATIR bazındadır →
//    aynı fişte iki oran gelebilir. HATA SIRASI: ürün yoksa oran kontrolüne bakılmaz
//    ("Product not found: <id>"); birden çok geçersiz oran TEK mesajda listelenir.
//     paymentNote(zorunlu), payments?[<=20]:[{ id, title, price, isDiscount?, lineId?, metadata? }],
//     note?(≤1000), type?('dine_in'|'takeaway'|'delivery'), status?('none'|'Approved'),
//     restaurantDelivery?, idempotencyKey?(≤128, ÖNERİLİR),
//     callbackUrl?(https, webhookUrl ile aynı domain) }
// ⚠️ Satır opsiyonel `lineId` + `metadata` taşıyabilir:
//    lineId = KARARLI SATIR KİMLİĞİ — sipariş satırı sonra bu kimlikle hedeflenir (set-line-quantity /
//      remove-lines) ve kimlik hiç değişmez (TSE/fiş zinciri).
//      Biçim 8..64 (SAF RAKAM REDDEDİLİR — "00000001" sekiz karakterdir ama ayırt etmez),
//      alfanümerik başlar, "A-Z a-z 0-9 . _ : -"; `kuver`/`new` REZERVE (400
//      "Invalid lineId: <id>"); aynı istekte tekrar → 400 "Duplicate lineId: <id>"; İPTAL EDİLMİŞ
//      (void) satırın kimliğini yeniden beyan → 409 "lineId belongs to a cancelled line".
//      Gönderilmeyene platform üretir (ödemelerde "pay-" önekli) ve üretilenler beyan edilenlerle
//      ÇAKIŞMAZ. Karışık sepet serbest: kimliksizler yeni kimlik alır, kimlikliler değişmez.
//      🔑 ÖDEME satırlarında ALTIN KURAL: update-payments tam değiştirir → kimliği HER İSTEKTE yeniden
//      beyan et; beyan edilmeyen ödeme satırı "silinmiş" sayılır ve üzerindeki TÜM metadata (BAŞKA
//      eklentilerinki dahil) onunla gider. Kimliği kendi kaydından türet (kiosk-<sessionId>-<lineNo>)
//      ve KENDİ TARAFINDA SAKLA.
//    metadata = OPAK korelasyon alanı (platform yorumlamaz, okumada döner). ŞEKİL BİR DİZİDİR:
//      yazmada [{ key, value }], okumada [{ key, value, by }] — DÜZ MAP GÖNDERME, geriye uyum YOK
//      → 400 "metadata must be an array of {key, value}". `by` yazar damgasını PLATFORM basar
//      (gönderirsen yok sayılır): farklı yazarlar aynı anahtarı kullanabilir, aynı yazar bir
//      anahtarı iki kez yazamaz (400); yalnız KENDİ öğelerini değiştirebilirsin ve okumada
//      kendininkini `by` ile AYIKLA. key: alfanümerik başlar, A-Za-z0-9_-, ≤64. value:
//      string | sonlu number | boolean (iç içe obje/dizi/null → 400
//      "Invalid metadata: <ürün|payments[i]>: <sebep>"). ÜÇ BÜTÇE: yazar başına ≤10 öğe/satır +
//      value ≤256; istek başına ≤20 KB (sepet ve ödeme AYRI); BELGE GENELİ birleşme sonrası
//      ≤100 KB → 400 "Total metadata size after merge … (yours: X, other plugins: Y)" (aşım karşı
//      taraftaysa kendi payload'ını küçültmek çözmez).
//      ⚠️ PII YAZMA: sözleşme yasağıdır ama platform TARAMA YAPMAZ (yanlış pozitif mali kaydı
//      reddederdi) — sorumluluk sende. Görünürlük: her kanalda orders:read YETERLİ, müşteri-PII
//      rızası GEREKMEZ ve alan push gövdelerinden SİLİNMEZ (note/paymentNote/reason rıza kapısında
//      kalır).
// ⚠️ `type` = SATIŞIN TÜKETİM BİÇİMİ (satış düzeyi, opsiyonel; whitelist dışı değer → 400).
//    Bu bilgi yalnız satışın alındığı yüzeyde doğar — platform TÜRETEMEZ; mali oran (DE %19/%7) ve
//    raporlama buna bakar. Gönderilmezse okumada null ("bilinmiyor") döner. packets/update ile
//    sonradan düzeltilebilir. ⚠️ deliveryType/restaurantDelivery (KİM teslim ediyor) ve fiscal.de
//    sale.type (HANGİ koleksiyon) ile KARIŞTIRMA.
export async function createPacket(client, body) {
  // Fiyatlar OTORİTERdir: satır fiyatı Restomenum ürün kaydından alınır; gövdede fiyat gönderilmez/yok sayılır.
  // idempotencyKey gönder → retry'da çift sipariş yazılmaz (24sa pencere). Ödeme satırı id'leri payment-methods/list'ten gelmeli.
  const created = await client.packets.create(body);
  // Yanıt { packetId, docNo, docNoDate, businessDate } (son üçü null olabilir):
  //   docNo        işletme-günü fiş numarası (number)
  //   docNoDate    numaranın HANGİ SERİDEN/GÜNDEN kesildiği (YYYY-MM-DD)
  //   businessDate satışın HANGİ İŞ GÜNÜNE ait olduğu (YYYY-MM-DD) — ⚠️ AYNI ŞEY DEĞİL; gün sınırı ve
  //                geri-açmada ayrışırlar. ⚠️ businessDate pakete YAZILMAZ → packets/get ile geri
  //                OKUNAMAZ; ihtiyacın varsa BU yanıttan kendi kaydına sakla.
  // Tam detay: client.packets.get(created.packetId).
  return created;
}
