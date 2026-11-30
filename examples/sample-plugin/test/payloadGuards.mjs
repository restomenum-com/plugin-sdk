// npm run test:payloads — SDK eşleyicisine bağlı handler'lar: geçerli, boş ve bozuk gövde (kurulum/mağaza GEREKMEZ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockAfterDocument } from '../src/api/saleLock/saleLock.mjs';
import { onSaleUnlocked } from '../src/events/sales/saleUnlocked.mjs';
import { onDeliveryExhausted } from '../src/events/lifecycle/delivery/deliveryExhausted.mjs';
import { readPayload } from '../src/lib/readPayload.mjs';
import { EVENT_FIXTURES } from './fixtures/events.mjs';

const fixture = (type) => EVENT_FIXTURES.find((e) => e.type === type);

async function logsOf(handler, envelope) {
  const logs = [];
  await handler(envelope, { log: (m) => logs.push(m) });
  return logs;
}

test('sale.unlocked: geçerli gövdede yönetici uyarısı verir', async () => {
  const logs = await logsOf(onSaleUnlocked, fixture('sale.unlocked'));
  assert.match(logs[0], /table=masa-12 belge=DOC-1 kalkan=order\.add kalan=payment\.add açan=manager/);
  assert.match(logs[1], /yönetici açtı/);
});

test('sale.unlocked: kapanmış hesapta "geri açılabilir" yalnız sale.reopen kalktıysa denir', async () => {
  const envelope = fixture('sale.unlocked');
  const unlocked = async (operations, remainingOperations) =>
    (await logsOf(onSaleUnlocked, { ...envelope, data: { ...envelope.data, closed: true, operations, remainingOperations } }))[1];
  assert.match(await unlocked(['sale.reopen'], []), /geri açılabilir ya da silinebilir/);
  assert.match(await unlocked(['order.add'], ['sale.reopen']), /geri açma kuralı değişmedi/);
});

test('lockAfterDocument: preventReopen yalnız istenince sale.reopen ekler', async () => {
  const sent = [];
  const lock = async (body) => { sent.push(body); return { lock: null, replayed: false }; };
  const client = { tables: { lock } };
  const sale = { id: 'masa-12', uuid: 'u-1' };
  await lockAfterDocument(client, 'table', sale, 'DOC-1', 'key-1');
  await lockAfterDocument(client, 'table', sale, 'DOC-1', 'key-2', { preventReopen: true });
  assert.equal(sent[0].operations.includes('sale.reopen'), false);
  assert.deepEqual(sent[1].operations, [...sent[0].operations, 'sale.reopen']);
});

test('sale.unlocked: boş gövde (izin yok) tek kayıtla geçilir', async () => {
  const logs = await logsOf(onSaleUnlocked, { ...fixture('sale.unlocked'), data: {} });
  assert.deepEqual(logs, ['sale.unlocked: veri boş — kurulumda sales:lock yok']);
});

test('sale.unlocked: kalan liste eksikse "kilit kalktı" sayılmaz, işlenmez', async () => {
  const { remainingOperations, ...data } = fixture('sale.unlocked').data;
  const logs = await logsOf(onSaleUnlocked, { ...fixture('sale.unlocked'), data });
  assert.equal(logs.length, 1);
  assert.match(logs[0], /sözleşmeye uymuyor.*sale_unlocked_masa-12_43.*remainingOperations/);
});

test('delivery.exhausted: geçerli gövde yazılır, bozuk gövde işlenmez', async () => {
  const envelope = fixture('delivery.exhausted');
  assert.match((await logsOf(onDeliveryExhausted, envelope))[0], /deneme=20 kod=503/);
  const broken = await logsOf(onDeliveryExhausted, { ...envelope, data: { ...envelope.data, attempts: '20' } });
  assert.equal(broken.length, 1);
  assert.match(broken[0], /sözleşmeye uymuyor.*attempts/);
});

test('readPayload: TypeError dışındaki hata yutulmaz', () => {
  const boom = () => { throw new RangeError('beklenmeyen'); };
  assert.throws(() => readPayload(boom, fixture('sale.unlocked')), RangeError);
});
