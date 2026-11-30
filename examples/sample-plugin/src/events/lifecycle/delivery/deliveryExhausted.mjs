// delivery.exhausted — bir teslim 20 denemenin (en çok 24 saat) hiçbirinde 2xx almadı; teslim dead, artık yeniden gönderilmez.
// envelope.data: { deliveryId, eventType, eventId, attempts, responseCode, exhaustedAt, hint }.
// eventId ve responseCode null olabilir (responseCode: ağ hatası / zaman aşımı). Kurulum başına saatte en çok bir kez gelir.
// Alanları SDK doğrular (4.1.0+); bozuk gövde → readPayload kayda yazar, işlenmez.
import { parseDeliveryExhaustedPayload } from '@restomenum/plugin-sdk';
import { readPayload } from '../../../lib/readPayload.mjs';

export async function onDeliveryExhausted(envelope, ctx = {}) {
  const data = readPayload(parseDeliveryExhaustedPayload, envelope, ctx);
  if (data === undefined) return;
  const { deliveryId, eventType, eventId, attempts, responseCode, hint } = data;
  ctx.log?.(`delivery.exhausted: tenant=${envelope.tenantId} teslim=${deliveryId} tip=${eventType} olay=${eventId ?? '-'} deneme=${attempts} kod=${responseCode ?? 'ağ hatası'} — ${hint}`);
  // Aksiyon: nedeni bul. Kalıcı işleme hatasında 2xx dönüp hatayı kendi panelinde göster; yalnız geçici hatada 2xx dışı dön.
  // Neden giderilince portal teslim kayıtlarından yeniden gönder (o saatteki diğer dead satırlarını da kontrol et).
}
