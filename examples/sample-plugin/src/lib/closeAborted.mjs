// `*.close_aborted` ortak işleyicisi — ONAYLADIN, İMZALADIN, KAPANIŞ YİNE DE DÜŞTÜ.
// table.close_aborted ve packet.close_aborted AYNI SÖZLEŞMEYİ taşır (aynı gerekçe, aynı abortReason
// sözlüğü, aynı sıra kuralı) → tek yerde (§ kopyala-yapıştır yok); iki handler da bunu çağırır.
//
// NEDEN VAR: gate akışında eklenti ÖNCE sorulur, kapanış SONRA yürütülür. Mali bir eklenti `allow`
// dediği anda fişi imzalamış olabilir; iki adım arasında hesaba bir kalem ya da ödeme eklenirse
// kapanış ön koşulu bozulur ve kapanış REDDEDİLİR → mali izinde fişi kesilmiş, POS'ta hâlâ AÇIK bir
// satış kalır. Bu olay o dar pencerenin TELAFİSİDİR.
//
// ⚠️ YALNIZ gate GERÇEKTEN ÇALIŞTIYSA yayınlanır: istek gateTokens taşımıyorsa imzalanmış bir fiş de
// yoktur, sinyal üretilmez.
// ⚠️ İPTAL, KAPANIŞIN TERSİ DEĞİLDİR: satış hattı SÜRER — aynı sequenceScope, sequence ARTMADAN.
// Defterini KAPATMA, aynı satışın devamını bekle (düzeltilmiş tutarla yeni kapanış denemesi gelecek).
import { accountKey } from '@restomenum/plugin-sdk';

/** Kapanışın düşme sebebi → personele/log'a yazılacak açıklama. Liste büyüyebilir (default'a düş). */
const ABORT_REASONS = {
  underpaid: 'tahsilat borcun ALTINDA kaldı — personel tamamlayıp yeniden kapatacak',
  overpaid: 'tahsilat borcu AŞTI — fazla tahsilat kabul edilmiyor',
  payment_without_order: 'ödeme var, kalem yok',
  total_repaired: 'total kalemlerle tutmuyordu; sunucu düzeltti → düzeltilmiş tutarla yeni kapanış gelecek',
};

/**
 * İptal sinyalini işler: fişi storno et + hesabı AÇIK say.
 * @param {object} envelope  doğrulanmış webhook zarfı
 * @param {{ log?: (m: string) => void }} [ctx]
 */
export async function handleCloseAborted(envelope, ctx = {}) {
  const data = envelope.data;
  const reason = data.abortReason;

  ctx.log?.(
    `${envelope.type}: ${accountKey(data)} sebep=${reason ?? 'bilinmiyor'} ` +
      `(${ABORT_REASONS[reason] ?? 'tanınmayan sebep → yine de İPTAL say'})`,
  );
  ctx.log?.(`  tutar=${data.total} ödenen=${data.paid} uuid=${data.uuid ?? '—'}`);

  // 1) KESTİĞİN FİŞİ STORNO ET — kapanış GERÇEKLEŞMEDİ, elinde karşılığı olmayan bir belge var.
  //    Tanımadığın bir abortReason gelse bile storno et: olay zaten "kapanış düştü" demektir.
  // await ledger.reverse(accountKey(data));   // anahtar: uuid (accountKey uuid önceliklidir)
  ctx.log?.('  → imzalanan fişi STORNO et (kapanış gerçekleşmedi)');

  // 2) DEFTERİNİ KAPATMA: satış hattı sürüyor (aynı sequenceScope, sequence artmadı) → hesabı AÇIK say.
  if (envelope.sequenceScope) ctx.log?.(`  hat=${envelope.sequenceScope} sıra=${envelope.sequence} (hat SÜRÜYOR)`);
  ctx.log?.('  → hesabı AÇIK say; düzeltilmiş yeni kapanış denemesini bekle');
}
