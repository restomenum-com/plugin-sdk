// Ödeme yöntemi tanımı — payment-methods/list + create|update (gerçek yanıttan). users dönmez.
export interface PaymentMethod {
  id: string;
  title: string;
  description: string;
  /** Nakit mi (kasa davranışı). */
  cash: boolean;
  /**
   * `cash` bir BEYAN mı, yoksa platformun güvenli varsayımı mı?
   *
   * `false` → yöntem kaydında nakitlik alanı **hiç doğmamış** (genelde kiracı açılışında oluşan
   * varsayılan yöntemler) ve `cash` varsayıma dayanıyor. ⚠️ **Mali kullanımda kritik:** Almanya'da
   * ödeme tipi (Bar/Unbar) imzalanan fişin güvence altına alınan verisidir (`ZAHLART_TYP`).
   * `cashDeclared:false` görürsen varsayıma dayalı sınıflandırmayı damgalama — kiracıdan beyan iste.
   * ⛔ Yöntem ADINDAN nakitlik çıkarma: "Kasa"/"Bar"/"Nakit" serbest metindir.
   */
  cashDeclared: boolean;
  /** Rapora yansımasın. */
  noreport: boolean;
  /** İleriye dönük (additive) alanlar. */
  [extra: string]: unknown;
}
