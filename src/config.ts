// Restomenum plugin API kökleri + sabitler.

/** Ortam başına Callback/OAuth API kökü. */
export const BASES = {
  sandbox: 'https://sandbox.plugins.restomenum.app',
  production: 'https://plugins.restomenum.app',
} as const;

export type Environment = keyof typeof BASES;

/**
 * Panel origin'leri — Custom UI iframe'ini çerçeveleyen (embed eden) Restomenum panelinin
 * **TAM (sabit) origin'leri**. `postMessage` hedefi olarak doğrudan kullanılabilir.
 *
 * ⚠️ Bu liste JOKER İÇEREMEZ: `postMessage(msg, targetOrigin)` yalnız tam origin (ya da `"*"`)
 * kabul eder — `"https://localhost:*"` verilirse **SyntaxError** atar. Offline/yerel panelin
 * değişken portu için {@link isPanelOrigin} + {@link readPanelOrigin} kullanın.
 */
export const PANEL_ORIGINS = ['https://app.restomenum.com', 'https://test-restomenu.web.app'] as const;

/**
 * CSP `frame-ancestors` için izinli kaynaklar — **joker İÇEREBİLİR** (CSP port jokerini destekler).
 * Sabit panel origin'lerine ek olarak **offline/yerel panel** (indirilip localhost'ta çalışan app)
 * kaynaklarını da kapsar; yerel sunucular değişken port kullanır (Vite 5173, CRA 3000, +1…).
 *
 * Custom UI sayfanın HTTP yanıtında:
 * `Content-Security-Policy: frame-ancestors <bu listenin tamamı>`
 * (header yok / `'*'` / `'none'` / panel origin'i eksik → sürüm onayı reddedilir.)
 */
export const PANEL_FRAME_ANCESTORS = [
  ...PANEL_ORIGINS,
  // Yerel panel http VEYA https servis edebilir (Vite/CRA varsayılanı düz http'dir).
  // http YALNIZ loopback (localhost/127.0.0.1) için — uzak bir host'a asla http izni verme.
  'http://localhost:*',
  'https://localhost:*',
  'http://127.0.0.1:*',
  'https://127.0.0.1:*',
] as const;

/** `frame-ancestors` direktifinin hazır değeri. */
export const PANEL_FRAME_ANCESTORS_CSP = `frame-ancestors ${PANEL_FRAME_ANCESTORS.join(' ')}`;

/**
 * Yerel panel origin deseni — http|https + localhost|127.0.0.1 + herhangi bir port.
 * `http` bilinçlidir: yerel panel çoğunlukla düz http servis eder (Vite 5173, CRA 3000) ve tarayıcılar
 * loopback'i zaten "potansiyel olarak güvenilir" sayar (secure context) → postMessage/App Bridge çalışır.
 * ⚠️ http YALNIZ loopback için geçerlidir; uzak host'lar bu desene UYMAZ (sabit origin'ler https).
 */
const LOCAL_PANEL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/**
 * Verilen origin geçerli bir panel origin'i mi? Sabit prod/DEV origin'leri **veya** yerel panel
 * (`https://localhost:<port>` / `https://127.0.0.1:<port>`) kabul edilir.
 *
 * Kullanım: (1) gelen `event.origin`'i doğrula, (2) URL'den okunan panel origin'ini doğrula.
 * Liste `includes()` ile karşılaştırma yerine BUNU kullanın — yerel panelin portu önceden bilinemez.
 */
export function isPanelOrigin(origin: unknown): boolean {
  if (typeof origin !== 'string' || !origin) return false;
  if ((PANEL_ORIGINS as readonly string[]).includes(origin)) return true;
  return LOCAL_PANEL_ORIGIN_RE.test(origin);
}

/**
 * Panelin kendi origin'ini iframe URL'ine koyduğu `panelOrigin` parametresini okur ve **doğrular**.
 * (Sektör deseni: Atlassian Connect `xdm_e`, Shopify App Bridge `host`.)
 *
 * Üst pencerenin origin'i `document.referrer`'dan ÖĞRENİLEMEZ (iframe `no-referrer` ile yüklenir),
 * bu yüzden değişken portlu yerel panelde hedef ancak böyle bilinebilir.
 *
 * 🔒 Dönen değer {@link isPanelOrigin}'den GEÇMİŞTİR. Doğrulamadan kullanmayın: kötü niyetli bir
 * çerçeveleyici `?panelOrigin=https://evil.com` verip session token'ı kendine yönlendirebilir.
 *
 * @param search `location.search` (veya tam URL). Verilmezse tarayıcıda `location.search`.
 * @returns Doğrulanmış origin, yoksa/geçersizse `null` → sabit {@link PANEL_ORIGINS}'e düş.
 *
 * @example
 * const panelOrigin = readPanelOrigin() ?? PANEL_ORIGINS[0];
 * window.parent.postMessage({ type: 'ready' }, panelOrigin);
 */
export function readPanelOrigin(search?: string): string | null {
  // DOM lib'ine bağlanmadan tarayıcı ortamını yokla (SDK Node hedefli derlenir).
  const g = globalThis as { location?: { search?: string } };
  const qs = search ?? g.location?.search ?? '';
  const idx = qs.indexOf('?');
  const params = new URLSearchParams(idx >= 0 ? qs.slice(idx) : qs);
  const raw = params.get('panelOrigin');
  if (!raw) return null;
  // Sondaki '/' toleransı — origin karşılaştırması tam eşleşme ister.
  const normalized = raw.replace(/\/+$/, '');
  return isPanelOrigin(normalized) ? normalized : null;
}

/** Webhook/action imza replay penceresi (saniye) — ±5 dk. */
export const SIGNATURE_TOLERANCE_SEC = 300;

/**
 * Gövdeden/claim'den gelen `environment` değerini kanonik {@link Environment}'a indirger.
 * Eksik/tanınmayan değer → `"sandbox"` (güvenli varsayılan: prod kaynaklarına yanlışlıkla gitmez).
 * İmzalı gövdelerde ve session token'da alan HER ZAMAN gelir; bu yalnız savunma amaçlıdır.
 */
export function normalizeEnvironment(value: unknown): Environment {
  return value === 'production' ? 'production' : 'sandbox';
}

/** Verilen ortam ya da açık baseUrl'den kanonik kökü çözer. */
export function resolveBaseUrl(opts: { environment?: Environment; baseUrl?: string }): string {
  if (opts.baseUrl) return opts.baseUrl.replace(/\/+$/, '');
  return BASES[opts.environment ?? 'sandbox'];
}
