// GET /ui — Custom UI iframe sayfası (statik HTML). Restomenum panelinde iframe olarak açılır.
// Manifest'te page customUiOrigin = bu sunucunun public origin'i + path /ui olmalı (nav/page ile bağlanır).
// App Bridge (inline, minimal) iki action örneği gösterir:
//   • getSessionToken → kısa-ömürlü JWT alır → backend'inin /api/me'sine Authorization: Bearer ile taşır
//     (orada SDK verifySessionToken doğrular).
//   • openUrl        → dış bir adrese gitmenin TEK yolu (window.open / <a target="_blank"> sandbox'ta çalışmaz).
// NOT: imza/kripto yok burada — token yalnız taşınır; doğrulama BACKEND'de (sessionRoute → SDK).
import { sendHtml } from '../lib/http.mjs';

// Panel origin'leri — Custom UI iframe'ini çerçeveleyen Restomenum paneli SABİT origin'lerden VEYA
// offline/yerel kurulumda localhost/127.0.0.1'den (DEĞİŞKEN port) açılır. İkisi de zorunlu:
// (1) CSP frame-ancestors (onayda otomatik denetlenir) — CSP port JOKERİNİ destekler,
// (2) App Bridge postMessage pinleme + gelen event.origin doğrulaması (aşağıdaki inline script)
//     — postMessage hedefi joker KABUL ETMEZ, bu yüzden yerel panelde ?panelOrigin= kullanılır.
// SDK karşılıkları (>=1.16): PANEL_FRAME_ANCESTORS_CSP / isPanelOrigin / readPanelOrigin — yayınlanınca
// buradaki yerel tanımlar onlarla değiştirilebilir.
const PANEL_ORIGINS = ['https://app.restomenum.com', 'https://test-restomenu.web.app'];
// Yerel panel düz http servis edebilir (Vite 5173 varsayılanı) → http+https, YALNIZ loopback için.
const PANEL_FRAME_ANCESTORS_CSP =
  'frame-ancestors ' + PANEL_ORIGINS.concat([
    'http://localhost:*', 'https://localhost:*',
    'http://127.0.0.1:*', 'https://127.0.0.1:*',
  ]).join(' ');

// openUrl demosunun hedefi — mutlak http(s) olmalı (relative/javascript:/data: reddedilir).
const DEMO_EXTERNAL_URL = 'https://dev.restomenum.com/docs/open-url';

export function makeUiRoute() {
  return function uiRoute(_req, res) {
    // Anti-clickjacking: yalnız panel çerçeveleyebilir — header yok / '*' / 'none' → sürüm onayı reddedilir.
    return sendHtml(res, 200, UI_HTML, {
      'content-security-policy': PANEL_FRAME_ANCESTORS_CSP,
    });
  };
}

