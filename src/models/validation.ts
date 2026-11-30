// Kuru çalıştırma (dry-run) — `create` gövdesini YAZMADAN doğrular; paket ve masa AYNI sözleşme:
//   POST /plugin-api/packets/validate   (gövde = packets/create)
//   POST /plugin-api/tables/validate    (gövde = tables/create)       (scope: orders:write · hız kovası: validate)
//
// Kaynak (koddan teyitli): Restomenum `v3/plugins/api/validatePacket.js` (`FINDING_CODES`, `buildResult`,
// `schemaFinding`, `lineRef`) + `validateTable.js` (`TABLE_FINDING_CODES`).
// Bulgu varsa HTTP 200 + `valid:false`; 4xx yalnız çağrının kendisi geçersizse (ör. kapsam yok).
// ⚠️ Başarılı kuru çalıştırma gerçek çağrının başarılı olacağını GARANTİ ETMEZ (arada masa açılabilir,
// katalog değişebilir). Kuru çalıştırma hiçbir şey yazmaz: satış, belge numarası, tekrar kaydı, olay yok.
import { passthroughUnknown } from './passthrough.js';

/** Bulgu kodları — paket kümesi + masaya özgü iki kod. Platform yeni kod ekleyebilir (tanımadığını genel ret say). */
export const VALIDATION_FINDING_CODES = [
  'schema_invalid',
  'server_not_found',
  'callback_url_invalid',
  'product_unknown',
  'tax_rate_invalid',
  'line_id_invalid',
  'line_id_duplicate',
  'metadata_invalid',
  'option_unknown',
  'option_ambiguous',
  'option_duplicate',
  'option_invalid',
  'payment_methods_not_configured',
  'payment_method_unknown',
  'payment_line_id_invalid',
  'payment_line_id_duplicate',
  'payment_metadata_invalid',
  'overpaid',
  // Yalnız tables/validate:
  'table_not_in_floor_plan',
  'table_already_open',
] as const;

export type ValidationFindingCode = (typeof VALIDATION_FINDING_CODES)[number];

/** Tek bulgu. Sepet satırına ait bulgularda satır adresi (`lineIndex`, beyan ettiysen `lineId`, `productId`) gelir. */
export interface ValidationFinding {
  /** Bilinen kodlar {@link ValidationFindingCode}; bilinmeyen kod string olarak taşınır. */
  code: ValidationFindingCode | (string & {});
  message: string;
  /** İhlalin gövdedeki yolu (ör. `cart.0.quantity`, `tableId`). */
  path?: string;
  lineIndex?: number;
  lineId?: string | null;
  productId?: string | null;
  [extra: string]: unknown;
}

export interface ValidationResult {
  /** Her zaman `true` — yanlış uca konuşmadığının ikinci emniyeti. */
  dryRun: true;
  valid: boolean;
  findings: ValidationFinding[];
  /** Yalnız gövde tamamen temizse — gerçek çağrının üreteceği tutar (masada kuver dahil). */
  totals?: { total: number; paid: number };
  [extra: string]: unknown;
}

const KNOWN_RESULT_KEYS: ReadonlySet<string> = new Set(['dryRun', 'valid', 'findings', 'totals']);
const KNOWN_FINDING_KEYS: ReadonlySet<string> = new Set(['code', 'message', 'path', 'lineIndex', 'lineId', 'productId']);

function record(raw: unknown, what: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`${what}: nesne bekleniyordu`);
  return raw as Record<string, unknown>;
}

function parseFinding(raw: unknown): ValidationFinding {
  const src = record(raw, 'findings[]');
  if (typeof src.code !== 'string') throw new TypeError('findings[].code: string bekleniyordu');
  const out: ValidationFinding = {
    ...passthroughUnknown(src, KNOWN_FINDING_KEYS),
    code: src.code,
    message: typeof src.message === 'string' ? src.message : '',
  };
  if (typeof src.path === 'string') out.path = src.path;
  if (typeof src.lineIndex === 'number' && Number.isInteger(src.lineIndex)) out.lineIndex = src.lineIndex;
  if (typeof src.lineId === 'string' || src.lineId === null) out.lineId = src.lineId;
  if (typeof src.productId === 'string' || src.productId === null) out.productId = src.productId;
  return out;
}

/** `packets/validate` · `tables/validate` yanıtını açıkça eşler (§18.4). `valid`/`findings` yoksa `TypeError`. */
export function parseValidationResult(raw: unknown): ValidationResult {
  const src = record(raw, 'validationResult');
  if (typeof src.valid !== 'boolean') throw new TypeError('validationResult.valid: boolean bekleniyordu');
  if (!Array.isArray(src.findings)) throw new TypeError('validationResult.findings: dizi bekleniyordu');
  const out: ValidationResult = {
    ...passthroughUnknown(src, KNOWN_RESULT_KEYS),
    dryRun: true,
    valid: src.valid,
    findings: src.findings.map(parseFinding),
  };
  const t = src.totals;
  if (t && typeof t === 'object' && !Array.isArray(t)) {
    const r = t as Record<string, unknown>;
    if (typeof r.total === 'number' && typeof r.paid === 'number') out.totals = { total: r.total, paid: r.paid };
  }
  return out;
}
