// Paket/masa kanonik şekli — packets/get, packets/open, tables/get ve packet.created `data` aynı aileyi taşır.
// Sözleşme EKLEMELİ (additive) genişler: bilinmeyen alan = yok say (index signature ile ileriye dönük uyum).
import type { LineMetadataInput, LineMetadataItem } from './common.js';
import type { CartLine } from './cart.js';
import type { CancelledLine } from './event.js';
import type { LineAmounts } from './amounts.js';

/**
 * Satışın **tüketim biçimi** — yerinde mi tüketildi, gel-al mı, adrese mi gitti.
 *
 * Bu bilgi yalnız satışın alındığı yüzeyde doğar; platform başka hiçbir alandan türetemez. Mali oran
 * (Almanya'da yerinde %19 / götürü %7) ve raporlama bu ayrıma bakar.
 *
 * ⚠️ **`deliveryType` / `restaurantDelivery` ile karıştırma:** onlar *kim teslim ediyor* sorusunun
 * cevabıdır (Trendyol `STORE`/`GO`, restoran kuryesi), tüketim biçimi değildir.
 * ⚠️ **`fiscal.de` `sale.type` ile karıştırma:** o, hangi **koleksiyondaki** satışın imzalanacağını
 * söyler (bkz. `FiscalSaleType`). `"table"` bu alanın geçerli bir değeri **değildir** ve normalize
 * edilmez — yanlış beslenirse okuma yanıtında `null` döner.
 *
 * Not: manifest/scope katalogu DEĞİLDİR (backend `_shared/catalog.ts` aynası gerekmez); satış kaydının
 * bir alanıdır.
 */
export const SALE_TYPES = ['dine_in', 'takeaway', 'delivery'] as const;
/** `dine_in` (yerinde tüketim) · `takeaway` (gel-al) · `delivery` (adrese teslim). */
export type SaleType = (typeof SALE_TYPES)[number];

/**
 * Sipariş satırında **seçilmiş** bir ürün seçeneği (okuma şekli).
 *
 * Yazarken seçeneği `{ id }`, `{ title }` ya da düz string ile **beyan edersin**; okurken platform
 * her zaman bu üç alanı birden döndürür — fiyat **katalogtan** çözülür (bkz. {@link CartOptionInput}).
 *
 * Aynı şekil TÜM okuma yüzeylerinde geçerlidir: `packets/get` · `tables/get` ·
 * `packet.*` / `table.*` olayları (`created`/`updated`/`closed`/`deleted`/`reopened`/`closed_deleted`) ·
 * `packet.cancelled` · `customer.order_added` · hook `includeData` gövdesi · callback servisi ·
 * ve iptal listesi `cancels[]`.
 */
export interface OrderOption {
  /** Katalogdaki seçenek kimliği (`products/get` → `options[].choices[].id`). */
  id: string;
  /** Seçenek adı (örn. `"Ekstra Peynir"`). */
  title: string;
  /**
   * Katalogtan okunan birim fiyat (**ONDALIK** — `amounts` gibi minor unit DEĞİL). **Platform
   * belirler** — yazarken beyan edilemez. Satır toplamına platformca dahildir; `lineTotalDecimal` üzerine
   * ayrıca ekleme yapma.
   */
  price: number;
  /**
   * Seçeneğin **dondurulmuş** KDV oranı (%) — yazım anında sabitlenir, menü sonradan değişse bile
   * geçmiş satış sabit kalır.
   *
   * `null` = **dondurulmamış**: o seçenek satırın `vatRate`'ini kullanır ve karışık oran **iddia
   * edilmez**. Eski satırlarda ve entegrasyon kanallarının açtığı paketlerde `null` gelir (oran
   * dondurma yalnız panel `addOrder` ve eklenti sepet uçlarında yapılır).
   *
   * Satırdaki bir seçenek ürünün oranından **farklı** bir orana sahipse satır karışık oranlıdır →
   * {@link LineAmounts.perVat} kova kırılımı gelir.
   */
  vatRate?: number | null;
  /** İleriye dönük (additive) alanlar — tanımadığın alanı yok say. */
  [extra: string]: unknown;
}