const UI_HTML = `<!DOCTYPE html>
<html lang="tr"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Örnek Eklenti — Custom UI</title>
<style>
  body { margin:0; padding:24px; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    background:#f4f5f7; color:#18181b; line-height:1.5; }
  .card { max-width:520px; margin:0 auto; background:#fff; border:1px solid #e4e4e7; border-radius:16px; padding:22px 24px;
    box-shadow:0 8px 28px rgba(0,0,0,.06); }
  h1 { margin:0 0 4px; font-size:17px; }
  p.muted { margin:0 0 18px; font-size:13px; color:#71717a; }
  .row { display:flex; justify-content:space-between; padding:9px 0; border-bottom:1px solid #f1f1f4; font-size:14px; }
  .row b { color:#52525b; font-weight:600; } .row span { font-family:ui-monospace,Menlo,monospace; }
  #status { margin-top:16px; font-size:13px; color:#71717a; }
  .err { color:#dc2626; } .ok { color:#16a34a; }
  button { margin-top:16px; padding:9px 14px; font:inherit; font-size:13px; font-weight:600; color:#fff;
    background:#18181b; border:0; border-radius:10px; cursor:pointer; }
  button:disabled { opacity:.5; cursor:default; }
  #openStatus { margin-top:8px; font-size:12px; color:#71717a; }
</style></head>
<body>
  <div class="card">
    <h1>Örnek Eklenti · Custom UI</h1>
    <p class="muted">App Bridge session token → backend /api/me (SDK verifySessionToken ile doğrulanır).</p>
    <div id="out" style="display:none">
      <div class="row"><b>tenantId</b><span id="tenantId">—</span></div>
      <div class="row"><b>userId (sub)</b><span id="userId">—</span></div>
      <div class="row"><b>role</b><span id="role">—</span></div>
    </div>
    <div id="status">Yükleniyor…</div>
    <!-- Dış link: window.open / <a target="_blank"> iframe sandbox'ında ÇALIŞMAZ → App Bridge openUrl -->
    <button id="openBtn" type="button">Dış sayfayı aç (openUrl)</button>
    <div id="openStatus"></div>
  </div>
<script>
/* ── minimal App Bridge (inline) — panel iframe ile postMessage protokolü ── */
/* Panel origin'i: sabit origin'ler VEYA offline/yerel kurulumda localhost (DEĞİŞKEN port).
   postMessage hedefi wildcard '*' KABUL ETMEZ; gelen origin DESENLE doğrulanır (düz liste
   karşılaştırması yerel paneli reddeder). Yerel hedef ?panelOrigin= parametresinden okunur ve
   doğrulanır — doğrulamadan kullanılırsa kötü niyetli çerçeveleyici session token'ı çalar. */
var PANEL_ORIGINS = ['https://app.restomenum.com', 'https://test-restomenu.web.app'];
var LOCAL_PANEL = /^https?:\\/\\/(localhost|127\\.0\\.0\\.1)(:\\d{1,5})?$/;
function isPanelOrigin(o) { return PANEL_ORIGINS.indexOf(o) >= 0 || LOCAL_PANEL.test(o); }
var rawPanelOrigin = new URLSearchParams(location.search).get('panelOrigin');
var panelOrigin = rawPanelOrigin && isPanelOrigin(rawPanelOrigin) ? rawPanelOrigin : null;
var BRIDGE_TIMEOUT_MS = 15000;   // kullanıcı etkileşimi BEKLEMEYEN action'lar için
var pending = {}, seq = 0;
window.addEventListener('message', function (e) {
  if (!isPanelOrigin(e.origin)) return;              // gelen origin DESENLE doğrula
  if (!panelOrigin) panelOrigin = e.origin;          // öğrenilen origin'i pinle
  var m = e.data; if (!m || m.type !== 'restomenum-bridge-response') return;
  var r = pending[m.requestId]; if (r) { delete pending[m.requestId]; r(m.result); }
});
/* timeoutMs verilmezse SÜRESİZ bekler — openUrl gibi kullanıcı onayı bekleyen action'larda şart. */
function call(action, params, timeoutMs) {
  return new Promise(function (resolve) {
    var id = Date.now() + '-' + (seq++);
    pending[id] = resolve;
    var msg = { type: 'restomenum-bridge', requestId: id, action: action, params: params || {} };
    /* Hedef origin PİNLİ (wildcard '*' YASAK). Üst pencerenin origin'i document.referrer'dan
       öğrenilemez — iframe referrerPolicy="no-referrer" ile yüklenir → referrer boştur.
       Doğrulanmış panelOrigin varsa (yerel panel ?panelOrigin= ya da öğrenilen origin) ona pinlenir;
       yoksa sabit listedeki her origin'e gönderilir — targetOrigin eşleşmeyen gönderim tarayıcı
       tarafından TESLİM EDİLMEZ, yalnız gerçek panel alır. */
    if (panelOrigin) window.parent.postMessage(msg, panelOrigin);
    else for (var i = 0; i < PANEL_ORIGINS.length; i++) window.parent.postMessage(msg, PANEL_ORIGINS[i]);
    if (timeoutMs) setTimeout(function () {
      if (pending[id]) { delete pending[id]; resolve({ success: false, message: 'timeout' }); }
    }, timeoutMs);
  });
}
var statusEl = document.getElementById('status');
(async function () {
  var t = await call('getSessionToken', {}, BRIDGE_TIMEOUT_MS);   // App Bridge → kısa-ömürlü JWT
  var jwt = t && t.data && t.data.token;
  if (!jwt) { statusEl.className = 'err'; statusEl.textContent = 'Oturum alınamadı (panel dışında mı açıldı?)'; return; }
  var r = await fetch('/api/me', { headers: { authorization: 'Bearer ' + jwt } });   // backend doğrular (SDK)
  var j = await r.json();
  if (!r.ok) { statusEl.className = 'err'; statusEl.textContent = 'Doğrulama başarısız: ' + (j.reason || j.error || r.status); return; }
  document.getElementById('tenantId').textContent = j.tenantId;
  document.getElementById('userId').textContent = j.userId;
  document.getElementById('role').textContent = j.role;
  document.getElementById('out').style.display = '';
  statusEl.className = 'ok'; statusEl.textContent = '✓ Session token doğrulandı (backend)';
})();

/* ── openUrl: iframe'den dış adrese gitmenin TEK yolu ──
   window.open ve <a target="_blank"> sandbox'ta allow-popups olmadığı için çalışmaz.
   Panel, açmadan önce kullanıcıya hedef adresi gösteren bir onay dialogu çıkarır → çağrı o
   cevaplanana kadar bekler; bu yüzden TIMEOUT VERİLMEZ. Çağrıyı daima bir kullanıcı jestine
   (buton tıklaması) bağla — sayfa açılışında otomatik çağırma. */
var openBtn = document.getElementById('openBtn'), openStatusEl = document.getElementById('openStatus');
var EXTERNAL_URL = '${DEMO_EXTERNAL_URL}';   // mutlak http(s), en fazla 2048 karakter
openBtn.addEventListener('click', async function () {
  openBtn.disabled = true;
  openStatusEl.className = ''; openStatusEl.textContent = 'Onay bekleniyor…';
  var r = await call('openUrl', { url: EXTERNAL_URL });          // ← timeout YOK (kullanıcı onayı)
  openBtn.disabled = false;
  if (!r || !r.success) {                                        // 'openUrlDenied' = URL doğrulamayı geçemedi
    openStatusEl.className = 'err';
    openStatusEl.textContent = 'Açılamadı: ' + ((r && r.message) || 'bilinmeyen hata');
    return;
  }
  // opened:false = kullanıcı iptal etti → hata DEĞİL, sessizce geç.
  openStatusEl.className = r.data && r.data.opened ? 'ok' : '';
  openStatusEl.textContent = r.data && r.data.opened ? '✓ Sayfa açıldı' : 'Kullanıcı iptal etti';
});
</script>
</body></html>`;
