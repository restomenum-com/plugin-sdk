// table.deleted — Masa hesabı KAPANMADAN başka bir hesaba DEVREDİLDİ ve dokümanı kaldırıldı (canlı).
//
// Neden ayrı bir tip: `table.updated` göndermek "hâlâ açık ve boş" demek olurdu; `table.closed`
// göndermek "satış kapandı" demek — ikincisi taşınan hesabı satış sayıp CİROYU ÇİFTLER.
//
// envelope.data: `table.updated` ile AYNI kanonik şekil (kaldırılmadan önceki SON HÂL) +
//   deleteReason: "merged" | "moved_to_table" | "moved_to_account"
//   movedTo: { type: "table"|"packet"|"customer", id } | null
//
// ⚠️ Alan adı `reason` DEĞİL, `deleteReason`: gizlilik kırpması `reason` anahtarını serbest metin
// sayıp HER DERİNLİKTE siler (cancels[].reason için doğru davranış). Aynı adı taşısaydı bu whitelist
// değeri PII rızası olmayan tüketicilerde SESSİZCE DÜŞERDİ.
//
// KISMİ DEVİRDE BU OLAY ATILMAZ: satırların bir kısmı kalıyorsa hesap durur →
// table.updated (changed:"order_moved") gelir.
//
// Önerilen scope: orders:read.
import { accountKey, DELETE_REASON_TARGETS } from '@restomenum/plugin-sdk';

export async function onTableDeleted(envelope, ctx = {}) {
  const data = envelope.data;
  ctx.log?.(
    `table.deleted: ${data.tableId} (${data.tableName}) sebep=${data.deleteReason ?? '—'} ` +
      `satır=${data.orders?.length ?? 0} tutar=${data.total}`,
  );

  if (!data.movedTo) {
    // Hedef çözülemedi → kaydı KAPAT ama satırları bir yere BAĞLAMA.
    ctx.log?.('  ⚠️ movedTo yok — hedef bilinmiyor: kaydı kapat, satırları bağlama');
    // store.delete(accountKey(data));
    return;
  }

  ctx.log?.(`  → devredildi: ${data.movedTo.type}/${data.movedTo.id}`);
  // Beklenen hedef türünü sözleşmeden doğrula (tanınmayan sebepte kontrolü atla — ileri uyum).
  const expected = DELETE_REASON_TARGETS[data.deleteReason];
  if (expected && !expected.includes(data.movedTo.type)) {
    ctx.log?.(`  ⚠️ beklenmeyen hedef türü (${data.deleteReason} → ${expected.join('|')} bekleniyordu)`);
  }

  // Veri KAYBOLMADI, SAHİP DEĞİŞTİ: kendi kaydını kapat ve satırları hedef hesaba bağla.
  // await ledger.transfer(accountKey(data), data.movedTo);
  ctx.log?.(`  kapanan anahtar: ${accountKey(data)}`);
}
