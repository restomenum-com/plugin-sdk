// GET /plugin-api/tables/get?id={tableId} — Tek masanın DOLU detayı (satırlar, tutar, müşteri). Scope: orders:read.
// SDK: client.tables.get(tableId) -> Table (kimlik AYRI: tableId/tableName/desing — packetId DEĞİL; yalnız orders[]+totaller packets ile ortak).
// Yanıt (gerçek, SDK Table modeli): { tableId, tableName, desing, location, personCount, total, paid, totalDiscount,
//   orders[]{ id, lineId, productId, title, quantity, options[]{ id, title, price }, extraDecimal, discountDecimal, note, lineTotalDecimal, vatRate, metadata, amounts? },
//   payments[]{ methodId, title, amount, cash, isDiscount }, customer?(dine-in'de genelde yok) }.
// payments[] = ödeme kırılımı; packets/get ile birebir aynı satır. Nakit ayrımı `cash` bayrağından okunur
// (methodId METNİNDEN çıkarma); isDiscount:true satırı indirimdir ama listede kalır → sum(amount) === paid.
// SATIR KİMLİĞİ + KORELASYON ALANLARI:
//   satış düzeyi: type — MASA hesabında DAİMA "dine_in" (türetilir; tables/create bu alanı ALMAZ)
//   orders[]:  lineId (= id; HER satırda dolu) · productId (katalog ürün kimliği; yoksa null) · metadata
//              → satır alanları packets/get ile BİREBİR AYNI
//   payments[]: lineId (KALICI satır kimliği; null YALNIZ burada olabilir — payments[].id'ye FALLBACK YOK) · metadata
//   metadata OKUMADA YAZAR DAMGALI DİZİDİR: [{ key, value, by }] (hiç yazılmadıysa null) → kendi
//   öğelerini `by` ile AYIKLA. orders:read YETERLİ, müşteri-PII rızası GEREKMEZ.
// NOT: tableId URL-encoded olabilir (Türkçe karakter); SDK encodeURIComponent uygular → ham id'yi ver, tekrar encode etme.
export async function getTable(client, tableId) {
  const table = await client.tables.get(tableId);
  // Kanonik kimlik alanı 'tableId' (id DEĞİL). customer alanı PII consent kuralına tabidir (customers:read).
  return table;
}
