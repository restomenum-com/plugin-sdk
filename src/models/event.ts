// Hesap yaşam döngüsü olayları — bir masa/paket hesabı AÇILDIKTAN SONRA başına gelen her şey:
// kalem/ödeme değişikliği (`*.updated`), kapanmış satışın geri alınması (`*.reopened`) ve hesabın
// başka bir hesaba devredilmesi (`*.deleted`).
//
// ⛔ Şekiller UYDURULMADI: "Hesap Yaşam Döngüsü" sözleşmesindeki gerçek gövdelerden alındı.
//
// ÜÇ SÖZLEŞME KURALI (hepsi bu dosyadaki tiplerin ötesinde davranışsaldır):
//  1. UPSERT — `data` değişimden SONRAKİ hesabın TAM HÂLİDİR, delta DEĞİL. `orders[]`/`payments[]`
//     her zaman tam listedir; kendi kopyanı tamamen değiştir, satır delta'sı uygulamaya çalışma.
//  2. SIRA GARANTİ EDİLMEZ — `occurredAt` karşılaştır; elindekinden eski bir olay geç gelirse yok say.
//  3. ⚠️ ECHO KORUMASI SENDE — Callback API ile yaptığın değişikliğin olayı SANA DA TESLİM EDİLİR.
//     Platform kaynağa göre eleme YAPMAZ (Stripe/Shopify/Slack/GitHub ile aynı davranış). Yaz→olay
//     al→tekrar yaz döngüsüne girmemek SENİN SORUMLULUĞUNDA — {@link isOwnEcho} ile ele:
//         if (isOwnEcho(envelope, MY_PLUGIN_ID)) return;
//     `id` dedup'u bunu YAPMAZ: echo farklı `id`'li YENİ bir olaydır.
import type { OrderLine, PaymentLine, Packet } from './packet.js';
import type { Table } from './table.js';
import type { LineChange } from './lineChange.js';

// ── Zarftaki `actor` — değişikliğe kimin sebep olduğu ──────────────────────────────────────────

