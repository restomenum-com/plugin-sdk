// packet.close — Paket hesabı kapatılmadan ÖNCE sorulan senkron gate. Scope: hooks:packet.close.
// TENANT-GENEL: sahiplik şartı YOK — bu hook'u kaydeden her eklenti TÜM paket kapanışlarında sorulur
// (kendi oluşturmadıkların dahil) ve HERHANGİ bir eklentinin deny'ı kapanışı engeller.
// → Seni ilgilendirmeyen paketlere allow dön; başkasının kapanışını bloklama.
//
// Kapanış gate'i tenant-genel fan-out'tur (tüm eklentilere PARALEL sorulur) → receiptExtras'ta
// eşzamanlı yazım normaldir: farklı key'ler BİRLEŞİR, aynı key'de İLK YAZAN KAZANIR (değiştirilemezlik).
// Bu yüzden kendi namespace'inde kal (`loyalty.*` gibi) ve `total` gibi çekirdek adlarını kullanma —
// zaten tutarı değiştirmez, yalnız aynı adlı bir gösterim öğesi üretir (ve verified almaz).
import { gateResponse, receiptExtra } from '@restomenum/plugin-sdk';

export async function onPacketClose(hook, ctx = {}) {
  const packetId = hook.target?.id;
  ctx.log?.(`gate packet.close: paket=${packetId} actor=${hook.actor?.userId}`);

  // includeData:true ise kanonik veri gövdede (packets/get şekli) — kapanışta kaynak silineceği için
  // karar anında veri lazımsa en güvenli yol budur (ayrı fetch yarışı yok).
  const isMine = Boolean(hook.data);
  if (!isMine) return gateResponse('allow'); // beni ilgilendirmiyor → yoldan çekil

  // Sahiplenilmemiş namespace: hook scope'u yeterli (capability gerekmez), ama `verified` işareti de ALMAZ
  // → bu öğelere mali anlam yüklenemez; yalnız gösterim satırıdır.
  return gateResponse('allow', {
    receiptExtras: [
      receiptExtra('loyalty.points', '120', { label: 'Puan' }),
      receiptExtra('loyalty.tier', 'Gold'),
    ],
  });
}
