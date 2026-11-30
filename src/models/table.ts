// Masa (dine-in) — tables/get + tables/open + tables/layout.
// ⚠️ packets ile YALNIZ `orders[]` + totaller ortaktır; kimlik/başlık AYRIDIR:
// packetId DEĞİL → tableId/tableName/desing/personCount. (Gerçek sandbox yanıtından doğrulandı.)
import type { OrderLine, PaymentLine, PaymentWriteLine, PaymentWriteMode, SaleType } from './packet.js';
import type { CancelledLine } from './event.js';
import type { CartLine } from './cart.js';
import type { SaleLock } from './saleLock/saleLock.js';
import { passthroughUnknown } from './passthrough.js';

// tables/get — dolu masa hesabı.
export interface Table {
  /**
   * ⚠️ **ADRES/SLUG — KİMLİK DEĞİL.** Masanın o anki adresidir (`packetId` DEĞİL) ve **satış boyunca
   * değişebilir** → **anahtar olarak kullanma**. Satışın kimliği {@link Table.uuid}'dir
   * ({@link import('./event.js').accountKey} bunu zaten `uuid` önceliğiyle çözer).
   *
   * Sahada ölçülen tek bir masanın yaşam döngüsü (`uuid` sabit kalırken):
   * ```
   * table.created   tableId = masa-904            uuid = 23fc6395-…
   * table.updated   tableId = masa-904*           uuid = 23fc6395-…   (geri açma yeniden adlandırması)
   * table.reopened  tableId = masa-904*           uuid = 23fc6395-…
   * table.closed    tableId = 23fc6395-…          uuid = 23fc6395-…   (kapanış kaydının kimliği)
   * ```
   * Platform, `table.closed`'ın da **masa slug'ını** taşıyacağı bir düzeltme bildirdi (yukarıdaki
   * sandbox ölçümünde **eski** davranış görüldü). **Hangi davranışta olursan ol
   * `uuid` doğru anahtardır** — kapanış kaydına da onunla ulaşılır (`closedTables/{uuid}`).
   */
  tableId: string;
  /** Ortak kimlik adı — `tableId` ile aynı değer. Yazma uçlarına `id` olarak geri gönder.
   * Okuma uçlarında (`get`/`open`) daima dolu; olay gövdelerinde gelmez. */
  id?: string;
  /**
   * Satışın **sürümü** — her satış yazımında artar. Satır uçlarına `expectedRevision` olarak gönder.
   * ⚠️ Sayaç her masa oturumunda yeniden başlar → `expectedUuid` ile birlikte kullan.
   * Sayacı olmayan eski kayıtta `0`. Okuma uçlarında (`get`/`open`) daima dolu; olay gövdelerinde gelmez.
   */
  revision?: number;
  /**
   * Masa notu — SERBEST METİN: müşteri verisi kapsamlarından biri (`customers:read`, `customers:write`,
   * `messaging:provide`, `capability:messaging.send:provide`) **ve** tenant paylaşım rızası yoksa yanıtta
   * **yer almaz** (`orders[].note` ve `customer.name/phone/address` de aynı kurala tabi).
   */
  note?: string;
  /**
   * **Satışın ömür boyu sabit kimliği** — kapanışta
   * **kapanış kaydının doküman kimliği** olur (`closedTables/{uuid}`). Kapanış · geri açma · boş
   * masaya taşımada **korunur**; dolu masaya taşımada (birleştirme) **hedefinki** geçerlidir. Eski
   * dokümanlarda `null` gelir (alan düşmez).
   *
   * ⚠️ **KIRICI:** `table.closed` olayının `tableId`'si artık **masa slug'ıdır** (`masa-901`), kapanış
   * kaydının kimliği **değil** → kapanış kaydına `uuid` ile ulaş. Ayrıntı:
   * {@link import('./packet.js').Packet.uuid}.
   */
  uuid?: string | null;
  /**
   * Tüketim biçimi — masa hesaplarında **daima `"dine_in"`** (türetilir, gönderilmez).
   */
  type?: SaleType;
  tableName: string;
  /**
   * İşletme-günü **belge numarası**. ⚠️ **Satış ömrü boyunca SABİT DEĞİL:** her kesilen belgede
   * sayaçtan alınır → geri açılan satış yeniden kapanınca **yeni numara** gelir. Satışı
   * anahtarlamak için `uuid` kullanın; `docNo` bir **oturum/belge** ayracıdır (mali tekleme
   * anahtarında `docNo` + iş günü bu yüzden birlikte kullanılır).
   */
  docNo?: number;
  /** Bölüm/dizayn adı (kaynakta `desing` yazımıyla gelir). */
  desing?: string;
  location?: string;
  /** Kişi sayısı — her zaman sayı (0–999). `0` = kişi sayısı girilmemiş. */
  personCount: number;
  /**
   * Sipariş satırları — `packets/get` ile **BİREBİR AYNI** satır şekli (bkz. {@link OrderLine}):
   * `lineId` (= `id`, her satırda dolu) ve `productId` dahil. Masaya özgü satır alanı yoktur.
   */
  orders: OrderLine[];
  /**
   * İptal edilmiş kalemler — aktif `orders[]`'dan düşenler. `tables/get` yanıtında ve hesap yaşam
   * döngüsü olaylarının gövdesinde gelir; satır şekli aktif satırla aynıdır + `reason` (SERBEST
   * METİN → PII rıza kapısına tabi) + `cancelledAt`.
   */
  cancels?: CancelledLine[];
  /**
   * Ödeme kırılımı — `packets/get` ile **BİREBİR AYNI** satır şekli (bkz. {@link PaymentLine}).
   * İndirim satırları dahil olduğundan `sum(amount) === paid`. Tahsilat yoksa boş.
   */
  payments?: PaymentLine[];
  /**
   * **İPTAL EDİLEN tahsilatlar** — {@link PaymentLine} ile birebir aynı şekil; `paid`'e **dahil
   * değildir** (bkz. {@link import('./packet.js').Packet.cancelPayments}).
   */
  cancelPayments?: PaymentLine[];
  /** Belgenin para birimi — ISO-4217 (`"TRY"`). Çözülemezse alan hiç konmaz. */
  currency?: string;
  /**
   * `orders[].amounts.*` tamsayılarının ondalık basamak sayısı (TRY → `2`).
   * ⚠️ **YALNIZ `amounts.*` için** — `total`/`paid`/`lineTotal` ondalıktır (bkz. {@link Packet.amountExponent}).
   */
  amountExponent?: number;
  /** Hesap toplamı — **ONDALIK**. */
  total: number;
  /** Tahsil edilen — **ONDALIK**. */
  paid: number;
  totalDiscount?: number;
  /** Sipariş durumu — bazı durumlarda gelir. */
  status?: string | null;
  /** Kanal sınıfı (ör. "TABLE"). */
  channel?: string;
  /**
   * Satış kilidi — YALNIZ `tables/get` yanıtında (`open` özetinde ve olay gövdelerinde YOK).
   * Kilit yoksa `null`. Müşteri verisi izni yoksa `lock.reason` gelmez. Bkz. {@link SaleLock}.
   */
  lock?: SaleLock | null;
  [extra: string]: unknown;
}

