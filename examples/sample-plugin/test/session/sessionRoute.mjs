// npm run test:session — /api/me: jeton doğrulanır, yanıt kimliği güven kuralıyla döner
// (staffVerified yalnız true iken true; sub/role/accountId yoksa null). Mağazasız: jeton yerelde imzalanır.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { makeSessionRoute } from '../../src/routes/sessionRoute.mjs';

const SECRET = 'whsec_test_local';
const PLUGIN_ID = 'plg_test';
const b64url = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');

function mint(extra) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url({ alg: 'HS256', typ: 'JWT' });
  const body = b64url({ iss: 'restomenum', aud: PLUGIN_ID, tenantId: 't1', environment: 'sandbox', iat: now, exp: now + 300, ...extra });
  const sig = crypto.createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

async function me(extra) {
  const route = makeSessionRoute({ installStore: { find: () => ({ webhookSecret: SECRET }) }, pluginId: PLUGIN_ID });
  const res = { status: 0, body: null, writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  const originalLog = console.log;
  console.log = () => {};
  try {
    await route({ headers: { authorization: `Bearer ${mint(extra)}` } }, res);
  } finally {
    console.log = originalLog;
  }
  return { status: res.status, body: JSON.parse(res.body) };
}

test('doğrulanmış personel: kimlik alanları aynen, staffVerified true', async () => {
  const r = await me({ sub: 'u1', role: 'manager', accountId: 'u1', staffVerified: true });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { tenantId: 't1', environment: 'sandbox', accountId: 'u1', userId: 'u1', role: 'manager', staffVerified: true });
});

test('ortak kasada PIN ile seçilen personel: staffVerified false', async () => {
  const r = await me({ sub: 'u2', role: 'manager', accountId: 'shared', staffVerified: false });
  assert.equal(r.body.staffVerified, false);
  assert.equal(r.body.accountId, 'shared');
});

test('kimlik claim\'i olmayan jeton: alanlar null, staffVerified false', async () => {
  const r = await me({});
  assert.deepEqual(r.body, { tenantId: 't1', environment: 'sandbox', accountId: null, userId: null, role: null, staffVerified: false });
});
