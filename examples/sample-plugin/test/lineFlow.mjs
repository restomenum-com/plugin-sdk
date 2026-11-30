// npm run test:lines — satır işlemleri örneğinin (src/api/lines/saleLines.mjs) ÇEVRİMDIŞI testi.
// Ağ YOK: sahte fetch bir açık hesabı taklit eder (gövde şekilleri platform sözleşmesiyle aynı).
// Kanıtlanan: iki adımlı azaltma, ağ hatasında AYNI anahtarla tekrar, sürüm çakışmasında yeniden okuyup
// YENİ anahtarla tekrar, kapalı hesapta hesap açmadan durma, hata kodlarının kullanıcı mesajına çevrilmesi,
// okuma (get) hatalarının da aynı çeviriden geçmesi, sonucu belirsiz hatada (ağ/zaman aşımı/5xx) AYNI anahtar,
// Çok adımlı işlemin korumaları ayrı dosyada: test/lineGuards.mjs (RM-0385).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeServer } from './fakeSaleServer.mjs';
import { addLines, setLineQuantity, removeLines, quantitySteps, retryPending, LineOperationError } from '../src/api/lines/saleLines.mjs';

test('quantitySteps: tartısızda düşen adet kümede değilse iki adım', () => {
  assert.deepEqual(quantitySteps(3, 0.5), [1, 0.5]);
  assert.deepEqual(quantitySteps(4, 1.5), [2, 1.5]);
  assert.deepEqual(quantitySteps(3, 1), [1]);
  assert.deepEqual(quantitySteps(2, 1.5), [1.5]);
  assert.deepEqual(quantitySteps(1.5, 0.5), [0.5]);
  assert.deepEqual(quantitySteps(1, 4), [4]);
  assert.deepEqual(quantitySteps(2.5, 0.3, { weighed: true }), [0.3]);
});

test('3 → 0.5: iki çağrı, her biri kendi anahtarı ve güncel sürümüyle', async () => {
  const s = fakeServer([]);
  await setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5);
  assert.deepEqual(s.posts.map((p) => p.body.quantity), [1, 0.5]);
  assert.equal(s.posts[0].path, '/plugin-api/tables/set-line-quantity');
  assert.notEqual(s.posts[0].body.idempotencyKey, s.posts[1].body.idempotencyKey);
  assert.deepEqual(s.posts.map((p) => p.body.expectedRevision), [4, 5]);
  assert.equal(s.posts[0].body.expectedUuid, 'u-1');
});

test('ağ hatası: AYNI anahtarla tekrar (çift yazım yok)', async () => {
  const s = fakeServer(['network', 'ok']);
  const r = await addLines(s.client, 'packet', 'pk-1', [{ product: 'p-1', quantity: 2 }]);
  assert.equal(s.posts.length, 2);
  assert.equal(s.posts[0].path, '/plugin-api/packets/add-lines');
  assert.equal(s.posts[0].body.idempotencyKey, s.posts[1].body.idempotencyKey);
  assert.equal(r.revision, 5);
});

test('409 revision_conflict: yeniden oku, YENİ anahtarla bir kez dene', async () => {
  const conflict = { status: 409, body: { success: false, status: 409, code: 'revision_conflict', message: 'The sale changed since revision 4', currentRevision: 6 } };
  const s = fakeServer([conflict, 'ok']);
  await removeLines(s.client, 'table', 'masa-1', ['l-1']);
  assert.equal(s.posts.length, 2);
  assert.equal(s.gets(), 2);
  assert.notEqual(s.posts[0].body.idempotencyKey, s.posts[1].body.idempotencyKey);
});

test('ikinci çakışmada durur ve kullanıcıya anlaşılır hata verir', async () => {
  const conflict = { status: 409, body: { success: false, status: 409, code: 'revision_conflict', message: 'x', currentRevision: 6 } };
  const s = fakeServer([conflict, conflict]);
  await assert.rejects(removeLines(s.client, 'table', 'masa-1', ['l-1']), (e) => e instanceof LineOperationError && e.reason === 'conflict');
  assert.equal(s.posts.length, 2);
});

test('404 table_not_open: tekrar yok, hesap açılmaz', async () => {
  const closed = { status: 404, body: { success: false, status: 404, code: 'table_not_open', message: 'No open table with this id; open one with tables/create' } };
  const s = fakeServer([closed]);
  await assert.rejects(addLines(s.client, 'table', 'masa-1', [{ product: 'p-1', quantity: 1 }]), (e) => e.reason === 'closed');
  assert.equal(s.posts.length, 1);
  assert.ok(s.posts.every((p) => !p.path.endsWith('/create')));
});

