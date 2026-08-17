// invoice.status — KESTİRDİĞİN faturanın asenkron durum raporu. YALNIZ sana teslim edilir
// (istek sahibi kurulum; broadcast yok). Abonelik: manifest events[] + events:subscribe scope.
// data: { requestId, status: 'issued'|'paid'|'void'|'failed', providerMessageId?, error? }
// requestId, client.capabilities.invoke('invoice.issue', …) dönüşündeki requestId ile eşleşir — kendi kayıtlarında eşle.
//
// İKİ SÖZLEŞME KURALI:
//  1) At-least-once: platform çift POST gönderebilir → zarf.id ile DEDUPE et (webhookRoute zaten
//     seenEventStore ile yapıyor; kendi kalıcı deponda da uygula).
//  2) Monotonik: issued→paid yalnız İLERİ gider; void/failed TERMİNAL (sonrasında durum değişmez).
//     Kaydı FORWARD-ONLY upsert et — geriye gitme (aşağıdaki rank guard).
const STATUS_RANK = { void: -1, failed: -1, issued: 1, paid: 2 };

export async function onInvoiceStatus(envelope, ctx) {
  const { requestId, status, providerMessageId, error } = envelope.data;

  // FORWARD-ONLY: bu istek için kaydettiğin son durumdan geri gitme (terminal durumu ezme).
  // Gerçekte: const prev = await store.getStatus(requestId); if (rank(status) <= rank(prev)) return;
  if (status === 'failed' || status === 'void') {
    // Terminal durum: kesim başarısız (failed) ya da fatura iptal (void). error.code sağlayıcı-tanımlı.
    // GÜVENLİK: error.message SAĞLAYICI-KONTROLLÜ serbest metindir → UI'da text olarak bas (HTML/XSS yok),
    // güvenme, loga PII sızdırma. React/escape zaten metinler; ham innerHTML kullanma.
    console.log(`✗ fatura terminal durum: request=${requestId} → ${status} code=${error?.code ?? 'unknown'}`);
    return;
  }
  void STATUS_RANK; // örnekte gösterim; gerçek store karşılaştırmasında kullan
  // issued → fatura kesildi (providerMessageId = sağlayıcının fatura no'su) · paid → tahsil edildi.
  console.log(`✓ fatura durumu: request=${requestId} → ${status}${providerMessageId ? ` (${providerMessageId})` : ''}`);
}
