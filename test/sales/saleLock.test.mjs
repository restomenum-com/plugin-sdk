// Satış kilidi eşleyicileri + istemci metotları (§18.4: eşleyici yazan tur testini de yazar).
// Şekiller firebase 869a8164d saleLock/* kaynağından (lockRequest.js, saleLockView, saleUnlocked.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSaleLock, parseSaleLockResult, parseSaleOperationLockInfo, parseSaleUnlockedPayload,
  isSaleLockOperation, isSaleOperationLocked, SALE_LOCK_OPERATIONS, isSaleLineErrorCode,
  RestomenumClient, ApiError, EVENT_TYPES, SCOPES,
} from '../../dist/index.js';

const LOCK = {
  valid: true,
  operations: ['order.add', 'payment.add'],
  pluginId: 'plg_1',
  pluginName: 'E-belge',
  reason: 'E-belge kesildi',
  documentNo: 'DOC-1',
  lockedAt: 1718200031000,
  updatedAt: 1718200031000,
  revision: 42,
};

function clientReturning(status, body) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { client: new RestomenumClient({ apiKey: 's.p.k', baseUrl: 'https://x.test', fetchImpl }), calls };
}

test('katalogda sales:lock ve sale.unlocked var; yedi işlem', () => {
  assert.ok(SCOPES.includes('sales:lock'));
  assert.ok(EVENT_TYPES.includes('sale.unlocked'));
  assert.deepEqual([...SALE_LOCK_OPERATIONS], ['order.add', 'order.edit', 'order.cancel', 'sale.move', 'payment.add', 'payment.cancel', 'sale.reopen']);
  assert.ok(isSaleLockOperation('sale.move'));
  assert.ok(!isSaleLockOperation('sale.close'));
  assert.ok(isSaleLineErrorCode('sale_operation_locked'));
});

test('kilit görünümü birebir eşlenir, tanınmayan alan taşınır', () => {
  const l = parseSaleLock({ ...LOCK, extraField: 1 });
  for (const [k, v] of Object.entries(LOCK)) assert.deepEqual(l[k], v, k);
  assert.equal(l.extraField, 1);
  assert.equal(parseSaleLock(null), null);
  assert.equal(parseSaleLock(undefined), null);
  assert.throws(() => parseSaleLock({ operations: [] }), TypeError);
});

test('okunamayan kilit: valid:false, alanlar null', () => {
  const l = parseSaleLock({ valid: false, operations: [...SALE_LOCK_OPERATIONS], pluginId: null, pluginName: null, reason: null, documentNo: null, lockedAt: null, updatedAt: null, revision: null });
  assert.equal(l.valid, false);
  assert.equal(l.operations.length, 7);
  assert.equal(l.revision, null);
});

test('yanıt eşleyici: id zorunlu, lock null olabilir, replayed yalnız true ile', () => {
  const r = parseSaleLockResult({ tableId: 'masa-1', id: 'masa-1', lock: null, replayed: false });
  assert.equal(r.id, 'masa-1');
  assert.equal(r.tableId, 'masa-1');
  assert.equal(r.lock, null);
  assert.equal(r.replayed, false);
  assert.equal(parseSaleLockResult({ id: 'p', lock: LOCK, replayed: 'true' }).replayed, false);
  assert.throws(() => parseSaleLockResult({ lock: null }), TypeError);
  // Gönderilmeyen lock "kilit yok" sayılmaz; yalnız açık null öyledir.
  assert.throws(() => parseSaleLockResult({ id: 't' }), TypeError);
  assert.throws(() => parseSaleLockResult({ id: 't', lock: { ...LOCK, operations: undefined } }), TypeError);
  assert.throws(() => parseSaleLockResult({ id: 't', lock: { ...LOCK, operations: ['order.add', 7] } }), TypeError);
  // Bilinmeyen (yeni) işlem adı korunur.
  assert.deepEqual(parseSaleLockResult({ id: 't', lock: { ...LOCK, operations: ['future.op'] } }).lock.operations, ['future.op']);
});

test('tables.lock doğru yola gövdeyi gönderir ve yanıtı eşler', async () => {
  const { client, calls } = clientReturning(200, { success: true, data: { tableId: 'masa-1', id: 'masa-1', lock: LOCK, replayed: false } });
  const input = { tableId: 'masa-1', uuid: 'u1', idempotencyKey: 'k1', operations: ['order.add'], documentNo: 'DOC-1', reason: 'E-belge kesildi' };
  const r = await client.tables.lock(input);
  assert.equal(calls[0].url, 'https://x.test/plugin-api/tables/lock');
  assert.deepEqual(JSON.parse(calls[0].init.body), input);
  assert.equal(r.lock.documentNo, 'DOC-1');
});

test('tables.get / packets.get: reason silinmiş kilit null olur, kilitsiz eski yanıt aynen kalır', async () => {
  const { reason, ...noReason } = LOCK;
  void reason;
  const t = await clientReturning(200, { success: true, data: { tableId: 'masa-1', uuid: 'u1', lock: noReason } }).client.tables.get('masa-1');
  assert.equal(t.lock.reason, null);
  assert.equal(t.uuid, 'u1');
  const p = await clientReturning(200, { success: true, data: { packetId: 'p1', lock: null } }).client.packets.get('p1');
  assert.equal(p.lock, null);
  const old = await clientReturning(200, { success: true, data: { packetId: 'p1' } }).client.packets.get('p1');
  assert.equal('lock' in old, false);
  await assert.rejects(clientReturning(200, { success: true, data: { tableId: 'm', lock: { valid: 'x' } } }).client.tables.get('m'), TypeError);
});

