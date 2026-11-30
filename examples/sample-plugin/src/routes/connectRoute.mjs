// GET /connect — OAuth Connect redirect hedefi.
// Restomenum, tenant kurulumunda tarayıcıyı buraya ?code=&state= ile yönlendirir.
// Adımlar: state'i KOŞULLU doğrula (yalnız kendi ürettiğimiz) → code'u credential'a çevir (SDK
// exchangeCode) → sakla → post-install sağlık çağrısı.
import { exchangeCode, RestomenumClient } from '@restomenum/plugin-sdk';
import { sendJson, sendHtml } from '../lib/http.mjs';
import { verifyConnectState } from '../lib/state.mjs';

/** Bağımlılıklar DI ile geçer (global state yok). @returns route handler */
export function makeConnectRoute({ installStore, restomenumBase, clientId, clientSecret }) {
  return async function connectRoute(req, res, url) {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    // Platform /connect'e code + environment + state gönderir. environment ("sandbox"|"production")
    // KURULUMUN ORTAMIDIR: token takası bu ortamın köküne gitmeli ve kurulum bu ortamla saklanmalı.
    // Sabit bir ortama gömersen production kurulumu YANLIŞ köke gider (ve secret'lar karışır).
    const environment = url.searchParams.get('environment') === 'production' ? 'production' : 'sandbox';
    if (!code) return sendJson(res, 400, { error: 'missing_code' });
    // Marketplace-başlatan kurulumda state'i PLATFORM üretir ve opaktır → verifyConnectState yalnız
    // KENDİ önekimizi taşıyanı denetler; koşulsuz reddetmek her kurulumu 400 ile öldürürdü.
    if (!verifyConnectState(state)) return sendJson(res, 400, { error: 'invalid_state' });

    let install;
    try {
      // SDK: tek-kullanımlık code → kalıcı InstallCredentials { tenantId, apiKey, webhookSecret, scopes, … }.
      // client_secret YALNIZ bu sunucu çağrısında kullanılır; OAuthError (RFC 6749) fırlatabilir.
      // Kök ortamdan çözülür (SDK BASES); yerel geliştirmede RESTOMENUM_BASE verilmişse o kazanır.
      install = await exchangeCode(
        { code, clientId, clientSecret },
        restomenumBase ? { baseUrl: restomenumBase } : { environment },
      );
    } catch (error) {
      // OAuthError mesajı güvenli olsa da transport hatası iç host sızdırabilir → kullanıcıya genel mesaj + sunucu log.
      console.error('connect exchange failed', error);
      return sendJson(res, 400, { error: 'connect_failed' });
    }

    // Kurulumu ORTAMIYLA BİRLİKTE sakla — anahtar tenantId + environment (aynı tenant iki ortamda
    // kurulu olabilir; secret'lar ayrıdır, biri diğerinin üzerine yazılmamalı).
    // Token yanıtı da `environment` taşır (install.environment) ve KOŞULSUZ gelir. İkisi aynı
    // kaynaktan türer (platformun ortam ayarı) → SAPMAMALI. Saparsa bu bir PLATFORM hatasıdır,
    // entegrasyon hatası değil: kurulumu yanlış ortama yazmak sandbox credential'ıyla production
    // trafiği çalışıyormuş gibi gösterir ve ancak gerçek bir tahsilat bozulunca fark edilir.
    if (install.environment !== environment) {
      throw new Error(
        `ortam uyuşmazlığı (platform hatası): /connect=${environment} · token yanıtı=${install.environment}`,
      );
    }
    installStore.save({ ...install, environment });
    console.log(`✓ kuruldu: tenant=${install.tenantId} env=${environment} scopes=${install.scopes.join(',')}`);

    // Post-install sağlık: SDK Callback API istemcisiyle bir okuma dene (etkileşim yalnız id taşır → veri buradan).
    const client = new RestomenumClient(
      restomenumBase
        ? { apiKey: install.apiKey, baseUrl: restomenumBase }
        : { apiKey: install.apiKey, environment },
    );
    client.packets.open()
      .then((packets) => console.log(`açık paket: ${Array.isArray(packets) ? packets.length : 0}`))
      .catch(() => {}); // sağlık kontrolü best-effort — kurulumu bozmasın

    sendHtml(res, 200, '<h2>Kurulum tamam ✓</h2><p>Bu pencereyi kapatabilirsin.</p>');
  };
}
