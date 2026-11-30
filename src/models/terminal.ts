// Ödeme terminalleri — SAĞLAYICI yüzeyi (`capability:payment.terminal:provide`).
//
// ⚠️ KİMLİK KARIŞTIRMAYIN: bu iki uç **kurulum anahtarıyla** (install API key) çağrılır, yani
// `RestomenumClient`'ın kendi kimliğiyle. Cihazın kullandığı uçlar (`payments/{id}`,
// `payments/{id}/result`, `payments/ticket-cancel/result`) **cihaz oturum JWT'si** ister ve bu
// istemcide BİLEREK yoktur — aynı nesneye koymak, yanlış kimlikle çağırıp `401` almanın en kolay
// yolu olurdu.

import { passthroughUnknown } from './passthrough.js';
import type { TerminalEnrolledPayload } from './eventPayloads.js';

/**
 * Terminal yetenek sözlüğü — **SABİT**. Yeni bir işlem türü ekleyemezsin; yalnız hangilerini
 * karşıladığını beyan edersin.
 *
 * ⚠️ Sözlük dışı **tek** bir değer **tüm isteği** reddettirir
 * (`400 plugin.terminal.capabilitiesUnknown`, reddedilen değerler `fields` dizisinde).
 * Bu katılık bu alana ÖZGÜDÜR — iptal sonucundaki `info`/`reason` alanlarında tanınmayan değer
 * sessizce yok sayılır; birinden diğerine genelleme yapma.
 */
export const TERMINAL_CAPABILITIES = [
  'sale.card',
  'sale.cash',
  // ── Para TAHSİL EDEN diğer türler ──────────────────────────────────────────
  // ⛔ Adlar ANLAMA göre: cihazın sayısal tür kodu sözleşmeye GİRMEZ (başka bir cihaz aynı türü
  // farklı sayıyla gönderebilir). Eşleme cihaz kodu ↔ op sizin işinizdir.
  'sale.mealVoucher',
  'sale.giftVoucher',
  'sale.points',
  // `sale.qr` DEĞİL: QR bir TAŞIMA aracı; aynı cüzdan NFC ile de ödetebilir. Ad, müşterinin
  // ÖDEDİĞİ ARACI söyler.
  'sale.mobileWallet',
  'sale.bankTransfer',
  // `check` DEĞİL — bu depoda "check" doğrulama anlamında kullanılıyor.
  'sale.cheque',
  'void',
  'refund',
  'status',
] as const;

/** {@link TERMINAL_CAPABILITIES} üyesi. */
export type TerminalCapability = (typeof TERMINAL_CAPABILITIES)[number];

/** Sözlük üyeliği — beyan göndermeden önce kendi listeni buradan süz. */
export function isTerminalCapability(value: unknown): value is TerminalCapability {
  return typeof value === 'string' && (TERMINAL_CAPABILITIES as readonly string[]).includes(value);
}

/**
 * `GET /plugin-api/terminals/list` satırı.
 *
 * Alan listesi platform tarafında **bilinçli olarak dardır**: cihaz adresi, kilidi tutan personel
 * ve kiracı politikası bu yüzeye çıkmaz. Tanınmayan alanlar yine de taşınır ({@link passthroughUnknown}).
 */
export interface Terminal {
  /** Terminal kimliği — yetenek beyanında ve cihaz bildirimlerinde (`POIID`) kullanılan değer. */
  id: string;
  /** İnsan okur etiket. */
  label: string;
  /**
   * Taşıma biçimi. Ölçülen tek değer `"local"`; sözlüğü platforma ait olduğu için union DEĞİL,
   * `string` — bilinmeyen bir değeri tip hatasına çevirmek, çalışan kodu kırmaktan başka bir şey
   * yapmazdı.
   */
  transport: string;
  /** Pazar (bkz. `MARKETS`) — sağlayıcının beyanıyla uyuşmazsa runtime `424` verir. */
  market: string;
  /** Bu terminali taşıyan cihazın kimliği (`connectors/list` ile eşleşir). */
  connectorId: string;
  /** Platformda kayıtlı yetenek beyanı — `terminals/capabilities` ile yazdığın liste. */
  capabilities: string[];
  /** Tahsilatın hangi ödeme yöntemine yazılacağı. */
  paymentMethodId: string;
  /** Terminal kullanılabilir durumda mı. */
  active: boolean;
  /**
   * ⚠️ **Cihazın müsaitliği DEĞİL** — devam eden bir **ödeme denemesinin kilidi**. Alan adı
   * yanıltıcıdır; `busy:false` "cihaz ayakta" demek değildir, "şu an bir deneme kilidi yok"
   * demektir. Cihazın yaşadığını buradan çıkarma.
   */
  busy: boolean;
  [extra: string]: unknown;
}