// tables/open — açık masa ÖZETİ (orders yerine itemCount).
export interface TableSummary {
  tableId: string;
  /** Ortak kimlik adı — `tableId` ile aynı değer. */
  id: string;
  /** Satışın sürümü (bkz. {@link Table.revision}). */
  revision: number;
  /** Satışın ömür boyu sabit kimliği — kapanış kaydının kimliği olur (bkz. {@link Table.uuid}). */
  uuid?: string | null;
  tableName: string;
  /**
   * İşletme-günü **belge numarası**. ⚠️ **Satış ömrü boyunca SABİT DEĞİL:** her kesilen belgede
   * sayaçtan alınır → geri açılan satış yeniden kapanınca **yeni numara** gelir. Satışı
   * anahtarlamak için `uuid` kullanın; `docNo` bir **oturum/belge** ayracıdır (mali tekleme
   * anahtarında `docNo` + iş günü bu yüzden birlikte kullanılır).
   */
  docNo?: number;
  /** Tüketim biçimi — masa özetinde daima `"dine_in"`. */
  type?: SaleType;
  desing?: string;
  /** Kişi sayısı — her zaman sayı (0–999). `0` = kişi sayısı girilmemiş. */
  personCount: number;
  /** Açık masadaki kalem adedi. */
  itemCount: number;
  /**
   * Belgenin para birimi (ISO-4217). ⚠️ Özet ucunda **`amountExponent` YOKTUR** — minor-unit alan
   * dönmediği için üs gönderilmez.
   */
  currency?: string;
  total: number;
  paid: number;
  totalDiscount?: number;
  [extra: string]: unknown;
}

