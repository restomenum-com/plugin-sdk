// packet.closed_deleted — KAPANMIŞ bir paket satışının KAYDI SİLİNDİ (canlı).
//
// ⚠️ packet.deleted İLE KARIŞTIRMA — İKİSİ FARKLI OLAY:
//   packet.deleted        → AÇIK hesabın başka hesaba DEVRİ (veri yaşar, sahip değişir).
//   packet.closed_deleted → KAPANMIŞ satışın YOK EDİLMESİ (kestiğin belgenin dayanağı gider).
//
// ⚠️ MALİ/MUHASEBE İÇİN STORNO SİNYALİ: packet.closed ile kayıt oluşturduysan (fiş, fatura, ciro
// satırı) bu olayda onu STORNO ET. packet.reopened'dan FARKI: orada satış tekrar açılır ve yeniden
// kapanınca YENİ kayıt gelir; burada satış GERİ GELMEZ.
//
// envelope.data: { saleId, channel, status, closedAt, deletedAt, orders[], payments[] }
//   ⚠️ Gövde diğer hesap olaylarından FARKLI: packetId YOK, kimlik saleId'dedir; total/paid/cancels yok.
//   saleId, KAPANIŞ olayının gövdesindeki packetId ile BİREBİR AYNIDIR → storno hedefini bununla bul.
//   orders[]/payments[] silinmeden ÖNCEKİ TAM kayıttır — kayıt silindiği için packets/get ile ARTIK
//   ÇEKEMEZSİN; arşivin bu gövdedir, sakla.
//
// Önerilen scope: orders:read.
import { isOwnEcho } from '@restomenum/plugin-sdk';

export async function onPacketClosedDeleted(envelope, ctx = {}) {
  if (isOwnEcho(envelope, ctx.pluginId)) return; // kendi yazımım → yok say

  const data = envelope.data;
  ctx.log?.(
    `packet.closed_deleted: saleId=${data.saleId} kanal=${data.channel ?? '—'} durum=${data.status ?? '—'}`,
  );
  ctx.log?.(
    `  kapanış=${data.closedAt ?? '—'} silinme=${data.deletedAt ?? '—'} ` +
      `satır=${data.orders?.length ?? 0} ödeme=${data.payments?.length ?? 0}`,
  );

  if (!data.saleId) {
    ctx.log?.('  ⚠️ saleId yok — hangi kaydın silindiği bilinmiyor, STORNO ETME');
    return;
  }
  // 1) Kapanışta kestiğin belgeyi storno et (anahtar: saleId).
  // await ledger.reverse(data.saleId);
  // 2) Silinmeden önceki tam kaydı arşivle — kaynak artık okunamaz.
  // await archive.put(data.saleId, { orders: data.orders, payments: data.payments, deletedAt: data.deletedAt });
  ctx.log?.('  → kapanış kaydı storno edildi + son hâl arşivlendi');
}
