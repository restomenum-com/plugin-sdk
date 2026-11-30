// fiscal.de — Almanya KassenSichV / TSE fiş imzalama capability'si.
// Tüketici: client.capabilities.invoke('fiscal.de', input) → FiscalDeResult (tip otomatik daralır).
// Sağlayıcı (TSE entegratörü): actionUrl'e gelen type:"capability" POST'unu
// verifyAndParseCapability<FiscalDePayload> ile işler, TSE'ye imzalatır ve sonucu SENKRON döner.
//
// ⚠️ invoice.issue ile KARIŞTIRMA: invoice.issue e-fatura/e-arşiv BELGESİ keser (TR/GİB, ASENKRON —
// invoice.status event'i). fiscal.de fişi TSE ile İMZALAR (DE/KassenSichV, SENKRON — yanıtta biter,
// asenkron durum event'i YOKTUR; /capabilities/fiscal.de/status ucu 404 döner).
//
// Mali blok fişe `receiptExtras` ile taşınır — tse.* namespace'inin sahibi capability:fiscal.de:provide
// scope'udur. İKİ YOL vardır ve ikisi de aynı bloğu üretir:
//   1) capability YANITI (bu dosya) — fişi kendi basan tüketici (kiosk) senkron alır,
//   2) kapanış gate'i yanıtı (models/hook.ts) — POS akışı.
// ⚠️ İKİ YOLDA DA scope YETMEZ: eklentinin o tenant'ta fiscal.de'nin BAĞLI sağlayıcısı olduğu da
// doğrulanır; değilse tse.* öğesi SESSİZCE düşer. Yazılmış bir key hiçbir yoldan ÜZERİNE YAZILAMAZ.
import type { CapabilityInvokeResult, CapabilityResponse, CapabilityError } from './capability.js';
import type { ReceiptExtra } from './hook.js';
import type { OrderLine } from './packet.js';

/** DSFinV-K Belegtyp. Yeni tip eklemek geriye-uyumludur (whitelist sunucuda). */
export type FiscalReceiptType = 'RECEIPT';

/**
 * İmzalanan satışın türü — platformdaki iki adisyon kanalı.
 *
 * ⚠️ **KAPSAM SINIRI: bu capability bugün YALNIZ `'packet'` kabul eder.**
 * `'table'` **bilinçli olarak** desteklenmeyen tipler listesindedir ve **ayrı bir hata koduyla**
 * reddedilir → masa satışları için capability yolu (ve oradan gelen `sequence`/`sequenceScope`)
 * bugün **mevcut değildir**. Masa kapanışında mali blok **kapanış gate'i** üzerinden taşınır
 * (`receiptExtras` — bkz. `models/hook.ts`).
 *
 * Tanınmayan bir değer → `400 plugin.fiscal.saleRequired`. Yeni tip eklemek additive'dir; aşağıdaki
 * `'table'` uyarıları tip yeniden açıldığında geçerli olacak **kalıcı** tuzaklardır.
 *
 * 🔴 **`'table'` kullanırken DİKKAT — `tableId` OTURUM-TEKİL DEĞİLDİR.** Kat planındaki masa kimliği
 * KALICIDIR: masa kapanınca kaynak silinir, aynı masa **aynı id ile** yeniden açılır; oturumları
 * ayıran şey `docNo`'dur. Dolayısıyla `fiscalSaleKey({type:'table', id:'masa-1'})` → `table:masa-1`
 * **dünkü oturumla bugünkünün anahtarı aynıdır**:
 *
 * > Masa-1 öğlen kapandı → Beleg 415 `table:masa-1` altında saklandı. Akşam aynı masada YENİ satış →
 * > sağlayıcı önceki kaydı bulup **öğlenki QR'ı replay eder**; akşamki satış hiç TSE imzası almaz.
 *
 * Sağlayıcıysanız: `table` kanalında tekleme anahtarına **oturum ayracı ekleyin** (`docNo` + iş günü —
 * POS kapanış yolunda anahtar zaten `receipt:<saleKey>:<işGünü>:<docNo>` biçimindedir). `packet`
 * kanalında bu sorun yoktur: paket id'si işlem-tekildir.
 */
export type FiscalSaleType = 'packet' | 'table';

