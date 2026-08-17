// packet.deleted — Paket hesabı KAPANMADAN devredildi ve dokümanı kaldırıldı (canlı).
// Tipik senaryo: satırlar müşterinin CARİ HESABINA aktarıldı (deleteReason:"moved_to_account",
// movedTo:{ type:"customer", id }) ya da iki paket birleştirildi ("merged").
//
// Neden ayrı bir tip: `packet.closed` göndermek "satış kapandı" demek olurdu ve taşınan hesap satış
// sayılıp CİRO ÇİFTLENİRDİ. Veri kaybolmaz, SAHİP DEĞİŞİR.
//
// envelope.data: `packet.updated` ile AYNI şekil (kaldırılmadan önceki son hâl) + deleteReason + movedTo.
// KISMİ devirde bu olay ATILMAZ → packet.updated (changed:"order_moved").
//
// Önerilen scope: orders:read (customer için customers:read + rıza).
import { accountKey, DELETE_REASON_TARGETS } from '@restomenum/plugin-sdk';

export async function onPacketDeleted(envelope, ctx = {}) {
  const data = envelope.data;
  ctx.log?.(
    `packet.deleted: ${data.packetId} sebep=${data.deleteReason ?? '—'} ` +
      `satır=${data.orders?.length ?? 0} tutar=${data.total} ödenen=${data.paid}`,
  );

  if (!data.movedTo) {
    ctx.log?.('  ⚠️ movedTo yok — hedef bilinmiyor: kaydı kapat, satırları bağlama');
    // store.delete(accountKey(data));
    return;
  }

  ctx.log?.(`  → devredildi: ${data.movedTo.type}/${data.movedTo.id}`);
  const expected = DELETE_REASON_TARGETS[data.deleteReason];
  if (expected && !expected.includes(data.movedTo.type)) {
    ctx.log?.(`  ⚠️ beklenmeyen hedef türü (${data.deleteReason} → ${expected.join('|')} bekleniyordu)`);
  }

  if (data.movedTo.type === 'customer') {
    // Cari hesaba aktarım: satırlar artık müşterinin bakiyesinde yaşar (customer.order_added akışı).
    ctx.log?.('  satırlar cari hesaba geçti — kendi satış kaydını KAPAT, ciroyu ikinci kez YAZMA');
  }
  // await ledger.transfer(accountKey(data), data.movedTo);
}