test('packets.unlock yolu', async () => {
  const { client, calls } = clientReturning(200, { success: true, data: { packetId: 'p1', id: 'p1', lock: null, replayed: true } });
  const r = await client.packets.unlock({ packetId: 'p1', uuid: 'u1', idempotencyKey: 'k2', documentNo: 'DOC-1' });
  assert.equal(calls[0].url, 'https://x.test/plugin-api/packets/unlock');
  assert.equal(r.replayed, true);
  assert.equal(r.packetId, 'p1');
});

test('409 sale_lock_changed → currentDocumentNo; sale_payment_in_progress → paymentIds/device/retryable', async () => {
  const a = clientReturning(409, { success: false, status: 409, message: 'sale_lock_changed', code: 'sale_lock_changed', currentDocumentNo: 'DOC-0' });
  const e1 = await a.client.tables.lock({ tableId: 't', uuid: 'u', idempotencyKey: 'k', operations: ['order.add'], documentNo: 'D', reason: 'r' }).catch((e) => e);
  assert.ok(e1 instanceof ApiError);
  assert.equal(e1.errorCode, 'sale_lock_changed');
  assert.equal(e1.currentDocumentNo, 'DOC-0');
  const b = clientReturning(409, { success: false, status: 409, message: 'sale_payment_in_progress', code: 'sale_payment_in_progress', paymentIds: [], device: 'inpos', retryable: false });
  const e2 = await b.client.packets.lock({ packetId: 'p', uuid: 'u', idempotencyKey: 'k', operations: ['payment.add'], documentNo: 'D', reason: 'r' }).catch((e) => e);
  assert.deepEqual(e2.paymentIds, []);
  assert.equal(e2.device, 'inpos');
  assert.equal(e2.retryable, false);
});

test('sale_operation_locked: code alanında (satır uçları) da message alanında (update-payments) da tanınır', async () => {
  const lock = { operation: 'order.add', reason: 'E-belge kesildi', documentNo: 'DOC-1', pluginName: 'E-belge' };
  const a = clientReturning(409, { success: false, status: 409, code: 'sale_operation_locked', message: 'This operation is locked on the sale (order.add)', lock });
  const e1 = await a.client.tables.addLines({ id: 't', idempotencyKey: 'k', items: [] }).catch((e) => e);
  assert.ok(isSaleOperationLocked(e1));
  assert.deepEqual(e1.saleOperationLock, lock);
  const b = clientReturning(409, { success: false, status: 409, message: 'sale_operation_locked', lock: { ...lock, operation: 'payment.add' } });
  const e2 = await b.client.packets.updatePayments({ packetId: 'p', payments: [] }).catch((e) => e);
  assert.ok(isSaleOperationLocked(e2));
  assert.equal(e2.saleOperationLock.operation, 'payment.add');
  const c = clientReturning(409, { success: false, status: 409, code: 'sale_locked', message: 'locked' });
  const e3 = await c.client.tables.addLines({ id: 't', idempotencyKey: 'k', items: [] }).catch((e) => e);
  assert.equal(isSaleOperationLocked(e3), false, 'personel kilidi sale_locked ayrı');
  assert.equal(e3.saleOperationLock, undefined);
  assert.equal(parseSaleOperationLockInfo(LOCK), undefined, 'tam kilit görünümü kısa bilgi değildir');
});

test('sale.unlocked gövdesi eşlenir; boş gövde null; zorunlu alan eksikse fırlar', () => {
  const data = {
    saleType: 'table', saleId: 'masa-1', closed: true, uuid: 'u1', operations: ['order.add'], remainingOperations: [],
    documentNo: 'DOC-1', by: { role: 'manager' }, reason: 'Müşteri itiraz etti', revision: 43, at: 1718200099000,
  };
  const p = parseSaleUnlockedPayload(data);
  for (const [k, v] of Object.entries(data)) assert.deepEqual(p[k], v, k);
  assert.equal(parseSaleUnlockedPayload({}), null);
  assert.equal(parseSaleUnlockedPayload({ ...data, closed: undefined }).closed, false, 'eski bildirim');
  assert.throws(() => parseSaleUnlockedPayload({ ...data, closed: 'true' }), TypeError);
  assert.equal(parseSaleUnlockedPayload({ ...data, reason: undefined, documentNo: null }).reason, null);
  assert.throws(() => parseSaleUnlockedPayload({ ...data, saleType: 'order' }), TypeError);
  assert.throws(() => parseSaleUnlockedPayload({ ...data, by: {} }), TypeError);
  assert.throws(() => parseSaleUnlockedPayload({ ...data, revision: '43' }), TypeError);
  assert.throws(() => parseSaleUnlockedPayload(null), TypeError);
  // Eksik remainingOperations [] ("kilit tamamen kalktı") sayılmaz.
  assert.throws(() => parseSaleUnlockedPayload({ ...data, remainingOperations: undefined }), TypeError);
  assert.throws(() => parseSaleUnlockedPayload({ ...data, operations: 'order.add' }), TypeError);
});
