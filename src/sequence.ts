// Satış sırası — zarftaki `sequence` + `sequenceScope` ile BAYAT snapshot'ı tanıma.
//
// NEDEN: teslim sıralı DEĞİLDİR. Retry, kuyruk ve elle yeniden teslim yüzünden eski bir snapshot
// yeniden gelebilir; `occurredAt` bunu ayırt etmeye yetmez (saat kayması + aynı milisaniyede iki
// yazım mümkündür). `sequence` satışın kaçıncı durum değişikliği olduğunu söyler, `sequenceScope` ise
// numaranın hangi **satış hattında** geçerli olduğunu.
//
// ⚠️ Numara ATLAYABİLİR: `sequence` bir SATIŞ DÜZEYİ sayacıdır, "kaç olay aldım" sayacı DEĞİL.
// Sayacı ilerleten ama olay yayınlamayan noktalar vardır (teslim/hazır damgası, ödeme terminali
// yazımı, kampanya uygulaması, kapanış öncesi tutar onarımı). Ardışık iki olay arasında numaranın
// birden fazla artması olay kaybettiğin anlamına GELMEZ. Tek kural: aynı scope içinde daha küçük
// numara = bayat.
//
// ÜÇ YOLDA BULUNUR: (1) webhook zarfı kökü, (2) `table.close` / `packet.close` gate gövdesinin kökü
// (models/hook.ts), (3) `capability:fiscal.de` payload kökü (models/fiscal.ts). Üçü de AYNI
// sözleşmedir; bu modülün karar mantığı üçüne de uygulanır.
//
// İKİ GARANTİ:
//   1. `sequenceScope` YENİDEN KULLANILMAZ — scope yalnız KALICI bir yazımda üretilir ve değeri
//      rastgeledir; aynı değerin ikinci kez doğması pratikte imkânsızdır.
//   2. `sequence` scope İÇİNDE MONOTONDUR — sayaç yalnız ileri gider, asla geriye sarmaz. Atlanan
//      numara OLABİLİR; tekrar eden ya da azalan numara OLMAZ.
// ⚠️ KARŞILAŞTIRMA DAİMA AYNI SCOPE İÇİNDE yapılır — farklı scope'lar arasında sıra ilişkisi
// TANIMSIZDIR. Hat yeniden başlarsa (sayacı olmayan eski bir satışın ilk mutasyonu, ya da
// birleştirmede hedefin kendi hattı) YENİ scope üretilir ve sayaç 1'den başlar; bu, garantileri
// bozmaz ama scope'u yok sayan bir karşılaştırma YANLIŞ sonuç verir.
//
// Bu modül SAF karar mantığını verir; defteri (kalıcı depo) eklenti tutar. Defter anahtarı
// **(tenantId, sequenceScope)** olmalıdır — tek slotlu "yalnız son gördüğüm scope" tasarımı YANLIŞTIR
// ve geç gelen eski-satış olayının yeni satışın üstüne yazmasına yol açar.
import { isAnyEventType } from './catalog.js';

/**
 * Satış hattını **sonlandıran** olaylar (kural 4). Bunlardan biri işlendikten sonra aynı scope'ta
 * gelen bir `*.updated`, numarası eşit ya da büyük olsa bile satışı yeniden AÇMAZ.
 */
export const TERMINAL_SALE_EVENTS = [
  'table.closed',
  'table.deleted',
  'table.closed_deleted',
  'packet.closed',
  'packet.cancelled',
  'packet.deleted',
  'packet.closed_deleted',
] as const;
export type TerminalSaleEvent = (typeof TERMINAL_SALE_EVENTS)[number];

/** Sonlanmış bir satışı **geri açan** tek olay ailesi. */
export const REOPEN_SALE_EVENTS = ['table.reopened', 'packet.reopened'] as const;
export type ReopenSaleEvent = (typeof REOPEN_SALE_EVENTS)[number];

/** Satışı sonlandıran bir olay tipi mi? */
export function isTerminalSaleEvent(value: unknown): value is TerminalSaleEvent {
  return typeof value === 'string' && (TERMINAL_SALE_EVENTS as readonly string[]).includes(value);
}

/** Sonlanmış satışı geri açan bir olay tipi mi? */
export function isReopenSaleEvent(value: unknown): value is ReopenSaleEvent {
  return typeof value === 'string' && (REOPEN_SALE_EVENTS as readonly string[]).includes(value);
}

/** Karar için zarftan gereken en küçük şekil — {@link import('./models/envelope.js').WebhookEnvelope} buna uyar. */
export interface SequencedEnvelope {
  type: string;
  /**
   * Satışın kaçıncı durum değişikliği (1'den başlar). **Opsiyoneldir:** sayaç çözülemezse alan
   * **hiç konmaz** (`null` da gelmez) → sıra bilinmiyordur, o olay için karşılaştırmayı atla.
   */
  sequence?: number;
  /** `sq_` önekli opak satış hattı kimliği. Yoksa karşılaştırma yapılamaz. */
  sequenceScope?: string;
}