/**
 * Bir ödeme yöntemine **eşlenebilen** işlemler — {@link TERMINAL_CAPABILITIES}'in **DAR** alt kümesi.
 *
 * `void`/`refund`/`status` bir yönteme eşlenemez: onlar bir tahsilatın *üzerinde* çalışır, kasadaki
 * bir yönteme denk düşmezler. Yeteneği beyan etmiş olman da yetmez —
 * `capabilities:["sale.card","void"]` + `methods:[{op:"void"}]` yine `400 methodsOpInvalid`.
 *
 * ⚠️ Eşlenen yöntemin TÜRÜ de tutmalı: `sale.cash` yalnız `cash:true` yönteme, diğer tüm `sale.*`
 * yalnız `cash:false` yönteme bağlanır (`400 methodsOpMismatch`). Kiracı kaydında `cash` alanı
 * yoksa "nakit değil" sayılır — yani nakit eşlemesi AÇIK bir `cash:true` ister.
 */
export const MAPPABLE_OPS = [
  'sale.card', 'sale.cash',
  'sale.mealVoucher', 'sale.giftVoucher', 'sale.points', 'sale.mobileWallet',
  'sale.bankTransfer', 'sale.cheque',
] as const;

/** {@link MAPPABLE_OPS} üyesi — `methods[].op`'un tip düzeyindeki kapısı. */
export type MappableOp = (typeof MAPPABLE_OPS)[number];

/** Eşlenebilirlik süzgeci (çalışma zamanı karşılığı). */
export function isMappableOp(value: unknown): value is MappableOp {
  return typeof value === 'string' && (MAPPABLE_OPS as readonly string[]).includes(value);
}

/**
 * Yöntem/banka eşlemesi — kasadaki ödeme düğmeleri bundan üretilir.
 * Tekillik **(paymentMethodId, bankBkmId)** çiftindedir; en çok **32** eşleme.
 */
export interface TerminalMethodInput {
  /** Var olan bir ödeme yöntemi (yoksa `400 methodsUnknown`). */
  paymentMethodId: string;
  /**
   * İşlem — **iki kapıdan** geçmeli, yoksa `400 methodsOpInvalid`:
   * 1. eşlenebilir olmalı ({@link MAPPABLE_OPS} — tip bunu derlemede yakalar),
   * 2. **aynı istekteki** `capabilities` içinde bulunmalı (bunu ancak sen sağlayabilirsin:
   *    `methods`'u `capabilities`'ten türet, bağımsız kurma).
   *
   * Ayrıca yöntemin **türüyle** uyuşmalı — uyuşmazsa `400 methodsOpMismatch`.
   */
  op: MappableOp;
  /** ⚠️ **YALNIZ `sale.card`'da**; nakit yönteme banka bağlamak `400 methodsBankNotAllowed`. */
  bankBkmId?: number;
  /** Görünen banka adı, ≤64 karakter. */
  bankName?: string;
}

/** Yanıtta dönen (saklanan) eşleme. `op` platform sözlüğüne ait olduğu için `string`. */
export interface TerminalMethod {
  paymentMethodId: string;
  op: string;
  bankBkmId?: number;
  bankName?: string;
  [extra: string]: unknown;
}

