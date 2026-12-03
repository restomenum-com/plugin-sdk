// Event + scope katalogu — sabitler ve tipler. Restomenum domain kataloğunun aynası (tek-kaynak).
// Yeni event/scope yayınlanınca burayı güncelle (portal lib/catalog.ts ile hizalı tut).

/**
 * Mağaza listelemesi + manifest metinlerinde desteklenen diller (BCP-47 / ISO 639-1 küçük harf —
 * panelin dil kodu uzayıyla aynı). SIRA ANLAMLI: `resolveLocalized` son çare taramasında bu sırayı
 * kullanır (deterministik; `Object.values` sırası girdi JSON'una bağlı olduğu için kullanılmaz).
 *
 * **DB aynası:** portal migration 0022 `is_valid_localized_text` / `resolve_localized_text`
 * (dil listesi orada `array['tr','en','de','ru']` olarak hardcode) — **yeni dil eklerken ORAYI da
 * güncelle**, yoksa DB CHECK yeni dili reddeder ("kaydolmuyor" bug'ının DB versiyonu).
 */
export const LOCALES = ['tr', 'en', 'de', 'ru'] as const;
export type Locale = (typeof LOCALES)[number];

/** Taban dil — fallback zincirinin ikinci halkası; platformdaki legacy düz metinlerin dili. */
export const DEFAULT_LOCALE: Locale = 'tr';

/** İnsan-okunur dil adları (kendi dilinde) — editör/gösterim etiketleri. */
export const LOCALE_LABELS: Record<Locale, string> = {
  tr: 'Türkçe',
  en: 'English',
  de: 'Deutsch',
  ru: 'Русский',
};

/**
 * Dil kodu → metin haritası. Manifest'teki `nav[].label`, `pages[].title`, `buttons[].label`,
 * `forms[].fields[].label` ve mağaza listelemesi (`nameI18n`/`descriptionI18n`) bu şekli kullanır.
 * Eksik/boş anahtar = "o dilde çeviri yok" → fallback zinciri devreye girer.
 */
export type LocalizedText = Partial<Record<Locale, string>>;

/** Girdi bilerek `unknown` (diğer aynalarla aynı imza): değerler tipsiz JSON'dan gelebilir. */
export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/**
 * Dil haritasını tek bir metne indirger — platformun **hedef çözümlemesi** (panel, portal, runtime ve
 * DB aynaları bu zinciri uygular):
 *   1. düz obje değil → `''`
 *   2. `map[locale]` doluysa → o
 *   3. `map[fallback]` doluysa → o
 *   4. `LOCALES` sırasındaki ilk dolu değer
 *   5. → `''`
 * Boş / yalnızca boşluk içeren değerler "çeviri yok" sayılır ve atlanır.
 * Dönen değer **trim'lidir** (SQL `resolve_localized_text` `btrim`'i ile birebir).
 */
export function resolveLocalized(map: unknown, locale: string, fallback: string = DEFAULT_LOCALE): string {
  if (map === null || typeof map !== 'object' || Array.isArray(map)) return '';
  const obj = map as Record<string, unknown>;
  const pick = (key: string): string => {
    const v = obj[key];
    return typeof v === 'string' ? v.trim() : '';
  };
  const exact = pick(locale);
  if (exact) return exact;
  const base = pick(fallback);
  if (base) return base;
  for (const l of LOCALES) {
    const v = pick(l);
    if (v) return v;
  }
  return '';
}

