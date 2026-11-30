// npm run test:lines — çok adımlı satır işleminin KORUMALARI (RM-0385). Ağ YOK (test/fakeSaleServer.mjs).
// Kanıtlanan: işlem başladığı hesapta kalır; başkasının değişikliği (adet ya da sürüm) ezilmez; yanıt kaybından
// sonra tekrar kalan adımları tamamlar; eşzamanlı tekrar çift yazım üretmez; eski biçim `pending` hatası
// tek isteği aynı gövde + aynı anahtarla yineler.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setLineQuantity, addLines, retryPending, LineOperationError } from '../src/api/lines/saleLines.mjs';
import { fakeServer, catchErr } from './fakeSaleServer.mjs';
import { ApiError } from '@restomenum/plugin-sdk';
import { isUncertain, translate } from '../src/api/lines/lineErrors.mjs';

const conflictCode = { status: 409, body: { success: false, status: 409, code: 'revision_conflict', message: 'x', currentRevision: 9 } };

// ── Hesap kimliği ──

test('iki adım arasında masa kapanıp açılırsa ikinci adım YENİ hesaba gönderilmez', async () => {
  const s = fakeServer([], { getPlan: ['ok', { session: 'u-2', lines: { 'l-1': 4 } }] });
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  assert.ok(err instanceof LineOperationError);
  assert.equal(err.reason, 'conflict');
  assert.match(err.message, /yeni hesaba uygulanmadı/);
  assert.deepEqual(s.writes, [{ session: 'u-1', quantity: 1 }]);
  assert.equal(s.posts.length, 1);
});

test('ilk adımda sürüm çakışması, yeniden okunan hesap farklı: durur, yazım yok', async () => {
  const s = fakeServer([conflictCode], { getPlan: ['ok', { session: 'u-2' }] });
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  assert.equal(err.reason, 'conflict');
  assert.match(err.message, /yeni hesaba uygulanmadı/);
  assert.equal(s.posts.length, 1);
  assert.deepEqual(s.writes, []);
});

// ── Başkasının değişikliği (aynı hesap) ──

test('ilk adımdan sonra başkası adedi değiştirdi (1 → 2): ikinci adım gönderilmez, değişiklik korunur', async () => {
  const s = fakeServer([], { getPlan: ['ok', { external: { 'l-1': 2 } }] });
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  assert.equal(err.reason, 'conflict');
  assert.match(err.message, /başka biri/);
  assert.equal(s.posts.length, 1);
  assert.deepEqual(s.writes.map((w) => w.quantity), [1]);
  assert.equal(s.quantity('l-1'), 2);
});

test('ilk adımdan sonra başkası BAŞKA satırı değiştirdi: onaylı sürüm tutmaz, ikinci adım gönderilmez', async () => {
  const s = fakeServer([], { lines: { 'l-1': 3, 'l-2': 5 }, getPlan: ['ok', { external: { 'l-2': 9 } }] });
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  assert.equal(err.reason, 'conflict');
  assert.match(err.message, /başka biri/);
  assert.deepEqual(s.writes.map((w) => w.quantity), [1]);
});

test('ikinci adım 409 revision_conflict alırsa yeniden okuyup ezmez, durur', async () => {
  const s = fakeServer(['ok', { externalBefore: { 'l-1': 2 } }]);
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  assert.equal(err.reason, 'conflict');
  assert.equal(s.posts.length, 2);
  assert.deepEqual(s.writes.map((w) => w.quantity), [1]);
  assert.equal(s.quantity('l-1'), 2);
});

test('verilen mevcut adet satırla uyuşmuyorsa ilk adım da gönderilmez', async () => {
  const s = fakeServer([], { lines: { 'l-1': 2 } });
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  assert.equal(err.reason, 'conflict');
  assert.equal(s.posts.length, 0);
});

test('satır hesapta yoksa (silinmiş) gönderim yok', async () => {
  const s = fakeServer([], { lines: { 'l-2': 3 } });
  const err = await catchErr(setLineQuantity(s.client, 'packet', 'pk-1', 'l-1', 3, 1));
  assert.equal(err.reason, 'conflict');
  assert.equal(s.posts.length, 0);
});

test('ilk adımda 409, yeniden okumada satırın adedi değişmiş: durur', async () => {
  const s = fakeServer([{ externalBefore: { 'l-1': 4 } }]);
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  assert.equal(err.reason, 'conflict');
  assert.equal(s.posts.length, 1);
  assert.deepEqual(s.writes, []);
  assert.equal(s.quantity('l-1'), 4);
});

