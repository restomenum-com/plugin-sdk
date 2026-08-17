// POST /plugin-api/packets/update-orders — Paketin TÜM kalemlerini değiştir (FULL REPLACE). Scope: orders:write.
// SDK: client.packets.updateOrders(body) -> { packetId, total }
// Gövde (gerçek, bkz. docs/api/packets-update-orders):
//   { packetId(ZORUNLU), cart:[ { product(ürün id), quantity(≥0.001), options?({ id } | { title } | "ad"; fiyat beyan edilemez), discount?, note?, taxRate?(0-100), lineId?, metadata? } ] (en az 1) }
// ⚠️ Satır opsiyonel `taxRate` (0-100) taşıyabilir: verilirse ÜRÜNÜN oranını EZER ve satırda
//    DONDURULUR (yerinde tüketim %19 / götürü %7 ayrımı). Geçersiz değer → 400 (sessizce ürüne
//    DÜŞMEZ). fiscal.de KDV kırılımının (amountsPerVatRate) kaynağı budur.
// ⚠️ Satır opsiyonel `lineId` + `metadata` taşıyabilir:
//    lineId = KARARLI SATIR KİMLİĞİ — full-replace'te kimliği korumanın tek yolu (TSE/fiş zinciri).
//      Biçim 1..64, alfanümerik başlar, "A-Z a-z 0-9 . _ : -"; `kuver`/`new` REZERVE (400
//      "Invalid lineId: <id>"); aynı istekte tekrar → 400 "Duplicate lineId: <id>"; İPTAL EDİLMİŞ
//      (void) satırın kimliğini yeniden beyan → 409 "lineId belongs to a cancelled line".
//      Gönderilmeyene platform üretir (ödemelerde "pay-" önekli) ve üretilenler beyan edilenlerle
//      ÇAKIŞMAZ. Karışık sepet serbest: kimliksizler yeni kimlik alır, kimlikliler değişmez.
//      🔑 ALTIN KURAL: kimliği HER İSTEKTE yeniden beyan et. Bu uçlar full-replace olduğu için
//      beyan edilmeyen satır "silinmiş" sayılır ve üzerindeki TÜM metadata (BAŞKA eklentilerinki
//      dahil) onunla gider. İstek reddedilmez — platform yalnız kaybı loglar. Kimliği kendi
//      kaydından türet (kiosk-<sessionId>-<lineNo>) ve KENDİ TARAFINDA SAKLA.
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
export async function updatePacketOrders(client, body) {
  // cart MERGE değil tam değiştirir; total Restomenum ürün fiyatlarından yeniden hesaplanır (gönderilen fiyat yok sayılır).
  // Mevcut paid yeni total'ı aşarsa reddedilir → update-payments ile sıralı çağır (eş zamanlı değil).
  const result = await client.packets.updateOrders(body);
  return result;
}
