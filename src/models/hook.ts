// Before-hook (gate) sözleşmesi — `table.close` / `packet.close` / `packet.status.update`.
// Gate isteği actionUrl'e (yoksa webhookUrl'e) `type:"hook"` ile düşer ve webhook ile AYNI HMAC imzasını
// taşır (verifyWebhookSignature). Yanıt allow/deny kararıdır; kapanış gate'lerinde ayrıca fişe basılacak
// alanlar (`receiptExtras`) döndürülebilir.
//
// receiptExtras sınırları/namespace sahipliği için aynalar: frontend src/lib/receiptExtras.ts ↔
// tools/dev-mcp/lib/catalog.mjs.
import type { OrderLine, PaymentLine, SaleType } from './packet.js';
import type { ReopenedFrom } from './event.js';
import type { LineMetadataItem } from './common.js';
import type { Environment } from '../config.js';
import type { RequestActor } from './identity/requestActor.js';

/**
 * Kapanış gate'i `data.payments[]` satırı — GERÇEK gövdeden doğrulandı.
 *
 * Okuma uçlarındaki {@link PaymentLine} ile **aynı alan ailesi** (`packets/get` · `tables/get` ·
 * `packet.created`). **TEK FARK:** yakalanan gate gövdesinde `cash` bayrağı **yoktu** ve gate yolunda
 * varlığı **doğrulanmadı** → burada opsiyonel. Gelmiyorsa nakit ayrımını `payment-methods/list`
 * ile `methodId` eşleyerek oku; okuma uçlarında `cash` daima gelir (orada tek doğru kaynak odur).
 */
export interface GatePaymentLine {
  /**
   * **Kalıcı satır kimliği** — yöntem id'si DEĞİL; eski satırlarda `null`. Okuma uçlarıyla aynı model
   * ürettiği için gate gövdesinde de bulunur.
   */
  lineId?: string | null;
  /**
   * Yazmada iliştirilen opak korelasyon alanı — **yazar damgalı `{ key, value, by }` dizisi**
   * (bkz. {@link LineMetadataItem}); yoksa `null`. Görünürlük her kanalda aynıdır: `orders:read`
   * **yeterlidir**, müşteri-PII rızası **gerekmez** → alan gate gövdesinden **silinmez**.
   * (`note` / `paymentNote` / iptal `reason` rıza kapısında kalmaya devam eder.)
   */
  metadata?: LineMetadataItem[] | null;
  /** Tenant'ın ödeme yöntemi id'si → payment-methods/list ile eşle (nakit ayrımı için `cash` bayrağı). */
  methodId: string;
  title: string;
  amount: number;
  /** Yöntem nakit mi — okuma uçlarında DAİMA gelir; gate gövdesinde DOĞRULANMADI → opsiyonel. */
  cash?: boolean;
  /**
   * `cash` beyan mı, varsayım mı ({@link PaymentLine.cashDeclared} ile aynı anlam). Okuma uçlarına
   * eklendi; **gate gövdesinde varlığı doğrulanmadı** → `cash` ile aynı muamele, opsiyonel.
   */
  cashDeclared?: boolean;
  /** true → indirim satırı (tahsilat DEĞİL); satır listede kalır → `sum(amount) === paid`. */
  isDiscount?: boolean;
  [extra: string]: unknown;
}

/**
 * `table.close` gate'inin `data` snapshot'ı (yalnız manifest includeData:true ise gelir).
 * `tables/get` ile **aynı alanları** taşır — ödeme kırılımı (`payments[]`) **okuma ucunda da vardır**.
 * Fark ZAMANLAMADIR: masa kapanınca kaynak silinir ve karar anından SONRA `tables/get` 404 döner →
 * kapanış-anı görüntüsünü buradan al.
 */
export interface TableCloseData {
  tableId: string;
  /** Tüketim biçimi — masa hesabında daima `"dine_in"` (türetilir). */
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
  orders: OrderLine[];
  payments: GatePaymentLine[];
  /** Belgenin para birimi — ISO-4217. Okuma uçlarıyla aynı model → gate gövdesinde de gelir. */
  currency?: string;
  /**
   * `orders[].amounts.*` için ondalık basamak sayısı. ⚠️ **Yalnız `amounts.*`'a uygula** —
   * `total`/`paid`/`lineTotalDecimal` ondalıktır. Kapanış gate'i tam gövdedir (özet DEĞİL) → üs gelir.
   */
  amountExponent?: number;
  total: number;
  paid: number;
  totalDiscount?: number;
  /**
   * Bu kapanış, **geri açılmış** bir satışın yeniden kapanışıysa önceki kapanış kaydına bağ
   * ({@link ReopenedFrom} — `*.reopened` olayındakiyle **aynı şekil**).
   *
   * ⚠️ **Sözleşmede GARANTİ EDİLMEZ** — alan gate gövdesinde gelebilir de gelmeyebilir de; tip
   * yalnız "gelirse şekli budur" der. Almanya'da yerine geçen fişin iptal edilen belgeye **atıf**
   * basması gerektiği için savunmacı okuyun: **varsa** atfı bas (`reopenedFrom.docNo` → "… nolu
   * belge yerine"), **yoksa** hiçbir şey değiştirme — yokluğu "geri açılma yok" saymayın.
   * Kesin bilgi `*.reopened` olayındadır; oradaki zincir otoriterdir.
   */
  reopenedFrom?: ReopenedFrom | null;
  [extra: string]: unknown;
}

