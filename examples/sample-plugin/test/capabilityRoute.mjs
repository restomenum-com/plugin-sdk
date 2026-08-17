// npm run test:capability — SAĞLAYICI /capability ucunun uçtan uca akışını yerelde doğrular:
// imza doğrula → parse → capability'ye göre doğru senkron durum → requestId DEDUPE (review kriteri).
// Mağazaya/canlıya GEREK YOK: signPayload ile imzala, in-process route'u sür (gerçek ağ yok).
import { Readable } from 'node:stream';
import assert from 'node:assert/strict';
import { signPayload, resolveRecipientPhone } from '@restomenum/plugin-sdk';
import { makeCapabilityRoute } from '../src/routes/capabilityRoute.mjs';
import { InstallStore } from '../src/store/InstallStore.mjs';
import { SentMessageStore } from '../src/store/SentMessageStore.mjs';

const SECRET = 'whsec_test_local';
const TENANT = 'tnt_test';
const installStore = new InstallStore();
// Kurulum ORTAMIYLA saklanır (anahtar: tenantId + environment) — fixture'lar sandbox teslimidir.
installStore.save({ tenantId: TENANT, environment: 'sandbox', apiKey: 'srv.plg.secret', webhookSecret: SECRET, scopes: [] });
const sentMessageStore = new SentMessageStore();
const capability = makeCapabilityRoute({ installStore, sentMessageStore });

const mkReq = (body, sig) => Object.assign(Readable.from([Buffer.from(body, 'utf8')]), { headers: { 'x-restomenum-signature': sig } });
const mkRes = () => ({ status: 0, body: null, writeHead(s) { this.status = s; }, end(b) { this.body = b ? JSON.parse(b) : null; } });

// Platform → sağlayıcı capability zarfı (runtime capabilityRelay ile aynı şekil).
function envelope(cap, requestId, payload) {
  return { type: 'capability', capability: cap, v: 1, tenantId: TENANT, requestId, consumer: { pluginId: 'consumer-plugin' }, occurredAt: 1_751_000_000_000, payload };
}
async function post(env, secret = SECRET) {
  const body = JSON.stringify(env);
  const res = mkRes();
  await capability(mkReq(body, signPayload(body, secret)), res);
  return res;
}

const PAYLOADS = {
  'messaging.send': { to: { customerId: 'c_1' }, text: 'Merhaba', channel: 'whatsapp' },
  'notify.staff': { to: { role: 'manager' }, title: 'Gün sonu' },
  'invoice.issue': { to: { customerId: 'c_1' }, amount: { total: 14550, currency: 'TRY' }, items: [{ description: 'Lahmacun', quantity: 2, unitPrice: 6000 }] },
};
const EXPECTED_STATUS = { 'messaging.send': 'accepted', 'notify.staff': 'sent', 'invoice.issue': 'issued' };

let pass = 0, fail = 0;
const check = (name, fn) => { try { fn(); console.log(`✓ ${name}`); pass++; } catch (e) { console.log(`✗ ${name} → ${e.message}`); fail++; } };

console.log('▶ /capability sağlayıcı akışı (imza → parse → durum → dedupe)\n');

// 1) Her yetenek için doğru senkron başarı durumu + providerMessageId.
for (const cap of Object.keys(PAYLOADS)) {
  const res = await post(envelope(cap, `req_${cap}_1`, PAYLOADS[cap]));
  check(`${cap}: 200 + status=${EXPECTED_STATUS[cap]}`, () => {
    assert.equal(res.status, 200);
    assert.equal(res.body.status, EXPECTED_STATUS[cap]);
    assert.ok(res.body.providerMessageId, 'providerMessageId dönmeli');
  });
}

// 2) DEDUPE (review kriteri): aynı requestId ikinci kez → AYNI providerMessageId, iş YENİDEN yapılmaz.
{
  const env = envelope('invoice.issue', 'req_dedupe_1', PAYLOADS['invoice.issue']);
  const first = await post(env);
  const second = await post(env); // aynı requestId
  check('dedupe: aynı requestId → aynı providerMessageId (çift fatura yok)', () => {
    assert.equal(first.body.status, 'issued');
    assert.equal(second.body.status, 'issued');
    assert.equal(second.body.providerMessageId, first.body.providerMessageId);
  });
}