/** `staff` (panel/POS) · `plugin` (Callback API) · `system` (platform otomatik işlemi). */
export const ACTOR_TYPES = ['staff', 'plugin', 'system'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

/** `actor.role` — personel yetki sınıfı. */
export const ACTOR_ROLES = ['manager', 'staff'] as const;
export type ActorRole = (typeof ACTOR_ROLES)[number];

/**
 * Değişikliği KİMİN yaptığı — zarfta, `data`'nın **DIŞINDA** durur (bkz. {@link WebhookEnvelope}).
 * Veri izni eksikken `data` boşaltılır ama atıf bilgisi **kaybolmaz**. Kimlik bilinmiyorsa alan
 * **hiç konmaz** (varsayılan uydurulmaz).
 *
 * ⚠️ **GÜVEN SEVİYELERİ EŞİT DEĞİL:**
 * - `pluginId` → **doğrulanmış** (imzalı çağrıdan gelir).
 * - `userId` / `role` → **DOĞRULANMAZ.** Personel kasada PIN ile seçilir; backend bunu
 *   doğrulamaz. Yetkilendirme kararı verirken bunlara **güvenme**.
 * - ⚠️ Mali/kasa ataması için **{@link Origin.deviceId}'yi TEMEL ALMAYIN** — alan sözleşmeden
 *   çıkarıldı, platform artık göndermiyor (bkz. {@link Origin}). Personel kimliği burada
 *   (`userId`, doğrulanmaz); **cihaz/kasa kimliği tüketicinin kendi beyanıdır**
 *   (`fiscal.de` → `registerId`) ve eşleme eklentinin kendi ayarlarında tutulur.
 *
 * Ad, e-posta ve ham yetki listesi zarfta **yoktur**; `userId` opaktır. Bir kişiye çözmek
 * `GET /users/get` gerektirir (`users:read` + rıza).
 */
export interface Actor {
  type: ActorType;
  /**
   * İşlemi yapan personel — **opak** kimlik. ⚠️ PIN ile seçilir, **backend'de doğrulanmaz**:
   * denetim izi olarak yaz, yetki kararı olarak **kullanma**.
   */
  userId?: string;
  /** Personelin yetki sınıfı. ⚠️ `userId` ile aynı güven seviyesi — doğrulanmaz. */
  role?: ActorRole;
  /** Yalnız `type === 'plugin'` iken: değişikliği yapan eklentinin kimliği. ✅ Doğrulanmış. */
  pluginId?: string;
}

/**
 * İşlemin NEREDEN geldiği — zarfta, `data`'nın **DIŞINDA**.
 *
 * @deprecated **SÖZLEŞMEDEN ÇIKARILDI — platform bu alanı GÖNDERMİYOR** (19 Ağustos 2026). Tip
 * yalnız derlemeleri kırmamak için duruyor ve bir sonraki majör sürümde kaldırılacak; **yeni kod
 * `origin`'e dayanmasın.** Gelmeyen bir alandan mali atıf kurmak sessiz `undefined` değil,
 * **yanlış kasa kimliği** demektir (Almanya'da `Z_KASSE_ID` yasal bir beyandır).
 *
 * **Yerine ne kullanılır:**
 * - **Kim** → `actor.userId` (zarfta; ⚠️ doğrulanmaz, denetim izi olarak yaz).
 * - **Hangi kasa/terminal** → **tüketicinin kendi beyanı**: `fiscal.de` çağrısında `registerId`.
 *   Personel/cihaz → kasa eşlemesi **eklentinin kendi ayarlarındadır**, platformdan türetilmez.
 *
 * ℹ️ Alan yayındayken de kasa atfı için zayıf bir temeldi: `deviceId` bir **hesap** kimliğiydi
 * (`terminalId` değil) — aynı hesap birden çok cihazda açık olabiliyordu ve sahada aynı ortak
 * hesap birden çok tablette aynı değeri taşıyordu.
 */
export interface Origin {
  /** @deprecated Platform göndermiyor — bkz. {@link Origin}. */
  deviceId?: string;
}

// ── `*.updated` → `data.changed` ───────────────────────────────────────────────────────────────

/**
 * Hangi işlemin olayı tetiklediği — **yalnız filtre ipucudur**.
 *
 * ⚠️ Gövde sözleşmesi bu değere göre **değişmez** (her zaman hesabın tam hâli) ve liste ileride
 * büyüyebilir → tanımadığın bir değer (ya da `null`) görürsen olayı **yine de işle**. `switch`
 * yazıyorsan `default` dalı olayı düşürmemeli.
 */
export const CHANGED_REASONS = [
  /** Hesaba yeni kalem yazıldı. */
  'order_added',
  /** Kalem düzenlendi — adet, not, ekstra, seçenek. */
  'order_updated',
  /** Kalem iptal edildi, `cancels[]`'a taşındı. */
  'order_cancelled',
  /** Satır indirimi değişti. */
  'order_discounted',
  /** Kalemler hesaplar arası taşındı veya hesap bölündü. */
  'order_moved',
  /** Ödeme alındı — kısmi tahsilat dahil. */
  'payment_added',
  /** Ödeme satırları tam değiştirmeyle güncellendi. */
  'payment_updated',
  /** Ödeme satırı iptal edildi. */
  'payment_cancelled',
  /** Kuver oranı değişti, kuver satırı ve toplam yeniden kuruldu. */
  'kuver_changed',
  /** ÖKC veya e-fatura senkronu kalemleri damgaladı. */
  'fiscal_synced',
] as const;
export type ChangedReason = (typeof CHANGED_REASONS)[number];

// ── `*.deleted` → devir ────────────────────────────────────────────────────────────────────────

/**
 * Hesabın **kapanmadan** nasıl devredildiği.
 *
 * ⚠️ Alan adı bilerek `reason` **değil**: gizlilik kırpması `reason` anahtarını serbest metin sayıp
 * her derinlikte siler (`cancels[].reason` için doğru davranış). Aynı adı taşısaydı bu whitelist
 * değeri, PII rızası olmayan tüketicilerde **sessizce düşerdi**.
 */
export const DELETE_REASONS = [
  /** İki hesap birleştirildi — masa veya paket birleştirme. */
  'merged',
  /** Satırlar boş veya yeni bir masaya taşındı. */
  'moved_to_table',
  /** Satırlar müşterinin cari hesabına aktarıldı. */
  'moved_to_account',
] as const;
export type DeleteReason = (typeof DELETE_REASONS)[number];

/** Satırların devredildiği hedefin türü. */
export const MOVED_TO_TYPES = ['table', 'packet', 'customer'] as const;
export type MovedToType = (typeof MOVED_TO_TYPES)[number];

/** `deleteReason` → beklenen `movedTo.type` değerleri. */
export const DELETE_REASON_TARGETS: Record<DeleteReason, readonly MovedToType[]> = {
  merged: ['table', 'packet'],
  moved_to_table: ['table'],
  moved_to_account: ['customer'],
};

/** Devir hedefi — `null` ise hedef çözülemedi: kaydı kapat ama satırları bir yere **bağlama**. */
export interface MovedTo {
  type: MovedToType;
  id: string;
}

// ── `*.reopened` → storno zinciri ──────────────────────────────────────────────────────────────

/**
 * Geri açılan satışın **kapanış** kaydına bağı.
 *
 * `saleId` **kapanış kaydının** kimliğidir → storno edeceğin kaydı bununla bul. Masada kapanış
 * olayının **`uuid`**'siyle eşleşir, `tableId`'siyle **değil** (o alan masa slug'ı oldu); pakette
 * `packet.closed`'ın `packetId`'si ile birebir aynıdır. Alan `null` ise zincir çözülemedi: hesabı yeni
 * bir açık hesap gibi ele al ama **hiçbir** kapanmış kaydı storno etme (hangisi olduğunu bilmiyorsun).
 */
export interface ReopenedFrom {
  saleId: string;
  /**
   * **Önceki kapanışın** belge numarası — yerine geçen fişe atıf basmak için budur ("… nolu belge
   * yerine"). ⚠️ Satış yeniden kapanınca sayaçtan **başka** bir numara alır: `docNo` satış kimliği
   * değildir, kimlik `saleId`/`uuid`'dir.
   */
  docNo?: number;
  /** Orijinal kapanış anı (epoch ms). */
  closedAt?: number;
}

// ── İptal edilmiş satır ────────────────────────────────────────────────────────────────────────

/**
 * `cancels[]` satırı — hesaptan düşülmüş kalem. Aktif satırla ({@link OrderLine}) aynı şekle sahiptir,
 * ek olarak iptal gerekçesi ve zamanı taşır.
 *
 * ⚠️ `reason` **serbest kullanıcı girdisidir** → PII rıza kapısına tabidir (rıza yoksa düşer),
 * `metadata` ise düşmez.
 */
export interface CancelledLine extends OrderLine {
  reason?: string | null;
  /** İptal anı (epoch ms). */
  cancelledAt?: number;
}

// ── Olay gövdeleri ─────────────────────────────────────────────────────────────────────────────

/** Üç masa olayının ortak gövdesi: `tables/get` ile aynı kanonik şekil + iptal listesi. */
interface TableAccountBase extends Table {
  /** İptal edilmiş kalemler — aktif `orders[]`'dan düşenler. */
  cancels?: CancelledLine[];
}

/** Üç paket olayının ortak gövdesi: `packets/get` ile aynı kanonik şekil + iptal listesi. */
interface PacketAccountBase extends Packet {
  /** İptal edilmiş kalemler — aktif `orders[]`'dan düşenler. */
  cancels?: CancelledLine[];
}

/**
 * `table.updated` — açık dine-in masa hesabında kalem veya ödeme değişti.
 *
 * ⚠️ **Satır düzeyinde ayrı olay YOKTUR**: kalem ekleme/düzenleme/iptal, indirim, kuver, ödeme alma
 * ve iptali, masa taşıma/bölme ve ÖKC senkronu hepsi bu tek olayla bildirilir.
 */
export interface TableUpdatedPayload extends TableAccountBase {
  /** Filtre ipucu — bilinmeyen değer ve `null` mümkündür (bkz. {@link ChangedReason}). */
  changed?: ChangedReason | string | null;
  /**
   * Satır düzeyi delta — hangi kalem değişti, ne kadarı iptal edildi, hangi yeni satır hangisinin
   * devamı (bkz. {@link LineChange}).
   *
   * YALNIZ satır düzeyinde bir şey değiştiğinde gelir (ödeme eklenmesi gibi olaylarda alan **hiç
   * konmaz**). ⚠️ **Optimizasyondur, kaynak değildir**: gerçeğin kaynağı `orders[]` tam durumudur.
   */
  lineChanges?: LineChange[];
}

/**
 * `table.reopened` — kapanmış dine-in masa geri açıldı. **Yeni bir satış değildir**: kapanışta
 * oluşturduğun kaydı storno et, hesabı tekrar açık say, yeniden kapanınca `table.closed` ile yeni
 * kayıt kes.
 *
 * ⚠️ **Masa geri açılınca YENİ BİR KİMLİK alır** (`Masa 5` → `Masa 5*`) → `tableId` kapanıştakinden
 * **farklıdır**; bağ yalnız `reopenedFrom` üzerinden kurulur. (Pakette kimlik korunur.)
 * `occurredAt` **geri açılma** anıdır, orijinal siparişin oluşturulma zamanı değil.
 */
export interface TableReopenedPayload extends TableAccountBase {
  reopenedFrom?: ReopenedFrom | null;
}

/**
 * `table.deleted` — masa hesabı **kapanmadan** başka bir hesaba devredildi ve dokümanı kaldırıldı.
 * Gövde kaldırılmadan önceki son hâldir.
 *
 * Kısmi devirde bu olay **atılmaz**: satırların bir kısmı kalıyorsa hesap durur → `table.updated`
 * (`changed: "order_moved"`) gelir.
 */
export interface TableDeletedPayload extends TableAccountBase {
  deleteReason?: DeleteReason | string | null;
  movedTo?: MovedTo | null;
}

/** `packet.updated` — paket/teslimat hesabında kalem veya ödeme değişti (masa ile aynı sözleşme). */
export interface PacketUpdatedPayload extends PacketAccountBase {
  /** Filtre ipucu — bilinmeyen değer ve `null` mümkündür (bkz. {@link ChangedReason}). */
  changed?: ChangedReason | string | null;
  /** Satır düzeyi delta — masa ile aynı sözleşme (bkz. {@link TableUpdatedPayload.lineChanges}). */
  lineChanges?: LineChange[];
}

/**
 * Teslimat statüsü kümesi (`packet.status_changed`).
 *
 * ⚠️ Sözlük **genişleyebilir** → tanımadığın değeri güvenle yok say, olayın tamamını atma.
 */
export const PACKET_STATUSES = ['none', 'Approved', 'Ready', 'OnDelivery', 'Delivered', 'Rejected'] as const;
export type PacketStatus = (typeof PACKET_STATUSES)[number];

/**
 * `packet.status_changed` — **YENİ OLAY.**
 * Paketin **teslimat statüsü** değişti.
 *
 * **Neden ayrı olay:** statü, kuryeden müşteri bildirimine kadar `packet.updated`'tan **farklı bir
 * tüketici kitlesini** ilgilendirir; onları `updated` gürültüsü içinde filtre yazmaya zorlamamak için
 * ayrıldı (Square `order.fulfillment.updated`, Shopify `fulfillments/update` ile aynı ayrım).
 *
 * Gövde `packet.updated` ile **aynı şekildedir** + iki alan.
 *
 * ⚠️ **Zarfta `actor` BULUNMAZ:** olayı yayınlayan bir Firestore trigger'ıdır ve yazımı kimin yaptığını
 * göremez. Uydurma bir aktör, echo bastırma yapan tüketiciyi yanıltırdı → `isOwnEcho` bu olayda daima
 * `false` döner; kendi yazdığın statü değişimini ayırt etmen gerekiyorsa kendi tarafında izle.
 *
 * ℹ️ Statü **değişmeyen** yazımlarda olay **çıkmaz** — kalem/tahsilat güncellemeleri bunu tetiklemez.
 */
export interface PacketStatusChangedPayload extends PacketAccountBase {
  /** Yeni teslimat statüsü (bkz. {@link PACKET_STATUSES}). */
  status?: PacketStatus | string | null;
  /**
   * Önceki statü — **uydurulmaz**: bilinmiyorsa `null` gelir. Böylece `none → OnDelivery` ile
   * `Ready → OnDelivery` ayırt edilebilir; ilki **atlanmış bir adım** demektir.
   */
  previousStatus?: PacketStatus | string | null;
}

/**
 * `packet.reopened` — kapanmış paket geri açıldı.
 *
 * Masadan tek farkı kimlik davranışıdır: **paket kimliği KORUNUR** →
 * `packetId === reopenedFrom.saleId`. Paket dokümanı aynı kimlikle yeniden yazılsa da platform bunu
 * `packet.created` olarak **göndermez** — geri alınan satış yeni sipariş sanılmasın diye tip ayrılır.
 */
export interface PacketReopenedPayload extends PacketAccountBase {
  reopenedFrom?: ReopenedFrom | null;
}

/** `packet.deleted` — paket hesabı kapanmadan devredildi (birleştirme veya cari hesaba aktarma). */
export interface PacketDeletedPayload extends PacketAccountBase {
  deleteReason?: DeleteReason | string | null;
  movedTo?: MovedTo | null;
}

// ── Kapanış iptali (gate onayından SONRA düşen kapanış) ───────────────────────────────────────

/**
 * Kapanışın neden düştüğü. Dördü de aynı sonucu doğurur: **kestiğin fişi storno et.**
 *
 * ⚠️ Liste ileride büyüyebilir → tanımadığın değeri de **iptal** say (fişi storno et), olayı düşürme.
 */
export const CLOSE_ABORT_REASONS = [
  /** Tahsilat borcun ALTINDA kaldı. Personel tahsilatı tamamlayıp yeniden kapatacak. */
  'underpaid',
  /** Tahsilat borcu AŞTI — fazla tahsilat kabul edilmiyor. */
  'overpaid',
  /** Ödeme var, kalem yok. */
  'payment_without_order',
  /** `total` kalemlerle tutmuyordu; sunucu düzeltti ve kapanışı reddetti → düzeltilmiş tutarla yeni kapanış gelir. */
  'total_repaired',
] as const;
export type CloseAbortReason = (typeof CLOSE_ABORT_REASONS)[number];

/**
 * `table.close_aborted`.
 *
 * **Onayladın, imzaladın, kapanış yine de düştü.** Gate akışında eklenti ÖNCE sorulur, kapanış SONRA
 * yürütülür; mali bir eklenti `allow` dediği anda fişi imzalamış olabilir. İki adım arasında masaya
 * bir kalem ya da ödeme eklenirse kapanış ön koşulu bozulur ve `closeTable` reddeder → mali izinde
 * fişi kesilmiş, POS'ta hâlâ açık bir satış kalır. Bu olay o **dar pencerenin telafisidir**: gördüğün
 * anda kestiğin fişi **storno et**.
 *
 * ⚠️ Yalnız **gate gerçekten çalıştıysa** yayınlanır (istek `gateTokens` taşımıyorsa imzalanmış bir
 * fiş de yoktur, sinyal üretilmez).
 *
 * ⚠️ **İptal, kapanışın tersi DEĞİLDİR:** satış hattı **sürer** — aynı `sequenceScope`, `sequence`
 * **artmadan**. Defterini kapatma, aynı satışın devamını bekle.
 *
 * ℹ️ **Paket karşılığı da yayınlanıyor:** {@link PacketCloseAbortedPayload} (`packet.close_aborted`) —
 * **birebir aynı sözleşme**, yalnız gövde paket şeklindedir.
 *
 * Gövde `table.updated` ile **aynı kanonik şekildir** (kapanış denemesi anındaki son hâl) + `abortReason`.
 */
export interface TableCloseAbortedPayload extends TableAccountBase {
  /** Kapanışın düşme sebebi (bkz. {@link CLOSE_ABORT_REASONS}); tanımadığın değeri de iptal say. */
  abortReason?: CloseAbortReason | string;
}

/**
 * `packet.close_aborted`.
 *
 * {@link TableCloseAbortedPayload}'ın **paket karşılığı**: aynı gerekçe, aynı kurallar, aynı
 * `abortReason` sözlüğü — tek fark gövdenin **paket şekli** olmasıdır (`packet.updated` ile aynı
 * kanonik şekil + `abortReason`).
 *
 * **Onayladın, imzaladın, kapanış yine de düştü:** `packet.close` gate'inde `allow` dedikten sonra
 * pakete kalem/ödeme eklenirse kapanış ön koşulu bozulur ve reddedilir → imzaladığın fişin karşılığı
 * kalmaz. Bu olayı gördüğün anda **kestiğin fişi storno et**.
 *
 * ⚠️ Yalnız **gate gerçekten çalıştıysa** yayınlanır · **iptal, kapanışın tersi değildir**: satış hattı
 * sürer (aynı `sequenceScope`, `sequence` **artmadan**) → defterini kapatma.
 */
export interface PacketCloseAbortedPayload extends PacketAccountBase {
  /** Kapanışın düşme sebebi (bkz. {@link CLOSE_ABORT_REASONS}); tanımadığın değeri de iptal say. */
  abortReason?: CloseAbortReason | string;
}

/**
 * `table.closed_deleted` / `packet.closed_deleted` — **KAPANMIŞ bir satışın kaydı SİLİNDİ.**
 *
 * ⚠️ `*.deleted` ile KARIŞTIRMA: o **açık** bir hesabın başka hesaba **devri**dir (veri yaşar, sahip
 * değişir). Bu ise **kapanmış** bir satışın **yok edilmesidir** — kapanışta kestiğin belgenin
 * dayanağı ortadan kalkar.
 *
 * **Mali/muhasebe eklentileri için storno sinyali:** `*.closed` ile kayıt oluşturduysan (fiş, fatura,
 * ciro satırı) bu olayda onu **storno et**. `*.reopened`'dan farkı: orada satış tekrar açılır ve
 * yeniden kapanınca yeni bir kayıt gelir; burada satış **geri gelmez**.
 *
 * Zincir: {@link ClosedSaleDeletedPayload.saleId} **kapanış kaydının** kimliğidir — storno edeceğin
 * kaydı bununla bul. Masada artık kapanış olayının **`uuid`**'siyle eşleşir, `tableId`'siyle
 * **değil** (o alan masa slug'ı oldu); pakette `packet.closed`'ın `packetId`'si ile birebir aynıdır.
 */
export interface ClosedSaleDeletedPayload {
  /**
   * Silinen satışın kimliği = **kapanış kaydının** kimliği. Masada kapanış olayının `uuid`'si,
   * pakette `packet.closed`'ın `packetId`'si ile eşleşir.
   */
  saleId: string;
  /** Kanonik kanal — masa satışında `"TABLE"`, pakette `"PACKET"`. */
  channel?: string;
  /** Satışın silinme anındaki durumu (gözlenen değer: `"COMPLETED"`). */
  status?: string | null;
  /** Satışın KAPANDIĞI an (epoch ms). */
  closedAt?: number;
  /** Kaydın SİLİNDİĞİ an (epoch ms). `occurredAt` ile aynı olması beklenir. */
  deletedAt?: number;
  /** Silinmeden önceki **tam** kalem listesi. */
  orders?: OrderLine[];
  /** Silinmeden önceki **tam** ödeme listesi. */
  payments?: PaymentLine[];
  /** İleriye dönük (additive) alanlar — tanımadığın alanı yok say. */
  [extra: string]: unknown;
}

/** Altı hesap yaşam döngüsü gövdesinin birliği. */
export type AccountLifecyclePayload =
  | TableUpdatedPayload
  | TableReopenedPayload
  | TableDeletedPayload
  | PacketUpdatedPayload
  | PacketReopenedPayload
  | PacketDeletedPayload
  | ClosedSaleDeletedPayload;

/** Altı hesap yaşam döngüsü olayının tipleri. */
export const ACCOUNT_LIFECYCLE_EVENTS = [
  'table.updated',
  'table.reopened',
  'table.deleted',
  'packet.updated',
  'packet.reopened',
  'packet.deleted',
  'table.closed_deleted',
  'packet.closed_deleted',
] as const;
export type AccountLifecycleEvent = (typeof ACCOUNT_LIFECYCLE_EVENTS)[number];

/** Bir event tipi hesap yaşam döngüsü olaylarından biri mi? */
export function isAccountLifecycleEvent(value: unknown): value is AccountLifecycleEvent {
  return typeof value === 'string' && (ACCOUNT_LIFECYCLE_EVENTS as readonly string[]).includes(value);
}

/**
 * **Bu olayı ben mi tetikledim?** — döngü koruması.
 *
 * Callback API ile yaptığın değişikliğin olayı **sana da teslim edilir**; platform kaynağa göre
 * eleme yapmaz. Handler'ının EN BAŞINDA bunu çağır, yoksa yaz→olay al→tekrar yaz döngüsüne
 * girersin:
 *
 * @example
 * if (isOwnEcho(envelope, MY_PLUGIN_ID)) return; // kendi yazımım — yok say
 *
 * ⚠️ `id` dedup'u bunun YERİNE GEÇMEZ: echo farklı `id`'li YENİ bir olaydır, dedup onu durdurmaz.
 * `actor` hiç gelmemişse (kaynak bilinmiyor) `false` döner — bilinmeyeni kendine mal etme.
 */
export function isOwnEcho(envelope: { actor?: Actor }, myPluginId: string): boolean {
  const actor = envelope.actor;
  return actor?.type === 'plugin' && actor.pluginId === myPluginId;
}

/**
 * Upsert anahtarı — **satışın ömür boyu sabit kimliği**. Kendi kopyanı bu anahtarla **tamamen
 * değiştir**: `store.set(accountKey(data), data)`.
 *
 * Öncelik sırası: **`uuid`** → `saleId` (`*.closed_deleted`) → `tableId`/`packetId` (yalnız `uuid`
 * taşımayan **eski** dokümanlar için geri düşüş).
 *
 * ⚠️ **DAVRANIŞ DÜZELTMESİ:** bu yardımcı önce `tableId`/`packetId` döndürüyordu — ama o alan bir
 * **adrestir, kimlik değil** ve tek satış içinde biçim değiştirir (`masa-904` → geri açmada
 * `masa-904*` → kapanışta kapanış kaydının kimliği). Sahada ölçüldü: aynı masanın mali kayıtları
 * **üç ayrı anahtara** dağıldı (siparişler `masa-904`'te, fiş kapanış kimliğinde) — yani aynı satışın
 * sipariş kayıtlarıyla fişinin bağı koptu. Artık `uuid` önce gelir; geri açmanın yıldızlı yeniden
 * adlandırması anahtarı **değiştirmez**.
 *
 * ℹ️ Storno hedefini yine `reopenedFrom.saleId` ile bul — o **kapanış kaydının** kimliğidir.
 */
export function accountKey(data: AccountLifecyclePayload): string | null {
  const d = data as { uuid?: unknown; saleId?: unknown; tableId?: unknown; packetId?: unknown };
  // Satış kimliği: ömür boyu sabit, geri açma/kapanışta korunur.
  if (typeof d.uuid === 'string' && d.uuid) return d.uuid;
  // `*.closed_deleted` gövdesinde tableId/packetId YOKTUR; kimlik saleId'dedir (= kapanış kaydı).
  if (typeof d.saleId === 'string' && d.saleId) return d.saleId;
  // Geri düşüş — `uuid` taşımayan ESKİ dokümanlar (alan null gelir, düşmez).
  if (typeof d.tableId === 'string' && d.tableId) return d.tableId;
  if (typeof d.packetId === 'string' && d.packetId) return d.packetId;
  return null;
}
