// POST /plugin-api/payments/status — Ödeme terminali SAĞLAYICISI tahsilat sonucunu/ilerlemesini bildirir.
// SDK: client.payments.status(body) -> { recorded, state }
// Scope: capability:payment.terminal:provide (bu uç YALNIZ sağlayıcıya açık).
// Gövde: { paymentId(ZORUNLU, komuttan gelir), status(ZORUNLU, KÜÇÜK HARF), payload? }
//   status sözlüğü (GÖNDERDİĞİN, küçük harf): sent_to_terminal · processing · approved · declined ·
//     cancelled · reversed
// ⚠️ DÖNEN state AYRI ve BÜYÜK HARF sözlüktür (deneme/attempt durumu, daha geniş):
//     DISPATCHING · ACCEPTED · SENT_TO_TERMINAL · PROCESSING · APPROVED · DECLINED · CANCELLED ·
//     REVERSED · UNKNOWN · EXPIRED · REJECTED · FAILED · UNRESOLVED
//    Yani status:"approved" gönderir, state:"APPROVED" alırsın. if (state === 'approved') yazan
//    kod HİÇBİR ZAMAN eşleşmez ve sessizce yanlış çalışır.
// ⚠️ approved ve reversed'da payload.approvedAmountMinor ZORUNLUDUR: onaylanan tutar istenenden RUTİN
//    olarak farklı olur (bahşiş, kısmi onay) ve tutarsız bir onaydan ödeme satırı YAZILAMAZ.
//    İstenen tutarı aşarsa 409 amountExceedsRequested.
// ⚠️ UÇ ADRESİNİ KODA GÖMME: komut gövdesindeki payload.callbackUrls.status'tan oku. Gömersen
//    sandbox kurulumunun sonucunu production'a (ya da tersine) gönderme riskini kendin yaratırsın.
// ⚠️ Jenerik /plugin-api/capabilities/payment.terminal/status 404 DÖNER ve bu KASITLIDIR: o yol
//    sağlayıcıyı 25 sn sonra yeniden çağırır — ödemede karşılığı karttan İKİNCİ ÇEKİM.
// Hatalar: 403 plugin.scope.denied · 404 (bilinmeyen paymentId ya da YABANCI sağlayıcı) ·
//   409 amountExceedsRequested · 409 conflictingResult. Kova cap:payment.terminal, 600/dk.
export async function reportPaymentStatus(client, body) {
  const result = await client.payments.status(body);
  // ⚠️ recorded:false HATA DEĞİLDİR — bayat/sırasız event (ör. approved'dan sonra gelen processing);
  //    nedeni result.reason'da gelir (gözlenen: "stale"). İstek işlendi, durum İLERLETİLMEDİ.
  //    TEKRAR GÖNDERME: durumu değiştirmez, yalnız kota harcar. Bu durumda result.state olayın
  //    uygulanmasından ÖNCEKİ (hâlâ geçerli) durumdur → gerçek durumu oradan öğren.
  if (!result.recorded) {
    console.warn(`ödeme durumu ilerletilmedi (${result.reason ?? 'bilinmiyor'}): state=${result.state} — retry YOK`);
  }
  return result;
}
