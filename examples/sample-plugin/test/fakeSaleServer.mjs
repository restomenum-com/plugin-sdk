// Satır testlerinin ortak sahte sunucusu (ağ YOK). Gövde şekilleri platform sözleşmesiyle aynı.
// Platform sırasıyla davranır: önce kayıtlı anahtar (ilk yanıt, replayed:true), sonra hesap kimliği
// (409 session_changed), sonra sürüm (409 revision_conflict). Satır adetleri tutulur; GET `orders[]` döner.
import { RestomenumClient } from '@restomenum/plugin-sdk';

export const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const timeoutError = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });

const failure = (code, extra = {}) => json(409, { success: false, status: 409, code, message: code, ...extra });

/**
 * `plan` her POST için sırayla 'ok' | 'network' | 'timeout' | 'abort' | 'replay' | 'lost' | { status, body } |
 * { externalBefore } (bu istekten hemen önce başka biri satır adetlerini değiştirdi → gerçek sürüm denetimi) döndürür.
 * `getPlan` GET için: 'ok' (varsayılan) | 'network' | { status, body } | { session, lines? } (masa kapanıp o kimlikle
 * yeniden açıldı) | { external } (bu okumadan hemen önce başka biri satır adetlerini değiştirdi).
 * 'lost' = yazım OLUR ama yanıt istemciye ulaşmaz. `writes` hangi hesaba hangi adedin yazıldığını tutar.
 */
export function fakeServer(plan, { revision = 4, uuid = 'u-1', getPlan = [], lines = { 'l-1': 3 } } = {}) {
  const posts = [];
  const writes = [];
  const stored = new Map();
  let gets = 0;
  let rev = revision;
  let session = uuid;
  let current = { ...lines };
  const reopen = (next, nextLines = lines) => { session = next; rev = 1; current = { ...nextLines }; };
  const external = (changes) => { rev++; current = { ...current, ...changes }; };
  const write = (body) => {
    if (stored.has(body.idempotencyKey)) return { data: { ...stored.get(body.idempotencyKey), replayed: true } };
    if (body.expectedUuid !== undefined && body.expectedUuid !== session) return { error: failure('session_changed') };
    if (body.expectedRevision !== undefined && body.expectedRevision !== rev) return { error: failure('revision_conflict', { currentRevision: rev }) };
    rev++;
    if (body.lineId !== undefined) current[body.lineId] = body.quantity;
    writes.push({ session, quantity: body.quantity });
    const data = { id: body.id, uuid: session, revision: rev, total: 10, paid: 0, lines: [{ lineId: body.lineId ?? 'l-1', productId: 'p-1', quantity: body.quantity ?? 1 }], replayed: false };
    stored.set(body.idempotencyKey, data);
    return { data };
  };
  const orders = () => Object.entries(current).map(([lineId, quantity]) => ({ id: lineId, lineId, productId: 'p-1', title: 'Ürün', quantity }));
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname;
    if (init.method === 'GET') {
      gets++;
      const g = getPlan.shift() ?? 'ok';
      if (g === 'network') throw new TypeError('fetch failed');
      if (g.session) reopen(g.session, g.lines);
      else if (g.external) external(g.external);
      else if (g !== 'ok') return json(g.status, g.body);
      return json(200, { success: true, data: { tableId: 'masa-1', packetId: 'pk-1', id: 'masa-1', uuid: session, revision: rev, total: 0, paid: 0, orders: orders() } });
    }
    const body = JSON.parse(init.body);
    posts.push({ path, body });
    const step = plan.shift() ?? 'ok';
    if (step === 'network') throw new TypeError('fetch failed');
    if (step === 'timeout') throw timeoutError();
    if (step === 'abort') throw new DOMException('This operation was aborted', 'AbortError');
    if (step === 'replay') return json(200, { success: true, data: { id: body.id, uuid: session, revision: rev, total: 10, paid: 0, lines: [], replayed: true } });
    if (step === 'lost') { write(body); throw new TypeError('fetch failed'); }
    if (step.externalBefore) external(step.externalBefore);
    else if (step !== 'ok') return json(step.status, step.body);
    const out = write(body);
    return out.data ? json(200, { success: true, data: out.data }) : out.error;
  };
  return {
    client: new RestomenumClient({ apiKey: 'k', baseUrl: 'https://ornek.test', fetchImpl }),
    posts, writes, reopen, external, gets: () => gets, quantity: (lineId) => current[lineId],
  };
}

/** Promise'in reddettiği hatayı döner; reddetmezse testi düşürür. */
export async function catchErr(promise) {
  try {
    await promise;
  } catch (e) {
    return e;
  }
  throw new Error('hata bekleniyordu');
}
