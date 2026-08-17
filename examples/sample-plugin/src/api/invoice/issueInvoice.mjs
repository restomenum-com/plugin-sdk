// POST /plugin-api/capabilities/invoice.issue/invoke — TÜKETİCİ tarafı: bağlı fatura sağlayıcısı
// üzerinden e-fatura/e-arşiv kes. Scope: capability:invoice.issue:consume.
// SDK: client.capabilities.invoke('invoice.issue', input) -> InvoiceIssueResult (tip otomatik daralır).
// Kurallar (platform sözleşmesi):
//   - to yalnız { customerId } OPAK referans — ham VKN/ad/adres YASAK; sağlayıcı customers:read ile çözer.
//   - amount.total KURUŞ (integer, ≤ Number.MAX_SAFE_INTEGER) — asla float; 14550 = ₺145,50.
//   - items opsiyonel (verilirse 1–100 kalem; unitPrice KURUŞ ≥0; description ≤200).
//   - idempotencyKey ZORUNLU — MÜKERRER kesim mali/yasal risk; timeout'ta AYNI key ile retry.
//   - Senkron yanıt yalnız accepted/issued/failed; NİHAİ GİB sonucu ASENKRON `invoice.status` event'iyle
//     gelir (issued→paid ileri; void/failed terminal) → tüketici o event'i webhook'ta işler (bkz. events/invoices/invoiceStatus.mjs).
//   - providerChanged (409): belirsiz sonuçtan (timeout) sonra tenant sağlayıcıyı değiştirdi → çift fatura
//     koruması, bu key ile retry engellendi; OTOMATİK retry etme, uzlaştır (yeni key ile yalnız kesilmediğinden eminsen).
import { CAPABILITY_ERRORS, capabilityErrorCode } from '@restomenum/plugin-sdk';

export async function issueInvoice(client, { customerId, totalKurus, currency = 'TRY', items, reference, idempotencyKey }) {
  try {
    const result = await client.capabilities.invoke('invoice.issue', {
      ...(customerId ? { to: { customerId } } : {}),
      amount: { total: totalKurus, currency },     // KURUŞ integer — 14550 = ₺145,50
      ...(items ? { items } : {}),                 // [{ description, quantity, unitPrice(KURUŞ) }]
      ...(reference ? { reference } : {}),         // opsiyonel dış referans (paket/sipariş no, ≤100)
      idempotencyKey,                              // ZORUNLU — örn. `packet-${packetId}-fatura`
    });
    // result: { requestId, status: 'accepted'|'issued'|'failed', providerMessageId?(fatura no), idempotentReplay? }
    if (result.status === 'failed') {
      console.warn(`fatura sağlayıcı reddi: ${result.error?.code} ${result.error?.message ?? ''}`);
    }
    return result;
  } catch (error) {
    if (error?.code === capabilityErrorCode('invoice.issue', CAPABILITY_ERRORS.noProvider)) {
      // 424: tenant fatura sağlayıcısı bağlamamış → butonu gizle, retry etme.
      return null;
    }
    if (error?.code === capabilityErrorCode('invoice.issue', CAPABILITY_ERRORS.providerChanged)) {
      // 409: belirsiz sonuçtan sonra sağlayıcı değişti — OTOMATİK retry etme, manuel uzlaştırma gerektir.
      console.warn('invoice.issue providerChanged (409) — çift fatura riskine karşı retry engellendi; uzlaştır.');
      return null;
    }
    throw error; // timeout/providerUnavailable → aynı idempotencyKey ile retry edilebilir (belirsiz sonuç)
  }
}
