// terminals/* eşleyicileri (§18.4: eşleyici yazan tur testini de yazar).
//
// Bu uçlar `as T` yerine açık eşleyici kullanır; testin işi iddiayı kanıtlamak: gerçekten
// doğruluyor mu (zorunlu alan yoksa fırlıyor mu), yoksa yalnız tip mi süslüyor.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTerminal, parseTerminalList, parseDeclaredCapabilities, parseTerminalEnrolledPayload,
  isTerminalCapability, TERMINAL_CAPABILITIES, isMappableOp, MAPPABLE_OPS,
  RestomenumClient, ApiError,
} from '../../dist/index.js';

// Gerçek 200'den (kurulum anahtarıyla yakalanmış) — alan alan aynısı.
const MEASURED = {
  id: 'windows-gmp-test',
  label: 'Terminal testi (windows-gmp-test)',
  transport: 'local',
  market: 'TR',
  connectorId: 'conn_386131229773496f47',
  capabilities: ['sale.card', 'sale.cash', 'status'],
  paymentMethodId: '11-credit',
  active: true,
  busy: false,
};

test('ölçülen 200 satırı birebir eşlenir', () => {
  const t = parseTerminal(MEASURED);
  for (const [k, v] of Object.entries(MEASURED)) assert.deepEqual(t[k], v, `alan bozuldu: ${k}`);
});

test('tanınmayan üst-seviye alan DÜŞMEZ, taşınır', () => {
  const t = parseTerminal({ ...MEASURED, newField: { a: 1 }, lockedBy: 'kasiyer' });
  assert.deepEqual(t.newField, { a: 1 });
  assert.equal(t.lockedBy, 'kasiyer');
});

test('prototip kirletme taşınmaz', () => {
  const t = parseTerminal(JSON.parse(`{"id":"x","__proto__":{"kirli":true}}`));
  assert.equal(Object.getPrototypeOf(t), Object.prototype);
  assert.equal({}.kirli, undefined);
});

test('zorunlu id yoksa fırlar — sessizce boş nesne dönmez', () => {
  assert.throws(() => parseTerminal({ label: 'kimliksiz' }), TypeError);
  assert.throws(() => parseTerminal(null), TypeError);
  assert.throws(() => parseTerminal([MEASURED]), TypeError);
});

test('active/busy yalnız gerçek true ile true olur ("false" dizesi doğru saymaz)', () => {
  const t = parseTerminal({ ...MEASURED, active: 'false', busy: 1 });
  assert.equal(t.active, false);
  assert.equal(t.busy, false);
});

test('bozuk capabilities dizisi satırı düşürmez, süzülür', () => {
  const t = parseTerminal({ ...MEASURED, capabilities: ['sale.card', 42, null, 'status'] });
  assert.deepEqual(t.capabilities, ['sale.card', 'status']);
  assert.deepEqual(parseTerminal({ ...MEASURED, capabilities: 'sale.card' }).capabilities, []);
});

test('liste: dizi değilse fırlar, boş dizi geçerlidir', () => {
  assert.deepEqual(parseTerminalList([]), []);
  assert.equal(parseTerminalList([MEASURED]).length, 1);
  assert.throws(() => parseTerminalList({ data: [] }), TypeError);
});

test('capabilities yanıtı: terminalId zorunlu, tanınmayan alan taşınır', () => {
  const d = parseDeclaredCapabilities({
    terminalId: 'windows-gmp-test',
    capabilities: ['sale.card', 'sale.cash', 'status'],
    version: 37,
  });
  assert.equal(d.terminalId, 'windows-gmp-test');
  assert.deepEqual(d.capabilities, ['sale.card', 'sale.cash', 'status']);
  assert.equal(d.version, 37, 'platform yeni alan eklerse SDK sürümü beklenmemeli');
  assert.throws(() => parseDeclaredCapabilities({ capabilities: [] }), TypeError);
});

test('sözlük süzgeci: fail-closed uçtan önce kendi listeni temizler', () => {
  assert.deepEqual(TERMINAL_CAPABILITIES.filter(isTerminalCapability), [...TERMINAL_CAPABILITIES]);
  assert.equal(isTerminalCapability('uydurma.islem'), false);
  assert.equal(isTerminalCapability('SALE.CARD'), false, 'harf durumu toleransı YOK');
  assert.equal(isTerminalCapability(undefined), false);
});

