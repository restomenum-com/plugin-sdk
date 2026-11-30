// packet.updated — Paket/teslimat hesabında kalem veya ödeme değişti.
// `table.updated` ile AYNI sözleşme; masaya özgü alanlar yerine paket alanları gelir.
//
// envelope.actor (zarfta, data'nın DIŞINDA): { type, userId?, role?, pluginId? }.
//   Değişikliği bir EKLENTİ yaptıysa actor.pluginId onu gösterir. ⚠️ YAZAN EKLENTİYE DE TESLİM EDİLİR —
//   döngü koruması SENDE (isOwnEcho). actor.userId/role DOĞRULANMAZ (PIN ile seçilir) → denetim izi
//   olarak yaz. ⚠️ envelope.origin (deviceId) SÖZLEŞMEDEN ÇIKTI — platform göndermiyor; mali/kasa
//   atfını ona dayandırma (kasa kimliği SENİN beyanın: fiscal.de → registerId).
// envelope.data: `packets/get` ile aynı kanonik şekil + cancels[] + changed + lineChanges[]. Paket ek
//   alanları: packetId, entegrasyon, orderCode, isScheduled, scheduledDate, paymentNote, customer, note.
//
// lineChanges = SATIR DÜZEYİ DELTA (opsiyonel; masa ile AYNI sözleşme) — optimizasyondur, KAYNAK
// DEĞİLDİR: kopyanı orders[] tam durumundan güncelle (lib/lineChanges.mjs).
//
// UPSERT: data hesabın TAM HÂLİDİR (delta değil) → kendi kopyanı TAMAMEN DEĞİŞTİR.
// SIRA GARANTİ EDİLMEZ → zarftaki sequence + sequenceScope ile bayat olayı ele (routes/webhookRoute.mjs);
// alanlar gelmiyorsa occurredAt karşılaştır.
// ⚠️ SATIR DÜZEYİNDE AYRI OLAY YOKTUR — her kalem/ödeme işlemi bu tek olayla bildirilir.
//
// Önerilen scope: orders:read (customer + note/paymentNote için customers:read + rıza).
import { accountKey, isOwnEcho } from '@restomenum/plugin-sdk';
import { describeLineChanges } from '../../lib/lineChanges.mjs';

export async function onPacketUpdated(envelope, ctx = {}) {
  // Kendi yazdığım mı? → yok say (döngü koruması platformda DEĞİL, burada).
  if (isOwnEcho(envelope, ctx.pluginId)) { ctx.log?.('packet.updated: kendi yazımım — atlandı'); return; }

  const data = envelope.data;
  const actor = envelope.actor;
  ctx.log?.(
    `packet.updated: ${data.packetId} kanal=${data.entegrasyon ?? '—'} değişim=${data.changed ?? '—'} ` +
      `kaynak=${actor?.type ?? 'bilinmiyor'}${actor?.pluginId ? `:${actor.pluginId}` : ''}`,
  );
  ctx.log?.(
    `  satır=${data.orders?.length ?? 0} iptal=${data.cancels?.length ?? 0} ` +
      `ödeme=${data.payments?.length ?? 0} tutar=${data.total} ödenen=${data.paid}`,
  );

  // customer/note yalnız customers:read + rıza varsa dolu gelir; satır metadata'sı ise HER ZAMAN kalır
  // (tenant içi korelasyon verisidir, müşteri verisi değil).
  if (data.customer) ctx.log?.(`  müşteri: ${data.customer.name ?? '—'} bölge=${data.customer.region ?? '—'}`);
  for (const line of data.orders ?? []) {
    // Kendi metadata öğelerini `by` ile AYIKLA — aynı satırda başka eklentilerin öğeleri de bulunur.
    const mine = (line.metadata ?? []).filter((m) => m.by === 'sample-plugin');
    if (mine.length) ctx.log?.(`  ${line.lineId}: ${mine.map((m) => `${m.key}=${m.value}`).join(', ')}`);
  }

  // Satır deltası (varsa): hangi satırda ne oldu → mali defter kararı. Tam durumun YERİNE GEÇMEZ.
  describeLineChanges(data, ctx.log);

  ctx.log?.(`  upsert anahtarı: ${accountKey(data)}`);
  // store.set(accountKey(data), data);
}
