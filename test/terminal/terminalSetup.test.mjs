// terminals/setup istemcisi + yanıt eşleyicisi (§18.4: eşleyici yazan tur testini de yazar).
// Şekil v3 api/terminalSettingsApi.js terminalsSetup ile aynıdır (koddan çıkarıldı, canlı yanıt değil).
import test from 'node:test';
import assert from 'node:assert/strict';
import { RestomenumClient, ApiError, parseTerminalSetupResult } from '../../dist/index.js';

const DATA = {
  terminal: {
    terminalId: 'trm_01', active: true, setupState: 'ready', missingSetup: [],
    market: 'TR', paymentMethodId: '11-credit', transport: 'local',
  },
  written: true,
  settingsVersion: 3,
};

function client(status, body, extraHeaders = {}) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extraHeaders } });
  };
  return { c: new RestomenumClient({ apiKey: 'key-123', baseUrl: 'https://ornek.test', fetchImpl: impl }), calls };
}

test('setup: doğru yol + gövde, yanıt birebir eşlenir', async () => {
  const { c, calls } = client(200, { success: true, data: DATA });
  const input = { terminalId: 'trm_01', paymentMethodId: '11-credit', settingsVersion: 3 };
  const r = await c.terminals.setup(input);
  assert.equal(calls[0].url, 'https://ornek.test/plugin-api/terminals/setup');
  assert.deepEqual(JSON.parse(calls[0].init.body), input);
  assert.deepEqual(r.terminal, DATA.terminal);
  assert.equal(r.written, true);
  assert.equal(r.settingsVersion, 3);
});

test('setup: settingsVersion gönderilmediyse alan uydurulmaz; gerçek written:false korunur', () => {
  const r = parseTerminalSetupResult({ terminal: DATA.terminal, written: false });
  assert.equal('settingsVersion' in r, false);
  assert.equal(r.written, false);
});

test('setup: written yoksa ya da boolean değilse fırlar ("kayıt aynıydı" sanılmaz)', () => {
  assert.throws(() => parseTerminalSetupResult({ terminal: DATA.terminal }), TypeError);
  assert.throws(() => parseTerminalSetupResult({ terminal: DATA.terminal, written: 'true' }), TypeError);
});

test('setup: özetin her zorunlu alanı eksik ya da tipi yanlışsa fırlar (boş değer uydurulmaz)', () => {
  const bad = { active: 'yes', setupState: 1, missingSetup: [1], market: null, paymentMethodId: 7, transport: false };
  for (const key of ['active', 'setupState', 'missingSetup', 'market', 'paymentMethodId', 'transport']) {
    const { [key]: _omit, ...missing } = DATA.terminal;
    assert.throws(() => parseTerminalSetupResult({ terminal: missing, written: true }), TypeError, `${key} eksik`);
    assert.throws(
      () => parseTerminalSetupResult({ terminal: { ...DATA.terminal, [key]: bad[key] }, written: true }),
      TypeError,
      `${key} bozuk`,
    );
  }
});

test('setup: settingsVersion var ama güvenli tam sayı değilse fırlar', () => {
  assert.throws(() => parseTerminalSetupResult({ ...DATA, settingsVersion: '3' }), TypeError);
  assert.throws(() => parseTerminalSetupResult({ ...DATA, settingsVersion: 1.5 }), TypeError);
});

test('setup: terminal yoksa ya da terminalId eksikse fırlar; tanınmayan alan taşınır', () => {
  assert.throws(() => parseTerminalSetupResult({ written: true }), TypeError);
  assert.throws(() => parseTerminalSetupResult({ terminal: { active: true }, written: true }), TypeError);
  const r = parseTerminalSetupResult({ ...DATA, terminal: { ...DATA.terminal, newField: 1 }, extra: 'x' });
  assert.equal(r.terminal.newField, 1);
  assert.equal(r.extra, 'x');
});

test('setup: 409 staleWrite → ApiError.currentSettingsVersion', async () => {
  const { c } = client(409, {
    success: false, message: 'plugin.terminal.staleWrite', status: 409, errorClass: 'validation', currentSettingsVersion: 5,
  });
  await assert.rejects(
    c.terminals.setup({ terminalId: 'trm_01', paymentMethodId: '11-credit', settingsVersion: 4 }),
    (e) => e instanceof ApiError && e.code === 'plugin.terminal.staleWrite' && e.currentSettingsVersion === 5,
  );
});

