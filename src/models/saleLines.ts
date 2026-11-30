// Satır şekilleri — sipariş satırı (OrderLine + OrderOption) ve ödeme satırı (PaymentLine okuma,
// PaymentWriteLine yazma). Paket ve masa AYNI satırları taşır. `packet.ts`'ten ayrıldı (500 satır
// sınırı); tüketiciler eskisi gibi `./packet.js` üzerinden içe aktarır (oradan yeniden dışa verilir).
import type { LineMetadataInput, LineMetadataItem } from './common.js';
import type { LineAmounts } from './amounts.js';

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
   *
   * Sipariş satırında **`lineId` = `id`** ve **her satırda doludur** (kasa, garson ya da eklenti —
   * kaynak fark etmez). ⚠️ "`null` olabilir" kuralı sipariş satırı için DEĞİL, **ödeme** satırı
   * içindir (bkz. {@link PaymentLine.lineId}). Tip `null`'a izin vermeye devam eder: mevcut kodu
   * kırmamak için daraltılmadı.
   */
  lineId?: string | null;
  /**
   * **Katalog ürün kimliği** — `products.get(productId)` ile eşlenir. Satırın ürün kaydında kimlik
   * yoksa `null`. Paket ve masa satırında **birebir aynı** alandır (`packets/get` · `tables/get` ·
   * `packet.*` / `table.*` olayları · `cancels[]` · `lineChanges[].before/after`).
   *
   * ⚠️ Okumada ad `productId`'dir; yazmada aynı kimliği `CartLine.product` ile gönderirsin.
   */
  productId?: string | null;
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
   * Adet. **Tip garantisi:** her zaman **sonlu bir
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
   * ⚠️ **KIRICI: alan `extra` → `extraDecimal`.**
   * Satır düzeyinde **aynı ad iki farklı para ölçeğinde** yaşıyordu (`extra` ondalık,
   * `amounts.extra` minor unit) ve hangisinin hangi ölçekte olduğunu söyleyen bir alan yoktu:
   * kökteki `amountExponent: 2`'yi görüp satırdaki `discount`'ı 100'e bölen entegratör
   * 12,60 ₺ yerine 0,126 ₺ yazardı — ve mali tüketici satırı **imzaladığı** için sapma geri
   * alınamazdı. **Eski adlar kaldırıldı**; `amounts` minor unit'in **tek otoritesidir**.
   *
   * **Tip garantisi:** her zaman sonlu bir sayı; string ayrıştırılır (virgül toleranslı),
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
   * **Kapanış kaydında da mühürlenir:** kapanan satışın kaydındaki (`closedTables`) kalemler artık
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
   * @deprecated Okuma yanıtında bu alan **gelmez** — satır eşleyicisi (`mapOrderLine`) ham ürün
   * objesini bilinçli olarak dışarı vermez. Ürün kimliği için {@link OrderLine.productId}, ürün adı
   * için {@link OrderLine.title} kullan. Alan yalnız mevcut kodu kırmamak için tipte bırakıldı.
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
   * ⚠️ **Altın kural:** ödeme yazma `replace` modunda tam değiştirmedir → kimliği her istekte yeniden
   * beyan etmezsen satır "silinmiş" sayılır ve üzerindeki tüm `metadata` (başka eklentilerinki dahil)
   * onunla gider. Kimliği kendi kaydından türet ve kendi tarafında sakla.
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
   * **ödeme** satırlarında `null` döner (`null` yalnız ödeme satırına özgüdür; sipariş satırında
   * {@link OrderLine.lineId} her zaman doludur). ⚠️ `payments[].id`'ye **fallback yapılmaz**: o alan yöntem id'si de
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
   * `cash` beyan mı, varsayım mı — {@link PaymentMethod.cashDeclared} ile **aynı anlam**.
   *
   * Bu alan katalogda da var; satırda ayrıca bulunmasının sebebi **join'in çalışmaması**: ölçümde
   * ödeme satırlarının **%39'u** kiracı kataloğunda karşılığı olmayan bir `methodId` taşıyor
   * (teslimat entegrasyonlarının ürettiği sözde-yöntemler). O satırlarda `payment-methods/list`'e
   * join edecek bir hedef YOKTUR → nakitlik bilgisini satırdan okumalısın.
   */
  cashDeclared: boolean;
  /**
   * `true` → **indirim** satırı (tahsilat DEĞİL). İndirim satırları listede **KALIR** →
   * `sum(amount) === paid` invariantı korunur; `totalDiscount` bu satırlardan türetilir.
   */
  isDiscount: boolean;
  /**
   * **Terminal tahsilatının gerçekten geçtiği banka** (BKM kodu) — yalnız sağlayıcı bunu
   * bildirdiyse bulunur.
   *
   * ⚠️ Yokluğu "banka yok" değil **"bilinmiyor"** demektir: platform tahmin ya da `0` yazmaz.
   * İstenen banka ile kullanılan banka farklı olabilir (fark bir hata değildir).
   */
  bankBkmId?: number;
  /**
   * Fişe basılan KDV oranı ile katalogdaki oranın **ayrıştığı kalem sayısı** (K-30).
   *
   * ⚠️ Yalnız **sıfırdan büyükse** bulunur — `0` yazmak "sapma yok" ile "cihaz hiç bildirmedi"yi
   * karıştırırdı. Alan yoksa ikisinden hangisi olduğunu **bilemezsin**.
   */
  taxMismatchCount?: number;
  /**
   * **Cihazdaki fiş hâlâ AÇIK** (K-33). Satır onay anında yazılır; fiş kapanmadıysa bu rozet
   * taşınır ve kapanış bildirimiyle **kaldırılır**.
   *
   * ⚠️ Yalnız `true` iken bulunur — `false` YAZILMAZ. Yokluğu "fiş kapandı" ile "cihaz fişi hiç
   * açılmadı"yı aynı kefeye koyar; ayırmak istiyorsan tahsilatın kendi kaydına bak.
   */
  ticketOpen?: true;
  /** İleriye dönük (additive) alanlar. */
  [extra: string]: unknown;
}