test('ilk adımda 409 ama BAŞKA satır değişmiş: yeniden okuyup YENİ anahtarla devam eder', async () => {
  const s = fakeServer([{ externalBefore: { 'l-2': 1 } }], { lines: { 'l-1': 3, 'l-2': 5 } });
  const r = await setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5);
  assert.equal(r.lines[0].quantity, 0.5);
  assert.deepEqual(s.writes.map((w) => w.quantity), [1, 0.5]);
  assert.notEqual(s.posts[0].body.idempotencyKey, s.posts[1].body.idempotencyKey);
});

// ── Yanıt kaybı ve tekrar ──

test('ilk adım yazıldı, yanıt kayboldu: retryPending kalan adımı da tamamlar', async () => {
  const s = fakeServer(['lost', 'lost', 'lost']);
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  assert.equal(err.reason, 'unreachable');
  assert.equal(err.pending.body.idempotencyKey, s.posts[0].body.idempotencyKey);
  const r = await retryPending(s.client, 'table', err);
  assert.deepEqual(s.posts.map((p) => p.body.quantity), [1, 1, 1, 1, 0.5]);
  assert.equal(new Set(s.posts.slice(0, 4).map((p) => p.body.idempotencyKey)).size, 1);
  assert.notEqual(s.posts[4].body.idempotencyKey, s.posts[0].body.idempotencyKey);
  assert.deepEqual(s.writes, [{ session: 'u-1', quantity: 1 }, { session: 'u-1', quantity: 0.5 }]);
  assert.equal(r.lines[0].quantity, 0.5);
  assert.equal(r.replayed, false);
});

test('ilk adım hiç yazılmadı: retryPending ilk adımı AYNI anahtarla yazar, sonra ikinciyi', async () => {
  const s = fakeServer(['network', 'network', 'network']);
  const err = await catchErr(setLineQuantity(s.client, 'packet', 'pk-1', 'l-1', 3, 0.5));
  assert.deepEqual(s.writes, []);
  await retryPending(s.client, 'packet', err);
  assert.deepEqual(s.writes.map((w) => w.quantity), [1, 0.5]);
  assert.deepEqual(s.posts[3].body, s.posts[0].body);
});

test('son adımın yanıtı kayboldu: tekrar yalnız son adımı yineler, fazladan adım yok', async () => {
  const s = fakeServer(['ok', 'lost', 'lost', 'lost']);
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  const r = await retryPending(s.client, 'table', err);
  assert.equal(r.replayed, true);
  assert.equal(s.posts.length, 5);
  assert.deepEqual(s.posts[4].body, s.posts[1].body);
  assert.deepEqual(s.writes.map((w) => w.quantity), [1, 0.5]);
});

test('yanıt kaybından sonra masa yeniden açıldıysa tekrar kalan adımı yeni hesaba göndermez', async () => {
  const s = fakeServer(['lost', 'lost', 'lost']);
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  s.reopen('u-2');
  const again = await catchErr(retryPending(s.client, 'table', err));
  assert.equal(again.reason, 'conflict');
  assert.deepEqual(s.writes, [{ session: 'u-1', quantity: 1 }]);
  assert.ok(s.posts.every((p) => p.body.expectedUuid === 'u-1'));
});

test('yanıt kaybından sonra başkası adedi değiştirdiyse tekrar ilk adımı doğrular, kalan adımı göndermez', async () => {
  const s = fakeServer(['lost', 'lost', 'lost']);
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  s.external({ 'l-1': 2 });
  const again = await catchErr(retryPending(s.client, 'table', err));
  assert.equal(again.reason, 'conflict');
  assert.equal(s.posts.length, 4);
  assert.deepEqual(s.writes.map((w) => w.quantity), [1]);
  assert.equal(s.quantity('l-1'), 2);
});

test('tekrar da yanıtsız kalırsa yeni hata kalan işi taşımaya devam eder', async () => {
  const s = fakeServer(['lost', 'lost', 'lost', 'network', 'network', 'network']);
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  const err2 = await catchErr(retryPending(s.client, 'table', err));
  assert.equal(err2.reason, 'unreachable');
  await retryPending(s.client, 'table', err2);
  assert.deepEqual(s.writes.map((w) => w.quantity), [1, 0.5]);
});