// Sipariş kalemi (cart satırı).
export interface OrderLine {
  /** Satır kimliği — okuma yanıtında `lineId` ile AYNI değerdir (yazma/okuma simetrisi). */
  id: string;
  /**
   * **Kalıcı satır kimliği** — yazmada gönderdiğin `CartLine.lineId`; göndermediysen platform üretir.
   * Bu sürümden önce yazılmış ya da panelden girilmiş satırlarda `null` döner ("bilinmiyor"); kimlik
   * **uydurulmaz**.
   */
  lineId?: string | null;
  /**
   * Yazmada iliştirilen opak korelasyon alanı — **yazar damgalı `{ key, value, by }` dizisi**
   * (bkz. {@link LineMetadataItem}); alan hiç yazılmamışsa `null`. Kendi öğelerini `by` ile ayıkla:
   * aynı satırda başka eklentilerin öğeleri de bulunur.
   *
   * **Görünürlük:** tenant içi korelasyon verisidir → `orders:read` **yeterlidir**, müşteri-PII rızası
   * **gerekmez** ve alan push kanallarında (webhook fan-out'u, hook çağrısı) **silinmez**. `note` /
   * `paymentNote` / iptal `reason` bu kapsamda değildir — onlar rıza kapısında kalır.
   */
  metadata?: LineMetadataItem[] | null;
  title: string;
  /**
   * Adet. ⏳ **Tip garantisi (sandbox'ta yayında, production'a çıkmadı):** her zaman **sonlu bir
   * sayıdır** — string değerler ayrıştırılır (**virgül** ondalık ayırıcı toleranslı), boş/çözülemeyen
   * değer ve **eksik alan `1`'e** düşer (payload'dan **düşmez**), açık `0` **korunur**.
   *
   * ℹ️ Fallback neden `1`? Aynı satırın `lineTotalDecimal`'ı eksik adedi **1** kabul ederek
   * hesaplanır; `0` deseydik gövde kendini yalanlardı (`{ quantity: 0, lineTotalDecimal: 100 }`). **Yuvarlama yapılmaz**
   * — `quantity` para değildir, kilo bazlı satır ikiden fazla ondalık taşıyabilir.
   */
  quantity: number;
  /**
   * Seçilen seçenekler — **tipli nesne dizisi** (bkz. {@link OrderOption}).
   *
   * ⚠️ **KIRICI DEĞİŞİKLİK:** bu alan eskiden `string[]` (yalnız adlar) idi; artık her öğe
   * `{ id, title, price }` taşır. Yalnız ad gerekiyorsa `options.map(o => o.title)` yaz.
   * Seçenek fiyatı satır toplamına platformca dahil edilir — `lineTotalDecimal`'a elle EKLEME.
   */
  options?: OrderOption[];
  /**
   * Satır ekstrası — **ONDALIK**.
   *
   * ⚠️ **KIRICI (⏳ sandbox'ta canlı, production'a dağıtılmadı): alan `extra` → `extraDecimal`.**
   * Satır düzeyinde **aynı ad iki farklı para ölçeğinde** yaşıyordu (`extra` ondalık,
   * `amounts.extra` minor unit) ve hangisinin hangi ölçekte olduğunu söyleyen bir alan yoktu:
   * kökteki `amountExponent: 2`'yi görüp satırdaki `discount`'ı 100'e bölen entegratör
   * 12,60 ₺ yerine 0,126 ₺ yazardı — ve mali tüketici satırı **imzaladığı** için sapma geri
   * alınamazdı. **Eski adlar kaldırıldı**; `amounts` minor unit'in **tek otoritesidir**.
   *
   * ⏳ **Tip garantisi:** her zaman sonlu bir sayı; string ayrıştırılır (virgül toleranslı),
   * boş/çözülemeyen değer ve eksik alan **`0`**'a düşer (alan payload'dan **düşmez**).
   */
  extraDecimal?: number;
  /** Satır indirimi — **ONDALIK**. ⚠️ Eski adı `discount` (bkz. {@link OrderLine.extraDecimal}). */
  discountDecimal?: number;
  note?: string;
  /**
   * Satır toplamı (Restomenum hesaplar) — **ONDALIK**. Minor-unit karşılığı: `amounts.gross`.
   *
   * ⚠️ **KIRICI:** eski adı `lineTotal` (bkz. {@link OrderLine.extraDecimal}).
   *
   * ⏳ **Kapanış kaydında da mühürlenir:** kapanan satışın kaydındaki (`closedTables`) kalemler artık
   * **kapanış anındaki** tutarı taşır (sonradan hesaplanmaz). **İleriye dönük alandır** — daha önce
   * kapanmış kayıtlarda **yoktur** ve geriye dönük doldurulamaz.
   */
  lineTotalDecimal: number;
  /**
   * Satırın KDV oranı (%) — ürünün oranından dondurulur. `amounts.perVat` YOKKEN satırın tek oranı
   * budur; `options[].vatRate: null` gören seçenekler de bu orana düşer.
   */
  vatRate?: number;
  /**
   * Satır tutarlarının **tamsayı minor unit** kırılımı (bkz. {@link LineAmounts}) — `base`, `options`,
   * `extra`, `discount`, `timer`, `gross`, `net`, `vat` (+ karışık oranlı satırda `perVat[]`).
   *
   * Belgedeki `amountExponent` **yalnız bu blok** için geçerlidir; `lineTotalDecimal`/`extraDecimal`/
   * `discountDecimal`/`options[].price` ondalık kalmaya devam eder (adlarındaki `Decimal` soneki
   * bunu görünür kılar). Tenant'ın para birimi çözülemezse ya da satırın
   * verisi bozuksa alan **hiç gelmez** → ondalık alanlara geri düş.
   */
  amounts?: LineAmounts;
  /**
   * Tam ürün objesi — yalnız bazı kanallarda (entegrasyon / ileri tarihli sipariş) eklenir;
   * manuel pakette gelmez. En az `title` taşır.
   */
  product?: { title?: string; [extra: string]: unknown };
  /** İleriye dönük (additive) alanlar — tanımadığın alanı yok say. */
  [extra: string]: unknown;
}