/**
 * İmzalanan SATIŞ — tipli kaynak referansı (platform konvansiyonu: `target: {type, id}` ile aynı şekil).
 *
 * ⚠️ Bu alan **teklemenin anahtarıdır**: sağlayıcı bundan `packet:pkt_123` gibi bir `saleKey` türetir
 * ve aynı satışın POS kapanışı **ikinci Kassenbeleg kesmez** (tek Vorgang). Bu yüzden:
 * - **tiplidir** — anahtar `<tip>:<id>` önekiyle kurulur; ileride tip eklendiğinde çarpışma doğmaz;
 * - **zorunludur** — anahtarsız tekleme yoktur;
 * - **platform doğrular** — çağıranın tenant'ında yoksa istek `404` alır (varlık sızdırmamak için 403 değil).
 */
export interface FiscalSaleRef {
  type: FiscalSaleType;
  /**
   * Platformdaki adisyon kimliği — `packet` için `packetId`, `table` için `tableId`
   * (⚠️ `tableId` oturum-tekil DEĞİLDİR, bkz. {@link FiscalSaleType}).
   *
   * **≤100 karakter** ve **doküman id'si olarak kullanılabilir** olmalıdır: `/` içeremez, tek başına
   * `.` veya `..` olamaz, `__x__` (çift-alt-çizgi ile sarılmış) biçimi kabul edilmez. İhlalde
   * `400 plugin.fiscal.saleRequired`.
   */
  id: string;
}

/**
 * Sağlayıcı tarafı **kaynak** anahtarı — `packet:pkt_123`. Sağlayıcılar tip önekini elle
 * birleştirmesin diye vardır (önek atlanırsa farklı kanalların id'leri çarpışır).
 *
 * ⚠️ `packet` için bu anahtar **tek başına yeterlidir** (paket id'si işlem-tekil). `table` için
 * **YETERLİ DEĞİLDİR**: `tableId` kalıcıdır, oturum ayracını (`docNo` + iş günü) SİZ eklemelisiniz —
 * bkz. {@link FiscalSaleType}. Aksi hâlde önceki oturumun fişi yeni satışa replay edilir.
 */
export function fiscalSaleKey(sale: FiscalSaleRef): string {
  return `${sale.type}:${sale.id}`;
}

/** DSFinV-K ödeme tipi kırılımı. */
export type FiscalPaymentType = 'CASH' | 'NON_CASH';

/**
 * KDV oranı başına tutar kırılımı — **platform üretir**, tüketici göndermez.
 *
 * Kaynak: sipariş satırları × **satırın** KDV oranı (sepet satırında `taxRate` verilmişse o, yoksa
 * ürünün oranı — bkz. `CartLine.taxRate`). Satır-içi indirim düşülmüş tutar kullanılır; oranlar kova
 * kova toplanır ve **yüksek oran önce** sıralanır.
 */
export interface FiscalVatAmount {
  /**
   * Satırın KDV oranı (%). Platform bunu satış kaydından okur; **çözülemezse istek reddedilir**
   * (`400 plugin.fiscal.vatUnresolved` + `details.lines[]`) — sessiz varsayılan YOKTUR.
   *
   * **0–100** — platform bu aralıktaki her oranı taşır. Kaynak: sepet satırının opsiyonel `taxRate`'i
   * (varsa ürünün oranını EZER ve satırda dondurulur), yoksa ürünün oranı.
   *
   * ℹ️ DSFinV-K'da tanımlı oranlar 19 · 7 · 10.7 · 5.5 · 0'dır — ama bu **SAĞLAYICININ** daralmasıdır,
   * platformun değil: sağlayıcı liste dışı bir oranı kendi tarafında reddedebilir (`failed`).
   * Mali alanda oran TAHMİN EDİLMEZ.
   */
  vatRate: number;
  /**
   * CENT (integer) — 19.90 € → 1990. Ondalık ve **negatif** değer reddedilir
   * (`400 plugin.fiscal.amountsInvalid`). Storno/iade bu kanaldan imzalanamaz (satış satırları
   * negatif olamaz).
   */
  amount: number;
}

/**
 * Ödeme tipi başına tutar kırılımı — **platform üretir** (satışın `payments[]` satırları +
 * yöntem tanımındaki `cash` bayrağı). İşaretsiz yöntem `NON_CASH` sayılır; `isDiscount` satırları
 * **tahsilat değildir** ve bu kırılıma girmez (indirim, KDV tarafına ciro payıyla orantılı dağıtılır).
 */
