// delivery.exhausted data eşleyicisi (§18.4: eşleyici yazan tur testini de yazar).
// Alanlar v3 `delivery/deliveryHealth.js` notifyExhausted ile aynıdır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDeliveryExhaustedPayload, LIFECYCLE_TYPES, isLifecycleType } from '../../dist/index.js';

const SAMPLE = {
  deliveryId: 'evt_3c81d0aa_plg_7f12',
  eventType: 'packet.created',
  eventId: 'evt_3c81d0aa',
  attempts: 20,
  responseCode: 503,
  exhaustedAt: 1781300000000,
  hint: 'Bir olay tüm denemelerde 2xx almadı ve artık yeniden gönderilmeyecek.',
};

test('delivery.exhausted lifecycle listesinde', () => {
  assert.ok(LIFECYCLE_TYPES.includes('delivery.exhausted'));
  assert.equal(isLifecycleType('delivery.exhausted'), true);
});

test('tam veri birebir eşlenir, tanınmayan alan taşınır', () => {
  const d = parseDeliveryExhaustedPayload({ ...SAMPLE, newField: 'x' });
  for (const [k, v] of Object.entries(SAMPLE)) assert.deepEqual(d[k], v, `alan bozuldu: ${k}`);
  assert.equal(d.newField, 'x');
});

test('ağ hatasında responseCode null, eventId null kalır', () => {
  const d = parseDeliveryExhaustedPayload({ ...SAMPLE, responseCode: null, eventId: null });
  assert.equal(d.responseCode, null);
  assert.equal(d.eventId, null);
});

test('tipi tutmayan değer uydurulmaz: bozuk değer fırlar, "ağ hatası" (null) ya da 0 olmaz', () => {
  assert.throws(() => parseDeliveryExhaustedPayload({ ...SAMPLE, responseCode: '503' }), TypeError);
  assert.throws(() => parseDeliveryExhaustedPayload({ ...SAMPLE, eventId: 42 }), TypeError);
  assert.throws(() => parseDeliveryExhaustedPayload({ ...SAMPLE, exhaustedAt: '1781300000000' }), TypeError);
  const { attempts, ...noAttempts } = SAMPLE;
  assert.throws(() => parseDeliveryExhaustedPayload(noAttempts), TypeError);
  const { hint, ...noHint } = SAMPLE;
  assert.throws(() => parseDeliveryExhaustedPayload(noHint), TypeError);
});

test('deliveryId ya da eventType yoksa fırlar', () => {
  const { deliveryId, ...noDelivery } = SAMPLE;
  assert.throws(() => parseDeliveryExhaustedPayload(noDelivery), TypeError);
  const { eventType, ...noType } = SAMPLE;
  assert.throws(() => parseDeliveryExhaustedPayload(noType), TypeError);
  assert.throws(() => parseDeliveryExhaustedPayload(null), TypeError);
  assert.throws(() => parseDeliveryExhaustedPayload([SAMPLE]), TypeError);
});