/**
 * Platformdan gelen imzalı gate isteği (`type:"hook"`). Webhook ile AYNI HMAC şemasını taşır.
 * TData gate'e özeldir (table.close → TableCloseData).
 */
export interface GateRequest<TData = unknown> {
  type: 'hook';
  /** 'table.close' | 'packet.close' | 'packet.status.update' */
  event: string;
  stage: 'before';
  tenantId: string;
  /**
   * Teslimin ortamı ('sandbox' | 'production') — her imzalı gövdede gelir. Header'daki
   * `X-Restomenum-Environment` imzasız kolaylık kopyasıdır — daima bu alanı kullan.
   */
  environment?: Environment;
  target: { type: string; id: string };
  /** Yalnız manifest `includeData:true` ise. */
  data?: TData;
  /** Yalnız `ui.kind` form/iframe ise — anahtarlar SENİN form field key'lerin. */
  formData?: Record<string, string | number | boolean>;
  /** İşlemi yapan kullanıcı. İmzalıdır; ama userId/role'e yalnız staffVerified === true iken güven (bkz. RequestActor). */
  actor: RequestActor;
  /**
   * ⚠️ **OPSİYONEL — FALLBACK ZORUNLU.** Çağıranın **arayüz dili** (işletme ayarı değil: metni
   * OKUYACAK kişinin gördüğü dil). BCP-47 birincil alt-etiketi, küçük harf — `"de"`, `"tr"`, `"en"`.
   * Bölge alt-etiketi **üretilmez** (`de-DE` gelmez).
   *
   * **Ne için:** `decision:"deny"` döndüğünde `message` alanın **kasiyerin ekranında** gösterilir;
   * o metni bu dile göre yerelleştir. Metni sen üretirsin çünkü hata uzayı sana aittir — platform
   * üçüncü-parti kod sözlüklerini çeviremez (Stripe/Shopify/Slack deseni).
   *
   * **Yoksa alan HİÇ GELMEZ** (`null` da değil): değer istemciden geldiği için platformun bildiği
   * dillere whitelist ediliyor, tanınmazsa konmuyor. "Her zaman gelir" varsayma — kendi varsayılan
   * diline düş.
   *
   * `data` içinde DEĞİL, üst seviyededir: `data` yalnız `includeData:true` kurulumlarda gelir,
   * `locale` ise çağıranla ilgili bir bilgidir — `actor`'ün kardeşi.
   */
  locale?: string;
  /** Cevap bütçen (manifest'ten; table.close varsayılanı 10 sn, paket gate'leri 5 sn). */
  timeoutMs?: number;
  /**
   * **Satışın kaçıncı durum değişikliği** — **yalnız `table.close` ve
   * `packet.close`** gate'lerinde gelir. Webhook zarfındaki `sequence` ile **aynı sözleşme**:
   * {@link GateRequest.sequenceScope} içinde **monoton**, atlanan numara **olabilir**, geri sarmaz.
   *
   * ⚠️ **Hook'un numarası zarftakinden KÜÇÜK olabilir:** kapanış hook'u kapanıştan **önce** çalışır ve
   * kapanışın kendisi bir mutasyondur — sayacı ilerletir. İkisi **aynı scope** içindedir; ikisi de
   * "hangi nesil" sorusunu yanıtlar.
   *
   * ⚠️ **OPSİYONEL — çözülemezse alan HİÇ KONMAZ** (`null` da gelmez): sayacı olmayan eski kayıt ya da
   * bozuk değerde uydurma numara yayınlamaktansa "bilinmiyor" denir. Alan yoksa o çağrı için sıra
   * karşılaştırmasını **atla**.
   */
  sequence?: number;
  /**
   * Satış hattının **opak** kimliği (`sq_` önekli) — `table.close` / `packet.close` gate'lerinde.
   * Karşılaştırma **daima aynı scope içinde** yapılır; farklı scope'lar arasında sıra ilişkisi
   * **tanımsızdır** (hat yeniden başladığında yeni scope üretilir ve sayaç 1'den başlar).
   */
  sequenceScope?: string;
  occurredAt?: number;
  /** Bu çağrının id'si — loglama/dedup. */
  hookId?: string;
}

/** Gate kararı. `pending` yalnız async-resolve destekleyen gate'lerde (bkz. docs/gate-pending). */
export type GateDecision = 'allow' | 'deny' | 'pending';

