// POST /plugin-api/{packets|tables}/{add-lines|set-line-quantity|remove-lines} — açık hesapta SATIR işlemleri.
// Paket ve masa AYNI sözleşme → tek modül, `kind` ('packet' | 'table') ile seçilir. Scope: orders:write (+ okuma
// için orders:read). SDK: client.packets|tables.addLines / setLineQuantity / removeLines
// → { id, uuid, revision, total, paid, lines[], replayed }
//
// Kurallar (gerçek sözleşme, bkz. docs /docs/api/sale-lines):
//   • idempotencyKey ZORUNLU (1–128). SONUCU BELİRSİZ hatada (ağ hatası, zaman aşımı, 5xx) AYNI gövde + AYNI
//     anahtarla tekrar dene → yazım olduysa ilk yanıt döner (replayed:true), olmadıysa bir kez yazılır.
//     Platform anahtarı yalnız yazımla AYNI işlemde kaydeder; reddedilen ya da yarıda kalan işlemde anahtar tüketilmez.
//     Yeni bir işlem = yeni anahtar. Aynı anahtar + farklı gövde → 409 idempotency_key_reused.
//   • expectedRevision: get() yanıtındaki `revision`. Arada başka biri yazdıysa 409 revision_conflict (+ currentRevision)
//     ve hiçbir şey yazılmaz → yeniden oku, kararını yeni duruma göre ver, YENİ anahtarla gönder. Bu örnek tek
//     adımlık işlemde bir kez yeniden okur (setLineQuantity'de satır adedi hâlâ beklenen değerse); bir adım
//     onaylandıktan sonra gelen çakışmada yeniden okumaz, DURUR — başkasının değişikliği eski hedefle ezilmez.
//     Masada sayaç her oturumda baştan başlar → expectedUuid ile birlikte gönder (409 session_changed).
//   • Adet: tartısız ürün → pozitif tam sayı ya da 0.5 / 1.5; tartılı ürün → en çok 3 ondalık. Azaltmada DÜŞEN adet
//     de aynı kurala uymalı: 3 → 0.5 tek çağrıda 400 validation_failed; 3 → 1 → 0.5 iki çağrıda geçer.
//   • Azaltılan adet ve çıkarılan satır aynı lineId ile İPTAL KAYDI olur (izsiz silme yok). Kuver ve son ürün satırı
//     çıkarılamaz. Hesap kapalıysa okuma 404 *.notFound, yazma 404 packet_not_open / table_not_open — hesap AÇILMAZ.
//   • Çok adımlı işlem (iki adımlı azaltma) BAŞLADIĞI hesapta kalır: masa arada kapanıp yeniden açılırsa kalan adım
//     yeni hesaba gönderilmez (reason 'conflict'). Başka biri satırı ya da hesabı değiştirdiyse de durur. Yanıtı
//     belirsiz kalırsa retryPending kalan adımları da tamamlar. Ayrıntı: lineOperation.mjs.
import { LineOperationError } from './lineErrors.mjs';
import { SaleLineOperation } from './lineOperation.mjs';
import { PendingRequestReplay } from './pendingReplay.mjs';

export { LineOperationError, SaleLineOperation };

const HALF_PORTIONS = [0.5, 1.5];
const isPriced = (q) => Number.isInteger(q) || HALF_PORTIONS.includes(q);

const run = (client, kind, saleId, method, steps) => new SaleLineOperation(client, kind, saleId, method, steps).resume();

/**
 * 'unreachable' hatasından sonra kullanıcı "tekrar dene" derse: yanıtı belirsiz istek AYNI gövde + AYNI anahtarla
 * yinelenir (yazım olmuşsa replayed:true), ardından KALAN adımlar yürütülür. Yeni anahtar ÜRETME — ilk istek
 * yazılmışsa ikinci satır oluşur. İşlemin başladığı hesap değiştiyse kalan adım gönderilmez (reason 'conflict').
 * Aynı işlem için ikinci bir eşzamanlı çağrı TypeError alır (çift yazım yok).
 * Eski biçim hata (yalnız `pending`, işlem nesnesi yok): saklanan TEK istek `client`/`kind` ile aynı gövde + aynı
 * anahtarla yinelenir; kalan adım bilgisi o biçimde olmadığından başka adım yürütülmez.
 */
export async function retryPending(client, kind, error) {
  if (!(error instanceof LineOperationError) || error.reason !== 'unreachable' || !(error.operation || error.pending)) {
    throw new TypeError('retryPending: yalnız bekleyen isteği olan unreachable hatası yeniden gönderilir');
  }
  const operation = error.operation ?? new PendingRequestReplay(client, kind, error.pending);
  return operation.resume();
}

/** Satır ekle — her öğe YENİ satır (aynı ürün birleştirilmez). items: [{ product, quantity, options?, lineId?, … }] */
export function addLines(client, kind, saleId, items) {
  return run(client, kind, saleId, 'addLines', [{ fields: { items } }]);
}

/** Satırları çıkar (iptal kaydı olarak tutulur). */
export function removeLines(client, kind, saleId, lineIds) {
  return run(client, kind, saleId, 'removeLines', [{ fields: { lineIds } }]);
}

/**
 * Hedef adede ulaşmak için gereken adımlar. Tartısız üründe düşen adet fiyat kümesinde değilse
 * (3 → 0.5: 2.5 düşer) ara adım eklenir: 3 → 1 → 0.5. Tartılı ürünü sen bilirsin (kendi katalog eşlemen).
 */
export function quantitySteps(current, target, { weighed = false } = {}) {
  if (weighed || target >= current) return [target];
  const drop = Number((current - target).toFixed(3));
  if (isPriced(drop)) return [target];
  return [HALF_PORTIONS.includes(target) ? Math.ceil(target) : Math.floor(target), target];
}

/**
 * Satır adedini değiştir; azaltma gerekirse iki adımda. Her adım ayrı işlemdir → ayrı anahtar; tüm adımlar
 * işlemin başladığı hesap kimliğiyle (expectedUuid) gider. `current` hesaptaki adetle tutmalı: her adımdan önce
 * satırın beklenen adette olduğu (ilk adımda `current`, sonra bir önceki adımın adedi) denetlenir; tutmuyorsa
 * hiçbir şey gönderilmez (reason 'conflict'). Dönen: son adımın yanıtı.
 */
export function setLineQuantity(client, kind, saleId, lineId, current, target, opts) {
  let before = current;
  const steps = quantitySteps(current, target, opts).map((quantity) => {
    const step = { fields: { lineId, quantity }, line: { lineId, quantity: before } };
    before = quantity;
    return step;
  });
  return run(client, kind, saleId, 'setLineQuantity', steps);
}
