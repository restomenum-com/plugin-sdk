// POST /plugin-api/tables/update-payments — Masanın TÜM ödemelerini değiştirir (FULL REPLACE; masayı KAPATMAZ). Scope: orders:write.
// SDK: client.tables.updatePayments(body) -> { tableId, paid }.
// Gövde (gerçek, bkz. docs/api/tables-update-payments; packets/update-payments ile birebir):
//   { tableId(zorunlu, açık masa doc id), payments[]{ price, id, title?, isDiscount?, lineId?, metadata? } }
// Normal satır: id tenant'ın gerçek ödeme yöntemi OLMALI (title/cash/noreport kayıttan türetilir). İndirim (isDiscount:true): serbest id, title ZORUNLU.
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
// ⚠️ payments[].id SATIR KİMLİĞİ DEĞİLDİR — ödeme YÖNTEMİNİN id'sidir (polimorfik). Kalıcı satır
//    kimliği ayrı `lineId` alanıdır; gönderilmese bile her ödeme satırı bir lineId ALIR.
export async function updateTablePayments(client, tableId, payments) {
  // payments masanın TÜM ödemelerini değiştirir (merge değil). Önce payment-methods/list ile geçerli id'leri al.
  const body = { tableId, payments };
  const r = await client.tables.updatePayments(body);
  // Yeni paid total'ı aşarsa 400 (Paid exceeds total). Bilinmeyen yöntem id'si → unknown_payment_method.
  return r;
}
