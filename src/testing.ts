// Test/geliştirme yardımcıları — imzalı, ŞEKLİ GEÇERLİ webhook gövdesi üretir.
//
// Neden: `signPayload` zaten export edilmişti ama imzalanacak zarfı elle kurmak gerekiyordu; zorunlu bir
// alanı (özellikle `environment`) unutmak testleri sessizce kırıyordu. Bu yardımcılar zarfı SDK'nın kendi
// şeklinden üretir → uydurma JSON yok.
import { signPayload } from './signature.js';
import type { Environment } from './config.js';
import type { WebhookEnvelope } from './models/envelope.js';
import type { EventPayloadMap } from './models/eventPayloads.js';
import type { Actor } from './models/event.js';

export interface BuildEnvelopeOptions<T extends keyof EventPayloadMap> {
  type: T;
  data: EventPayloadMap[T];
  tenantId: string;
  /** Varsayılan "sandbox" — testte gerçek teslim ortamını taklit et. */
  environment?: Environment;
  /** Idempotency anahtarı; verilmezse tipten türetilen sabit bir değer (retry/dedup testleri için). */
  id?: string;
  /** Zarf şema sürümü. Varsayılan "1". */
  version?: string;
  /** Epoch MİLİSANİYE. Varsayılan 0 — testler deterministik kalsın. */
  occurredAt?: number;
  /**
   * Değişikliğin kaynağı (`staff` | `plugin` + `pluginId` | `system`). Verilmezse zarfa **hiç
   * eklenmez** — gerçek teslimde de opsiyonel olduğu için "alan yok" hâlini test edebilirsin.
   */
  actor?: Actor;
  /**
   * Satış sırası — **ikisi birlikte** verilmelidir (numaranın hangi hatta ait olduğu scope'suz
   * bilinemez); yalnız biri verilirse zarfa **hiçbiri** eklenmez. Verilmezse "sıra bilgisi gelmeyen
   * teslim" hâlini test edersin.
   */
  sequence?: number;
  /** `sq_` önekli opak satış hattı kimliği (bkz. {@link BuildEnvelopeOptions.sequence}). */
  sequenceScope?: string;
}

/**
 * Geçerli bir webhook zarfı kurar (tipli `data` ile). Zorunlu alanların hiçbiri atlanamaz.
 *
 * @example
 * const envelope = buildTestEnvelope({
 *   type: 'packet.created',
 *   data: packetFixture,        // ← Packet olarak tip denetlenir
 *   tenantId: 'tnt_test',
 * });
 */
export function buildTestEnvelope<T extends keyof EventPayloadMap>(
  options: BuildEnvelopeOptions<T>,
): WebhookEnvelope<EventPayloadMap[T]> & { type: T } {
  const {
    type, data, tenantId, environment = 'sandbox', id, version = '1', occurredAt = 0, actor,
    sequence, sequenceScope,
  } = options;
  return {
    id: id ?? `evt_test_${String(type).replace(/\./g, '_')}`,
    type,
    version,
    ...(actor ? { actor } : {}),
    environment,
    tenantId,
    occurredAt,
    ...(typeof sequence === 'number' && sequenceScope ? { sequence, sequenceScope } : {}),
    data,
  };
}

export interface SignedEnvelope<T extends keyof EventPayloadMap> {
  /** İmzalanan HAM gövde — doğrulayıcıya BUNU ver (yeniden JSON.stringify etme, imza bozulur). */
  rawBody: string;
  /** `X-Restomenum-Signature` başlığının değeri. */
  signature: string;
  /** Kurulan zarf (assert'ler için). */
  envelope: WebhookEnvelope<EventPayloadMap[T]> & { type: T };
}

/**
 * Zarfı kurar, JSON'a serileştirir ve imzalar → doğrulayıcıya doğrudan verilebilir üçlü.
 *
 * ⚠️ `rawBody`'yi olduğu gibi geçir: imza HAM baytlar üzerinden doğrulanır, yeniden serileştirme
 * (anahtar sırası/boşluk) imzayı geçersiz kılar.
 *
 * @example
 * const { rawBody, signature } = signTestEnvelope(
 *   { type: 'table.created', data: tableFixture, tenantId: 'tnt_test' },
 *   webhookSecret,
 * );
 * const envelope = await verifyAndParseWebhook(rawBody, signature, { getSecret: () => webhookSecret });
 */
export function signTestEnvelope<T extends keyof EventPayloadMap>(
  options: BuildEnvelopeOptions<T>,
  webhookSecret: string,
  timestampSec?: number,
): SignedEnvelope<T> {
  const envelope = buildTestEnvelope(options);
  const rawBody = JSON.stringify(envelope);
  return { rawBody, signature: signPayload(rawBody, webhookSecret, timestampSec), envelope };
}
