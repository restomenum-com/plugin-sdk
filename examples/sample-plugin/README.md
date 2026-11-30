# Restomenum — Örnek Eklenti (starter)

Çalışan eklenti iskeleti — protokol işini **resmi [`@restomenum/plugin-sdk`](https://www.npmjs.com/package/@restomenum/plugin-sdk)**
yapar (webhook imza doğrulama, OAuth token exchange, Callback API istemcisi, event/scope katalogu, modeller).
Uçtan uca akışı gösterir: **Connect → token exchange → webhook (imza doğrulama) → senkron aksiyon**.
Profesyonel katmanlı yapı (routes / lib / store) — klonla, referans al, kendi eklentine başla.

> Öğretici amaçlıdır. Üretimde: credential'ları gerçek DB'de sakla, ağır işi kuyruğa al, idempotency'i
> kalıcı + TTL'li tut, hata/retry yönetimi ekle. Güvenlik-kritik protokol (imza/OAuth) **SDK'da** — kendin yazma.

## Gereksinim
- Node **20+** (`--env-file` ve global `fetch` için)
- `npm install` (tek bağımlılık: `@restomenum/plugin-sdk`)
- Portal'da bir eklenti + **Client Secret** (portal → eklenti → "Client Secret üret")
- Yerelde test için bir **https tünel** (ngrok / cloudflared) — Restomenum webhook'ları https ister ve
  `webhookUrl`/`connectUrl` manifest'te **aynı registered domain** olmalı.

## Hızlı başlangıç
```bash
npm install                   # @restomenum/plugin-sdk
cp .env.example .env          # CLIENT_ID, CLIENT_SECRET, PUBLIC_URL doldur
cloudflared tunnel --url http://localhost:3000   # → https://....trycloudflare.com  (PUBLIC_URL'e yaz)
npm start                     # = node --env-file=.env src/index.mjs
```
Sonra eklentini bir **test mağazasına kur** (portal → Test Mağazaları). Kurulumda Restomenum tarayıcıyı
senin `connectUrl`'ine (`/connect`) `?code=&state=` ile yönlendirir; sunucu code'u credential'a çevirir.

## Proje yapısı
Protokol primitifleri **SDK'dan** gelir (imza, OAuth exchange, Callback API, envelope/model). Bu repo yalnız
**uygulamaya özel glue**'yu tutar: ince router, route handler'ları, http I/O, CSRF state, depo.
```
src/
├── index.mjs              # entry — bootstrap (config + DI + server başlat)
├── config.mjs            # ortam değişkenleri (tek kaynak; base = SDK BASES)
├── server.mjs            # ince router (isteği route'a yönlendirir)
├── routes/               # her endpoint ayrı dosya (ince handler — SDK'yı çağırır)
│   ├── connectRoute.mjs  # SDK exchangeCode + RestomenumClient
│   ├── webhookRoute.mjs  # SDK verifyAndParseWebhook → events/ dispatcher
│   ├── actionRoute.mjs   # SDK verifyWebhookSignature + actionResponse; type:"hook" ise gate'e (hooks/) devreder
│   ├── capabilityRoute.mjs # POST /capability — sağlayıcı ucu (4 yetenek: messaging/notify/invoice/fiscal.de):
│   │                       #   SDK verifyAndParseCapability + requestId dedupe + capabilityResponse
│   │                       #   fiscal.de: fiscalResponse ile mali blok (jenerik capabilityResponse onu düşürür)
│   ├── sessionRoute.mjs  # GET /api/me — SDK verifySessionToken (iframe session token)
│   └── uiRoute.mjs       # GET /ui — Custom UI iframe sayfası (App Bridge → /api/me)
├── events/               # HER EVENT için bir handler dosyası (kullanım örneği) — 47 event
│   ├── index.mjs         # dispatcher: event tipi → handler (webhookRoute kullanır)
│   ├── lifecycle/        # app.installed/uninstalled · subscription.* · delivery.* · customer.redact (abonelik gerekmez)
│   ├── packets/          # packetCreated.mjs · packetClosed.mjs
│   ├── purchases/        # purchaseGranted.mjs (IAP — erişim aç)
│   ├── messaging/        # messagingMessageStatus.mjs (DLR — yalnız istek sahibine hedefli)
│   ├── invoices/         # invoiceStatus.mjs (fatura durumu — issued→paid ileri; void/failed terminal)
│   ├── tables/ · products/ · categories/ · customers/ · users/ · paymentMethods/ · ingredients/
├── hooks/                # GATE (before-hook) handler'ları — akışı durduran senkron kapı ({ decision })
│   ├── index.mjs         # dispatcher: hook event → handler (actionRoute type:"hook" ise buraya verir)
│   ├── tableClose.mjs    # table.close → allow + receiptExtras (TSE mali blok; tse.* sahiplenilmiş)
│   └── packetClose.mjs   # packet.close → tenant-genel gate + receiptExtras (loyalty.* serbest namespace)
├── api/                  # HER Callback API ucu için bir örnek fonksiyon
│   ├── index.mjs         # barrel: api.packets.getPacket(client, id) … (SDK client yapısını aynalar)
│   ├── lines/            # saleLines: addLines · setLineQuantity (iki adımlı azaltma) · removeLines — paket = masa
│   │                     #   lineOperation (işlem durumu: hesap kimliği + onaylı sürüm + kalan adımlar) · lineErrors
│   │                     #   (hata çevirisi) · lineTransport (istek + sınırlı tekrar) · pendingReplay (eski biçim tekrar)
│   ├── purchases/        # createPurchase · getPurchase · listPurchases (IAP)
│   ├── messaging/        # sendMessage (tüketici) · reportStatus (sağlayıcı DLR raporu)
│   ├── notify/           # notifyStaff (tüketici — capabilities.invoke('notify.staff'); fire-and-forget)
│   ├── invoice/          # issueInvoice (tüketici — invoice.issue) · reportInvoiceStatus (sağlayıcı async durum)
│   ├── fiscal/           # signReceipt (tüketici — fiscal.de; DE/TSE fiş imzalama, SENKRON, ausfall ≠ hata)
│   │                     #   MALİ BLOK YANITTA gelir (receiptExtras) → kiosk fişini kapanış gate'siz basar
│   ├── packets/ · tables/ · products/ · categories/ · customers/ · users/ · paymentMethods/ · ingredients/
├── lib/                  # uygulama I/O yardımcıları (SDK kapsamı dışı)
│   ├── http.mjs          # readRawBody / sendJson / sendHtml
│   ├── readPayload.mjs   # olay gövdesini SDK eşleyicisiyle çözer; bozuk gövde kayda yazılır, işlenmez
│   ├── state.mjs         # OAuth Connect CSRF state (stub — üretimde gerçek depo)
│   └── lineChanges.mjs   # data.lineChanges referans işleyicisi (table+packet ORTAK; 5 kural)
└── store/                # repository (demo: bellek; gerçek: DB)
    ├── InstallStore.mjs  # SDK InstallCredentials saklar (tenantId → credential)
    ├── SeenEventStore.mjs
    ├── SaleSequenceStore.mjs # satış sırası defteri: (tenantId, sequenceScope) → { sequence, terminal }
    └── SentMessageStore.mjs # sağlayıcı requestId dedupe deposu (idempotent capability yanıtı)
```

## SDK kullanımı (bu sample'da)
| SDK sembolü | Nerede | İş |
|----|----|----|
| `exchangeCode()` | connectRoute | tek-kullanımlık code → `InstallCredentials` |
| `RestomenumClient` | connectRoute | Callback API (`client.packets.open()` …) |
| `verifyAndParseWebhook()` | webhookRoute | parse + tenant secret + HMAC doğrula → envelope \| null |
| `sequenceVerdict()` / `advanceSequenceCursor()` | webhookRoute | satış sırası: bayat (geç gelen eski) snapshot'ı ele — `(tenantId, sequenceScope)` defteri |
| `minorToDecimal()` / `sumLineAmounts()` / `vatBreakdown()` | tableUpdated · tableClose | `amounts` (tamsayı minor unit) okuma + KDV kırılımı |
| `isKnownLineChangeOp()` | lib/lineChanges | satır deltası (`data.lineChanges`) — bilinmeyen `op` atlanır, tam durumdan yakınsanır |
| `verifyWebhookSignature()` | actionRoute | action aynı imza şemasını doğrular |
| `actionResponse()` | actionRoute | `{ success, message, level, display }` kurar |
| `gateResponse()` / `receiptExtra()` | hooks/tableClose · packetClose | gate kararı `{ decision }` + fişe ek alanlar (`receiptExtras`) kurar |
| `verifyAndParseCapability()` / `capabilityResponse()` | capabilityRoute | sağlayıcı ucu: imzalı `type:"capability"` isteğini doğrula/parse et + yanıt kur |
| `verifySessionToken()` | sessionRoute | iframe App Bridge session token doğrula → `{ tenantId, sub(userId), role }` |
| `BASES` | config | sandbox/production kökü |

Kurulum: `npm i @restomenum/plugin-sdk` · Dokümanlar: https://dev.restomenum.com/docs

## Kullanım örnekleri — her event + her API ucu (`events/` + `api/`)
Referans olması için **her webhook event'i** ve **her Callback API ucu** ayrı bir dosyada örneklenir
(tek dosya = tek iş). Gövde/alan adları gerçek payload'lardan; ihtiyacın olanı kopyala-uyarla.

- **`src/events/<kaynak>/<event>.mjs`** — bir webhook event'inin handler'ı (`on<Event>(envelope, ctx)`).
  Gerçek `envelope.data` alanlarını işler; istersen `ctx.client` (Callback API) ile zenginleştirir.
  `src/events/index.mjs` dispatcher'ı tipe göre çağırır; **webhookRoute** doğrulanmış her event'i buraya yönlendirir.
  Yeni event'e abone olmak: manifest `events[]`'e ekle + ilgili handler'ı doldur.
- **`src/api/<kaynak>/<fn>.mjs`** — bir Callback API ucunun örnek çağrısı (`<fn>(client, …)`).
  SDK `RestomenumClient` ile çağırır, gerçek yanıtı işler (write uçlarında gövde docs'tan).
  `src/api/index.mjs` hepsini gruplar: `api.packets.getPacket(client, packetId)`, `api.customers.listCustomers(client)` …

```js
// Event handler (webhookRoute → dispatcher otomatik çağırır)
export async function onPacketCreated(envelope, ctx) {
  const data = envelope.data;             // { packetId, total, orders[], customer?(PII) … }
  // (opsiyonel) dolu paketi Callback API'den çek: await ctx.client?.packets.get(data.packetId)
}

// API çağrısı örneği
import { api } from './src/api/index.mjs';
const client = new RestomenumClient({ apiKey, baseUrl });
const packet = await api.packets.getPacket(client, packetId);

// Satır işlemleri — paket ve masa aynı fonksiyon ('packet' | 'table'):
await api.lines.addLines(client, 'table', tableId, [{ product: productId, quantity: 3 }]);
await api.lines.setLineQuantity(client, 'table', tableId, lineId, 3, 0.5); // 3 → 1 → 0.5 (iki çağrı); 3 = hesaptaki adet
await api.lines.removeLines(client, 'table', tableId, [lineId]);
// Her çağrı: güncel revision'ı okur (expectedRevision + expectedUuid), yeni idempotencyKey üretir, sonucu belirsiz
// hatada (ağ, zaman aşımı, 5xx) AYNI anahtarla tekrar dener. 409 revision_conflict'te YALNIZ henüz hiçbir adım
// onaylanmamışsa bir kez yeniden okuyup YENİ anahtarla dener (setLineQuantity'de satır adedi hâlâ beklenen değerse). Hatalar LineOperationError.reason ile döner: closed (404 — hesap açılmaz) · forbidden (403) ·
// conflict · keyReused · notEditable (satırı çıkarıp yeniden ekle) · invalid (adet/içerik kuralı) · rateLimited · quota (kota doldu — beklemek çözmez) ·
// unreachable (sonuç belirsiz — api.lines.retryPending(client, kind, err) yanıtı belirsiz isteği AYNI gövde + AYNI
// anahtarla yineler, sonra KALAN adımları da yürütür: 3 → 0.5'te ilk yanıt kaybolsa da 0.5'e ulaşılır) · rejected.
// Çok adımlı işlemin korumaları (hepsi reason 'conflict' ile DURUR — ekranı yenile, adedi kontrol et; onaylanmış
// ilk adım otomatik geri ALINMAZ, çünkü geri alma başkasının değişikliğini de bozabilir):
//   • Hesap kimliği: her adım ilk okunan kimliği (expectedUuid) gönderir; masa arada kapanıp yeniden açılırsa
//     kalan adım yeni hesaba gönderilmez.
//   • Başkasının değişikliği ezilmez: her adımdan önce satırın beklenen adette olduğu denetlenir (ilk adımda verdiğin
//     `current`, sonra bir önceki adımın adedi). İlk adım onaylandıktan sonra hesabın sürümü değiştiyse (başka bir
//     satır değişse bile) ya da sonraki adım 409 revision_conflict alırsa kalan adım gönderilmez.
// İlerleme yalnız BELLEKTEDİR — süreç kapanırsa kaybolur. Örnek işlem durumunu dışa aktarmaz ve geri yüklemez;
// süreçler arası kurtarma bu örnekte YOK (gerekirse kendin ekle: hesap kimliği, onaylı sürüm, sıradaki adım, bekleyen gövde).
// Aynı hata için eşzamanlı ikinci retryPending TypeError alır (çift yazım yok).
// Eski biçim hata (kendin `new LineOperationError('unreachable', …, cause, { method, body })` kurduysan, `operation`
// alanı yok): retryPending yalnız o TEK isteği aynı gövde + aynı anahtarla yineler — metot addLines /
// setLineQuantity / removeLines, gövdede 1–128 karakterlik idempotencyKey olmalı (değilse TypeError, istek gitmez).
// O biçimde hedef ve kalan adım bilgisi bulunmadığından ardından başka adım yürütülmez.
```

### Eklentiler-arası yetenekler (capability) — tüketici + sağlayıcı
Üç yetenek de **hem tüketici hem sağlayıcı** tarafıyla örneklenir (gerçek eklenti genelde yalnız birini yapar):

- **Tüketici** (`api/`): `api.messaging.sendMessage` (serbest metin) · `api.messaging.sendTemplate`
  (**platform şablon sözlüğü** — taşınabilir) · `api.notify.notifyStaff` · `api.invoice.issueInvoice`.
  notify/invoice jenerik `client.capabilities.invoke('<id>', input)` kullanır (id'den girdi/sonuç tipi türer);
  hata kodları `CAPABILITY_ERRORS` + `capabilityErrorCode('<id>', …)` ile tip-güvenli (`noProvider` 424, `providerChanged` 409…).
- **Sağlayıcı** (`routes/capabilityRoute.mjs`): tek uç, `request.capability` ile ayrılır — `verifyAndParseCapability`
  ile imza doğrula, `requestId` ile **DEDUPE** et (aynı requestId → işi yineleme, önceki yanıtı dön),
  `capabilityResponse<Status>` dön (messaging→`accepted`, notify→`sent`, invoice→`issued`).
- **Async durum** (`api/`): `api.messaging.reportStatus` (DLR) · `api.invoice.reportInvoiceStatus` (issued→paid/void/failed).
  `notify.staff` fire-and-forget'tir (asenkron durum yok).
- **Şablon sözlüğü** (`messaging.send`): WhatsApp gibi kanallar işletme-başlatımlı mesajda **onaylı şablon**
  ister. `template.id`'yi **platform sözlüğünden** seç (`MESSAGE_TEMPLATES`) — sağlayıcıya özgü id kullanırsan
  tenant sağlayıcı değiştirdiğinde `invalid_template` ile kırılırsın. `template.language` (BCP-47) ver:
  şablonlar kanal tarafında **dil bazında** onaylanır. Sağlayıcı, karşıladığı id'leri manifest'te beyan eder
  (`provides[{ capability:"messaging.send", templates:[…] }]`) ve gelen isteği `messageTemplateFields(id)` ile
  doğrular (`capabilityRoute.mjs` → `checkTemplate`). Relay kuralı: sağlayıcı şablon beyan ettiyse, beyanında olmayan sözlük id'si 400 `plugin.messaging.templateUnsupported` alır; sağlayıcı çağrılmaz.
  Beyan yoksa ya da id sözlük dışıysa istek geçer. Relay `params` alanlarını şablona göre denetlemez.

## Test — tüm event'ler + API'ler
İki araç sample'a dahil:

**`npm run test:events`** — kurulum/mağaza **GEREKMEZ**. 50 fixture'ın gerçek payload'ını (`test/fixtures/events.mjs`)
yerelde imzalayıp **tam `/webhook` akışından** geçirir (imza doğrula → dispatcher → her handler). Her handler'ın
gerçek veriyle ne yaptığını log'da görürsün — `50/50 geçti`. Her event'in zarfını `test/responses/event.<type>.json`'a
da yakalar (var olanı ezmez).

**`npm run test:payloads`** — kurulum/mağaza **GEREKMEZ**. SDK eşleyicisine bağlı handler'ları (`sale.unlocked`,
`delivery.exhausted`) geçerli, boş ve bozuk gövdeyle sürer: bozuk gövde kayda yazılır, işlenmez (`5/5`).

**`npm run test:sequence`** — kurulum/mağaza **GEREKMEZ**. Satış sırası elemesini gerçek `/webhook` akışında
sürer: bayat (küçük numaralı) teslim yok sayılır, eşit numara son gelene bırakılır, terminal olaydan sonra
`*.updated` satışı **diriltmez**, `*.reopened` kilidi açar ve defter `(tenantId, sequenceScope)` ile
anahtarlandığı için ikinci bir satış hattı ilkini bozmaz (`11/11 geçti`).

**`npm run test:capability`** — kurulum/mağaza **GEREKMEZ**. Sağlayıcı `/capability` ucunu yerelde sürer:
imzalı `type:"capability"` isteğini üç yetenek için de doğrular, doğru senkron durumu (`accepted`/`sent`/`issued`)
ve **requestId DEDUPE**'unu (aynı requestId → aynı `providerMessageId`, çift işlem yok) + geçersiz imza→401 doğrular (`24/24 geçti`).

**`npm run test:lines`** — kurulum/mağaza **GEREKMEZ**. Satır işlemleri örneğini (`src/api/lines/saleLines.mjs`)
ortak sahte sunucuya (`test/fakeSaleServer.mjs`) karşı sürer. `test/lineFlow.mjs`: iki adımlı azaltma, ağ hatasında
aynı anahtarla tekrar, sürüm çakışmasında yeni anahtarla tek tekrar, kapalı hesapta durma, hata kodlarının kullanıcı
mesajına çevrilmesi. `test/lineGuards.mjs`: iki adım arasında hesap değişince ya da başkası satırı/hesabı değiştirince
durma, yanıt veya okuma kaybından sonra tekrarın kalan adımları da tamamlaması, eşzamanlı tekrarda çift yazım
olmaması, eski biçim hata ile tek istek tekrarı (`37/37`).

**Tüketici uçtan uca (`messaging.send`)** — gerçek kurulum + bağlı sağlayıcı GEREKİR. `.env`'e
`TEST_SEND_TOKEN` (≥32 karakter) yaz; tanımlı değilse `POST /test/messaging-send` kapalıdır (404). Test mağazasında
`/connect` ile kurduktan sonra:
```bash
curl -s -X POST "$PUBLIC_URL/test/messaging-send" -H "X-Test-Token: $TEST_SEND_TOKEN" -H 'content-type: application/json' \
  -d '{"customerId":"<müşteri id>","templateId":"order.ready","params":{"customerName":"Ada"},"idempotencyKey":"deneme-1"}'
# → { requestId, status, providerMessageId, idempotentReplay } — aynı idempotencyKey ile tekrar: idempotentReplay:true
```
Uç `client.capabilities.invoke('messaging.send', …)` çağırır (manifestte `consumes:[{capability:"messaging.send"}]`
gerekir); yanıta/kayda apiKey, telefon ya da metin yazılmaz. Gerçek eklentide çağrı bir iş olayından yapılır
(`api/messaging/sendMessage.mjs`).

**`npm run test:api`** — kurulumun **apiKey**'iyle Callback API uçlarını çağırır, **gerçek yanıtları GÖSTERİR +
`test/responses/<uç>.json`'a KAYDEDER** (yanıt geldikçe SDK'da modellemek için). Read uçları güvenli (veri
değiştirmez); yazma round-trip yalnız `--write` ile.
```bash
API_KEY=serverId.pluginId.secret npm run test:api        # tüm read uçları (yanıtları yakalar)
API_KEY=… npm run test:api -- --write                    # + products create→update→delete (VERİ DEĞİŞTİRİR)
```
> `test/responses/` **gitignore**'da (gerçek mağaza verisi / PII içerebilir — commit/publish edilmez). Yakaladığın
> gerçek yanıtlarla SDK modellerini (`@restomenum/plugin-sdk`) gerçek şekle hizalarsın.

## Manifest (portalda)
Bu sunucunun uçlarını eklentinin sürüm manifestine gir:
- `connectUrl` → `https://<PUBLIC_URL>/connect`  ← Restomenum kurulumda buraya `?code=&state=` yönlendirir
- `webhookUrl` → `https://<PUBLIC_URL>/webhook`
- (buton kullanıyorsan) `actionUrl` → `https://<PUBLIC_URL>/action`
- (Custom UI kullanıyorsan) `page` → `customUiOrigin: https://<PUBLIC_URL>` + path `/ui` + `ui:page` scope (panelde iframe açılır)
- `events: ["table.created", ...]` + `events:subscribe` scope

Üçü de **aynı domain** altında olmalı (single-apex politikası).

## Uçlar
| Uç | İş |
|----|----|
| `GET /connect` | **Connect redirect hedefi** — `state` CSRF doğrulanır, `code` SDK `exchangeCode` ile `apiKey`+`webhookSecret`'a çevrilir, tenant başına saklanır |
| `POST /webhook` | Event + lifecycle alıcısı — SDK `verifyAndParseWebhook` ile **HMAC imza doğrular** (±5 dk, timing-safe), `id` ile **dedup** eder, hızlı `2xx` döner |
| `POST /action` | Senkron buton **ve gate** — imzalı. Buton: SDK `actionResponse` → `{success, message, level, display}` (≤8 sn). `type:"hook"` gövdesi **gate**'tir → `hooks/` dispatcher'ı `{ decision }` (+ kapanışta `receiptExtras`) döner |
| `POST /capability` | **Sağlayıcı ucu** (eklentiler-arası yetenek) — SDK `verifyAndParseCapability` imza doğrular, `requestId` ile **idempotent dedupe**, `capabilityResponse` döner |
| `GET /ui` | **Custom UI iframe sayfası** — App Bridge'den `getSessionToken` alır, `/api/me`'ye Bearer ile taşır; ayrıca **`openUrl`** ile dış link açar (panelde açılır) |
| `GET /api/me` | iframe session token doğrulama — SDK `verifySessionToken` (aud=pluginId, HMAC, exp/iat) → `{ tenantId, userId, role }` |

## Öne çıkan güvenlik desenleri
- **İmza doğrulama** ham gövde üzerinde (`t=<unixSec>,v1=HMAC_SHA256(webhookSecret,"<t>.<rawBody>")`, ±5 dk, timing-safe) — SDK `verifyAndParseWebhook`/`verifyWebhookSignature`.
- Geçersiz/şekilsiz imzaya **401** (parse detayını imzasız çağırana sızdırma).
- **Idempotency**: aynı `envelope.id` tekrar gelebilir → işle-bir-kez (`SeenEventStore`).
- **Sıra**: teslim sıralı değildir → zarftaki `sequence` + `sequenceScope` ile bayat snapshot elenir
  (`SaleSequenceStore`, anahtar `(tenantId, sequenceScope)`; kayıt terminal olaydan sonra **≥7 gün** tutulur).
  Atlanan teslimde de **2xx** dönülür (eleme hata değildir; 4xx/5xx retry + teslim sağlığı düşüşü doğurur).
- **Ham gövde tavanı** (1 MB, `readRawBody`) — imzasız çağrı bellek tüketmesin (413).
- Etkileşim yalnız **id** taşır → dolu veriyi SDK Callback API istemcisiyle çek (`client.packets.get(id)`).
- `client_secret` yalnız `exchangeCode` (sunucu) çağrısında; tarayıcıya/iframe'e gitmez.
- **iframe App Bridge**: `postMessage` hedefi panel origin'lerine **pinli** (wildcard `'*'` yok) + gelen
  `e.origin` listeyle doğrulanır. Üst pencere origin'i `document.referrer`'dan **tespit edilmez**
  (iframe `referrerPolicy="no-referrer"` → referrer boş) — sabit listeden pinlenir.
- **Dış link** (`openUrl`): `window.open` / `<a target="_blank">` sandbox'ta çalışmaz; panel kullanıcıya
  onay dialogu gösterir → çağrıya **timeout verilmez**, kullanıcı jestine bağlanır.

## İlgili dokümanlar
- Mimari & akış: https://dev.restomenum.com/docs/concepts
- İmza şeması: https://dev.restomenum.com/docs/webhook-signature
- Token exchange: https://dev.restomenum.com/docs/token
- Event kataloğu: https://dev.restomenum.com/docs/events
- SDK: https://www.npmjs.com/package/@restomenum/plugin-sdk
