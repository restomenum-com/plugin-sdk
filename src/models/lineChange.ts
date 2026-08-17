// `table.updated` / `packet.updated` → `data.lineChanges` — SATIR DÜZEYİ delta bloğu.
//
// ⏳ **SANDBOX'ta canlı, PRODUCTION'a dağıtılmadı.** Alan OPSİYONELDİR: yalnız satır düzeyinde bir şey
// değiştiğinde konur → `data.lineChanges ?? []` ile oku, yokluğu hata sayma.
//
// NEDEN: satış olayları **tam durum** yayınlar (`orders[]`) ve bu upsert sözleşmesi DEĞİŞMİYOR. Ama
// satır bazında defter tutan tüketicinin (her kalemi ayrı imzalayan mali eklenti) kendi diff'i iki
// yerde yanılıyor: (1) kimlik değişimi "sil + ekle" görünür → HAKSIZ STORNO; (2) adet azaltmada iptal
// edilen parça `cancels[]`'a AYNI lineId ile yazılır ve satır azaltılmış adetle `orders[]`'da KALIR.
//
// ⚠️ **SOY BİLGİSİNİN ULAŞTIĞI TEK KANAL BU BLOKTUR** — `splitFrom`/`movedFrom`/`movedTo` alanları
// `orders[]` allowlist'inden geçmez. Devirde zincir kapanır: kaynakta `removed` + `movedTo`, hedefte
// `created` + `movedFrom`. (TAM taşımada kaynak dokümanı silindiği için delta yoktur; `*.deleted`
// zaten `movedTo` taşır.)
//
// Yayınlandığı yerler: kalem ekleme/düzenleme/iptal/indirim/kuver · tahsilat ekleme ve iptali ·
// hesap bölme/masa taşıma/birleştirme (tam ve kısmi) · dört eklenti yazma ucu · cari hesaba devir ·
// e-fatura/e-adisyon senkronu.
import type { OrderLine } from './packet.js';
import type { MovedToType } from './event.js';

/**
 * Bilinen `op` değerleri.
 *
 * ⚠️ **KIRICI DEĞİŞİKLİK:** `moved_out` **KALDIRILDI** → `removed` + {@link LineChangeRemoved.removeReason}.
 * Eski ad iki farklı olguyu aynı kelimeyle söylüyordu: *hedefi belli devir* (storno **etme** — hedef
 * zinciri sürdürüyor) ile *izsiz silme* (storno **et** — başka hiçbir yer bu satırı hesaba katmayacak).
 * Fark yalnız opsiyonel bir alanın varlığındaydı ve adın kendisi tüketiciyi yanlış tarafa itiyordu.
 *
 * Sözlük ileride genişleyebilir → tanımadığın değeri {@link isKnownLineChangeOp} ile **atla**;
 * bloğun tamamını atma.
 *
 * ℹ️ `deleted` bir `op` DEĞİLDİR: silme, `removed` + `removeReason: 'deleted'` ile ifade edilir.
 */
export const LINE_CHANGE_OPS = ['created', 'updated', 'cancelled', 'removed'] as const;
export type KnownLineChangeOp = (typeof LINE_CHANGE_OPS)[number];

/**
 * Satır değişiminin türü — **genişletilebilir**: bilinen değerler otomatik tamamlanır ama tanınmayan
 * bir değer tipi **kırmaz** (platform sözlüğü büyütebilir).
 */
export type LineChangeOp = KnownLineChangeOp | (string & {});

/** Bilinen bir `op` mu? `switch`'ten ÖNCE çağır; `false` ise girdiyi atla. */
export function isKnownLineChangeOp(value: unknown): value is KnownLineChangeOp {
  return typeof value === 'string' && (LINE_CHANGE_OPS as readonly string[]).includes(value);
}

/**
 * Satırın **neden** listeden çıktığı (`op: "removed"`).
 *
 * ⚠️ Alan adı **bilerek `reason` DEĞİL**: platformun redaction katmanı `reason` anahtarını serbest-metin
 * PII sayıp **her derinlikte** siler → PII rızası olmayan kurulumlarda (yani tipik mali eklentide)
 * `undefined` gelirdi ve kural gereği **taşınan her satır storno edilirdi**. Aynı sebeple kök seviyede
 * `deleteReason`, satır seviyesinde `removeReason` kullanılır.
 */
export type RemoveReason =
  /** Satır **devredildi** — hedef zinciri sürdürüyor → **storno YAZMA**. `movedTo` ZORUNLU gelir. */
  | 'moved'
  /** Satır **izsiz silindi** — başka hiçbir yer bu satırı hesaba katmayacak → **STORNO ET**. */
  | 'deleted';

/**
 * Satırın **başka bir satıştan geldiğini** söyleyen soy alanı (`op: "created"` ile).
 * Kaynak satışta karşılığı bir `removed` + `movedTo` girdisidir.
 */
