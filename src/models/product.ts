// Ürün kataloğu öğesi — products/list, products/get, products/create|update (hepsi AYNI kanonik şekil).
// Gerçek sandbox yanıtından doğrulandı. cost/recete ASLA dönmez (ticari sır).

import { isRecord, passthroughUnknown } from './passthrough.js';

// 5.0.0 (kırıcı): sayı alanları `number | null` — mağaza eski kayıtta değeri hiç göndermeyebilir ya da sayıya
// çevrilemeyen metin gönderebilir; uydurma `0` (bedava ürün / stok yok) yerine `null` = "bilinmiyor".
// Kural mağazanın kendisininkiyle aynı (firebase `mcp/catalog/normalize.js`).

export interface ProductChoice {
  /** Seçim kimliği — mağaza metne çevirir (eski kayıtta sayı gelirse SDK çevirir); yoksa `null`. */
  id: string | null;
  title: string;
  /** Çevrilemezse `null`. */
  price: number | null;
  [extra: string]: unknown;
}

export interface ProductOption {
  /** Grup kimliği — {@link ProductChoice.id} ile aynı kural. */
  id: string | null;
  /** Grup başlığı (boş olabilir). */
  title: string;
  min: number | null;
  max: number | null;
  /** Çoklu seçim mi. */
  multiple: boolean;
  choices: ProductChoice[];
  [extra: string]: unknown;
}

/** Dil kaydı: yalnız metin olan alanlar kalır. */
export interface ProductLanguage {
  title?: string;
  description?: string;
  [extra: string]: unknown;
}

export interface Product {
  id: string;
  /** Yoksa `""`. */
  title: string;
  /**
   * Panelin ana dildeki menü açıklaması; girilmediyse `""`. Çevirinin kaynak metni. Yalnız okunur (yazma uçları reddeder).
   * İstemci yanıtında ve `parseEnvelope`'un eşlediği `product.*` olayında HER ZAMAN metindir; tür isteğe bağlı kalır
   * çünkü elle (eşleyicisiz) kurulan nesnelerde bulunmayabilir.
   */
  menuDescription?: string;
  /** Kategori KİMLİĞİ (categories/get ile eşleşir) — ad DEĞİL. Yoksa `""`. */
  category: string;
  /** Çevrilemezse ya da yoksa `null` (asla uydurma `0`). */
  price: number | null;
  /** KDV oranı (%). Çevrilemezse ya da yoksa `null`. */
  tax: number | null;
  /** Bilinmeyen değer `false` (mağazanın yazma kuralı `!!değer`). */
  active: boolean;
  /**
   * QR menüde gizli mi. Ayar hiç girilmediyse ya da alanı göndermeyen eski mağazada `false`. Yazmak: `products.setVisibility`.
   * İstemci yanıtında ve `product.*` olayında HER ZAMAN boolean'dır; tür isteğe bağlıdır çünkü elle kurulan nesnelerde
   * bulunmayabilir (5.x eklemeli, kırıcı değil). Kategori de gizli olabilir: menüde görünürlük için ikisine birlikte bak.
   */
  hiddenOnQrMenu?: boolean;
  /** Web mağazada gizli mi. {@link Product.hiddenOnQrMenu} ile aynı kural. */
  hiddenOnWebStore?: boolean;
  /** Görsel URL — yeni kayıtta `null` gelir. */
  image: string | null;
  /** Yoksa `""`. Sayı olarak saklanmışsa metne çevrilir. */
  barcode: string;
  barcodeType: string;
  /** Stok (negatif olabilir). Çevrilemezse ya da yoksa `null`. cost/recete dönmez. */
  stock: number | null;
  /** Çoklu dil sözlüğü (boş olabilir). Nesne olmayan dil kaydı atılır. */
  languages: Record<string, ProductLanguage>;
  options: ProductOption[];
  /** İleriye dönük (additive) alanlar. */
  [extra: string]: unknown;
}

/** Yazmada seçim: kimlik verilirse korunur (sipariş beyanları kırılmasın); yoksa başlıkla eşleşen kaydınki devralınır. */
export interface ProductChoiceInput {
  id?: string | number;
  /** 1–100 karakter. */
  title: string;
  /** 0–10.000.000. */
  price: number;
}

/** Yazmada seçenek grubu (≤20 grup, grup başına ≤50 seçim). */
export interface ProductOptionInput {
  id?: string | number;
  /** ≤100 karakter, boş olabilir. */
  title: string;
  /** 0–99 tam sayı. */
  min?: number;
  /** 0–99 tam sayı. */
  max?: number;
  multiple?: boolean;
  choices: ProductChoiceInput[];
}

/**
 * Ürün yazma alanları — mağaza şeması `catalog/entities/products.js` `fieldSchemas` ✅ firebase (translate).
 * Yalnız okunabilen alanlar yazılabilir; `menuDescription`, `image`, `stock` YAZILAMAZ (mağaza reddeder).
 */
interface ProductWritableFields {
  /** 2–200 karakter. */
  title?: string;
  /** 0–10.000.000. */
  price?: number;
  /** Kategori KİMLİĞİ (≤64, `/` içermez); mağaza var olduğunu denetler. */
  category?: string;
  /** KDV oranı, 0–100. */
  tax?: number;
  active?: boolean;
  /** ≤64 karakter. */
  barcode?: string;
  /** ≤32 karakter. */
  barcodeType?: string;
  /** Ülke koduna göre çeviri (≤30 dil; anahtar dil kodu DEĞİL, bkz. `TRANSLATION_LANGUAGES`); yalnız çeviri için `products.updateTranslations` daha dar yoldur. */
  languages?: Record<string, { title?: string; description?: string }>;
  options?: ProductOptionInput[];
}

