// POST /plugin-api/packets/update — Paketin sınırlı alanlarını güncelle (allowlist). Scope: orders:write.
// SDK: client.packets.update(body) -> { packetId, updated[] }
// Gövde (gerçek, bkz. docs/api/packets-update):
//   { packetId(ZORUNLU), status?(none|Approved|Ready|OnDelivery|Delivered|Rejected — yalnız LABEL),
//     type?('dine_in'|'takeaway'|'delivery'), note?(""→temizler), paymentNote?,
//     customer?:{ address?, phone? }(KISMİ) }
//   `type` = satışın TÜKETİM BİÇİMİ; müşteri fikir değiştirirse burada düzeltilir ve değişim
//   eski→yeni değerle LOGLANIR. (tables/create bu alanı ALMAZ — masa zaten dine_in.)
//   ⚠️ total/paid/orders/payments bu uçla DEĞİŞMEZ (satırlar için add-lines / set-line-quantity / remove-lines, ödemeler için update-payments kullan). Tanımsız alan → success:false.
export async function updatePacket(client, body) {
  const result = await client.packets.update(body);
  // status yalnız etiket yazar (yaşam döngüsü tetiklemez); Delivered finansal kapanış DEĞİL. updated[] = gerçekten değişen alanlar.
  return result;
}
