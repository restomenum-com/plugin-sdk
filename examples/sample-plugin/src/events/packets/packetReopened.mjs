// packet.reopened — Kapanmış paket GERİ AÇILDI (canlı).
//
// ⚠️ YENİ BİR SATIŞ DEĞİLDİR. Kapanışta kestiğin kaydı STORNO et, hesabı tekrar açık say; hesap
// yeniden kapandığında `packet.closed` ile YENİ kayıt kes. (İkinci fiş kesme hatası buradan doğar.)
//
// Platform bunu `packet.created` olarak GÖNDERMEZ: paket dokümanı aynı kimlikle yeniden yazılsa da
// geri alınan satış yeni sipariş sanılmasın diye tip AYRILIR.
//
// KİMLİK (masadan TEK farkı): paket kimliği KORUNUR → data.packetId === data.reopenedFrom.saleId.
// (Masada bu ikisi FARKLIDIR — masa geri açılınca yeni kimlik alır.)
//
// reopenedFrom null ise zincir çözülemedi → hiçbir kapanmış kaydı storno ETME.
// occurredAt GERİ AÇILMA anıdır.
//
// Önerilen scope: orders:read.
export async function onPacketReopened(envelope, ctx = {}) {
  const data = envelope.data;
  const from = data.reopenedFrom;
  ctx.log?.(`packet.reopened: ${data.packetId} docNo=${data.docNo ?? '—'} tutar=${data.total} ödenen=${data.paid}`);

  if (!from?.saleId) {
    ctx.log?.('  ⚠️ reopenedFrom yok — hangi kapanışın geri alındığı bilinmiyor, STORNO ETME');
    return;
  }

  // Pakette kimlik korunduğu için bu ikisi eşit olmalı; değilse sözleşme dışı bir durum var.
  if (from.saleId !== data.packetId) {
    ctx.log?.(`  ⚠️ beklenmedik: packetId(${data.packetId}) !== reopenedFrom.saleId(${from.saleId})`);
  }

  ctx.log?.(`  storno hedefi: saleId=${from.saleId} docNo=${from.docNo ?? '—'} closedAt=${from.closedAt ?? '—'}`);
  // await ledger.reverse(from.saleId);
  // store.set(data.packetId, data);   // hesap yeniden AÇIK — aynı kimlikle
}
