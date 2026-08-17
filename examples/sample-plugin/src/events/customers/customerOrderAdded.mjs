// customer.order_added — Cari hesaba sipariş yazıldı / veresiye (canlı). Müşterinin açık hesabına ürün eklendi.
// envelope.data (gerçek): { customerId, customer, orders[], amount, balance, currency?, amountExponent? }
//   customer = allowlist { id, name?(PII), phone?(PII), address?(PII), total } (region OPSİYONEL).
//   orders[] = müşteri-event satırı: { id, title, quantity, options[]{ id, title, price }, extra, note, lineTotalDecimal } — 'note' VAR, 'discount' YOK;
//     paket/masa satırından FARKLI (paket: discount var, note yok). Tutarlar ONDALIK TL (ör. lineTotalDecimal 9.9).
//   amount = bu işlemde eklenen tutar (ondalık TL); balance = total - paid (işlem sonrası kalan bakiye).
//   currency (ISO-4217) + amountExponent + orders[].amounts (TAMSAYI minor unit) OPSİYONELDİR: bu olay
//     da masa/paket ile AYNI payload modelinden üretilir. ⚠️ amountExponent YALNIZ amounts.* içindir —
//     amount/balance/lineTotalDecimal ONDALIKTIR (üssü onlara uygularsan 100 kat sapma alırsın).
// envelope.id (kalem-bazlı, dedup için): <customerId>_addorder_<sıralı satır id'leri, ayraçsız bitişik>.
// PII (name/phone/address) yalnız customers:read + tenant consent ile dolu; aksi halde yalnız { id }.
// Önerilen scope: customers:read.
import { minorToDecimal } from '@restomenum/plugin-sdk';

export async function onCustomerOrderAdded(envelope, ctx = {}) {
  const data = envelope.data;
  const c = data.customer;
  ctx.log?.(`customer.order_added: ${data.customerId} tutar=${data.amount} bakiye=${data.balance} satır=${data.orders?.length ?? 0}`);
  // orders[] müşteri-event satırı (note var, discount yok) — title/quantity/lineTotalDecimal üzerinden işle.
  // Satırda amounts varsa mali kayıt için ONU tercih et (tamsayı; yuvarlama artığı yok), yoksa lineTotalDecimal.
  for (const o of data.orders ?? []) {
    const minor = o.amounts && data.amountExponent !== undefined
      ? ` (brüt=${minorToDecimal(o.amounts.gross, data.amountExponent)} ${data.currency ?? ''} · kdv=${minorToDecimal(o.amounts.vat, data.amountExponent)})`
      : '';
    ctx.log?.(`  ${o.title} x${o.quantity} = ${o.lineTotal}${minor}`);
  }
  // PII consent yoksa name/phone undefined → '—' ile güvenle yaz.
  ctx.log?.(`  müşteri: ${c?.name ?? '—'} ${c?.phone ?? ''}`);
  // Veresiye/cari muhasebesini güncelle (idempotency webhookRoute'ta envelope.id ile sağlanır).
}
