// Gerçek örnek webhook payload'ları (fixtures) — yerel `npm run test:events` için.
// Kaynak: portal docs event kataloğu ("canlı"/teyitli payload'lar). UYDURMA DEĞİL — alanlar gerçek şekildir.
// Her giriş TAM zarftır: { id, type, version, environment, tenantId, occurredAt, data }. tenantId = test sabiti.
// environment her imzalı gövdede gelir ('sandbox' | 'production') — fixture'lar sandbox teslimidir.
//
// Zarfı ELLE kurmuyoruz: SDK buildTestEnvelope zorunlu alanları garanti eder. (Elle kurulan zarfta
// `environment` unutulduğunda testler sessizce kırılıyordu — helper bu sınıf hatayı yapısal olarak keser.)
import { buildTestEnvelope } from '@restomenum/plugin-sdk';

const TENANT = 'tnt_test';
// seq = { sequence, sequenceScope } — SATIŞ olaylarında zarfa eklenir (masa/paket). İkisi BİRLİKTE
// anlamlıdır: numara, `sq_` önekli satış hattı içinde geçerlidir. Katalog/müşteri/lifecycle olayları
// sıra bilgisi TAŞIMAZ → o fixture'lar "alan gelmeyen teslim" yolunu da test eder.
const env = (type, data, id, actor, seq) =>
  buildTestEnvelope({ type, data, id, actor, ...seq, tenantId: TENANT, environment: 'sandbox', occurredAt: 1781000000000 });

// Satış hatları (sequenceScope) — her satış KENDİ hattıdır; numara o hat içinde artar.
const LINE_TABLE5 = 'sq_9f3ab27c';        // masa-5 hesabı (updated → reopened → deleted)
const LINE_PACKET9931 = 'sq_2c14d8e0';    // pkt-9931 hesabı
const LINE_TABLE_DELETED = 'sq_c47f10d9'; // kaydı silinen KAPANMIŞ masa satışı
const LINE_PACKET_DELETED = 'sq_e08b52a3';// kaydı silinen KAPANMIŞ paket satışı

// Tutar kırılımı (TAMSAYI minor unit; belge kökünde currency:"TRY" + amountExponent:2 → kuruş).
// Garanti: base + options + extra − discount + timer === gross ve net + vat === gross.
const amounts = (base, discount, vatRate, { options = 0, extra = 0, timer = 0 } = {}) => {
  const gross = base + options + extra - discount + timer;
  const net = Math.round(gross / (1 + vatRate / 100));
  return { base, options, extra, discount, timer, gross, net, vat: gross - net };
};

