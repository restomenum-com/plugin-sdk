// `amounts` (tamsayı minor unit) okuma yardımcıları — saf fonksiyonlar, durum tutmaz.
//
// Sözleşme ve tuzaklar: {@link LineAmounts}. Buradaki yardımcılar tek bir kuralı zorlar: üs YALNIZ
// `amounts.*` alanlarına uygulanır; `lineTotal`/`total`/`paid` ondalıktır ve bu modüle girmez.
import type { AmountLine, LineAmounts, VatBucket } from './models/amounts.js';

/** `amounts` bloğunun tamsayı alanları — mapper ve invaryant kontrolü bu listeden kurulur. */
const AMOUNT_KEYS = ['base', 'options', 'extra', 'discount', 'timer', 'gross', 'net', 'vat'] as const;

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * Minor unit → ondalık ana birim: `1173` + `exponent: 2` → `11.73`.
 *
 * ⚠️ **Yalnız `amounts.*` alanlarına uygula.** Aynı gövdedeki `lineTotal`, `total`, `paid`,
 * `payments[].amount`, `options[].price` **zaten ondalıktır**; üssü onlara uygularsan 100 kat sapma
 * alırsın. `amountExponent` gelmediyse (özet uçları, para birimi çözülemeyen tenant) bu fonksiyonu
 * **çağırma** — ondalık alanlara geri düş.
 *
 * Sonuç `exponent` basamağa yuvarlanır (kayan nokta artığı temizlenir); para hesabını tamsayı üzerinde
 * yapıp yalnız **gösterim** için çevirmek en güvenlisidir.
 */
export function minorToDecimal(minor: number, exponent: number): number {
  if (!isFiniteNumber(minor) || !isFiniteNumber(exponent)) throw new TypeError('minorToDecimal: sayı bekleniyor');
  const digits = Math.max(0, Math.trunc(exponent));
  return Number((minor / 10 ** digits).toFixed(digits));
}

/** Tek bir `perVat` kovasının açık eşleyicisi — zorunlu alanı eksik/tipsiz olan kova `undefined` döner. */
function parseVatBucket(value: unknown): VatBucket | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const b = value as Record<string, unknown>;
  if (!isFiniteNumber(b.rate) || !isFiniteNumber(b.gross) || !isFiniteNumber(b.vat) || !isFiniteNumber(b.net)) {
    return undefined;
  }
  return { rate: b.rate, gross: b.gross, vat: b.vat, net: b.net };
}

/**
 * `orders[].amounts` bloğunun açık eşleyicisi (§18.4 mapper deseni): sonuç **sabit alan listesinden**
 * kurulur, whitelist dışı üst-seviye alan **düşer**.
 *
 * Sekiz tamsayı alanından biri eksik ya da sayı değilse blok **tamamen düşer** (`undefined`) — yarım
 * bir kırılımla para hesabı yapmaktansa ondalık alanlara geri düşmek doğrudur. Aynı sebeple `perVat`
 * gelmiş ama bozuksa da blok düşer: kovayı sessizce atmak "satır tek oranlı" demek olurdu.
 */
export function parseLineAmounts(value: unknown): LineAmounts | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const a = value as Record<string, unknown>;
  const out = {} as LineAmounts;
  for (const key of AMOUNT_KEYS) {
    const n = a[key];
    if (!isFiniteNumber(n)) return undefined;
    out[key] = n;
  }
  if (a.perVat !== undefined) {
    if (!Array.isArray(a.perVat) || a.perVat.length === 0) return undefined;
    const buckets: VatBucket[] = [];
    for (const raw of a.perVat) {
      const bucket = parseVatBucket(raw);
      if (!bucket) return undefined;
      buckets.push(bucket);
    }
    out.perVat = buckets;
  }
  return out;
}

/**
 * Platform invaryantlarını doğrular (savunma katmanı — platform bunları **garanti eder**):
 * `base + options + extra − discount + timer === gross`, `net + vat === gross` ve `perVat` varsa
 * `Σ perVat.gross === gross` + her kovada `net + vat === gross`.
 *
 * Kendi hesabını buna dayandırma; yalnız beklenmeyen bir gövdeyi **loglamak** için kullan.
 */
export function lineAmountsBalanced(amounts: LineAmounts): boolean {
  const { base, options, extra, discount, timer, gross, net, vat } = amounts;
  if (base + options + extra - discount + timer !== gross) return false;
  if (net + vat !== gross) return false;
  if (!amounts.perVat) return true;
  let sum = 0;
  for (const bucket of amounts.perVat) {
    if (bucket.net + bucket.vat !== bucket.gross) return false;
    sum += bucket.gross;
  }
  return sum === gross;
}

/**
 * Satırların brüt/matrah/vergi toplamı (minor unit).
 *
 * Satırlardan **biri bile** `amounts` taşımıyorsa `null` döner: eksik satırı 0 sayıp toplamak sessizce
 * yanlış bir tutar üretirdi. `null` görünce ondalık `total` alanına geri düş.
 */
export function sumLineAmounts(lines: readonly AmountLine[]): { gross: number; net: number; vat: number } | null {
  let gross = 0;
  let net = 0;
  let vat = 0;
  for (const line of lines) {
    const a = line.amounts;
    if (!a) return null;
    gross += a.gross;
    net += a.net;
    vat += a.vat;
  }
  return { gross, net, vat };
}

/**
 * Satırları KDV oranına göre toplar → mali kırılım (`fiscal.de` `amountsPerVatRate` ile aynı dağıtım).
 *
 * Kaynak sırası: satırda `amounts.perVat` varsa **o** kullanılır (karışık oranlı satır), yoksa satırın
 * tek oranı (`vatRate`) ile tek kova kurulur. Bir satır `amounts` taşımıyorsa ya da oranı bilinmiyorsa
 * (`vatRate` yok/`null`) `null` döner — mali alanda oran **tahmin edilmez**.
 *
 * Kovalar oranı **büyükten küçüğe** sıralanır (platformun `perVat` sırasıyla aynı).
 */
export function vatBreakdown(lines: readonly AmountLine[]): VatBucket[] | null {
  const byRate = new Map<number, VatBucket>();
  const add = (bucket: VatBucket): void => {
    const current = byRate.get(bucket.rate);
    if (current) {
      current.gross += bucket.gross;
      current.vat += bucket.vat;
      current.net += bucket.net;
      return;
    }
    byRate.set(bucket.rate, { rate: bucket.rate, gross: bucket.gross, vat: bucket.vat, net: bucket.net });
  };
  for (const line of lines) {
    const a = line.amounts;
    if (!a) return null;
    if (a.perVat?.length) {
      for (const bucket of a.perVat) add(bucket);
      continue;
    }
    if (!isFiniteNumber(line.vatRate)) return null;
    add({ rate: line.vatRate, gross: a.gross, vat: a.vat, net: a.net });
  }
  return [...byRate.values()].sort((x, y) => y.rate - x.rate);
}
