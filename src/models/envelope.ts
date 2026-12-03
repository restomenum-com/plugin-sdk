// Webhook/lifecycle teslim zarfı — yalnız `data` event'e özeldir.
import type { Environment } from '../config.js';
import type { EventPayloadMap } from './eventPayloads.js';
import type { Actor, ActorRole, ActorType, Origin } from './event.js';
import { ACTOR_ROLES, ACTOR_TYPES } from './event.js';
import { isRecord, passthroughUnknown } from './passthrough.js';
import { parseProduct } from './product.js';
import { WebhookPayloadError } from '../errors.js';

export interface WebhookEnvelope<T = unknown> {
  /** Idempotency anahtarı (retry'da sabit). */
  id: string;
  /** Event tipi (örn. "table.created"). */
  type: string;
  /** Zarf şema sürümü (string, örn. "1"). */
  version: string;
  /**
   * Değişikliği KİMİN yaptığı — `{ type, userId?, role?, pluginId? }` (bkz. {@link Actor}).
   * Bilerek `data`'nın **DIŞINDA**: veri izni eksikken `data` boşaltılır ama atıf kaybolmaz.
   *
   * ⚠️ **Opsiyoneldir:** alan yoksa kaynak bilinmiyordur — "personel" **varsayma**.
   * ⚠️ `userId`/`role` **DOĞRULANMAZ** (PIN ile seçilir); yalnız `pluginId` doğrulanmıştır.
   * Kendi yazdığın olay da sana gelir → {@link isOwnEcho} ile ele.
   */
  actor?: Actor;
  /**
   * @deprecated **Sözleşmeden çıkarıldı — platform göndermiyor** (19 Ağustos 2026); alan pratikte
   * daima `undefined`'dır. Mali/kasa atfını buna DAYANDIRMA: kim → `actor.userId`, hangi kasa →
   * kendi beyanın (`fiscal.de` → `registerId`). Ayrıntı: {@link Origin}. Eşleyici ve passthrough
   * yerinde bırakıldı — alan bir şekilde gelirse yine de düşmez, yalnız garanti edilmez.
   */
  origin?: Origin;
  /**
   * Teslimin ortamı — İMZALI gövdede gelir: 'sandbox' (test/dev mağazası) | 'production'.
   * Aynı değer `X-Restomenum-Environment` header'ında da vardır ama o kolaylık kopyasıdır: header
   * imzaya DAHİL DEĞİLDİR ve gövdeyi kuyruğa atıp sonra işleyen tasarımlarda kaybolur; header değeri
   * zaten gövdeden okunur (ikisi ayrışamaz) — daima bu alanı kullan. Yalnız rollout-öncesi
   * kuyruklanmış eski gövdelerde eksik olabilir.
   */
  environment?: Environment;
  /** Restoran (tenant) kimliği. */
  tenantId: string;
  /** Oluşma zamanı — epoch MİLİSANİYE (imza t= ise saniye). */
  occurredAt: number;
  /**
   * Satışın kaçıncı **durum değişikliği** olduğu — 1'den başlar, **satış düzeyindedir** ve yalnız
   * {@link sequenceScope} ile birlikte anlamlıdır. Teslim sıralı değildir; bayat bir snapshot'ı
   * bununla tanırsın (`occurredAt` yetmez: saat kayması + aynı ms'de iki yazım mümkündür).
   *
   * ⚠️ **Opsiyonel:** alan yoksa sıra **bilinmiyordur** — `sequence: 0` **VARSAYMA**, bugünkü
   * davranışını sürdür. Numara **atlayabilir** (sayacı ilerleten ama olay yayınlamayan noktalar var);
   * tek başına boşluk olay kaybının **KANITI değildir**. Karar mantığı: `sequenceVerdict` /
   * `advanceSequenceCursor`.
   *
   * ⚠️ **Ama boşluk kaybı DIŞLAMAZ da.** Bir olayın sana ulaşmaması platform tarafında **sessiz**
   * olabilir (hata da uyarı da üretmeden). Mali tüketiciysen beklenmedik büyüklükteki boşluğu hata
   * sayma ama **uzlaştırma sinyali** say: o satışı okuma ucundan çekip kendi kaydınla karşılaştır.
   * Sahada ölçülmüş vaka: 19/19 teslim, ertesi gün 0/5 — fark eden tek şey defter tutarsızlığıydı.
   *
   * Yalnız **webhook teslimlerinde** bulunur — okuma uçlarının yanıtında yer almaz.
   */
  sequence?: number;
  /**
   * `sq_` önekli **opak satış hattı** kimliği — {@link sequence} numarasının hangi defterde geçerli
   * olduğunu söyler. Defterini **`(tenantId, sequenceScope)`** ile anahtarla; tek slotlu tasarım
   * (yalnız son görülen scope'u hatırlamak) yanlıştır.
   *
   * Kapanışta hesabın **kimliği değişir** (`table.updated`'daki `tableId` ile `table.closed`'daki
   * farklıdır), geri açmada da yeni bir kimlik doğar — fazlar arasında kararlı kalan tek bağ budur.
   */
  sequenceScope?: string;
  /** Event'e özgü gövde. */
  data: T;
  /**
   * **İleriye dönük (additive) zarf alanları** — platformun sonradan eklediği ve bu SDK sürümünün
   * henüz tanımadığı üst-seviye alanlar **olduğu gibi taşınır** (bkz. {@link parseEnvelope}).
   *
   * Neden: zarf alanı beyaz listeyle kurulsaydı, platform her yeni alan eklediğinde (`sequence`
   * gibi) alan **SDK sürümü çıkana kadar hiçbir tüketiciye ulaşmazdı**. Gövde imzalıdır → tanımadığı
   * alan da **özgündür**; SDK onu düşürmek yerine taşır. Değeri `unknown`'dır: kullanmadan önce
   * tipini kendin daralt.
   */
  [extra: string]: unknown;
}