export interface FiscalPaymentAmount {
  paymentType: FiscalPaymentType;
  /**
   * CENT (integer). Ondalık ve **negatif** değer reddedilir (`400 plugin.fiscal.amountsInvalid`).
   * Ödeme satırının yöntem tanımı yoksa istek reddedilir
   * (`400 plugin.fiscal.paymentUnresolved` + `details.payments[]`).
   */
  amount: number;
}

/**
 * client.capabilities.invoke('fiscal.de', …) girdisi.
 *
 * ⚠️ **TUTAR GÖNDERMEZSİNİZ.** KDV kırılımı (`amountsPerVatRate`) ve ödeme kırılımı
 * (`amountsPerPaymentType`) **platform tarafından satış kaydından türetilir** ve sağlayıcıya öyle
 * iletilir (bkz. {@link FiscalDePayload}). Neden: mali kayıt POS kaydıyla **birebir tutmak zorundadır**
 * (AO §146a / DSFinV-K) — tüketici beyanı ile POS kaydı ayrışırsa yanlış Zahlart/ciro beyanı doğar.
 *
 * Siz yalnız **hangi satış** olduğunu ve **idempotency** anahtarını verirsiniz.
 *
 * ℹ️ `amountsPerVatRate` / `amountsPerPaymentType` gönderirseniz **sessizce yok sayılır** (geçiş
 * penceresi); sonraki sürümde `400` olacak. `reference` / `referenceType` de aynı şekilde düşer.
 *
 * ⚠️ **Storno/iade bu kanaldan imzalanamaz** — tutarlar platform kaydından türetildiği ve satış
 * satırları negatif olamayacağı için.
 */
export interface FiscalDeInput {
  /**
   * ZORUNLU — imzalanan satış (bkz. {@link FiscalSaleRef}). Platform bunun çağıranın tenant'ında
   * var olduğunu doğrular; KDV/ödeme kırılımını BU kayıttan türetir; sağlayıcı da tekleme anahtarını
   * bundan kurar.
   */
  sale: FiscalSaleRef;
  /** Varsayılan 'RECEIPT'. */
  receiptType?: FiscalReceiptType;
  /**
   * ≤64, **opak** kasa/terminal kimliği. Sağlayıcı bunu kendi kasa eşlemesinde (DSFinV-K `Z_KASSE_ID`)
   * anahtar olarak kullanır — platform değeri **yorumlamaz**, sağlayıcıya olduğu gibi iletir.
   *
   * Çok terminalli kurulumda (kiosk-1, kiosk-2…) hangi cihazın fişi kestiğini ayırmak için verin.
   * Tanınmayan bir değer imzayı **engellemez** — sağlayıcı varsayılan kasaya düşer.
   */
  registerId?: string;
  /**
   * @deprecated **Sözleşmeden çıktı — GÖNDERMEYİN.** Platform bu alanı whitelist'lemez, gelirse düşer.
   * Serbest metin adisyon referansıydı (≤100); tipsiz ve opsiyonel olduğu için tekleme anahtarı olarak
   * GÜVENLİ DEĞİLDİ (adı "5" olan masa ile id'si "5" olan paket aynı anahtara düşerdi). Alan yalnız
   * yayınlanmış tipleri kırmamak için duruyor; bir sonraki major'da kaldırılacak.
   */
  reference?: string;
  /**
   * ZORUNLU (≤64). Aynı fişin iki kez imzalanması TSE'de mükerrer işlem = mali/yasal sorundur.
   * Parmak izi **`receiptType` + `sale`**'dir: aynı key + FARKLI satış → `409
   * plugin.fiscal.idempotencyKeyReused`. Eksik/boş/uzun → `400 plugin.fiscal.idempotencyKeyRequired`.
   * Eşzamanlı ikinci çağrı → `409 plugin.fiscal.duplicateInProgress`.
   *
   * **Replay:** aynı key ile ikinci çağrıda sağlayıcıya **yeni istek gitmez**; saklanan yanıt
   * (mali blok dahil) `idempotentReplay: true` ile döner. Satış bu arada kapanıp silinmiş olsa bile
   * replay çalışır — varlık kontrolü yalnız YENİ isteklerde koşar.
   */
  idempotencyKey: string;
}

