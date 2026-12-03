// expressWebhook yanıt kodları (SDK 6.0.0): imza hatası 401, imzalı ama bozuk veri 400 — ikisi karışmaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { expressWebhook, signPayload } from '../../dist/index.js';

const SECRET = 'whsec_test';

function fakeRes() {
  const res = {
    headersSent: false,
    statusCode: 0,
    body: undefined,
    status(code) { res.statusCode = code; return res; },
    json(body) { res.body = body; res.headersSent = true; },
  };
  return res;
}

async function deliver(body, secret) {
  const calls = [];
  const middleware = expressWebhook({ getSecret: () => SECRET }, (envelope) => { calls.push(envelope); });
  const res = fakeRes();
  const req = { headers: { 'x-restomenum-signature': signPayload(body, secret) }, rawBody: body };
  const originalError = console.error;
  console.error = () => {};
  try {
    await middleware(req, res);
  } finally {
    console.error = originalError;
  }
  return { res, calls };
}

const broken = JSON.stringify({ id: 'evt_1', type: 'product.updated', tenantId: 't', occurredAt: 1, data: { id: true } });
const valid = JSON.stringify({ id: 'evt_2', type: 'product.updated', tenantId: 't', occurredAt: 1, data: { id: 'p' } });

test('expressWebhook: imzalı ama bozuk veri 400 invalid_payload; işleyici çağrılmaz', async () => {
  const { res, calls } = await deliver(broken, SECRET);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { error: 'invalid_payload' });
  assert.equal(calls.length, 0);
});

test('expressWebhook: yanlış anahtarla imzalı bozuk veri 401 invalid_signature kalır', async () => {
  const { res, calls } = await deliver(broken, 'whsec_other');
  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { error: 'invalid_signature' });
  assert.equal(calls.length, 0);
});

test('expressWebhook: geçerli olay işleyiciye gider, 200 ok', async () => {
  const { res, calls } = await deliver(valid, SECRET);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true });
  assert.equal(calls[0].data.id, 'p');
});