// tables/layout — kat planı: bölüm → masalar (yalnız id+ad; ücret/grid dönmez).
export interface FloorPlanTable {
  id: string;
  title: string;
  [extra: string]: unknown;
}
export interface FloorPlanSection {
  id: string;
  title: string;
  /** Bölüm sırası — opsiyonel; çoğu mağazada dönmez. Geldiğinde küçükten büyüğe sırala. */
  rank?: number;
  tables: FloorPlanTable[];
  [extra: string]: unknown;
}

// tables/create — masa açma girdisi. tableId FloorPlanTable.id olmalı (layout'tan; uydurulamaz).
// cart opsiyoneldir: boş/yoksa masa siparişsiz açılır (kuver de uygulanmaz).
/**
 * Masa sepeti satırı — `tables/create` · `packets/create` · `add-lines` ORTAK şeması ({@link CartLine}); ayrı bir şekli yoktur.
 * (Geriye uyum için ad korunuyor.)
 */
export type CreateTableLine = CartLine;
/**
 * ⚠️ **`type` alanı YOKTUR:** masa zaten `dine_in`'dir, çelişkili beyan kabul edilmez
 * (paket karşılığında `packets/create` opsiyonel `type` alır — bkz. {@link SaleType}).
 */
export interface CreateTableInput {
  /** tables/layout → tables[].id (≤200, '/' içeremez; tanımsız/pasif masa → 400). */
  tableId: string;
  /** 0–999 (varsayılan 0) — kuver hesabında kullanılır. */
  personCount?: number;
  /** ≤200 kalem; boş/yok → masa siparişsiz açılır. */
  cart?: CreateTableLine[];
  /**
   * ≤20 satır — masa AÇILIRKEN tahsilatı da yaz (QR self-order'da müşteri peşin öder).
   * Yoksa masa ödemesiz açılır; sonradan `tables/update-payments` ile yazılır.
   * Şekil: {@link PaymentWriteLine} (`{ id, price }`) — okuma şeklinden farklıdır.
   */
  payments?: PaymentWriteLine[];
  /** ≤128 karakter; aynı anahtarla retry yeni masa AÇMAZ (24sa). */
  idempotencyKey?: string;
}

/**
 * `POST /plugin-api/tables/update` gövdesi → {@link TableUpdateResult}. Açık masanın başlık alanlarını
 * günceller; masayı açmaz, kapatmaz. En az bir alan zorunlu (`No updatable field provided` → 400).
 * Diğer her alan 400 ile reddedilir (allowlist).
 */
export interface UpdateTableInput {
  /** AÇIK masanın kimliği. */
  id: string;
  /** ≤1000 karakter; `''` notu temizler. Tam değiştirme. */
  note?: string;
  /**
   * 0–999 **JSON tam sayısı** (metin `"4"` → 400). Kuver satırı ve `total` aynı yazımda yeniden kurulur.
   * Süreli ürünlü masada 400; yeni toplam ödenenin altına düşerse 400.
   */
  personCount?: number;
  /** Ops. — masanın oturum `uuid`'si tutmazsa 409 `session_changed`, hiçbir şey yazılmaz. */
  expectedUuid?: string;
}

/** `POST /plugin-api/tables/update-payments` gövdesi → {@link TablePaymentsResult}. Mod: {@link PaymentWriteMode}. */
export interface UpdateTablePaymentsInput {
  /** ZORUNLU — AÇIK masanın doc id'si. */
  tableId: string;
  /**
   * **Oturum kapısı** — opsiyonel ama **verildiğinde eşleşmek ZORUNDA**: masanın o anki oturum
   * `uuid`'si ile tutmuyorsa istek **409 `session_changed`** alır ve **hiçbir şey yazılmaz**.
   *
   * ⚠️ **Gecikmeli yazan her entegrasyon için pratikte zorunludur.** Kart işlemi terminalde ~20 sn
   * sürerken masa kapanıp **yeni bir müşteriye** açılabilir (kapanış dokümanı siler, yeni oturum yeni
   * `uuid` alır) → kapı olmadan geç gelen onay **yeni müşterinin hesabına** düşer.
   *
   * Ödeme terminali sağlayıcısıysan değeri komut gövdesinde `write.expectedUuid` olarak alırsın —
   * satır yazarken **onu geri ver**.
   */
  expectedUuid?: string;
  /** Ops — varsayılan `"replace"`; sözleşme `packets/update-payments` ile birebir ({@link PaymentWriteMode}). */
  mode?: PaymentWriteMode;
  /** `replace`: masanın YENİ ödeme listesi. `append`: EKLENECEK satırlar (`lineId` ZORUNLU). */
  payments: PaymentWriteLine[];
  [extra: string]: unknown;
}

