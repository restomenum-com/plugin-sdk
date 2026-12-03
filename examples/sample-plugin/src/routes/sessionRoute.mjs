// GET /api/me — iframe Custom UI session token doğrulama (App Bridge).
// Custom UI sayfan Restomenum panelinde iframe açılır; frontend App Bridge'den kısa-ömürlü token alıp
// backend'ine taşır:
//   const { data } = await bridge.call('getSessionToken');           // iframe (frontend)
//   const me = await fetch('/api/me', { headers: { Authorization: 'Bearer ' + data.token } });
// Backend token'ı SDK verifySessionToken ile doğrular → hangi tenant + kullanıcı baktığını GÜVENLE öğrenir.
// İmza/kripto SDK'da (kendin yazma); anahtar = tenant'ın webhookSecret'ı (token exchange'ten, InstallStore'da).
// Adımlar: oku (header) → doğrula (SDK) → tenant-scoped yanıt (lib/http).
import { verifySessionToken, SessionError } from '@restomenum/plugin-sdk';
import { sendJson } from '../lib/http.mjs';

export function makeSessionRoute({ installStore, pluginId }) {
  return async function sessionRoute(req, res) {
    let claims;
    try {
      // SDK: aud=pluginId + iss=restomenum + HMAC(webhookSecret) + exp/iat'i doğrular; tenantId'den secret çözer.
      claims = await verifySessionToken(req.headers['authorization'], {
        pluginId,
        // Kurulum tenantId + environment ile aranır: aynı tenant iki ortamda kurulu olabilir ve
        // her kurulumun webhookSecret'ı ayrıdır (token'daki environment claim'i hangisi olduğunu söyler).
        getSecret: (tenantId, environment) => installStore.find(tenantId, environment)?.webhookSecret,
      });
    } catch (error) {
      // Geçersiz/eksik/bayat token → 401 (reason ile; gövdeyi/iç hatayı sızdırma).
      if (error instanceof SessionError) return sendJson(res, 401, { error: 'invalid_session', reason: error.reason });
      throw error; // beklenmeyen → server 500 (router yakalar)
    }

    // tenantId (hangi tenant) · environment (hangi kurulum) · accountId (sunucunun doğruladığı hesap) imzalı ve güvenilir.
    // sub (userId) / role ise ortak kasa cihazında PIN ile seçilir, PIN sunucuda doğrulanmaz: onlara yalnız
    // staffVerified === true iken güven (claim yoksa false say). Kişiye bağlı yetkiyi bu koşulla kur;
    // kullanıcı adı/PII için users/get (users:read + consent). Ayrıntı: /docs/actor-identity
    const staffVerified = claims.staffVerified === true;
    console.log(
      `/api/me: tenant=${claims.tenantId} env=${claims.environment} account=${claims.accountId} user=${claims.sub} role=${claims.role} verified=${staffVerified}`,
    );
    return sendJson(res, 200, {
      tenantId: claims.tenantId,
      environment: claims.environment,
      accountId: claims.accountId ?? null,
      userId: claims.sub ?? null,
      role: claims.role ?? null,
      staffVerified,
    });
  };
}
