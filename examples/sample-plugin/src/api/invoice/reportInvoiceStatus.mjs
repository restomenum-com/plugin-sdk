// POST /plugin-api/capabilities/invoice.issue/status — SAĞLAYICI tarafı: nihai GİB sonucunu ASENKRON raporla.
// Scope: capability:invoice.issue:provide. SDK: client.capabilities.reportStatus('invoice.issue', report)
//   -> { recorded, dispatched, eventId? }. Platform yalnız istek sahibi tüketiciye hedefli invoice.status event'i teslim eder.
// Kurallar (platform sözleşmesi):
//   - requestId: capability isteğinde aldığın req_… kimliği (kendi fatura no'n DEĞİL — o providerMessageId).
//   - status: 'issued' | 'paid' | 'void' | 'failed' — MONOTON: issued→paid yalnız ileri; void/failed terminal.
//     (Gerileyen/aynı-durum gerileme event'i platformda bastırılır; ledger ile tutarlı.)
//   - Yalnız KENDİ işlediğin isteği raporlayabilirsin (istek-anı sağlayıcı damgası; başkasınınki 404).
//   - Aynı (requestId, status) tekrarı güvenli (en-az-bir-kez; tüketici zarf.id ile dedupe eder).
//   - dispatched:false = kayıtlı ama tüketiciye event gitmedi (kaldırılmış/abone değil/askıda) — hata değil.
export async function reportInvoiceStatus(client, requestId, status, providerMessageId, error) {
  const result = await client.capabilities.reportStatus('invoice.issue', {
    requestId,
    status, // 'issued' | 'paid' | 'void' | 'failed'
    ...(providerMessageId ? { providerMessageId } : {}), // fatura no/UUID
    ...(status === 'failed' && error ? { error } : {}),  // { code, message? }
  });
  // result: { recorded: true, dispatched: boolean, eventId? }
  return result;
}
