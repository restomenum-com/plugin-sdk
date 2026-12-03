// Satır uçları + kuru çalıştırma + tables/update (§18.4: eşleyici yazan tur testini de yazar).
//
// Ağ yok: sahte `fetchImpl` her isteği kaydeder ve hazır gövde döner. Test iki şeyi kanıtlar:
// (1) istemci doğru yöntem/yol/gövde/başlıkla konuşuyor, (2) yanıt ve hata gövdesi doğru eşleniyor.
// Gövde şekilleri Restomenum koduyla aynıdır (v3 `lines/saleLineWriter.js` `_response`, `lineErrors.js`).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RestomenumClient, ApiError, isSaleLineErrorCode, SALE_LINE_ERROR_CODES,
  parseSaleLineResult, parseValidationResult, parseTableUpdateResult,
} from '../../dist/index.js';

const BASE = 'https://ornek.test';

function fakeFetch(status, body) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { calls, impl };
}

function client(status, body) {
  const f = fakeFetch(status, body);
  return { c: new RestomenumClient({ apiKey: 'key-123', baseUrl: BASE, fetchImpl: f.impl }), calls: f.calls };
}

const OK = {
  success: true,
  data: {
    id: 'masa-12', uuid: 'u-1', revision: 8, total: 120, paid: 0,
    lines: [{ lineId: 'masa-12-a1b2c', productId: 'p-1', quantity: 3 }], replayed: false,
  },
};

const CASES = [
  ['packets', 'addLines', 'add-lines', { id: 'pk-1', idempotencyKey: 'k1', expectedRevision: 7, items: [{ product: 'p-1', quantity: 3 }] }],
  ['packets', 'setLineQuantity', 'set-line-quantity', { id: 'pk-1', idempotencyKey: 'k2', lineId: 'l-1', quantity: 1 }],
  ['packets', 'removeLines', 'remove-lines', { id: 'pk-1', idempotencyKey: 'k3', lineIds: ['l-1'] }],
  ['tables', 'addLines', 'add-lines', { id: 'masa-12', idempotencyKey: 'k4', expectedUuid: 'u-1', items: [{ product: 'p-1', quantity: 0.5 }] }],
  ['tables', 'setLineQuantity', 'set-line-quantity', { id: 'masa-12', idempotencyKey: 'k5', lineId: 'l-1', quantity: 1.5 }],
  ['tables', 'removeLines', 'remove-lines', { id: 'masa-12', idempotencyKey: 'k6', lineIds: ['l-1', 'l-2'] }],
];

for (const [group, method, path, input] of CASES) {
  test(`${group}.${method} → POST /plugin-api/${group}/${path}, gövde + başlıklar`, async () => {
    const { c, calls } = client(200, OK);
    const r = await c[group][method](input);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `${BASE}/plugin-api/${group}/${path}`);
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer key-123');
    assert.equal(calls[0].init.headers['content-type'], 'application/json');
    assert.deepEqual(JSON.parse(calls[0].init.body), input);
    assert.equal(r.revision, 8);
    assert.deepEqual(r.lines, OK.data.lines);
    assert.equal(r.replayed, false);
  });
}

test('validate / tables.update doğru yola gider', async () => {
  for (const [group, method, path] of [['packets', 'validate', 'validate'], ['tables', 'validate', 'validate']]) {
    const { c, calls } = client(200, { success: true, data: { dryRun: true, valid: true, findings: [], totals: { total: 50, paid: 0 } } });
    const r = await c[group][method]({ tableId: 'masa-12' });
    assert.equal(calls[0].url, `${BASE}/plugin-api/${group}/${path}`);
    assert.deepEqual(r.totals, { total: 50, paid: 0 });
  }
  const { c, calls } = client(200, { success: true, data: { tableId: 'masa-12', id: 'masa-12', updated: ['personCount'], total: 40, personCount: 4 } });
  const r = await c.tables.update({ id: 'masa-12', personCount: 4 });
  assert.equal(calls[0].url, `${BASE}/plugin-api/tables/update`);
  assert.deepEqual(JSON.parse(calls[0].init.body), { id: 'masa-12', personCount: 4 });
  assert.deepEqual(r.updated, ['personCount']);
});

test('tekrar gönderim: replayed:true taşınır', async () => {
  const { c } = client(200, { success: true, data: { ...OK.data, replayed: true } });
  const r = await c.packets.addLines(CASES[0][3]);
  assert.equal(r.replayed, true);
});

async function rejects(status, body) {
  const { c } = client(status, body);
  try {
    await c.tables.setLineQuantity({ id: 'masa-12', idempotencyKey: 'k', lineId: 'l', quantity: 1 });
  } catch (e) {
    return e;
  }
  assert.fail('hata bekleniyordu');
}

