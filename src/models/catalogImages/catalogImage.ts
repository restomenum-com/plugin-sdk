// Ürün ve kategori görseli — POST /plugin-api/{products|categories}/{set-image|remove-image}
// (scope `catalog_images:write`). Şekil firebase d5892c4e9 images/imageService.js + PluginIdempotency.class.js'ten
// (yakalanmış canlı yanıt değil). `replayed` tekrar yanıtında `data` içine eklenir.

import { isRecord, passthroughUnknown } from '../passthrough.js';

/** `set-image` girdisi. Gövde istemcide `multipart/form-data` olarak kurulur. */
export interface SetCatalogImageInput {
  /** Ürün ya da kategori kimliği. */
  id: string;
  /** Zorunlu, en çok 128 karakter. Her yeni işlemde yeni, aynı işlemin tekrarında aynı anahtar. */
  idempotencyKey: string;
  /** JPEG, PNG ya da WebP; en çok 5 MB ve 25 megapiksel. Biçim içerikten okunur. */
  image: Blob;
  /** Dosya adı (isteğe bağlı; sunucu biçimi addan okumaz). */
  filename?: string;
}

/** `remove-image` gövdesi (JSON). */
export interface RemoveCatalogImageInput {
  id: string;
  /** Zorunlu, en çok 128 karakter. */
  idempotencyKey: string;
}

/** `set-image` / `remove-image` yanıtı. */
export interface CatalogImageResult {
  id: string;
  /** Yeni görselin (800 px) CDN adresi; `remove-image` sonrası `null`. */
  image: string | null;
  /** Aynı anahtarla gelen tekrarın yanıtında `true`. */
  replayed?: boolean;
  [extra: string]: unknown;
}

const KNOWN_RESULT_KEYS: ReadonlySet<string> = new Set(['id', 'image', 'replayed']);

/** Yanıtı açıkça eşler (§18.4). `id` yoksa ya da `image` metin/null değilse `TypeError`; tanınmayan alan taşınır. */
export function parseCatalogImageResult(raw: unknown): CatalogImageResult {
  if (!isRecord(raw)) throw new TypeError('catalogImageResult: nesne bekleniyordu');
  if (typeof raw.id !== 'string') throw new TypeError('catalogImageResult.id: string bekleniyordu');
  if (raw.image !== null && typeof raw.image !== 'string') throw new TypeError('catalogImageResult.image: string | null bekleniyordu');
  const out: CatalogImageResult = { ...passthroughUnknown(raw, KNOWN_RESULT_KEYS), id: raw.id, image: raw.image };
  if (raw.replayed === true) out.replayed = true;
  return out;
}

/** `set-image` için çok parçalı form. Alan adları sözleşmeden: `id`, `idempotencyKey`, `image`. */
export function buildSetImageForm(input: SetCatalogImageInput): FormData {
  const form = new FormData();
  form.append('id', input.id);
  form.append('idempotencyKey', input.idempotencyKey);
  form.append('image', input.image, input.filename ?? 'image');
  return form;
}
