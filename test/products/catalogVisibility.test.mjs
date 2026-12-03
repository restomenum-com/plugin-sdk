// products|categories.setVisibility + okuma alanları + yanıt eşleyicisi (§18.4). Şekil firebase 876a90b3a'dan (koddan; canlı yanıt değil).
import test from 'node:test';
import assert from 'node:assert/strict';
import { RestomenumClient, SCOPES, parseCatalogVisibilityResult, parseProduct } from '../../dist/index.js';

function clientReturning(status, body) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { client: new RestomenumClient({ apiKey: 's.p.k', baseUrl: 'https://x.test', fetchImpl }), calls };
}

test('gizleme: kapsam var', () => {
  assert.ok(SCOPES.includes('catalog_visibility:write'));
});

test('setVisibility: ürün yolu, JSON gövde olduğu gibi gider, dar yanıt eşlenir', async () => {
  const data = { id: 'b1-01', hiddenOnQrMenu: true, hiddenOnWebStore: false };
  const { client, calls } = clientReturning(200, { success: true, data });
  assert.deepEqual(await client.products.setVisibility({ id: 'b1-01', hiddenOnQrMenu: true }), data);
  assert.equal(calls[0].url, 'https://x.test/plugin-api/products/set-visibility');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].init.body), { id: 'b1-01', hiddenOnQrMenu: true });
});

test('setVisibility: kategori yolu', async () => {
  const { client, calls } = clientReturning(200, { success: true, data: { id: 'c1', hiddenOnQrMenu: false, hiddenOnWebStore: true } });
  await client.categories.setVisibility({ id: 'c1', hiddenOnWebStore: true });
  assert.equal(calls[0].url, 'https://x.test/plugin-api/categories/set-visibility');
});

test('eşleyici: id metin ve iki ayar boolean olmalı; tanınmayan alan taşınır', () => {
  assert.deepEqual(parseCatalogVisibilityResult({ id: 'p', hiddenOnQrMenu: false, hiddenOnWebStore: true, extra: 1 }),
    { id: 'p', hiddenOnQrMenu: false, hiddenOnWebStore: true, extra: 1 });
  for (const bad of [null, {}, { id: 'p', hiddenOnQrMenu: 'true', hiddenOnWebStore: false }, { id: 'p', hiddenOnQrMenu: true }, { id: 1, hiddenOnQrMenu: true, hiddenOnWebStore: true }]) {
    assert.throws(() => parseCatalogVisibilityResult(bad), TypeError);
  }
});

test('ürün okuma: yalnız gerçek true gizli sayılır; alan yoksa false', () => {
  assert.deepEqual([parseProduct({ id: 'p', hiddenOnQrMenu: true }).hiddenOnQrMenu, parseProduct({ id: 'p', hiddenOnQrMenu: true }).hiddenOnWebStore], [true, false]);
  assert.equal(parseProduct({ id: 'p', hiddenOnWebStore: 'true' }).hiddenOnWebStore, false);
});