test('ikinci adımın OKUMASI 3 kez ağ hatası: retryPending kalan adımı tamamlar', async () => {
  const s = fakeServer([], { getPlan: ['ok', 'network', 'network', 'network'] });
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  assert.equal(err.reason, 'unreachable');
  assert.equal(err.pending, undefined);
  const r = await retryPending(s.client, 'table', err);
  assert.equal(r.lines[0].quantity, 0.5);
  assert.deepEqual(s.writes.map((w) => w.quantity), [1, 0.5]);
});

test('aynı hata için eşzamanlı iki retryPending: biri TypeError, çift yazım yok', async () => {
  const s = fakeServer(['lost', 'lost', 'lost']);
  const err = await catchErr(setLineQuantity(s.client, 'table', 'masa-1', 'l-1', 3, 0.5));
  const results = await Promise.allSettled([retryPending(s.client, 'table', err), retryPending(s.client, 'table', err)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  assert.ok(results.find((r) => r.status === 'rejected').reason instanceof TypeError);
  assert.deepEqual(s.writes.map((w) => w.quantity), [1, 0.5]);
});

// ── Eski biçim hata (yalnız `pending`) — geriye dönük uyum ──

const legacyError = (pending) => new LineOperationError('unreachable', 'tekrar deneyin', new TypeError('fetch failed'), pending);

test('eski biçim pending: tek isteği AYNI gövde + AYNI anahtarla yineler', async () => {
  const s = fakeServer(['lost', 'lost', 'lost']);
  const err = await catchErr(addLines(s.client, 'table', 'masa-1', [{ product: 'p-1', quantity: 1 }]));
  const legacy = legacyError({ method: 'addLines', body: err.pending.body });
  const r = await retryPending(s.client, 'table', legacy);
  assert.equal(r.replayed, true);
  assert.deepEqual(s.posts[3].body, s.posts[0].body);
  assert.equal(s.writes.length, 1);
});

test('eski biçim pending yine yanıtsız kalırsa yeni hata da tekrar edilebilir', async () => {
  const s = fakeServer(['network', 'network', 'network']);
  const body = { id: 'masa-1', idempotencyKey: 'k-eski', items: [{ product: 'p-1', quantity: 1 }] };
  const err2 = await catchErr(retryPending(s.client, 'table', legacyError({ method: 'addLines', body })));
  assert.equal(err2.reason, 'unreachable');
  assert.deepEqual(err2.pending, { method: 'addLines', body });
  await retryPending(s.client, 'table', err2);
  assert.equal(s.posts.length, 4);
  assert.ok(s.posts.every((p) => p.body.idempotencyKey === 'k-eski'));
});

test('eski biçim pending: bilinmeyen metot ya da anahtarsız gövde reddedilir, istek gitmez', async () => {
  const s = fakeServer([]);
  await assert.rejects(retryPending(s.client, 'table', legacyError({ method: 'get', body: { id: 'masa-1', idempotencyKey: 'k' } })), TypeError);
  await assert.rejects(retryPending(s.client, 'table', legacyError({ method: 'addLines', body: { id: 'masa-1' } })), TypeError);
  assert.equal(s.posts.length, 0);
});

// ── Sonucu belirsiz yanıt ve 429 ayrımı (SDK 4.1.0 hata ayrıntıları) ──

test('okunamayan 2xx gövdesi (invalid_response_body) sonucu BELİRSİZ sayılır: unreachable, pending korunur', () => {
  const e = new ApiError('invalid_response_body', 200, undefined, undefined, { errorCode: 'invalid_response_body' });
  assert.equal(isUncertain(e), true);
  const pending = { method: 'addLines', body: { id: 'masa-1', idempotencyKey: 'k-1' } };
  const out = translate('table', e, { pending });
  assert.equal(out.reason, 'unreachable');
  assert.deepEqual(out.pending, pending);
});

test('429 internal (kota) hız sınırı SANILMAZ; gerçek plugin.rateLimited rateLimited olur', () => {
  const quota = new ApiError('internal', 429, 'internal', undefined, { errorClass: 'quota', retryable: false });
  const out = translate('table', quota);
  assert.equal(out.reason, 'quota');
  assert.match(out.message, /kota/);
  const limited = new ApiError('plugin.rateLimited', 429, 'plugin.rateLimited', 7);
  assert.equal(translate('table', limited).reason, 'rateLimited');
});
