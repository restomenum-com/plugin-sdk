// Sepet kalemi — yazma uçları AYNI şemayı kullanır:
//   packets/create · tables/create · packets/add-lines · tables/add-lines   (scope: orders:write)
//   (packets/validate · tables/validate aynı şemayı yazmadan doğrular)
//
// ⚠️ Fiyat otoritesi PLATFORMDADIR: kalem fiyat GÖNDERMEZ; fiyat, kuver ve total tenant'ın ürün
// kaydından hesaplanır. Kalemin etkileyebildiği tek mali alan `taxRate`'tir (aşağı bkz.).
import type { LineMetadataInput } from './common.js';

/**
 * Bir ürün seçeneğinin **beyanı** (yazma şekli). Üç biçim de geçerlidir:
 *
 * ```ts
 * options: [{ id: '1693060234600' }]   // katalog kimliği — en kesin, çakışma olmaz
 * options: [{ title: 'Ekstra Peynir' }]
 * options: ['Ekstra Peynir']           // eski biçim; mevcut çağrılar çalışmaya devam eder
 * ```
 *
 * ⚠️ **Fiyat beyan edilemez** — şema (joi) seviyesinde reddedilir; fiyat daima **katalogtan**
 * okunur ve satır toplamına platformca dahil edilir. Bu yüzden `price` tipte `never`'dır.
 *
 * **Hatalar → 400** `Invalid option: <ürün>: <neden> (<beyan>)`
 * - seçenek ürünün katalogunda yok
 * - başlıkla beyan belirsiz: aynı adı taşıyan **farklı fiyatlı** birden çok seçenek var (`{ id }` ile beyan et)
 * - aynı seçenek birden çok kez beyan edildi
 *
 * Okuma yanıtında seçenek daima {@link OrderOption} (`{ id, title, price }`) olarak döner —
 * yani yazarken düz string gönderdiysen bile okurken tipli nesne alırsın.
 */
export type CartOptionInput =
  | string
  | { id: string; title?: string; price?: never }
  | { title: string; id?: string; price?: never };