/**
 * Ödeme satırı — `packets/get`, `tables/get` ve `packet.created` `data`'sında **BİREBİR AYNI** allowlist
 * ile döner (runtime tek kaynak: `mapPayments`). İç alanlar (`created` = personel adı/uid, `log`,
 * `description`, satır id'si) **DÖNMEZ**.
 */
/**
 * Ödeme satırı — **YAZMA** şekli. Okuma şeklinden ({@link PaymentLine}) FARKLIDIR: alan adları
 * `id`/`price`, ve `cash` gönderilmez (yöntem tanımından türetilir).
 *
 * DÖRT yazma ucunun ORTAK şeması: `packets/create` ve `tables/create` ödemeyi **açılışla birlikte**
 * alır (ikisinde de opsiyonel, ≤20 satır); sonradan değiştirmek için `packets/update-payments` /
 * `tables/update-payments` — bunlar listeyi **tamamen değiştirir**.
 *
 * ⚠️ `id` tenant'ın GERÇEK ödeme yöntemi id'si olmalı (`payment-methods/list`) — uydurma id
 * `unknown_payment_method`, tenantta hiç yöntem tanımlı değilse `no_payment_methods_configured`
 * ile **400** alır. Tek istisna: `isDiscount: true` satırlar doğrulamadan muaftır (markalı platform
 * indirimi) ve o satırlarda `title` ZORUNLUDUR.
 *
 * `paid` sunucuda toplanır; **`paid > total` → 400**. Ödeme doğrulaması `docNo` tüketiminden ÖNCE
 * koşar — hatalı istek fiş numarası yakmaz. `paid == total` olsa bile hesap **kapanmaz** (kapanış
 * çekirdek akıştadır).
 */
