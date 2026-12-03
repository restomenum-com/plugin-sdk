// Event tipi → webhook `data` payload tipi eşlemesi.
//
// Amaç: verifyAndParseWebhook'un dönüşünü AYIRT EDİLEBİLİR BİRLİK (discriminated union) yapmak, böylece
// `envelope.type === 'packet.created'` ile daraltınca `envelope.data` otomatik `Packet` olsun — elle cast yok.
//
// ⛔ Şekiller UYDURULMADI: her giriş, resmi örnek eklentinin gerçek payload fixture'larından
// (examples/sample-plugin/test/fixtures/events.mjs) doğrulanmıştır.
import type { Customer } from './customer.js';
import type { OrderLine, Packet } from './packet.js';
import type { Table } from './table.js';
import type { Product } from './product.js';
import type { Category } from './category.js';
import type { User } from './user.js';
import type { PaymentMethod } from './paymentMethod.js';
import type { Ingredient } from './ingredient.js';
import type { PurchaseType } from './purchase.js';
import type { MessagingStatus } from './messaging.js';
import type { InvoiceIssueStatus } from './invoice.js';
import type {
  ClosedSaleDeletedPayload,
  TableCloseAbortedPayload,
  PacketDeletedPayload,
  PacketReopenedPayload,
  PacketUpdatedPayload,
  TableDeletedPayload,
  TableReopenedPayload,
  TableUpdatedPayload,
} from './event.js';
import type { Scope } from '../catalog.js';
import type { SaleUnlockedPayload } from './saleLock/saleUnlocked.js';
import { passthroughUnknown } from './passthrough.js';

// ── Kendi modeli olmayan event payload'ları (gerçek fixture şeklinden) ──

/** `customer.created` / `customer.updated` — müşteri kaydı bir sarmalayıcı içinde gelir. */
export interface CustomerEventPayload {
  customerId: string;
  customer: Customer;
  [extra: string]: unknown;
}

/** `customer.order_added` — carîye sipariş işlendi. */
export interface CustomerOrderAddedPayload extends CustomerEventPayload {
  orders: OrderLine[];
  /** Eklenen tutar — **ONDALIK** (`amounts.*` gibi minor unit DEĞİL). */
  amount: number;
  /** İşlem sonrası bakiye — **ONDALIK**. */
  balance: number;
  /** Belgenin para birimi — ISO-4217 (`"TRY"`); çözülemezse alan hiç konmaz. */
  currency?: string;
  /**
   * `orders[].amounts.*` için ondalık basamak sayısı. ⚠️ **Yalnız `amounts.*`'a uygula** —
   * `amount`/`balance`/`lineTotalDecimal` ondalıktır.
   */
  amountExponent?: number;
}

/** `customer.payment_added` — carîye tahsilat işlendi. */
export interface CustomerPaymentAddedPayload extends CustomerEventPayload {
  amount: number;
  method: PaymentMethod;
  /** İşlem sonrası bakiye. */
  balance: number;
  orders: OrderLine[];
  note: string;
}

/** `purchase.granted` — uygulama-içi satın alma teslim edildi (Purchase modelinden AYRI: pluginId taşır). */
export interface PurchaseGrantedPayload {
  purchaseId: string;
  pluginId: string;
  type: PurchaseType;
  productKey: string;
  /** Kuruş (integer). */
  amount: number;
  currency: string;
  [extra: string]: unknown;
}

/** `messaging.message.status` — TÜKETİCİ'ye dönen teslim durumu (capability relay). */
export interface MessagingStatusPayload {
  requestId: string;
  status: MessagingStatus;
  providerMessageId: string;
  [extra: string]: unknown;
}

/** `invoice.status` — fatura kesim durumu. */
export interface InvoiceStatusPayload {
  requestId: string;
  status: InvoiceIssueStatus;
  providerMessageId: string;
  [extra: string]: unknown;
}

/**
 * `terminal.enrolled` — yeni ödeme cihazı kaydoldu. YALNIZ kayıt kodunu üreten (sahip) eklentiye gider.
 * Teslim sırası garanti DEĞİL: geçerli bağ önce en büyük `terminalCreatedAt`, eşitse en büyük `bindingVersion`.
 */
export interface TerminalEnrolledPayload {
  terminalId: string;
  connectorId: string;
  /** Cihazın beyanı; `/^[A-Za-z0-9 ._-]{1,32}$/` dışındaki değer `null` gelir. */
  platform: string | null;
  /** `true` = terminal kaydı bu kurulumda doğdu; `false` = var olan terminale yeniden bağlandı. */
  created: boolean;
  /** Terminalin bağ sıra numarası: yeni kayıtta 1, her yeniden bağlamada +1. */
  bindingVersion: number;
  /** Terminal kaydının doğum zamanı (epoch ms). */
  terminalCreatedAt: number;
  /** Yalnız bilgi (epoch ms) — sıralama için KULLANMA. */
  enrolledAt: number;
  [extra: string]: unknown;
}

