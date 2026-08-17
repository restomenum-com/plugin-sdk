// packet.status_changed — Paketin TESLİMAT STATÜSÜ değişti (⏳ sandbox'ta canlı, production'a çıkmadı).
//
// NEDEN AYRI OLAY: statü — kuryeden müşteri bildirimine — packet.updated'tan FARKLI bir tüketici
// kitlesini ilgilendirir; onları updated gürültüsü içinde filtre yazmaya zorlamamak için ayrıldı
// (Square order.fulfillment.updated, Shopify fulfillments/update ile aynı ayrım).
//
// envelope.data: packet.updated ile AYNI şekil + status + previousStatus.
//   status: none | Approved | Ready | OnDelivery | Delivered | Rejected  (sözlük GENİŞLEYEBİLİR)
//   previousStatus: aynı küme | null  → UYDURULMAZ; bilinmiyorsa null gelir.
//
// ⚠️ ZARFTA actor BULUNMAZ: olayı bir Firestore trigger'ı yayınlar ve yazımı kimin yaptığını göremez.
//    Uydurma bir aktör, echo bastıran tüketiciyi yanıltırdı → isOwnEcho bu olayda DAİMA false döner.
// ⚠️ Statü DEĞİŞMEYEN yazımlarda olay ÇIKMAZ (kalem/tahsilat güncellemeleri bunu tetiklemez).
//
// Önerilen scope: orders:read.
import { accountKey, PACKET_STATUSES } from '@restomenum/plugin-sdk';

export async function onPacketStatusChanged(envelope, ctx = {}) {
  const data = envelope.data;
  const { status, previousStatus } = data;

  // Sözlük ileride genişleyebilir → tanımadığın statüyü GÜVENLE yok say, olayı atma.
  if (!PACKET_STATUSES.includes(status)) {
    ctx.log?.(`packet.status_changed: bilinmeyen statü "${status}" → yok sayıldı (olay atılmadı)`);
  }

  // previousStatus === null → "none → OnDelivery" ile "Ready → OnDelivery" ayırt edilemez;
  // ilki ATLANMIŞ BİR ADIM demektir, ikincisi normal akış.
  ctx.log?.(
    `packet.status_changed: ${accountKey(data)} ${previousStatus ?? '(bilinmiyor)'} → ${status}`,
  );

  // await courierBoard.move(accountKey(data), status);
  //
  // ⚠️ isOwnEcho BURADA İŞE YARAMAZ (zarfta actor yok) → kendi yazdığın statü değişimini ayırt etmen
  //    gerekiyorsa kendi tarafında izle (ör. son yazdığın statüyü sakla, aynısı gelirse atla).
}
