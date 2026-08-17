// OAuth Connect CSRF — state doğrulama.
//
// ⚠️ state'i HER ZAMAN SEN üretmezsin — kurulumu kimin başlattığına bağlıdır:
//   • MARKETPLACE başlatırsa: state'i PLATFORM üretir ve sana OPAK gelir. Senin CSRF deponda karşılığı
//     YOKTUR → koşulsuz doğrularsan HER kurulum 400 ile ölür (canlıda doğrulandı).
//   • SEN başlatırsan (kendi sitendeki "Restomenum'a ekle" akışı): state SENİNDİR → üret, oturuma/depoya
//     yaz, dönüşte timing-safe karşılaştır + tek-kullan (consume).
//
// Ayırt etmenin yolu: KENDİ state'ini tanınır bir ÖNEKLE üret ve yalnız o öneki taşıyanı doğrula.
// Önek senin seçimin — platform bir state formatı dayatmaz, değeri opak kabul et.

/** Bu eklentinin kendi ürettiği state'lerin öneki (senin seçimin; platform format dayatmaz). */
export const MY_STATE_PREFIX = 'sample1.';

/**
 * Kendi akışımızdan gelmeyen state'i CSRF açısından doğrulamayız (doğrulayamayız da).
 * Bu minimal sample "initiate" adımını modellemediğinden kendi-state dalı STUB'dur.
 */
export function verifyConnectState(state) {
  // Platform-issued (veya state'siz) → kendi CSRF kontrolümüz UYGULANMAZ. Kurulumu burada reddetme;
  // akışın güvenliği tek-kullanımlık + kısa ömürlü `code` ve sunucu-sunucu exchange'e dayanır.
  if (!state || !state.startsWith(MY_STATE_PREFIX)) return true;

  // Bizim ürettiğimiz state → CSRF doğrulaması ZORUNLU.
  // ÜRETİM: const issued = stateStore.consume(state); return issued === true;  (timing-safe + tek-kullan)
  return true; // stub: sample "initiate" adımını modellemiyor.
}
