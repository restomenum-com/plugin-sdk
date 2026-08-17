// Masa (dine-in) — tables/get + tables/open + tables/layout.
// ⚠️ packets ile YALNIZ `orders[]` + totaller ortaktır; kimlik/başlık AYRIDIR:
// packetId DEĞİL → tableId/tableName/desing/personCount. (Gerçek sandbox yanıtından doğrulandı.)
import type { OrderLine, PaymentLine, PaymentWriteLine, SaleType } from './packet.js';
import type { CancelledLine } from './event.js';
import type { CartLine } from './cart.js';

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
   * ⏳ Platform, `table.closed`'ın da **masa slug'ını** taşıyacağı bir düzeltme bildirdi (dev'de
   * yayında; yukarıdaki sandbox ölçümünde **eski** davranış görüldü). **Hangi davranışta olursan ol
   * `uuid` doğru anahtardır** — kapanış kaydına da onunla ulaşılır (`closedTables/{uuid}`).
   */
  tableId: string;
  /**
   * ⏳ **SANDBOX'ta yayında, PRODUCTION'a çıkmadı.** **Satışın ömür boyu sabit kimliği** — kapanışta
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
  docNo?: number;
  /** Bölüm/dizayn adı (kaynakta `desing` yazımıyla gelir). */
  desing?: string;
  location?: string;
  personCount: number;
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
   * ⏳ **İPTAL EDİLEN tahsilatlar** — {@link PaymentLine} ile birebir aynı şekil; `paid`'e **dahil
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
  [extra: string]: unknown;
}

// tables/open — açık masa ÖZETİ (orders yerine itemCount).
export interface TableSummary {
  tableId: string;
  /** ⏳ Satışın ömür boyu sabit kimliği — kapanış kaydının kimliği olur (bkz. {@link Table.uuid}). */
  uuid?: string | null;
  tableName: string;
  docNo?: number;
  /** Tüketim biçimi — masa özetinde daima `"dine_in"`. */
  type?: SaleType;
  desing?: string;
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
 * Masa sepeti satırı — dört yazma ucunun ORTAK şeması ({@link CartLine}); ayrı bir şekli yoktur.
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
 * `POST /plugin-api/tables/update-orders` gövdesi (cart FULL REPLACE) → {@link TableOrdersResult}.
 * §18.4: `lineId`/`metadata` bu ucun gövdesinde yaşadığı için girdi tiplendi.
 */
export interface UpdateTableOrdersInput {
  /** ZORUNLU — AÇIK masanın doc id'si (`tables/open` · `tables/get`). */
  tableId: string;
  /** ZORUNLU — masanın YENİ kalem listesi (merge değil). */
  cart: CartLine[];
  [extra: string]: unknown;
}

/** `POST /plugin-api/tables/update-payments` gövdesi (payments FULL REPLACE) → {@link TablePaymentsResult}. */
export interface UpdateTablePaymentsInput {
  /** ZORUNLU — AÇIK masanın doc id'si. */
  tableId: string;
  /** ZORUNLU — masanın YENİ ödeme listesi; doğrulama `packets/update-payments` ile birebir. */
  payments: PaymentWriteLine[];
  [extra: string]: unknown;
}

// ── Yazma yanıtları ──
// ⚠️ Yazma uçları OKUMA ZARFINI KULLANMAZ: `{ success, data }` değil `{ ok: true, … }` DÜZ gövde
// döner (platform sözleşmesi "Yanıt zarfı"). Dönen tutar OTORİTERDİR: gönderdiğin fiyat yok sayılır,
// fiyat katalogdan okunur, kuver yeniden enjekte edilir, `total` sunucuda hesaplanır.
// tables/create — masa açıldı → { ok, tableId, docNo, total, paid }. docNo işletme-günü fiş no'su.
export interface TableCreateResult { ok?: boolean; tableId: string; docNo: number; total: number; paid: number; [extra: string]: unknown }
// tables/update-orders — cart full-replace → yeniden hesaplanan total (kuver dahil).
export interface TableOrdersResult { ok?: boolean; tableId: string; total: number; [extra: string]: unknown }
// tables/update-payments — payments full-replace → yeniden hesaplanan paid. `paid > total` → reddedilir.
export interface TablePaymentsResult { ok?: boolean; tableId: string; paid: number; [extra: string]: unknown }