/**
 * TÜM bilinen event/lifecycle zarflarının ayırt edilebilir birliği (discriminated union).
 * `type` ile daraltınca `data` otomatik doğru tipe iner — elle cast gerekmez:
 *
 * @example
 * if (envelope.type === 'packet.created') {
 *   envelope.data.packetId;      // ✓ Packet olarak bilinir
 * }
 *
 * İleri uyum: tanınmayan (yeni) bir tip gelirse birliğin hiçbir üyesine uymaz — `default` dalında
 * `data`'yı `unknown` gibi ele al ve 200 dön (bkz. isAnyEventType).
 */
export type KnownWebhookEnvelope = {
  // ⚠️ `Omit` KULLANILMAZ: `WebhookEnvelope` ileriye dönük bir index signature taşıdığı için
  // `Omit<…, 'type'>` adlandırılmış alanların tipini de çöpe atar (`keyof` → `string | number`) ve
  // `data` daralması bozulur. Kesişim (`& { type: K }`) `string & 'packet.created'` → literal verir.
  [K in keyof EventPayloadMap]: WebhookEnvelope<EventPayloadMap[K]> & { type: K };
}[keyof EventPayloadMap];

/**
 * Webhook ucundan dönen zarf.
 *
 * ⚠️ Bilerek `| WebhookEnvelope<unknown>` EKLENMEDİ: birliğe `type: string` taşıyan bir üye koymak
 * her literal'i soğurur ve `type` ile daraltma çalışmaz hâle gelir (`data` yine `unknown` kalır).
 * Bu yüzden tip yalnız BİLİNEN tipleri modeller.
 *
 * İleri uyum: runtime'da henüz tanımadığın yeni bir tip gelebilir — `switch` içinde bilinen dalları
 * ele al ve `default`'ta 200 dön. Yeni tiplerin gövdesiyle çalışman gerekiyorsa açık aşırı yüklemeyi
 * kullan: `verifyAndParseWebhook<unknown>(…)` → `WebhookEnvelope<unknown>`.
 */
