// table.reopened — Kapanmış dine-in masa personel tarafından GERİ AÇILDI (canlı).
// Yanlış kapatma, ek sipariş ya da ödeme düzeltmesi.
//
// ⚠️ MALİ/MUHASEBE EKLENTİLERİ İÇİN KRİTİK: bu YENİ BİR SATIŞ DEĞİLDİR. Olay `table.created` olarak
// gelseydi kestiğin fişin üzerine İKİNCİ BİR FİŞ keserdin. DOĞRU DAVRANIŞ:
//   1. kapanışta oluşturduğun kaydı STORNO ET,
//   2. hesabı tekrar AÇIK say,
//   3. hesap yeniden kapandığında `table.closed` ile YENİ kayıt kes.
//
// ZİNCİR: data.reopenedFrom = { saleId, docNo, closedAt }. saleId KAPANIŞ KAYDININ kimliğidir →
// storno edeceğin kaydı bununla bul. ⏳ Artık kapanış olayının data.uuid'si ile eşleşir; kapanış
// gövdesindeki tableId ile DEĞİL (o alan masa slug'ı oldu — kırıcı düzeltme).
//   reopenedFrom null ise zincir çözülemedi: hesabı yeni bir açık hesap gibi ele al ama HİÇBİR
//   kapanmış kaydı storno ETME (hangisi olduğunu bilmiyorsun).
//
// ⚠️ KİMLİK UYARISI (masaya özgü): geri açılan masanın ADRESİ değişir ("Masa 5" → "Masa 5*") →
// data.tableId kapanıştakinden FARKLIDIR. Ama SATIŞ KİMLİĞİ (data.uuid) AYNI KALIR → kendi
// kopyanı uuid ile anahtarla (accountKey bunu yapar); kapanış kaydına bağ reopenedFrom ile kurulur.
// (Pakette tersi: packet.reopened'da kimlik KORUNUR.)
//
// occurredAt GERİ AÇILMA anıdır, orijinal siparişin oluşturulma zamanı DEĞİL.
//
// Önerilen scope: orders:read.
import { accountKey } from '@restomenum/plugin-sdk';

export async function onTableReopened(envelope, ctx = {}) {
  const data = envelope.data;
  const from = data.reopenedFrom;
  ctx.log?.(`table.reopened: ${data.tableId} (${data.tableName}) tutar=${data.total} ödenen=${data.paid}`);

  if (!from?.saleId) {
    // Zincir çözülemedi → storno YOK. Hesabı yeni bir açık hesap gibi izle.
    ctx.log?.('  ⚠️ reopenedFrom yok — hangi kapanışın geri alındığı bilinmiyor, STORNO ETME');
    // store.set(accountKey(data), data);
    return;
  }

  ctx.log?.(`  storno hedefi: saleId=${from.saleId} docNo=${from.docNo ?? '—'} closedAt=${from.closedAt ?? '—'}`);
  // 1) Kapanışta kestiğin kaydı storno et — anahtar reopenedFrom.saleId (data.tableId DEĞİL).
  // await ledger.reverse(from.saleId);
  // 2) Hesabı tekrar açık say. ⚠️ Anahtar DEĞİŞMEZ: accountKey uuid'yi kullanır, masanın
  //    yeniden adlandırılması (masa-904 → masa-904*) satışı ikiye BÖLMEZ.
  ctx.log?.(`  hesap yeniden açık: ${accountKey(data)} (storno edilen kapanış kaydı: ${from.saleId})`);
  // store.set(accountKey(data), data);
}