// product.* — created/updated/deleted AYNI 'data' şekli; yalnız type farklı.
const productData = {
  id: '3b5d-f6d0', title: 'Menemen', menuDescription: '', category: 'a0-62', price: 19, tax: 0, active: true,
  image: 'https://cdn.example/products/original.jpeg', barcode: '', barcodeType: 'Product', stock: 59,
  languages: { US: { title: 'Menemen', description: '' } },
  options: [{ id: 1780871104983, title: '', min: 0, max: 99, multiple: true, choices: [
    { id: 1661781517624, title: 'Sade', price: 0 }, { id: 1661781517374, title: 'Peynir', price: 1 },
    { id: 1661781517278, title: 'Kavurma', price: 5 }, { id: 1661781517482, title: 'Sucuk', price: 2 },
  ] }],
};
const categoryData = { id: 'a0-0c', title: 'SOĞUK İÇECEKLER', image: 'https://cdn.example/category/original.jpeg', rank: 2, active: true, languages: {} };
const userData = { id: 'lZz6BqN46Og4HKrhjf6eflOgWnA2', name: 'Test User' };
const paymentMethodData = { id: 'ab-12', title: 'Kredi Kartı', description: 'POS cihazı', cash: false, noreport: false };
const ingredientData = { id: 'ab-12', title: 'Domates', unit: 'kg', stock: 42, alert: 5, tax: 1 };
// customer allowlist: { id, name, phone, address, total } — region YOK (opsiyonel; müşteride set'liyse gelir). PII = name/phone/address. total ONDALIK TL.
const customerSnap = (total) => ({ id: 'cust_001', name: 'Ahmet Yılmaz', phone: '5551234567', address: 'Atatürk Cad. No:5', total });
// NOT: paket/masa order satırı = { …, discount, lineTotalDecimal } (note yok); müşteri-event order satırı = { …, note, lineTotalDecimal } (discount yok) — FARKLI. Bu const paket/masa içindir.
const orderLine = { id: 'masa-1-ab', title: 'Menemen', quantity: 2, options: [], extraDecimal: 0, discountDecimal: 0, note: '', lineTotalDecimal: 38 };
// Hesap yaşam döngüsü satırları (gerçek sözleşme gövdelerinden): id === lineId (yazma/okuma simetrisi),
// vatRate satırda dondurulmuş KDV oranı, metadata YAZAR DAMGALI dizi (hiç yazılmadıysa null).
// amounts = satır tutarının TAMSAYI minor unit kırılımı; lineTotalDecimal (ONDALIK) ile aynı satır toplamıdır
// (360 TL → gross 36000 kuruş). amountExponent YALNIZ bu bloğa uygulanır.
const tableLine5a = { id: 'masa-5-a1f2', lineId: 'masa-5-a1f2', productId: 'p_menemen', title: 'Menemen', quantity: 2, options: [], extraDecimal: 0, discountDecimal: 0, note: '', lineTotalDecimal: 360, vatRate: 10, amounts: amounts(36000, 0, 10), metadata: null };
// options[] = TİPLİ NESNE dizisi { id, title, price } (eskiden düz ad dizisiydi). price katalogtan
// gelir; ücretli bir seçenek lineTotalDecimal'ı yükseltir (platform hesaplar — elle ekleme).
// options[].vatRate = seçeneğin DONDURULMUŞ oranı; null = dondurulmamış → satırın vatRate'ine düşer
// (karışık oran İDDİA EDİLMEZ). Bu satır tek oranlı → amounts.perVat YOK.
const tableLine5b = { id: 'masa-5-b7c3', lineId: 'masa-5-b7c3', productId: 'p_turk_kahve', title: 'Türk Kahvesi', quantity: 1, options: [{ id: '1693060234511', title: 'Az şekerli', price: 0, vatRate: 10 }], extraDecimal: 0, discountDecimal: 20, note: 'az şekerli', lineTotalDecimal: 70, vatRate: 10, amounts: amounts(9000, 2000, 10), metadata: null };
// cancels[] satırı = aktif satır şekli + reason (SERBEST METİN → PII rıza kapısına tabi) + cancelledAt.
const tableCancel5 = { id: 'masa-5-c9d1', lineId: 'masa-5-c9d1', productId: 'p_ayran', title: 'Ayran', quantity: 1, options: [], extraDecimal: 0, discountDecimal: 0, note: '', lineTotalDecimal: 45, vatRate: 1, amounts: amounts(4500, 0, 1), metadata: null, reason: 'Müşteri vazgeçti', cancelledAt: 1768817913617 };
const packetLine9931 = { id: 'pkt-9931-x1', lineId: 'pkt-9931-x1', productId: 'p_lahmacun', title: 'Lahmacun', quantity: 1, options: [], extraDecimal: 0, discountDecimal: 0, note: '', lineTotalDecimal: 120, vatRate: 10, amounts: amounts(12000, 0, 10), metadata: [{ key: 'tse_ref', value: 'TSE-88213', by: 'kiosk' }] };
const packetPay9931 = { lineId: 'pkt-9931-pay-1', methodId: 'pm_kredi', title: 'Kredi Kartı', amount: 120, cash: false, isDiscount: false, metadata: null };
// data.lineChanges — SATIR DÜZEYİ DELTA (opsiyonel; yalnız satır değişiminde gelir → table.updated
// fixture'ında changed:'payment_added' olduğu için BİLEREK YOK). before/after şekli orders[] satırıyla
// BİREBİR AYNIDIR. ⚠️ Blok bir OPTİMİZASYONDUR, kaynak orders[] tam durumudur.
const packetLine9931Before = { ...packetLine9931, quantity: 2, lineTotalDecimal: 240, amounts: amounts(24000, 0, 10) };
const packetLineChanges = [
  { op: 'updated', lineId: 'pkt-9931-x1', before: packetLine9931Before, after: packetLine9931 },
  // ⚠️ KIRICI: 'moved_out' KALDIRILDI → 'removed' + removeReason ('moved' | 'deleted').
  // TEK KURAL: removeReason !== 'moved' → STORNO. 'moved' iken movedTo ZORUNLU gelir.
  { op: 'removed', lineId: 'pkt-9931-x9', removeReason: 'moved', movedTo: { type: 'table', id: 'masa-8' }, before: packetLine9931Before },
  // KISMİ DEVİR: satır KALIR (adedi düşer) → 'removed' HİÇ GELMEZ, 'updated' + movedTo + movedQuantity.
  // Yalnız tek satırlık removed kuralına bakan tüketici bunu "iptal edildi" okur (saha hatası).
  { op: 'updated', lineId: 'pkt-9931-x7', movedTo: { type: 'table', id: 'fisk-t2' }, movedQuantity: 4, after: { ...packetLine9931, quantity: 1 } },
];

