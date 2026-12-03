// Callback API istemcisi — install apiKey ile Restomenum'dan veri okur/yazar.
// REST hata kodlarını (404/400/403/409) ApiError'a çevirir; 429'da Retry-After taşır.
// Etkileşimler (event/action) yalnız id taşır → dolu veriyi bu istemciyle çek.
// Dönüş tipleri GERÇEK sandbox yanıtlarından modellenmiştir (§18.3).
import { ApiError } from '../errors.js';
import { resolveBaseUrl } from '../config.js';
import type { Environment } from '../config.js';
import type { Customer, CustomerPage } from '../models/customer.js';
import type { Terminal, DeclareCapabilitiesInput, DeclaredCapabilities, SetupTerminalInput, TerminalSetupResult } from '../models/terminal.js';
import { parseTerminalList, parseDeclaredCapabilities, parseTerminalSetupResult } from '../models/terminal.js';
import type { Packet, PacketSummary, PacketCreateResult, PacketUpdateResult, PacketPaymentsResult, CreatePacketInput, UpdatePacketPaymentsInput, PaymentStatusInput, PaymentStatusResult, ConnectorCodeResult, Connector, RevokeConnectorInput, ConnectorRevokeResult } from '../models/packet.js';
import type { Table, TableSummary, FloorPlanSection, CreateTableInput, TableCreateResult, TablePaymentsResult, UpdateTablePaymentsInput, UpdateTableInput, TableUpdateResult } from '../models/table.js';
import { parseTableUpdateResult } from '../models/table.js';
import type { AddLinesInput, SetLineQuantityInput, RemoveLinesInput, SaleLineResult } from '../models/saleLineOps.js';
import { parseSaleLineResult } from '../models/saleLineOps.js';
import type { TableLockInput, TableUnlockInput, PacketLockInput, PacketUnlockInput, SaleLockResult } from '../models/saleLock/saleLock.js';
import { parseSaleLockResult, withMappedSaleLock, parseSaleOperationLockInfo } from '../models/saleLock/saleLock.js';
import type { ValidationResult } from '../models/validation.js';
import { parseValidationResult } from '../models/validation.js';
import { parseProduct, parseProductList, type CreateProductInput, type Product, type UpdateProductInput } from '../models/product.js';
import type { UpdateProductTranslationsInput, UpdateProductTranslationsResult } from '../models/translations/productTranslations.js';
import { parseUpdateProductTranslationsResult } from '../models/translations/productTranslations.js';
import type { Category } from '../models/category.js';
import type { SetCatalogImageInput, RemoveCatalogImageInput, CatalogImageResult } from '../models/catalogImages/catalogImage.js';
import { parseCatalogVisibilityResult, type CatalogVisibilityResult, type SetCatalogVisibilityInput } from '../models/catalogVisibility/catalogVisibility.js';
import { parseCatalogImageResult, buildSetImageForm } from '../models/catalogImages/catalogImage.js';
import type { PaymentMethod } from '../models/paymentMethod.js';
import type { Ingredient } from '../models/ingredient.js';
import type { User } from '../models/user.js';
import type { Purchase, CreatePurchaseInput, CreatePurchaseResult } from '../models/purchase.js';
import type { MessagingSendInput, MessagingSendResult, MessagingStatusReport, MessagingStatusReportResult } from '../models/messaging.js';
import type { NotifyStaffInput, NotifyStaffResult } from '../models/notify.js';
import type { InvoiceIssueInput, InvoiceIssueResult, InvoiceStatusReport } from '../models/invoice.js';
import type { FiscalDeInput, FiscalDeResult } from '../models/fiscal.js';
import type { CapabilityInvokeResult, CapabilityStatusResult, CapabilityStatusReport } from '../models/capability.js';
import type { DeleteResult } from '../models/common.js';

/** Bilinen capability id → { tüketici girdisi, invoke sonucu, sağlayıcı status raporu } eşlemesi. */
export interface CapabilityInvokeMap {
  'messaging.send': { input: MessagingSendInput; result: MessagingSendResult; status: MessagingStatusReport };
  'notify.staff': { input: NotifyStaffInput; result: NotifyStaffResult; status: never };
  'invoice.issue': { input: InvoiceIssueInput; result: InvoiceIssueResult; status: InvoiceStatusReport };
  // SENKRON — asenkron durum raporu yok (reportStatus çağrılamaz; /status ucu 404).
  'fiscal.de': { input: FiscalDeInput; result: FiscalDeResult; status: never };
}
type CapabilityInputOf<K extends string> = K extends keyof CapabilityInvokeMap ? CapabilityInvokeMap[K]['input'] : unknown;
type CapabilityResultOf<K extends string> = K extends keyof CapabilityInvokeMap ? CapabilityInvokeMap[K]['result'] : CapabilityInvokeResult;
type CapabilityStatusOf<K extends string> = K extends keyof CapabilityInvokeMap ? CapabilityInvokeMap[K]['status'] : CapabilityStatusReport;

