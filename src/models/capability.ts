// Eklentiler-arası yetenekler (Faz 4) — jenerik invoke/status + sağlayıcı istek/yanıt tipleri.
// Her capability kendi payload/result şeklini tanımlar (ör. messaging.send → MessagingSendInput);
// bunlar tüm capability'lerin ORTAK zarfıdır — capability-agnostiktir. Tüketici sağlayıcının kimliğini
// bilmez; platform yönlendirir. messaging/notify/invoice modelleri bu jenerikleri daraltır.

import type { Environment } from '../config.js';
import { passthroughUnknown } from './passthrough.js';

export interface CapabilityError {
  code: string;
  message?: string;
}

/** client.capabilities.invoke dönüşü (platform envelope'unun data'sı). status capability-özeldir. */
export interface CapabilityInvokeResult<TStatus extends string = string> {
  /** Platform istek kimliği — idempotencyKey'den deterministik; durum eşleştirmede kullan. */
  requestId: string;
  status: TStatus;
  /** Sağlayıcının kendi kimliği (varsa; messaging → providerMessageId). */
  providerMessageId?: string;
  error?: CapabilityError;
  /** true → bu yanıt önceki başarılı isteğin tekrarı (sağlayıcı yeniden çağrılmadı). */
  idempotentReplay?: boolean;
}

/** client.capabilities.reportStatus dönüşü (sağlayıcı asenkron durum raporu). */
export interface CapabilityStatusResult {
  recorded: boolean;
  dispatched: boolean;
  eventId?: string;
}

/** Sağlayıcının asenkron durum raporu (capabilities.reportStatus girdisi). */
export interface CapabilityStatusReport<TStatus extends string = string> {
  requestId: string;
  status: TStatus;
  providerMessageId?: string;
  error?: CapabilityError;
}

// ── Sağlayıcı tarafı (capability-agnostik istek/yanıt) ──

/**
 * Platformdan SAĞLAYICIYA gelen imzalı capability isteği (type:"capability"). TPayload capability-özeldir
 * (messaging.send → MessagingSendPayload, notify.staff → NotifyStaffPayload, invoice.issue → InvoiceIssuePayload).
 * verifyAndParseCapability / parseCapabilityRequest bunu döndürür.
 */
export interface CapabilityRequest<TPayload = unknown> {
  type: 'capability';
  /** Yetenek kimliği (ör. "messaging.send", "notify.staff", "invoice.issue"). */
  capability: string;
  /** Yetenek sözleşme sürümü. */
  v: number;
  tenantId: string;
  /**
   * Teslimin ortamı ('sandbox' | 'production') — her imzalı gövdede gelir. Header'daki
   * `X-Restomenum-Environment` imzasız kolaylık kopyasıdır — daima bu alanı kullan.
   */
  environment?: Environment;
  /**
   * Platform istek kimliği — SAĞLAYICI BUNUNLA DEDUPE ETMEK ZORUNDA: aynı requestId tekrar gelirse işi
   * YENİDEN YAPMA (mesaj gönderme / fatura kesme), önceki providerMessageId ile aynı yanıtı dön (review kriteri).
   */
  requestId: string;
  /** İsteği yapan tüketici eklenti (kota/metering için görünür). */
  consumer: { pluginId: string };
  occurredAt: number;
  payload: TPayload;
  /**
   * **İleriye dönük (additive) alanlar** — platformun sonradan eklediği ve bu SDK sürümünün henüz
   * tanımadığı üst-seviye alanlar **olduğu gibi taşınır** (bkz. {@link parseCapabilityRequest}).
   * Beyaz liste sürdürülseydi her yeni alan için SDK sürümü beklemek gerekirdi. Değer `unknown`'dır.
   */
  [extra: string]: unknown;
}

/**
 * Sağlayıcının capability isteğine döneceği senkron yanıt gövdesi. TStatus capability'nin senkron durum
 * kümesidir (messaging/notify → 'accepted'|'sent'|'failed'; invoice → 'accepted'|'issued'|'failed').
 * Platform yalnız o capability'nin responseStatuses whitelist'indeki status'u kabul eder.
 */
export interface CapabilityResponse<TStatus extends string = string> {
  status: TStatus;
  providerMessageId?: string;
  error?: CapabilityError;
}

/**
 * Jenerik capability yanıtı üretici (actionResponse deseni) — TİP-GÜVENLİ. TStatus'u çağrı yerinde
 * capability'nin durum kümesine daralt: `capabilityResponse<InvoiceIssueStatus>('issued', { providerMessageId })`.
 */
export function capabilityResponse<TStatus extends string = string>(
  status: TStatus,
  options: { providerMessageId?: string; error?: CapabilityError } = {},
): CapabilityResponse<TStatus> {
  const response: CapabilityResponse<TStatus> = { status };
  if (options.providerMessageId !== undefined) response.providerMessageId = options.providerMessageId;
  if (options.error !== undefined) response.error = options.error;
  return response;
}

/**
 * Ham gövdeyi doğrula + CapabilityRequest'e çevir (capability-agnostik). Geçersizse Error fırlatır (sınırda yakala).
 * TPayload'ı capability'ye göre daralt: `parseCapabilityRequest<InvoiceIssuePayload>(raw)`.
 * NOT: İmza doğrulaması AYRI yapılır (verifyWebhookSignature / verifyAndParseCapability).
 */
const KNOWN_CAPABILITY_KEYS: ReadonlySet<string> = new Set([
  'type', 'capability', 'v', 'tenantId', 'requestId', 'consumer', 'occurredAt', 'payload', 'environment',
]);

export function parseCapabilityRequest<TPayload = unknown>(rawBody: string): CapabilityRequest<TPayload> {
  let obj: unknown;
  try {
    obj = JSON.parse(rawBody);
  } catch {
    throw new Error('invalid_json');
  }
  if (!obj || typeof obj !== 'object') throw new Error('invalid_capability_request');
  const e = obj as Record<string, unknown>;
  if (e.type !== 'capability') throw new Error('not_capability');
  if (typeof e.capability !== 'string') throw new Error('missing_capability');
  if (typeof e.tenantId !== 'string') throw new Error('missing_tenantId');
  if (typeof e.requestId !== 'string') throw new Error('missing_requestId');
  const consumer = e.consumer as Record<string, unknown> | undefined;
  return {
    // İleriye dönük: tanınmayan üst-seviye alanlar taşınır; doğrulanmış bilinenler ÜSTE yazar.
    ...passthroughUnknown(e, KNOWN_CAPABILITY_KEYS),
    type: 'capability',
    capability: e.capability,
    v: typeof e.v === 'number' ? e.v : 1,
    tenantId: e.tenantId,
    requestId: e.requestId,
    consumer: { pluginId: consumer && typeof consumer.pluginId === 'string' ? consumer.pluginId : '' },
    occurredAt: typeof e.occurredAt === 'number' ? e.occurredAt : 0,
    payload: (e.payload ?? {}) as TPayload,
    ...(e.environment === 'sandbox' || e.environment === 'production' ? { environment: e.environment } : {}),
  };
}
