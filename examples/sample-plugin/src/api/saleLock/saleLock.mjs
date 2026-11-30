// POST /plugin-api/{tables|packets}/{lock|unlock} — SATIŞ KİLİDİ.
// Paket ve masa AYNI sözleşme → tek modül, `kind` ('packet' | 'table'). Scope: sales:lock (YÜKSEK YETKİ).
// SDK 4.2.0+: client.tables|packets.lock / unlock → { id, tableId|packetId, lock, replayed }. sale.reopen: 4.3.0+.
//
// Kurallar (gerçek sözleşme, bkz. docs /docs/api/sale-lock):
//   • Belgeyi kestikten sonra kilitle: kalem ve ödeme işlemleri değişmesin. Hesap kapatma kilitlenemez.
//   • uuid ZORUNLU: masa kapanıp yeni müşteriyle açıldıysa 409 session_changed → yanlış hesabı kilitlemezsin.
//   • Bir kilit = bir belge (documentNo). Başka belgenin kilidi varsa 409 sale_lock_changed + currentDocumentNo.
//   • Aynı belge için yeni lock çağrısı listeyi DEĞİŞTİRİR, birleştirmez: her seferinde TAM listeyi gönder (preventReopen dahil).
//   • idempotencyKey ZORUNLU. Belirsiz hatada AYNI gövde + AYNI anahtarla tekrar dene (replayed:true).
//   • reason başka eklentilere de görünür → müşteri verisi YAZMA.
//   • sale.reopen: kapanan hesap geri açılamaz ve silinemez. Hesap AÇIKKEN konur; unlock kapanmış satışta da çalışır.
//     Açık satışta unlock ŞU ANKİ kimliği ister: masa taşındıysa yeni tableId.
//   • Kilit seni de bağlar: kilitlediğin işlemi kendi yazma uçlarınla da yapamazsın (409 sale_operation_locked).

const group = (client, kind) => (kind === 'table' ? client.tables : client.packets);
const idField = (kind) => (kind === 'table' ? 'tableId' : 'packetId');

// Anahtar ZORUNLU ve çağıran tarafından ilk çağrıdan ÖNCE saklanır (ör. belge kaydının yanında):
// yanıt kaybolursa aynı anahtar + aynı gövdeyle tekrar edilir. Burada üretilseydi hata anında kaybolur,
// tekrar yeni işlem sayılırdı (arada yönetici kilidi açtıysa kilit yeniden konurdu).
function requireKey(idempotencyKey) {
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length === 0 || idempotencyKey.length > 128) {
    throw new TypeError('idempotencyKey zorunlu (1–128 karakter); çağırmadan önce üretip sakla');
  }
}

const DOCUMENT_OPERATIONS = ['order.add', 'order.edit', 'order.cancel', 'payment.add', 'payment.cancel'];

/**
 * Belge kesildi → satışın kalem ve ödeme işlemlerini kilitle. Anahtarı çağıran üretip saklar (tekrar için).
 * `preventReopen` → hesap kapandıktan sonra geri açılamaz ve silinemez (sale.reopen). Hesap açıkken çağır.
 */
export async function lockAfterDocument(client, kind, sale, documentNo, idempotencyKey, { preventReopen = false } = {}) {
  requireKey(idempotencyKey);
  const result = await group(client, kind).lock({
    [idField(kind)]: sale.id,
    uuid: sale.uuid,
    idempotencyKey,
    operations: preventReopen ? [...DOCUMENT_OPERATIONS, 'sale.reopen'] : DOCUMENT_OPERATIONS,
    documentNo,
    reason: 'E-belge kesildi',
  });
  return { lock: result.lock, replayed: result.replayed };
}

/** Kendi kilidini aç. operations verilmezse kilidin TAMAMI kalkar. */
export async function unlockDocument(client, kind, sale, documentNo, operations, idempotencyKey) {
  requireKey(idempotencyKey);
  const result = await group(client, kind).unlock({
    [idField(kind)]: sale.id,
    uuid: sale.uuid,
    idempotencyKey,
    documentNo,
    ...(operations ? { operations } : {}),
  });
  return { lock: result.lock, replayed: result.replayed };
}
