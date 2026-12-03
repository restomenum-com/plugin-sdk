// Webhook alıcı yardımcıları — framework-agnostik doğrulama + Express/Connect middleware.
import { verifyWebhookSignature } from '../signature.js';
import type { VerifyOptions } from '../signature.js';
import { parseEnvelope } from '../models/envelope.js';
import type { AnyWebhookEnvelope, WebhookEnvelope } from '../models/envelope.js';
import { parseCapabilityRequest } from '../models/capability.js';
import type { CapabilityRequest } from '../models/capability.js';
import { normalizeEnvironment } from '../config.js';
import { WebhookPayloadError } from '../errors.js';
import type { Environment } from '../config.js';

export interface WebhookVerifyOptions extends VerifyOptions {
  /**
   * tenantId + ortam → o kurulumun webhookSecret'i (senkron veya async; DB'den).
   *
   * ⚠️ AYNI `tenantId` hem `sandbox` hem `production`'da kurulu olabilir ve her kurulumun
   * `webhookSecret`'ı AYRIDIR — kaydı **iki alanla birlikte** ara. Yalnız `tenantId` ile ararsan
   * yanlış ortamın secret'ını seçip geçerli teslimleri 401'e düşürebilirsin.
   * (`environment` imzalı gövdeden gelir; imza yine doğrulanır → sahte değer imzayı geçemez.)
   */
  getSecret: (
    tenantId: string,
    environment: Environment,
    /** Doğrulanmamış (yalnız şekli parse edilmiş) zarf/istek — anahtarı başka bir alana göre
     *  seçmen gerekirse. İmza yine doğrulanır; buradaki değerlere GÜVENME. */
    parsed: WebhookEnvelope<unknown> | CapabilityRequest<unknown>,
  ) => string | undefined | Promise<string | undefined>;
}

/**
 * Framework-agnostik: ham gövde + imza header + tenant secret → doğrulanmış envelope, ya da null.
 * null → imza/şekil geçersiz → çağıran 401 dönmeli. ham gövde DEĞİŞTİRİLMEMİŞ olmalı (imza ham bayt üzerinden).
 * İmza GEÇERLİ ama olay verisi sözleşmeye uymuyorsa {@link WebhookPayloadError} fırlatır → çağıran
 * `400 invalid_payload` dönmeli ve kaydetmeli (401 değil: sorun anahtarda değil veride).
 *
 * Tip parametresi VERMEZSEN {@link AnyWebhookEnvelope} döner: `type` ile daraltınca `data` otomatik
 * doğru payload tipine iner (elle cast yok):
 *
 * @example
 * const envelope = await verifyAndParseWebhook(rawBody, sig, { getSecret });
 * if (!envelope) return res.sendStatus(401);
 * switch (envelope.type) {
 *   case 'packet.created': envelope.data.packetId; break;   // ✓ Packet
 *   case 'app.installed':  envelope.data.scopes;   break;   // ✓ Scope[]
 * }
 */
export async function verifyAndParseWebhook(
  rawBody: string,
  signatureHeader: string | string[] | undefined,
  options: WebhookVerifyOptions,
): Promise<AnyWebhookEnvelope | null>;
/** Payload tipini kendin daraltmak istersen (eski davranış). */
export async function verifyAndParseWebhook<T>(
  rawBody: string,
  signatureHeader: string | string[] | undefined,
  options: WebhookVerifyOptions,
): Promise<WebhookEnvelope<T> | null>;
export async function verifyAndParseWebhook(
  rawBody: string,
  signatureHeader: string | string[] | undefined,
  options: WebhookVerifyOptions,
): Promise<WebhookEnvelope<unknown> | null> {
  let envelope: WebhookEnvelope<unknown>;
  let payloadError: WebhookPayloadError | undefined;
  try {
    envelope = parseEnvelope(rawBody);
  } catch (err) {
    // Zarf okunamıyorsa (JSON/kimlik/tenant yok) imza da sınanamaz → null (401). Yalnız veri bozuksa
    // zarfın üst alanlarıyla imzayı yine doğrula: hatayı ancak imza geçerliyse veri hatası olarak bildir.
    if (!(err instanceof WebhookPayloadError)) return null;
    payloadError = err;
    envelope = err.envelope;
  }
  const secret = await options.getSecret(
    envelope.tenantId,
    normalizeEnvironment(envelope.environment),
    envelope,
  );
  if (!secret) return null;
  if (!verifyWebhookSignature(rawBody, signatureHeader, secret, options)) return null;
  if (payloadError) throw payloadError;
  return envelope;
}

