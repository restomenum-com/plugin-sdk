// Gönderilmiş mesaj kayıtları — capability requestId → providerMessageId (idempotent dedupe).
// Platform sözleşmesi: aynı requestId tekrar gelirse mesajı YENİDEN GÖNDERME, önceki
// providerMessageId ile AYNI yanıtı dön (çift SMS koruması — review kriteri).
// DEMO: bellek (Map). Gerçekte kalıcı depo + TTL (örn. Redis SETEX) kullan.
export class SentMessageStore {
  /** @type {Map<string, { providerMessageId: string, status: string }>} */
  #sent = new Map();

  find(requestId) {
    return this.#sent.get(requestId);
  }

  save(requestId, record) {
    this.#sent.set(requestId, record);
  }
}
