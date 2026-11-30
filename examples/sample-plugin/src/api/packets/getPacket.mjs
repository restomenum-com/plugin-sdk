// GET /plugin-api/packets/get — Paket detayı (dolu order). Scope: orders:read.
// SDK: client.packets.get(packetId) -> Packet
// Yanıt (gerçek, SDK Packet modeli): { packetId, docNo, entegrasyon(string kanal kodu), total, paid, totalDiscount, paymentNote?, orders[], payments[], customer?(PII), orderCode?/isScheduled?/scheduledDate?/note?(durumsal) }
// payments[] = ödeme kırılımı { methodId, title, amount, cash, isDiscount } — tables/get + packet.created ile birebir aynı satır.
// SATIR KİMLİĞİ + KORELASYON ALANLARI:
//   satış düzeyi: type = 'dine_in'|'takeaway'|'delivery' | null ("bilinmiyor"; sessizce bir biçime DÜŞÜRÜLMEZ)
//   orders[]:  lineId (= id, yazma/okuma simetrisi; HER satırda dolu) · productId (katalog ürün kimliği; yoksa null) · metadata
//              → satır alanları tables/get ile BİREBİR AYNI
//   payments[]: lineId (KALICI satır kimliği; null YALNIZ burada olabilir) · metadata
//   metadata OKUMADA YAZAR DAMGALI DİZİDİR: [{ key, value, by }] (hiç yazılmadıysa null). Aynı satıra
//   yazan TÜM eklentilerin öğelerini taşır → KENDİ öğelerini `by` ile AYIKLA (ilk eşleşen anahtarı
//   almak başka eklentinin verisini okumandır). orders:read YETERLİ, müşteri-PII rızası GEREKMEZ.
//   ⚠️ payments[].id'ye FALLBACK YAPMA: o alan ödeme YÖNTEMİ id'si de olabildiği için iki farklı
//      satırı aynı kimlikle gösterirdi — kimlik uydurmak yerine "bilinmiyor" denir.
export async function getPacket(client, packetId) {
  const packet = await client.packets.get(packetId);
  // Kanonik kimlik alanı 'packetId' (id DEĞİL). entegrasyon STRING kod ('packet'|'yemeksepeti'…), obje değil.
  // Müşteri PII'si customers:read + consent kuralına tabidir; orderCode/isScheduled vb. opsiyonel → eksikliğe dayanıklı oku.
  // Nakit/nakit-dışı ayrımı payments[].cash bayrağından okunur (methodId/title METNİNDEN çıkarma);
  // isDiscount:true satırları indirimdir (tahsilat değil) ama listede kalır → sum(amount) === paid.
  return packet;
}
