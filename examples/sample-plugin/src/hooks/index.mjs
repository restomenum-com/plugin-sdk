// Gate (before-hook) dispatcher — `type:"hook"` gövdesini doğru handler'a yönlendirir.
// Gate'ler event DEĞİLDİR: senkron çalışır, akışı DURDURUR ve `{ decision }` yanıtı bekler
// (webhook zarfı yerine hook gövdesi gelir, ama İMZA aynıdır → actionRoute doğrular).
// Her gate kendi dosyasında (tek dosya = tek hook), events/ deseniyle aynı.
import { onTableClose } from './tableClose.mjs';
import { onPacketClose } from './packetClose.mjs';

// hook event → handler. Anahtarlar manifest hooks[].action ile birebir.
const handlers = {
  'table.close': onTableClose,
  'packet.close': onPacketClose,
};

/** Bu gövde bir gate mi? (aynı uca hem buton aksiyonu hem gate düşebilir) */
export function isGateRequest(body) {
  return body?.type === 'hook' && typeof body?.event === 'string';
}

/**
 * Gate'i çalıştırır → SDK GateResponse. Tanınmayan gate'te GÜVENLİ varsayılan `allow`:
 * kaydetmediğin bir hook için akışı kilitleme (yeni gate tipine ileri uyum).
 */
export async function handleGate(body, ctx = {}) {
  const handler = handlers[body.event];
  if (!handler) {
    ctx.log?.(`gate: tanınmayan ${body.event} → allow (ileri uyum)`);
    return { decision: 'allow' };
  }
  return handler(body, ctx);
}
