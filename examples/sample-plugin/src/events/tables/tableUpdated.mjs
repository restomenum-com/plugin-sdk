// table.updated — Açık dine-in masa hesabında kalem veya ödeme değişti.
//
// ⚠️ SATIR DÜZEYİNDE AYRI OLAY YOKTUR: kalem ekleme/düzenleme/iptal, satır indirimi, kuver değişikliği,
// ödeme alma ve iptali, masa taşıma/bölme ve ÖKC senkronu HEPSİ bu tek olayla bildirilir.
//
// envelope.actor (zarfta — data'nın DIŞINDA): { type: "staff"|"plugin"|"system", userId?, role?, pluginId? }.
//   OPSİYONELDİR: alan yoksa kaynak BİLİNMİYORDUR → "personel" VARSAYMA.
//   ⚠️ GÜVEN: pluginId DOĞRULANMIŞ; userId/role DOĞRULANMAZ (kasada PIN ile seçilir) → denetim izi
//   olarak yaz, YETKİ KARARINDA KULLANMA. ⚠️ envelope.origin (deviceId) SÖZLEŞMEDEN ÇIKTI — platform
//   GÖNDERMİYOR (eski sürümlerde "mali atıfta bunu tercih et" yazıyordu; artık geçersiz). Kasa/terminal
//   kimliği TÜKETİCİNİN BEYANIDIR (fiscal.de → registerId), eşleme eklentinin kendi ayarlarındadır.
// envelope.data: { tableId, tableName, docNo, type("dine_in"), desing, location, personCount,
//   currency("TRY"), amountExponent(2), orders[], cancels[], payments[], total, paid, totalDiscount,
//   changed, lineChanges[] }.
//
// lineChanges = SATIR DÜZEYİ DELTA (opsiyonel — yalnız satır değişiminde gelir). OPTİMİZASYONDUR,
// KAYNAK DEĞİLDİR: kopyanı orders[] tam durumundan güncelle, deltayı yalnız deftere kayıt düşmek
// için kullan (lib/lineChanges.mjs).
//
// UPSERT SÖZLEŞMESİ: data değişimden SONRAKİ hesabın TAM HÂLİDİR — delta DEĞİL. orders[]/payments[]
// her zaman tam listedir; bir satır listeden düştüyse iptal edilmiş ya da taşınmıştır. Kendi kopyanı
// TAMAMEN DEĞİŞTİR (store.set), satır delta'sı uygulamaya ÇALIŞMA.
//
// SIRA GARANTİ EDİLMEZ → zarftaki sequence + sequenceScope ile ele (routes/webhookRoute.mjs +
// store/SaleSequenceStore.mjs): aynı hatta daha KÜÇÜK numara = bayat. Alanlar gelmiyorsa occurredAt
// karşılaştır. ⚠️ sequence: 0 VARSAYMA — yokluk "sıra bilinmiyor" demektir.
//
// TUTARLAR: satır toplamı iki biçimde gelir — lineTotalDecimal (ONDALIK, değişmedi) ve amounts (TAMSAYI minor
// unit, bileşen kırılımı). amountExponent YALNIZ amounts.* içindir: total/paid/lineTotalDecimal ondalıktır,
// üssü onlara uygularsan 100 kat sapma alırsın.
//
// ⚠️ ECHO KORUMASI SENDE: Callback API ile sen bir hesabı güncellersen o değişikliğin olayı SANA DA
// TESLİM EDİLİR — platform kaynağa göre eleme YAPMAZ (Stripe/Shopify/Slack/GitHub ile aynı davranış).
// Döngüye girmemek SENİN SORUMLULUĞUNDA: handler'ın EN BAŞINDA isOwnEcho() ile ele.
// id dedup'u bunun YERİNE GEÇMEZ — echo farklı id'li YENİ bir olaydır.
//
// Önerilen scope: orders:read (müşteri alanları + note/paymentNote için ek olarak customers:read + rıza).
import { accountKey, isOwnEcho, minorToDecimal, sumLineAmounts, vatBreakdown } from '@restomenum/plugin-sdk';
import { describeLineChanges } from '../../lib/lineChanges.mjs';

