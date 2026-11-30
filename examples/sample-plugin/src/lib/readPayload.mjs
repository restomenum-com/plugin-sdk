// Olay gövdesini SDK eşleyicisiyle çözer. Bozuk gövde KALICI hatadır: yeniden teslim düzeltmez → kayda yazılır ve
// `undefined` döner (webhook 2xx verir, platform 20 kez denemez). TypeError dışındaki hata yukarı taşınır (500).
// Gövdenin kendisi kayda YAZILMAZ (müşteri verisi taşıyabilir); envelope.id ile portal teslim kaydından bulunur.
export function readPayload(parse, envelope, ctx = {}) {
  try {
    return parse(envelope.data);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    ctx.log?.(`${envelope.type}: gövde sözleşmeye uymuyor, işlenmedi (id=${envelope.id}) — ${error.message}`);
    return undefined;
  }
}
