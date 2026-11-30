// POST /test/messaging-send — TÜKETİCİ tarafını UÇTAN UCA denemek için geliştirme tetiği.
// Kurulumun apiKey'iyle `messaging.send` yeteneğini çağırır (jenerik uç:
// POST /plugin-api/capabilities/messaging.send/invoke); platform isteği tenant'ın BAĞLADIĞI sağlayıcıya
// (ör. WhatsApp eklentisi) iletir. Gerçek eklentide bu çağrı bir iş olayından (sipariş hazır, rezervasyon…)
// yapılır — bkz. api/messaging/sendMessage.mjs. Bu uç yalnız elle deneme içindir.
//
// GÜVENLİK: varsayılan KAPALI. TEST_SEND_TOKEN (≥32 karakter) tanımlı değilse 404 döner. Tanımlıysa her
// istek `X-Test-Token` başlığıyla sabit-zamanlı karşılaştırılır. Tünel açıkken bu uç internetten erişilebilir —
// korumasız bırakmak herkesin sizin adınıza (ve sağlayıcının kredisiyle) mesaj göndermesi demektir.
// Kayda / yanıta apiKey, telefon ya da mesaj metni YAZILMAZ; yalnız sonuç alanları döner.
import { timingSafeEqual } from 'node:crypto';
import { RestomenumClient } from '@restomenum/plugin-sdk';
import { readRawBody, sendJson } from '../lib/http.mjs';

const MIN_TOKEN_LENGTH = 32;

/** @returns route handler */
export function makeTestSendRoute({ installStore, restomenumBase, testSendToken }) {
  const enabled = typeof testSendToken === 'string' && testSendToken.length >= MIN_TOKEN_LENGTH;

  return async function testSendRoute(req, res) {
    if (!enabled) return sendJson(res, 404, { error: 'not_found' });
    if (!tokenMatches(req.headers['x-test-token'], testSendToken)) return sendJson(res, 401, { error: 'unauthorized' });

    let body;
    try {
      body = JSON.parse(await readRawBody(req, res));
    } catch {
      if (res.headersSent) return; // gövde tavanı aşıldı → readRawBody 413'ü zaten yazdı
      return sendJson(res, 400, { error: 'invalid_json' });
    }
    const input = parseInput(body);
    if ('error' in input) return sendJson(res, 400, { error: input.error });

    // Kurulum SANDBOX'ta aranır (test mağazası). Tek kurulum varsa tenantId verilmeden de bulunur.
    const install = input.tenantId ? installStore.find(input.tenantId, 'sandbox') : installStore.soleInstall('sandbox');
    if (!install) {
      return sendJson(res, 409, { error: 'install_not_found', hint: 'Önce test mağazasında /connect ile kurun (birden çok kurulum varsa tenantId verin).' });
    }

    const client = new RestomenumClient(
      restomenumBase ? { apiKey: install.apiKey, baseUrl: restomenumBase } : { apiKey: install.apiKey, environment: 'sandbox' },
    );
    try {
      const result = await client.capabilities.invoke('messaging.send', input.payload);
      // Yalnız sonuç alanları — sağlayıcı yanıtında PII olsa bile dışarı taşınmaz.
      return sendJson(res, 200, {
        requestId: result?.requestId ?? null,
        status: result?.status ?? null,
        providerMessageId: result?.providerMessageId ?? null,
        idempotentReplay: result?.idempotentReplay === true,
        ...(result?.error ? { error: { code: result.error.code ?? null } } : {}),
      });
    } catch (error) {
      // ApiError: platform hata kodu + HTTP durumu (noProvider 424, scope.denied 403, timeout 504 …).
      console.error('test/messaging-send başarısız', error?.code ?? error?.name ?? 'unknown', error?.status ?? '');
      return sendJson(res, 502, { error: { code: error?.code ?? 'unexpected', status: error?.status ?? null } });
    }
  };
}

/** Gövdeyi AÇIKÇA eşler: yalnız tanınan alanlar sağlayıcıya gider. */
function parseInput(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid_body' };
  const customerId = typeof body.customerId === 'string' ? body.customerId.trim() : '';
  const packetId = typeof body.packetId === 'string' ? body.packetId.trim() : '';
  if (Boolean(customerId) === Boolean(packetId)) return { error: 'to_required: customerId VEYA packetId (tam biri)' };
  const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
  if (!idempotencyKey || idempotencyKey.length > 64) return { error: 'idempotencyKey_required (≤64)' };

  const payload = { to: customerId ? { customerId } : { packetId }, idempotencyKey };
  if (typeof body.text === 'string' && body.text) payload.text = body.text;
  if (typeof body.templateId === 'string' && body.templateId) {
    const params = body.params && typeof body.params === 'object' && !Array.isArray(body.params) ? body.params : {};
    payload.template = { id: body.templateId, params, ...(typeof body.language === 'string' ? { language: body.language } : {}) };
  }
  if (!payload.text && !payload.template) return { error: 'text VEYA templateId gerekli' };
  const tenantId = typeof body.tenantId === 'string' && body.tenantId ? body.tenantId : undefined;
  return { tenantId, payload };
}

function tokenMatches(given, expected) {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
