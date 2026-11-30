// Satır işlemlerinin istek katmanı: doğru SDK grubu (paket/masa) + sonucu belirsiz hatada AYNI girdiyle sınırlı tekrar.
import { isUncertain } from './lineErrors.mjs';

/** Satır yazma metotları (SDK `client.packets|tables.*`). Tekrar yolu yalnız bunları kabul eder. */
export const LINE_METHODS = Object.freeze(['addLines', 'setLineQuantity', 'removeLines']);

/** Sonucu belirsiz hatada aynı anahtarla en çok bu kadar deneme; denemeler arası bekleme artar. */
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 200;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const saleGroup = (client, kind) => (kind === 'table' ? client.tables : client.packets);

/** Aynı girdiyle (aynı gövde + aynı anahtar) en çok MAX_ATTEMPTS kez çağırır — yalnız sonucu belirsiz hatada tekrarlar. */
export async function sendWithKey(fn, input) {
  for (let i = 1; ; i++) {
    try {
      return await fn(input);
    } catch (e) {
      if (!isUncertain(e) || i >= MAX_ATTEMPTS) throw e;
      await sleep(RETRY_DELAY_MS * i);
    }
  }
}
