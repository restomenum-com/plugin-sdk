// packet.closed — Paket kapatıldı. Paket teslim edilip finansal kapanış oldu.
// envelope.id = packetclosed_<serverId><packetId> (deterministik → dedup'ta kullanışlı).
// envelope.data (gerçek): { packetId, docNo, channel("PACKET"…), entegrasyon(string kanal kodu), status("Delivered"…), note?, paymentNote?, total, paid, totalDiscount, orders[], customer?(PII) }
// SATIR KİMLİĞİ + KORELASYON ALANLARI:
//   satış düzeyi: type = 'dine_in'|'takeaway'|'delivery' | null ("bilinmiyor"; bir biçime DÜŞÜRÜLMEZ)
//   orders[]:  lineId (= id; HER satırda dolu) · productId (katalog ürün kimliği; yoksa null) · metadata (yoksa null)
//   payments[]: lineId (KALICI satır kimliği; yoksa null — payments[].id'ye FALLBACK YOK) · metadata
//   metadata = YAZAR DAMGALI [{ key, value, by }] DİZİSİ (düz map DEĞİL) → kendi öğelerini `by` ile AYIKLA.
//   Görünürlük: orders:read YETERLİ, müşteri-PII rızası GEREKMEZ ve alan push gövdesinden SİLİNMEZ.
// Önerilen scope: orders:read.
export async function onPacketClosed(envelope, ctx = {}) {
  const data = envelope.data;
  ctx.log?.(`packet.closed: ${data.packetId} durum=${data.status ?? '—'} ödenen=${data.paid}/${data.total}`);
  // channel = kanal sınıfı ("PACKET"…); entegrasyon = kaynak kanal kodu. status kapanışta dolu gelir.
  ctx.log?.(`  kanal=${data.channel} entegrasyon=${data.entegrasyon} kalem=${data.orders?.length ?? 0}`);
  // Müşteri PII'si customers:read + consent ile dolu gelir; yoksa alanlar undefined/null olabilir (id/region kalır).
  if (data.customer) ctx.log?.(`  müşteri: ${data.customer.name ?? '—'} ${data.customer.phone ?? ''}`);
  // Kapanış nihaidir → muhasebe/raporlamayı burada işle; dedup envelope.id ile (kapanış tekrar teslim edilebilir).
}
