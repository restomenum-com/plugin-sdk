// npm run test:webhook — /webhook yanıt kodları: imza hatası 401, imzalı ama bozuk veri 400, beklenmeyen hata yukarı.
// Mağazasız: gövde yerelde imzalanır, rota in-process çalışır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import * as sdk from '@restomenum/plugin-sdk';
import { makeWebhookRoute } from '../src/routes/webhookRoute.mjs';
import { SeenEventStore } from '../src/store/SeenEventStore.mjs';

const SECRET = 'whsec_test_local';
const TENANT = 'tnt_test';
// 400 yolu SDK 6.0.0 ile geldi; kurulu SDK daha eskiyse o test atlanır (görünür "skipped").
const hasPayloadError = 'WebhookPayloadError' in sdk;

function route(find) {
  return makeWebhookRoute({ installStore: { find }, seenEventStore: new SeenEventStore() });
}
const installed = (tenantId, environment) =>
  tenantId === TENANT && environment === 'sandbox' ? { tenantId, environment, webhookSecret: SECRET, scopes: [] } : null;

const mkReq = (body, sig) => Object.assign(Readable.from([Buffer.from(body, 'utf8')]), { headers: { 'x-restomenum-signature': sig } });
const mkRes = () => ({ status: 0, body: null, writeHead(s) { this.status = s; }, end(b) { this.body = b; } });

async function deliver(webhook, body, secret) {
  const res = mkRes();
  const originalError = console.error;
  console.error = () => {};
  try {
    await webhook(mkReq(body, sdk.signPayload(body, secret)), res);
  } finally {
    console.error = originalError;
  }
  return { status: res.status, body: JSON.parse(res.body) };
}

const envelope = (data) =>
  JSON.stringify({ id: 'evt_1', type: 'product.updated', version: '1', environment: 'sandbox', tenantId: TENANT, occurredAt: 1, data });

test('imzalı ama bozuk veri 400 invalid_payload olur', { skip: !hasPayloadError && 'kurulu SDK 6.0.0 öncesi' }, async () => {
  assert.deepEqual(await deliver(route(installed), envelope({ id: true }), SECRET), { status: 400, body: { error: 'invalid_payload' } });
});

test('yanlış anahtarla imzalı bozuk veri 401 invalid_signature kalır', async () => {
  assert.deepEqual(await deliver(route(installed), envelope({ id: true }), 'whsec_other'), { status: 401, body: { error: 'invalid_signature' } });
});

test('veri hatası dışındaki hata 400 sayılmaz, yukarı iletilir', async () => {
  const failing = route(() => { throw new Error('store down'); });
  await assert.rejects(deliver(failing, envelope({ id: 'p' }), SECRET), /store down/);
});
