// Paket/masa kanonik şekli — packets/get, packets/open, tables/get ve packet.created `data` aynı aileyi taşır.
// Sözleşme EKLEMELİ (additive) genişler: bilinmeyen alan = yok say (index signature ile ileriye dönük uyum).
import type { CartLine } from './cart.js';
import type { CancelledLine } from './event.js';
import type { SaleLock } from './saleLock/saleLock.js';
import type { OrderLine, PaymentLine, PaymentWriteLine } from './saleLines.js';

// 500 satır sınırı için konu bazlı bölündü; dışa aktarımlar bu dosyadan AYNEN sürer (mevcut
// `./models/packet.js` importları kırılmaz):
//   satır şekilleri (sipariş/ödeme satırı) → saleLines.ts
//   ödeme terminali + cihazlar (sağlayıcı yüzeyi) → paymentTerminal.ts
export type { OrderOption, OrderLine, PaymentWriteLine, PaymentLine } from './saleLines.js';
export type {
  PaymentStatus, PaymentAttemptState, PaymentStatusInput, PaymentStatusResult,
  ConnectorCodeResult, ConnectorStatus, Connector, RevokeConnectorInput, ConnectorRevokeResult,
} from './paymentTerminal.js';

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
  /** Ortak kimlik adı — `packetId` ile aynı değer. Yazma uçlarına `id` olarak geri gönder.
   * Okuma uçlarında (`get`/`open`) daima dolu; olay gövdelerinde gelmez. */
  id?: string;
  /**
   * Satışın **sürümü** — her satış yazımında artar. Satır uçlarına (`addLines`/`setLineQuantity`/
   * `removeLines`) `expectedRevision` olarak gönder; arada başka biri yazdıysa 409 `revision_conflict`.
   * Sayacı olmayan eski kayıtta `0`. Okuma uçlarında (`get`/`open`) daima dolu; olay gövdelerinde gelmez.
   */
  revision?: number;
  /**
   * **Satışın ömür boyu sabit kimliği.**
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
  /**
   * İşletme-günü **belge numarası**. ⚠️ **Satış ömrü boyunca SABİT DEĞİL:** her kesilen belgede
   * sayaçtan alınır → geri açılan satış yeniden kapanınca **yeni numara** gelir. Satışı
   * anahtarlamak için `uuid` kullanın; `docNo` bir **oturum/belge** ayracıdır (mali tekleme
   * anahtarında `docNo` + iş günü bu yüzden birlikte kullanılır).
   */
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
   * **İPTAL EDİLEN tahsilatlar** — {@link PaymentLine}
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
  /**
   * Satış kilidi — YALNIZ `packets/get` yanıtında (`open` özetinde ve olay gövdelerinde YOK).
   * Kilit yoksa `null`. Müşteri verisi izni yoksa `lock.reason` gelmez. Bkz. {@link SaleLock}.
   */
  lock?: SaleLock | null;
  /** İleriye dönük (additive) alanlar — tanımadığın alanı yok say. */
  [extra: string]: unknown;
}

