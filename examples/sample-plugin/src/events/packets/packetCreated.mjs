// packet.created — Paket oluşturuldu. Yeni teslimat/paket siparişi düştü.
// envelope.data (gerçek): { packetId, docNo, orderCode?, total, paid, totalDiscount, paymentNote?, isScheduled?, scheduledDate?, note?, entegrasyon(string kanal kodu: packet|yemeksepeti|getir|trendyol…), orders[], payments[], customer?(PII), callbackUrls?(packets:status: pickup/delivered/cancel) }
// payments[] = ödeme kırılımı { methodId, title, amount, cash, isDiscount } — packets/get ile birebir aynı satır
// (nakit ayrımı `cash` bayrağından; isDiscount:true indirimdir, listede kalır → sum(amount) === paid).
// SATIR KİMLİĞİ + KORELASYON ALANLARI:
//   satış düzeyi: type = 'dine_in'|'takeaway'|'delivery' | null ("bilinmiyor"; bir biçime DÜŞÜRÜLMEZ)
//   orders[]:  lineId (= id; HER satırda dolu) · productId (katalog ürün kimliği; yoksa null) · metadata (yoksa null)
//   payments[]: lineId (KALICI satır kimliği; yoksa null — payments[].id'ye FALLBACK YOK) · metadata
//   metadata = YAZAR DAMGALI [{ key, value, by }] DİZİSİ (düz map DEĞİL) → kendi öğelerini `by` ile AYIKLA.
//   Görünürlük: orders:read YETERLİ, müşteri-PII rızası GEREKMEZ ve alan push gövdesinden SİLİNMEZ.
// Önerilen scope: orders:read.
export async function onPacketCreated(envelope, ctx = {}) {
  const data = envelope.data;
  ctx.log?.(`packet.created: ${data.packetId} kanal=${data.entegrasyon} tutar=${data.total} ürün=${data.orders?.length ?? 0}`);
  // entegrasyon STRING kanal kodudur (obje değil); orderCode yalnız entegrasyon siparişlerinde gelir.
  if (data.orderCode) ctx.log?.(`  platform sipariş kodu: ${data.orderCode}`);
  // İleri tarihli teslim: scheduledDate epoch ms (yalnız isScheduled:true ile dolu).
  if (data.isScheduled) ctx.log?.(`  ileri tarihli teslim: ${data.scheduledDate}`);
  // Müşteri PII'si customers:read + consent ile dolu gelir; yoksa name/phone/address undefined olabilir (region/id kalır).
  if (data.customer) ctx.log?.(`  müşteri: ${data.customer.name ?? '—'} ${data.customer.phone ?? ''}`);
  // callbackUrls yalnız packets:status scope'u ile eklenir → teslim/iptal statüsünü bunlarla setlersin.
  // (opsiyonel) en güncel/dolu paketi Callback API'den çek: const fresh = await ctx.client?.packets.get(data.packetId);
  // Kuryeye/dış sisteme ilet… (idempotency webhookRoute'ta envelope.id ile sağlanır).
}