/**
 * client.capabilities.invoke imzası — capability id'den girdi/sonuç tipi TÜRETİLİR (tek jenerik signature,
 * koşullu-tip map). Bilinen id'de yanlış payload DERLEME-ZAMANI yakalanır (fallback overload'ı yutmaz);
 * bilinmeyen/gelecek capability'de payload=unknown, sonuç=CapabilityInvokeResult.
 */
export interface CapabilityInvoke {
  <K extends string>(capabilityId: K, payload: CapabilityInputOf<K>): Promise<CapabilityResultOf<K>>;
}

/** client.capabilities.reportStatus imzası — SAĞLAYICI durum raporu; id'den report tipi türetilir (invoice.issue → InvoiceStatusReport). */
export interface CapabilityReportStatus {
  <K extends string>(capabilityId: K, report: CapabilityStatusOf<K>): Promise<CapabilityStatusResult>;
}

export interface ClientOptions {
  apiKey: string;
  environment?: Environment;
  baseUrl?: string;
  /** Test/SSR için özel fetch. Varsayılan: global fetch. */
  fetchImpl?: typeof fetch;
}

export interface ListResult<T> {
  data: T[];
  truncated?: boolean;
  total?: number;
}

export class RestomenumClient {
  readonly #base: string;
  readonly #apiKey: string;
  readonly #fetch: typeof fetch;

  constructor(options: ClientOptions) {
    this.#base = resolveBaseUrl(options);
    this.#apiKey = options.apiKey;
    this.#fetch = options.fetchImpl ?? fetch;
  }

