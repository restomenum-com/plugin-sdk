// accountKey() sözleşmesi — satışın ömür boyu sabit kimliği (§18.4: eşleyiciye dokunan tur testi de yazar).
// Regresyon kaynağı: yardımcı önce tableId/packetId döndürüyordu; o alan bir ADRESTİR ve tek satış
// içinde biçim değiştirir → aynı masanın mali kayıtları ÜÇ AYRI anahtara dağıldı (sahada ölçüldü).
import test from 'node:test';
import assert from 'node:assert/strict';
import { accountKey } from '../../dist/index.js';

const UUID = '23fc6395-0000-0000-0000-00000007421cee';

test('uuid her zaman tableId/packetId önüne geçer', () => {
  assert.equal(accountKey({ tableId: 'masa-904', uuid: UUID }), UUID);
  assert.equal(accountKey({ packetId: '1780950755436', uuid: UUID }), UUID);
});

test('tek satışın tüm yaşam döngüsü AYNI anahtarı verir', () => {
  const lifecycle = [
    { tableId: 'masa-904', uuid: UUID },   // created
    { tableId: 'masa-904*', uuid: UUID },  // updated (geri açma yeniden adlandırması)
    { tableId: 'masa-904*', uuid: UUID },  // reopened
    { tableId: UUID, uuid: UUID },         // closed
  ];
  const keys = new Set(lifecycle.map(accountKey));
  assert.equal(keys.size, 1, 'yaşam döngüsü tek anahtarda toplanmalı');
  assert.equal([...keys][0], UUID);
});

test('closed_deleted gövdesinde kimlik saleId\'dedir (tableId/packetId YOK)', () => {
  assert.equal(accountKey({ saleId: UUID, channel: 'TABLE' }), UUID);
});

test('uuid yoksa ESKİ dokümanlar için tableId/packetId geri düşüşü', () => {
  assert.equal(accountKey({ tableId: 'masa-904', uuid: null }), 'masa-904');
  assert.equal(accountKey({ packetId: '1780950755436' }), '1780950755436');
});

test('kimlik alanı yoksa null döner (uydurma anahtar yok)', () => {
  assert.equal(accountKey({}), null);
  assert.equal(accountKey({ uuid: '', tableId: '' }), null);
});
