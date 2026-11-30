// Satış kilidi (sale lock).
//   POST /plugin-api/{tables|packets}/lock     (scope: sales:lock — YÜKSEK YETKİ · hız kovası: write)
//   POST /plugin-api/{tables|packets}/unlock
//
// Kaynak (koddan teyitli): Restomenum firebase 869a8164d — `v3/plugins/api/saleLock/lockRequest.js`
// (gövde), `lockDecision.js` (409 kodları), `helpers/saleLock/saleLock.js` `saleLockView` (kilit görünümü); `sale.reopen`: d1e8e300d.
import { passthroughUnknown } from '../passthrough.js';

/** Kilitlenebilen işlemler. Hesap kapatma kilitlenemez. `sale.reopen` açıkken konur; kapanan hesabın geri açılmasını ve silinmesini durdurur. */
export const SALE_LOCK_OPERATIONS = [
  'order.add',
  'order.edit',
  'order.cancel',
  'sale.move',
  'payment.add',
  'payment.cancel',
  'sale.reopen',
] as const;

/** Kilitlenebilen işlem. */
export type SaleLockOperation = (typeof SALE_LOCK_OPERATIONS)[number];

const OPERATION_SET: ReadonlySet<string> = new Set(SALE_LOCK_OPERATIONS);

/** Değer bilinen bir kilit işlemi mi? */
export function isSaleLockOperation(value: unknown): value is SaleLockOperation {
  return typeof value === 'string' && OPERATION_SET.has(value);
}

/**
 * Kilit uçlarının 409 kodları (gövdede hem `message` hem `code`). Kapalı küme DEĞİLDİR.
 * - `session_changed` — `uuid` satıştakiyle aynı değil (yeni müşteri). Satışı yeniden oku.
 * - `sale_locked_by_other` — kilit başka eklentinin ya da okunamıyor. Kilidin tek sahibi olur.
 * - `sale_lock_changed` — kilit başka belgenin → {@link import('../../errors.js').ApiError.currentDocumentNo}. Önce eskisini aç.
 * - `sale_timer_running` — hesapta süresi işleyen ürün var (yalnız kilitleme).
 * - `sale_payment_in_progress` — `payment.add` istendi, sonucu belli olmayan ödeme var (yalnız kilitleme):
 *   `paymentIds` + `retryable`; cihaz ödemesinde ayrıca `device` (`'inpos'` | `'beko'`).
 * - `idempotency_key_reused` — aynı anahtar başka gövdeyle kullanıldı.
 */
export const SALE_LOCK_ERROR_CODES = [
  'session_changed',
  'sale_locked_by_other',
  'sale_lock_changed',
  'sale_timer_running',
  'sale_payment_in_progress',
  'idempotency_key_reused',
] as const;
export type SaleLockErrorCode = (typeof SALE_LOCK_ERROR_CODES)[number];

/**
 * Kilit varken eklentinin DİĞER yazma uçlarının reddi. ⚠️ Kod uca göre farklı alandadır:
 * satır uçları ve `tables/update` → `code` (`ApiError.errorCode`); `update-orders` ve `update-payments`
 * → yalnız `message` (`ApiError.code`). {@link import('../../errors.js').isSaleOperationLocked} ikisine de bakar.
 * Personel kilidi `sale_locked` ile AYNI DEĞİLDİR.
 */
export const SALE_OPERATION_LOCKED = 'sale_operation_locked';

/** Kilit uçlarının ortak gövde alanları. */
export interface SaleLockInputBase {
  /** Satış oturumu (1–200; `get` yanıtındaki `uuid`). Farklıysa 409 `session_changed`. */
  uuid: string;
  /** ZORUNLU, 1–128. Aynı anahtar + aynı gövde → ilk yanıt (`replayed:true`, 24 saat); farklı gövde → 409. */
  idempotencyKey: string;
  /** Kilidin ait olduğu belge (1–64). Bir kilit = bir belge. */
  documentNo: string;
}

/** Kilitleme ortak alanları. */
export interface SaleLockOperationsInput extends SaleLockInputBase {
  /** En az 1, tekrarsız. Kilidin YENİ hâlidir (eski listeyle birleşmez). */
  operations: SaleLockOperation[];
  /** 1–200. ⚠️ Başka eklentilere de görünür — müşteri verisi YAZMA. */
  reason: string;
}

/** Açma ortak alanları. */
export interface SaleUnlockOperationsInput extends SaleLockInputBase {
  /** Ops. — yoksa kilidin TAMAMI kalkar; varsa yalnız bu işlemler. */
  operations?: SaleLockOperation[];
}

/** `tables/lock` gövdesi. */
export interface TableLockInput extends SaleLockOperationsInput {
  /** Açık masanın kimliği (≤200, `/` yok). */
  tableId: string;
}

/** `tables/unlock` gövdesi. */
export interface TableUnlockInput extends SaleUnlockOperationsInput {
  tableId: string;
}

/** `packets/lock` gövdesi. */
export interface PacketLockInput extends SaleLockOperationsInput {
  /** Açık paketin kimliği (≤200, `/` yok). */
  packetId: string;
}

/** `packets/unlock` gövdesi. */
export interface PacketUnlockInput extends SaleUnlockOperationsInput {
  packetId: string;
}

/**
 * Kilidin okuma görünümü — kilit/açma yanıtında ve `tables/get` · `packets/get`'te aynı şekil.
 * `valid:false` → kilit okunamıyor: yedi işlemin hepsi kilitli sayılır, `pluginName` dışındaki alanlar `null`.
 */
