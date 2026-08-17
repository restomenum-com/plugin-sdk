// Sepet kalemi — DÖRT yazma ucu AYNI şemayı kullanır:
//   packets/create · packets/update-orders · tables/create · tables/update-orders   (scope: orders:write)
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
   * `packets/update-orders` ve `tables/update-orders` sepetin **tamamını değiştirir**; alan
   * gönderilmediğinde her yazımda satır kimlikleri yeniden üretilir. Almanya'da her satır kayıt anında
   * TSE ile imzalandığı için "bu satır fişlendi mi?" sorusunun tek yanıtı satır kimliğidir — kimlik
   * değişince zincir kopar. Bu alanla kimliği **sen** belirlersin.
   *
   * **Biçim:** **8–64** karakter, **alfanümerik başlar**, `A-Z a-z 0-9 . _ : -` içerir.
   *
   * ⚠️ **KIRICI (⏳ sandbox'ta yayında, production'a çıkmadı):** alt sınır **1 → 8**'e çıktı ve
   * **saf rakamdan oluşan kimlik REDDEDİLİR** (`"1"`, `"42"` → `400 Invalid lineId`). Sebep: saf
   * sayaç kalıbı — bağımsız iki sayaç aynı değerleri üretir ve iki farklı satır aynı kimliği taşır.
   * Sözleşme benzersizliği **doküman içinde** garanti eder, global değil → **anahtarını
   * `(uuid, lineId)` çiftine çevir** (satış kimliği küresel, satır kimliği doküman içi).
   * UUID'ler ve platformun ürettiği kimlikler (`masa-500-0699`, `pay-a3f1`) kuraldan etkilenmez.
   *
   * **Grandfather — mevcut satırların kilitlenmez.** Tam-sepet değiştirmede önceki yanıtta aldığın
   * kimlikleri geri gönderirsin; kural konmadan önce yazılmış **zayıf** bir kimlik dokümanda duruyorsa
   * onu reddetmek **ilgisiz satırlar dahil tüm isteğini** düşürür ve dokümanı kalıcı kilitlerdi.
   * Bu yüzden: **biçim** geçersizse **her zaman 400** (affedilmez); biçim geçerli ama zayıfsa (<8 ya da
   * saf rakam) → kimlik **dokümanda zaten varsa kabul** edilir, **yoksa 400** (yeni zayıf beyan).
   * Kontrol transaction içinde yapılır — ek okuma maliyeti yoktur.
   *
   * ⚠️ **`packets/create` ve `tables/create` uçlarında grandfather YOKTUR:** yeni satış açarlar,
   * karşılaştırılacak mevcut doküman yoktur → her zayıf kimlik yeni beyandır ve **400** alır.
   *
   * ℹ️ Platformun kendi ürettiği kısa kimlikler de düzeltildi: kimlik `<doküman kimliği>-<4 hex>`
   * kuruluyor ve kısa masa adlarında (`b1`) 7 karaktere düşüyordu (`b1-1829`) — üretim artık prefix'i
   * telafi ediyor (`b1-1d049`). Geri gönderdiğin platform kimlikleri kuraldan geçer.
   * **Rezerve:** `kuver` ve `new` kullanılamaz (büyük/küçük harf farketmez; platform bu iki kimliği
   * kendi üretir — kuver satırı ve "yeni satır" sentinel'i) → **400** `Invalid lineId: kuver`.
   * **Benzersizlik:** aynı istekteki liste içinde tekrar edemez → **400** `Duplicate lineId: <id>`.
   * Benzersizlik **istek içidir**; ancak **iptal edilmiş (void) bir satırın kimliğini yeniden beyan
   * etmek reddedilir** → **409** `lineId belongs to a cancelled line` (aynı adisyonda aktif ve void
   * satır aynı kimliği taşıyamaz — aksi halde "fişlendi mi, storno mu?" belirsizleşir).
   * Gönderilmeyen satıra platform üretir ve **üretilen kimlikler beyan edilenlerle çakışmaz**.
   *
   * Okuma yanıtında satır hem `id` hem `lineId` ile döner (aynı değer — yazma/okuma simetrisi).
   *
   * ⚠️ **ALTIN KURAL — kimliği HER İSTEKTE yeniden beyan et.** Kimlik korunması **koşulludur**: tam
   * değiştirmede platform yalnız gelen sepetteki kimlikleri dokümandakilerle eşler. Beyan edilmeyen bir
   * satır **"silinmiş" sayılır** ve üzerindeki **tüm** `metadata` — başka eklentilerin yazdıkları dahil —
   * onunla birlikte gider. İstek reddedilmez (meşru satır silme de bu yola düşer) ama platform kaybı
   * loglar. Kimliği kendi kaydından türet (`kiosk-<sessionId>-<lineNo>`) ve **kendi tarafında sakla**.
   *
   * **Kimlik korunursa satır durumu da korunur:** `created` zamanı (BQ/mali çıpa) **her zaman**
   * taşınır; mutfak/depo alanları (`ready`, `storages`) yalnız **ürün aynıysa** taşınır — aynı
   * `lineId` altında ürün değiştirmek bir *değiştirme* sayılır.
   *
   * **POS/panel kimliği KORUR:** personel panelinden mevcut bir masaya ürün eklemek tam değiştirme
   * **değildir** (yeni satırlar mevcutların üzerine eklenir) → yazdığın `lineId`'ler değişmez. Satır
   * iptali/indirim gibi panel işlemleri de kimliği taşır. Kuver satırı platform üretimidir ve kimliği
   * sabittir: `kuver`.
   *
   * **Masa taşıma/birleştirme:** kimlikler **korunur**; yalnız hedef masada aynı kimlik zaten varsa
   * taşınan satır yeni kimlik alır (çakışma çözümü). Bir satırın yalnız bir kısmı taşınırsa kaynakta
   * kalan parça kimliğini korur, taşınan parça **yeni kimlik alır** → bu senaryoda eşlemeyi `metadata`
   * üzerinden sürdür (o satırla birlikte taşınır).
   *
   * ⚠️ **`lineId` içerik değişmezliği GARANTİ ETMEZ:** `orders:write` yetkili bir çağıran mevcut bir
   * kimliği farklı ürün/fiyatla yeniden beyan edebilir (full-replace yetkisinin doğal sonucu). İmza
   * doğrulaması mali sistemin işidir.
   *
   * Gönderilmezse davranış bugünküyle aynıdır (kimlik platformca üretilir).
   */
  lineId?: string;
  /**
   * Satıra iliştirilen opak korelasyon alanı — **`{ key, value }` DİZİSİ** (düz map DEĞİL; tam kurallar,
   * sahiplik ve üç bütçe için bkz. {@link LineMetadataInput}). Platform yorumlamaz; okuma yanıtında
   * yazar damgasıyla (`by`) döner. ⚠️ PII yazmayın (sözleşme yasağı; tarama yapılmaz).
   */
  metadata?: LineMetadataInput[];
}