test('409 line_quantity_not_editable → satırı çıkar önerisi; 409 idempotency_key_reused ayrı', async () => {
  const notEditable = { status: 409, body: { success: false, status: 409, code: 'line_quantity_not_editable', message: 'x' } };
  const s = fakeServer([notEditable], { lines: { 'l-1': 2.5 } });
  await assert.rejects(setLineQuantity(s.client, 'packet', 'pk-1', 'l-1', 2.5, 1), (e) => e.reason === 'notEditable' && /çıkarıp/.test(e.message));
  const reused = { status: 409, body: { success: false, status: 409, code: 'idempotency_key_reused', message: 'x' } };
  const s2 = fakeServer([reused]);
  await assert.rejects(addLines(s2.client, 'packet', 'pk-1', [{ product: 'p-1', quantity: 1 }]), (e) => e.reason === 'keyReused');
});

test('okuma 404 plugin.tables.notFound (hesap kapandı): closed iletisi, yazma denenmez', async () => {
  const notFound = { status: 404, body: { success: false, message: 'plugin.tables.notFound' } };
  const s = fakeServer([], { getPlan: [notFound] });
  await assert.rejects(addLines(s.client, 'table', 'masa-1', [{ product: 'p-1', quantity: 1 }]),
    (e) => e instanceof LineOperationError && e.reason === 'closed' && !/plugin\./.test(e.message));
  assert.equal(s.posts.length, 0);
});

test('okuma 403 plugin.scope.denied: anlaşılır izin iletisi, ham kod kullanıcıya gitmez', async () => {
  const denied = { status: 403, body: { success: false, message: 'plugin.scope.denied' } };
  const s = fakeServer([], { getPlan: [denied] });
  await assert.rejects(removeLines(s.client, 'packet', 'pk-1', ['l-1']),
    (e) => e.reason === 'forbidden' && /izni yok/.test(e.message) && !/plugin\./.test(e.message));
  assert.equal(s.posts.length, 0);
});

test('5xx ve zaman aşımı: AYNI anahtarla tekrar, sonra yazım', async () => {
  const internal = { status: 500, body: { success: false, message: 'internal' } };
  const s = fakeServer([internal, 'timeout', 'ok']);
  const r = await addLines(s.client, 'packet', 'pk-1', [{ product: 'p-1', quantity: 2 }]);
  assert.equal(s.posts.length, 3);
  assert.equal(new Set(s.posts.map((p) => p.body.idempotencyKey)).size, 1);
  assert.equal(r.revision, 5);
});

test('tekrarlar biterse unreachable + anlaşılır ileti; retryPending AYNI anahtar ve gövdeyle gönderir', async () => {
  const s = fakeServer(['network', 'network', 'network', 'replay']);
  let err;
  await assert.rejects(addLines(s.client, 'table', 'masa-1', [{ product: 'p-1', quantity: 1 }]), (e) => { err = e; return true; });
  assert.equal(err.reason, 'unreachable');
  assert.match(err.message, /tekrar deneyin/);
  assert.ok(!/fetch failed/.test(err.message));
  assert.equal(s.posts.length, 3);
  const r = await retryPending(s.client, 'table', err);
  assert.equal(r.replayed, true);
  assert.equal(s.posts.length, 4);
  assert.deepEqual(s.posts[3].body, s.posts[0].body);
});

test('400 validation_failed → ne yapılacağını söyleyen ileti; tekrar yok', async () => {
  const invalid = { status: 400, body: { success: false, status: 400, code: 'validation_failed', message: 'quantity must be a positive whole number or a half portion (0.5 / 1.5) for this product' } };
  const s = fakeServer([invalid], { lines: { 'l-1': 1 } });
  await assert.rejects(setLineQuantity(s.client, 'packet', 'pk-1', 'l-1', 1, 4),
    (e) => e.reason === 'invalid' && /kontrol edip/.test(e.message));
  assert.equal(s.posts.length, 1);
});

test('AbortError (DOMException): AYNI anahtarla 3 istek, sonra unreachable', async () => {
  const s = fakeServer(['abort', 'abort', 'abort']);
  await assert.rejects(addLines(s.client, 'packet', 'pk-1', [{ product: 'p-1', quantity: 1 }]), (e) => e.reason === 'unreachable');
  assert.equal(s.posts.length, 3);
  assert.equal(new Set(s.posts.map((p) => p.body.idempotencyKey)).size, 1);
});

test('okuma bir kez ağ hatası, sonra 200: yazım yapılır', async () => {
  const s = fakeServer([], { getPlan: ['network', 'ok'] });
  const r = await addLines(s.client, 'table', 'masa-1', [{ product: 'p-1', quantity: 1 }]);
  assert.equal(s.gets(), 2);
  assert.equal(s.posts.length, 1);
  assert.equal(r.revision, 5);
});

test('429 → rateLimited iletisi; tekrar yok', async () => {
  const limited = { status: 429, body: { success: false, message: 'plugin.rateLimited' } };
  const s = fakeServer([limited]);
  await assert.rejects(removeLines(s.client, 'packet', 'pk-1', ['l-1']), (e) => e.reason === 'rateLimited' && /bekleyip/.test(e.message));
  assert.equal(s.posts.length, 1);
});