/** `POST /plugin-api/terminals/capabilities` girdisi. */
export interface DeclareCapabilitiesInput {
  /** `terminals/list`'ten gelen `id`. Boş dize de reddedilir (trim ediliyor). */
  terminalId: string;
  /** Sözlükten seçilmiş liste — {@link isTerminalCapability} ile süz. */
  capabilities: readonly TerminalCapability[];
  /**
   * Yöntem/banka eşlemeleri — **isteğe bağlı ve `capabilities` ile AYNI kurala tabi DEĞİL**:
   * alan yoksa saklanan **korunur**, `[]` **temizler**. (`capabilities` ise her çağrıda
   * zorunludur; atlamak `400 plugin.terminal.capabilitiesInvalid` verir.)
   */
  methods?: readonly TerminalMethodInput[];
  /**
   * İsteğe bağlı ayar sürümü (1 … 9007199254740991). Gönderilmezse denetim yok (eski davranış).
   * Saklanandan büyük değilse `409 plugin.terminal.staleWrite`, hiçbir şey yazılmaz
   * ({@link ApiError.currentSettingsVersion}). `terminals/setup` ile AYNI sayacı paylaşır: arka arkaya
   * iki uca yazarken her istek öncekinden büyük numara taşımalı.
   * ⚠️ Platform bu alanı desteklemeden önce GÖNDERME (eski `terminals/setup` 400 `unknownField` verir).
   */
  settingsVersion?: number;
}

/**
 * `POST /plugin-api/terminals/capabilities` yanıtı.
 *
 * ⚠️ **Yazdığın liste ile dönen liste aynı olmayabilir** (platform sıralar/tekilleştirir).
 * Kendi kaydını **yanıttan** güncelle, gönderdiğin diziden değil.
 */
export interface DeclaredCapabilities {
  terminalId: string;
  capabilities: string[];
  /**
   * **Saklanan** eşlemeler — bu çağrıda `methods` göndermemiş olsan bile döner. Kendi kaydını
   * gönderdiğin gövdeden değil **buradan** güncelle.
   */
  methods?: TerminalMethod[];
  /**
   * Yetenek küçüldüğü için **budanan** eşlemelerin düğme kimlikleri
   * (`<paymentMethodId>#<bankBkmId>`, bankasızda yalnız `<paymentMethodId>`).
   *
   * ⚠️ **Yalnız budama olduğunda bulunur.** Yok sayarsan kayıp eşleme sana ancak satış anında
   * `400 plugin.payment.bankNotDeclared` olarak, yani **günler sonra ve başka bir yüzeyde** görünür.
   */
  droppedMethods?: string[];
  /** Yalnız istekte `settingsVersion` gönderildiyse döner — yazılan sürüm. */
  settingsVersion?: number;
  [extra: string]: unknown;
}

// ── Eşleyiciler ───────────────────────────────────────────────────────────────
// §18.4: yeni uçlar `as T` ile geçilmez. Zorunlu alan yoksa `throw`, tipi tutmayana varsayılan,
// tanınmayan üst-seviye alan taşınır.

function asRecord(raw: unknown, what: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError(`${what}: nesne bekleniyordu, ${raw === null ? 'null' : typeof raw} geldi`);
  }
  return raw as Record<string, unknown>;
}

function str(source: Record<string, unknown>, key: string, what: string): string {
  const v = source[key];
  if (typeof v !== 'string') throw new TypeError(`${what}.${key}: string bekleniyordu`);
  return v;
}

/** `string[]` — dizi değilse boş dizi (yokluk ile boş listeyi ayırmak çağıranın işi değil burada). */
function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

const KNOWN_TERMINAL_KEYS: ReadonlySet<string> = new Set([
  'id', 'label', 'transport', 'market', 'connectorId', 'capabilities', 'paymentMethodId', 'active', 'busy',
]);

/** Tek terminal satırını eşler. `id` yoksa `TypeError`. */
export function parseTerminal(raw: unknown): Terminal {
  const src = asRecord(raw, 'terminal');
  return {
    ...passthroughUnknown(src, KNOWN_TERMINAL_KEYS),
    id: str(src, 'id', 'terminal'),
    label: typeof src.label === 'string' ? src.label : '',
    transport: typeof src.transport === 'string' ? src.transport : '',
    market: typeof src.market === 'string' ? src.market : '',
    connectorId: typeof src.connectorId === 'string' ? src.connectorId : '',
    capabilities: strList(src.capabilities),
    paymentMethodId: typeof src.paymentMethodId === 'string' ? src.paymentMethodId : '',
    active: src.active === true,
    busy: src.busy === true,
  };
}