/** `products.create` gövdesi: başlık, fiyat ve kategori zorunlu. */
export interface CreateProductInput extends ProductWritableFields {
  title: string;
  price: number;
  category: string;
  /** ≤128 karakter, ÖNERİLİR: aynı anahtarla yeniden deneme ikinci ürün açmaz (mağaza `catalogService.js` create). */
  idempotencyKey?: string;
}

/** `products.update` gövdesi: kimlik + en az bir alan. */
export interface UpdateProductInput extends ProductWritableFields {
  /** ≤64 karakter, `/` içermez. */
  id: string;
}

const KNOWN_PRODUCT_KEYS: ReadonlySet<string> = new Set([
  'id', 'title', 'menuDescription', 'category', 'price', 'tax', 'active', 'hiddenOnQrMenu', 'hiddenOnWebStore', 'image', 'barcode', 'barcodeType', 'stock',
  'languages', 'options',
]);
const KNOWN_OPTION_KEYS: ReadonlySet<string> = new Set(['id', 'title', 'min', 'max', 'multiple', 'choices']);
const KNOWN_CHOICE_KEYS: ReadonlySet<string> = new Set(['id', 'title', 'price']);
const KNOWN_LANGUAGE_KEYS: ReadonlySet<string> = new Set(['title', 'description']);

/** Sayı ya da sayı biçiminde metin → sayı; başka her şey (eksik, boş, `"abc"`, NaN) → `null`, ASLA `0`. */
function toNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Metin aynen; sayı metne (Excel'den sayı kalmış barkod); başka her şey `""`. */
function toText(value: unknown): string {
  if (typeof value === 'string') return value;
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
}

/** Kimlik: metin ya da sayı → metin (mağazanın `normalizeOptionId` kuralı); boş → `null`. */
function toIdOrNull(value: unknown): string | null {
  const text = toText(value);
  return text ? text : null;
}

/** Mağaza kuralı (`normalize.js` `toBoolean`): gerçek boolean; "true"/"1"/"yes" → true; gerisi false. */
function toBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  return typeof value === 'string' && ['true', '1', 'yes'].includes(value.trim().toLowerCase());
}

/** Nesne olmayan öğe hiçbir bilgi taşımaz → ayıklanır (okuyan kod `TypeError`'a düşmesin). */
function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function parseChoice(raw: Record<string, unknown>): ProductChoice {
  return {
    ...passthroughUnknown(raw, KNOWN_CHOICE_KEYS),
    id: toIdOrNull(raw.id),
    title: toText(raw.title),
    price: toNumberOrNull(raw.price),
  };
}

function parseOption(raw: Record<string, unknown>): ProductOption {
  return {
    ...passthroughUnknown(raw, KNOWN_OPTION_KEYS),
    id: toIdOrNull(raw.id),
    title: toText(raw.title),
    min: toNumberOrNull(raw.min),
    max: toNumberOrNull(raw.max),
    multiple: toBoolean(raw.multiple),
    choices: records(raw.choices).map(parseChoice),
  };
}

function parseLanguage(raw: Record<string, unknown>): ProductLanguage {
  const out: ProductLanguage = { ...passthroughUnknown(raw, KNOWN_LANGUAGE_KEYS) };
  if (typeof raw.title === 'string') out.title = raw.title;
  if (typeof raw.description === 'string') out.description = raw.description;
  return out;
}

/**
 * Ürün yanıtı eşleyicisi (§18.4). Bilinen her alan tek tek eşlenir (kural: mağazanın `mcp/catalog/normalize.js`'i);
 * mağaza alanları veritabanından olduğu gibi aktardığı için (`helpers/pluginProductData.js`) aynı alan bir üründe
 * sayı, ötekinde metin olabilir — tek tuhaf ürün listeyi DÜŞÜRMEZ. Hata YALNIZ ürün nesne değilse ya da kimliği yoksa.
 * `menuDescription` ✅ firebase b9e8a3a81: alanı göndermeyen eski mağaza sürümünde `""`. Tanınmayan alanlar taşınır.
 */
export function parseProduct(raw: unknown): Product {
  if (!isRecord(raw)) throw new Error('products: yanıt bir ürün nesnesi değil');
  const id = toIdOrNull(raw.id);
  if (!id) throw new Error('products: ürün kimliği (id) yok');
  const languages = isRecord(raw.languages) ? raw.languages : {};
  return {
    ...passthroughUnknown(raw, KNOWN_PRODUCT_KEYS),
    id,
    title: toText(raw.title),
    menuDescription: toText(raw.menuDescription),
    category: toText(raw.category),
    price: toNumberOrNull(raw.price),
    tax: toNumberOrNull(raw.tax),
    active: toBoolean(raw.active),
    // Mağaza `=== true` ile üretir (firebase 876a90b3a helpers/pluginProductData.js); başka her değer gösteriliyor demektir.
    hiddenOnQrMenu: raw.hiddenOnQrMenu === true,
    hiddenOnWebStore: raw.hiddenOnWebStore === true,
    image: typeof raw.image === 'string' ? raw.image : null,
    barcode: toText(raw.barcode),
    barcodeType: toText(raw.barcodeType),
    stock: toNumberOrNull(raw.stock),
    languages: Object.fromEntries(
      Object.entries(languages).filter(([, entry]) => isRecord(entry)).map(([key, entry]) => [key, parseLanguage(entry as Record<string, unknown>)]),
    ),
    options: records(raw.options).map(parseOption),
  };
}

/** Ürün listesi: dizi olmayan yanıt hata verir (boş listeyle karıştırılmasın); her öğe `parseProduct`'tan geçer. */
export function parseProductList(raw: unknown): Product[] {
  if (!Array.isArray(raw)) throw new Error('products: liste yanıtı bir dizi değil');
  return raw.map(parseProduct);
}