test('setup: internal hatada errorClass + retryable korunur (true ve false)', async () => {
  const input = { terminalId: 'trm_01', paymentMethodId: '11-credit' };
  for (const retryable of [true, false]) {
    const { c } = client(503, { success: false, message: 'internal', status: 503, errorClass: 'external', retryable });
    await assert.rejects(c.terminals.setup(input), (e) => {
      assert.ok(e instanceof ApiError);
      assert.equal(e.status, 503);
      assert.equal(e.errorClass, 'external');
      assert.equal(e.retryable, retryable);
      return true;
    });
  }
});

test('setup: 429 internal (errorClass quota) hız sınırı SANILMAZ; sınıf + retryable korunur, süre uydurulmaz', async () => {
  const { c } = client(429, { success: false, message: 'internal', status: 429, errorClass: 'quota', retryable: false });
  await assert.rejects(c.terminals.setup({ terminalId: 'trm_01', paymentMethodId: '11-credit' }), (e) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.status, 429);
    assert.equal(e.code, 'internal');
    assert.equal(e.errorClass, 'quota');
    assert.equal(e.retryable, false);
    assert.equal(e.retryAfterSec, undefined);
    return true;
  });
});

test('setup: gerçek hız sınırı → plugin.rateLimited + Retry-After; başlık yoksa süre undefined', async () => {
  const body = { success: false, message: 'plugin.rateLimited', status: 429 };
  const withHeader = client(429, body, { 'retry-after': '7' }).c;
  await assert.rejects(withHeader.terminals.setup({ terminalId: 'trm_01', paymentMethodId: '11-credit' }), (e) => {
    assert.equal(e.code, 'plugin.rateLimited');
    assert.equal(e.retryAfterSec, 7);
    return true;
  });
  const emptyHeader = client(429, body, { 'retry-after': ' ' }).c;
  await assert.rejects(emptyHeader.terminals.setup({ terminalId: 'trm_01', paymentMethodId: '11-credit' }), (e) => {
    assert.equal(e.retryAfterSec, undefined, 'boş Retry-After 0 sn sayılmaz');
    return true;
  });
  const noHeader = client(429, {}).c;
  await assert.rejects(noHeader.terminals.setup({ terminalId: 'trm_01', paymentMethodId: '11-credit' }), (e) => {
    assert.equal(e.code, 'plugin.rateLimited');
    assert.equal(e.retryAfterSec, undefined);
    return true;
  });
});

test('setup: 429 gövdesi null / dizi olsa da çökmez → ApiError + Retry-After korunur', async () => {
  for (const body of [null, [1], 5]) {
    const { c } = client(429, body, { 'retry-after': '7' });
    await assert.rejects(c.terminals.setup({ terminalId: 'trm_01', paymentMethodId: '11-credit' }), (e) => {
      assert.ok(e instanceof ApiError, `${JSON.stringify(body)} gövdesi ApiError vermeli`);
      assert.equal(e.code, 'plugin.rateLimited');
      assert.equal(e.retryAfterSec, 7);
      return true;
    });
  }
});

test('200 yanıtında gövde nesne değilse başarı SAYILMAZ → ApiError invalid_response_body', async () => {
  for (const body of [null, [1], 5]) {
    const { c } = client(200, body);
    await assert.rejects(c.terminals.setup({ terminalId: 'trm_01', paymentMethodId: '11-credit' }), (e) => {
      assert.ok(e instanceof ApiError, `${JSON.stringify(body)} gövdesi ApiError vermeli`);
      assert.equal(e.message, 'invalid_response_body');
      assert.equal(e.code, 'invalid_response_body');      // belge "code'a göre dallan" der
      assert.equal(e.errorCode, 'invalid_response_body'); // çağıran sonucu belirsiz sayabilsin
      assert.equal(e.status, 200);
      return true;
    });
  }
  const impl = async () => new Response('not json', { status: 200 });
  const c = new RestomenumClient({ apiKey: 'key-123', baseUrl: 'https://ornek.test', fetchImpl: impl });
  await assert.rejects(c.terminals.setup({ terminalId: 'trm_01', paymentMethodId: '11-credit' }), (e) => {
    assert.equal(e.message, 'invalid_response_body');
    return true;
  });
});

test('setup: retryable boolean değilse uydurulmaz', async () => {
  const { c } = client(500, { success: false, message: 'internal', status: 500, retryable: 'true' });
  await assert.rejects(c.terminals.setup({ terminalId: 'trm_01', paymentMethodId: '11-credit' }), (e) => {
    assert.equal(e.retryable, undefined);
    assert.equal(e.errorClass, undefined);
    return true;
  });
});
