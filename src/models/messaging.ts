// Eklentiler-arası mesajlaşma (messaging.send@v1) — tüketici + sağlayıcı sözleşmeleri.
// Tüketici: client.messaging.send() ile bağlı sağlayıcıya mesaj isteği yollar (sağlayıcının
// kimliğini bilmez; platform yönlendirir). Sağlayıcı: actionUrl'üne (yoksa webhookUrl) gelen
// imzalı `type:"capability"` POST'unu işler ve MessagingCapabilityResponse döner.
// Jenerik zarf/yardımcılar (CapabilityRequest, CapabilityResponse, capabilityResponse,
// parseCapabilityRequest) capability-agnostik olup models/capability.ts'tedir; burada messaging'e daraltılır.
import type { CapabilityRequest, CapabilityResponse } from './capability.js';
import type { MessageTemplateId } from '../catalog.js';

/**
 * Mesaj hedefi — TİPLİ BİRLİK (opak referans; HAM PII YASAK). Telefonu SAĞLAYICI çözer (resolveRecipientPhone).
 * Tam olarak BİR alan verilir:
 *   { customerId } → Cari/CRM müşteri        (customers.get(id).phone)
 *   { packetId }   → paket/teslimat müşterisi (packets.get(id).customer.phone) — walk-in dahil, CRM'de olmayabilir
 * (personel { userId } ileride — users.get telefonu açınca.)
 */
export type MessagingTarget =
  | { customerId: string }
  | { packetId: string };

export type MessagingChannel = 'whatsapp' | 'sms';

/** Tüketicinin gönderdiği istek (client.messaging.send girdisi). text veya template'ten en az biri. */
/**
 * Şablon referansı — **TEK TANIM**: tüketici ({@link MessagingSendInput}) ile sağlayıcı
 * ({@link MessagingSendPayload}) aynı tipi paylaşır. İki yerde ayrı ayrı tanımlanırsa alanlar ayrışır
 * (bir kez oldu: `language` tüketiciye eklenip sağlayıcıya eklenmemişti → dil sağlayıcıya hiç ulaşmıyordu).
 *
 * Platform sözlüğü {@link MESSAGE_TEMPLATES}: id'ler platform-sahiplidir, sağlayıcı bunları kendi
 * kanal-onaylı şablonuna eşler → tenant sağlayıcı değiştirse de tüketici kodu değişmez.
 * Relay kuralı: sağlayıcı şablon beyan ettiyse, beyanında olmayan sözlük id'si 400 `plugin.messaging.templateUnsupported` alır; sağlayıcı çağrılmaz.
 * Beyan yoksa ya da id sözlük dışıysa istek geçer.
 */
export interface MessagingTemplateRef {
  /**
   * Platform sözlüğünden bir id (**önerilen** — taşınabilir) VEYA sağlayıcıya özgü serbest id.
   * Serbest id geriye dönük uyum içindir ve **taşınabilir değildir**: tenant sağlayıcı değiştirdiğinde
   * `invalid_template` alırsın.
   */
  id: MessageTemplateId | (string & {});
  /**
   * Şablon dili (BCP-47, ör. "tr" / "en"). Verilmezse sağlayıcı tenant dilini kullanır.
   * Şablonlar kanal tarafında **dil bazında** onaylandığından çok dilli tenant'ta bunu açıkça ver.
   */
  language?: string;
  /**
   * Şablon parametreleri (serialize ≤1KB; değerler yalnız string/sayı/boolean — nested yasak).
   * Platform sözlüğündeki bir id için beklenen anahtarlar: `messageTemplateFields(id)`.
   */
  params?: Record<string, string | number | boolean>;
}

export interface MessagingSendInput {
  to: MessagingTarget;
  /** Kanal tercihi; verilmezse sağlayıcı seçer. */
  channel?: MessagingChannel;
  /** Serbest metin (≤1600). */
  text?: string;
  /**
   * Şablonlu gönderim ({@link MessagingTemplateRef}). Tüketicinin verdiği referans **aynen**
   * sağlayıcıya ulaşır (`MessagingSendPayload.template`).
   *
   * `text` ya da `template`'ten en az biri verilmelidir. WhatsApp'ta işletme-başlatımlı mesajlar
   * 24 saatlik hizmet penceresi dışında genellikle **onaylı şablon** gerektirir; serbest metin
   * sağlayıcı tarafından reddedilebilir — bu senaryoda `template` kullan.
   */
  template?: MessagingTemplateRef;
  /**
   * ZORUNLU — çift gönderim koruması. Aynı key aynı requestId'yi üretir; terminal başarı
   * tekrarında sağlayıcı ÇAĞRILMAZ (saklanan sonuç döner). Timeout'ta AYNI key ile retry et.
   */
  idempotencyKey: string;
  /** Sağlayıcıya opak ek veri (serialize ≤1KB; değerler yalnız string/sayı/boolean — nested yasak). PII koyma. */
  metadata?: Record<string, string | number | boolean>;
}

/** Sağlayıcının iş sonucu. accepted = sağlayıcı kuyruğuna girdi (teslim DEĞİL — accepted ≠ delivered). */
export type MessagingStatus = 'accepted' | 'sent' | 'failed';

export interface MessagingError {
  code: string;
  message?: string;
}

