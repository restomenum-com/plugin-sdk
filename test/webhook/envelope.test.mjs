// node --test — İMZALI GÖVDE EŞLEYİCİLERİNİN SÖZLEŞMESİ (parseEnvelope / parseCapabilityRequest).
//
// Bu dosyanın varlık sebebi bir SAHA HATASIDIR: eşleyici sonucu sabit bir beyaz listeden kuruyordu →
// platform zarfa `sequence`/`sequenceScope` eklediğinde sunucu alanı gönderiyor ama SDK'yı kullanan
// hiçbir tüketici göremiyordu (aynı şey daha önce `actor`/`origin` için de yaşandı). Kural artık:
// TANINAN alanlar doğrulanır/normalize edilir, TANINMAYAN üst-seviye alanlar OLDUĞU GİBİ taşınır.
//
// Çalıştır: npm test   (önce build eder; testler dist/ üzerinden koşar — tüketicinin gördüğü kod.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnvelope, parseCapabilityRequest } from '../../dist/index.js';

const envelope = (extra = {}) =>
  JSON.stringify({
    id: 'evt_1',
    type: 'table.updated',
    version: '1',
    environment: 'production',
    tenantId: 'tnt_1',
    occurredAt: 1768818213617,
    data: { tableId: 'masa-5' },
    ...extra,
  });

test('zarf: tanınan alanlar doğrulanıp normalize edilir', () => {
  const e = parseEnvelope(envelope({
    actor: { type: 'staff', userId: 'u1', role: 'manager' },
    // origin SÖZLEŞMEDEN ÇIKTI (platform göndermiyor) ama eşleyici BİLEREK duruyor: gövde imzalıdır,
    // gelirse tüketiciye ulaşmalı. Bu iddiayı silme — "artık gelmiyor" ≠ "gelirse düşür".
    origin: { deviceId: 'dev_9' },
    sequence: 7,
    sequenceScope: 'sq_a4986bceec55e411a69ebf3a',
  }));
  assert.equal(e.id, 'evt_1');
  assert.equal(e.type, 'table.updated');
  assert.equal(e.environment, 'production');
  assert.equal(e.sequence, 7);
  assert.equal(e.sequenceScope, 'sq_a4986bceec55e411a69ebf3a');
  assert.deepEqual(e.actor, { type: 'staff', userId: 'u1', role: 'manager' });
  assert.deepEqual(e.origin, { deviceId: 'dev_9' });
});

test('zarf: TANINMAYAN üst-seviye alan DÜŞMEZ (ileriye dönük uyum — SDK sürümü beklenmez)', () => {
  const e = parseEnvelope(envelope({ brandNewField: { deep: [1, 2] }, anotherOne: 'x' }));
  assert.deepEqual(e.brandNewField, { deep: [1, 2] });
  assert.equal(e.anotherOne, 'x');
});

test('zarf: geçersiz bir TANINAN alanın ham hâli sızmaz', () => {
  const e = parseEnvelope(envelope({ actor: 'ben-personelim', origin: 42 }));
  assert.equal('actor' in e, false, 'whitelist dışı actor.type → alan hiç konmaz');
  assert.equal('origin' in e, false);
});

test('zarf: sequence ve sequenceScope BİRLİKTE anlamlıdır — biri eksikse ikisi de düşer', () => {
  const onlyNumber = parseEnvelope(envelope({ sequence: 5 }));
  assert.equal(onlyNumber.sequence, undefined);
  assert.equal(onlyNumber.sequenceScope, undefined);
  const onlyScope = parseEnvelope(envelope({ sequenceScope: 'sq_1' }));
  assert.equal(onlyScope.sequence, undefined);
  assert.equal(onlyScope.sequenceScope, undefined);
});

test('zarf: prototip kirletme anahtarları taşınmaz', () => {
  const e = parseEnvelope(
    '{"id":"e3","tenantId":"t","type":"x","occurredAt":1,"data":{},' +
      '"__proto__":{"polluted":true},"constructor":{"x":1},"prototype":{"y":1}}',
  );
  assert.equal(Object.getPrototypeOf(e), Object.prototype);
  assert.equal({}.polluted, undefined);
  assert.equal(e.prototype, undefined);
});

test('zarf: zorunlu alan yoksa fırlatır, eksik/tipsiz alanlar varsayılana düşer', () => {
  assert.throws(() => parseEnvelope('{'), /invalid_json/);
  assert.throws(() => parseEnvelope('"metin"'), /invalid_envelope/);
  assert.throws(() => parseEnvelope('{"tenantId":"t"}'), /missing_id/);
  assert.throws(() => parseEnvelope('{"id":"e"}'), /missing_tenantId/);
  const e = parseEnvelope('{"id":"e","tenantId":"t"}');
  assert.equal(e.type, '');
  assert.equal(e.version, '1');
  assert.equal(e.occurredAt, 0);
  assert.deepEqual(e.data, {});
  assert.equal(e.environment, undefined);
});

const capability = (extra = {}) =>
  JSON.stringify({
    type: 'capability',
    capability: 'fiscal.de',
    v: 1,
    tenantId: 'tnt_1',
    requestId: 'req_1',
    consumer: { pluginId: 'pl_kiosk' },
    occurredAt: 2,
    payload: { sale: { type: 'packet', id: 'p1' } },
    environment: 'sandbox',
    ...extra,
  });

test('capability: tanınmayan üst-seviye alan taşınır, tanınanlar doğrulanır', () => {
  const c = parseCapabilityRequest(capability({ futureField: 'taşındı' }));
  assert.equal(c.futureField, 'taşındı');
  assert.equal(c.type, 'capability');
  assert.equal(c.capability, 'fiscal.de');
  assert.equal(c.consumer.pluginId, 'pl_kiosk');
  assert.equal(c.environment, 'sandbox');
});

test('capability: eksik alanlar varsayılana düşer, zorunlular fırlatır', () => {
  const c = parseCapabilityRequest('{"type":"capability","capability":"x","tenantId":"t","requestId":"r"}');
  assert.equal(c.v, 1);
  assert.equal(c.occurredAt, 0);
  assert.equal(c.consumer.pluginId, '');
  assert.deepEqual(c.payload, {});
  assert.throws(() => parseCapabilityRequest('{"type":"hook"}'), /not_capability/);
  assert.throws(() => parseCapabilityRequest('{"type":"capability"}'), /missing_capability/);
});
