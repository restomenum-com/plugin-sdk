// Satır tutarlarının TAMSAYI (minor unit) kırılımı — `amounts` bloğu ve karışık KDV kovaları.
//
// Bugüne kadar satır tutarı yalnız SONUÇ olarak yayınlanıyordu (`lineTotal`, ONDALIK); bileşenleri geri
// hesaplamak ve yuvarlamayı yapmak tüketiciye kalıyordu. `amounts` bileşen kırılımını **tamsayı minor
// unit** olarak taşır — para birimi belgede bir kez (`currency` + `amountExponent`), satırda çıplak
// tamsayı (Stripe deseni).
//
// ⚠️ ÜÇ TUZAK:
//  1. `amountExponent` YALNIZ `amounts.*` içindir. Aynı gövdedeki `lineTotal`, `total`, `paid`,
//     `extra`, `discount`, `options[].price`, `payments[].amount` ONDALIKTIR ve değişmemiştir —
//     üssü onlara uygularsan 100 kat sapma alırsın.
//  2. Özet uçlarında (`tables/open`, `packets/open`) minor-unit alan olmadığı için `amountExponent`
//     HİÇ gönderilmez; yalnız `currency` gelir. Bu bilinçli bir asimetridir.
//  3. `timer` satırı ZAMANLA BÜYÜR: dakika-bazlı üründe (oyun salonu, saatlik masa) ücret okuma
//     anında hesaplanır → hiçbir durum değişikliği olmadan iki olay arasında `gross` artar.
//
// Alanların hepsi OPSİYONELDİR: tenant'ın para birimi çözülemezse `currency`/`amountExponent`/
// `amounts` HİÇ konmaz (uydurma üsle tutar yayınlamak 100 kat sapma demektir), satırın verisi bozuksa
// yalnız O SATIRDA `amounts` düşer. Alan yoksa ondalık alanlara geri düş.

/**
 * Karışık oranlı bir satırın tek KDV kovası (`amounts.perVat[]` öğesi).
 *
 * Yalnız satırdaki bir seçenek ürünün oranından **farklı** bir KDV oranı taşıyorsa gelir (DE 2026:
 * yemek %7 / içecek %19 → "burger + kola" menüsü); tek oranlı satırda `perVat` alanı **yoktur**.
 */
export interface VatBucket {
  /** Kovanın KDV oranı (%). Yüksek oran ÖNCE sıralanır (DSFinV-K okunabilirliği). */
  rate: number;
  /** Kovanın brütü (minor unit). `Σ perVat.gross === amounts.gross` **garanti**. */
  gross: number;
  /** Kovanın vergisi (minor unit). */
  vat: number;
  /** Kovanın matrahı (minor unit). Her kovada `net + vat === gross` **garanti**. */
  net: number;
  /** İleriye dönük (additive) alanlar — tanımadığın alanı yok say. */
  [extra: string]: unknown;
}

/**
 * Bir sipariş satırının tutar kırılımı — **tamsayı minor unit** (TRY için kuruş).
 *
 * Değerleri ondalığa çevirmek için belgedeki `amountExponent` kullanılır: `gross / 10 ** exponent`
 * (bkz. `minorToDecimal`). Satır toplamının **tek kaynağı** `gross`'tur.
 *
 * **Garanti edilen invaryantlar (bit-bit tutar):**
 * - `base + options + extra − discount + timer === gross`
 * - `net + vat === gross`
 *
 * Bileşenlerin ayrı yuvarlanmasından doğan artık, mutlak değerce en büyük bileşene emilir — kendi
 * tarafında yeniden yuvarlama yapmana gerek yoktur.
 *
 * ⚠️ **İşaret varsayımı yapma:** satır toplamı negatifse bileşenler ve kovalar da negatif olur.
 */
export interface LineAmounts {
  /** Adet × birim fiyat — seçenek, ekstra, indirim **hariç**. */
  base: number;
  /** Seçili seçeneklerin toplamı, adetle çarpılmış. */
  options: number;
  /** Satır düzeyi ilave. */
  extra: number;
  /** Satır düzeyi indirim — **POZİTİF** değer, `gross`'tan çıkarılır. */
  discount: number;
  /** Dakika-bazlı ürünlerde tahakkuk eden ücret. ⚠️ Okuma anında hesaplanır → zamanla BÜYÜR. */
  timer: number;
  /** Satır toplamı — **tek kaynak** (`lineTotal`'ın minor-unit karşılığı). */
  gross: number;
  /** Matrah. */
  net: number;
  /** Vergi. */
  vat: number;
  /**
   * Karışık oranlı satırın kova kırılımı — yalnız satırda **birden fazla** KDV oranı varsa gelir.
   *
   * Kırılım varken üst düzey `vat`/`net` **kırılımdan türetilir** (aksi hâlde aynı satır için iki
   * farklı KDV rakamı olurdu). `fiscal.de` ile imzalanan fişin matrah kırılımı (`amountsPerVatRate`)
   * **aynı** dağıtımdan üretilir → yayınlanan veri ile imzalanan belge çelişmez.
   *
   * Dağıtım politikası: her seçeneğin brütü kendi dondurulmuş oranına; ürün tabanı ve `timer` ürünün
   * oranına; satır düzeyi `extra`/`discount` kovalara **ciro payıyla orantılı** (Stripe
   * `discount_amounts[]` / Shopify `discount_allocations[]` deseni).
   */
  perVat?: VatBucket[];
  /** İleriye dönük (additive) alanlar — tanımadığın alanı yok say. */
  [extra: string]: unknown;
}

/**
 * `amounts` taşıyabilen bir satırın en küçük şekli — toplama yardımcılarının girdisi.
 * {@link import('./packet.js').OrderLine} bu şekle yapısal olarak uyar.
 */
export interface AmountLine {
  /** Satırın KDV oranı (%) — `perVat` yokken kovanın oranı budur. */
  vatRate?: number | null;
  /** Tutar kırılımı — tenant'ın para birimi çözülemezse yoktur. */
  amounts?: LineAmounts;
}