// ── methods (P28) — ölçülmüş dört hâl ────────────────────────────────────────
test('methods: ölçülen (a) gövdesi birebir eşlenir', () => {
  const d = parseDeclaredCapabilities({
    terminalId: 'term-01', capabilities: ['sale.card', 'sale.cash'],
    methods: [
      { paymentMethodId: '11-credit', op: 'sale.card', bankBkmId: 62, bankName: 'Garanti BBVA' },
      { paymentMethodId: '11-credit', op: 'sale.card', bankBkmId: 64, bankName: 'İş Bankası' },
      { paymentMethodId: '11-cash', op: 'sale.cash' },
    ],
  });
  assert.equal(d.methods.length, 3);
  assert.deepEqual(d.methods[0], { paymentMethodId: '11-credit', op: 'sale.card', bankBkmId: 62, bankName: 'Garanti BBVA' });
  assert.deepEqual(d.methods[2], { paymentMethodId: '11-cash', op: 'sale.cash' });
  assert.equal('bankBkmId' in d.methods[2], false, 'banka yoksa alan HİÇ olmamalı');
  assert.equal(d.droppedMethods, undefined, 'budama yoksa alan konmamalı');
});

test('methods YOKLUĞU ile BOŞ DİZİ ayrı kalır — mapper ikisini birleştirmez', () => {
  const missing = parseDeclaredCapabilities({ terminalId: 'term-01', capabilities: ['sale.card'] });
  assert.equal('methods' in missing, false, 'alan yoksa uydurulmamalı ("korunur" anlamı kaybolur)');

  const empty = parseDeclaredCapabilities({ terminalId: 'term-01', capabilities: ['sale.card'], methods: [] });
  assert.deepEqual(empty.methods, [], 'boş dizi BEYANDIR — düşürülemez');
});

test('settingsVersion: yalnız güvenli tam sayıysa eşlenir, yoksa alan uydurulmaz', () => {
  const d = parseDeclaredCapabilities({ terminalId: 'term-01', capabilities: [], settingsVersion: 7 });
  assert.equal(d.settingsVersion, 7);
  const missing = parseDeclaredCapabilities({ terminalId: 'term-01', capabilities: [] });
  assert.equal('settingsVersion' in missing, false);
  const malformed = parseDeclaredCapabilities({ terminalId: 'term-01', capabilities: [], settingsVersion: '7' });
  assert.equal('settingsVersion' in malformed, false, 'dize sürüm sayılmaz ve ham hâli de sızmaz');
});

test('droppedMethods yalnız budamada gelir ve düğme kimliği taşır', () => {
  const d = parseDeclaredCapabilities({
    terminalId: 'term-01', capabilities: ['sale.card'],
    methods: [{ paymentMethodId: '11-credit', op: 'sale.card', bankBkmId: 62 }],
    droppedMethods: ['11-cash'],
  });
  assert.deepEqual(d.droppedMethods, ['11-cash']);
});

test('bozuk bankBkmId alanı UYDURULMAZ — "banka yok" ile "banka bozuk" karışmasın', () => {
  const d = parseDeclaredCapabilities({
    terminalId: 'term-01', capabilities: ['sale.card'],
    methods: [{ paymentMethodId: '11-credit', op: 'sale.card', bankBkmId: '62' }],
  });
  assert.equal('bankBkmId' in d.methods[0], false);
});

test('methods içindeki tanınmayan alan da taşınır', () => {
  const d = parseDeclaredCapabilities({
    terminalId: 'term-01', capabilities: ['sale.card'],
    methods: [{ paymentMethodId: '11-credit', op: 'sale.card', newField: 'x' }],
  });
  assert.equal(d.methods[0].newField, 'x');
});

test('paymentMethodId olmayan eşleme fırlar — sessizce atlanmaz', () => {
  assert.throws(() => parseDeclaredCapabilities({
    terminalId: 'term-01', capabilities: ['sale.card'], methods: [{ op: 'sale.card' }],
  }), TypeError);
});