// packets/open — açık paket ÖZETİ (orders/customer DEĞİL → itemCount). (Gerçek yanıttan doğrulandı.)
export interface PacketSummary {
  packetId: string;
  /** Ortak kimlik adı — `packetId` ile aynı değer. */
  id: string;
  /** Satışın sürümü (bkz. {@link Packet.revision}). */
  revision: number;
  /** Satışın ömür boyu sabit kimliği — kapanış kaydının kimliği olur (bkz. {@link Packet.uuid}). */
  uuid?: string | null;
  /**
   * İşletme-günü **belge numarası**. ⚠️ **Satış ömrü boyunca SABİT DEĞİL:** her kesilen belgede
   * sayaçtan alınır → geri açılan satış yeniden kapanınca **yeni numara** gelir. Satışı
   * anahtarlamak için `uuid` kullanın; `docNo` bir **oturum/belge** ayracıdır (mali tekleme
   * anahtarında `docNo` + iş günü bu yüzden birlikte kullanılır).
   */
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
// packets-update-payments); `[extra]` ile ekleme (additive) genişlemeye açık.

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

/**
 * Ödeme yazma **modu** — `packets/update-payments` · `tables/update-payments`.
 *
 * - `"replace"` (**VARSAYILAN**): gönderilen liste hesabın TÜM ödemeleridir (full replace).
 *   `mode` göndermeyen çağıranın davranışı bit-bit aynıdır — alan bir EKLEMEdir, kırıcı değil.
 * - `"append"`: gönderilen satırlar mevcutların ÜZERİNE eklenir, mevcutlara dokunulmaz.
 *   **`lineId` ZORUNLUDUR** — keyfi değil, tekrar gönderim kalkanı: kimliksiz satıra platform her
 *   çağrıda FARKLI kimlik üretir → ağ hatasındaki retry ikinci satır olur = çift tahsilat.
 *   Aynı `lineId` ile tekrar gönderimde yazma yapılmaz, yanıt `replayed: true` döner ve **olay
 *   yayılmaz**. Kısmi tekrar (bir kısmı yazılı, bir kısmı yeni) toptan reddedilir
 *   (`append_partial_duplicate`); birleşim > 100 satır → `too_many_payment_lines`.
 *   Webhook karşılığı da farklıdır: ekleme `changed:"payment_added"`, replace `"payment_updated"`.
 *
 * 🧪 **`"append"` YALNIZ SANDBOX'ta vardır — production'da YOK ve prod'a alınması PLANLANMIYOR
 * (ürün kararı).** Geçici bir bekleyiş değil, kalıcı durum. Sandbox'ta gerçek HTTP çağrılarıyla
 * uçtan uca doğrulandı (paket 18/18, masa 9/9). Production'da `mode` göndermek isteği
 * **komple 400**'e düşürür (`"mode" is not allowed`) — prod entegrasyonunda gönderme.
 */
export type PaymentWriteMode = 'replace' | 'append';

/** `POST /plugin-api/packets/update-payments` gövdesi → {@link PacketPaymentsResult}. Mod: {@link PaymentWriteMode}. */
export interface UpdatePacketPaymentsInput {
  packetId: string;
  /** Ops — varsayılan `"replace"` (full replace). `"append"` satır ekler ve `lineId` ZORUNLU kılar. */
  mode?: PaymentWriteMode;
  /** `replace`: paketin YENİ ödeme listesi (`[]` → `paid: 0`). `append`: EKLENECEK satırlar (boş olamaz). */
  payments: PaymentWriteLine[];
  [extra: string]: unknown;
}


// ── Yazma yanıtları ──
// ⚠️ DÜZELTME (Firebase kodundan teyitli, 2026-09-03): "yazma uçları OKUMA ZARFINI KULLANMAZ, düz
// `{ ok:true, … }` döner" iddiası **YANLIŞTI**. Paket/masa yazma uçlarının hepsi okuma zarfıyla
// döner (`{ success:true, data:{…} }`) ve `data`'da **`ok` YOKTUR** — `ok` yalnız MODÜL-İÇİ dönüş
// tipidir, HTTP'ye çıkmaz (route → `send()` → `callbackService` zarfı, `PluginApi.js`).
// Teyitli `data` şekilleri:
//   packets/create         { packetId, id, docNo, docNoDate, businessDate, total, paid }
//   packets/update         { packetId, id, updated }
//   packets/update-payments{ packetId, id, paid, replayed }
//   tables/create          { tableId, id, docNo, docNoDate, businessDate, total, paid }
//   tables/update          { tableId, id, updated, total, personCount }
//   tables/update-payments { tableId, id, paid, replayed }
//   satır uçları (add-lines / set-line-quantity / remove-lines) → models/saleLineOps.ts
// ⚠️ Ürün/kategori/ödeme-yöntemi/malzeme yazma uçları bu teyide DAHİL DEĞİL — aynı `send()` yolundan
// geçtikleri için muhtemelen aynı şekilde zarflıdır, ama uç uç doğrulanmadı.
// SDK yüzeyinde fark görünmez: `#post` `data` varsa onu AÇAR, yoksa gövdeyi olduğu gibi verir —
// yani aşağıdaki tipler her iki durumda da açılmış gövdeyi tarif eder.
/**
 * `packets/create` → `data: { packetId, docNo, docNoDate, businessDate }`.
 *
 * ⚠️ **DÜZELTME (koddan teyitli, 2026-09-03) — alan adı `packetId`, `uuid` DEĞİL.** Bu tip önceden
 * tersini söylüyordu. Servis iç modelinde kimlik `r.uuid` diye taşınır ama dış sözleşmeye
 * **`packetId` adıyla** yayınlanır (`callbackService.js`). Eski tiple çalışan geliştirici
 * `result.uuid` okuyup `undefined` alıyor ve `create` → `update-payments` zincirinde kullanacağı
 * kimliği bulamıyordu. Detayı `packets.get(packetId)` ile çek.
 */
export interface PacketCreateResult {
  /**
   * UUID v4 — paket dokümanının **kimliğinin kendisi** (bu yüzden pakette ayrı bir satış `uuid`'sine
   * gerek yoktur; masada durum farklıdır). Sonraki `packets/update-*` çağrılarında bu değer kullanılır.
   *
   * ⚠️ Nullable DEĞİL: servis bu alanı `?? null` olmadan yazar (diğer üçünün aksine).
   */
  packetId: string;
  /** Ortak kimlik adı — `packetId` ile aynı değer. */
  id?: string;
  /** Açılan paketin toplamı — eski tekrar kaydından dönen yanıtta `null` olabilir. */
  total?: number | null;
  /** Açılışta yazılan tahsilat — eski tekrar kaydından dönen yanıtta `null` olabilir. */
  paid?: number | null;
  /** Tenant başına **atomik artan** fiş numarası — **`number`**, string değil; **`null` olabilir**. */
  docNo: number | null;
  /**
   * Fiş numarasının **hangi seriden/günden kesildiği** — `YYYY-MM-DD`, `null` olabilir.
   *
   * ⚠️ {@link PacketCreateResult.businessDate} ile AYNI ŞEY DEĞİL: bu numaranın kaynağı, o satışın
   * ait olduğu iş günü. Gün sınırında ve geri-açma senaryolarında ayrışırlar — gece yarısını geçen
   * bir vardiyada `businessDate` bir ÖNCEKİ güne düşebilir. Aynı değeri gördüğün için tek alana
   * indirgeme cazip gelir; **indirgeme**.
   */
  docNoDate: string | null;
  /**
   * Satışın **hangi iş gününe ait** olduğu — `YYYY-MM-DD`, `null` olabilir.
   *
   * ⚠️ **Yanıtta gelir ama paket dokümanına YAZILMAZ** (doküman düzeyindeki `businessDate` yalnız
   * geri-açma pin'idir) → sonradan `packets.get()` ile geri OKUYAMAZSIN. İhtiyacın varsa bu yanıttan
   * kendi tarafında sakla.
   */
  businessDate: string | null;
  [extra: string]: unknown;
}
// packets/update — allowlist alan güncelleme → değişen alanların adları.
export interface PacketUpdateResult { packetId: string; id?: string; updated: string[]; [extra: string]: unknown }
// packets/update-payments — yeniden hesaplanan paid (append modunda BİRLEŞİM üzerinden).
// ⚠️ `ok` alanı YOK (koddan teyitli): zarfın `data`'sı yalnız `{ packetId, paid, replayed }` taşır.
export interface PacketPaymentsResult {
  packetId: string;
  /** Ortak kimlik adı — `packetId` ile aynı değer. */
  id?: string;
  paid: number;
  /**
   * Yalnız `mode:"append"` — `true` ise aynı `lineId` ile **tekrar gönderim** algılandı: yazma
   * YAPILMADI, doküman değişmedi, **olay yayılmadı**. Retry sonrası "ödemem zaten kayıtlı" demektir.
   */
  replayed?: boolean;
  [extra: string]: unknown;
}