export const EVENT_TYPES = [
  // Hesap yaşam döngüsü — açılış → değişim → kapanış → geri açılma → devir → kapanmışın silinmesi.
  // Gövdeler: models/event.ts (`*.updated`/`*.reopened`/`*.deleted` + `*.closed_deleted`).
  'table.created',
  'table.updated',
  'table.closed',
  'table.reopened',
  'table.deleted',
  'table.closed_deleted',
  'table.close_aborted',
  'packet.created',
  'packet.updated',
  'packet.closed',
  'packet.reopened',
  'packet.deleted',
  'packet.closed_deleted',
  'packet.cancelled',
  'packet.status_changed',
  'packet.close_aborted',
  'product.created',
  'product.updated',
  'product.deleted',
  'category.created',
  'category.updated',
  'category.deleted',
  'user.created',
  'user.updated',
  'user.deleted',
  'customer.created',
  'customer.updated',
  'customer.order_added',
  'customer.payment_added',
  'payment_method.created',
  'payment_method.updated',
  'payment_method.deleted',
  'ingredient.created',
  'ingredient.updated',
  'ingredient.deleted',
  'purchase.granted',
  'messaging.message.status',
  'invoice.status',
  'terminal.enrolled',
  // Satış kilidi açıldı — YALNIZ kilidin sahibine gider (bkz. models/saleLock).
  'sale.unlocked',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const SCOPES = [
  'orders:read',
  'orders:write',
  'payments:write',
  // Satış kilidi koyma/açma — YÜKSEK YETKİ (bkz. client.tables.lock / client.packets.lock).
  'sales:lock',
  'terminals:read',
  'terminals:write',
  'products:read',
  'products:write',
  // Ürünün çoklu dil metinleri (products/update-translations) — sahiplik aranmaz, yalnız languages. ✅ teyitli — firebase c5dd82c20
  'translations:write',
  // Ürün ve kategori görseli ({products|categories}/set-image·remove-image) — sahiplik aranmaz, yalnız image. firebase d5892c4e9
  'catalog_images:write',
  // Ürün ve kategori gizleme ayarları ({products|categories}/set-visibility) — sahiplik aranmaz, yalnız hiddenOnQrMenu/hiddenOnWebStore. firebase 876a90b3a
  'catalog_visibility:write',
  'packets:status',
  'payment_methods:read',
  'payment_methods:write',
  'ingredients:read',
  'ingredients:write',
  'customers:read',
  'customers:write',
  'users:read',
  'purchases:read',
  'purchases:write',
  'events:subscribe',
  'messaging:send',
  'messaging:provide',
  'ui:button',
  'ui:form',
  'ui:widget',
  'ui:nav',
  'ui:page',
  'printer:print',
  'printer:drawer',
] as const;
export type Scope = (typeof SCOPES)[number];

/** PII scope'ları — kurulumda açık dataConsent gerektirir. */
/**
 * **KIRICI: PII scope'ları VERİ SINIFINA GÖRE AYRILDI.**
 *
 * Önce müşteri ve personel scope'ları aynı torbadaydı ve redaction **tek bayrağa** bakıyordu →
 * yalnız `users:read` onaylatan bir eklenti, `customers:read` hiç istemeden müşterinin adını,
 * telefonunu, açık adresini ve konumunu alıyordu. Bir veri sınıfının rızası diğerinin kapısını
 * açıyordu. Artık her sınıf kendi kapısını açar.
 *
 * ⚠️ **Müşteri verisi okuyorsan manifest'ine `customers:read` EKLE** — yoksa `customer` alanında
 * yalnız `{ id, region }` görürsün (ve tenant'tan yeniden onay gerekir).
 */
export const CUSTOMER_PII_SCOPES: readonly string[] = [
  'customers:read',
  'customers:write',
  // Mesajlaşma scope'ları BİLEREK müşteri sınıfında: mesaj gönderebilmek için iletişim bilgisi
  // gerekir — amaca bağlı meşru erişim.
  'messaging:provide',
  'capability:messaging.send:provide',
];
/** Personel (staff) PII sınıfı — müşteri verisinin kapısını **AÇMAZ**. */
export const USER_PII_SCOPES: readonly string[] = ['users:read'];
/** İki sınıfın birleşimi — "bu scope PII mi?" sorusunun cevabı (izin ekranı rozeti). */
export const PII_SCOPES: readonly Scope[] = ['customers:read', 'customers:write', 'users:read', 'messaging:provide'];

/** Lifecycle webhook tipleri — abonelik GEREKMEZ; bağlı her kuruluma gönderilir. */
export const LIFECYCLE_TYPES = [
  'app.installed',
  'app.uninstalled',
  'subscription.activated',
  'subscription.past_due',
  'subscription.canceled',
  'customer.redact',
  'delivery.degraded',
  'delivery.restored',
  'delivery.disabled',
  'delivery.throttled',
  'delivery.exhausted',
] as const;
export type LifecycleType = (typeof LIFECYCLE_TYPES)[number];

export function isEventType(value: string): value is EventType {
  return (EVENT_TYPES as readonly string[]).includes(value);
}

/**
 * `isEventType`'ın lifecycle karşılığı — abone OLUNMAYAN, bağlı her kuruluma gönderilen tipler.
 * (Simetri: webhook ucun her iki aileyi de alır, ikisini de daraltabilmelisin.)
 */
export function isLifecycleType(value: string): value is LifecycleType {
  return (LIFECYCLE_TYPES as readonly string[]).includes(value);
}

/** Webhook ucuna düşebilen TÜM tipler — abone olunan event'ler + lifecycle. */
export type AnyEventType = EventType | LifecycleType;

/** `AnyEventType` üyeliği (tanınmayan/ileride eklenen tipe 200 dönmek için). */
export function isAnyEventType(value: string): value is AnyEventType {
  return isEventType(value) || isLifecycleType(value);
}
export function isPiiScope(scope: string): boolean {
  if ((PII_SCOPES as readonly string[]).includes(scope)) return true;
  // Türetilmiş capability provide scope'ları: PII sınıfı capability'nin sağlayıcısı da PII'dir
  // (runtime Plugin.class.js PII_SCOPES 'capability:messaging.send:provide' içerir — ayna).
  return CAPABILITIES.some((c) => c.pii && capabilityScopeFor(c.id, 'provide') === scope);
}

/** PII scope'unun **veri sınıfı**. */
export type PiiClass = 'customer' | 'user';

/**
 * Bir scope'un PII **veri sınıfını** döner (`null` → PII değil).
 *
 * ⚠️ Sınıflar **ayrı kapılardır**: `users:read` rızası müşteri PII'sini **açmaz**
 * (bkz. {@link CUSTOMER_PII_SCOPES}). Manifest'ini kurarken hangi sınıfı istediğini bununla doğrula.
 */
export function piiClassOf(scope: string): PiiClass | null {
  if (CUSTOMER_PII_SCOPES.includes(scope)) return 'customer';
  if (USER_PII_SCOPES.includes(scope)) return 'user';
  // PII sınıfı capability'nin provide scope'u müşteri iletişim verisi taşır (mesajlaşma deseni).
  if (CAPABILITIES.some((c) => c.pii && capabilityScopeFor(c.id, 'provide') === scope)) return 'customer';
  return null;
}

/** Eklentiler-arası yetenekler (Faz 4). Türetilmiş scope: capability:<id>:consume|provide. */

// ── Ödeme terminali pazarları (§16.1 ayna) — sağlayıcı hangi pazara hizmet ettiğini beyan eder ──
// Enum, serbest metin DEĞİL: 'tr' gibi bir yazım hatası yanlış mali profili sessizce uygulardı.
// Beyan etmeyen sağlayıcı hiçbir terminale bağlanamaz (runtime 424 plugin.payment.providerMarketMismatch).
export const MARKETS = ['TR', 'EU'] as const;
export type Market = (typeof MARKETS)[number];
export const MARKET_LABELS: Record<Market, string> = {
  TR: 'Türkiye — mali kalem dökümü ZORUNLU, artımlı ödeme, VKN/fatura no müşteri kaydından türetilir',
  EU: 'Yurt dışı — kalem dökümü yok, tek seferlik tam tutar ödeme',
};
/** Pazar beyanı YALNIZ bu capability için anlamlıdır. */
export const MARKET_CAPABILITY = 'payment.terminal';

export const CAPABILITIES = [
  { id: 'messaging.send', pii: true },
  { id: 'notify.staff', pii: false },
  { id: 'invoice.issue', pii: false },
  // Mali fişleme (DE/KassenSichV) — provide scope'u kapanış gate'inde tse.* receiptExtras sahipliği verir.
  { id: 'fiscal.de', pii: false },
  // Ödeme terminali — provide scope'u `payments/status` ucuna (sonuç bildirimi) erişim verir.
  { id: 'payment.terminal', pii: false },
] as const;
export type CapabilityId = (typeof CAPABILITIES)[number]['id'];

/**
 * `messaging.send` için **platform-sahipli** şablon sözlüğü (platform kataloğunda 7 şablon).
 *
 * NEDEN: WhatsApp gibi kanallar işletme-başlatımlı mesajlarda **önceden onaylı şablon** ister; ama
 * tüketici tasarım gereği sağlayıcıyı bilmez → sağlayıcı-tanımlı bir `template.id` veremez. Çözüm
 * sektör standardıdır (Twilio Content API, Android Intent action/extras, Shopify carrier service):
 * **sözlüğü platform sahiplenir, sağlayıcı kendi kanal-onaylı şablonuna EŞLER.** Böylece tenant
 * sağlayıcı değiştirince tüketici kodu değişmez.
 *
 * KAPSAM KURALI: her capability'ye sözlük gerekmez — yalnız tüketicinin **sağlayıcı tarafında
 * önceden kayıtlı bir nesneyi adıyla çağırmak zorunda olduğu** yerlerde. `notify.staff` ve
 * `invoice.issue` bunu gerektirmez (serbest içerik / veriyi tüketici tam verir).
 *
 * Relay kuralı: sağlayıcı şablon beyan ettiyse, beyanında olmayan sözlük id'si 400 `plugin.messaging.templateUnsupported` alır; sağlayıcı çağrılmaz.
 * Beyan yoksa ya da id sözlük dışıysa istek geçer. `template.id` geriye dönük uyum için serbest string kabul etmeye
 * devam eder (sağlayıcıyı bildiğin kurulumlarda kendi id'ni kullanabilirsin).
 */
export const MESSAGE_TEMPLATES = [
  { id: 'order.confirmed', fields: ['customerName', 'orderNo'] },
  { id: 'order.ready', fields: ['customerName'] },
  { id: 'order.on_way', fields: ['customerName', 'etaMinutes'] },
  { id: 'order.delayed', fields: ['customerName', 'etaMinutes'] },
  { id: 'order.cancelled', fields: ['customerName', 'orderNo'] },
  { id: 'reservation.confirmed', fields: ['customerName', 'dateTime', 'partySize'] },
  { id: 'reservation.reminder', fields: ['customerName', 'dateTime'] },
] as const;

/** Platform sözlüğündeki şablon kimlikleri. */
export type MessageTemplateId = (typeof MESSAGE_TEMPLATES)[number]['id'];

const MESSAGE_TEMPLATE_ID_SET = new Set<string>(MESSAGE_TEMPLATES.map((t) => t.id));

/** Verilen id platform sözlüğünde mi? (Sözlük dışı id = sağlayıcıya özgü — taşınabilir değildir.) */
export function isMessageTemplateId(value: string): value is MessageTemplateId {
  return MESSAGE_TEMPLATE_ID_SET.has(value);
}

/** Bir şablonun beklediği parametre adları (`params` anahtarları). */
export function messageTemplateFields(id: MessageTemplateId): readonly string[] {
  return MESSAGE_TEMPLATES.find((t) => t.id === id)?.fields ?? [];
}
export function capabilityScopeFor(capabilityId: string, dir: 'consume' | 'provide'): string {
  return `capability:${capabilityId}:${dir}`;
}
const CAPABILITY_ID_SET = new Set(CAPABILITIES.map((c) => c.id));
export function isCapabilityScope(scope: string): boolean {
  const m = /^capability:([a-z0-9][a-z0-9_.-]*):(consume|provide)$/.exec(scope);
  return !!m && CAPABILITY_ID_SET.has(m[1] as CapabilityId);
}
