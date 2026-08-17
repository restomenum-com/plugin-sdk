// SAĞLAYICI tarafı — TEK RESOLVER: capability isteğinde gelen OPAK `to` referansını telefona çöz.
// SDK: resolveRecipientPhone(client, to) → kaynağa göre dispatch (customerId→customers.get, packetId→packets.get).
// "Telefon rehberi" saklamayız (sektör standardı): telefon kaynağında kalır, gönderim anında çözülür.
//
// SCOPE/CONSENT (telefon dolu gelsin diye sağlayıcının manifest'i + tenant onayı):
//   - { customerId } → customers:read + tenant PII consent
//   - { packetId }   → orders:read (packets.get) + customers:read (gömülü müşteri PII'si) + tenant PII consent
// Yetki/consent yoksa telefon kırpılır → resolveRecipientPhone `null` döner (mesaj gönderme, zarifçe atla).
import { resolveRecipientPhone } from '@restomenum/plugin-sdk';

export async function resolvePhone(client, to) {
  const phone = await resolveRecipientPhone(client, to);
  // phone === null → sağlayıcının PII yetkisi/consent'i yok VEYA müşteride telefon yok.
  // Gerçek sağlayıcı burada WhatsApp/SMS upstream'ine (Meta/Twilio) bu telefonla gönderir.
  return phone;
}