export interface PaymentWriteLine {
  /**
   * Tenant'ın ödeme **YÖNTEMİ** id'si (`payment-methods/list`). İndirim satırlarında serbest.
   *
   * ⚠️ **Satır kimliği DEĞİLDİR.** Bu alan ödeme *yönteminin* kimliğidir (nakit/kart tanımı) ve yerli
   * akışlarda satır uuid'si de taşıyabilir — polimorfiktir. Kalıcı satır kimliği ayrı `lineId`
   * alanındadır; `id`'nin anlamı değişmedi.
   */
  id: string;
  /** Satır tutarı (ana birim, ör. 10.75). Yalnız `price > 0` satırlar saklanır. */
  price: number;
  /**
   * **Kararlı satır kimliği** — `CartLine.lineId` ile AYNI kurallar (**8–64** karakter, saf rakam
   * REDDEDİLİR, alfanümerik
   * başlar, `A-Z a-z 0-9 . _ : -`; `kuver`/`new` rezerve; istek içinde tekrar edemez → 400; iptal
   * edilmiş satırın kimliğini yeniden beyan → 409 `lineId belongs to a cancelled line`).
   * Göndermesen bile **her ödeme satırı kalıcı bir `lineId` alır** (platform üretir, `pay-` önekli —
   * önceden ödeme kaydının kimliği hiç yoktu).
   *
   * ⚠️ Ödemeler de full-replace'tir → {@link CartLine.lineId} **altın kuralı burada da geçerlidir**:
   * kimliği her istekte yeniden beyan etmezsen satır "silinmiş" sayılır ve üzerindeki tüm `metadata`
   * (başka eklentilerinki dahil) onunla gider.
   */
  lineId?: string;
  /**
   * Ödeme satırına iliştirilen opak korelasyon alanı — **`{ key, value }` dizisi** (düz map DEĞİL;
   * bkz. {@link LineMetadataInput}). Ör. terminal izi, TSE işlem no.
   */
  metadata?: LineMetadataInput[];
  /**
   * Normal satırlarda YOK SAYILIR — `title`/`cash`/`noreport` tenant'ın yöntem kaydından türetilir;
   * indirim satırlarında ZORUNLU (markalı başlık korunur).
   */
  title?: string;
  /** `true` → indirim satırı (tahsilat değil); yöntem doğrulamasından muaf. */
  isDiscount?: boolean;
  /** İleriye dönük (additive) alanlar. */
  [extra: string]: unknown;
}

export interface PaymentLine {
  /**
   * **Kalıcı satır kimliği** (yöntem id'si DEĞİL). Panel/yerli akışta veya bu sürümden önce yazılmış
   * satırlarda `null` döner. ⚠️ `payments[].id`'ye **fallback yapılmaz**: o alan yöntem id'si de
   * olabildiği için "satır kimliği" diye göstermek iki farklı satırı aynı kimlikle gösterirdi —
   * kimlik uydurmak yerine "bilinmiyor" denir.
   */
  lineId?: string | null;
  /**
   * Yazmada iliştirilen opak korelasyon alanı — **yazar damgalı `{ key, value, by }` dizisi**
   * (bkz. {@link LineMetadataItem}); yoksa `null`. `orders:read` ile döner, PII rızası gerekmez.
   */
  metadata?: LineMetadataItem[] | null;
  /** Tenant'ın ödeme yöntemi id'si — tanımlı bir yönteme bağlı değilse `null` (satır uuid'si sızdırılmaz). */
  methodId: string | null;
  /** Yöntem başlığı (tenant tanımı) — gösterim içindir; nakit ayrımı için GÜVENME, `cash`'i oku. */
  title: string;
  /** Satır tutarı. */
  amount: number;
  /**
   * Yöntem **nakit mi** — mali CASH/NON_CASH ayrımının TEK doğru kaynağı. `methodId`/`title`
   * METNİNDEN çıkarma ("29-cash" gibi id'ler tenant'a özeldir). Tenant tanımında işaretli değilse `false`.
   */
  cash: boolean;
  /**
   * `true` → **indirim** satırı (tahsilat DEĞİL). İndirim satırları listede **KALIR** →
   * `sum(amount) === paid` invariantı korunur; `totalDiscount` bu satırlardan türetilir.
   */
  isDiscount: boolean;
  /** İleriye dönük (additive) alanlar. */
  [extra: string]: unknown;
}

/**
 * Pakete gömülü müşteri — `customers/*` ile **AYNI PII kuralıyla** kırpılır:
 * `customers:read` scope'u + tenant consent yoksa PII alanları (`name`/`phone`/`address`/email/tckn/vergino)
 * silinir; `id` (ve `region`/`call`/`addressDescription`) kalır. Alanları `undefined` varsay.
 */
export interface PacketCustomer {
  id: string;
  /** PII — consent yoksa silinir. */
  name?: string | null;
  /** PII — consent yoksa silinir. */
  phone?: string | null;
  /** Çağrı numarası (telefon benzeri). */
  call?: string | null;
  /** PII — consent yoksa silinir. */
  address?: string | null;
  /** Adres tarifi/not. */
  addressDescription?: string | null;
  /** Kaba bölge etiketi — PII **değil**, consent'siz de gelir. */
  region?: string | null;
  /** İleriye dönük (additive) alanlar. */
  [extra: string]: unknown;
}

