// Bir satır işleminin TAMAMI (bir ya da birkaç adım) — ilerleme, hesap kimliği ve onaylı sürüm burada tutulur.
//   • Hesap kimliği (uuid) işlemin İLK okumasında sabitlenir; her adım expectedUuid olarak onu gönderir. Sonraki bir
//     okumada kimlik farklıysa (masa kapanıp yeniden açıldı) işlem DURUR — kalan adım yeni hesaba gönderilmez.
//   • Başkasının değişikliği EZİLMEZ: bir adım onaylanınca yanıttaki sürüm saklanır; sonraki adımın okumasında sürüm
//     farklıysa ya da adımın beklediği satır adedi tutmuyorsa işlem DURUR (reason 'conflict'). Bir adım onaylandıktan
//     sonra gelen 409 revision_conflict de durdurur (eski hedef yeni duruma UYGULANMAZ). Yalnız HİÇBİR adım
//     onaylanmamışken gelen 409'da bir kez yeniden okunur — o okumada da satır adedi denetlenir.
//   • Yanıtı belirsiz adım `pending` olarak saklanır (AYNI gövde + AYNI anahtar). resume() önce onu yineler, sonra
//     yalnız KALAN adımları yürütür → 3 → 1 → 0.5 işleminde ilk yanıt kaybolsa da hedefe ulaşılır.
//   • İlerleme yalnız BELLEKTE tutulur; süreç kapanırsa kaybolur. Bu sınıf durumunu dışa aktarmaz ve geri yüklemez:
//     süreçler arası kurtarma bu örnekte YOKTUR.
import { randomUUID } from 'node:crypto';
import { isUncertain, isRevisionConflict, sessionChangedError, externalChangeError, translate } from './lineErrors.mjs';
import { saleGroup, sendWithKey } from './lineTransport.mjs';

const sameQuantity = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-9;

export class SaleLineOperation {
  #group;
  #kind;
  #saleId;
  #method;
  #steps;
  #next = 0;
  #started = false;
  #uuid;
  #confirmedRevision;
  #pending;
  #result;
  #running = false;

  /**
   * @param {'packet'|'table'} kind
   * @param {string} method SDK metodu: 'addLines' | 'setLineQuantity' | 'removeLines'
   * @param {{fields: object, line?: {lineId: string, quantity: number}}[]} steps Sırayla; her adım ayrı işlem →
   *   ayrı anahtar. `line` = adım gönderilmeden ÖNCE satırın hesapta bu adette olması beklenir (değilse durur).
   */
  constructor(client, kind, saleId, method, steps) {
    this.#group = saleGroup(client, kind);
    this.#kind = kind;
    this.#saleId = saleId;
    this.#method = method;
    this.#steps = steps;
  }

  /** Yanıtı belirsiz kalan istek (AYNI anahtarla yinelenecek) — yoksa undefined. */
  get pending() {
    return this.#pending ? { method: this.#method, body: this.#pending } : undefined;
  }

  /** Kalan adım sayısı (bekleyen adım dahil). */
  get remainingSteps() {
    return this.#steps.length - this.#next;
  }

  /** İşlemi baştan ya da kaldığı yerden yürütür. Dönen: son adımın yanıtı. */
  async resume() {
    if (this.#running) throw new TypeError('SaleLineOperation: işlem zaten yürütülüyor');
    this.#running = true;
    try {
      while (this.#next < this.#steps.length) {
        this.#result = await this.#runStep(this.#steps[this.#next]);
        this.#confirmedRevision = this.#result.revision;
        this.#pending = undefined;
        this.#next++;
      }
      return this.#result;
    } finally {
      this.#running = false;
    }
  }

  async #runStep(step) {
    let reread = false;
    if (!this.#pending) this.#pending = await this.#prepare(step);
    for (;;) {
      try {
        return await sendWithKey(this.#group[this.#method], this.#pending);
      } catch (e) {
        if (isRevisionConflict(e) && this.#next === 0 && !reread) {
          reread = true;
          this.#pending = undefined;
          this.#pending = await this.#prepare(step);
          continue;
        }
        if (!isUncertain(e)) this.#pending = undefined;
        throw translate(this.#kind, e, this);
      }
    }
  }

  /** Güncel durumu okur; hesap kimliğini, onaylı sürümü ve beklenen satır adedini doğrular; YENİ anahtarlı gövde kurar. */
  async #prepare(step) {
    const state = await this.#loadState();
    if (!this.#started) {
      this.#uuid = state.uuid;
      this.#started = true;
    } else if (state.uuid !== this.#uuid) {
      throw sessionChangedError(this.#kind);
    }
    if (this.#next > 0 && state.revision !== this.#confirmedRevision) throw externalChangeError();
    if (step.line) {
      const line = state.orders.find((l) => (l.lineId ?? l.id) === step.line.lineId);
      if (!line || !sameQuantity(line.quantity, step.line.quantity)) throw externalChangeError();
    }
    return {
      id: this.#saleId,
      idempotencyKey: randomUUID(),
      expectedRevision: state.revision,
      ...(this.#uuid ? { expectedUuid: this.#uuid } : {}),
      ...step.fields,
    };
  }

  /** Hesabın güncel sürümü, oturum kimliği ve satırları. Okuma hatası da aynı çeviriden geçer (belirsizse tekrar edilebilir). */
  async #loadState() {
    try {
      const sale = await sendWithKey((id) => this.#group.get(id), this.#saleId);
      return { revision: sale.revision, uuid: sale.uuid ?? undefined, orders: Array.isArray(sale.orders) ? sale.orders : [] };
    } catch (e) {
      throw translate(this.#kind, e, this);
    }
  }
}
