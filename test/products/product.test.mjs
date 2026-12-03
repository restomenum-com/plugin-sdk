// Ürün yanıtı eşleyicisi (§18.4, SDK 5.0.0). Kural mağazanın kendi normalize.js'i: eksik sayı null (asla 0),
// kimlik metin, tek tuhaf ürün listeyi düşürmez.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RestomenumClient, WebhookPayloadError, parseEnvelope, parseProduct, signPayload, verifyAndParseWebhook } from '../../dist/index.js';

/** Veri hatası imza hatasından ayrı sınıftır: WebhookPayloadError + mesaj. */
const payloadError = (pattern) => (err) => err instanceof WebhookPayloadError && pattern.test(err.message);

const EMPTY = { title: '', menuDescription: '', category: '', price: null, tax: null, active: false, hiddenOnQrMenu: false, hiddenOnWebStore: false, image: null, barcode: '', barcodeType: '', stock: null, languages: {}, options: [] };

function clientReturning(status, body) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { client: new RestomenumClient({ apiKey: 's.p.k', baseUrl: 'https://x.test', fetchImpl }), calls };
}

test('eşleyici: eksik alan türüne uygun boş değer alır; bilinmeyen alan taşınır; nesne/kimlik yoksa hata', () => {
  assert.deepEqual(parseProduct({ id: 'p', title: 'Çay', extra: 1 }), { ...EMPTY, id: 'p', title: 'Çay', extra: 1 });
  assert.equal(parseProduct({ id: 'p', menuDescription: 'Sıcak' }).menuDescription, 'Sıcak');
  assert.equal(parseProduct({ id: 'p', menuDescription: 5 }).menuDescription, '5');
  for (const bad of [null, [], 'x', {}, { id: '' }, { title: 'Çay' }]) assert.throws(() => parseProduct(bad));
});

test('eşleyici: karışık türde veri çevrilebiliyorsa çevrilir, çevrilemiyorsa türe uygun boş değer', () => {
  const mixed = parseProduct({ id: 7, price: '19.5', tax: '8', stock: '3', barcode: 8690000000001, category: 12, active: 'true' });
  assert.deepEqual([mixed.id, mixed.price, mixed.tax, mixed.stock, mixed.barcode, mixed.category, mixed.active], ['7', 19.5, 8, 3, '8690000000001', '12', true]);
  const odd = parseProduct({ id: 'p', title: 42, price: 'yok', stock: NaN, active: 'evet', image: 3, barcode: {} });
  assert.deepEqual([odd.title, odd.price, odd.stock, odd.active, odd.image, odd.barcode], ['42', null, null, false, null, '']);
});

test('eşleyici: seçenek ve dil iç yapıları eşlenir; nesne olmayan öğe ayıklanır', () => {
  const nested = parseProduct({ id: 'p', options: [null, { id: 5, min: '1', choices: [null, { price: '2', title: 'X' }] }, { choices: 'x' }], languages: { US: null, DE: { title: 'Tee', description: 5 } } });
  assert.deepEqual(nested.options, [
    { id: '5', title: '', min: 1, max: null, multiple: false, choices: [{ id: null, title: 'X', price: 2 }] },
    { id: null, title: '', min: null, max: null, multiple: false, choices: [] },
  ]);
  assert.deepEqual(nested.languages, { DE: { title: 'Tee' } });
  assert.deepEqual([parseProduct({ id: 'p', options: {} }).options, parseProduct({ id: 'p', languages: [] }).languages], [[], {}]);
});

test('eşleyici: gerçek veride görülen sayı kimlik metne çevrilir, diğer alanlar aynen kalır', () => {
  const real = parseProduct({ id: 'p', languages: { US: { title: 'Tea', description: '' } }, options: [
    { id: 1780871104983, title: '', min: 0, max: 99, multiple: true, choices: [{ id: 16, title: 'Sade', price: 0 }] },
  ] });
  assert.deepEqual(real.options, [{ id: '1780871104983', title: '', min: 0, max: 99, multiple: true, choices: [{ id: '16', title: 'Sade', price: 0 }] }]);
  assert.deepEqual(real.languages, { US: { title: 'Tea', description: '' } });
});