export type AnyWebhookEnvelope = KnownWebhookEnvelope;

/**
 * Zarftaki `actor` alanının açık eşleyicisi (§18.4 mapper deseni).
 *
 * Whitelist dışı `type` → alan **düşer** (tanınmayan kaynak sınıfını "staff" gibi göstermek yerine
 * "bilinmiyor" denir). `pluginId` yalnız `type === 'plugin'` iken ve string ise taşınır.
 */
function parseActor(value: unknown): Actor | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const a = value as Record<string, unknown>;
  if (typeof a.type !== 'string') return undefined;
  if (!(ACTOR_TYPES as readonly string[]).includes(a.type)) return undefined;
  const out: Actor = { type: a.type as ActorType };
  // userId/role DOĞRULANMAZ (PIN ile seçilir) ama zarf alanı olarak taşınır — tüketici bunu
  // denetim izi diye yazar, yetki kararında kullanmaz (bkz. Actor JSDoc).
  if (typeof a.userId === 'string' && a.userId) out.userId = a.userId;
  if (typeof a.role === 'string' && (ACTOR_ROLES as readonly string[]).includes(a.role)) {
    out.role = a.role as ActorRole;
  }
  if (out.type === 'plugin' && typeof a.pluginId === 'string' && a.pluginId) out.pluginId = a.pluginId;
  return out;
}

/**
 * Zarftaki `origin` alanının açık eşleyicisi — tek alanı `deviceId`.
 * ⚠️ Alan sözleşmeden çıktı ({@link Origin}); eşleyici **bilerek duruyor**: gövde imzalıdır ve
 * gelirse tüketiciye ulaşmalı — "gelmiyor" demek "gelirse düşür" demek değildir.
 */
function parseOrigin(value: unknown): Origin | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const o = value as Record<string, unknown>;
  return typeof o.deviceId === 'string' && o.deviceId ? { deviceId: o.deviceId } : undefined;
}

/**
 * Zarfın **tanınan** üst-seviye alanları — bunlar doğrulanır/normalize edilir; geri kalan her alan
 * olduğu gibi taşınır (bkz. {@link parseEnvelope}).
 */
const KNOWN_ENVELOPE_KEYS: ReadonlySet<string> = new Set([
  'id', 'type', 'version', 'tenantId', 'occurredAt', 'data',
  'environment', 'actor', 'origin', 'sequence', 'sequenceScope',
]);

/** Verisi `Product` olan olaylar (kesin liste — ileride eklenecek başka `product.*` olayı olduğu gibi taşınır). */
const PRODUCT_EVENT_TYPES: ReadonlySet<string> = new Set(['product.created', 'product.updated', 'product.deleted']);

/**
 * Olay verisi `data`: türü belli olanlar istemci yanıtıyla AYNI eşleyiciden geçer (§18.4) — tür ile çalışma anındaki
 * değer aynı olsun (ör. ürün olayında seçim kimliği `products.get`'teki gibi metin). Ürün olayında mağaza yalnız iki
 * şekil gönderir: boş `{}` (ürün verisi izni yok) ya da kimliği dolu ürün. Boş veri olduğu gibi kalır; dolu veri
 * eşleyiciden geçer. Kimliği bozuk ya da nesne olmayan veri mağaza hatasıdır → eşleyici fırlatır, parseEnvelope
 * bunu {@link WebhookPayloadError} olarak bildirir (yanlış türle sessizce teslim edilmez).
 */
function parseEventData(type: string, data: unknown): unknown {
  if (data === undefined || data === null) return {};
  if (!PRODUCT_EVENT_TYPES.has(type)) return data;
  if (!isRecord(data)) throw new Error(`${type}: veri nesne değil`);
  return Object.keys(data).length === 0 ? data : parseProduct(data);
}

