// POST /plugin-api/capabilities/notify.staff/invoke — TÜKETİCİ tarafı: bağlı bildirim sağlayıcısı
// üzerinden personele bildirim gönder. Scope: capability:notify.staff:consume.
// SDK: client.capabilities.invoke('notify.staff', input) -> NotifyStaffResult (tip otomatik daralır).
// Kurallar (platform sözleşmesi):
//   - to yalnız { role } (broadcast) veya { userId } — ham personel PII (ad/email) TAŞINMAZ; sağlayıcı users:read ile çözer.
//   - idempotencyKey ZORUNLU (çift bildirim koruması — aynı key aynı requestId).
//   - notify.staff FIRE-AND-FORGET: asenkron durum event'i YOK; sonuç senkron döner (accepted/sent/failed).
//   - Sağlayıcı bağlı değilse ApiError('plugin.notify.noProvider', 424) → özelliği zarifçe gizle (retry etme).
export async function notifyStaff(client, target, title, body, idempotencyKey) {
  try {
    const result = await client.capabilities.invoke('notify.staff', {
      to: target,                    // { role: 'manager' } | { role: 'staff' } | { userId: 'u_…' }
      title,                         // zorunlu, ≤200
      ...(body ? { body } : {}),     // opsiyonel, ≤1000
      idempotencyKey,                // ZORUNLU — örn. `gunsonu-${gun}-hazir` (iş-anlamlı + deterministik)
    });
    // result: { requestId, status: 'accepted'|'sent'|'failed', providerMessageId?, idempotentReplay? }
    if (result.status === 'failed') {
      console.warn(`bildirim sağlayıcı reddi: ${result.error?.code} ${result.error?.message ?? ''}`);
    }
    return result;
  } catch (error) {
    if (error?.code === 'plugin.notify.noProvider') {
      // Tenant bildirim sağlayıcısı bağlamamış → özelliği devre dışı göster, hata sayma.
      return null;
    }
    throw error; // timeout/providerUnavailable → aynı idempotencyKey ile retry edilebilir
  }
}