/**
 * Senkron imza durumu.
 * - `signed` — TSE imzaladı, mali blok hazır (`receiptExtras` dolu)
 * - `ausfall` — **HATA DEĞİLDİR**: TSE arızası/erişilemez; işlem geçerli şekilde arıza modunda tamamlandı,
 *   KassenSichV fişe "Ausfall" basılmasını ister (`receiptExtras` tek öğe: `tse.ausfall`)
 * - `accepted` — **sonuç taşımaz** ve platform bunu **TERMİNAL SAYMAZ**: aynı `idempotencyKey` ile
 *   yapılan yeni çağrı sağlayıcıya **tekrar gider** (sağlayıcı onu `requestId` ile tekler).
 *   `receiptExtras` genellikle boştur.
 * - `failed` — sağlayıcının **iş reddi** (HTTP 200; sonuç `data.status` içindedir).
 *   Mali blok **taşınmaz** — imza atılmamıştır.
 */
export type FiscalDeStatus = 'accepted' | 'signed' | 'ausfall' | 'failed';

/**
 * Senkron sonuç — asenkron durum event'i YOKTUR (invoice.status muadili beklemeyin).
 *
 * `providerMessageId` = **Beleg-Nr** (sağlayıcının tx numarası).
 * `idempotentReplay: true` → saklanan yanıtın tekrarı; sağlayıcı yeniden çağrılmadı (blok yine dolu gelir).
 */
export interface FiscalDeResult extends CapabilityInvokeResult<FiscalDeStatus> {
  /**
   * Fişe basılacak mali blok — `signed`'da dolu, `ausfall`'da tek öğe (`tse.ausfall`), `failed`'da YOK.
   *
   * ⚠️ `tse.qr` **BYTE-KESİN** taşınır: kırpma / escape / satır kaydırma / normalize **YASAK** —
   * kırpılmış QR geçerli görünür ama doğrulanamaz (hiç QR olmamasından kötüdür). 2000 karakteri aşan
   * öğe **kırpılmaz, düşürülür**. `verified` işaretini platform üretir.
   * Sınırlar: {@link RECEIPT_EXTRA_LIMITS}.
   */
  receiptExtras?: ReceiptExtra[];
}

/**
 * Sağlayıcının aldığı doğrulanmış imza isteği (capability payload).
 *
 * ⚠️ Tüketici girdisiyle AYNI DEĞİLDİR: kırılımları **platform doldurur** (tüketici göndermez).
 * Sağlayıcı için değişen bir şey yok — alan adları ve anlamları aynı kalır, yalnız kaynağı platformdur.
 *
 * **Denge invariantı platformdadır:** `Σ amountsPerVatRate === Σ amountsPerPaymentType` garanti edilir.
 * En fazla **2 kuruşluk** yuvarlama artığı en büyük KDV kovasına emilir; üzeri veri tutarsızlığı sayılır
 * (`400 plugin.fiscal.amountsInvalid`) ve **imza atılmaz**. Sağlayıcının kendi denge kontrolü artık bir
 * **savunma katmanıdır** (tek doğruluk kaynağı değil).
 *
 * **Platform RETRY YAPMAZ** — tekrar denemenin sorumluluğu `idempotencyKey` (tüketici) ve `requestId`
 * (sağlayıcı) ile iki taraftadır.
 */
