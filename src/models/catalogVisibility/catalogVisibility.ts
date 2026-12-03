// Ürün ve kategori gizleme — POST /plugin-api/{products|categories}/set-visibility (scope `catalog_visibility:write`).
// Şekil firebase 876a90b3a catalog/visibility.js + catalogService.js updateVisibility'den (yakalanmış canlı yanıt değil).

import { isRecord, passthroughUnknown } from '../passthrough.js';

interface VisibilityTarget {
  /** Ürün ya da kategori kimliği. */
  id: string;
}

/**
 * `set-visibility` gövdesi (JSON). İki ayardan en az biri zorunlu; gönderilmeyen ayar korunur.
 * Değer mutlaktır: tekrar göndermek aynı sonucu verir, tekrar anahtarı yoktur (gönderilirse 400).
 */
export type SetCatalogVisibilityInput = VisibilityTarget &
  (
    | { /** `true` → QR menüde gizli. */ hiddenOnQrMenu: boolean; /** `true` → web mağazada gizli. */ hiddenOnWebStore?: boolean }
    | { hiddenOnQrMenu?: boolean; hiddenOnWebStore: boolean }
  );

/** `set-visibility` yanıtı: yalnız iki ayarın kayıttaki son hâli. */
export interface CatalogVisibilityResult {
  id: string;
  hiddenOnQrMenu: boolean;
  hiddenOnWebStore: boolean;
  [extra: string]: unknown;
}

const KNOWN_RESULT_KEYS: ReadonlySet<string> = new Set(['id', 'hiddenOnQrMenu', 'hiddenOnWebStore']);

/** Yanıtı açıkça eşler (§18.4). `id` metin, iki ayar boolean değilse `TypeError`; tanınmayan alan taşınır. */
export function parseCatalogVisibilityResult(raw: unknown): CatalogVisibilityResult {
  if (!isRecord(raw)) throw new TypeError('catalogVisibilityResult: nesne bekleniyordu');
  if (typeof raw.id !== 'string') throw new TypeError('catalogVisibilityResult.id: string bekleniyordu');
  if (typeof raw.hiddenOnQrMenu !== 'boolean') throw new TypeError('catalogVisibilityResult.hiddenOnQrMenu: boolean bekleniyordu');
  if (typeof raw.hiddenOnWebStore !== 'boolean') throw new TypeError('catalogVisibilityResult.hiddenOnWebStore: boolean bekleniyordu');
  return {
    ...passthroughUnknown(raw, KNOWN_RESULT_KEYS),
    id: raw.id,
    hiddenOnQrMenu: raw.hiddenOnQrMenu,
    hiddenOnWebStore: raw.hiddenOnWebStore,
  };
}
