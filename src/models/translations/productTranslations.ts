// Ürün çevirisi — POST /plugin-api/products/update-translations (scope `translations:write`).
// Şekil firebase c5dd82c20 translations.js + updateTranslations.unit.test.js'ten (yakalanmış canlı yanıt değil).

import { isRecord, passthroughUnknown } from '../passthrough.js';
import type { TranslationLanguageKey } from './languages.js';

/** Yazılacak dil metni: en az bir alan. Gönderilmeyen alan korunur; yeni dilde `title` zorunlu. */
export type ProductTranslationInput =
  | { /** 1–200 karakter. */ title: string; /** 0–2000 karakter. */ description?: string }
  | { title?: string; description: string };

/** `products/update-translations` gövdesi. Başka alan (ör. `idempotencyKey`) 400 alır. */
export interface UpdateProductTranslationsInput {
  id: string;
  /** En az bir dil. `null` o dili siler; gönderilmeyen dil korunur. */
  languages: Partial<Record<TranslationLanguageKey, ProductTranslationInput | null>>;
}

/** Kayıttaki bir dilin metni. */
export interface ProductTranslation {
  title?: string;
  description?: string;
  [extra: string]: unknown;
}

/** `products/update-translations` yanıtı. */
export interface UpdateProductTranslationsResult {
  id: string;
  /** Yazımdan SONRAKİ bütün diller. Eskiden yazılmış liste dışı anahtar da gelebilir → anahtar `string`. */
  languages: Record<string, ProductTranslation>;
  [extra: string]: unknown;
}

const KNOWN_RESULT_KEYS: ReadonlySet<string> = new Set(['id', 'languages']);
const KNOWN_TRANSLATION_KEYS: ReadonlySet<string> = new Set(['title', 'description']);

function parseTranslation(raw: unknown): ProductTranslation {
  // Eski kayıtta bozuk dil olabilir; yazım başarılıyken hata fırlatmak gereksiz tekrar yaptırırdı → boş dil.
  if (!isRecord(raw)) return {};
  const out: ProductTranslation = passthroughUnknown(raw, KNOWN_TRANSLATION_KEYS);
  if (typeof raw.title === 'string') out.title = raw.title;
  if (typeof raw.description === 'string') out.description = raw.description;
  return out;
}

/** Yanıtı açıkça eşler (§18.4). `id` ya da `languages` yoksa `TypeError`; tanınmayan üst-seviye alan taşınır. */
export function parseUpdateProductTranslationsResult(raw: unknown): UpdateProductTranslationsResult {
  if (!isRecord(raw)) throw new TypeError('updateTranslationsResult: nesne bekleniyordu');
  if (typeof raw.id !== 'string') throw new TypeError('updateTranslationsResult.id: string bekleniyordu');
  if (!isRecord(raw.languages)) throw new TypeError('updateTranslationsResult.languages: nesne bekleniyordu');
  // passthroughUnknown: __proto__ gibi anahtarlar taşınmaz.
  const languages = passthroughUnknown(raw.languages, new Set());
  return {
    ...passthroughUnknown(raw, KNOWN_RESULT_KEYS),
    id: raw.id,
    languages: Object.fromEntries(Object.entries(languages).map(([key, entry]) => [key, parseTranslation(entry)])),
  };
}
