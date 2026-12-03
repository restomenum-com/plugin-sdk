// POST /webhook — event + lifecycle alıcısı.
// SDK verifyAndParseWebhook: ham gövde + imza header + tenant secret → doğrulanmış envelope ya da null (→401); imzalı ama bozuk veride WebhookPayloadError (→400).
// Adımlar: ham gövde oku → SDK doğrula+parse → dedup → SIRA kontrolü → tipine göre handler'a yönlendir
// (src/events) → 2xx.
import {
  verifyAndParseWebhook, RestomenumClient,
  isSaleSequenceEvent, sequenceKey, sequenceVerdict, advanceSequenceCursor,
} from '@restomenum/plugin-sdk';
import { readRawBody, sendJson } from '../lib/http.mjs';
import { dispatchEvent } from '../events/index.mjs';

export function makeWebhookRoute({ installStore, seenEventStore, saleSequenceStore, restomenumBase, pluginId }) {
  return async function webhookRoute(req, res) {
    let rawBody;
    try {
      rawBody = await readRawBody(req, res); // boyut tavanını aşarsa 413 yazıp reject eder
    } catch {
      return; // yanıt zaten yazıldı (413) / transport hatası
    }

    // SDK tek adımda: parse (tenantId+environment için) → getSecret(tenantId, environment) → HMAC
    // doğrula (ham gövde, ±5 dk, timing-safe). null → şekil/imza geçersiz → 401; imzalı bozuk veri → 400.
    // Kurulum ORTAMLA birlikte aranır: aynı tenant iki ortamda kurulu olabilir, secret'lar ayrıdır.
    let envelope;
    try {
      envelope = await verifyAndParseWebhook(rawBody, req.headers['x-restomenum-signature'], {
        getSecret: (tenantId, environment) => installStore.find(tenantId, environment)?.webhookSecret,
      });
    } catch (error) {
      // SDK 6.0.0+: imza GEÇERLİ ama olay verisi bozuk (gönderici hatası) → 400, imza hatasıyla karıştırma.
      // Ada göre bakılır: örnek npm'deki 5.0.0 ile de çalışsın (o sürümde bu sınıf yok, hata da fırlamaz).
      if (error?.name !== 'WebhookPayloadError') throw error;
      console.error(`  geçersiz olay verisi (event ${error.envelope?.id}): ${error.message}`);
      return sendJson(res, 400, { error: 'invalid_payload' });
    }
    if (!envelope) return sendJson(res, 401, { error: 'invalid_signature' });

    // envelope.environment ('sandbox' | 'production') İMZALI gövdeden gelir — test mağazası teslimini
    // gerçek mağazadan bununla ayır. X-Restomenum-Environment header'ı imzasız kolaylık kopyasıdır
    // (kuyruklu tasarımda kaybolur; değeri zaten gövdeden okunur) — daima gövdedeki alanı kullan.

    // Idempotency: aynı envelope.id tekrar gelebilir → bir kez işle.
    // Dedup anahtarını ORTAMLA kapsa: iki ortamın teslimlerini aynı kovada tutma.
    const seenKey = `${envelope.environment}:${envelope.id}`;
    if (seenEventStore.has(seenKey)) return sendJson(res, 200, { ok: true, dedup: true });

    // SIRA: teslim sıralı DEĞİLDİR (retry/kuyruk/elle yeniden teslim) → bayat bir snapshot yeniden
    // gelebilir. Zarftaki sequence + sequenceScope ile ele; `id` dedup'u bunu YAPMAZ (bayat teslim
    // AYNI id'yi taşımak zorunda değildir) ve `occurredAt` de yetmez (saat kayması + aynı ms).
    // Defter anahtarı (tenantId, sequenceScope) — tek slotlu tasarım YANLIŞTIR (bkz. SaleSequenceStore).
    const seqKey = saleSequenceStore && isSaleSequenceEvent(envelope.type)
      ? sequenceKey(envelope.tenantId, envelope)
      : null;
    const cursor = seqKey ? saleSequenceStore.get(seqKey) : null;
    if (seqKey) {
      const verdict = sequenceVerdict(envelope, cursor);
      // ⚠️ Atlanan teslimde de 2xx dön: bu bir HATA değil, bilinçli elemedir — 4xx/5xx retry + teslim
      // sağlığı düşüşü doğurur.
      if (verdict === 'stale') return sendJson(res, 200, { ok: true, stale: true });
      if (verdict === 'terminal') return sendJson(res, 200, { ok: true, terminal: true });
      // 'apply' | 'unsequenced' → işle. ('unsequenced' = alan hiç gelmedi → bugünkü davranışını sürdür;
      // sequence: 0 VARSAYMA.)
    }

    // Handler bağlamı: kurulumun apiKey'iyle Callback API istemcisi (etkileşim yalnız id taşır → dolu veriyi handler buradan çeker).
    // İstemci kökü de kurulumun ORTAMINDAN çözülür — sabit köke gömme.
    const install = installStore.find(envelope.tenantId, envelope.environment);
    const client = install?.apiKey
      ? new RestomenumClient(
          restomenumBase
            ? { apiKey: install.apiKey, baseUrl: restomenumBase }
            : { apiKey: install.apiKey, environment: envelope.environment },
        )
      : undefined;

    // Event'i tipine göre ilgili handler'a yönlendir (src/events/<kaynak>/<event>.mjs). İŞLE ÖNCE.
    // Handler hata fırlatırsa server 500 döner ve seen İŞARETLENMEZ → at-least-once redelivery dedup'a takılmaz.
    // ⚠️ pluginId ZORUNLU: kendi yazdığın değişikliğin olayı SANA DA gelir (platform kaynağa göre
    // eleme YAPMAZ) → handler'lar isOwnEcho(envelope, ctx.pluginId) ile döngüyü keser.
    await dispatchEvent(envelope, { client, install, pluginId, log: (m) => console.log(`  ${m}`) });
    seenEventStore.add(seenKey);
    // Defteri İŞLEDİKTEN SONRA ilerlet (handler patlarsa kayıt ilerlemez → redelivery yeniden işlenir).
    if (seqKey) saleSequenceStore.set(seqKey, advanceSequenceCursor(cursor, envelope));

    sendJson(res, 200, { ok: true });
  };
}