/**
 * SAĞLAYICI tarafı: actionUrl'e gelen imzalı `type:"capability"` isteğini doğrula + parse et
 * (eklentiler-arası yetenekler — capability:<id>:provide). İmza şeması webhook ile birebir aynı
 * (X-Restomenum-Signature, install webhookSecret); null → çağıran 401 dönmeli.
 * DEDUPE ZORUNLU: aynı `requestId` tekrar gelirse işi (mesaj/fatura/bildirim) YENİDEN YAPMA,
 * önceki providerMessageId ile aynı yanıtı dön.
 *
 * TPayload'ı capability'ye göre daralt (birden fazla capability sağlıyorsan `request.capability` ile ayır):
 *   verifyAndParseCapability<MessagingSendPayload>(...) · <NotifyStaffPayload> · <InvoiceIssuePayload>.
 */
export async function verifyAndParseCapability<TPayload = unknown>(
  rawBody: string,
  signatureHeader: string | string[] | undefined,
  options: WebhookVerifyOptions,
): Promise<CapabilityRequest<TPayload> | null> {
  let request: CapabilityRequest<TPayload>;
  try {
    request = parseCapabilityRequest<TPayload>(rawBody);
  } catch {
    return null;
  }
  const secret = await options.getSecret(
    request.tenantId,
    normalizeEnvironment(request.environment),
    request,
  );
  if (!secret) return null;
  if (!verifyWebhookSignature(rawBody, signatureHeader, secret, options)) return null;
  return request;
}

// Minimal Express/Connect req/res arayüzleri (express bağımlılığı GETİRMEZ).
interface MinimalReq {
  headers: Record<string, string | string[] | undefined>;
  rawBody?: string | Buffer;
  body?: unknown;
}
interface MinimalRes {
  headersSent: boolean;
  status(code: number): MinimalRes;
  json(body: unknown): void;
}

/**
 * Express middleware üretir. Ham gövdeyi `req.rawBody` (string/Buffer) ya da Buffer `req.body`'den okur
 * (express.raw veya verify ile ham gövdeyi sakladığından emin ol — imza ham bayt ister).
 * İmza geçersizse 401; imza geçerli ama veri bozuksa 400 `invalid_payload` (kayda yazılır); geçerliyse handler
 * çağrılır, handler yanıt yazmadıysa 200 { ok:true }.
 */
export function expressWebhook<T = unknown>(
  options: WebhookVerifyOptions,
  handler: (envelope: WebhookEnvelope<T>, req: MinimalReq, res: MinimalRes) => void | Promise<void>,
): (req: MinimalReq, res: MinimalRes) => Promise<void> {
  return async (req, res) => {
    const raw =
      typeof req.rawBody === 'string' ? req.rawBody
      : Buffer.isBuffer(req.rawBody) ? req.rawBody.toString('utf8')
      : Buffer.isBuffer(req.body) ? req.body.toString('utf8')
      : '';
    let envelope: WebhookEnvelope<T> | null;
    try {
      envelope = await verifyAndParseWebhook<T>(raw, req.headers['x-restomenum-signature'], options);
    } catch (err) {
      if (!(err instanceof WebhookPayloadError)) throw err;
      console.error(`[restomenum] geçersiz olay verisi (event ${err.envelope.id}): ${err.message}`);
      res.status(400).json({ error: 'invalid_payload' });
      return;
    }
    if (!envelope) {
      res.status(401).json({ error: 'invalid_signature' });
      return;
    }
    await handler(envelope, req, res);
    if (!res.headersSent) res.status(200).json({ ok: true });
  };
}
