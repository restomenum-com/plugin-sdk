// npm run test:orders — packets/tables ORDER-CONTEXT yazma uçları (create + satır işlemleri + ödeme).
// ⚠️ CANLI SİPARİŞ OLUŞTURUR/DEĞİŞTİRİR — yalnızca TEST mağazasında:
//   • packets: yeni bir TEST paketi yaratır (API'de silinemez → panelden iptal et) ve üzerinde update/add-lines/
//     set-line-quantity/remove-lines/update-payments dener.
//   • tables: layout'taki KAPALI bir masayı AÇAR (tables/create — eklenti kapatamaz, panelden kapat)
//     ve mevcut siparişi bozmamak için BOŞ bir masaya sipariş yazar (panelden temizle).
// Gerçek yanıtları test/responses/'a yakalar (SDK modelle, §18.3). Kullanım: API_KEY=… npm run test:orders
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { RestomenumClient, ApiError } from '@restomenum/plugin-sdk';

const apiKey = process.env.API_KEY;
const baseUrl = process.env.RESTOMENUM_BASE || 'https://sandbox.plugins.restomenum.app';
if (!apiKey) { console.error('✗ API_KEY gerekli: API_KEY=serverId.pluginId.secret npm run test:orders'); process.exit(2); }

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'responses');
mkdirSync(OUT, { recursive: true });
const client = new RestomenumClient({ apiKey, baseUrl });

let ok = 0, fail = 0;
const call = async (name, fn) => {
  try {
    const r = await fn();
    ok++;
    writeFileSync(join(OUT, `${name}.json`), JSON.stringify(r, null, 2));
    console.log(`✓ ${name}  → test/responses/${name}.json\n  ${JSON.stringify(r)}`);
    return r;
  } catch (e) {
    fail++;
    console.log(`✗ ${name} → ${e instanceof ApiError ? `${e.status} ${e.errorCode ?? e.code ?? ''}` : e.message}`);
    return null;
  }
};

// — Önkoşullar: bir ürün id + gerçek ödeme yöntemi + BOŞ masa (id'de %-encode YOK; raw=encoded) —
const prods = await client.products.list();
const productId = prods?.data?.[0]?.id;
const pms = await client.paymentMethods.list();
const pm = Array.isArray(pms) ? pms[0] : pms?.data?.[0]; // { id, title }
const open = await client.tables.open().catch(() => []);
// Satır uçları AÇIK masa ister (kapalı masa → 404 table_not_open; masa AÇILMAZ). paid:0 tercih → ödeme kısıtı yok.
// ⚠️ Bu masaya bir test satırı EKLENİR, adedi değiştirilir ve çıkarılır (iptal kaydı olarak kalır).
const openTable = (open ?? []).find((t) => (t.paid ?? 0) === 0)?.tableId ?? (open ?? [])[0]?.tableId;
// tables.create KAPALI masa ister (açık masa → 409). tableId layout'tan gelmeli (uydurulamaz → 400).
const sections = await client.tables.layout().catch(() => []);
const openIds = new Set((open ?? []).map((t) => t.tableId));
const closedTable = (sections ?? []).flatMap((s) => s.tables ?? []).map((t) => t.id).find((id) => !openIds.has(id));

console.log(`▶ order-context writes — ürün=${productId} ödeme=${pm?.id} açıkMasa=${openTable}\n`);
if (!productId) { console.error('✗ ürün yok → test edilemez'); process.exit(1); }
const pay = pm ? [{ price: 1, id: pm.id, title: pm.title }] : [];

// Satır akışı (paket = masa aynı sözleşme): ekle 2 → adet 1 → çıkar. Her işlem kendi idempotencyKey'i +
// bir önceki yanıtın revision'ı ile (expectedRevision) gönderilir.
const kindGroup = (kind) => (kind === 'table' ? client.tables : client.packets);
async function lineFlow(kind, id) {
  const g = kindGroup(kind);
  const sale = await call(`${kind}s.get`, () => g.get(id));
  if (!sale) return;
  const added = await call(`${kind}s.add-lines`, () => g.addLines({
    id, idempotencyKey: randomUUID(), expectedRevision: sale.revision, items: [{ product: productId, quantity: 2 }],
  }));
  const lineId = added?.lines?.[0]?.lineId;
  if (!lineId) return;
  const set = await call(`${kind}s.set-line-quantity`, () => g.setLineQuantity({
    id, idempotencyKey: randomUUID(), expectedRevision: added.revision, lineId, quantity: 1,
  }));
  if (!set) return;
  await call(`${kind}s.remove-lines`, () => g.removeLines({ id, idempotencyKey: randomUUID(), expectedRevision: set.revision, lineIds: [lineId] }));
}

// — PACKETS: yeni TEST paketi → update → add-lines → set-line-quantity → remove-lines → update-payments —
const created = await call('packets.create', () => client.packets.create({
  customer: { id: 'sdk-test', name: 'SDK Test', address: 'Test Adres' },
  cart: [{ product: productId, quantity: 1 }],
  paymentNote: 'sdk-test',
  idempotencyKey: 'sdk-test-packet-1',
}));
const packetId = created?.packetId;
if (packetId) {
  await call('packets.update', () => client.packets.update({ packetId, note: 'sdk-test-not' }));
  await lineFlow('packet', packetId);
  await call('packets.update-payments', () => client.packets.updatePayments({ packetId, payments: pay }));
  console.log(`  ⓘ test paketi ${packetId} AÇIK kaldı (API'de silinemez) → panelden iptal et.`);
} else {
  console.log('• packets.update/lines/payments atlandı: create packetId dönmedi.');
}

// — TABLES: KAPALI masayı AÇ (⚠️ gerçek adisyon oluşur; eklenti kapatamaz → panelden kapat) —
if (closedTable) {
  await call('tables.create', () => client.tables.create({
    tableId: closedTable,
    personCount: 2,
    cart: [{ product: productId, quantity: 1 }],
    idempotencyKey: 'sdk-test-table-1',
  }));
  console.log(`  ⓘ ${closedTable} masası AÇILDI (kuver otomatik; eklenti KAPATAMAZ) → panelden kapat.`);
} else {
  console.log('• tables.create atlandı: layout\'ta kapalı masa yok (hepsi açık → 409).');
}

// — TABLES: AÇIK masaya satır ekle → adet → çıkar → ödeme —
if (openTable) {
  await lineFlow('table', openTable);
  await call('tables.update-payments', () => client.tables.updatePayments({ tableId: openTable, payments: pay }));
  console.log(`  ⓘ ${openTable} masasına test satırı eklendi ve çıkarıldı (iptal kaydı kalır) → panelden kontrol et.`);
} else {
  console.log('• tables write atlandı: açık masa yok.');
}

console.log(`\n${ok} ok · ${fail} hata. Yanıtlar: ${OUT}/`);
process.exit(fail ? 1 : 0);