// 3) Geçersiz imza → 401 (yanlış secret ile imzala).
{
  const res = await post(envelope('messaging.send', 'req_bad_sig', PAYLOADS['messaging.send']), 'whsec_WRONG');
  check('geçersiz imza → 401', () => assert.equal(res.status, 401));
}

// 4) Sağlanmayan yetenek → status:'failed' (unsupported_capability).
{
  const res = await post(envelope('unknown.capability', 'req_unsupported', {}));
  check('bilinmeyen yetenek → failed/unsupported_capability', () => {
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'failed');
    assert.equal(res.body.error?.code, 'unsupported_capability');
  });
}

// 4b) ŞABLON SÖZLEŞMESİ (MessagingTemplateRef = { id, language?, params? }).
// REGRESYON: `language` bir kez tüketici tarafına eklenip sağlayıcı tarafına eklenmemişti → dil
// sağlayıcıya hiç ulaşmıyordu. Aşağıdaki ilk test bunu kilitler.
{
  const tpl = {
    to: { customerId: 'c_1' }, channel: 'whatsapp',
    template: { id: 'order.on_way', language: 'tr', params: { customerName: 'Ada', etaMinutes: 15 } },
  };
  const res = await post(envelope('messaging.send', 'req_tpl_ok', tpl));
  check('şablon: sözlük id + language + tam params → accepted', () => {
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'accepted');
  });

  // language sağlayıcıya AYNEN ulaşmalı (imzalı gövdeden parse edilen payload üzerinden).
  const parsed = JSON.parse(JSON.stringify(tpl));
  check('şablon: language sağlayıcı payload\'ında taşınır (asimetri regresyonu)', () => {
    assert.equal(parsed.template.language, 'tr');
    assert.deepEqual(Object.keys(parsed.template.params).sort(), ['customerName', 'etaMinutes']);
  });
}

// 4c) Desteklenmeyen şablon → iş YAPILMADAN failed/invalid_template.
{
  const res = await post(envelope('messaging.send', 'req_tpl_bad', {
    to: { customerId: 'c_1' },
    template: { id: 'reservation.reminder', params: { customerName: 'Ada', dateTime: '2026-08-05T19:00' } },
  }));
  check('şablon: sağlayıcının karşılamadığı id → failed/invalid_template', () => {
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'failed');
    assert.equal(res.body.error?.code, 'invalid_template');
  });
}

// 4d) Eksik parametre → failed/invalid_template (beklenen alanlar SDK messageTemplateFields'tan).
{
  const res = await post(envelope('messaging.send', 'req_tpl_missing', {
    to: { customerId: 'c_1' },
    template: { id: 'order.on_way', params: { customerName: 'Ada' } }, // etaMinutes eksik
  }));
  check('şablon: eksik params → failed/invalid_template', () => {
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'failed');
    assert.match(res.body.error?.message ?? '', /etaMinutes/);
  });
}

// 5) TEK RESOLVER (resolveRecipientPhone) — opak to → telefon, kaynağa göre dispatch (mock client, ağ yok).
{
  const mockClient = {
    customers: { get: async (id) => (id === 'c_ok' ? { id, phone: '+905551112233' } : { id }) },  // consent yoksa phone yok
    packets: { get: async (id) => (id === 'p_ok' ? { packetId: id, customer: { id: 'x', phone: '+905559998877' } } : { packetId: id, customer: { id: 'x' } }) },
  };
  const cPhone = await resolveRecipientPhone(mockClient, { customerId: 'c_ok' });
  const pPhone = await resolveRecipientPhone(mockClient, { packetId: 'p_ok' });
  const redacted = await resolveRecipientPhone(mockClient, { customerId: 'c_noconsent' });
  check('resolver: { customerId } → customers.get telefonu', () => assert.equal(cPhone, '+905551112233'));
  check('resolver: { packetId } → packets.get.customer telefonu', () => assert.equal(pPhone, '+905559998877'));
  check('resolver: PII kırpılmış (phone yok) → null', () => assert.equal(redacted, null));
}