// ── Yazma yanıtları ──
// ⚠️ Zarf sözleşmesi için {@link PacketPaymentsResult} üstündeki DÜZELTME notunu oku: `update-payments`
// HTTP sınırında `{ success:true, data:{…} }` döner, `{ ok:true }` modül-içi tiptir. Dönen tutar
// OTORİTERDİR: gönderdiğin fiyat yok sayılır, fiyat katalogdan okunur, kuver yeniden enjekte edilir,
// `total` sunucuda hesaplanır.
// tables/create — masa açıldı → data: { tableId, docNo, docNoDate, total, paid } (koddan teyitli;
// `ok` HTTP'ye çıkmaz). docNo işletme-günü fiş no'su.
export interface TableCreateResult {
  tableId: string;
  /** Ortak kimlik adı — `tableId` ile aynı değer. */
  id?: string;
  /** Satışın ait olduğu iş günü (`YYYY-MM-DD`) — `null` olabilir. */
  businessDate?: string | null;
  docNo: number;
  /**
   * Fiş numarasının hangi seriden/günden kesildiği — `YYYY-MM-DD`, `null` olabilir.
   * (Biçim `packets/create` ucunda teyitli; masa ucunda ayrıca doğrulanmadı, alan aynı servisten gelir.)
   */
  docNoDate: string | null;
  total: number;
  paid: number;
  [extra: string]: unknown;
}
/**
 * `tables/update` yanıtı. Hiçbir şey değişmediyse yazma yapılmaz ve olay yayılmaz (aynı gövdeyi
 * tekrar göndermek güvenli); `updated` yine gönderdiğin alanları listeler.
 */
export interface TableUpdateResult {
  tableId: string;
  id: string;
  updated: Array<'note' | 'personCount'>;
  total: number;
  /**
   * Kişi sayısı. İstekte gönderildiyse doğrulanmış tam sayıdır. Yalnız not değiştiyse arka uç masa kaydındaki
   * HAM değeri döner (eski kayıtta metin `"2"` ya da hiç yok — v3 `updateTable.js` `personCount: … : t.personCount`):
   * tam sayıya çevrilebilen metin sayıya çevrilir, diğer her durum `null`. Yazım yine BAŞARILIDIR.
   */
  personCount: number | null;
  [extra: string]: unknown;
}

/** Hoşgörülü okuyucu: tam sayı aynen, tam sayı metni (`"2"`) sayı, gerisi `null` — başarılı yazımı hata yapmaz. */
function personCountOf(v: unknown): number | null {
  if (typeof v === 'number') return Number.isInteger(v) ? v : null;
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) return Number(v.trim());
  return null;
}

const KNOWN_UPDATE_KEYS: ReadonlySet<string> = new Set(['tableId', 'id', 'updated', 'total', 'personCount']);
const UPDATE_FIELDS: ReadonlySet<string> = new Set(['note', 'personCount']);

/** `tables/update` yanıtını açıkça eşler (§18.4). `tableId`/`total` yoksa `TypeError`; `personCount` → {@link personCountOf}. */
export function parseTableUpdateResult(raw: unknown): TableUpdateResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('tableUpdateResult: nesne bekleniyordu');
  const src = raw as Record<string, unknown>;
  if (typeof src.tableId !== 'string') throw new TypeError('tableUpdateResult.tableId: string bekleniyordu');
  if (typeof src.total !== 'number') throw new TypeError('tableUpdateResult.total: sayı bekleniyordu');
  const updated = Array.isArray(src.updated)
    ? src.updated.filter((v): v is 'note' | 'personCount' => typeof v === 'string' && UPDATE_FIELDS.has(v))
    : [];
  return {
    ...passthroughUnknown(src, KNOWN_UPDATE_KEYS),
    tableId: src.tableId,
    id: typeof src.id === 'string' ? src.id : src.tableId,
    updated,
    total: src.total,
    personCount: personCountOf(src.personCount),
  };
}
// tables/update-payments — yeniden hesaplanan paid (append modunda BİRLEŞİM üzerinden). `paid > total` → reddedilir.
// ⚠️ `ok` alanı YOK (koddan teyitli): zarfın `data`'sı yalnız `{ tableId, paid, replayed }` taşır.
export interface TablePaymentsResult {
  tableId: string;
  /** Ortak kimlik adı — `tableId` ile aynı değer. */
  id?: string;
  paid: number;
  /** Yalnız `mode:"append"` — tekrar gönderim algılandı, yazma yapılmadı, olay yayılmadı. */
  replayed?: boolean;
  [extra: string]: unknown;
}
