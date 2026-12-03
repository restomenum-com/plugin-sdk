// İleriye dönük (additive) alan taşıma — İMZALI gövdelerin açık eşleyicileri (`parseEnvelope`,
// `parseCapabilityRequest`) tarafından paylaşılır. `index.ts`'ten EXPORT EDİLMEZ (iç yardımcı).
//
// NEDEN: eşleyici sonucu yalnız beyaz listeden kursaydı, platform gövdeye yeni bir üst-seviye alan
// eklediğinde (örn. `sequence`/`sequenceScope`) o alan **SDK'nın yeni sürümü çıkana kadar hiçbir
// tüketiciye ulaşmazdı** — sunucu gönderir, SDK sessizce düşürürdü. Gövde imzalı olduğu için
// tanınmayan alan da özgündür; SDK onu düşürmek yerine `unknown` olarak taşır.
//
// GÜVENLİK: tanınan alanlar bu kopyaya GİRMEZ (çağıran onların doğrulanmış hâlini sonucun üzerine
// yazar) → geçersiz bir bilinen alanın ham hâli sızmaz. `__proto__`/`constructor`/`prototype`
// anahtarları hiçbir koşulda taşınmaz (prototip kirletme).

/** Passthrough'da ASLA taşınmayan anahtarlar (prototip kirletme vektörleri). */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** Düz nesne mi (dizi ve `null` değil) — eşleyicilerin ortak denetimi. */
export function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw);
}

/**
 * `source`'taki **tanınmayan** üst-seviye alanları düz bir nesneye kopyalar.
 *
 * @param source Ham (JSON.parse edilmiş) gövde.
 * @param known Eşleyicinin doğrulayıp normalize ettiği alan adları — bunlar ATLANIR.
 */
export function passthroughUnknown(
  source: Record<string, unknown>,
  known: ReadonlySet<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    if (known.has(key) || FORBIDDEN_KEYS.has(key)) continue;
    out[key] = source[key];
  }
  return out;
}
