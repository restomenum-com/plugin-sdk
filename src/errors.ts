// SDK hata sınıfları — çağıran tek bir hiyerarşiyle yakalayabilir (instanceof RestomenumError).
import { SALE_OPERATION_LOCKED } from './models/saleLock/saleLock.js';
import type { SaleOperationLockInfo } from './models/saleLock/saleLock.js';
import type { WebhookEnvelope } from './models/envelope.js';

export class RestomenumError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RestomenumError';
  }
}

/** Webhook/action imza doğrulaması başarısız. */
export class SignatureError extends RestomenumError {
  constructor(message = 'invalid_signature') {
    super(message);
    this.name = 'SignatureError';
  }
}

/**
 * Webhook imzası GEÇERLİ ama olay verisi sözleşmeye uymuyor (ör. ürün olayında kimlik yok). İmza hatasından
 * ayrıdır: geliştirici sorunu gizli anahtarda değil veride arasın → yanıt `400 invalid_payload` (401 DEĞİL).
 * `envelope` zarfın doğrulanmış üst alanlarını ve HAM `data`'yı taşır (kayıt/inceleme için; veriye güvenme).
 */
export class WebhookPayloadError extends RestomenumError {
  readonly envelope: WebhookEnvelope<unknown>;
  constructor(message: string, envelope: WebhookPayloadError['envelope']) {
    super(message);
    this.name = 'WebhookPayloadError';
    this.envelope = envelope;
  }
}

/** iframe Custom UI App Bridge session token doğrulaması başarısız. */
export class SessionError extends RestomenumError {
  /** Makine-okur başarısızlık nedeni. */
  readonly reason:
    | 'malformed'
    | 'wrong_algorithm'
    | 'invalid_issuer'
    | 'audience_mismatch'
    | 'invalid_signature'
    | 'expired'
    | 'not_yet_valid';
  constructor(reason: SessionError['reason'], message?: string) {
    super(message ?? reason);
    this.name = 'SessionError';
    this.reason = reason;
  }
}

/** OAuth token exchange hatası (RFC 6749: error + error_description). */
export class OAuthError extends RestomenumError {
  readonly code: string | undefined;
  readonly status: number | undefined;
  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = 'OAuthError';
    this.code = code;
    this.status = status;
  }
}

/** {@link ApiError} için gövdeden okunan ek makine alanları. */
export interface ApiErrorDetails {
  /** Gövdedeki makine kodu (`code` alanı) — bkz. {@link ApiError.errorCode}. */
  errorCode?: string;
  /** `409 revision_conflict` yanıtındaki satışın güncel sürümü. */
  currentRevision?: number;
  /** `409 plugin.terminal.staleWrite` yanıtındaki terminalin saklanan ayar sürümü. */
  currentSettingsVersion?: number;
  /** Gövdedeki hata sınıfı (`validation` / `external` / …). */
  errorClass?: string;
  /** Gövdedeki açık yeniden deneme kararı (yalnız boolean ise). */
  retryable?: boolean;
  /** `409 sale_operation_locked` — gövdedeki kısa kilit bilgisi. */
  saleOperationLock?: SaleOperationLockInfo;
  /** `409 sale_lock_changed` — yerindeki kilidin belgesi. */
  currentDocumentNo?: string;
  /** `409 sale_payment_in_progress` — bekleyen ödeme kimlikleri (cihaz ödemesinde boş). */
  paymentIds?: string[];
  /** `409 sale_payment_in_progress` — bekleyen cihaz ödemesi (`'inpos'` | `'beko'`). */
  device?: string;
}

/**
 * Callback API hatası — REST HTTP status + makine-okur kod.
 *
 * Hata gövdesi `{ success:false, status, message }` şeklindedir: `status`, HTTP kodunun **gövde
 * içindeki kopyasıdır** (sandbox'ta gerçek yanıttan teyitli). SDK bu alanı gövdeden değil HTTP
 * yanıtından okur — ikisi aynı değeri taşır, gövdedeki kopya kuyruklanan/loglanan gövdelerde
 * HTTP kodu kaybolmasın diye vardır.
 *
 * **İki kod alanı — neden ayrı:** eski uçlar makine anahtarını `message` alanında taşır
 * (`plugin.scope.denied`, `plugin.messaging.noProvider`…) ve {@link ApiError.code} bu değeri verir.
 * Satır uçları (`addLines`/`setLineQuantity`/`removeLines`) ise ayrı bir `code` alanı taşır
 * (`revision_conflict`…), `message` orada insan okur metindir. `code`'un anlamını değiştirmek
 * bugün `err.code === 'plugin.scope.denied'` yazan kodu kırardı → yeni alan
 * {@link ApiError.errorCode} EKLENDİ, `code` aynen kaldı. Satır uçlarında dallanmayı
 * `errorCode` ile yap ({@link isSaleLineErrorCode}).
 */