/**
 * Ham gövdeyi doğrula + zarfa çevir. Zarf geçersizse Error, zarf geçerli ama olay verisi sözleşmeye uymuyorsa
 * {@link WebhookPayloadError} fırlatır (sınırda yakala; ikisini ayır).
 * NOT: İmza doğrulaması AYRI yapılır (verifyWebhookSignature) — bu yalnız şekil doğrular.
 *
 * **İleriye dönük uyum:** tanınan alanlar ({@link KNOWN_ENVELOPE_KEYS}) doğrulanıp normalize edilir;
 * **tanınmayan üst-seviye alanlar olduğu gibi taşınır**. Böylece platform zarfa yeni bir alan
 * eklediğinde (örn. `sequence`) tüketici onu **yeni bir SDK sürümü beklemeden** okuyabilir. Gövde
 * imzalıdır → taşınan alan da özgündür; tipi `unknown`'dır, kullanmadan önce daralt.
 *
 * Güvenlik: tanınan bir alan doğrulamayı geçemezse **ham hâli sızmaz** (anahtar passthrough'dan
 * atlanır) ve `__proto__`/`constructor`/`prototype` anahtarları hiçbir koşulda taşınmaz.
 */
export function parseEnvelope<T = unknown>(rawBody: string): WebhookEnvelope<T> {
  let obj: unknown;
  try {
    obj = JSON.parse(rawBody);
  } catch {
    throw new Error('invalid_json');
  }
  if (!obj || typeof obj !== 'object') throw new Error('invalid_envelope');
  const e = obj as Record<string, unknown>;
  if (typeof e.id !== 'string') throw new Error('missing_id');
  if (typeof e.tenantId !== 'string') throw new Error('missing_tenantId');
  const type = typeof e.type === 'string' ? e.type : '';
  const envelope: WebhookEnvelope<unknown> = {
    // Önce TANINMAYANLAR (ileriye dönük alanlar), sonra doğrulanmış bilinenler → bilinen bir alanın
    // ham/geçersiz hâli sonucu ASLA ezemez.
    ...passthroughUnknown(e, KNOWN_ENVELOPE_KEYS),
    id: e.id,
    type,
    version: typeof e.version === 'string' ? e.version : '1',
    tenantId: e.tenantId,
    occurredAt: typeof e.occurredAt === 'number' ? e.occurredAt : 0,
    data: e.data ?? {},
    // Sıra bilgisi ikisi BİRLİKTE anlamlıdır: numarayı scope'suz taşımak "hangi defterde?" sorusunu
    // cevapsız bırakır ve tek slotlu (yanlış) karşılaştırmayı davet eder → biri eksikse ikisi de düşer.
    ...(typeof e.sequence === 'number' && Number.isFinite(e.sequence) && typeof e.sequenceScope === 'string' && e.sequenceScope
      ? { sequence: e.sequence, sequenceScope: e.sequenceScope }
      : {}),
    ...(e.environment === 'sandbox' || e.environment === 'production' ? { environment: e.environment } : {}),
    ...(() => {
      const actor = parseActor(e.actor);
      return actor ? { actor } : {};
    })(),
    ...(() => {
      const origin = parseOrigin(e.origin);
      return origin ? { origin } : {};
    })(),
  };
  try {
    envelope.data = parseEventData(type, e.data);
  } catch (err) {
    // Zarf geçerli, veri değil: imza hatasından ayrı sınıf (çağıran 400 invalid_payload döner, 401 değil).
    throw new WebhookPayloadError(`${type}: ${err instanceof Error ? err.message : String(err)}`, envelope);
  }
  // Tür parametresi çağıranın daraltmasıdır; veri yukarıda sözleşmesine göre çözüldü (bkz. parseEventData).
  return envelope as WebhookEnvelope<T>;
}
