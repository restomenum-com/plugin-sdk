// Geriye dönük uyum: yalnız `pending` taşıyan (işlem nesnesi olmayan) eski biçim LineOperationError için TEK isteği
// AYNI gövde + AYNI anahtarla yineler. Eski biçimde çok adımlı niyet (hedef, kalan adımlar) YOKTUR → bu yol yalnız
// saklanan isteği doğrular; ardından adım YÜRÜTMEZ, yeni anahtar ÜRETMEZ.
import { translate } from './lineErrors.mjs';
import { LINE_METHODS, saleGroup, sendWithKey } from './lineTransport.mjs';

const isKey = (k) => typeof k === 'string' && k.length >= 1 && k.length <= 128;

export class PendingRequestReplay {
  #fn;
  #kind;
  #pending;
  #running = false;

  /** @param {{method: string, body: {idempotencyKey: string}}} pending Eski biçim bekleyen istek (doğrulanır) */
  constructor(client, kind, pending) {
    if (!pending || !LINE_METHODS.includes(pending.method)) {
      throw new TypeError(`retryPending: bekleyen istek metodu ${LINE_METHODS.join(' | ')} olmalı`);
    }
    if (!pending.body || typeof pending.body !== 'object' || !isKey(pending.body.idempotencyKey)) {
      throw new TypeError('retryPending: bekleyen istek gövdesi 1–128 karakterlik idempotencyKey taşımalı');
    }
    this.#fn = saleGroup(client, kind)[pending.method];
    this.#kind = kind;
    this.#pending = { method: pending.method, body: pending.body };
  }

  get pending() {
    return this.#pending;
  }

  /** Saklanan isteği yineler. Yine belirsiz kalırsa yeni hata bu nesneyi taşır (tekrar edilebilir). */
  async resume() {
    if (this.#running) throw new TypeError('PendingRequestReplay: istek zaten yineleniyor');
    this.#running = true;
    try {
      return await sendWithKey(this.#fn, this.#pending.body);
    } catch (e) {
      throw translate(this.#kind, e, this);
    } finally {
      this.#running = false;
    }
  }
}
