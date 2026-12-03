// products|categories.setImage · removeImage + yanıt eşleyicisi (§18.4). Şekil firebase d5892c4e9'dan (koddan; canlı yanıt değil).
import test from 'node:test';
import assert from 'node:assert/strict';
import { RestomenumClient, ApiError, SCOPES, parseCatalogImageResult } from '../../dist/index.js';

function clientReturning(status, body, headers = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  };
  return { client: new RestomenumClient({ apiKey: 's.p.k', baseUrl: 'https://x.test', fetchImpl }), calls };
}

test('katalog: kapsam var', () => {
  assert.ok(SCOPES.includes('catalog_images:write'));
});

test('setImage: çok parçalı form gider, JSON içerik türü yazılmaz', async () => {
  const data = { id: 'b1-01', image: 'https://restomenumcdn.com/a.jpeg' };
  const { client, calls } = clientReturning(200, { success: true, data });
  const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
  assert.deepEqual(await client.products.setImage({ id: 'b1-01', idempotencyKey: 'img-b1-01-v2', image, filename: 'c.jpg' }), data);
  assert.equal(calls[0].url, 'https://x.test/plugin-api/products/set-image');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['content-type'], undefined);
  const form = calls[0].init.body;
  assert.ok(form instanceof FormData);
  assert.equal(form.get('id'), 'b1-01');
  assert.equal(form.get('idempotencyKey'), 'img-b1-01-v2');
  assert.equal(form.get('image').name, 'c.jpg');
  assert.equal(form.get('image').size, 3);
});

test('removeImage: kategori yolu, JSON gövde; image null döner', async () => {
  const { client, calls } = clientReturning(200, { success: true, data: { id: 'c1', image: null, replayed: true } });
  const body = { id: 'c1', idempotencyKey: 'rm-c1-1' };
  assert.deepEqual(await client.categories.removeImage(body), { id: 'c1', image: null, replayed: true });
  assert.equal(calls[0].url, 'https://x.test/plugin-api/categories/remove-image');
  assert.equal(calls[0].init.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].init.body), body);
});

test('eşleyici: zorunlu alan yoksa hata; tanınmayan alan taşınır; replayed yalnız true', () => {
  assert.deepEqual(parseCatalogImageResult({ id: 'x', image: 'u', extra: 1 }), { id: 'x', image: 'u', extra: 1 });
  assert.deepEqual(parseCatalogImageResult({ id: 'x', image: null, replayed: 'yes' }), { id: 'x', image: null });
  assert.throws(() => parseCatalogImageResult({ image: 'u' }), TypeError);
  assert.throws(() => parseCatalogImageResult({ id: 'x' }), TypeError);
  assert.throws(() => parseCatalogImageResult({ id: 'x', image: 5 }), TypeError);
});

test('meşgul: 503 busy Retry-After ile ApiError olur', async () => {
  const { client } = clientReturning(503, { success: false, message: 'plugin.catalog.image.busy' }, { 'retry-after': '3' });
  const image = new Blob([new Uint8Array([1])]);
  await assert.rejects(client.categories.setImage({ id: 'c1', idempotencyKey: 'k', image }), (e) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.code, 'plugin.catalog.image.busy');
    assert.equal(e.retryAfterSec, 3);
    return true;
  });
});
