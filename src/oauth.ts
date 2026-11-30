// OAuth Connect token exchange — tek-kullanımlık code → kalıcı kurulum credential'ı.
// client_secret YALNIZ sunucuda kullanılır; tarayıcıya/iframe'e asla gönderme.
import { OAuthError } from './errors.js';
import { normalizeEnvironment, resolveBaseUrl } from './config.js';
import type { Environment } from './config.js';
import type { Scope } from './catalog.js';

export interface InstallCredentials {
  tenantId: string;
  pluginId?: string;
  version?: string;
  /** OAuth token tipi (bilgilendirici; entegrasyon mantığı buna bağlı değildir). */
  tokenType?: string;
  /** Callback API çağrılarında: Authorization: Bearer <apiKey>. */
  apiKey: string;
  /** Webhook + action imza doğrulaması + session token. */
  webhookSecret: string;
  /** Kurulumda gerçekten verilen yetkiler. */
  scopes: Scope[];
  /**
   * Kurulumun ortamı. **Credential'ı tenant + ORTAM başına sakla:** yalnız `tenantId` ile
   * anahtarlarsan ikinci ortamın kurulumu birincinin üzerine yazar.
   *
   * Yanıtta **koşulsuz** gelir (`oauthService` alanı her zaman yazar; proje değişkeni yoksa bile
   * `production`'a düşer ve loglar) → bu yüzden **zorunlu**. Değer, imzalı webhook gövdelerindeki
   * `environment` ile **aynı kaynaktan** gelir, yani credential'daki ortam sonradan gelen
   * webhook'larla sapamaz; saparsa bu bir **platform hatasıdır**, entegrasyon hatası değil.
   *
   * ⚠️ Alan beklenmedik şekilde gelmezse (eski bir platform sürümü) SDK **varsayılana düşürmez**:
   * isteğin fiilen gittiği ortamı kullanır — `ExchangeOptions.environment`, o da yoksa
   * `resolveBaseUrl`'ün varsayılanı olan `sandbox`. Tek boşluk: özel `baseUrl` ile çağırıp
   * `environment` vermediysen bu çıkarım yanlış olabilir → o kullanımda `environment`'ı da ver.
   */
  environment: Environment;
}

export interface ExchangeOptions {
  /**
   * Kurulumun ortamı — **`/connect`'e gelen `environment` query parametresinden** ver.
   * Token takası ortamın KÖKÜNE gitmelidir; sabit bir ortama gömersen production kurulumunda
   * istek yanlış API köküne gider. Verilmezse `sandbox` varsayılır.
   */
  environment?: Environment;
  baseUrl?: string;
  /** Test/SSR için özel fetch. Varsayılan: global fetch. */
  fetchImpl?: typeof fetch;
}

/**
 * Connect dönüşündeki code'u credential'a çevirir.
 *
 * @param params.clientId Eklentinin **pluginId**'si (portal UUID) — portal eklenti detayında
 *   `client_id` olarak gösterilir. **Slug DEĞİLDİR**; slug gönderilirse token ucu
 *   `401 invalid_client` (→ {@link OAuthError}) döner.
 * @param options.environment `/connect`'in `environment` query parametresi — kökü bu belirler.
 *
 * @example
 * // /connect?code=…&environment=production&state=…
 * const cred = await exchangeCode(
 *   { code, clientId, clientSecret },
 *   { environment },              // ← sabit ortam GÖMME; gelen değeri geçir
 * );
 *
 * Hata: RFC 6749 (HTTP 4xx + {error, error_description}) → OAuthError fırlatır.
 */
export async function exchangeCode(
  params: { code: string; clientId: string; clientSecret: string },
  options: ExchangeOptions = {},
): Promise<InstallCredentials> {
  const base = resolveBaseUrl(options);
  const doFetch = options.fetchImpl ?? fetch;
  const res = await doFetch(`${base}/plugin-api/oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      code: params.code,
      client_id: params.clientId,
      client_secret: params.clientSecret,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || body.success === false) {
    const message = String(body.error_description ?? body.error ?? body.message ?? `token_exchange_failed_${res.status}`);
    throw new OAuthError(message, typeof body.error === 'string' ? body.error : undefined, res.status);
  }
  // ⚠️ SÖZLEŞME (koddan teyitli): BAŞARI yanıtı **DAİMA zarflıdır** — credential alanları `data`
  // içindedir, kökte DEĞİL. HATA yanıtı ise RFC 6749 §5.2 gereği `error`/`error_description`'ı
  // KÖKTE döner (`{success:false,message}` geri-uyum aynasıyla birlikte) — yukarıdaki hata dalı
  // bu yüzden kökten okur. Aşağıdaki `?? body` geriye uyum için zararsız bir savunmadır; başarı
  // yolunda ikinci dala hiçbir zaman düşmez.
  const d = ((body.data ?? body) as Record<string, unknown>) ?? {};
  return {
    tenantId: String(d.tenantId ?? ''),
    pluginId: typeof d.pluginId === 'string' ? d.pluginId : undefined,
    version: typeof d.version === 'string' ? d.version : undefined,
    tokenType: typeof d.tokenType === 'string' ? d.tokenType : undefined,
    apiKey: String(d.apiKey ?? ''),
    webhookSecret: String(d.webhookSecret ?? ''),
    scopes: Array.isArray(d.scopes) ? (d.scopes as Scope[]) : [],
    // Yanıttaki değer otoriterdir; yoksa körlemesine `sandbox` demek yerine isteğin FİİLEN gittiği
    // ortamı kullan (yanlış ortama credential yazmak bu sistemde en pahalı sessiz hatadır).
    environment:
      typeof d.environment === 'string'
        ? normalizeEnvironment(d.environment)
        : (options.environment ?? 'sandbox'),
  };
}
