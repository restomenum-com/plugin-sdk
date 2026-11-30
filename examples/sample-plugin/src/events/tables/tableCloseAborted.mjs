// table.close_aborted — MASA kapanışı gate onayından SONRA düştü.
//
// Sözleşme paket karşılığıyla BİREBİR AYNIDIR (packet.close_aborted) → ortak karar mantığı
// lib/closeAborted.mjs'te; bu dosya yalnız masaya özgü girişi yapar (echo koruması + delegasyon).
//
// envelope.data: table.updated ile AYNI kanonik şekil (kapanış denemesi anındaki son hâl) + abortReason
//   (+ uuid: satışın ömürlük kimliği). abortReason: underpaid | overpaid | payment_without_order |
//   total_repaired — DÖRDÜ DE aynı sonucu doğurur: KESTİĞİN FİŞİ STORNO ET.
//
// Önerilen scope: orders:read (+ hooks:table.close — gate'i zaten sen çalıştırıyorsun).
import { isOwnEcho } from '@restomenum/plugin-sdk';
import { handleCloseAborted } from '../../lib/closeAborted.mjs';

export async function onTableCloseAborted(envelope, ctx = {}) {
  if (isOwnEcho(envelope, ctx.pluginId)) { ctx.log?.('table.close_aborted: kendi yazımım — atlandı'); return; }
  await handleCloseAborted(envelope, ctx);
}