export interface SaleLock {
  valid: boolean;
  /** Kilitli işlemler. Platform yeni işlem ekleyebilir → bilinmeyen değer de korunur ({@link isSaleLockOperation}). */
  operations: string[];
  pluginId: string | null;
  /** Katalog adı; ad yoksa eklenti kimliği. İkisi de yoksa `null`. */
  pluginName: string | null;
  /** Serbest metin; müşteri verisi izni olmayan kurulumda gelmez (`null`). */
  reason: string | null;
  documentNo: string | null;
  /** İlk kilitleme (epoch ms) — aynı belge için yeniden kilitlemede korunur. */
  lockedAt: number | null;
  updatedAt: number | null;
  /** Son kilit yazımının satış sürümü. */
  revision: number | null;
  [extra: string]: unknown;
}

/** Kilit/açma ucunun başarılı yanıtı. */
export interface SaleLockResult {
  /** Satışın kimliği (gönderdiğin `tableId` / `packetId`). */
  id: string;
  tableId?: string;
  packetId?: string;
  /** Çağrıdan SONRAKİ hâl; kilit kalmadıysa `null`. */
  lock: SaleLock | null;
  /** `true` → aynı anahtarla tekrar; yazım yapılmadı, ilk yanıt döndü. */
  replayed: boolean;
  [extra: string]: unknown;
}

/** Diğer yazma uçlarının 409 `sale_operation_locked` gövdesindeki kısa kilit bilgisi. */
export interface SaleOperationLockInfo {
  /** Reddedilen işlem. */
  operation: string;
  reason: string | null;
  documentNo: string | null;
  pluginName: string | null;
}

const KNOWN_LOCK_KEYS: ReadonlySet<string> = new Set([
  'valid', 'operations', 'pluginId', 'pluginName', 'reason', 'documentNo', 'lockedAt', 'updatedAt', 'revision',
]);
const KNOWN_RESULT_KEYS: ReadonlySet<string> = new Set(['id', 'tableId', 'packetId', 'lock', 'replayed']);

function record(raw: unknown, what: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`${what}: nesne bekleniyordu`);
  return raw as Record<string, unknown>;
}

const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** İşlem listesi: dizi ve her öğe metin olmalı; değilse `TypeError` (eksik liste "kilit yok" sayılmasın). Bilinmeyen işlem adı korunur. */
export function stringList(v: unknown, what: string): string[] {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) throw new TypeError(`${what}: metin dizisi bekleniyordu`);
  return [...v];
}

/**
 * Kilit görünümünü açıkça eşler (§18.4). `null`/yok → `null` (okuma yanıtındaki isteğe bağlı alan için); nesne değilse ya da `valid` boolean
 * değilse `TypeError`. Tanınmayan üst-seviye alan taşınır.
 */
export function parseSaleLock(raw: unknown): SaleLock | null {
  if (raw === null || raw === undefined) return null;
  const src = record(raw, 'lock');
  if (typeof src.valid !== 'boolean') throw new TypeError('lock.valid: boolean bekleniyordu');
  return {
    ...passthroughUnknown(src, KNOWN_LOCK_KEYS),
    valid: src.valid,
    operations: stringList(src.operations, 'lock.operations'),
    pluginId: strOrNull(src.pluginId),
    pluginName: strOrNull(src.pluginName),
    reason: strOrNull(src.reason),
    documentNo: strOrNull(src.documentNo),
    lockedAt: numOrNull(src.lockedAt),
    updatedAt: numOrNull(src.updatedAt),
    revision: numOrNull(src.revision),
  };
}

/**
 * Okuma yanıtındaki (`tables/get`, `packets/get`) `lock` alanını {@link parseSaleLock} ile eşler: müşteri verisi izni
 * olmayan kurulumda mağaza `lock.reason`'ı SİLER — eşleme onu `null` yapar (tür `string | null` sözünü tutar). `lock`
 * gelmeyen (eski) yanıt olduğu gibi kalır. Satışın diğer alanları bu turda eşlenmez (§18.4 bilinen borç: `as T`).
 */
export function withMappedSaleLock<T>(raw: unknown): T {
  const src = record(raw, 'sale');
  if (!('lock' in src)) return src as T; // kilit alanı yok: eski yanıt (bilinen borç: gövdenin geri kalanı `as T`)
  return { ...src, lock: parseSaleLock(src.lock) } as T;
}

/**
 * Kilit/açma yanıtını açıkça eşler. `id` ya da `lock` alanı YOKSA `TypeError`: yalnız açık `null` "kilit yok"
 * demektir; gönderilmeyen alanı "kilit kalmadı" saymak eklentiyi yanıltırdı.
 */
export function parseSaleLockResult(raw: unknown): SaleLockResult {
  const src = record(raw, 'saleLockResult');
  if (typeof src.id !== 'string') throw new TypeError('saleLockResult.id: string bekleniyordu');
  if (!('lock' in src) || src.lock === undefined) throw new TypeError('saleLockResult.lock: alan bekleniyordu (kilit yoksa null)');
  const out: SaleLockResult = {
    ...passthroughUnknown(src, KNOWN_RESULT_KEYS),
    id: src.id,
    lock: parseSaleLock(src.lock),
    replayed: src.replayed === true,
  };
  if (typeof src.tableId === 'string') out.tableId = src.tableId;
  if (typeof src.packetId === 'string') out.packetId = src.packetId;
  return out;
}

/** 409 gövdesindeki `lock`'u kısa kilit bilgisine eşler; `operation` yoksa `undefined` (bu şekil değil). */
export function parseSaleOperationLockInfo(raw: unknown): SaleOperationLockInfo | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  if (typeof src.operation !== 'string') return undefined;
  return {
    operation: src.operation,
    reason: strOrNull(src.reason),
    documentNo: strOrNull(src.documentNo),
    pluginName: strOrNull(src.pluginName),
  };
}
