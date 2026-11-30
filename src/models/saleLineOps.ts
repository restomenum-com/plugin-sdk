// Satır uçları — paket ve masa AYNI sözleşme (aynı gövde, aynı yanıt, aynı hata kodları):
//   POST /plugin-api/{packets|tables}/add-lines
//   POST /plugin-api/{packets|tables}/set-line-quantity
//   POST /plugin-api/{packets|tables}/remove-lines          (scope: orders:write · hız kovası: write)
//
// Kaynak (koddan teyitli): Restomenum `v3/plugins/api/lines/*` — istek şeması `lineRequest.js`,
// yanıt `saleLineWriter.js` (`_response` + `lineSummary`), hata kodları `lineErrors.js`.
import type { CartLine } from './cart.js';
import { passthroughUnknown } from './passthrough.js';

/**
 * Satır uçlarının makine hata kodları — `ApiError.errorCode` bu kümeden gelir. Kapalı küme DEĞİLDİR:
 * platform yeni kod ekleyebilir; tanımadığın kodu genel hata olarak ele al ({@link isSaleLineErrorCode}).
 *
 * HTTP sınıfı: 400 doğrulama · 403 yetki · 404 bulunamadı · 409 çakışma.
 */
export const SALE_LINE_ERROR_CODES = [
  'validation_failed',
  'id_conflict',
  'scope_denied',
  'packet_not_open',
  'table_not_open',
  'session_changed',
  'revision_conflict',
  'idempotency_key_reused',
  'line_not_found',
  'line_id_ambiguous',
  'line_id_exists',
  'line_id_cancelled',
  'invalid_line_id',
  'duplicate_line_id',
  'product_not_found',
  'invalid_tax_rate',
  'invalid_option',
  'invalid_metadata',
  'metadata_too_large',
  'timer_not_supported',
  'quantity_zero',
  'line_fiscalized',
  'line_quantity_not_editable',
  'cover_line_readonly',
  'last_line_not_removable',
  'paid_exceeds_total',
  'negative_total',
  'device_ticket_open',
  'sale_locked',
  // Eklentinin satış kilidi bu işlemi kilitliyor — `sale_locked` (personel kilidi) ile AYNI DEĞİL.
  // Ayrıntı: `ApiError.saleOperationLock` + models/saleLock.
  'sale_operation_locked',
  'fiscal_document_issued',
] as const;

/** Satır uçlarının bilinen makine hata kodu. */
export type SaleLineErrorCode = (typeof SALE_LINE_ERROR_CODES)[number];

const LINE_CODE_SET: ReadonlySet<string> = new Set(SALE_LINE_ERROR_CODES);

/** Değer bilinen bir satır ucu hata kodu mu? (`ApiError.errorCode` daraltması için.) */
export function isSaleLineErrorCode(value: unknown): value is SaleLineErrorCode {
  return typeof value === 'string' && LINE_CODE_SET.has(value);
}

/** Üç ucun ORTAK gövde alanları. */
export interface SaleLineWriteBase {
  /** Açık paketin/masanın kimliği (`packets/get` · `tables/get` → `id`). */
  id: string;
  /**
   * ZORUNLU, 1–128 karakter. Kapsam: eklenti + anahtar; saklama 24 saat.
   * - Aynı anahtar + aynı gövde → ilk yanıt döner (`replayed: true`); yazma, sürüm artışı ve olay YOK.
   * - Aynı anahtar + farklı gövde (ya da başka uç) → 409 `idempotency_key_reused`.
   * - Reddedilen (4xx) istek anahtarı TÜKETMEZ: düzeltip aynı anahtarla yeniden gönderebilirsin.
   * Ağ hatasında aynı anahtarla yeniden dene; yeni bir işlem için yeni anahtar üret.
   */
  idempotencyKey: string;
  /**
   * Ops. — tam sayı ≥ 0. Satışın şu anki `revision`'ı bu değer değilse 409 `revision_conflict`
   * (yanıtta `currentRevision`) ve hiçbir şey yazılmaz. Değeri `get`/`open` yanıtındaki `revision`'dan al.
   * ⚠️ Sayaç her masa oturumunda yeniden başlar → `expectedUuid` ile birlikte gönder.
   */
  expectedRevision?: number;
  /** Ops. — satışın `uuid`'si değişmişse (kapanıp yeniden açılmış) 409 `session_changed`. */
  expectedUuid?: string;
}