export class ApiError extends RestomenumError {
  readonly status: number;
  /** Gövdedeki `message` (eski uçların makine anahtarı; satır uçlarında insan okur metin). */
  readonly code: string | undefined;
  readonly retryAfterSec: number | undefined;
  /** Gövdedeki `code` alanı — satır uçlarının kararlı makine kodu; yoksa `undefined`. */
  readonly errorCode: string | undefined;
  /** Yalnız `409 revision_conflict` — satışın güncel sürümü (yeniden yüklemeden sonra kullan). */
  readonly currentRevision: number | undefined;
  /**
   * Yalnız `409 plugin.terminal.staleWrite` — saklanan ayar sürümü. Eski içeriği yalnız sürüm
   * numarasını büyüterek yeniden GÖNDERME. Önce kendi sakladığın güncel ayarı ve olay sırasını
   * kontrol et; eski işi bırak. Yazım hâlâ gerekiyorsa güncel içerikle yeniden hazırla.
   * Gönderdiğine eşit olması tek başına başarı kanıtı DEĞİLDİR (aynı isteği doğrulamadıkça).
   */
  readonly currentSettingsVersion: number | undefined;
  /** Gövdedeki `errorClass` (ör. `validation`, `external`); yoksa `undefined`. */
  readonly errorClass: string | undefined;
  /**
   * Sunucunun açık yeniden deneme kararı (`retryable`). Yalnız boolean geldiyse dolu; yoksa
   * `undefined` — o durumda HTTP durumundan tahmin yürütme, ucun belgesine bak.
   */
  readonly retryable: boolean | undefined;
  /**
   * Yalnız `409 sale_operation_locked` — bir eklentinin satış kilidi bu işlemi kilitliyor.
   * Yeniden deneme: kilit kalkana kadar aynı istek yine reddedilir. Bkz. {@link isSaleOperationLocked}.
   */
  readonly saleOperationLock: SaleOperationLockInfo | undefined;
  /** Yalnız `409 sale_lock_changed` — yerindeki kilidin belgesi; önce onun kilidini aç. */
  readonly currentDocumentNo: string | undefined;
  /** Yalnız `409 sale_payment_in_progress` — sonucu belli olmayan ödemeler. */
  readonly paymentIds: string[] | undefined;
  /** Yalnız `409 sale_payment_in_progress` — bekleyen ödeme cihazı. */
  readonly device: string | undefined;
  constructor(message: string, status: number, code?: string, retryAfterSec?: number, details?: ApiErrorDetails) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSec = retryAfterSec;
    this.errorCode = details?.errorCode;
    this.currentRevision = details?.currentRevision;
    this.currentSettingsVersion = details?.currentSettingsVersion;
    this.errorClass = details?.errorClass;
    this.retryable = details?.retryable;
    this.saleOperationLock = details?.saleOperationLock;
    this.currentDocumentNo = details?.currentDocumentNo;
    this.paymentIds = details?.paymentIds;
    this.device = details?.device;
  }
}

/**
 * Hata, bir eklentinin satış kilidinin reddi mi (`409 sale_operation_locked`)?
 *
 * Kod uca göre farklı alandadır: satır uçları ve `tables/update` `code` alanında
 * ({@link ApiError.errorCode}), `update-orders` / `update-payments` yalnız `message`'da ({@link ApiError.code})
 * taşır — bu yardımcı ikisine de bakar. Personel kilidi `sale_locked` ile AYNI DEĞİLDİR (bu `false` döner).
 */
export function isSaleOperationLocked(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 409
    && (error.errorCode === SALE_OPERATION_LOCKED || error.code === SALE_OPERATION_LOCKED);
}