export async function onTableUpdated(envelope, ctx = {}) {
  // Kendi yazdığım mı? → yok say (yaz→olay al→tekrar yaz döngüsünü BU satır keser).
  if (isOwnEcho(envelope, ctx.pluginId)) { ctx.log?.('table.updated: kendi yazımım — atlandı'); return; }

  const data = envelope.data;
  const actor = envelope.actor;
  ctx.log?.(
    `table.updated: ${data.tableId} (${data.tableName}) değişim=${data.changed ?? '—'} ` +
      `kaynak=${actor?.type ?? 'bilinmiyor'}${actor?.pluginId ? `:${actor.pluginId}` : ''}`,
  );
  ctx.log?.(
    `  satır=${data.orders?.length ?? 0} iptal=${data.cancels?.length ?? 0} ` +
      `ödeme=${data.payments?.length ?? 0} tutar=${data.total} ödenen=${data.paid}`,
  );
  if (envelope.sequenceScope) ctx.log?.(`  hat=${envelope.sequenceScope} sıra=${envelope.sequence}`);

  // TUTARLAR (opsiyonel): amounts = TAMSAYI minor unit bileşen kırılımı. Satır toplamının TEK KAYNAĞI
  // amounts.gross'tur; garanti: base + options + extra − discount + timer === gross ve net + vat === gross.
  // Alan yoksa (para birimi çözülemedi / eski kayıt) ONDALIK lineTotalDecimal|total'a geri düş — 0 varsayma.
  const totals = sumLineAmounts(data.orders ?? []); // bir satır bile amounts taşımıyorsa → null
  if (totals && data.amountExponent !== undefined) {
    const money = (minor) => `${minorToDecimal(minor, data.amountExponent)} ${data.currency ?? ''}`.trim();
    ctx.log?.(`  amounts: brüt=${money(totals.gross)} matrah=${money(totals.net)} kdv=${money(totals.vat)}`);
    // Mali kırılım (fiscal.de amountsPerVatRate ile AYNI dağıtım): karışık oranlı satırda
    // amounts.perVat kovaları, tek oranlı satırda satırın vatRate'i kullanılır. Yüksek oran önce.
    for (const bucket of vatBreakdown(data.orders ?? []) ?? []) {
      ctx.log?.(`    %${bucket.rate}: brüt=${money(bucket.gross)} kdv=${money(bucket.vat)}`);
    }
  } else {
    ctx.log?.(`  amounts yok → ondalık alanlara düş (total=${data.total})`);
  }

  // `changed` YALNIZ FİLTRE İPUCUDUR: gövde sözleşmesi ona göre DEĞİŞMEZ ve liste ileride büyüyebilir.
  // Bu yüzden switch'in default dalı olayı DÜŞÜRMEZ — bilinmeyen değerde de upsert'i uygularız.
  switch (data.changed) {
    case 'payment_added':
    case 'payment_updated':
    case 'payment_cancelled':
      ctx.log?.('  → tahsilat değişti: ödeme mutabakatını yenile');
      break;
    case 'fiscal_synced':
      ctx.log?.('  → ÖKC/e-fatura damgası: satır metadata\'sını yeniden oku');
      break;
    default:
      break; // bilinmeyen/null değer → olayı YİNE DE işle
  }

  // Satır deltası (varsa): hangi satırda ne oldu → mali defter kararı. Tam durumun YERİNE GEÇMEZ.
  describeLineChanges(data, ctx.log);

  // DOĞRU: kendi kopyanı tamamen değiştir. accountKey SATIŞ KİMLİĞİNİ verir
  // (uuid → saleId → eski dokümanlarda tableId/packetId). ⚠️ tableId ile anahtarlama:
  // o bir ADRESTİR (geri açmada masa-904 → masa-904*) ve tek satışı üç kayda böler.
  const key = accountKey(data);
  ctx.log?.(`  upsert anahtarı: ${key ?? '—'}`);
  // store.set(key, data);
  //
  // YANLIŞ olurdu: store.addLine(data.orders.at(-1)) — orders[] DELTA DEĞİL, TAM listedir.
  // (Satır deltası ayrı bir bloktadır: lineChanges — o da KAYNAK değil, yalnız "ne oldu" bilgisi.)
}
