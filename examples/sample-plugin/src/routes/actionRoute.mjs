// POST /action — senkron buton aksiyonu + gate (before-hook) isteği. İKİSİ DE bu uca düşer.
// Action, webhook ile AYNI imzayı kullanır → SDK verifyWebhookSignature. SDK'da ayrı action-parser yok;
// imza secret'ini seçmek için tenantId şart olduğundan minimal sınır doğrulaması inline yapılır
// (gövde şekli: SDK'nın ActionRequest tipi). Yanıt SDK actionResponse() ile kurulur.
// Adımlar: ham gövde oku → parse + tenantId → imza doğrula → { success, message, level, display } (≤8 sn).
//
// ⚠️ AYRIM: gövdede type:"hook" varsa bu bir GATE'tir (akışı durduran senkron kapı) → yanıt şekli
// FARKLIDIR: { decision:"allow"|"deny" } (+ kapanış gate'lerinde receiptExtras). actionResponse
// dönmek gate'i geçersiz cevap sayar → failMode uygulanır. Bkz. src/hooks/.
import { verifyWebhookSignature, actionResponse } from '@restomenum/plugin-sdk';
import { readRawBody, sendJson } from '../lib/http.mjs';
import { isGateRequest, handleGate } from '../hooks/index.mjs';

export function makeActionRoute({ installStore }) {
  return async function actionRoute(req, res) {
    let rawBody;
    try {
      rawBody = await readRawBody(req, res);
    } catch {
      return; // 413 / transport hatası
    }

    // tenantId imza secret'ini seçmek için gerekli → minimal parse (ağır iş imzadan SONRA).
    let action;
    try {
      action = JSON.parse(rawBody);
    } catch {
      return sendJson(res, 400, { error: 'invalid_json' });
    }
    if (!action || typeof action !== 'object' || !action.tenantId) {
      return sendJson(res, 400, { error: 'invalid_action' });
    }

    // Kurulum tenantId + environment ile aranır (imzalı gövdedeki environment; secret'lar ortam başına ayrı).
    const secret = installStore.find(action.tenantId, action.environment)?.webhookSecret;
    if (!verifyWebhookSignature(rawBody, req.headers['x-restomenum-signature'], secret)) {
      return sendJson(res, 401, { error: 'invalid_signature' });
    }

    // İmza doğrulandı → gate mi, buton aksiyonu mu? Gate FARKLI yanıt sözleşmesi ister ({ decision }).
    if (isGateRequest(action)) {
      const log = (m) => console.log(m);
      return sendJson(res, 200, await handleGate(action, { log }));
    }

    // Etkileşim yalnız id taşır → dolu veriyi SDK Callback API istemcisiyle çek (sync pencere ≤8 sn — hızlı tut).
    // Veri çekeceksen makeActionRoute'a connectRoute gibi restomenumBase'i DI ile geç, sonra:
    //   const install = installStore.find(action.tenantId, action.environment);
    //   const client = new RestomenumClient({ apiKey: install.apiKey, environment: action.environment });
    //   const packet = await client.packets.get(action.target.id);
    console.log(`action: hook=${action.hook} target=${action.target?.id} actor=${action.actor?.userId}`);
    return sendJson(
      res,
      200,
      actionResponse(true, `İşlem alındı: ${action.target?.id ?? ''}`, {
        level: 'success', // info | success | warning | error
        display: 'toast', // toast | popup
      }),
    );
  };
}
