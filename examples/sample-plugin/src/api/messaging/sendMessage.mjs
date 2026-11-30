// POST /plugin-api/messaging/send — TÜKETİCİ tarafı: bağlı sağlayıcı üzerinden mesaj isteği.
// Scope: messaging:send. SDK: client.messaging.send(input) -> { requestId, status, providerMessageId? }
// Kurallar (platform sözleşmesi):
//   - to TİPLİ BİRLİK (opak referans; ham telefon/e-posta 400 rawPiiForbidden). Telefonu SAĞLAYICI çözer:
//       { customerId } → Cari/CRM müşteri  |  { packetId } → paket/teslimat müşterisi (walk-in dahil)
//     Örn. teslimat siparişine SMS: sendMessage(client, { packetId }, …); kayıtlı müşteri: { customerId }.
//   - idempotencyKey ZORUNLU; timeout'ta AYNI key ile retry (çift mesaj koruması — aynı key
//     başarılı sonucu yeniden döndürür, sağlayıcı ikinci kez ÇAĞRILMAZ: idempotentReplay:true).
//   - status "accepted" teslim DEĞİLDİR (accepted ≠ delivered).
//   - Sağlayıcı bağlı değilse ApiError('plugin.messaging.noProvider', 424) → özelliği zarifçe gizle.
//   - ŞABLON: `text` serbest metindir; WhatsApp'ta işletme-başlatımlı mesaj 24 saatlik hizmet penceresi
//     dışında genellikle ONAYLI ŞABLON ister → o senaryoda `template` kullan (aşağıdaki sendTemplate).
import { messageTemplateFields } from '@restomenum/plugin-sdk';

export async function sendMessage(client, to, text, idempotencyKey) {
  try {
    const result = await client.messaging.send({
      to,                         // { customerId: 'c_…' } | { packetId: 'p_…' }
      text,                       // serbest metin (≤1600) — şablon için sendTemplate'e bak
      idempotencyKey,             // örn. `rez-42-hatirlatma-1` — iş-anlamlı ve deterministik seç
    });
    // result: { requestId, status: 'accepted'|'sent'|'failed', providerMessageId?, error?, idempotentReplay? }
    if (result.status === 'failed') {
      console.warn(`mesaj sağlayıcı reddi: ${result.error?.code} ${result.error?.message ?? ''}`);
    }
    return result;
  } catch (error) {
    if (error?.code === 'plugin.messaging.noProvider') {
      // Tenant mesaj sağlayıcısı bağlamamış → özelliği devre dışı göster, hata sayma.
      return null;
    }
    throw error; // timeout/providerUnavailable → aynı idempotencyKey ile retry edilebilir
  }
}

/**
 * ŞABLONLU gönderim — PLATFORM SÖZLÜĞÜNDEN bir id ile (taşınabilir).
 *
 * Neden şablon: WhatsApp gibi kanallar işletme-başlatımlı mesajda ÖNCEDEN ONAYLI şablon ister;
 * 24 saatlik hizmet penceresi kapalıyken serbest `text` sağlayıcı tarafından reddedilebilir.
 *
 * Neden PLATFORM sözlüğü: `id`'yi sağlayıcıya özgü seçersen (ör. 'rez-onay'), tenant sağlayıcı
 * değiştirdiğinde `invalid_template` ile kırılırsın. Sözlük id'lerini sağlayıcı KENDİ kanal-onaylı
 * şablonuna eşler → tenant sağlayıcı değiştirse de bu kod değişmez.
 *
 * Geçerli id'ler + beklenen params: SDK `MESSAGE_TEMPLATES` / `messageTemplateFields(id)`.
 * Relay kuralı: sağlayıcı şablon beyan ettiyse, beyanında olmayan sözlük id'si 400 `plugin.messaging.templateUnsupported` alır; sağlayıcı çağrılmaz.
 * Beyan yoksa ya da id sözlük dışıysa istek geçer.
 *
 * @example sendTemplate(client, { customerId }, 'order.on_way', { customerName: 'Ada', etaMinutes: 15 }, 'tr', key)
 */
export async function sendTemplate(client, to, templateId, params, language, idempotencyKey) {
  const missing = messageTemplateFields(templateId).filter((f) => params?.[f] === undefined);
  if (missing.length) throw new Error(`${templateId} için eksik parametre: ${missing.join(', ')}`);

  return client.messaging.send({
    to,
    // language ops. — verilmezse sağlayıcı tenant dilini kullanır. Şablonlar kanal tarafında DİL
    // BAZINDA onaylandığından çok dilli tenant'ta açıkça ver (dili koda SABİTLEME).
    template: { id: templateId, ...(language ? { language } : {}), params },
    idempotencyKey,
  });
}
