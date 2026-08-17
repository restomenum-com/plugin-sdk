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
  /** ⏳ Sandbox'ta yayında: gate onayından SONRA kapanış düştü → kestiğin fişi storno et. */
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
  'product.created': Product;
  'product.updated': Product;
  'product.deleted': Product;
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
}

/** Bir event tipinin payload'ı: `EventPayload<'packet.created'>` → `Packet`. */
export type EventPayload<T extends keyof EventPayloadMap> = EventPayloadMap[T];