// Paket/masa hesabı (packets/get + tables/get response + packet.created `data`).
export interface Packet {
  /**
   * Paket kimliği. Action/iframe etkileşiminde `target.id` ile gelir; `packets.get(packetId)` ile çekilir.
   * (Kanonik ad `packetId`'dir — `id` DEĞİL.)
   *
   * ⚠️ **Doküman kimliğidir, satışın ömürlük kimliği DEĞİL** — kapanışta değişir. Ömürlük kimlik için
   * {@link Packet.uuid}.
   */
  packetId: string;
  /**
   * ⏳ **SANDBOX'ta yayında, PRODUCTION'a çıkmadı.** **Satışın ömür boyu sabit kimliği.**
   *
   * Bir satış yaşam döngüsü boyunca üç farklı **doküman** kimliği taşır (açık masa `masa-300`, geri
   * açılmış masa `masa-300*`, kapanış kaydı bir UUID) — tüketiciler bunları ilişkilendiremediği için
   * aynı satışı **üç ayrı kayıt** sanıyordu. `uuid` bu bağı kurar.
   *
   * Değer kapanışta **kapanış kaydının doküman kimliği** olur (`closedTables/{uuid}`).
   *
   * ⚠️ **KIRICI — `table.closed` artık masa slug'ı taşıyor:** olayın `tableId`'si eskiden kapanış
   * kaydının doküman kimliğiydi (`d00b9cad…`), **artık konum slug'ı** (`masa-901`) — böylece
   * `table.updated` → `table.closed` → `table.reopened` akışı **aynı `tableId` ile gruplanır**.
   * Kapanış **kaydına** erişmek için `tableId`'yi değil **`uuid`'yi** kullan (`closedTables/{uuid}`);
   * `uuid`'si olmayan eski satışlarda bu bağ **tamamen kapanır** (bilinçli kabul).
   * ℹ️ **Paket kanalı DEĞİŞMEDİ:** `packet.closed` eskisi gibi kapanış kaydının doküman kimliğini taşır.
   *
   * Yaşam döngüsü: kapanışta **korunur** · geri açmada **korunur** · boş masaya taşımada **korunur**
   * (masa bir konum, satış bir kayıttır) · dolu masaya taşımada (birleştirme) **hedefinki geçerlidir**
   * (kaynak `*.deleted` alır, `movedTo` ile hedefe bağlanır).
   *
   * ⚠️ Eski dokümanlarda alan **düşmez, `null` gelir** ("uuid yok" ile "uuid gelmedi" ayırt edilebilir).
   * ⚠️ **Satır uuid'leri ayrı konudur:** `orders`/`payments`/`cancels` içindeki uuid alanları geri açmada
   * yenilenmeye devam eder — satırı `lineId` ile izle.
   *
   * Yüzeyler: `table.*` / `packet.*` olayları · `tables/open` · `packets/open`.
   */
  uuid?: string | null;
  docNo?: number;
  /**
   * **Tüketim biçimi** (bkz. {@link SaleType}) — `packets/create` ile opsiyonel gönderilir,
   * `packets/update` ile güncellenebilir.
   *
   * Okumada: kanal/eklenti doldurmuşsa değer; **eski satış ya da alanı doldurmayan kanalda `null`**
   * ("bilinmiyor" — sessizce bir biçime düşürülmez). Masa hesaplarında (`tables/*`) **daima
   * `"dine_in"`** (türetilir; `tables/create` bu alanı almaz — çelişkili beyan kabul edilmez).
   */
  type?: SaleType | null;
  /** Sipariş kanalı — **STRING kod** (`"packet"` | `"yemeksepeti"` | `"getir"` | `"trendyol"` …), obje DEĞİL. */
  entegrasyon?: string;
  /** Kanal sınıfı (`"PACKET"` | `"TABLE"` …) — bazı yanıtlarda/event'lerde gelir. */
  channel?: string;
  /** Sipariş durumu (örn. `"Delivered"`) — kapanış/güncel durumda dolu, aksi halde `null`. */
  status?: string | null;
  /**
   * Belgenin para birimi — **ISO-4217** (`"TRY"`). Tenant'ın para birimi çözülemezse alan **hiç
   * konmaz** (uydurulmaz).
   */
  currency?: string;
  /**
   * `amounts.*` tamsayılarının ondalık basamak sayısı (TRY → `2`, yani kuruş).
   *
   * ⚠️ **YALNIZ `amounts.*` için.** `total`, `paid`, `lineTotal`, `payments[].amount`,
   * `options[].price` **ONDALIKTIR** ve değişmemiştir — üssü onlara uygularsan 100 kat sapma alırsın.
   * Özet uçlarında (`tables/open`, `packets/open`) minor-unit alan olmadığı için bu alan **hiç
   * gönderilmez**; orada yalnız `currency` gelir (bilinçli asimetri).
   */
  amountExponent?: number;
  /** Hesap toplamı — **ONDALIK** (minor unit değil). */
  total: number;
  /** Tahsil edilen — **ONDALIK**. */
  paid: number;
  totalDiscount?: number;
  paymentNote?: string;
  /** Platform sipariş kodu — opsiyonel (entegrasyon kanalları). */
  orderCode?: string;
  /** İleri tarihli teslim mi — opsiyonel. */
  isScheduled?: boolean;
  /** İleri tarihli teslim zamanı (epoch ms) — opsiyonel. */
  scheduledDate?: number | null;
  /** Müşteri/sipariş notu — opsiyonel. */
  note?: string;
  orders: OrderLine[];
  /**
   * İptal edilmiş kalemler — aktif `orders[]`'dan düşenler. `packets/get` yanıtında ve hesap yaşam
   * döngüsü olaylarının gövdesinde gelir; satır şekli aktif satırla aynıdır + `reason` (SERBEST
   * METİN → PII rıza kapısına tabi) + `cancelledAt`.
   */
  cancels?: CancelledLine[];
  /**
   * Ödeme kırılımı — `packets/get` yanıtında ve `packet.created` `data`'sında gelir (bkz.
   * {@link PaymentLine}). İndirim satırları dahil olduğundan `sum(amount) === paid`. Tahsilat yoksa boş.
   */
  payments?: PaymentLine[];
  /**
   * ⏳ **İPTAL EDİLEN tahsilatlar** (sandbox'ta canlı, production'a dağıtılmadı) — {@link PaymentLine}
   * ile **birebir aynı şekil**, yeni bir tip öğrenmene gerek yok.
   *
   * Neden: satır void'i (`cancels[]`) yayınlanırken ödeme void'inin yayınlanmaması doğrudan bir
   * asimetriydi — iptal edilmiş bir tahsilat tüketiciye hiç görünmüyor, defterdeki "ödenmiş" tutar
   * POS'takinden sapıyordu. ⚠️ `paid` **aktif** ödemelerin toplamıdır; bu liste ona **dahil değildir**.
   */
  cancelPayments?: PaymentLine[];
  /** Gömülü müşteri — PII-gated (bkz. {@link PacketCustomer}). */
  customer?: PacketCustomer;
  /**
   * İmzalı durum-bildirim URL'leri — YALNIZ `packets:status` scope'u + `packet.created` event'inde gelir
   * (`packet.closed`'da YOK; `packets/get` yanıtında da gelmez). Paket durumunu Restomenum'a bildirmek için
   * ilgili URL'e POST at. URL'ler token + exp taşır (imzalı). Gerçek sandbox event'inden doğrulandı (§18.3).
   */
  callbackUrls?: { pickup: string; delivered: string; cancel: string };
  /** İleriye dönük (additive) alanlar — tanımadığın alanı yok say. */
  [extra: string]: unknown;
}

