// packet.close_aborted — PAKET kapanışı gate onayından SONRA düştü.
//
// table.close_aborted'ın PAKET KARŞILIĞI: aynı gerekçe, aynı abortReason sözlüğü, aynı sıra kuralı —
// tek fark gövdenin PAKET şekli olması (packet.updated ile aynı kanonik şekil + abortReason).
// Ortak karar mantığı lib/closeAborted.mjs'te; burada yalnız echo koruması + delegasyon var.
//
// packet.close gate'inde `allow` dedikten sonra pakete kalem/ödeme eklenirse kapanış ön koşulu bozulur
// ve reddedilir → imzaladığın fişin karşılığı kalmaz. Bu olayı gördüğün an KESTİĞİN FİŞİ STORNO ET.
//
// Önerilen scope: orders:read (+ hooks:packet.close — gate'i zaten sen çalıştırıyorsun).
import { isOwnEcho } from '@restomenum/plugin-sdk';
import { handleCloseAborted } from '../../lib/closeAborted.mjs';

export async function onPacketCloseAborted(envelope, ctx = {}) {
  if (isOwnEcho(envelope, ctx.pluginId)) { ctx.log?.('packet.close_aborted: kendi yazımım — atlandı'); return; }
  await handleCloseAborted(envelope, ctx);
}
