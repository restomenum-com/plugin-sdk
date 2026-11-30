// POST /plugin-api/tables/update-payments — Masanın ödeme satırlarını yaz (varsayılan FULL REPLACE; masayı KAPATMAZ). Scope: orders:write.
// SDK: client.tables.updatePayments(body) -> { tableId, paid, replayed? }.
// Gövde (gerçek, bkz. docs/api/tables-update-payments; packets/update-payments ile birebir):
//   { tableId(zorunlu, açık masa doc id), mode?("replace"|"append"), payments[]{ price, id, title?, isDiscount?, lineId?, metadata? } }
// ── mode: "replace" | "append" — ödeme YAZMA MODU (ops., varsayılan "replace") ─────────────────────
// 🧪 "append" YALNIZ SANDBOX'ta vardır — PRODUCTION'da YOK ve prod'a alınması PLANLANMIYOR (ürün
//    kararı); geçici bir bekleyiş değil, kalıcı durum. Sandbox'ta gerçek HTTP çağrılarıyla uçtan uca
//    doğrulandı: paket ucu 18/18, masa ucu sandbox.plugins.restomenum.app 9/9. ⛔ Prod duyurusuna kadar canlı entegrasyonda `mode`
//    alanını GÖNDERME: prod'da istek KOMPLE 400 olur → { success:false, status:400,
//    message:"\"mode\" is not allowed" } (şema bilinmeyen anahtarı reddeder), eski davranışa DÜŞMEZ.
// "replace" (VARSAYILAN): gönderilen liste hesabın TÜM ödemeleridir. mode göndermeyen çağıranın
//    davranışı BİT-BİT AYNI — alan bir EKLEMEdir, kırıcı değil.
// "append": satırlar mevcutların ÜZERİNE eklenir, mevcutlara DOKUNULMAZ. Neden var: POS terminali
//    eklentisi "kendi satırımı gönderdim" derken full-replace ile aynı hesaptaki nakit tahsilatı,
//    ikinci kartı ve indirim satırlarını SİLİYOR ve paid düşüyordu.
//    ⚠️ lineId ZORUNLU — keyfi değil, TEKRAR GÖNDERİM KALKANI: kimliksiz satıra platform her çağrıda
//      FARKLI kimlik üretir → ağ hatasındaki retry ikinci satır olur = ÇİFT TAHSİLAT. Retry'de AYNI
//      lineId'yi gönder; yanıt replayed:true dönerse yazma YAPILMADI, doküman değişmedi, OLAY YAYILMADI.
//    Mevcut satırları tekrar gönderme: kısmi tekrar (bir kısmı yazılı, bir kısmı yeni) toptan reddedilir.
//    paid BİRLEŞİM üzerinden hesaplanır; paid <= total kapısı aynen geçerli; KAPAMA YOK değişmedi.
//    ⚠️ lineId GÜÇLÜ olmalı: >=8 karakter ve saf rakam DEĞİL. Grandfather affı ekleme modunda İŞLEMEZ —
//      af yalnız dokümanda ZATEN VAR OLAN kimlikleri bağışlar, ekleme modundaki yeni satırın kimliği ise
//      tanım gereği dokümanda yoktur. Kalıp: sabit önek + uuid (pay-01H9XYZ…).
//    İKİ TAVAN: istek başına <=20 satır (şema, HER İKİ modda; replace bu yüzden dokümanı fiilen 20'ye
//      indirir) + ekleme modunda birleşim (mevcut + gönderilen) <=100.
//      ⚠️ Çekirdek/personel akışları (kasiyerin tek tek ödeme alması) bu uçlardan GEÇMEZ ve dokümanı
//      20'nin üstüne çıkarabilir → böyle bir hesaba replace çağırmak 20 üstündeki satırları siler.
//    Hatalar (400): append_requires_line_id · append_requires_payment_line · append_partial_duplicate ·
//      append_replay_amount_mismatch · append_replay_method_mismatch · too_many_payment_lines (birleşim > 100).
//    Webhook: ekleme modu changed:"payment_added" yayar, replace modu "payment_updated".
// Normal satır: id tenant'ın gerçek ödeme yöntemi OLMALI (title/cash/noreport kayıttan türetilir). İndirim (isDiscount:true): serbest id, title ZORUNLU.
// ⚠️ Satır opsiyonel `lineId` + `metadata` taşıyabilir:
//    lineId = KARARLI SATIR KİMLİĞİ — full-replace'te kimliği korumanın tek yolu (TSE/fiş zinciri).
//      Biçim 8..64 (SAF RAKAM REDDEDİLİR — "00000001" sekiz karakterdir ama ayırt etmez),
//      alfanümerik başlar, "A-Z a-z 0-9 . _ : -"; `kuver`/`new` REZERVE (400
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