/** client.messaging.send dönüşü (platform envelope'unun data'sı). */
export interface MessagingSendResult {
  /** Platform istek kimliği — idempotencyKey'den deterministik; durum eşleştirmede kullan. */
  requestId: string;
  status: MessagingStatus;
  /** Sağlayıcının kendi mesaj kimliği (varsa). */
  providerMessageId?: string;
  /** status:"failed" ise sağlayıcının hata detayı. */
  error?: MessagingError;
  /** true → bu yanıt önceki başarılı isteğin tekrarı (sağlayıcı yeniden çağrılmadı). */
  idempotentReplay?: boolean;
}

// ── Sağlayıcı tarafı ──

/** Sağlayıcının payload'da aldığı doğrulanmış mesaj isteği (platform allowlist'ten geçmiş). */
export interface MessagingSendPayload {
  to: MessagingTarget;
  channel?: MessagingChannel;
  text?: string;
  /**
   * Tüketicinin gönderdiği şablon referansı — **aynen** buraya ulaşır ({@link MessagingTemplateRef}).
   *
   * SAĞLAYICI SORUMLULUĞU: `id`'yi kendi **kanal-onaylı** şablonuna eşle ve `language` verilmişse o dilin
   * onaylı sürümünü seç (verilmemişse tenant dili). Platform sözlüğündeki id'ler için beklenen `params`
   * anahtarları `messageTemplateFields(id)` ile alınır.
   */
  template?: MessagingTemplateRef;
  metadata?: Record<string, string | number | boolean>;
}

/** Platformdan mesaj sağlayıcısına gelen doğrulanmış istek (jenerik CapabilityRequest'in messaging daraltması). */
export type MessagingCapabilityRequest = CapabilityRequest<MessagingSendPayload>;

/** Mesaj sağlayıcısının capability isteğine dönmesi gereken yanıt (CapabilityResponse'un messaging daraltması). */
export type MessagingCapabilityResponse = CapabilityResponse<MessagingStatus>;

// ── Teslim durumu (DLR — Faz 2) ──

/** Sağlayıcının asenkron raporlayabildiği teslim durumları (Twilio DLR paritesi; read = WhatsApp). */
export type MessagingDeliveryStatus = 'sent' | 'delivered' | 'read' | 'failed';

/** Sağlayıcı → platform durum raporu (client.messaging.reportStatus girdisi). */
export interface MessagingStatusReport {
  /** Capability isteğinde aldığın platform istek kimliği (req_…). */
  requestId: string;
  status: MessagingDeliveryStatus;
  providerMessageId?: string;
  /** Yalnız status:"failed" ile anlamlı. */
  error?: MessagingError;
}

/**
 * reportStatus dönüşü. `recorded` = ledger'a yazıldı. `dispatched` = event tüketicinin teslim akışına
 * verildi (dispatched:false = tüketici kaldırılmış/abone değil/askıda). `dispatched:true` "teslim akışına
 * girdi" demektir, "alıcıya/tüketiciye kesin ulaştı" DEĞİL (async event doğası — breaker/cap uygulanır).
 */
export interface MessagingStatusReportResult {
  recorded: boolean;
  dispatched: boolean;
  eventId?: string;
}

/**
 * Tüketicinin aldığı `messaging.message.status` event'inin data'sı — YALNIZ istek sahibi
 * kuruluma teslim edilir (broadcast yok). requestId, client.messaging.send dönüşündekiyle eşleşir.
 */
export interface MessagingStatusEventData {
  requestId: string;
  status: MessagingDeliveryStatus;
  providerMessageId?: string;
  error?: MessagingError;
}

// Sağlayıcı yanıtı için jenerik `capabilityResponse<TStatus>` (models/capability.ts) kullanılır:
//   capabilityResponse<MessagingStatus>('sent', { providerMessageId }). Ayrı messaging helper'ı yoktur (DRY).

/**
 * resolveRecipientPhone'un ihtiyaç duyduğu minimal client yüzeyi — RestomenumClient bunu yapısal olarak
 * karşılar (dairesel import olmasın diye tip burada; RestomenumClient import edilmez).
 */
export interface RecipientResolverClient {
  customers: { get(customerId: string): Promise<{ phone?: string | null }> };
  packets: { get(packetId: string): Promise<{ customer?: { phone?: string | null } }> };
}

/**
 * SAĞLAYICI tarafı — TEK RESOLVER: MessagingTarget'ı (opak referans) telefona çözer, kaynağına göre dispatch:
 *   { customerId } → customers.get(id).phone
 *   { packetId }   → packets.get(id).customer.phone
 * Telefon SAKLANMAZ, gönderim anında çözülür (sektör standardı; "telefon rehberi" değil). Telefon yalnız
 * sağlayıcının PII yetkisiyle döner: customerId → customers:read; packetId → orders:read (packets.get) +
 * customers:read (gömülü müşteri PII'si) + tenant PII consent. Yetki/consent yoksa `null` (kırpılmış).
 */
export async function resolveRecipientPhone(
  client: RecipientResolverClient,
  to: MessagingTarget,
): Promise<string | null> {
  if ('customerId' in to) {
    const customer = await client.customers.get(to.customerId);
    return customer.phone ?? null;
  }
  const packet = await client.packets.get(to.packetId);
  return packet.customer?.phone ?? null;
}
