// shouldReverse() sözleşmesi — mali karar tek yerde (§18.4: eşleyiciye/karar mantığına dokunan tur testi de yazar).
// Regresyon kaynağı: KISMİ DEVİR `removed` üretmez, `updated` + `movedTo` üretir → tek satırlık
// "op === 'removed' && removeReason !== 'moved'" kuralı bu dalı kaçırıyor ve sahada devredilen adet
// "iptal edildi" okunuyordu (fiskaly ölçümü: "4 adet iptal edildi" yanılgısı).
import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldReverse } from '../../dist/index.js';

test('removed: izsiz silme storno, devir storno DEĞİL', () => {
  assert.equal(shouldReverse({ op: 'removed', removeReason: 'deleted' }), true);
  assert.equal(shouldReverse({ op: 'removed', removeReason: 'moved', movedTo: { type: 'table', id: 't2' } }), false);
});

test('cancelled: her zaman storno (adet kapsamlı)', () => {
  assert.equal(shouldReverse({ op: 'cancelled', quantity: 1 }), true);
});

test('updated: KISMİ DEVİR storno üretmez', () => {
  assert.equal(
    shouldReverse({ op: 'updated', lineId: 'fisk-t1-f220', movedTo: { type: 'table', id: 'fisk-t2' }, movedQuantity: 4, after: { quantity: 1 } }),
    false,
  );
});

test('updated: düz alan düzenlemesi de storno üretmez (fark kaydedilir)', () => {
  assert.equal(shouldReverse({ op: 'updated', before: { quantity: 3 }, after: { quantity: 2 } }), false);
});

test('created ve tanınmayan op: storno yok (blok atılmaz)', () => {
  assert.equal(shouldReverse({ op: 'created' }), false);
  assert.equal(shouldReverse({ op: 'ileride_eklenen_op' }), false);
  assert.equal(shouldReverse({}), false);
});