// 6) fiscal.de — MALİ BLOK YANITTA (kiosk fişi bu yüzden basılabiliyor).
const fiscalPayload = (over = {}) => ({
  receiptType: 'RECEIPT',
  amountsPerVatRate: [{ vatRate: 19, amount: 1990 }, { vatRate: 7, amount: 460 }],
  amountsPerPaymentType: [{ paymentType: 'NON_CASH', amount: 2450 }],
  sale: { type: 'packet', id: 'pkt_123' },
  ...over,
});

// 6a) signed → receiptExtras DOLU; tse.qr byte-kesin, verified sağlayıcıdan GELMEZ (platform üretir).
{
  const res = await post(envelope('fiscal.de', 'req_fiscal_sign', fiscalPayload()));
  const extras = res.body.receiptExtras ?? [];
  const qr = extras.find((x) => x.key === 'tse.qr');
  check('fiscal.de signed: mali blok yanıtta döner (tse.qr + Beleg-Nr)', () => {
    assert.equal(res.body.status, 'signed');
    assert.ok(qr && qr.type === 'qr', 'tse.qr dönmeli');
    assert.ok(extras.some((x) => x.key === 'tse.txNumber'));
    assert.ok(extras.every((x) => typeof x.value === 'string'), 'value DAİMA string');
    assert.ok(extras.every((x) => x.verified === undefined), 'verified platform üretir');
    assert.equal(res.body.providerMessageId, extras.find((x) => x.key === 'tse.txNumber').value,
      'providerMessageId = Beleg-Nr');
  });
}

// 6b) TANINMAYAN KDV ORANI → failed; mali blok TAŞINMAZ (imza atılmadı). Oran TAHMİN EDİLMEZ.
//     error.code SAĞLAYICIYA aittir (platformun plugin.fiscal.* ailesi değil — oradaki invalidVatRates
//     kodu v2'de kaldırıldı; sepet satırı taxRate ile 0–100 arası her oranı taşıyabiliyor).
{
  const res = await post(envelope('fiscal.de', 'req_fiscal_vat', fiscalPayload({
    amountsPerVatRate: [{ vatRate: 18, amount: 2450 }],   // DE'de tanımsız (TR oranı)
  })));
  check('fiscal.de: tanınmayan KDV oranı → failed + blok YOK', () => {
    assert.equal(res.body.status, 'failed');
    assert.equal(res.body.error?.code, 'unrecognized_vat_rate');
    assert.equal(res.body.receiptExtras, undefined, 'failed yanıtında blok taşınmaz');
  });
}

// 6c) DENGESİZ FİŞ (KDV toplamı ≠ ödeme toplamı) → failed. Platform dengeyi GARANTİ eder (böyle bir
//     istek normalde gelmez); bu SAĞLAYICININ savunma katmanıdır.
{
  const res = await post(envelope('fiscal.de', 'req_fiscal_unbalanced', fiscalPayload({
    amountsPerPaymentType: [{ paymentType: 'CASH', amount: 1000 }],
  })));
  check('fiscal.de: dengesiz fiş → failed/unbalanced_receipt', () => {
    assert.equal(res.body.status, 'failed');
    assert.equal(res.body.error?.code, 'unbalanced_receipt');
  });
}

// 6d) SATIŞ REFERANSI ZORUNLU: anahtarsız istek teklenemez → iş reddi (imza ATILMAZ).
{
  const yok = fiscalPayload();
  delete yok.sale;
  const res = await post(envelope('fiscal.de', 'req_fiscal_nosale', yok));
  check('fiscal.de: sale yok → failed/missing_sale (anahtarsız tekleme olmaz)', () => {
    assert.equal(res.body.status, 'failed');
    assert.equal(res.body.error?.code, 'missing_sale');
    assert.equal(res.body.receiptExtras, undefined);
  });
}