export const EVENT_FIXTURES = [
  env('table.created', { tableId: 'masa-1', tableName: 'Masa 1', docNo: 12, desing: 'Bahçe', location: 'Masa 1', personCount: 2, customer: null, orders: [orderLine], total: 38, paid: 0, totalDiscount: 0 }, 'evt_table_created_1'),
  env('table.closed', { tableId: 'e4356402-aaaa', tableName: 'Masa 1', docNo: 5, desing: 'Bahçe', location: 'Masa 1', personCount: 0, orders: [{ id: 'masa-1-f308', title: 'Bellavista', quantity: 1, options: [], extraDecimal: 0, discountDecimal: 0, note: '', lineTotalDecimal: 13 }, { id: 'masa-1-4724', title: 'dondurma', quantity: 1, options: [{ id: '1693060234701', title: 'çilek', price: 0 }, { id: '1693060234702', title: 'oreo', price: 0 }], lineTotalDecimal: 4 }], total: 17, paid: 17, totalDiscount: 0, status: null, channel: 'TABLE' }, 'tableclosed_test_5'),
  env('packet.created', { packetId: '1780633662954', docNo: 42, orderCode: 'A12', total: 145, paid: 0, totalDiscount: 0, paymentNote: 'Kapıda nakit', isScheduled: false, scheduledDate: null, note: 'Zili çalma', entegrasyon: 'packet', orders: [{ id: 'ord_1', title: 'Lahmacun', quantity: 2, options: [{ id: '1693060234801', title: 'Acılı', price: 0 }, { id: '1693060234802', title: 'Bol soğan', price: 0 }], extraDecimal: 0, discountDecimal: 0, note: '', lineTotalDecimal: 60, product: { title: 'Lahmacun' } }], customer: { id: 'cust_9', name: 'Ahmet Yılmaz', phone: '05xxxxxxxxx', address: 'Atatürk Cad. No:5', addressDescription: '2. kat', region: 'Kadıköy', call: '05xxxxxxxxx' } }, 'evt_packet_created_1'),
  env('packet.closed', { packetId: 'YJyvBuxjDA31kdc7E3KQ', docNo: 3, channel: 'PACKET', entegrasyon: 'packet', status: 'Delivered', note: 'Sipariş Notu', paymentNote: 'nakit', total: 17, paid: 17, totalDiscount: 0, orders: [{ id: '1780875078783-32e1', title: 'Bellavista', quantity: 1, options: [], extraDecimal: 0, discountDecimal: 0, note: '', lineTotalDecimal: 13 }, { id: '1780875078783-4e12', title: 'dondurma', quantity: 1, options: [{ id: '1693060234701', title: 'çilek', price: 0 }], extraDecimal: 0, discountDecimal: 0, note: '', lineTotalDecimal: 4 }], customer: { id: '123456', name: 'Ahmet Bayrak', region: null, address: 'Adres', addressDescription: null, phone: '123456', call: '123456', latitude: null, longitude: null } }, 'packetclosed_test_1'),
  // ── Hesap yaşam döngüsü — gerçek sözleşme gövdelerinden birebir ──────────────────────
  // Zarfta YENİ `actor` alanı: { type:"staff"|"plugin"|"system", pluginId? } — data'nın DIŞINDA, opsiyonel.
  // Zarfta ayrıca sequence + sequenceScope (satış hattı) — bayat snapshot bunlarla elenir.
  // Gövde UPSERT'tir: orders[]/payments[] her zaman TAM listedir (delta değil).
  env('table.updated', { tableId: 'masa-5', tableName: 'Masa 5', docNo: 142, type: 'dine_in', desing: 'Salon', location: 'Masa 5', personCount: 2, currency: 'TRY', amountExponent: 2, orders: [tableLine5a, tableLine5b], cancels: [tableCancel5], payments: [{ lineId: 'masa-5-pay-1', methodId: 'pm_nakit', title: 'Nakit', amount: 200, cash: true, isDiscount: false, metadata: null }], total: 430, paid: 200, totalDiscount: 0, changed: 'payment_added' }, 'evt_table_updated_1', { type: 'staff' }, { sequence: 7, sequenceScope: LINE_TABLE5 }),
  // Bu örnekte değişikliği bir EKLENTİ yaptı → actor.pluginId. (Yazan eklentiye bu olay teslim EDİLMEZ.)
  env('packet.updated', { packetId: 'pkt-9931', docNo: 87, type: 'delivery', currency: 'TRY', amountExponent: 2, customer: { id: '5551112233', name: 'Ali Yılmaz', phone: '5551112233', address: 'Bağdat Cad. No:12 D:4', region: 'Kadıköy' }, orders: [packetLine9931], cancels: [], payments: [packetPay9931], entegrasyon: 'packet', scheduledDate: null, note: 'Zili çalmayın', total: 120, paid: 120, paymentNote: 'Kapıda kredi kartı', orderCode: 'TY-4471', isScheduled: false, totalDiscount: 0, changed: 'order_updated', lineChanges: packetLineChanges }, 'evt_packet_updated_1', { type: 'plugin', pluginId: 'pl_kiosk' }, { sequence: 4, sequenceScope: LINE_PACKET9931 }),
  // ⚠️ Masa geri açılınca YENİ KİMLİK alır ("Masa 5" → "Masa 5*") → tableId kapanıştakinden FARKLI;
  // bağ yalnız reopenedFrom.saleId üzerinden kurulur.
  // Geri açma hattı SÜRDÜRÜR (aynı sequenceScope, numara artar) — terminal kilidini yalnız bu olay açar.
  env('table.reopened', { tableId: 'masa-5-yildiz', tableName: 'Masa 5*', docNo: 142, type: 'dine_in', desing: 'Salon', location: 'Masa 5', personCount: 2, currency: 'TRY', amountExponent: 2, orders: [tableLine5a, tableLine5b], cancels: [tableCancel5], payments: [{ lineId: 'masa-5-pay-1', methodId: 'pm_nakit', title: 'Nakit', amount: 200, cash: true, isDiscount: false, metadata: null }], total: 430, paid: 200, totalDiscount: 0, reopenedFrom: { saleId: 'cl_8f2ad41b', docNo: 142, closedAt: 1768814613617 } }, 'evt_table_reopened_1', { type: 'staff' }, { sequence: 9, sequenceScope: LINE_TABLE5 }),
  // ⚠️ Pakette kimlik KORUNUR: packetId === reopenedFrom.saleId. (Gövde kısaltıldı — gerçekte
  // packet.updated ile aynı tam şekli taşır.)
  env('packet.reopened', { packetId: 'pkt-9931', docNo: 87, type: 'delivery', currency: 'TRY', amountExponent: 2, orderCode: 'TY-4471', entegrasyon: 'packet', total: 120, paid: 120, totalDiscount: 0, reopenedFrom: { saleId: 'pkt-9931', docNo: 87, closedAt: 1768816413617 } }, 'evt_packet_reopened_1', { type: 'staff' }, { sequence: 6, sequenceScope: LINE_PACKET9931 }),
  // ⚠️ KAPANMIŞ satışın KAYDI SİLİNDİ — *.deleted (devir) ile FARKLI olay. Gövde de farklı:
  // tableId/packetId YOK, kimlik saleId'de; orders/payments silinmeden önceki TAM kayıt.
  // (Bu iki fixture, yukarıdakilerden AYRI birer satış hattını temsil eder — kaydı silinmiş kapanmış satışlar.)
  env('table.closed_deleted', { saleId: '9f3c1a7e-aaaa', channel: 'TABLE', status: 'COMPLETED', closedAt: 1768810000000, deletedAt: 1768820000000, currency: 'TRY', amountExponent: 2, orders: [tableLine5a, tableLine5b], payments: [{ lineId: 'masa-5-pay-1', methodId: 'pm_nakit', title: 'Nakit', amount: 200, cash: true, isDiscount: false, metadata: null }] }, 'evt_table_closed_deleted_1', { type: 'staff' }, { sequence: 14, sequenceScope: LINE_TABLE_DELETED }),
  // packet.status_changed — gövde packet.updated ile AYNI şekil + status/previousStatus.
  // ⚠️ actor YOK (Firestore trigger yayınlar) → env()'e aktör geçilmez; isOwnEcho daima false.
  env('packet.status_changed', { packetId: 'pkt-9931', uuid: '9f3c1a7e-4b21-4c8e-9a55-7f2b1d0e6c31', docNo: 87, type: 'delivery', currency: 'TRY', amountExponent: 2, status: 'OnDelivery', previousStatus: 'Ready', orders: [packetLine9931], cancels: [], payments: [packetPay9931], entegrasyon: 'packet', total: 120, paid: 120, totalDiscount: 0 }, 'evt_packet_status_changed_1', undefined, { sequence: 7, sequenceScope: LINE_PACKET9931 }),
  // packet.close_aborted — table.close_aborted'ın PAKET karşılığı (birebir aynı sözleşme).
  // Hat SÜRER: aynı sequenceScope, sequence ARTMADAN (kapanış olmadığı için sayaç ilerlemez).
  // D1: ENTEGRASYON KANALI KALEM SİLME (integration/removeOrder) artık olay yayınlıyor.
  // Silinen satır cancels[]'a taşındığı için op CANCELLED'dır, removed DEĞİL.
  env('packet.updated', { packetId: 'fisk-p1', docNo: 91, type: 'delivery', currency: 'TRY', amountExponent: 2, orders: [], cancels: [], payments: [], entegrasyon: 'getir', total: 0, paid: 0, totalDiscount: 0, changed: 'order_cancelled', lineChanges: [{ op: 'cancelled', lineId: 'fisk-p1-26cc', quantity: 1 }] }, 'evt_packet_integration_removed_1', { type: 'system' }, { sequence: 5, sequenceScope: LINE_PACKET9931 }),
  env('packet.close_aborted', { packetId: 'pkt-9931', uuid: '9f3c1a7e-4b21-4c8e-9a55-7f2b1d0e6c31', docNo: 87, type: 'delivery', currency: 'TRY', amountExponent: 2, abortReason: 'underpaid', orders: [packetLine9931], cancels: [], payments: [packetPay9931], total: 271.17, paid: 250, totalDiscount: 0 }, 'evt_packet_close_aborted_1', { type: 'staff' }, { sequence: 8, sequenceScope: LINE_PACKET9931 }),
  env('packet.closed_deleted', { saleId: 'pkt-9931', channel: 'PACKET', status: 'COMPLETED', closedAt: 1768810000000, deletedAt: 1768820000000, currency: 'TRY', amountExponent: 2, orders: [packetLine9931], payments: [packetPay9931] }, 'evt_packet_closed_deleted_1', { type: 'staff' }, { sequence: 12, sequenceScope: LINE_PACKET_DELETED }),
  // Devir: hesap KAPANMADAN başka bir hesaba geçti (masa birleştirme).
  // Kapanış iptali: gate onayından SONRA kapanış düştü. Gövde table.updated ile AYNI + abortReason.
  // ⚠️ Hat SÜRER: aynı sequenceScope, sequence ARTMADAN (kapanış olmadığı için sayaç ilerlemez) →
  // aynı numara ikinci kez gelir; sıra defteri bunu 'apply' sayar (eşitlikte son gelen kazanır).
  env('table.close_aborted', { tableId: 'masa-5', uuid: '2434d66d-3d59-41a8-bf83-feba7d8086b1', tableName: 'Masa 5', docNo: 142, type: 'dine_in', desing: 'Salon', location: 'Masa 5', personCount: 2, currency: 'TRY', amountExponent: 2, orders: [tableLine5a, tableLine5b], cancels: [tableCancel5], payments: [{ lineId: 'masa-5-pay-1', methodId: 'pm_nakit', title: 'Nakit', amount: 200, cash: true, isDiscount: false, metadata: null }], total: 430, paid: 200, totalDiscount: 0, abortReason: 'underpaid' }, 'evt_table_close_aborted_1', { type: 'staff' }, { sequence: 11, sequenceScope: LINE_TABLE5 }),
  env('table.deleted', { tableId: 'masa-5', tableName: 'Masa 5', docNo: 142, type: 'dine_in', desing: 'Salon', location: 'Masa 5', personCount: 2, currency: 'TRY', amountExponent: 2, orders: [tableLine5a, tableLine5b], cancels: [tableCancel5], payments: [{ lineId: 'masa-5-pay-1', methodId: 'pm_nakit', title: 'Nakit', amount: 200, cash: true, isDiscount: false, metadata: null }], total: 430, paid: 200, totalDiscount: 0, deleteReason: 'merged', movedTo: { type: 'table', id: 'masa-8' } }, 'evt_table_deleted_1', { type: 'staff' }, { sequence: 11, sequenceScope: LINE_TABLE5 }),
  // Devir: satırlar müşterinin CARİ HESABINA aktarıldı.
  env('packet.deleted', { packetId: 'pkt-9931', docNo: 87, type: 'delivery', currency: 'TRY', amountExponent: 2, customer: { id: '5551112233', name: 'Ali Yılmaz', phone: '5551112233', address: 'Bağdat Cad. No:12 D:4', region: 'Kadıköy' }, orders: [packetLine9931], cancels: [], payments: [packetPay9931], entegrasyon: 'packet', scheduledDate: null, note: 'Zili çalmayın', total: 120, paid: 120, paymentNote: 'Kapıda kredi kartı', orderCode: 'TY-4471', isScheduled: false, totalDiscount: 0, deleteReason: 'moved_to_account', movedTo: { type: 'customer', id: '5551112233' } }, 'evt_packet_deleted_1', { type: 'staff' }, { sequence: 8, sequenceScope: LINE_PACKET9931 }),
  env('product.created', productData, 'evt_product_created_1'),
  env('product.updated', productData, 'evt_product_updated_1'),
  env('product.deleted', productData, 'evt_product_deleted_1'),
  env('category.created', categoryData, 'evt_category_created_1'),
  env('category.updated', categoryData, 'evt_category_updated_1'),
  env('category.deleted', categoryData, 'evt_category_deleted_1'),
  env('user.created', userData, 'evt_user_created_1'),
  env('user.updated', userData, 'evt_user_updated_1'),
  env('user.deleted', userData, 'evt_user_deleted_1'),
  env('customer.created', { customerId: 'cust_001', customer: customerSnap(0) }, 'evt_customer_created_1'),
  env('customer.updated', { customerId: 'cust_001', customer: customerSnap(0) }, 'evt_customer_updated_1'),
  // order_added orders[] satırı: { id, title, quantity, options, extra, note, lineTotalDecimal } — 'note' VAR, 'discount' YOK; paket/masa satırından FARKLI. Tutarlar ONDALIK TL. id = <customerId>_addorder_<lineId'ler ayraçsız bitişik>.
  // currency + amountExponent + orders[].amounts: bu olay da masa/paket ile AYNI payload modelinden
  // üretilir. ⚠️ amount/balance/lineTotalDecimal ONDALIK kalır — üs YALNIZ amounts.* içindir (9.9 TL → 990 kuruş).
  env('customer.order_added', { customerId: 'cust_001', customer: customerSnap(46.41), currency: 'TRY', amountExponent: 2, orders: [{ id: 'order_line_001', title: 'Espresso', quantity: 1, options: [], extraDecimal: 0, note: '', lineTotalDecimal: 9.9, vatRate: 10, amounts: amounts(990, 0, 10) }, { id: 'order_line_002', title: 'Cortado', quantity: 1, options: [], extraDecimal: 0, note: '', lineTotalDecimal: 13.9, vatRate: 10, amounts: amounts(1390, 0, 10) }], amount: 23.8, balance: 36.41 }, 'cust_001_addorder_order_line_001order_line_002'),
  // payment_added: amount/balance ONDALIK TL; orders[] = string id dizisi (toplu tahsilatta []). id = <customerId>_addpayment_<ödeme id>.
  env('customer.payment_added', { customerId: 'cust_001', customer: customerSnap(46.41), amount: 36.41, method: { id: 'a2-cash', title: 'nakit' }, balance: 0, orders: [], note: '' }, 'cust_001_addpayment_pay_77'),
  env('payment_method.created', paymentMethodData, 'evt_pm_created_1'),
  env('payment_method.updated', paymentMethodData, 'evt_pm_updated_1'),
  env('payment_method.deleted', paymentMethodData, 'evt_pm_deleted_1'),
  env('ingredient.created', ingredientData, 'evt_ing_created_1'),
  env('ingredient.updated', ingredientData, 'evt_ing_updated_1'),
  env('ingredient.deleted', ingredientData, 'evt_ing_deleted_1'),
  // purchase.granted — IAP satın alma tamamlandı (data PII'siz; id = <purchaseId>_granted, deterministik).
  env('purchase.granted', { purchaseId: '9b1f2c3d', pluginId: 'plugin_abc', type: 'one_time', productKey: 'premium_unlock', amount: 10000, currency: 'try' }, '9b1f2c3d_granted'),

  // messaging.message.status — DLR (yalnız istek sahibine hedefli). Sözleşme: runtime capability/messagingStatus.js;
  // id deterministik evt_msgst_<sha256(requestId|status)> — aynı raporun tekrarı aynı id ile gelir (dedupe kolay).
  env('messaging.message.status', { requestId: 'req_' + 'ab12cd34'.repeat(5), status: 'delivered', providerMessageId: 'wm_123' }, 'evt_msgst_5f1e9b2c1a2b3c4d'),

  // invoice.status — fatura durumu (yalnız istek sahibine hedefli). data şekli messaging.message.status ile AYNI:
  // { requestId, status, providerMessageId?, error? }; issued→paid ileri, void/failed terminal; at-least-once → zarf.id ile dedupe.
  env('invoice.status', { requestId: 'req_' + 'ef56ab78'.repeat(5), status: 'issued', providerMessageId: 'inv_2026_000042' }, 'evt_invst_8a2c4e6d1b3f5a7e'),
  // sale.unlocked — yalnız kilidin sahibine. Alanlar: firebase 869a8164d v3/plugins/notifications/saleUnlocked.js.
  env('sale.unlocked', { saleType: 'table', saleId: 'masa-12', closed: false, uuid: 'u-1', operations: ['order.add'], remainingOperations: ['payment.add'], documentNo: 'DOC-1', by: { role: 'manager' }, reason: null, revision: 43, at: 1781300000000 }, 'sale_unlocked_masa-12_43'),

  // ── Lifecycle webhook'ları — abonelik/scope GEREKMEZ; bağlı her kuruluma gelir. Payload'lar gerçek (frontend lib/lifecycle.ts). ──
  env('app.installed', { version: '1.1.3', scopes: ['orders:read', 'hooks:table.close'] }, 'evt_app_installed_1'),
  env('app.uninstalled', {}, 'evt_app_uninstalled_1'),
  env('subscription.activated', { interval: 'monthly', currentPeriodEnd: 1783374777006 }, 'evt_sub_activated_1'),
  env('subscription.past_due', {}, 'evt_sub_pastdue_1'),
  env('subscription.canceled', {}, 'evt_sub_canceled_1'),
  env('customer.redact', { customerId: 'cust-123', deletedAt: 1781200000000 }, 'evt_customer_redact_1'),
  env('delivery.degraded', { consecutiveDead: 10, windowFail: 22, windowOk: 1, openedAt: 1781200000000, hint: 'Endpoint art arda başarısız; düzeltip test event gönderin.' }, 'evt_delivery_degraded_1'),
  env('delivery.restored', { restoredAt: 1781205000000 }, 'evt_delivery_restored_1'),
  env('delivery.disabled', { openedAt: 1781000000000, disabledAt: 1781259200000, hint: 'Endpoint düzeldiyse portaldan yeniden etkinleştir veya test event gönder.' }, 'evt_delivery_disabled_1'),
  env('delivery.throttled', { cls: 'bulk', count: 37, eventType: 'product.updated', hint: 'Toplu güncellemeleri sadeleştir veya hacmi düşür.' }, 'evt_delivery_throttled_1'),
  // ✅ teyitli — v3 delivery/deliveryHealth.js notifyExhausted (alanlar + hint metni).
  env('delivery.exhausted', { deliveryId: 'evt_3c81d0aa_plg_7f12', eventType: 'packet.created', eventId: 'evt_3c81d0aa', attempts: 20, responseCode: 503, exhaustedAt: 1781300000000, hint: 'Bir olay tüm denemelerde 2xx almadı ve artık yeniden gönderilmeyecek. Kalıcı işleme hatasında 2xx dönüp hatayı kendi tarafınızda gösterin; nedeni giderince portal teslim kayıtlarından yeniden gönderin.' }, 'evt_delivery_exhausted_1'),
];