/** Fişe basım biçimi. Bilinmeyen değer öğeyi DÜŞÜRMEZ — platform güvenli default `text` uygular. */
export type ReceiptExtraType = 'text' | 'qr';

/**
 * Fişe basılacak tek bir ek alan. `value` DAİMA metindir — bu gösterim verisidir, hesaplama verisi değil
 * (Beleg-Nr/Sig-Zähler/epoch metin taşındığı için precision taşması olmaz). Sayı göndermeyin.
 */
export interface ReceiptExtra {
  /** ≤64; `a-zA-Z0-9_-` segmentleri nokta ile ayrılır (`tse.qr`). Namespace sahipliğine tabidir. */
  key: string;
  /** 1–2000 karakter, HER ZAMAN string. */
  value: string;
  /** Varsayılan `text`. */
  type?: ReceiptExtraType;
  /** ≤64 — fişte değerin başına basılacak etiket (`Beleg-Nr`). */
  label?: string;
  /**
   * PLATFORM ÜRETİR — sahiplenilmiş namespace + yetki doğrulandıysa eklenir. Eklenti gönderemez
   * (gönderilirse yok sayılır); fiş şablonu mali bloğu yalnız `verified` öğelere basar.
   */
  readonly verified?: boolean;
}

/** Platform sınırları — aşan öğe KIRPILMAZ, DÜŞÜRÜLÜR (bozuk QR üretmektense öğeyi at). */
export const RECEIPT_EXTRA_LIMITS = {
  /** Adisyon başına TOPLAM (tüm eklentiler ortak). */
  maxItems: 30,
  keyMaxLength: 64,
  /** 2000 — TSE QR verisi ölçümde 341–363 karakter. */
  valueMaxLength: 2000,
  labelMaxLength: 64,
} as const;

/**
 * Sahiplenilmiş key namespace'i → hook scope'una EK olarak gereken yetki.
 *
 * ⚠️ **Scope TEK BAŞINA YETMEZ:** kapanış gate'i tenant-genel sorulduğu için, `tse.*` yazan eklentinin
 * o tenant'ta `fiscal.de`'nin **BAĞLI sağlayıcısı** olduğu da doğrulanır. Değilse öğe **sessizce
 * düşer**. (Tenant'ta tek aday varsa davranış değişmez.) Yazılmış bir `key` **üzerine yazılamaz**.
 */
export const RECEIPT_EXTRA_OWNED_NAMESPACES: Readonly<Record<string, string>> = {
  /** Mali (KassenSichV/TSE) blok — yetkisiz VEYA bağlı olmayan eklentinin tse.* key'i sessizce düşer. */
  'tse.': 'capability:fiscal.de:provide',
};

/**
 * Bir key sahiplenilmiş namespace'e mi ait? Yanıt: gereken scope, yoksa undefined.
 * (Scope'a EK olarak tenant binding'i de aranır — bkz. {@link RECEIPT_EXTRA_OWNED_NAMESPACES}.)
 */
export function requiredScopeForReceiptExtraKey(key: string): string | undefined {
  for (const [prefix, scope] of Object.entries(RECEIPT_EXTRA_OWNED_NAMESPACES)) {
    if (key.startsWith(prefix)) return scope;
  }
  return undefined;
}

/** Gate yanıtı. `receiptExtras` YALNIZ kapanış gate'lerinde ve YALNIZ `allow`'da anlamlıdır. */
export interface GateResponse {
  decision: GateDecision;
  /** Personele gösterilen düz metin (HTML değil). */
  message?: string;
  /** Belgeye yazılan TEK alan: kapanış yazılmadan ÖNCE adisyona işlenir → fişe basılabilir. */
  receiptExtras?: ReceiptExtra[];
}

/** Tek bir `receiptExtras` öğesi kurar (undefined alanları eklemez). */
export function receiptExtra(
  key: string,
  value: string,
  options: { type?: ReceiptExtraType; label?: string } = {},
): ReceiptExtra {
  const extra: ReceiptExtra = { key, value };
  if (options.type !== undefined) extra.type = options.type;
  if (options.label !== undefined) extra.label = options.label;
  return extra;
}

/**
 * Gate yanıtı üretici (`actionResponse` deseni). `receiptExtras` yalnız `allow` ile birlikte gönderilir —
 * deny/pending'de platform hiçbir şey yazmayacağı için sessizce düşürülür (yanlış beklenti oluşmasın).
 */
export function gateResponse(
  decision: GateDecision,
  options: { message?: string; receiptExtras?: ReceiptExtra[] } = {},
): GateResponse {
  const response: GateResponse = { decision };
  if (options.message !== undefined) response.message = options.message;
  if (decision === 'allow' && options.receiptExtras?.length) response.receiptExtras = options.receiptExtras;
  return response;
}
