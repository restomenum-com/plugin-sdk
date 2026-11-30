// sale.unlocked — koyduğun satış kilidinin bir kısmı ya da tamamı kalktı.
// YALNIZ kilidin sahibine gelir. Önerilen scope: sales:lock (yoksa data: {}). Zarfta actor / sequence YOK.
// envelope.id: sale_unlocked_<hat>_<sıra> — bir açma = bir olay; dedup webhookRoute'ta envelope.id ile.
// envelope.data: { saleType, saleId, closed, uuid, operations, remainingOperations, documentNo, by:{ role }, reason, revision, at }.
//   by.role: 'manager' (işletme yöneticisi açtı) | 'plugin' (sen açtın). reason yalnız yönetici açmasında dolu.
//   closed: true → kilit kapanmış hesaptan kalktı (saleId kapanan kaydın kimliği); satışı uuid ile eşleştir, açık satış uçları o kaydı döndürmez.
// Alanları SDK doğrular (4.2.0+; closed 4.3.0+). Boş gövde → null; bozuk gövde → readPayload kayda yazar, işlenmez.
import { parseSaleUnlockedPayload } from '@restomenum/plugin-sdk';
import { readPayload } from '../../lib/readPayload.mjs';

export async function onSaleUnlocked(envelope, ctx = {}) {
  const data = readPayload(parseSaleUnlockedPayload, envelope, ctx);
  if (data === undefined) return;
  if (data === null) {
    ctx.log?.('sale.unlocked: veri boş — kurulumda sales:lock yok');
    return;
  }
  const by = data.by.role;
  ctx.log?.(`sale.unlocked: ${data.saleType}=${data.saleId} belge=${data.documentNo ?? '-'} kalkan=${data.operations.join(',')} kalan=${data.remainingOperations.join(',') || '-'} açan=${by}`);
  if (by === 'manager' && data.closed) {
    // Kapanmış hesap: açık satış uçları onu döndürmez; kendi belge kaydınla uuid + documentNo üzerinden eşleştir.
    // Geri açma ve silme yalnız sale.reopen kalktıysa serbesttir; kısmi açmada kilit durabilir.
    ctx.log?.(data.operations.includes('sale.reopen')
      ? '  → yönetici kapanmış hesabın kilidini açtı: hesap geri açılabilir ya da silinebilir, belgeyi gözden geçir'
      : '  → yönetici kapanmış hesabın kilidinden başka işlemleri açtı: geri açma kuralı değişmedi');
  } else if (by === 'manager') {
    // Satış artık değişebilir: kendi belge kaydınla (uuid + documentNo) eşleştir, açık satışı yeniden oku
    // (ctx.client.tables.get / packets.get) ve belgeyi iptal etmeye ya da yeniden kesmeye karar ver.
    ctx.log?.('  → yönetici açtı: belgeyi gözden geçir');
  }
}
