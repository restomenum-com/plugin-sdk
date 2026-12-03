// Oturum jetonundaki kimlik alanları (sub, role, accountId, staffVerified): varsa türü denetlenir,
// yoksa eski jeton kabul edilir (§18.4 — sınırda alan alan doğrulama).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifySessionToken, SessionError } from '../../dist/index.js';

const SECRET = 'whsec_test';
const PLUGIN_ID = 'plg_test';
const b64url = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');

function mint(extra) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url({ alg: 'HS256', typ: 'JWT' });
  const body = b64url({ iss: 'restomenum', aud: PLUGIN_ID, tenantId: 't1', environment: 'sandbox', iat: now, exp: now + 300, ...extra });
  const sig = crypto.createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}
const verify = (extra) => verifySessionToken(mint(extra), { pluginId: PLUGIN_ID, webhookSecret: SECRET });

test('kimlik alanları doğru türdeyse aynen döner', async () => {
  const claims = await verify({ sub: 'u1', role: 'staff', accountId: 'acc1', staffVerified: false });
  assert.equal(claims.accountId, 'acc1');
  assert.equal(claims.staffVerified, false);
  assert.equal(claims.sub, 'u1');
});

test('kimlik alanı olmayan eski jeton kabul edilir', async () => {
  const claims = await verify({});
  assert.equal(claims.sub, undefined);
  assert.equal(claims.staffVerified, undefined);
});

test('yanlış türdeki kimlik alanı bozuk jeton sayılır', async () => {
  for (const extra of [{ accountId: 42 }, { staffVerified: 'false' }, { sub: 7 }, { role: ['manager'] }]) {
    await assert.rejects(verify(extra), (e) => e instanceof SessionError && e.reason === 'malformed', JSON.stringify(extra));
  }
});