test('409 revision_conflict → errorCode + currentRevision', async () => {
  const e = await rejects(409, { success: false, status: 409, code: 'revision_conflict', message: 'The sale changed since revision 7', currentRevision: 9 });
  assert.ok(e instanceof ApiError);
  assert.equal(e.status, 409);
  assert.equal(e.errorCode, 'revision_conflict');
  assert.equal(e.currentRevision, 9);
  assert.ok(isSaleLineErrorCode(e.errorCode));
});

test('404 table_not_open / packet_not_open', async () => {
  const e = await rejects(404, { success: false, status: 404, code: 'table_not_open', message: 'No open table with this id; open one with tables/create' });
  assert.equal(e.status, 404);
  assert.equal(e.errorCode, 'table_not_open');
  assert.equal(e.currentRevision, undefined);
  const { c } = client(404, { success: false, status: 404, code: 'packet_not_open', message: 'No open packet with this id; open one with packets/create' });
  await assert.rejects(c.packets.removeLines({ id: 'x', idempotencyKey: 'k', lineIds: ['l'] }), (err) => err.errorCode === 'packet_not_open');
});

test('403 scope_denied: eski code (message) KORUNUR, errorCode eklenir', async () => {
  const e = await rejects(403, { success: false, message: 'plugin.scope.denied', code: 'scope_denied' });
  assert.equal(e.status, 403);
  assert.equal(e.code, 'plugin.scope.denied');
  assert.equal(e.errorCode, 'scope_denied');
});

test('400 validation_failed', async () => {
  const e = await rejects(400, { success: false, status: 400, code: 'validation_failed', message: 'quantity must be a positive whole number or a half portion (0.5 / 1.5) for this product' });
  assert.equal(e.status, 400);
  assert.equal(e.errorCode, 'validation_failed');
});

test('eski uç hatası: errorCode yok, code = message (davranış değişmedi)', async () => {
  const { c } = client(404, { success: false, status: 404, message: 'plugin.packets.notFound' });
  await assert.rejects(c.packets.get('yok'), (err) => err.code === 'plugin.packets.notFound' && err.errorCode === undefined);
});

test('kod listesi: 31 kod (sale_operation_locked dahil), tekrarsız; bilinmeyen kod tanınmaz', () => {
  assert.equal(SALE_LINE_ERROR_CODES.length, 31);
  assert.equal(new Set(SALE_LINE_ERROR_CODES).size, 31);
  assert.equal(isSaleLineErrorCode('gelecek_kod'), false);
});

test('eşleyiciler: zorunlu alan yoksa fırlar, tanınmayan alan taşınır', () => {
  assert.throws(() => parseSaleLineResult({ ...OK.data, revision: undefined }), TypeError);
  assert.throws(() => parseSaleLineResult(null), TypeError);
  assert.equal(parseSaleLineResult({ ...OK.data, yeni: 1 }).yeni, 1);
  assert.throws(() => parseValidationResult({ dryRun: true, findings: [] }), TypeError);
  const v = parseValidationResult({ dryRun: true, valid: false, findings: [{ code: 'table_already_open', message: 'Table is already open', path: 'tableId' }] });
  assert.equal(v.findings[0].path, 'tableId');
  assert.equal(v.totals, undefined);
  assert.throws(() => parseTableUpdateResult({ tableId: 'm', updated: [] }), TypeError);
});

// Bulgu (RM-0378 tur 1): yalnız not değişince arka uç kayıttaki HAM personCount'u döner (eski kayıtta metin
// ya da yok). Yazım başarılıdır → eşleyici fırlatmamalı (hoşgörülü okuyucu).
test('tables/update personCount: "2" → 2, null → null, eksik → null; fırlatma yok', () => {
  const base = { tableId: 'masa-12', id: 'masa-12', updated: ['note'], total: 40 };
  assert.equal(parseTableUpdateResult({ ...base, personCount: '2' }).personCount, 2);
  assert.equal(parseTableUpdateResult({ ...base, personCount: null }).personCount, null);
  assert.equal(parseTableUpdateResult(base).personCount, null);
  assert.equal(parseTableUpdateResult({ ...base, personCount: 'iki' }).personCount, null);
  assert.equal(parseTableUpdateResult({ ...base, personCount: 4 }).personCount, 4);
  assert.equal(parseTableUpdateResult({ ...base, personCount: 2.5 }).personCount, null); // tam sayı değil
  assert.throws(() => parseTableUpdateResult({ updated: [], total: 40 }), TypeError); // tableId zorunlu kalır
  assert.throws(() => parseTableUpdateResult({ tableId: 'masa-12', updated: [] }), TypeError); // total zorunlu kalır
});

test('currentRevision yalnız tam sayıysa alınır: metin "9" → undefined', async () => {
  const e = await rejects(409, { success: false, status: 409, code: 'revision_conflict', message: 'x', currentRevision: '9' });
  assert.equal(e.errorCode, 'revision_conflict');
  assert.equal(e.currentRevision, undefined);
});
