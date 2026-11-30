// Ortak yazma yanıtı — silme uçları `{ id, deleted }` döner
// (products/categories/payment-methods/ingredients delete). Gerçek yanıttan doğrulandı.
export interface DeleteResult {
  id: string;
  deleted: boolean;
  [extra: string]: unknown;
}

/**
 * Satıra iliştirilen **opak korelasyon alanı** — YAZMA öğesi. Sepet satırı ({@link CartLine}) ve ödeme
 * satırı ({@link PaymentWriteLine}) için AYNI tip. Platform **yorumlamaz**: ne fiyat/vergi hesabına, ne
 * raporlamaya, ne de bir karara girer; saklar ve okuma yanıtında aynen döner. Kullanım: TSE imza
 * referansı, kiosk oturum kimliği, mutfak ekranı etiketi, ödeme terminali izi.
 *
 * ⚠️ **Şekil bir DİZİDİR, düz map DEĞİL.** Sözleşmenin ilk taslağında `{ "tseRef": "TSE-9911" }` düz
 * map'ti; **nihai şekil `{ key, value }` dizisidir** ve geriye uyum **yoktur** — map gönderen istek
 * **400** `metadata must be an array of {key, value}` alır.
 *
 * **Sahiplik:** okuma yanıtında her öğe bir `by` damgası taşır ({@link LineMetadataItem}) ve bu damgayı
 * **platform** basar — istekte gönderirsen **yok sayılır**. Damga sayesinde iki eklenti aynı anahtarı
 * çakışmadan kullanabilir; çağıran **yalnız kendi** öğelerini değiştirir/siler, başka eklentinin
 * öğesine dokunamaz. Ödeme yazma `replace` modunda bile, **aynı `lineId` yeniden beyan edildiği sürece**
 * diğer yazarların öğeleri korunur (bkz. {@link PaymentWriteLine.lineId}).
 *
 * **Kurallar (ihlalde 400):**
 * - `key`: **alfanümerik başlar**, `A-Za-z0-9_-`, en çok **64** karakter,
 * - `value`: `string` | **sonlu** `number` | `boolean` — iç içe obje / dizi / `null` **reddedilir**,
 * - aynı yazar bir anahtarı **iki kez** yazamaz; **farklı yazarlar** aynı anahtarı kullanabilir (`by` ayırır).
 *
 * **Üç ayrı bütçe (aşımda 400):**
 * - **yazar başına:** ≤ **10 öğe** / satır, `value` ≤ **256** karakter,
 * - **istek başına:** ≤ **20 KB** — bir istekteki tüm `cart` satırları; aynı sınır `payments` için ayrıca,
 * - **belge geneli:** ≤ **100 KB** — birleşme **sonrası** belgenin tamamı (`orders` + `payments` +
 *   iptaller; senin öğelerin + korunan yabancı öğeler). Hata mesajı aşımın **kimden** geldiğini söyler:
 *   `Total metadata size after merge (108006) exceeds 102400 bytes (yours: 18060, other plugins: 90300)`.
 *
 * **Görünürlük:** alan **tenant içi korelasyon verisidir** (kiosk yazar, fiskal sağlayıcı okur) →
 * her kanalda `orders:read` **yeterlidir**, müşteri-PII rızası **GEREKMEZ**. `note`, `paymentNote` ve
 * iptal `reason` bu kapsamda **değildir**: onlar gerçek kullanıcı girdisi taşır ve rıza kapısına tabidir.
 *
 * ⚠️ **PII yazmayın** (ad/telefon/e-posta/adres/kart): sözleşme gereği yasaktır. Platform bu alanda
 * **desen taraması YAPMAZ** (yanlış pozitif meşru bir mali kaydı reddedip satışı durdururdu) — kural
 * sözleşme düzeyindedir, ihlal eklentinin sorumluluğundadır. Müşteri verisi `customers:read` + rıza ile.
 *
 * Gönderilmezse alan hiç yazılmaz ve davranış bugünküyle aynıdır.
 */
export interface LineMetadataInput {
  /** Alfanümerik başlar, `A-Za-z0-9_-`, ≤64 karakter. Aynı yazar aynı anahtarı iki kez yazamaz → 400. */
  key: string;
  /** `string` | sonlu `number` | `boolean`. İç içe obje / dizi / `null` → 400. String değer ≤256 karakter. */
  value: string | number | boolean;
}

/**
 * Okuma yanıtındaki metadata öğesi — {@link LineMetadataInput} + platformun bastığı **yazar damgası**.
 * `packets/get`, `tables/get`, `packet.*` / `table.*` webhook `data`'sı ve kapanış gate'i bu şekli döner.
 */
export interface LineMetadataItem extends LineMetadataInput {
  /**
   * Öğeyi yazan eklenti (**platform damgalar**; istekte gönderilen değer yok sayılır). İki eklenti aynı
   * anahtarı çakışmadan kullanabilir — ayrım bu alandadır. Kendi öğelerini bu damgayla ayıkla.
   */
  by: string;
}