test('olay: product.* verisi aynı eşleyiciden geçer; veri izni yoksa boş {} kalır; başka olay dokunulmaz', () => {
  const env = (type, data) => parseEnvelope(JSON.stringify({ id: 'evt_1', type, tenantId: 't', occurredAt: 1, data }));
  const ev = env('product.updated', { id: 'p', price: '5', options: [{ id: 16, choices: [{ id: 17, price: 1 }] }] });
  assert.deepEqual([ev.data.price, ev.data.options[0].id, ev.data.options[0].choices[0].id], [5, '16', '17']);
  assert.deepEqual(env('product.created', {}).data, {});
  assert.deepEqual(env('category.created', { id: 'c', rank: '2' }).data, { id: 'c', rank: '2' });
  // Şekli bilinmeyen product.* olayı uydurma alan almaz, olduğu gibi taşınır.
  assert.deepEqual(env('product.stock_changed', { id: 'p', delta: 2 }).data, { id: 'p', delta: 2 });
  // Mağazanın göndermediği şekil (bozuk kimlik / nesne olmayan veri) yanlış türle geçmez, görünür reddedilir.
  for (const id of [true, {}, ['p'], '']) {
    assert.throws(() => env('product.updated', { id, price: '5' }), payloadError(/kimliği \(id\) yok/));
  }
  for (const data of [['p'], 'p', 5]) {
    assert.throws(() => env('product.created', data), payloadError(/nesne değil/));
  }
  assert.deepEqual(env('product.deleted', null).data, {});
});

test('webhook: imzalı ama bozuk veri WebhookPayloadError (400) verir; imzasız bozuk veri null (401) kalır', async () => {
  const secret = 'whsec_test';
  const body = JSON.stringify({ id: 'evt_9', type: 'product.updated', tenantId: 't', occurredAt: 1, data: { id: true } });
  const options = { getSecret: () => secret };
  await assert.rejects(verifyAndParseWebhook(body, signPayload(body, secret), options), payloadError(/kimliği/));
  assert.equal(await verifyAndParseWebhook(body, signPayload(body, 'whsec_other'), options), null);
  const valid = JSON.stringify({ id: 'evt_10', type: 'product.updated', tenantId: 't', occurredAt: 1, data: { id: 'p' } });
  assert.equal((await verifyAndParseWebhook(valid, signPayload(valid, secret), options)).data.id, 'p');
});

test('istemci: get/list eşlenir; tek tuhaf ürün listeyi düşürmez; dizi olmayan liste hata', async () => {
  const one = clientReturning(200, { success: true, data: { id: 'p', title: 'Çay' } });
  assert.equal((await one.client.products.get('p')).menuDescription, '');
  const many = clientReturning(200, { success: true, data: [{ id: 'a', barcode: 1 }, { id: 'b', price: '5' }] });
  // Liste de eşleyiciden geçer: eksik alan doldurulur, sayı barkod metne, metin fiyat sayıya çevrilir.
  const listed = (await many.client.products.list()).data;
  assert.deepEqual(listed.map((p) => [p.id, p.menuDescription, p.barcode, p.price]), [['a', '', '1', null], ['b', '', '', 5]]);
  const empty = clientReturning(200, { success: true, data: [] });
  assert.deepEqual((await empty.client.products.list()).data, []);
  for (const data of [{ id: 'p' }, 'x', null]) {
    await assert.rejects(clientReturning(200, { success: true, data }).client.products.list(), /dizi değil/);
  }
});

test('istemci: ürün oluşturmada tekrar koruma anahtarı gövdede olduğu gibi gider', async () => {
  const created = clientReturning(200, { success: true, data: { id: 'n' } });
  await created.client.products.create({ title: 'Çay', price: 5, category: 'c', idempotencyKey: 'prod-1' });
  assert.equal(JSON.parse(created.calls[0].init.body).idempotencyKey, 'prod-1');
});