// ── Lifecycle payload'ları (abonelik gerekmez; bağlı her kuruluma gider) ──

/** `app.installed` — kurulum tamamlandı. */
export interface AppInstalledPayload {
  /** Kurulan manifest sürümü. */
  version: string;
  /** Kurulumda FİİLEN verilen yetkiler. */
  scopes: Scope[];
  [extra: string]: unknown;
}

/** `subscription.activated` — abonelik başladı/yenilendi. */
export interface SubscriptionActivatedPayload {
  interval: string;
  /** Unix ms. */
  currentPeriodEnd: number;
  [extra: string]: unknown;
}

/** `customer.redact` — GDPR/KVKK silme talebi: bu müşterinin verisini SİL. */
export interface CustomerRedactPayload {
  customerId: string;
  /** Unix ms. */
  deletedAt: number;
  [extra: string]: unknown;
}

/** `delivery.degraded` — teslim sağlığı bozuldu (henüz durdurulmadı). */
export interface DeliveryDegradedPayload {
  consecutiveDead: number;
  windowFail: number;
  windowOk: number;
  /** Unix ms. */
  openedAt: number;
  hint: string;
  [extra: string]: unknown;
}

/** `delivery.restored` — teslim normale döndü. */
export interface DeliveryRestoredPayload {
  /** Unix ms. */
  restoredAt: number;
  [extra: string]: unknown;
}

/** `delivery.disabled` — teslim DURDURULDU (portaldan yeniden etkinleştir). */
export interface DeliveryDisabledPayload {
  /** Unix ms. */
  openedAt: number;
  /** Unix ms. */
  disabledAt: number;
  hint: string;
  [extra: string]: unknown;
}

/** `delivery.throttled` — bir event sınıfı hacim nedeniyle kısıldı. */
export interface DeliveryThrottledPayload {
  /** Kısılan sınıf (ör. "bulk"). */
  cls: string;
  /** Düşen teslim adedi. */
  count: number;
  eventType: string;
  hint: string;
  [extra: string]: unknown;
}

/**
 * `delivery.exhausted` — tek bir teslim tüm denemelerde 2xx almadı (`dead`), artık yeniden gönderilmez.
 * Kurulum başına saatte en çok bir kez gelir; o saatteki diğer tükenmeler yalnız portal teslim kayıtlarındadır.
 */
export interface DeliveryExhaustedPayload {
  /** Tükenen teslimin kimliği — portal teslim kayıtlarından yeniden göndermek için. */
  deliveryId: string;
  /** Teslim edilemeyen olayın tipi (hiçbir zaman `delivery.*` değildir). */
  eventType: string;
  /** Teslim edilemeyen olayın zarf `id`'si. */
  eventId: string | null;
  attempts: number;
  /** Son denemenin HTTP kodu; ağ hatası / zaman aşımında `null`. */
  responseCode: number | null;
  /** Unix ms. */
  exhaustedAt: number;
  hint: string;
  [extra: string]: unknown;
}

const KNOWN_EXHAUSTED_KEYS: ReadonlySet<string> = new Set([
  'deliveryId', 'eventType', 'eventId', 'attempts', 'responseCode', 'exhaustedAt', 'hint',
]);

/**
 * `delivery.exhausted` olayının `data` alanını eşler (§18.4).
 * Değer uydurulmaz: `deliveryId`/`eventType`/`hint` metin değilse, `attempts`/`exhaustedAt` güvenli tam sayı
 * değilse, `eventId` metin ya da `null` değilse, `responseCode` tam sayı ya da `null` değilse `TypeError`.
 * (`responseCode: null` = ağ hatası / zaman aşımı; bozuk değer bu anlama düşürülmez.) Tanınmayan alan taşınır.
 */
export function parseDeliveryExhaustedPayload(raw: unknown): DeliveryExhaustedPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError('delivery.exhausted: nesne bekleniyordu');
  }
  const src = raw as Record<string, unknown>;
  if (typeof src.deliveryId !== 'string') throw new TypeError('delivery.exhausted.deliveryId: string bekleniyordu');
  if (typeof src.eventType !== 'string') throw new TypeError('delivery.exhausted.eventType: string bekleniyordu');
  if (!Number.isSafeInteger(src.attempts)) throw new TypeError('delivery.exhausted.attempts: güvenli tam sayı bekleniyordu');
  if (!Number.isSafeInteger(src.exhaustedAt)) throw new TypeError('delivery.exhausted.exhaustedAt: güvenli tam sayı bekleniyordu');
  if (typeof src.hint !== 'string') throw new TypeError('delivery.exhausted.hint: string bekleniyordu');
  if (src.eventId !== null && typeof src.eventId !== 'string') throw new TypeError('delivery.exhausted.eventId: string ya da null bekleniyordu');
  if (src.responseCode !== null && !Number.isSafeInteger(src.responseCode)) {
    throw new TypeError('delivery.exhausted.responseCode: tam sayı ya da null bekleniyordu');
  }
  return {
    ...passthroughUnknown(src, KNOWN_EXHAUSTED_KEYS),
    deliveryId: src.deliveryId,
    eventType: src.eventType,
    eventId: src.eventId as string | null,
    attempts: src.attempts as number,
    responseCode: src.responseCode as number | null,
    exhaustedAt: src.exhaustedAt as number,
    hint: src.hint,
  };
}