/** `terminals/list` gövdesini eşler. Dizi değilse `TypeError`. */
export function parseTerminalList(raw: unknown): Terminal[] {
  if (!Array.isArray(raw)) throw new TypeError('terminals/list: dizi bekleniyordu');
  return raw.map(parseTerminal);
}

const KNOWN_METHOD_KEYS: ReadonlySet<string> = new Set(['paymentMethodId', 'op', 'bankBkmId', 'bankName']);

/** Tek eşlemeyi eşler. `paymentMethodId` yoksa `TypeError`. */
function parseTerminalMethod(raw: unknown): TerminalMethod {
  const src = asRecord(raw, 'method');
  const out: TerminalMethod = {
    ...passthroughUnknown(src, KNOWN_METHOD_KEYS),
    paymentMethodId: str(src, 'paymentMethodId', 'method'),
    op: typeof src.op === 'string' ? src.op : '',
  };
  // Opsiyoneller: tipi tutmuyorsa alanı HİÇ koyma — `bankBkmId: NaN` gibi bir değer,
  // "banka yok" ile "banka bozuk"u ayırt edilemez kılardı.
  if (typeof src.bankBkmId === 'number' && Number.isFinite(src.bankBkmId)) out.bankBkmId = src.bankBkmId;
  if (typeof src.bankName === 'string') out.bankName = src.bankName;
  return out;
}

const KNOWN_DECLARED_KEYS: ReadonlySet<string> = new Set([
  'terminalId', 'capabilities', 'methods', 'droppedMethods', 'settingsVersion',
]);

/** `terminals/capabilities` yanıtını eşler. */
export function parseDeclaredCapabilities(raw: unknown): DeclaredCapabilities {
  const src = asRecord(raw, 'terminals/capabilities');
  const out: DeclaredCapabilities = {
    ...passthroughUnknown(src, KNOWN_DECLARED_KEYS),
    terminalId: str(src, 'terminalId', 'terminals/capabilities'),
    capabilities: strList(src.capabilities),
  };
  // `methods`/`droppedMethods` YOKLUĞU anlamlıdır (bkz. arayüz notları) — dizi değilse alanı
  // uydurma, hiç koyma.
  if (Array.isArray(src.methods)) out.methods = src.methods.map(parseTerminalMethod);
  if (Array.isArray(src.droppedMethods)) out.droppedMethods = strList(src.droppedMethods);
  if (Number.isSafeInteger(src.settingsVersion)) out.settingsVersion = src.settingsVersion as number;
  return out;
}

const KNOWN_ENROLLED_KEYS: ReadonlySet<string> = new Set([
  'terminalId', 'connectorId', 'platform', 'created', 'bindingVersion', 'terminalCreatedAt', 'enrolledAt',
]);

function safeInt(source: Record<string, unknown>, key: string, what: string): number {
  const v = source[key];
  if (!Number.isSafeInteger(v)) throw new TypeError(`${what}.${key}: güvenli tam sayı bekleniyordu`);
  return v as number;
}

/**
 * `terminal.enrolled` olayının `data` alanını eşler.
 *
 * - `{}` → `null`: kurulumda `terminals:read`/`terminals:write` yok, platform veri göndermedi.
 * - `terminalId`/`connectorId` yoksa ya da `bindingVersion`/`terminalCreatedAt` güvenli tam sayı
 *   değilse `TypeError` — sıralama bu iki sayıya dayanır, bozuk değerle karar verilmez.
 * - `platform` yalnız `string | null`; `created` yalnız gerçek `true` ile `true`.
 * - `enrolledAt` yalnız bilgidir; bozuksa `0` olur (sıralamada kullanılmaz).
 */
