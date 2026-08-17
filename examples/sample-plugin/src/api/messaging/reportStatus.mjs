// POST /plugin-api/messaging/status — SAĞLAYICI tarafı: teslim durumu raporu (DLR).
// Scope: messaging:provide. SDK: client.messaging.reportStatus(report) -> { recorded, dispatched, eventId? }
// Kurallar (platform sözleşmesi):
//   - requestId: capability isteğinde aldığın req_… kimliği (kendi ürettiğin id DEĞİL).
//   - Yalnız KENDİ işlediğin istekleri raporlayabilirsin (istek-anı sağlayıcı damgası; başkasınınki 404).
//   - Aynı (requestId, status) tekrarı güvenli — upstream DLR webhook'un çift gelirse tekrar çağır
//     (platform en-az-bir-kez teslim eder; tüketici zarf.id ile dedupe eder, çift POST'u tolere eder).
//   - dispatched:false = rapor kayıtlı ama tüketiciye event gitmedi (kaldırılmış/abone değil/askıda) — hata değil.
export async function reportStatus(client, requestId, status, providerMessageId) {
  const result = await client.messaging.reportStatus({
    requestId,
    status, // 'sent' | 'delivered' | 'read' | 'failed' (failed ise error: {code, message?} ekle)
    ...(providerMessageId ? { providerMessageId } : {}),
  });
  // result: { recorded: true, dispatched: boolean, eventId? }
  return result;
}