/** Tek bir sepet satırı (cart[] öğesi). */
export interface CartLine {
  /** Ürün id'si (`products/list`). ZORUNLU — ≤128 karakter. */
  product: string;
  /** ZORUNLU — 0.001 – 9999. */
  quantity: number;
  /**
   * ≤50 seçenek beyanı. Üç biçim de kabul edilir (bkz. {@link CartOptionInput}):
   * `{ id }` (katalog kimliği — en kesin), `{ title }` ya da düz string (eski biçim, çalışmaya
   * devam eder). **Fiyat beyan edilemez.**
   */
  options?: CartOptionInput[];
  /** ≥0 — satır indirimi. */
  discount?: number;
  /** ≤500 karakter. */
  note?: string;
  /**
   * Satırın KDV oranı (%) — **0–100**.
   *
   * Almanya'da oran ürüne değil **siparişe** bağlı olabilir (yerinde tüketim %19 / götürü %7); bu bilgi
   * yalnız sipariş yüzeyinde doğar, platform türetemez. Verilirse **ürünün oranını EZER ve satırda
   * DONDURULUR** (ürünün oranı sonradan değişse bile geçmiş satışın mali kaydı değişmez); verilmezse
   * ürünün oranı kullanılır.
   *
   * ⚠️ Geçersiz değer **400** döner — sessizce ürünün oranına DÜŞMEZ
   * (`Invalid taxRate (0-100 expected): <productId>`). Beyanı yapan eklenti satırda `taxRateBy` ile
   * kaydedilir. Bu alan `fiscal.de` KDV kırılımının (`amountsPerVatRate`) kaynağıdır.
   *
   * Beyan **satır bazındadır**: aynı satışta yemek indirimli orana çekilirken alkol %19'da kalabilir —
   * tek bir fişte birden çok oran bir arada gelir. Aralık serbesttir (0–100) çünkü platform çok ülkeli
   * (TR 20/10/1/0 · DE 19/7/10.7/5.5/0) ve tenant kaydında ülke alanı yok → ülkeye özel beyaz liste
   * uygulanamıyor. Tenant başına kapatma yoktur; koruma katmanları 0–100 doğrulaması, satırda
   * dondurma, `taxRateBy` izi ve `orders:write` scope'udur.
   *
   * ⚠️ `taxRateBy` **iç denetim izidir: hiçbir okuma yanıtında DÖNMEZ** (teyitli) — `packets/get`,
   * `tables/get`, event payload'ları hiçbirinde yok. Hangi eklentinin oranı beyan ettiğini görmek
   * istiyorsan kendi tarafında sakla.
   *
   * **Hata sırası:** ürün bulunamadıysa oran kontrolüne bakılmaz (`Product not found: <id>` döner).
   * Aynı istekte birden çok satırın oranı geçersizse hepsi **tek mesajda** listelenir.
   */
  taxRate?: number;
  /**
   * **Kararlı satır kimliği** — çağıran taşır, platform korur (Stripe `line_item.id` deseni).
   *
   * Almanya'da her satır kayıt anında TSE ile imzalandığı için "bu satır fişlendi mi?" sorusunun tek
   * yanıtı satır kimliğidir. Bu alanla kimliği **sen** belirlersin; satır sonraki her işlemde
   * (`setLineQuantity`, `removeLines`) bu kimlikle hedeflenir ve kimlik **hiç değişmez**.
   *
   * **Biçim:** **8–64** karakter, **alfanümerik başlar**, `A-Z a-z 0-9 . _ : -` içerir. **Saf rakamdan
   * oluşan kimlik REDDEDİLİR** (`"1"`, `"42"` → `400 Invalid lineId`): bağımsız iki sayaç aynı
   * değerleri üretir. Benzersizlik **doküman içidir**, global değil → anahtarını `(uuid, lineId)`
   * çiftine çevir.
   *
   * **Rezerve:** `kuver` ve `new` kullanılamaz (büyük/küçük harf farketmez) → **400** `Invalid lineId: kuver`.
   * **Benzersizlik:** aynı istekte tekrar edemez → **400** (`duplicate_line_id`). `add-lines`'ta hesapta
   * zaten olan kimlik → **409** `line_id_exists`; iptal edilmiş (void) satırın kimliği → **409**
   * `line_id_cancelled` (aynı adisyonda aktif ve void satır aynı kimliği taşıyamaz).
   * Gönderilmeyen satıra platform üretir ve **üretilen kimlik hesaptaki hiçbir kimlikle çakışmaz**.
   *
   * Okuma yanıtında satır hem `id` hem `lineId` ile döner (aynı değer — yazma/okuma simetrisi).
   *
   * **Masa taşıma/birleştirme:** kimlikler **korunur**; yalnız hedef masada aynı kimlik zaten varsa
   * taşınan satır yeni kimlik alır. Bir satırın yalnız bir kısmı taşınırsa kaynakta kalan parça
   * kimliğini korur, taşınan parça **yeni kimlik alır** → bu senaryoda eşlemeyi `metadata` üzerinden
   * sürdür (o satırla birlikte taşınır). Kuver satırı platform üretimidir ve kimliği sabittir: `kuver`.
   *
   * ⚠️ **`lineId` içerik değişmezliği GARANTİ ETMEZ** — imza doğrulaması mali sistemin işidir.
   */
  lineId?: string;
  /**
   * Satıra iliştirilen opak korelasyon alanı — **`{ key, value }` DİZİSİ** (düz map DEĞİL; tam kurallar,
   * sahiplik ve üç bütçe için bkz. {@link LineMetadataInput}). Platform yorumlamaz; okuma yanıtında
   * yazar damgasıyla (`by`) döner. ⚠️ PII yazmayın (sözleşme yasağı; tarama yapılmaz).
   */
  metadata?: LineMetadataInput[];
}
