// table.closed — Masa kapatıldı. Adisyon ödenip masa kapanınca düşer; final hesap snapshot'ı gelir.
// envelope.id = tableclosed_<serverId><saleId> (deterministik → retry'da dedup için kullan).
// envelope.data (gerçek): { tableId, tableName, docNo, desing(bölüm), location, personCount,
//   orders[], total, paid, totalDiscount, status(çoğu kapanışta null), channel("TABLE") }.
// KIRICI: data.tableId artık MASA SLUG'ıdır (masa-901) — önce kapanış kaydının doküman kimliğiydi.
//   Böylece table.updated → table.closed → table.reopened AYNI tableId ile gruplanır. Kapanış
//   KAYDINA erişmek için data.uuid kullan (closedTables/{uuid}); uuid'si olmayan eski satışlarda o bağ
//   tamamen kapanır. ℹ️ Paket kanalı DEĞİŞMEDİ: packet.closed hâlâ kapanış kaydının kimliğini taşır.
// orders[] = kanonik satır şekli { id, title, quantity, options[]{ id, title, price }, extra?, discount?, note?, lineTotalDecimal }.
// SATIR KİMLİĞİ + KORELASYON ALANLARI: orders[].lineId (= id; HER satırda dolu) · orders[].productId ·
//   orders[].metadata · satış düzeyi type — MASA'da DAİMA "dine_in" (türetilir).
//   metadata = YAZAR DAMGALI [{ key, value, by }] DİZİSİ (hiç yazılmadıysa null) → kendi öğelerini `by`
//   ile AYIKLA. orders:read YETERLİ, müşteri-PII rızası GEREKMEZ.
// Önerilen scope: orders:read.
export async function onTableClosed(envelope, ctx = {}) {
  const data = envelope.data;
  ctx.log?.(`table.closed: ${data.tableId} (${data.tableName}) kanal=${data.channel} tutar=${data.total} ödenen=${data.paid}`);
  ctx.log?.(`  satır=${data.orders?.length ?? 0} indirim=${data.totalDiscount} durum=${data.status ?? '—'}`);
  // Defter anahtarı: kapanış KAYDI data.uuid'dir (tableId artık konum slug'ı, satış kimliği DEĞİL).
  // await ledger.close(data.uuid ?? data.tableId);
  // Kapanan masa Restomenum'da silinir → tables/get artık 404 döner; final veriyi BU envelope'tan al (tekrar çekme).
  // Muhasebe/Z-raporu/satış senkronuna yaz… (idempotency webhookRoute'ta envelope.id ile sağlanır).
}