/** Gövdesi boş olan lifecycle event'leri (`app.uninstalled`, `subscription.past_due|canceled`). */
export type EmptyPayload = Record<string, never>;

/**
 * Event/lifecycle tipi → `data` payload tipi.
 *
 * Not: model tipleri (`Table`, `Packet`, `Product`…) index signature taşır, bu yüzden fixture'da görülen
 * ama arayüzde adı geçmeyen alanlar (ör. `table.created` içindeki `customer`) `unknown` olarak okunabilir.
 */
export interface EventPayloadMap {
  // masa / paket — hesap yaşam döngüsü (açılış → değişim → kapanış → geri açılma → devir).
  // `*.updated`/`*.reopened`/`*.deleted` gövdeleri UPSERT'tir (tam hâl, delta değil) → models/event.ts.
  'table.created': Table;
  'table.updated': TableUpdatedPayload;
  'table.closed': Table;
  'table.reopened': TableReopenedPayload;
  'table.deleted': TableDeletedPayload;
  /** KAPANMIŞ satışın kaydı silindi — devir DEĞİL, storno sinyali. */
  'table.closed_deleted': ClosedSaleDeletedPayload;
  /** Gate onayından SONRA kapanış düştü → kestiğin fişi storno et. */
  'table.close_aborted': TableCloseAbortedPayload;
  'packet.created': Packet;
  'packet.updated': PacketUpdatedPayload;
  'packet.closed': Packet;
  'packet.reopened': PacketReopenedPayload;
  'packet.deleted': PacketDeletedPayload;
  'packet.closed_deleted': ClosedSaleDeletedPayload;
  /** Henüz gerçek payload yakalanmadı; kardeş packet event'leriyle aynı kaynak modellenir. */
  'packet.cancelled': Packet;
  // katalog
  // 5.0.0: `parseEnvelope` ürün verisini `parseProduct`'tan geçirir (tür = çalışma anındaki değer); veri izni yoksa `{}`.
  'product.created': Product | EmptyPayload;
  'product.updated': Product | EmptyPayload;
  'product.deleted': Product | EmptyPayload;
  'category.created': Category;
  'category.updated': Category;
  'category.deleted': Category;
  'ingredient.created': Ingredient;
  'ingredient.updated': Ingredient;
  'ingredient.deleted': Ingredient;
  'payment_method.created': PaymentMethod;
  'payment_method.updated': PaymentMethod;
  'payment_method.deleted': PaymentMethod;
  // kullanıcı / müşteri
  'user.created': User;
  'user.updated': User;
  'user.deleted': User;
  'customer.created': CustomerEventPayload;
  'customer.updated': CustomerEventPayload;
  'customer.order_added': CustomerOrderAddedPayload;
  'customer.payment_added': CustomerPaymentAddedPayload;
  // ticari
  'purchase.granted': PurchaseGrantedPayload;
  'messaging.message.status': MessagingStatusPayload;
  'invoice.status': InvoiceStatusPayload;
  // terminals:read / terminals:write yoksa veri boş gelir (data: {}).
  'terminal.enrolled': TerminalEnrolledPayload | EmptyPayload;
  // sales:lock yoksa veri boş gelir (data: {}) → parseSaleUnlockedPayload null döner.
  'sale.unlocked': SaleUnlockedPayload | EmptyPayload;
  // lifecycle
  'app.installed': AppInstalledPayload;
  'app.uninstalled': EmptyPayload;
  'subscription.activated': SubscriptionActivatedPayload;
  'subscription.past_due': EmptyPayload;
  'subscription.canceled': EmptyPayload;
  'customer.redact': CustomerRedactPayload;
  'delivery.degraded': DeliveryDegradedPayload;
  'delivery.restored': DeliveryRestoredPayload;
  'delivery.disabled': DeliveryDisabledPayload;
  'delivery.throttled': DeliveryThrottledPayload;
  'delivery.exhausted': DeliveryExhaustedPayload;
}

/** Bir event tipinin payload'ı: `EventPayload<'packet.created'>` → `Packet`. */
export type EventPayload<T extends keyof EventPayloadMap> = EventPayloadMap[T];