// packets/open — açık paket ÖZETİ (orders/customer DEĞİL → itemCount). (Gerçek yanıttan doğrulandı.)
export interface PacketSummary {
  packetId: string;
  /** ⏳ Satışın ömür boyu sabit kimliği — kapanış kaydının kimliği olur (bkz. {@link Packet.uuid}). */
  uuid?: string | null;
  docNo?: number;
  /** Tüketim biçimi — kanal doldurmamışsa `null` ("bilinmiyor"). */
  type?: SaleType | null;
  /** Platform sipariş kodu — entegrasyon kanallarında. */
  orderCode?: string;
  /** Sipariş kanalı — string kod ("packet" | "yemeksepeti" …). */
  entegrasyon?: string;
  /** İleri tarihli teslim mi. */
  isScheduled?: boolean;
  /** İleri tarihli teslim zamanı (epoch ms) — yoksa `null`. */
  scheduledDate?: number | null;
  /** Açık paketteki kalem adedi. */
  itemCount: number;
  /**
   * Belgenin para birimi (ISO-4217). ⚠️ Özet ucunda **`amountExponent` YOKTUR**: minor-unit alan
   * dönmediği için üs gönderilmez — `total`/`paid` burada da ondalıktır.
   */
  currency?: string;
  total: number;
  paid: number;
  totalDiscount?: number;
  [extra: string]: unknown;
}