export interface FiscalDePayload {
  /**
   * İmzalanan satış — **platformca doğrulanmıştır** (çağıranın tenant'ında var). Tekleme anahtarını
   * bundan kurun: `fiscalSaleKey(payload.sale)`.
   */
  sale: FiscalSaleRef;
  receiptType?: FiscalReceiptType;
  /** Tüketicinin verdiği opak kasa/terminal kimliği (≤64) — platform yorumlamadan iletir. */
  registerId?: string;
  /**
   * PLATFORM doldurur: sipariş satırları × satırın KDV oranı (satır-içi indirim düşülmüş; kova kova
   * toplanır, **yüksek oran önce**). (Eski notumuzdaki "1–50 satır" sınırı canlı sözleşmede yok —
   * doğrulanmadı.)
   */
  amountsPerVatRate: FiscalVatAmount[];
  /** PLATFORM doldurur: ödeme satırları + yöntemin `cash` bayrağı → CASH/NON_CASH. */
  amountsPerPaymentType: FiscalPaymentAmount[];
  /**
   * **Satış satırlarının tam listesi** — şekil kapanış gövdesindeki
   * `orders[]` ile **birebir aynıdır** ({@link OrderLine}); DSFinV-K satır ayrıntısı (ARTIKELTEXT
   * vb.) için kullanılır. `amountsPerVatRate` bunun KDV kovası özetidir — ikisi aynı satışı anlatır.
   *
   * ⚠️ **YA TAM YA HİÇ — KIRPILMAZ.** Satış **200 satırı** aşarsa liste **hiç konmaz** ve bunun
   * yerine {@link FiscalDePayload.linesOmitted} gelir. Dolayısıyla:
   * - alan **yoksa** → "satır yok" DEĞİL, "liste verilmedi" demektir (`linesOmitted`'a bak),
   * - alan **varsa** → satışın **tamamıdır**, eksik satır olmaz.
   *
   * Alan gelmediğinde satır ayrıntısı gerekiyorsa `tables/get` · `packets/get` ile çekin.
   */
  lines?: OrderLine[];
  /**
   * {@link FiscalDePayload.lines} neden konmadı. Tek değer: `'too_many_lines'` (>200 satır).
   * Alan geldiğinde `lines` **kesinlikle yoktur** — ikisi birlikte gelmez.
   */
  linesOmitted?: 'too_many_lines';
  /**
   * **Satışın kaçıncı durum değişikliği**. Zarftaki `sequence` ile **aynı
   * sözleşme**: `sequenceScope` içinde **monoton**, atlanan numara **olabilir**, geri sarmaz.
   *
   * ⚠️ **OPSİYONEL — çözülemezse alan HİÇ KONMAZ** (`null` da gelmez): uydurma numara yayınlamaktansa
   * "bilinmiyor" denir. Alan yoksa o istek için sıra karşılaştırmasını **atla**.
   */
  sequence?: number;
  /**
   * Satış hattının **opak** kimliği (`sq_` önekli). Karşılaştırma **daima aynı scope içinde**
   * yapılır; farklı scope'lar arasında sıra ilişkisi **tanımsızdır**.
   */
  sequenceScope?: string;
  /** @deprecated Sözleşmeden çıktı — platform göndermez (bkz. {@link FiscalDeInput.reference}). */
  reference?: string;
}

/**
 * Sağlayıcının senkron yanıtı — ortak capability yanıtını **mali blokla** genişletir.
 *
 * ⚠️ Jenerik `capabilityResponse()` yardımcısı yalnız `{status, providerMessageId, error}` kurar;
 * onunla yanıt üreten sağlayıcı `receiptExtras`'ı **kendi elinde düşürür**. fiscal.de'de
 * {@link fiscalResponse} kullanın.
 */
export interface FiscalDeProviderResponse extends CapabilityResponse<FiscalDeStatus> {
  receiptExtras?: ReceiptExtra[];
}

/**
 * fiscal.de sağlayıcı yanıtı kurar (mali bloğu taşıyan `capabilityResponse`).
 *
 * ```ts
 * // imzalandı:
 * return res.json(fiscalResponse('signed', { providerMessageId: belegNr, receiptExtras }));
 * // TSE arızası — HATA DEĞİL:
 * return res.json(fiscalResponse('ausfall', {
 *   receiptExtras: [receiptExtra('tse.ausfall', 'TSE-Ausfall: Beleg ohne TSE-Signatur')],
 * }));
 * // iş reddi (imza ATILMADI) — blok taşınmaz:
 * return res.json(fiscalResponse('failed', { error: { code: 'unrecognized_vat_rate' } }));
 * ```
 *
 * ℹ️ `error.code` **sağlayıcıya aittir** (serbest); platformun `plugin.fiscal.*` HTTP hata ailesiyle
 * karıştırmayın. Platform tarafındaki `plugin.fiscal.invalidVatRates` /
 * `plugin.fiscal.invalidPaymentTypes` kodları **sözleşmeden kaldırıldı** (ilgili alanlar artık
 * tüketiciden alınmıyor).
 */
export function fiscalResponse(
  status: FiscalDeStatus,
  options: {
    providerMessageId?: string;
    error?: CapabilityError;
    receiptExtras?: ReceiptExtra[];
  } = {},
): FiscalDeProviderResponse {
  const response: FiscalDeProviderResponse = { status };
  if (options.providerMessageId !== undefined) response.providerMessageId = options.providerMessageId;
  if (options.error !== undefined) response.error = options.error;
  if (options.receiptExtras !== undefined) response.receiptExtras = options.receiptExtras;
  return response;
}