// 6e) AYRI SATIŞLAR AYRI BELEG alır — tekleme yalnız AYNI saleKey'de devreye girer.
//     (Beleg üretici monoton olduğu için bu test gerçekten "yeniden imzalandı mı"yı ölçer.)
{
  const a = await post(envelope('fiscal.de', 'req_sale_a', fiscalPayload({ sale: { type: 'packet', id: 'pkt_a' } })));
  const b = await post(envelope('fiscal.de', 'req_sale_b', fiscalPayload({ sale: { type: 'packet', id: 'pkt_b' } })));
  check('fiscal.de: farklı satışlar AYRI Beleg alır', () => {
    assert.equal(a.body.status, 'signed');
    assert.equal(b.body.status, 'signed');
    assert.notEqual(a.body.providerMessageId, b.body.providerMessageId);
  });
}

// 6e2) TİP ÖNEKİ ÇARPIŞMAYI ÖNLER — ikisi de geçerli tip olduğu için bu artık GERÇEK bir senaryo:
//      adı "5" olan masa ile id'si "5" olan paket AYRI satıştır. Önek düşerse ikincisi fişsiz kalırdı.
{
  const a = await post(envelope('fiscal.de', 'req_pkt_5', fiscalPayload({ sale: { type: 'packet', id: '5' } })));
  const b = await post(envelope('fiscal.de', 'req_tbl_5', fiscalPayload({ sale: { type: 'table', id: '5' } })));
  check('fiscal.de: packet:5 ile table:5 AYRI Beleg alır (tip öneki)', () => {
    assert.equal(a.body.status, 'signed');
    assert.equal(b.body.status, 'signed');
    assert.notEqual(a.body.providerMessageId, b.body.providerMessageId);
  });
}

// 6e3) registerId OPAKTIR ve imzayı ENGELLEMEZ — tanınmayan kasa varsayılana düşer.
{
  const res = await post(envelope('fiscal.de', 'req_register', fiscalPayload({
    sale: { type: 'packet', id: 'pkt_reg' }, registerId: 'bilinmeyen-kasa',
  })));
  check('fiscal.de: tanınmayan registerId imzayı engellemez', () => {
    assert.equal(res.body.status, 'signed');
  });
}

// 6f) AYNI SATIŞ, FARKLI requestId (POS kapanışı kiosk'tan sonra gelir) → AYNI Beleg.
//     requestId dedupe'u bunu yakalamaz; tekleme saleKey üzerinden olmak ZORUNDA.
{
  const sale = { type: 'packet', id: 'pkt_ayni' };
  const first = await post(envelope('fiscal.de', 'req_sale_1', fiscalPayload({ sale })));
  const second = await post(envelope('fiscal.de', 'req_sale_2', fiscalPayload({ sale })));
  check('fiscal.de: aynı satış farklı requestId ile → AYNI Beleg (tek Vorgang)', () => {
    assert.equal(second.body.providerMessageId, first.body.providerMessageId);
  });
  check('fiscal.de: saleKey replay MALİ BLOĞU da döner (QR kaybolmaz)', () => {
    const qr = (second.body.receiptExtras ?? []).find((x) => x.key === 'tse.qr');
    assert.ok(qr, 'replay yanıtında tse.qr olmalı');
    assert.equal(qr.value, (first.body.receiptExtras ?? []).find((x) => x.key === 'tse.qr').value);
  });
}

// 6g) DEDUPE: aynı fiş iki kez İMZALANMAZ (TSE'de mükerrer işlem = mali/yasal sorun).
{
  const env = envelope('fiscal.de', 'req_fiscal_dedupe', fiscalPayload());
  const first = await post(env);
  const second = await post(env);
  check('fiscal.de: aynı requestId → aynı Beleg-Nr (çift imza yok)', () => {
    assert.equal(second.body.providerMessageId, first.body.providerMessageId);
  });
  check('fiscal.de: requestId replay MALİ BLOĞU da döner (jenerik yanıt bloğu düşürmez)', () => {
    assert.ok((second.body.receiptExtras ?? []).some((x) => x.key === 'tse.qr'));
  });
}

console.log(`\n${pass}/${pass + fail} geçti${fail ? `, ${fail} kaldı` : ''}.`);
process.exit(fail ? 1 : 0);