export function parseTerminalEnrolledPayload(raw: unknown): TerminalEnrolledPayload | null {
  const src = asRecord(raw, 'terminal.enrolled');
  if (Object.keys(src).length === 0) return null;
  const what = 'terminal.enrolled';
  return {
    ...passthroughUnknown(src, KNOWN_ENROLLED_KEYS),
    terminalId: str(src, 'terminalId', what),
    connectorId: str(src, 'connectorId', what),
    platform: typeof src.platform === 'string' ? src.platform : null,
    created: src.created === true,
    bindingVersion: safeInt(src, 'bindingVersion', what),
    terminalCreatedAt: safeInt(src, 'terminalCreatedAt', what),
    enrolledAt: Number.isSafeInteger(src.enrolledAt) ? (src.enrolledAt as number) : 0,
  };
}

// ── terminals/setup ───────────────────────────────────────────────────────────

/**
 * `POST /plugin-api/terminals/setup` gövdesi — YALNIZ bu alanlar (başka alan, `market` dahil →
 * `400 plugin.payment.unknownField`). Pazar eklentinin `provides[]` beyanından gelir.
 */
export interface SetupTerminalInput {
  /** `terminals/list`'ten gelen `id` (`^[A-Za-z0-9._:-]{1,128}$`). */
  terminalId: string;
  /** Kiracının ödeme yöntemlerinde gerçekten olan kimlik (1–128 karakter). */
  paymentMethodId: string;
  /** İsteğe bağlı; `terminals/capabilities` ile AYNI terminal başına sayaç. */
  settingsVersion?: number;
}

/** Yanıttaki terminal özeti — adres, kilit ve yetenekler bilerek dönmez. */
export interface TerminalSetupSummary {
  terminalId: string;
  active: boolean;
  setupState: string;
  missingSetup: string[];
  market: string;
  paymentMethodId: string;
  transport: string;
  [extra: string]: unknown;
}

/** `terminals/setup` 200 yanıtının `data`'sı. */
export interface TerminalSetupResult {
  terminal: TerminalSetupSummary;
  /** `false` = kayıt zaten aynıydı, hiçbir şey değişmedi. */
  written: boolean;
  /** Yalnız istekte `settingsVersion` gönderildiyse bulunur. */
  settingsVersion?: number;
  [extra: string]: unknown;
}

const KNOWN_SETUP_SUMMARY_KEYS: ReadonlySet<string> = new Set([
  'terminalId', 'active', 'setupState', 'missingSetup', 'market', 'paymentMethodId', 'transport',
]);
const KNOWN_SETUP_RESULT_KEYS: ReadonlySet<string> = new Set(['terminal', 'written', 'settingsVersion']);

function bool(source: Record<string, unknown>, key: string, what: string): boolean {
  const v = source[key];
  if (typeof v !== 'boolean') throw new TypeError(`${what}.${key}: boolean bekleniyordu`);
  return v;
}

function strArray(source: Record<string, unknown>, key: string, what: string): string[] {
  const v = source[key];
  if (!Array.isArray(v) || !v.every((item) => typeof item === 'string')) {
    throw new TypeError(`${what}.${key}: string dizisi bekleniyordu`);
  }
  return [...v] as string[];
}

/**
 * `terminals/setup` yanıtını eşler. Özetin bütün alanları ve `written` zorunludur: biri yoksa ya da
 * tipi tutmuyorsa `TypeError` (eksik `written` "kayıt zaten aynıydı" diye okunmasın; boş değer uydurulmaz).
 */
export function parseTerminalSetupResult(raw: unknown): TerminalSetupResult {
  const src = asRecord(raw, 'terminals/setup');
  const what = 'terminals/setup.terminal';
  const term = asRecord(src.terminal, what);
  const out: TerminalSetupResult = {
    ...passthroughUnknown(src, KNOWN_SETUP_RESULT_KEYS),
    terminal: {
      ...passthroughUnknown(term, KNOWN_SETUP_SUMMARY_KEYS),
      terminalId: str(term, 'terminalId', what),
      active: bool(term, 'active', what),
      setupState: str(term, 'setupState', what),
      missingSetup: strArray(term, 'missingSetup', what),
      market: str(term, 'market', what),
      paymentMethodId: str(term, 'paymentMethodId', what),
      transport: str(term, 'transport', what),
    },
    written: bool(src, 'written', 'terminals/setup'),
  };
  if (src.settingsVersion !== undefined) out.settingsVersion = safeInt(src, 'settingsVersion', 'terminals/setup');
  return out;
}
