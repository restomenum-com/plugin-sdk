// messaging.message.status — GÖNDERDİĞİN mesajın teslim durumu (DLR). YALNIZ sana teslim edilir
// (istek sahibi kurulum; broadcast yok). Abonelik: manifest events[] + events:subscribe scope.
// data: { requestId, status: 'sent'|'delivered'|'read'|'failed', providerMessageId?, error? }
// requestId, client.messaging.send() dönüşündeki requestId ile eşleşir — kendi kayıtlarında eşle.
//
// İKİ SÖZLEŞME KURALI:
//  1) At-least-once: platform çift POST gönderebilir → zarf.id ile DEDUPE et (webhookRoute zaten
//     seenEventStore ile yapıyor; kendi kalıcı deponda da uygula).
//  2) Sırasız gelebilir: durumlar upstream'de out-of-order olabilir (geç 'sent', 'delivered'dan sonra).
//     Kaydı FORWARD-ONLY upsert et — geriye gitme (aşağıdaki rank guard).
const STATUS_RANK = { failed: -1, sent: 1, delivered: 2, read: 3 };

export async function onMessagingMessageStatus(envelope, ctx) {
  const { requestId, status, providerMessageId, error } = envelope.data;

  // FORWARD-ONLY: bu istek için kaydettiğin son durumdan geri gitme (sırasız DLR koruması).
  // Gerçekte: const prev = await store.getStatus(requestId); if (rank(status) <= rank(prev)) return;
  if (status === 'failed') {
    // Teslim edilemedi: alternatif kanal dene / kullanıcıya bildir. error.code sağlayıcı-tanımlı.
    // GÜVENLİK: error.message SAĞLAYICI-KONTROLLÜ serbest metindir → UI'da text olarak bas (HTML/XSS yok),
    // güvenme, loga PII sızdırma. React/escape zaten metinler; ham innerHTML kullanma.
    console.log(`✗ mesaj teslim edilemedi: request=${requestId} code=${error?.code ?? 'unknown'}`);
    return;
  }
  void STATUS_RANK; // örnekte gösterim; gerçek store karşılaştırmasında kullan
  // sent → carrier'a verildi · delivered → alıcıya ulaştı · read → okundu (WhatsApp).
  console.log(`✓ mesaj durumu: request=${requestId} → ${status}${providerMessageId ? ` (${providerMessageId})` : ''}`);
}
