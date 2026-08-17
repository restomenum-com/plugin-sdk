// npm run test:sequence — satış sırası (sequence + sequenceScope) elemesini GERÇEK /webhook akışında doğrular.
// Mağazaya gerek yok: zarflar yerelde imzalanır, route → SaleSequenceStore → dispatcher in-process çalışır.
//
// Kanıtlanan kurallar (bkz. /docs/events/sequence):
//   2. aynı hatta daha KÜÇÜK numara = bayat → yok say
//   3. EŞİT numara sıra bilgisi taşımaz → son gelen kazanır (tekrar teslimi `id` dedup'u eler)
//   4. terminal olaydan sonra *.updated satışı DİRİLTMEZ (yalnız *.reopened geri açar)
//   + defter (tenantId, sequenceScope) ile anahtarlanır: TEK SLOTLU tasarımın yakalayamadığı senaryo
//   + alan hiç gelmezse karşılaştırma yapılmaz ("unsequenced" → bugünkü davranış sürer)
import { Readable } from 'node:stream';
import { buildTestEnvelope, signPayload } from '@restomenum/plugin-sdk';
import { makeWebhookRoute } from '../src/routes/webhookRoute.mjs';
import { SeenEventStore } from '../src/store/SeenEventStore.mjs';
import { SaleSequenceStore } from '../src/store/SaleSequenceStore.mjs';

const SECRET = 'whsec_test_local';
const TENANT = 'tnt_test';
const LINE_A = 'sq_aaaa1111';   // masa-5 satış hattı
const LINE_B = 'sq_bbbb2222';   // AYNI masada başlayan YENİ satış → ayrı hat

const installStore = {
  find: (t, env) =>
    t === TENANT && (env === undefined || env === 'sandbox')
      ? { tenantId: TENANT, environment: 'sandbox', webhookSecret: SECRET, apiKey: 'srv.plg.secret', scopes: [] }
      : null,
};
const webhook = makeWebhookRoute({
  installStore,
  seenEventStore: new SeenEventStore(),
  saleSequenceStore: new SaleSequenceStore(),
  restomenumBase: 'https://sandbox.plugins.restomenum.app',
});

const mkReq = (body, sig) => Object.assign(Readable.from([Buffer.from(body, 'utf8')]), { headers: { 'x-restomenum-signature': sig } });
const mkRes = () => ({ status: 0, body: null, writeHead(s) { this.status = s; }, end(b) { this.body = b; } });

const tableBody = (tableId) => ({
  tableId, tableName: 'Masa 5', docNo: 142, type: 'dine_in', desing: 'Salon', location: 'Masa 5',
  personCount: 2, currency: 'TRY', amountExponent: 2,
  orders: [{ id: `${tableId}-a1f2`, lineId: `${tableId}-a1f2`, title: 'Menemen', quantity: 2, options: [], extraDecimal: 0, discountDecimal: 0, note: '', lineTotalDecimal: 360, vatRate: 10, amounts: { base: 36000, options: 0, extra: 0, discount: 0, timer: 0, gross: 36000, net: 32727, vat: 3273 }, metadata: null }],
  payments: [], total: 360, paid: 0, totalDiscount: 0,
});

/** Zarfı imzalayıp /webhook'a verir → { status, body } */
async function deliver({ type, id, sequence, sequenceScope, data }) {
  const envelope = buildTestEnvelope({
    type, id, data: data ?? tableBody('masa-5'), tenantId: TENANT, environment: 'sandbox',
    occurredAt: 1781000000000, actor: { type: 'staff' },
    ...(sequenceScope ? { sequence, sequenceScope } : {}),
  });
  const body = JSON.stringify(envelope);
  const res = mkRes();
  await webhook(mkReq(body, signPayload(body, SECRET)), res);
  return { status: res.status, body: JSON.parse(res.body) };
}

const CASES = [
  { label: 'ilk teslim (hat A, sıra 7)', send: { type: 'table.updated', id: 'evt_a7', sequence: 7, sequenceScope: LINE_A }, expect: { ok: true } },
  { label: 'GEÇ gelen eski snapshot (sıra 5) → bayat', send: { type: 'table.updated', id: 'evt_a5', sequence: 5, sequenceScope: LINE_A }, expect: { ok: true, stale: true } },
  { label: 'eşit numara (sıra 7, farklı id) → sıra bilgisi yok, son gelen kazanır', send: { type: 'table.updated', id: 'evt_a7b', sequence: 7, sequenceScope: LINE_A }, expect: { ok: true } },
  { label: 'aynı id tekrar → dedup (sıra defteri değil, id dedup\'u eler)', send: { type: 'table.updated', id: 'evt_a7b', sequence: 7, sequenceScope: LINE_A }, expect: { ok: true, dedup: true } },
  { label: 'kapanış (sıra 8) → hat TERMİNAL', send: { type: 'table.closed', id: 'evt_a8', sequence: 8, sequenceScope: LINE_A }, expect: { ok: true } },
  { label: 'kapanıştan sonra BÜYÜK numaralı update (sıra 9) → satışı diriltmez', send: { type: 'table.updated', id: 'evt_a9', sequence: 9, sequenceScope: LINE_A }, expect: { ok: true, terminal: true } },
  { label: 'geri açma (sıra 10) → terminal kilidi açılır', send: { type: 'table.reopened', id: 'evt_a10', sequence: 10, sequenceScope: LINE_A, data: { ...tableBody('masa-5-yildiz'), reopenedFrom: { saleId: 'masa-5', docNo: 142, closedAt: 1768814613617 } } }, expect: { ok: true } },
  { label: 'geri açma sonrası update (sıra 11) → işlenir', send: { type: 'table.updated', id: 'evt_a11', sequence: 11, sequenceScope: LINE_A }, expect: { ok: true } },
  { label: 'AYNI masada YENİ satış (hat B, sıra 1) → ayrı defter', send: { type: 'table.updated', id: 'evt_b1', sequence: 1, sequenceScope: LINE_B }, expect: { ok: true } },
  { label: '⚠ tek slotlu tasarımın kaçırdığı: hat A\'nın geç teslimi (sıra 6) → hâlâ bayat', send: { type: 'table.updated', id: 'evt_a6', sequence: 6, sequenceScope: LINE_A }, expect: { ok: true, stale: true } },
  { label: 'sıra bilgisi taşımayan teslim → karşılaştırma yok, işlenir', send: { type: 'table.updated', id: 'evt_nosq' }, expect: { ok: true } },
];

console.log(`▶ ${CASES.length} sıra senaryosu → /webhook (imza → dedup → sıra defteri → dispatcher)\n`);
let pass = 0;
let fail = 0;
for (const testCase of CASES) {
  const { status, body } = await deliver(testCase.send);
  const ok = status === 200 && JSON.stringify(body) === JSON.stringify(testCase.expect);
  ok ? pass++ : fail++;
  console.log(`${ok ? '✓' : '✗'} ${testCase.label}`);
  if (!ok) console.log(`   beklenen ${JSON.stringify(testCase.expect)} (200), gelen ${JSON.stringify(body)} (${status})`);
}
console.log(`\n${pass}/${CASES.length} geçti${fail ? `, ${fail} kaldı` : ''}.`);
process.exit(fail ? 1 : 0);