  // ── Düşük seviye istek (tüm gövdeyi parse eder, hata kodlarını ApiError'a çevirir) ──
  async #requestEnvelope(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.#apiKey}` };
    // Çok parçalı form (görsel yükleme): içerik türünü sınır (boundary) ile fetch kendisi yazar.
    const isForm = body instanceof FormData;
    if (body !== undefined && !isForm) headers['content-type'] = 'application/json';
    const res = await this.#fetch(`${this.#base}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: isForm ? body : JSON.stringify(body) } : {}),
    });
    const parsed: unknown = await res.json().catch(() => undefined);
    // Gövde okunamayabilir ya da `null`/dizi/sayı olabilir: alanları okumadan önce nesne olduğu doğrulanır.
    const isObjectBody = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
    // Hata yanıtında bozuk gövde boş sayılır → durum + Retry-After yine ApiError'a gider.
    const json: Record<string, unknown> = isObjectBody ? (parsed as Record<string, unknown>) : {};
    // Başarı yanıtında bozuk gövde başarı SAYILMAZ (ör. silme sonucu doğrulanamadan "tamam" dönmesin).
    // ⚠️ Sonuç BELİRSİZDİR: yazım sunucuda olmuş olabilir → çağıran bunu "reddedildi" değil, ağ hatası
    // gibi ele alıp AYNI idempotency anahtarıyla yeniden denemeli (errorCode ile ayırt edilir).
    if (res.ok && !isObjectBody) {
      throw new ApiError('invalid_response_body', res.status, 'invalid_response_body', undefined, { errorCode: 'invalid_response_body' });
    }
    if (!res.ok || json.success === false) {
      // 429 de ortak yoldan geçer: gövdesi `internal` + `errorClass:quota` olan 429 hız sınırı DEĞİLDİR,
      // sınıfı ve `retryable` kararı korunmalı. Gövdede kod yoksa 429 eski davranışla `plugin.rateLimited` olur.
      const bodyCode = typeof json.message === 'string' ? json.message : undefined;
      const code = bodyCode ?? (res.status === 429 ? 'plugin.rateLimited' : undefined);
      // Başlık yoksa süre uydurulmaz (`Number(null)` 0 verirdi).
      const retryAfterHeader = res.headers.get('retry-after');
      // Boş başlık da "yok" sayılır (`Number('')` 0 verirdi → beklemeden yeniden deneme).
      const retryAfterNum = retryAfterHeader === null || retryAfterHeader.trim() === '' ? NaN : Number(retryAfterHeader);
      const retryAfter = Number.isFinite(retryAfterNum) && retryAfterNum >= 0 ? retryAfterNum : undefined;
      // Satır uçları ayrı bir makine `code`'u (+ çakışmada `currentRevision`) taşır — bkz. ApiError.
      const errorCode = typeof json.code === 'string' ? json.code : undefined;
      const currentRevision = typeof json.currentRevision === 'number' && Number.isInteger(json.currentRevision) ? json.currentRevision : undefined;
      // Terminal ayar yazımları: `409 plugin.terminal.staleWrite` saklanan sürümü taşır.
      const currentSettingsVersion = Number.isSafeInteger(json.currentSettingsVersion) ? (json.currentSettingsVersion as number) : undefined;
      // Sınıf + açık yeniden deneme kararı korunur (ör. terminals/setup `internal` yanıtı).
      const errorClass = typeof json.errorClass === 'string' ? json.errorClass : undefined;
      const retryable = typeof json.retryable === 'boolean' ? json.retryable : undefined;
      // Satış kilidi 409'ları: diğer uçların reddi `lock`, kilit uçlarının çakışmaları ek alan taşır.
      const saleOperationLock = parseSaleOperationLockInfo(json.lock);
      const currentDocumentNo = typeof json.currentDocumentNo === 'string' ? json.currentDocumentNo : undefined;
      const paymentIds = Array.isArray(json.paymentIds) ? json.paymentIds.filter((x): x is string => typeof x === 'string') : undefined;
      const device = typeof json.device === 'string' ? json.device : undefined;
      throw new ApiError(code ?? errorCode ?? `http_${res.status}`, res.status, code, retryAfter, {
        errorCode, currentRevision, currentSettingsVersion, errorClass, retryable,
        saleOperationLock, currentDocumentNo, paymentIds, device,
      });
    }
    return json;
  }

  #get<T>(path: string): Promise<T> {
    return this.#requestEnvelope('GET', path).then((j) => j.data as T);
  }
  /**
   * Yazma uçları İKİ ŞEKİL kullanır (platform sözleşmesi "Yanıt zarfı"):
   * - **okuma zarfı**: `{ success: true, data: … }` → `data` açılır,
   * - **yazma zarfı**: ⚠️ DÜZELTİLDİ — yazma uçları da okuma zarfını kullanır
   *   (`{ success:true, data:{…} }`); `ok` modül-içi alandır, HTTP sınırına ÇIKMAZ.
   *
   * Koşulsuz `j.data` açmak ikinci şekilde **`undefined` döndürüyordu** (hesap yazma uçlarının
   * hepsi bu şekli kullanır). Bu yüzden `data` varsa açılır, yoksa gövde olduğu gibi döner.
   */
  #post<T>(path: string, body: unknown): Promise<T> {
    return this.#requestEnvelope('POST', path, body).then((j) => ('data' in j ? (j.data as T) : (j as T)));
  }

  /**
   * `#get` + **açık eşleyici** (§18.4). `as T` iddiasının aksine gövde gerçekten doğrulanır:
   * zorunlu alan yoksa `TypeError`, tanınmayan üst-seviye alan taşınır.
   */
  #getMapped<T>(path: string, map: (raw: unknown) => T): Promise<T> {
    return this.#requestEnvelope('GET', path).then((j) => map(j.data));
  }

  /** `#post` + açık eşleyici — bkz. {@link RestomenumClient.#getMapped}. */
  #postMapped<T>(path: string, body: unknown, map: (raw: unknown) => T): Promise<T> {
    return this.#requestEnvelope('POST', path, body).then((j) => map('data' in j ? j.data : j));
  }

  // ── Paketler (delivery) ──
  readonly packets = {
    /** Açık paket ÖZETLERİ (itemCount; orders/customer yok). */
    open: (): Promise<PacketSummary[]> => this.#get('/plugin-api/packets/open'),
    /** Dolu paket (orders + PII-gated customer). */
    get: (packetId: string): Promise<Packet> =>
      this.#getMapped(`/plugin-api/packets/get?packetId=${encodeURIComponent(packetId)}`, (raw) => withMappedSaleLock<Packet>(raw)),
    /**
     * Yeni paket → { packetId } (detayı get ile çek). `cart[]` satırı: {@link CartLine}
     * (ops. `taxRate` · `lineId` · `metadata`); `payments[]` satırı: {@link PaymentWriteLine}
     * (ops. `lineId` · `metadata`). Satış düzeyinde ops. `type` ({@link SaleType}).
     */
    create: (body: CreatePacketInput): Promise<PacketCreateResult> => this.#post('/plugin-api/packets/create', body),
    /** Allowlist alan güncelle → { packetId, updated[] }. `type` ({@link SaleType}) da güncellenebilir. */
    update: (body: unknown): Promise<PacketUpdateResult> => this.#post('/plugin-api/packets/update', body),
    /**
     * `packets/create` gövdesini **YAZMADAN** doğrula → `{ dryRun, valid, findings[], totals? }`.
     * Bulgu varsa da HTTP 200 (`valid:false`); hiçbir şey yazılmaz. Hız kovası `validate` (yazma kotasını yemez).
     */
    validate: (body: CreatePacketInput): Promise<ValidationResult> => this.#postMapped('/plugin-api/packets/validate', body, parseValidationResult),
    /**
     * Açık pakete **satır ekle** (her öğe yeni satır; mevcut satırlara dokunulmaz) → {@link SaleLineResult}.
     * Kapalı/olmayan paket → 404 `packet_not_open` (paket AÇILMAZ). Olay: `packet.updated` (`order_added`).
     */
    addLines: (input: AddLinesInput): Promise<SaleLineResult> => this.#postMapped('/plugin-api/packets/add-lines', input, parseSaleLineResult),
    /**
     * Tek satırın **adedini değiştir** (birim fiyat korunur). Azaltmada düşen adet aynı `lineId` ile
     * iptal kaydı olur. Olay: `packet.updated` (`order_updated`).
     */
    setLineQuantity: (input: SetLineQuantityInput): Promise<SaleLineResult> => this.#postMapped('/plugin-api/packets/set-line-quantity', input, parseSaleLineResult),
    /** Satırları **çıkar** (iptal kaydı olarak tutulur). Olay: `packet.updated` (`order_cancelled`). */
    removeLines: (input: RemoveLinesInput): Promise<SaleLineResult> => this.#postMapped('/plugin-api/packets/remove-lines', input, parseSaleLineResult),
    /**
     * Ödeme yazma → `{ packetId, paid, replayed? }`. Satır: {@link PaymentWriteLine} (ops. `lineId`·`metadata`).
     * `mode` ({@link PaymentWriteMode}) varsayılan `"replace"` (full replace); `"append"` 🧪 yalnız sandbox.
     */
    updatePayments: (body: UpdatePacketPaymentsInput): Promise<PacketPaymentsResult> => this.#post('/plugin-api/packets/update-payments', body),
    /**
     * Açık paketin seçilen işlemlerini **kilitle** → {@link SaleLockResult}. Scope `sales:lock` (YÜKSEK YETKİ).
     * Aynı belge için ikinci çağrı listeyi DEĞİŞTİRİR. 409 kodları: {@link SALE_LOCK_ERROR_CODES}.
     */
    lock: (input: PacketLockInput): Promise<SaleLockResult> => this.#postMapped('/plugin-api/packets/lock', input, parseSaleLockResult),
    /** Kendi kilidini aç (`operations` yoksa tamamı) → {@link SaleLockResult}. */
    unlock: (input: PacketUnlockInput): Promise<SaleLockResult> => this.#postMapped('/plugin-api/packets/unlock', input, parseSaleLockResult),
  };

  // ── Ödeme terminali — SAĞLAYICI yüzeyi (capability:payment.terminal:provide) ──
  readonly payments = {
    /**
     * Tahsilat sonucunu/ilerlemesini bildir → `{ recorded, state }`.
     *
     * ⚠️ **Ucun adresini KODA GÖMME** — komut gövdesindeki `payload.callbackUrls.status`'tan oku;
     * gömersen sandbox sonucunu production'a gönderme riskini kendin yaratırsın. Adresi override
     * etmek için `baseUrl` ile ayrı bir istemci kur.
     *
     * ⚠️ Dönen `recorded:false` HATA DEĞİLDİR (bayat/sırasız event) — **retry etme**.
     *
     * ⚠️ Jenerik `capabilities/payment.terminal/status` yolu **404**'tür ve bu kasıtlıdır: o yol 25 sn
     * sonra sağlayıcıyı yeniden çağırırdı = karttan ikinci çekim.
     */
    status: (body: PaymentStatusInput): Promise<PaymentStatusResult> => this.#post('/plugin-api/payments/status', body),
  };

  // ── Terminaller — KURULUM anahtarıyla (cihaz oturum JWT'si DEĞİL; bkz. models/terminal.ts) ──
  readonly terminals = {
    /**
     * Kendi cihazlarına bağlı terminalleri döner. `terminalId`'yi öğrenebileceğin **tek** uçtur.
     *
     * ⚠️ Sahiplik süzgeci **sayıyı bile** gizler: başkasının terminali listede yoktur, "var ama
     * göremiyorsun" diye bir işaret de yoktur. Boş liste "hiç terminal yok" demek değildir.
     * ⚠️ `busy` alanını cihazın müsaitliği sanma — {@link Terminal.busy}.
     *
     * Scope: `terminals:read` (yoksa `403 plugin.scope.denied`).
     */
    list: (): Promise<Terminal[]> => this.#getMapped('/plugin-api/terminals/list', parseTerminalList),
    /**
     * Bir terminalin hangi işlemleri karşıladığını **beyan et** → yazılan hâli döner.
     *
     * ⚠️ Sözlük SABİT ({@link TERMINAL_CAPABILITIES}) ve **fail-closed**: tanınmayan tek bir değer
     * tüm isteği reddettirir (`400 plugin.terminal.capabilitiesUnknown`, hangi değerler olduğu
     * `fields` dizisinde). Kendi listeni göndermeden önce {@link isTerminalCapability} ile süz.
     * ⚠️ Terminal yoksa **veya senin değilse** ayırt edilmeden `404 plugin.terminal.notFound` —
     * `404`'ü "terminal silinmiş" diye okuma.
     * ⚠️ Dönen liste gönderdiğinle **birebir aynı olmayabilir**; kaydını yanıttan güncelle.
     */
    capabilities: (input: DeclareCapabilitiesInput): Promise<DeclaredCapabilities> =>
      this.#postMapped('/plugin-api/terminals/capabilities', input, parseDeclaredCapabilities),
    /**
     * Terminalin ödeme yöntemini yaz (panel ayarı). Gövde YALNIZ `terminalId`, `paymentMethodId`,
     * `settingsVersion?` — `market` gönderme (`400 plugin.payment.unknownField`).
     * ⚠️ `409 plugin.terminal.staleWrite` → {@link ApiError.currentSettingsVersion}; eski içeriği yalnız
     * numarayı büyüterek yeniden gönderme. Scope: `terminals:write`.
     */
    setup: (input: SetupTerminalInput): Promise<TerminalSetupResult> =>
      this.#postMapped('/plugin-api/terminals/setup', input, parseTerminalSetupResult),
  };

  // ── Ödeme cihazları — her eklenti YALNIZ kendi cihazlarını yönetir (sahiplik kayıt kodundan gelir) ──
  readonly connectors = {
    /**
     * Yeni cihaz için kayıt kodu üret → `{ code, expiresAt }`. Gövde istemez.
     * Kodu üreten eklenti, o kodla kaydolan cihazın **sahibi** olur.
     *
     * ⚠️ Kod **10 dakika** geçerli ve **tek kullanımlık** — kullanıcıya göstermeden hemen önce üret.
     * Scope: `terminals:write` (**ELEVATED**: restorana gerçek tahsilat yapacak cihaz bağlama izni).
     */
    code: (): Promise<ConnectorCodeResult> => this.#post('/plugin-api/connectors/code', {}),
    /**
     * **Kendi** cihazlarını listele. Başka sağlayıcıların cihazları listede YER ALMAZ.
     *
     * ⚠️ Bu "aktif cihazlar" listesi DEĞİL: iptal edilenler `status:"disabled"` olarak kalır
     * (denetim izi) — filtrelemek sana ait. Scope: `terminals:read`.
     */
    list: (): Promise<Connector[]> => this.#get('/plugin-api/connectors/list'),
    /**
     * Cihazı devre dışı bırak → `{ connectorId, status:"disabled" }`. **Silmez.**
     *
     * ⚠️ Başkasının cihazı **404 `plugin.connector.notFound`** döner — `forbidden` DEĞİL, kasıtlı:
     * 403/404 farkı "bu id var mı?" oracle'ı olurdu. Kendi kodunda **404'ü "silinmiş" sayma**.
     * Scope: `terminals:write` (ELEVATED).
     */
    revoke: (body: RevokeConnectorInput): Promise<ConnectorRevokeResult> => this.#post('/plugin-api/connectors/revoke', body),
  };

  // ── Masalar (dine-in) — kimlik AYRI: tableId/tableName (packetId DEĞİL). open=özet · get=dolu · layout=kat planı ──
  readonly tables = {
    /** Açık masa ÖZETLERİ (itemCount; orders yok). */
    open: (): Promise<TableSummary[]> => this.#get('/plugin-api/tables/open'),
    /** Dolu masa hesabı (orders + totaller). */
    get: (id: string): Promise<Table> =>
      this.#getMapped(`/plugin-api/tables/get?id=${encodeURIComponent(id)}`, (raw) => withMappedSaleLock<Table>(raw)),
    /** Kat planı: bölümler → masalar (id+ad). */
    layout: (): Promise<FloorPlanSection[]> => this.#get('/plugin-api/tables/layout'),
    /**
     * Dine-in masa AÇ (QR self-order / kiosk) → { tableId, docNo, total }.
     * tableId layout'tan gelmeli (uydurulamaz → 400); masa zaten açıksa 409 (mevcut adisyona dokunulmaz).
     * cart opsiyonel (boşsa siparişsiz açılır, kuver uygulanmaz); fiyat/kuver/total otoritesi platformdadır.
     * Scope: orders:write (+ layout için orders:read). Kapatma yetkisi YOKTUR. Kalem eklemek için `addLines`.
     */
    create: (body: CreateTableInput): Promise<TableCreateResult> => this.#post('/plugin-api/tables/create', body),
    /**
     * `tables/create` gövdesini **YAZMADAN** doğrula → `{ dryRun, valid, findings[], totals? }`. Masaya özgü
     * bulgular: `table_not_in_floor_plan`, `table_already_open`. Masa açılmaz, belge numarası yakılmaz.
     */
    validate: (body: CreateTableInput): Promise<ValidationResult> => this.#postMapped('/plugin-api/tables/validate', body, parseValidationResult),
    /**
     * Açık masanın **notunu / kişi sayısını** güncelle → {@link TableUpdateResult}. Kişi sayısı kuveri
     * yeniden kurar. Masa yoksa 404 (masa açılmaz); kilitli ya da mali belgeli masada 409.
     */
    update: (input: UpdateTableInput): Promise<TableUpdateResult> => this.#postMapped('/plugin-api/tables/update', input, parseTableUpdateResult),
    /**
     * Açık masaya **satır ekle** → {@link SaleLineResult} (paket ile aynı sözleşme). Kuver yeniden kurulur.
     * Kapalı/olmayan masa → 404 `table_not_open`. Süreli ürünlü masada 400 `timer_not_supported`.
     */
    addLines: (input: AddLinesInput): Promise<SaleLineResult> => this.#postMapped('/plugin-api/tables/add-lines', input, parseSaleLineResult),
    /** Tek satırın adedini değiştir (paket ile aynı kurallar). */
    setLineQuantity: (input: SetLineQuantityInput): Promise<SaleLineResult> => this.#postMapped('/plugin-api/tables/set-line-quantity', input, parseSaleLineResult),
    /** Satırları çıkar (kuver ve son ürün satırı çıkarılamaz). */
    removeLines: (input: RemoveLinesInput): Promise<SaleLineResult> => this.#postMapped('/plugin-api/tables/remove-lines', input, parseSaleLineResult),
    /**
     * Açık masa ödeme yazma → `{ tableId, paid, replayed? }`. Satır: {@link PaymentWriteLine}.
     * `mode` ({@link PaymentWriteMode}) varsayılan `"replace"`; `"append"` 🧪 yalnız sandbox.
     */
    updatePayments: (body: UpdateTablePaymentsInput): Promise<TablePaymentsResult> => this.#post('/plugin-api/tables/update-payments', body),
    /** Açık masanın seçilen işlemlerini kilitle (paket ile aynı sözleşme). Scope `sales:lock`. */
    lock: (input: TableLockInput): Promise<SaleLockResult> => this.#postMapped('/plugin-api/tables/lock', input, parseSaleLockResult),
    /** Kendi kilidini aç (`operations` yoksa tamamı). */
    unlock: (input: TableUnlockInput): Promise<SaleLockResult> => this.#postMapped('/plugin-api/tables/unlock', input, parseSaleLockResult),
  };

  // ── Ürünler ──
  readonly products = {
    list: (): Promise<ListResult<Product>> => this.#requestEnvelope('GET', '/plugin-api/products/list').then((j) => ({ data: parseProductList(j.data), truncated: j.truncated as boolean | undefined, total: j.total as number | undefined })),
    get: (id: string): Promise<Product> => this.#getMapped(`/plugin-api/products/get?id=${encodeURIComponent(id)}`, parseProduct),
    create: (body: CreateProductInput): Promise<Product> => this.#postMapped('/plugin-api/products/create', body, parseProduct),
    update: (body: UpdateProductInput): Promise<Product> => this.#postMapped('/plugin-api/products/update', body, parseProduct),
    delete: (body: unknown): Promise<DeleteResult> => this.#post('/plugin-api/products/delete', body),
    /** Çoklu dil metinleri — sahiplik aranmaz; gönderilmeyen dil korunur. Scope: `translations:write`. */
    updateTranslations: (body: UpdateProductTranslationsInput): Promise<UpdateProductTranslationsResult> =>
      this.#postMapped('/plugin-api/products/update-translations', body, parseUpdateProductTranslationsResult),
    /** Görsel yükle/değiştir (multipart). Sahiplik aranmaz; yalnız görsel yazılır. Scope: `catalog_images:write`. */
    setImage: (input: SetCatalogImageInput): Promise<CatalogImageResult> =>
      this.#postMapped('/plugin-api/products/set-image', buildSetImageForm(input), parseCatalogImageResult),
    /** Görseli kaldır. Görsel yoksa da başarılı. Scope: `catalog_images:write`. */
    removeImage: (input: RemoveCatalogImageInput): Promise<CatalogImageResult> =>
      this.#postMapped('/plugin-api/products/remove-image', input, parseCatalogImageResult),
    /** QR menü / web mağaza gizleme ayarı. Sahiplik aranmaz; yalnız iki ayar yazılır. Scope: `catalog_visibility:write`. */
    setVisibility: (input: SetCatalogVisibilityInput): Promise<CatalogVisibilityResult> =>
      this.#postMapped('/plugin-api/products/set-visibility', input, parseCatalogVisibilityResult),
  };

  // ── Kategoriler ──
  readonly categories = {
    list: (): Promise<Category[]> => this.#get('/plugin-api/categories/list'),
    get: (id: string): Promise<Category> => this.#get(`/plugin-api/categories/get?id=${encodeURIComponent(id)}`),
    create: (body: unknown): Promise<Category> => this.#post('/plugin-api/categories/create', body),
    update: (body: unknown): Promise<Category> => this.#post('/plugin-api/categories/update', body),
    delete: (body: unknown): Promise<DeleteResult> => this.#post('/plugin-api/categories/delete', body),
    /** Görsel yükle/değiştir (multipart). Sahiplik aranmaz; yalnız görsel yazılır. Scope: `catalog_images:write`. */
    setImage: (input: SetCatalogImageInput): Promise<CatalogImageResult> =>
      this.#postMapped('/plugin-api/categories/set-image', buildSetImageForm(input), parseCatalogImageResult),
    /** Görseli kaldır. Görsel yoksa da başarılı. Scope: `catalog_images:write`. */
    removeImage: (input: RemoveCatalogImageInput): Promise<CatalogImageResult> =>
      this.#postMapped('/plugin-api/categories/remove-image', input, parseCatalogImageResult),
    /** QR menü / web mağaza gizleme ayarı. İçindeki ürünlerin ayarını değiştirmez. Scope: `catalog_visibility:write`. */
    setVisibility: (input: SetCatalogVisibilityInput): Promise<CatalogVisibilityResult> =>
      this.#postMapped('/plugin-api/categories/set-visibility', input, parseCatalogVisibilityResult),
  };

  // ── Ödeme yöntemleri ──
  readonly paymentMethods = {
    list: (): Promise<PaymentMethod[]> => this.#get('/plugin-api/payment-methods/list'),
    create: (body: unknown): Promise<PaymentMethod> => this.#post('/plugin-api/payment-methods/create', body),
    update: (body: unknown): Promise<PaymentMethod> => this.#post('/plugin-api/payment-methods/update', body),
    delete: (body: unknown): Promise<DeleteResult> => this.#post('/plugin-api/payment-methods/delete', body),
  };

  // ── Malzemeler ──
  readonly ingredients = {
    list: (): Promise<Ingredient[]> => this.#get('/plugin-api/ingredients/list'),
    create: (body: unknown): Promise<Ingredient> => this.#post('/plugin-api/ingredients/create', body),
    update: (body: unknown): Promise<Ingredient> => this.#post('/plugin-api/ingredients/update', body),
    delete: (body: unknown): Promise<DeleteResult> => this.#post('/plugin-api/ingredients/delete', body),
  };

  // ── Personel ──
  readonly users = {
    /** Personel listesi [{ id, name?(PII) }]. */
    get: (): Promise<User[]> => this.#get('/plugin-api/users/get'),
  };

  // ── Müşteriler (CRM) — cursor pagination ──
  readonly customers = {
    get: (customerId: string): Promise<Customer> => this.#get(`/plugin-api/customers/get?customerId=${encodeURIComponent(customerId)}`),
    list: (params: { limit?: number; after?: string } = {}): Promise<CustomerPage> => {
      const q = new URLSearchParams();
      if (params.limit !== undefined) q.set('limit', String(params.limit));
      if (params.after !== undefined) q.set('after', params.after);
      const qs = q.toString();
      return this.#requestEnvelope('GET', `/plugin-api/customers/list${qs ? `?${qs}` : ''}`).then((j) => ({
        data: (j.data ?? []) as Customer[],
        nextCursor: (j.nextCursor ?? null) as string | null,
        hasMore: j.hasMore === true,
      }));
    },
    /** Tüm müşterileri cursor ile gez (offset yok). Arrow → instance `this`'i yakalar. */
    listAll: (pageSize = 200): AsyncGenerator<Customer> => {
      const client = this; // arrow: instance
      async function* iterate(): AsyncGenerator<Customer> {
        let after: string | undefined;
        for (;;) {
          const page: CustomerPage = await client.customers.list({ limit: pageSize, ...(after ? { after } : {}) });
          for (const customer of page.data) yield customer;
          if (!page.hasMore || !page.nextCursor) break;
          after = page.nextCursor;
        }
      }
      return iterate();
    },
  };

  // ── Mesajlaşma (eklentiler-arası — messaging:send; tenant'ın bağladığı sağlayıcı üzerinden) ──
  readonly messaging = {
    /**
     * Bağlı sağlayıcı eklenti üzerinden mesaj isteği → { requestId, status, providerMessageId? }.
     * `idempotencyKey` ZORUNLU (timeout'ta AYNI key ile retry — çift mesaj koruması).
     * `to` yalnız { customerId } alır (ham telefon/e-posta 400 rawPiiForbidden).
     * status:"accepted" teslim DEĞİLDİR (accepted ≠ delivered). Sağlayıcı bağlı değilse
     * ApiError('plugin.messaging.noProvider', 424) — özelliği zarifçe gizle (retry etme; önkoşul eksik).
     */
    send: (input: MessagingSendInput): Promise<MessagingSendResult> =>
      this.#post('/plugin-api/messaging/send', { payload: input }),
    /**
     * SAĞLAYICI: teslim durumu raporla (messaging:provide) — platform yalnız istek sahibi tüketiciye
     * hedefli messaging.message.status event'i teslim eder. Aynı (requestId, status) tekrarı idempotenttir.
     */
    reportStatus: (report: MessagingStatusReport): Promise<MessagingStatusReportResult> =>
      this.#post('/plugin-api/messaging/status', report),
  };

  // ── Eklentiler-arası yetenekler (JENERİK — Faz 4; capability:<id>:consume/provide) ──
  // messaging.send de bu yolla çağrılabilir; capability-özel yardımcılar (client.messaging) korunur.
  readonly capabilities = {
    /**
     * Tüketici: bir yeteneği bağlı sağlayıcı üzerinden çağır (capability:<id>:consume). Bilinen id'lerde
     * payload tipi otomatik daralır (messaging.send→MessagingSendInput, notify.staff→NotifyStaffInput,
     * invoice.issue→InvoiceIssueInput). Sağlayıcı bağlı değilse ApiError(`plugin.<errorPrefix>.noProvider`, 424)
     * — errorPrefix capability id'nin İLK segmentidir: plugin.messaging / plugin.notify / plugin.invoice
     * (ör. notify.staff için kod `plugin.notify.noProvider`, `plugin.notify.staff.*` DEĞİL). Bilinmeyen capability → 404.
     * Belirsiz sonuç (timeout) + tenant sağlayıcı değişimi → `plugin.<errorPrefix>.providerChanged` (409; çift-işlem koruması).
     */
    invoke: ((capabilityId: string, payload: unknown): Promise<unknown> =>
      this.#post(`/plugin-api/capabilities/${encodeURIComponent(capabilityId)}/invoke`, { payload })) as CapabilityInvoke,
    /**
     * Sağlayıcı: asenkron durum raporla (capability:<id>:provide) → yalnız istek sahibi tüketiciye hedefli event.
     * Bilinen id'lerde report tipi daralır (invoice.issue→InvoiceStatusReport). notify.staff async status'suzdur
     * (bu uç 404 döner); messaging için ayrıca client.messaging.reportStatus vardır.
     */
    reportStatus: ((capabilityId: string, report: CapabilityStatusReport): Promise<CapabilityStatusResult> =>
      this.#post(`/plugin-api/capabilities/${encodeURIComponent(capabilityId)}/status`, report)) as CapabilityReportStatus,
  };

  // ── Satın almalar (IAP — tek-seferlik uygulama-içi satın alma) ──
  readonly purchases = {
    /** Checkout başlat → { url, sessionId, purchaseId }. Tenant'ı `url`'e yönlendir; durumu get/list ile izle. */
    create: (input: CreatePurchaseInput): Promise<CreatePurchaseResult> => this.#post('/plugin-api/purchases/create', input),
    /** Tek satın almanın authoritative durumu (status/zaman damgaları). */
    get: (purchaseId: string): Promise<Purchase> => this.#get(`/plugin-api/purchases/get?purchaseId=${encodeURIComponent(purchaseId)}`),
    /** Yalnız çağıran install'ın satın almaları — en yeni önce (limit max 100). */
    list: (params: { limit?: number } = {}): Promise<Purchase[]> => {
      const qs = params.limit !== undefined ? `?limit=${params.limit}` : '';
      return this.#get(`/plugin-api/purchases/list${qs}`);
    },
  };
}