export interface LineMovedFrom {
  type: MovedToType;
  /** Kaynak hesabın kimliği (tableId / packetId / customerId). */
  id: string;
  /** Kaynak hesaptaki satırın kimliği. */
  lineId: string;
  /** İleriye dönük (additive) alanlar. */
  [extra: string]: unknown;
}

/** Devir hedefi (`op: "removed"` + `removeReason: "moved"`). */
export interface LineMovedTo {
  type: MovedToType;
  id: string;
  [extra: string]: unknown;
}

/** Tüm `lineChanges[]` girdilerinin ortak alanları. */
interface LineChangeBase {
  /** Değişen satırın kimliği (`orders[]` / `cancels[]` içindeki `lineId`). */
  lineId: string;
  /** İleriye dönük (additive) alanlar — tanımadığın alanı yok say. */
  [extra: string]: unknown;
}

/**
 * Bu satışta **yeni satır**. ⚠️ **Soy alanı VARSA yeni satış DEĞİLDİR** — önceki kaydının devamıdır,
 * **storno yazma**.
 */
export interface LineChangeCreated extends LineChangeBase {
  op: 'created';
  /** Satırın yeni hâli — şekli `orders[]` satırıyla **birebir aynı**. */
  after?: OrderLine;
  /** Satır **aynı satışta** bölündü; değer kaynak satırın `lineId`'si. Ciro bu satışta kalıyor. */
  splitFrom?: string;
  /** Satır **başka bir satıştan** geldi (bkz. {@link LineMovedFrom}). */
  movedFrom?: LineMovedFrom;
}

/** Aynı `lineId`, alanlar değişti → fark kaydedilir. */
export interface LineChangeUpdated extends LineChangeBase {
  op: 'updated';
  before?: OrderLine;
  after?: OrderLine;
}

/**
 * Satır `cancels[]`'a taşındı — **ADET KAPSAMLI**.
 *
 * ⚠️ {@link LineChangeCancelled.quantity} iptal edilen **adettir**; aynı `lineId` azaltılmış adetle
 * `orders[]`'da **hâlâ aktif olabilir** → satırı komple silme, negatif kaydı yalnız bu adet kadar yaz.
 *
 * ℹ️ Tam-değiştirmede (`update-orders`) **sepette olmayan satır artık iz bırakıyor**: eskiden
 * `orders[]`'dan sessizce düşerdi (`removed`/`deleted` görünürdü), şimdi `cancels[]`'a void kaydı
 * yazılır ve burada `cancelled` olarak gelir. Kuver satırı türev olduğu için dışlanır; void kaydı
 * `plugin:<pluginId>` aktör damgası taşır.
 */
export interface LineChangeCancelled extends LineChangeBase {
  op: 'cancelled';
  /** **İptal edilen ADET** (satır kalan adetle aktif kalabilir). */
  quantity?: number;
  before?: OrderLine;
}

/**
 * Satır listeden **çıktı**. Mali kararı {@link LineChangeRemoved.removeReason} belirler — tüketici
 * kuralı tek satır:
 *
 * ```ts
 * if (c.op === 'removed' && c.removeReason !== 'moved') storno(c);
 * ```
 *
 * `removeReason` çağıranın beyanı değil, `movedTo`'dan **türetilir** → hedefsiz bir `'moved'`
 * yayınlanması yapısal olarak imkânsızdır. **Belirsizlik daima storno tarafına düşer:** fazladan
 * storno mali olarak zararsız, eksik storno *Unveränderbarkeit* ihlalidir.
 */
export interface LineChangeRemoved extends LineChangeBase {
  op: 'removed';
  /** `'moved'` → devir (**storno yazma**) · `'deleted'` → izsiz silme (**storno et**). */
  removeReason: RemoveReason;
  /** YALNIZ `removeReason: 'moved'` iken gelir (**zorunlu**); aksi hâlde **hiç konmaz**. */
  movedTo?: LineMovedTo;
  before?: OrderLine;
}

/**
 * `data.lineChanges[]` girdisi — **hangi satırda ne oldu**. `op` ile daraltılır (discriminated union).
 *
 * ⚠️ **Bu blok bir OPTİMİZASYONDUR, KAYNAK DEĞİLDİR.** Gerçeğin kaynağı `orders[]` tam durumudur:
 * blok gelmezse, eksikse ya da tanımadığın bir `op` içeriyorsa **tam durumdan yakınsamaya devam et**.
 * Delta'yı **uygulama**, **doğrula**.
 *
 * ⚠️ **Sıra yoktur:** `sequence` **satış düzeyindedir**. Tek mutasyondan çıkan tüm girdiler **aynı**
 * `sequence`'a aittir; aralarından zamansal sıra çıkarma.
 */
export type LineChange =
  | LineChangeCreated
  | LineChangeUpdated
  | LineChangeCancelled
  | LineChangeRemoved;
