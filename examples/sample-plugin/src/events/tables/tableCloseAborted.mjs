// table.close_aborted — ONAYLADIN, İMZALADIN, KAPANIŞ YİNE DE DÜŞTÜ.
// ⏳ Sandbox'ta yayında, PRODUCTION'a çıkmadı.
//
// NEDEN VAR: gate akışında eklenti ÖNCE sorulur, kapanış SONRA yürütülür. Mali bir eklenti `allow`
// dediği anda fişi imzalamış olabilir; iki adım arasında masaya bir kalem ya da ödeme eklenirse
// kapanış ön koşulu bozulur ve closeTable REDDEDER → mali izinde fişi kesilmiş, POS'ta hâlâ AÇIK bir
// satış kalır. Bu olay o dar pencerenin TELAFİSİDİR.
//
// ⚠️ YALNIZ gate GERÇEKTEN ÇALIŞTIYSA yayınlanır: istek gateTokens taşımıyorsa imzalanmış bir fiş de
// yoktur, sinyal üretilmez.
//
// ⚠️ İPTAL, KAPANIŞIN TERSİ DEĞİLDİR: satış hattı SÜRER — aynı sequenceScope, sequence ARTMADAN.
// Defterini KAPATMA, aynı satışın devamını bekle (yeni bir kapanış denemesi gelecek).
//
// ⚠️ PAKET KARŞILIĞI YOK: bugün yalnız table.close_aborted yayınlanıyor.
//
// envelope.data: table.updated ile AYNI kanonik şekil (kapanış denemesi anındaki son hâl) + abortReason
//   (+ uuid: satışın ömürlük kimliği). abortReason: underpaid | overpaid | payment_without_order |
//   total_repaired — DÖRDÜ DE aynı sonucu doğurur: KESTİĞİN FİŞİ STORNO ET.
//
// Önerilen scope: orders:read (+ hooks:table.close — gate'i zaten sen çalıştırıyorsun).
import { isOwnEcho } from '@restomenum/plugin-sdk';

/** Kapanışın düşme sebebi → personele/log'a yazılacak açıklama. Liste büyüyebilir (default'a düş). */
const ABORT_REASONS = {
  underpaid: 'tahsilat borcun ALTINDA kaldı — personel tamamlayıp yeniden kapatacak',
  overpaid: 'tahsilat borcu AŞTI — fazla tahsilat kabul edilmiyor',
  payment_without_order: 'ödeme var, kalem yok',
  total_repaired: 'total kalemlerle tutmuyordu; sunucu düzeltti → düzeltilmiş tutarla yeni kapanış gelecek',
};

export async function onTableCloseAborted(envelope, ctx = {}) {
  if (isOwnEcho(envelope, ctx.pluginId)) { ctx.log?.('table.close_aborted: kendi yazımım — atlandı'); return; }

  const data = envelope.data;
  const reason = data.abortReason;
  ctx.log?.(
    `table.close_aborted: ${data.tableId} sebep=${reason ?? 'bilinmiyor'} ` +
      `(${ABORT_REASONS[reason] ?? 'tanınmayan sebep → yine de İPTAL say'})`,
  );
  ctx.log?.(`  tutar=${data.total} ödenen=${data.paid} uuid=${data.uuid ?? '—'}`);

  // 1) KESTİĞİN FİŞİ STORNO ET — kapanış GERÇEKLEŞMEDİ, elinde karşılığı olmayan bir belge var.
  //    Tanımadığın bir abortReason gelse bile storno et: olay zaten "kapanış düştü" demektir.
  // await ledger.reverse(data.uuid ?? data.tableId);
  ctx.log?.('  → imzalanan fişi STORNO et (kapanış gerçekleşmedi)');

  // 2) DEFTERİNİ KAPATMA: satış hattı sürüyor (aynı sequenceScope, sequence artmadı) → hesabı AÇIK say.
  if (envelope.sequenceScope) ctx.log?.(`  hat=${envelope.sequenceScope} sıra=${envelope.sequence} (hat SÜRÜYOR)`);
  ctx.log?.('  → hesabı AÇIK say; düzeltilmiş yeni kapanış denemesini bekle');
}
