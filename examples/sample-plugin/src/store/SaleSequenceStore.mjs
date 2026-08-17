// Satış sırası defteri — bayat (geç gelen eski) snapshot'ları elemek için.
//
// Anahtar: `(tenantId, sequenceScope)` — SDK `sequenceKey()` üretir. ⚠️ TEK SLOTLU tasarım
// ("yalnız son gördüğüm scope'u hatırla") YANLIŞTIR: yeni satış başladıktan sonra gelen geç bir
// eski-satış olayı "scope farklı → karşılaştırma yok" diye kabul edilir ve bayat durumu yeni durumun
// üstüne yazar.
//
// Kayıt: { sequence, terminal } — SDK `SaleSequenceCursor`. `terminal` bayrağı KURAL 4 için gerekir
// (numara karşılaştırması tek başına yetmez): sonlanmış satışı yalnız `*.reopened` geri açar.
//
// ⚠️ TERMİNAL OLAYDAN HEMEN SONRA SİLME. Kaydı en az yeniden-teslim penceresi kadar tut (öneri:
// 7 gün). Erken silersen, geç gelen bir *ilk* teslim (tekrar değil → `id` dedup'u çalışmaz) "bu scope
// defterde yok → kabul" yolundan geçip satışı diriltir.
//
// DEMO: bellek (Map) + tembel TTL süpürme. Gerçekte kalıcı depo (Postgres satırı / Redis SETEX 7d).

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export class SaleSequenceStore {
  /** @type {Map<string, { sequence: number, terminal?: boolean, updatedAt: number }>} */
  #cursors = new Map();
  #ttlMs;

  constructor({ ttlMs = SEVEN_DAYS_MS } = {}) {
    this.#ttlMs = ttlMs;
  }

  /** @returns {{ sequence: number, terminal?: boolean } | null} defterdeki kayıt (yoksa null). */
  get(key) {
    const row = this.#cursors.get(key);
    if (!row) return null;
    if (Date.now() - row.updatedAt > this.#ttlMs) {
      this.#cursors.delete(key); // TTL doldu — yeniden-teslim penceresi kapandı
      return null;
    }
    return row.terminal ? { sequence: row.sequence, terminal: true } : { sequence: row.sequence };
  }

  /** Kaydı yazar/günceller (SDK `advanceSequenceCursor` çıktısı). */
  set(key, cursor) {
    this.#cursors.set(key, { ...cursor, updatedAt: Date.now() });
  }
}