test('eşlenebilir işlemler sözlüğün DAR alt kümesi — void/refund/status yönteme bağlanamaz', () => {
  assert.equal(TERMINAL_CAPABILITIES.length, 11, 'sözlük 11 değer taşımalı (P87a)');
  assert.equal(MAPPABLE_OPS.length, 8, 'eşlenebilir küme 8 olmalı (P87a)');
  // Eşlenebilir küme sözlüğün ALT KÜMESİ olmalı — ikisi ayrı listede tutulduğu için ıraksayabilir.
  for (const op of MAPPABLE_OPS) {
    assert.equal(isTerminalCapability(op), true, `${op} sözlükte de olmalı`);
  }
  assert.equal(MAPPABLE_OPS.every((op) => op.startsWith('sale.')), true, 'yalnız sale.* eşlenebilir');
  for (const op of ['void', 'refund', 'status']) {
    assert.equal(isTerminalCapability(op), true, `${op} yetenek sözlüğünde OLMALI`);
    assert.equal(isMappableOp(op), false, `${op} eşlenebilir OLMAMALI`);
  }
});

// ── settingsVersion 409 — istemci hata gövdesini eşler ───────────────────────
async function capabilitiesRejects(body) {
  const impl = async () => new Response(JSON.stringify(body), { status: 409, headers: { 'content-type': 'application/json' } });
  const c = new RestomenumClient({ apiKey: 'key-123', baseUrl: 'https://ornek.test', fetchImpl: impl });
  try {
    await c.terminals.capabilities({ terminalId: 'term-01', capabilities: ['sale.card'], settingsVersion: 7 });
  } catch (e) {
    return e;
  }
  assert.fail('hata bekleniyordu');
}

const STALE = { success: false, message: 'plugin.terminal.staleWrite', status: 409, errorClass: 'validation' };

test('409 staleWrite → currentSettingsVersion sayıysa alınır', async () => {
  const e = await capabilitiesRejects({ ...STALE, currentSettingsVersion: 8 });
  assert.ok(e instanceof ApiError);
  assert.equal(e.status, 409);
  assert.equal(e.code, 'plugin.terminal.staleWrite');
  assert.equal(e.currentSettingsVersion, 8);
});

test('409 staleWrite → metin "8" sürüm sayılmaz', async () => {
  const e = await capabilitiesRejects({ ...STALE, currentSettingsVersion: '8' });
  assert.equal(e.currentSettingsVersion, undefined);
});

// ── terminal.enrolled data eşleyicisi ────────────────────────────────────────
const ENROLLED = {
  terminalId: 'term-01', connectorId: 'conn_1', platform: 'Android', created: true,
  bindingVersion: 1, terminalCreatedAt: 1760000000000, enrolledAt: 1760000000500,
};

test('terminal.enrolled: tam veri birebir eşlenir, tanınmayan alan taşınır', () => {
  const d = parseTerminalEnrolledPayload({ ...ENROLLED, newField: 'x' });
  for (const [k, v] of Object.entries(ENROLLED)) assert.deepEqual(d[k], v, `alan bozuldu: ${k}`);
  assert.equal(d.newField, 'x');
});

test('terminal.enrolled: {} → null (izin yok, veri gelmedi)', () => {
  assert.equal(parseTerminalEnrolledPayload({}), null);
  assert.throws(() => parseTerminalEnrolledPayload(null), TypeError);
});

test('terminal.enrolled: zorunlu alan yoksa fırlar', () => {
  const { terminalId, ...noTerminal } = ENROLLED;
  assert.throws(() => parseTerminalEnrolledPayload(noTerminal), TypeError);
  const { connectorId, ...noConnector } = ENROLLED;
  assert.throws(() => parseTerminalEnrolledPayload(noConnector), TypeError);
});

test('terminal.enrolled: sıralama sayıları metinse fırlar, platform/created gevşek değeri kabul etmez', () => {
  assert.throws(() => parseTerminalEnrolledPayload({ ...ENROLLED, bindingVersion: '1' }), TypeError);
  assert.throws(() => parseTerminalEnrolledPayload({ ...ENROLLED, terminalCreatedAt: '1760000000000' }), TypeError);
  const d = parseTerminalEnrolledPayload({ ...ENROLLED, platform: 42, created: 'true' });
  assert.equal(d.platform, null);
  assert.equal(d.created, false);
});