/**
 * Bir satış hattı için defterde tuttuğun kayıt. **`(tenantId, sequenceScope)` ile anahtarla** ve
 * terminal olaydan hemen sonra SİLME — en az yeniden-teslim penceresi kadar sakla (öneri: **7 gün**).
 * Erken silersen, geç gelen bir *ilk* teslim (tekrar değil → `id` dedup'u çalışmaz) "bu scope defterde
 * yok → kabul" yolundan geçip satışı diriltir.
 */
export interface SaleSequenceCursor {
  /** Bu scope için İŞLENMİŞ en büyük `sequence`. */
  sequence: number;
  /** Terminal bir olay işlendi mi (kural 4 için gerekir; numara karşılaştırması tek başına yetmez). */
  terminal?: boolean;
}

/**
 * Karar:
 * - `apply` — işle (defteri {@link advanceSequenceCursor} ile ilerlet).
 * - `stale` — aynı scope'ta daha KÜÇÜK numara → yok say.
 * - `terminal` — satış sonlanmış; bu olay onu diriltemez → yok say (yalnız `*.reopened` geri açar).
 * - `unsequenced` — zarf sıra bilgisi taşımıyor → karşılaştırma yapılamaz, **bugünkü davranışını
 *   sürdür**. ⚠️ `sequence: 0` VARSAYMA: yokluk "sıra bilinmiyor" demektir.
 */
export type SequenceVerdict = 'apply' | 'stale' | 'terminal' | 'unsequenced';

/**
 * Gelen olayı defterdeki kayıtla karşılaştırır (kural 2–4).
 *
 * **Eşit `sequence` sıra bilgisi TAŞIMAZ:** tekrar teslimi zarf `id`'si ile dedup et; farklı içerikli
 * eşit-numaralı iki olay aralarında güvenilir bir sıra OLMADIĞI anlamına gelir → son gelen kazanır
 * (bu yüzden eşitlikte karar `apply`'dır).
 *
 * @param envelope Teslim edilen zarf (`type` + opsiyonel `sequence`/`sequenceScope`).
 * @param cursor Bu `sequenceScope` için defterdeki kayıt; hiç yoksa `null`/`undefined`.
 */
export function sequenceVerdict(
  envelope: SequencedEnvelope,
  cursor: SaleSequenceCursor | null | undefined,
): SequenceVerdict {
  const { sequence, sequenceScope } = envelope;
  if (typeof sequence !== 'number' || !Number.isFinite(sequence) || !sequenceScope) return 'unsequenced';
  if (!cursor) return 'apply';
  if (sequence < cursor.sequence) return 'stale';
  // Terminal kilidi: sonlanmış satışı yalnız *.reopened geri açar. Kapanıştan SONRA gelen bir
  // *.closed_deleted (storno sinyali) ise işlenmelidir — terminal olaylar birbirini kilitlemez.
  if (cursor.terminal && !isReopenSaleEvent(envelope.type) && !isTerminalSaleEvent(envelope.type)) {
    return 'terminal';
  }
  return 'apply';
}

/**
 * İşlenen olaydan sonra defter kaydını üretir (saf — girdiyi değiştirmez).
 * Sıra bilgisi taşımayan zarf defteri **ilerletmez** (mevcut kaydı olduğu gibi döndürür).
 */
export function advanceSequenceCursor(
  cursor: SaleSequenceCursor | null | undefined,
  envelope: SequencedEnvelope,
): SaleSequenceCursor {
  const previous: SaleSequenceCursor = cursor ? { ...cursor } : { sequence: 0 };
  const { sequence } = envelope;
  if (typeof sequence !== 'number' || !Number.isFinite(sequence) || !envelope.sequenceScope) return previous;
  const next: SaleSequenceCursor = { sequence: Math.max(previous.sequence, sequence) };
  const terminal = isTerminalSaleEvent(envelope.type)
    ? true
    : isReopenSaleEvent(envelope.type)
      ? false
      : previous.terminal === true;
  if (terminal) next.terminal = true;
  return next;
}

/**
 * Defter anahtarı — `(tenantId, sequenceScope)`. Tek slotlu tasarımı önlemek için anahtarı **her
 * zaman** bu yardımcıdan üret. Zarf sıra bilgisi taşımıyorsa `null` döner (kaydedecek bir şey yok).
 */
export function sequenceKey(tenantId: string, envelope: SequencedEnvelope): string | null {
  if (!tenantId || !envelope.sequenceScope) return null;
  return `${tenantId}:${envelope.sequenceScope}`;
}

/**
 * Satış hattı olayı mı — sıra defterini yalnız masa/paket satış olayları için tut.
 * (Katalog/müşteri/lifecycle olayları `sequence` taşımaz.)
 */
export function isSaleSequenceEvent(type: unknown): boolean {
  if (typeof type !== 'string' || !isAnyEventType(type)) return false;
  return type.startsWith('table.') || type.startsWith('packet.');
}