// ── Yazma girdileri ──
// §18.4: `lineId`/`metadata` bu uçların gövdesinde yaşadığı için girdiler tiplendi (`body: unknown`
// borcu kapatıldı). Alanlar dokümandaki sözleşmeden birebir alınmıştır (/docs/api/packets-create,
// packets-update-orders, packets-update-payments); `[extra]` ile ekleme (additive) genişlemeye açık.

/** `packets/create` müşteri bloğu — YAZMA şekli (okuma karşılığı: {@link PacketCustomer}). */
export interface CreatePacketCustomer {
  /** ZORUNLU — çağıranın kendi müşteri kimliği. */
  id: string;
  /** ZORUNLU. */
  name: string;
  /** ZORUNLU. */
  address: string;
  region?: string;
  addressDescription?: string;
  phone?: string;
  call?: string;
  [extra: string]: unknown;
}

/** `POST /plugin-api/packets/create` gövdesi → {@link PacketCreateResult}. */
export interface CreatePacketInput {
  customer: CreatePacketCustomer;
  /** ZORUNLU — 1..200 kalem. */
  cart: CartLine[];
  /** ZORUNLU. */
  paymentNote: string;
  /** ≤20 satır; `price > 0` olanlar saklanır. */
  payments?: PaymentWriteLine[];
  /** ≤1000 karakter. */
  note?: string;
  /** Satışın tüketim biçimi — whitelist dışı değer → 400. */
  type?: SaleType;
  status?: 'none' | 'Approved';
  restaurantDelivery?: boolean;
  /** ≤128 karakter — retry'da çift sipariş engeller (ÖNERİLİR). */
  idempotencyKey?: string;
  /** https, ≤500 — SAHİPLİK damgası + status hedefi; `webhookUrl` ile AYNI domain şart. */
  callbackUrl?: string;
  [extra: string]: unknown;
}

/** `POST /plugin-api/packets/update-orders` gövdesi (cart FULL REPLACE) → {@link PacketOrdersResult}. */
export interface UpdatePacketOrdersInput {
  packetId: string;
  /** ZORUNLU, en az 1 — paketin YENİ kalem listesi (merge değil). */
  cart: CartLine[];
  [extra: string]: unknown;
}

/** `POST /plugin-api/packets/update-payments` gövdesi (payments FULL REPLACE) → {@link PacketPaymentsResult}. */
export interface UpdatePacketPaymentsInput {
  packetId: string;
  /** ZORUNLU — paketin YENİ ödeme listesi; `[]` → `paid: 0`. */
  payments: PaymentWriteLine[];
  [extra: string]: unknown;
}

// ── Yazma yanıtları ──
// ⚠️ Yazma uçları OKUMA ZARFINI KULLANMAZ: `{ success, data }` değil, `{ ok: true, … }` DÜZ gövde
// döner (platform sözleşmesi "Yanıt zarfı"). SDK bunu `#post` içinde çözer — `data` yoksa gövdeyi
// olduğu gibi verir.
/**
 * `packets/create` → `{ ok: true, uuid: "pkt-9931" }`.
 *
 * ⚠️ Alan adı **`uuid`**, `packetId` DEĞİL — diğer paket uçları `packetId` kullandığı için kolay
 * karıştırılır. Detayı `packets.get(uuid)` ile çek.
 */
export interface PacketCreateResult { ok?: boolean; uuid: string; [extra: string]: unknown }
// packets/update — allowlist alan güncelleme → değişen alanların adları.
export interface PacketUpdateResult { ok?: boolean; packetId: string; updated: string[]; [extra: string]: unknown }
// packets/update-orders — cart full-replace → yeniden hesaplanan total.
export interface PacketOrdersResult { ok?: boolean; packetId: string; total: number; [extra: string]: unknown }
// packets/update-payments — payments full-replace → yeniden hesaplanan paid.
export interface PacketPaymentsResult { ok?: boolean; packetId: string; paid: number; [extra: string]: unknown }
