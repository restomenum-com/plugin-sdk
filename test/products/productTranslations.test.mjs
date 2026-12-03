// products.updateTranslations + yanıt eşleyicisi (§18.4). Şekil firebase c5dd82c20'den (koddan; canlı yanıt değil).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RestomenumClient, ApiError, SCOPES, TRANSLATION_LANGUAGES, isTranslationLanguageKey, parseUpdateProductTranslationsResult,
} from '../../dist/index.js';

const DATA = { id: '79-06', languages: { US: { title: 'Margherita', description: 'Tomato' } } };

function clientReturning(status, body) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { client: new RestomenumClient({ apiKey: 's.p.k', baseUrl: 'https://x.test', fetchImpl }), calls };
}

test('katalog: kapsam var; anahtar ülke kodudur', () => {
  assert.ok(SCOPES.includes('translations:write'));
  assert.equal(Object.keys(TRANSLATION_LANGUAGES).length, 41);
  assert.ok(isTranslationLanguageKey('US'));
  for (const bad of ['EN', 'us', 'toString', '', null]) assert.equal(isTranslationLanguageKey(bad), false);
});

test('istek: yol, yöntem ve gövde olduğu gibi gider (null dili siler)', async () => {
  const { client, calls } = clientReturning(200, { success: true, data: DATA });
  const body = { id: '79-06', languages: { US: { title: 'Margherita' }, FR: null } };
  assert.deepEqual(await client.products.updateTranslations(body), DATA);
  assert.equal(calls[0].url, 'https://x.test/plugin-api/products/update-translations');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body), body);
});

test('eşleyici: zorunlu alan yoksa hata; bozuk dil boş gelir; tanınmayan alan taşınır', () => {
  assert.deepEqual(parseUpdateProductTranslationsResult({ ...DATA, extra: 1 }), { ...DATA, extra: 1 });
  const odd = parseUpdateProductTranslationsResult({ id: 'x', languages: { EN: 'x', US: { title: 5, note: 'a' } } });
  assert.deepEqual(odd.languages, { EN: {}, US: { note: 'a' } });
  const polluted = parseUpdateProductTranslationsResult(JSON.parse('{"id":"x","languages":{"__proto__":{"title":"y"}}}'));
  assert.deepEqual(Object.keys(polluted.languages), []);
  for (const bad of [null, [], {}, { id: 'x' }, { id: 1, languages: {} }, { id: 'x', languages: [] }]) {
    assert.throws(() => parseUpdateProductTranslationsResult(bad), TypeError);
  }
});

test('ret ApiError olarak gelir', async () => {
  const { client } = clientReturning(403, { success: false, message: 'plugin.scope.denied' });
  await assert.rejects(client.products.updateTranslations({ id: 'x', languages: { US: { title: 'a' } } }), ApiError);
});