/** `add-lines` gövdesi — her öğe YENİ satır açar (aynı ürün birleştirilmez). */
export interface AddLinesInput extends SaleLineWriteBase {
  /** 1–50 satır; `packets/create` sepet satırıyla aynı şekil. Fiyat beyan edilemez. */
  items: CartLine[];
}

/** `set-line-quantity` gövdesi. */
export interface SetLineQuantityInput extends SaleLineWriteBase {
  /** Hedef satır (`orders[].lineId`). Kuver satırı (`kuver`) hedeflenemez → 400 `cover_line_readonly`. */
  lineId: string;
  /**
   * Yeni adet: 0,001 – 9999. `0` → 400 `quantity_zero` (satırı çıkarmak için `removeLines`).
   * Tartısız ürün: pozitif tam sayı ya da yarım porsiyon `0.5` / `1.5`; tartılı ürün: en çok 3 ondalık.
   * Azaltmada düşen adet de aynı kurala uymalı (3 → 0.5 tek adımda 400; 3 → 1 → 0.5 iki adımda geçer).
   */
  quantity: number;
}

/** `remove-lines` gövdesi — satırlar iptal kaydı olarak tutulur (izsiz silme yok). */
export interface RemoveLinesInput extends SaleLineWriteBase {
  /** 1–50 tekrarsız satır kimliği. Kuver ve son ürün satırı çıkarılamaz. */
  lineIds: string[];
}

/** Yanıttaki satır özeti — işlemin dokunduğu satırlar (ekleme: yeni satırlar · adet: kalan satır · çıkarma: çıkan satırlar). */
export interface SaleLineSummary {
  lineId: string | null;
  productId: string | null;
  quantity: number | null;
}

/** Üç ucun ORTAK başarılı yanıtı (paket = masa). */
export interface SaleLineResult {
  /** Satışın kimliği (gönderdiğin `id`). */
  id: string;
  uuid: string | null;
  /** Yazım SONRASI sürüm — sonraki çağrıda `expectedRevision` olarak gönder. */
  revision: number;
  total: number;
  paid: number;
  lines: SaleLineSummary[];
  /** `true` → aynı anahtarla tekrar gönderim; yazma yapılmadı, ilk yanıt döndü. */
  replayed: boolean;
  [extra: string]: unknown;
}

const KNOWN_RESULT_KEYS: ReadonlySet<string> = new Set(['id', 'uuid', 'revision', 'total', 'paid', 'lines', 'replayed']);

function record(raw: unknown, what: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`${what}: nesne bekleniyordu`);
  return raw as Record<string, unknown>;
}

function num(src: Record<string, unknown>, key: string, what: string): number {
  const v = src[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(`${what}.${key}: sayı bekleniyordu`);
  return v;
}

const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);

function parseLine(raw: unknown): SaleLineSummary {
  const src = record(raw, 'lines[]');
  return {
    lineId: strOrNull(src.lineId),
    productId: strOrNull(src.productId),
    quantity: typeof src.quantity === 'number' && Number.isFinite(src.quantity) ? src.quantity : null,
  };
}

/**
 * Satır ucu yanıtını açıkça eşler (§18.4). `id`/`revision`/`total`/`paid` yoksa `TypeError`;
 * tanınmayan üst-seviye alan taşınır.
 */
export function parseSaleLineResult(raw: unknown): SaleLineResult {
  const src = record(raw, 'saleLineResult');
  if (typeof src.id !== 'string') throw new TypeError('saleLineResult.id: string bekleniyordu');
  if (!Array.isArray(src.lines)) throw new TypeError('saleLineResult.lines: dizi bekleniyordu');
  return {
    ...passthroughUnknown(src, KNOWN_RESULT_KEYS),
    id: src.id,
    uuid: strOrNull(src.uuid),
    revision: num(src, 'revision', 'saleLineResult'),
    total: num(src, 'total', 'saleLineResult'),
    paid: num(src, 'paid', 'saleLineResult'),
    lines: src.lines.map(parseLine),
    replayed: src.replayed === true,
  };
}
