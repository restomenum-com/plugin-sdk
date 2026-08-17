// Eklentiler-arası yetenek (capability) hata kodları — runtime `plugin.<errorPrefix>.<suffix>` ailesinin
// SUFFIX kısmı (ApiError.code'da tam kod `plugin.messaging.noProvider` gibi gelir). errorPrefix capability
// id'nin İLK segmentidir: messaging.send→plugin.messaging, notify.staff→plugin.notify, invoice.issue→plugin.invoice.
// Bu sabitler, sihirli-string yerine tip-güvenli guard içindir:
//   catch (e) { if (e instanceof ApiError && e.code === capabilityErrorCode('invoice.issue', CAPABILITY_ERRORS.noProvider)) … }
// veya doğrudan e.code.endsWith('.' + CAPABILITY_ERRORS.providerChanged).

/** Capability invoke/status uçlarının döndürebildiği hata SUFFIX'leri + eşlenen HTTP status'ları (runtime aynası). */
export const CAPABILITY_ERRORS = {
  /** 403 — tüketicinin capability:<id>:consume scope'u yok. Tam kod: plugin.scope.denied. */
  scopeDenied: 'scope.denied',
  /** 424 — tenant sağlayıcı bağlamamış (ya da ≥2 aday, seçim yok). Önkoşul eksik: özelliği gizle, retry etme. */
  noProvider: 'noProvider',
  /** 503 — sağlayıcı inaktif/askıda/breaker-open/ulaşılamıyor. Aynı key ile sonra tekrar dene. */
  providerUnavailable: 'providerUnavailable',
  /** 504 — sağlayıcı yanıt penceresini (≈10s) aştı. AYNI idempotencyKey ile retry. */
  timeout: 'timeout',
  /** 409 — aynı idempotencyKey eşzamanlı işleniyor. */
  duplicateInProgress: 'duplicateInProgress',
  /** 409 — aynı idempotencyKey FARKLI içerikle kullanıldı (Stripe keys_reused paritesi). */
  idempotencyKeyReused: 'idempotencyKeyReused',
  /**
   * 409 — belirsiz sonuçtan (timeout/unreachable) sonra tenant sağlayıcıyı DEĞİŞTİRDİ; orijinal sağlayıcı işi
   * yapmış olabilir → çift-işlem (çift fatura/SMS) koruması, bu key ile retry engellendi. Manuel uzlaştır.
   */
  providerChanged: 'providerChanged',
  /** 400 — idempotencyKey eksik/geçersiz (zorunlu, ≤64). */
  idempotencyKeyRequired: 'idempotencyKeyRequired',
  /** 400 — to içinde customerId dışında alan (ham PII yasak). */
  rawPiiForbidden: 'rawPiiForbidden',
  /** 400 — payload doğrulaması başarısız (nested/non-primitive metadata, geçersiz tutar/kanal vb.). */
  invalidPayload: 'invalidPayload',
  /** 409 — tüketici == bağlı sağlayıcı (self-target; binding durumu çakışması). */
  selfTarget: 'selfTarget',
  /** 403 — tüketici eklenti kill-switch ile askıya alınmış. */
  suspended: 'suspended',
  /** 403 — tenant bu tüketiciyi engellemiş (panel consumer-block). */
  consumerBlocked: 'consumerBlocked',
  /** 404 — bilinmeyen capability (jenerik /capabilities/{cap}/* ucunda). Tam kod: plugin.capability.notFound. */
  notFound: 'notFound',
} as const;

export type CapabilityErrorCode = (typeof CAPABILITY_ERRORS)[keyof typeof CAPABILITY_ERRORS];

/**
 * Bir capability id'sinin runtime errorPrefix'i (ilk segment): 'messaging.send'→'plugin.messaging',
 * 'notify.staff'→'plugin.notify', 'invoice.issue'→'plugin.invoice'.
 */
export function capabilityErrorPrefix(capabilityId: string): string {
  return `plugin.${capabilityId.split('.')[0]}`;
}

/** Tam hata kodu: capabilityErrorCode('invoice.issue', CAPABILITY_ERRORS.noProvider) → 'plugin.invoice.noProvider'. */
export function capabilityErrorCode(capabilityId: string, suffix: CapabilityErrorCode): string {
  // notFound + scopeDenied capability-agnostiktir (plugin.capability.* / plugin.scope.*); diğerleri errorPrefix'li.
  if (suffix === CAPABILITY_ERRORS.notFound) return 'plugin.capability.notFound';
  if (suffix === CAPABILITY_ERRORS.scopeDenied) return 'plugin.scope.denied';
  return `${capabilityErrorPrefix(capabilityId)}.${suffix}`;
}
