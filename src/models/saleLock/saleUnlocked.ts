// `sale.unlocked` olay gövdesi.
// Kaynak (koddan teyitli): Restomenum firebase 869a8164d `v3/plugins/notifications/saleUnlocked.js`; `closed`: d1e8e300d.
// YALNIZ kilidin sahibine gider. Zarf `actor` / `sequence` taşımaz; `id` = `sale_unlocked_<hat>_<sıra>` → id ile dedup.
import { passthroughUnknown } from '../passthrough.js';
import { stringList } from './saleLock.js';

/** Kilidi kim açtı: işletme yöneticisi ya da eklentinin kendisi. Kapalı küme değil. */
export type SaleUnlockedBy = 'manager' | 'plugin';

/** `sale.unlocked` → `data`. Kurulumda `sales:lock` yoksa `data` boş gelir (`{}`). */
export interface SaleUnlockedPayload {
  saleType: 'table' | 'packet';
  /** `tableId` / `packetId`; `closed:true` ise kapanan kaydın kimliği. */
  saleId: string;
  /** `true` → kilit kapanmış hesaptan kalktı; satışı `uuid` ile eşleştir. Alan gelmezse (eski bildirim) `false`. */
  closed: boolean;
  /** Satış oturumu — kilidi koyarken gönderdiğin `uuid` ile karşılaştır. */
  uuid: string;
  /** Bu açmada kalkan işlemler. */
  operations: string[];
  /** Hâlâ kilitli işlemler; boşsa kilit tamamen kalktı. */
  remainingOperations: string[];
  documentNo: string | null;
  by: { role: SaleUnlockedBy | string };
  /** Yöneticinin gerekçesi; eklenti açmasında `null`. Müşteri verisi izni yoksa gelmez (`null`). */
  reason: string | null;
  /** Açma yazımının satış sürümü. */
  revision: number;
  /** Açma zamanı (epoch ms). */
  at: number;
  [extra: string]: unknown;
}

const KNOWN_KEYS: ReadonlySet<string> = new Set([
  'saleType', 'saleId', 'closed', 'uuid', 'operations', 'remainingOperations', 'documentNo', 'by', 'reason', 'revision', 'at',
]);


function requiredString(src: Record<string, unknown>, key: string): string {
  const v = src[key];
  if (typeof v !== 'string' || v.length === 0) throw new TypeError(`sale.unlocked.${key}: string bekleniyordu`);
  return v;
}

function requiredNumber(src: Record<string, unknown>, key: string): number {
  const v = src[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(`sale.unlocked.${key}: sayı bekleniyordu`);
  return v;
}

/**
 * `sale.unlocked` gövdesini açıkça eşler (§18.4). Boş gövde (`sales:lock` yok) → `null`.
 * Zorunlu alan eksik ya da tipi yanlışsa `TypeError`; tanınmayan üst-seviye alan taşınır.
 */
export function parseSaleUnlockedPayload(raw: unknown): SaleUnlockedPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('sale.unlocked: nesne bekleniyordu');
  const src = raw as Record<string, unknown>;
  if (Object.keys(src).length === 0) return null;
  const saleType = src.saleType;
  if (saleType !== 'table' && saleType !== 'packet') throw new TypeError("sale.unlocked.saleType: 'table' | 'packet' bekleniyordu");
  if (src.closed !== undefined && typeof src.closed !== 'boolean') throw new TypeError('sale.unlocked.closed: boolean bekleniyordu');
  const by = src.by;
  const role = by && typeof by === 'object' && !Array.isArray(by) ? (by as Record<string, unknown>).role : undefined;
  if (typeof role !== 'string') throw new TypeError('sale.unlocked.by.role: string bekleniyordu');
  return {
    ...passthroughUnknown(src, KNOWN_KEYS),
    saleType,
    saleId: requiredString(src, 'saleId'),
    closed: src.closed ?? false,
    uuid: requiredString(src, 'uuid'),
    operations: stringList(src.operations, 'sale.unlocked.operations'),
    // Eksik liste [] sayılmaz: [] "kilit tamamen kalktı" demektir.
    remainingOperations: stringList(src.remainingOperations, 'sale.unlocked.remainingOperations'),
    documentNo: typeof src.documentNo === 'string' ? src.documentNo : null,
    by: { role },
    reason: typeof src.reason === 'string' ? src.reason : null,
    revision: requiredNumber(src, 'revision'),
    at: requiredNumber(src, 'at'),
  };
}
