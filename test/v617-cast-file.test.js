import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.WebSocketRequestResponsePair ??= class {};
const { default: worker } = await import('../src/worker.js');
const { Room } = await import('../src/room.js');
const { PART, parseRange } = await import('../src/cast-file.js');
const { castDescriptor } = await import('../public/cast-policy.js');

function env() { // 메모리로 흉내 낸 Durable Object 저장소
  const all = new Map();
  const make = (name) => { const m = new Map(), log = { alarm: 0 }; const storage = { get: async (k) => structuredClone(m.get(k)), put: async (k, v) => { m.set(k, structuredClone(v)); }, setAlarm: async (t) => { log.alarm = t; }, deleteAll: async () => { m.clear(); } }; const room = new Room({ storage, blockConcurrencyWhile: (f) => f(), setWebSocketAutoResponse() {}, getWebSockets: () => [] }); return { room, m, log, fetch: (r, i) => room.fetch(r instanceof Request ? r : new Request(r, i)) }; };
  return { all, ROOMS: { idFromName: (n) => n, get: (n) => { if (!all.has(n)) all.set(n, make(n)); return all.get(n); } } };
}
const size = PART * 2 + 500, data = Uint8Array.from({ length: size }, (_, i) => (i * 7 + (i >> 9)) & 255);
const call = (e, path, opt = {}) => worker.fetch(new Request(`https://w.test/api/cast-file${path}`, opt), e, { waitUntil() {} });
async function up(e, skip = -1) {
  const f = await (await call(e, '', { method: 'POST', body: JSON.stringify({ size, ext: 'mp3' }) })).json();
  for (let n = 0; n < 3; n += 1) if (n !== skip) assert.equal((await call(e, `/${f.token}/${n}`, { method: 'PUT', headers: { 'x-key': f.key }, body: data.slice(n * PART, (n + 1) * PART) })).status, 200);
  return f;
}
test('스피커용 파일: 올린 그대로 읽히고, 부분 요청과 HEAD를 지원하며, 다른 사이트(스피커)에서도 열림', async () => {
  const e = env(), f = await up(e), url = `/${f.token}.mp3`;
  const full = await call(e, url, { headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(full.status, 200); assert.equal(full.headers.get('content-type'), 'audio/mpeg'); assert.equal(full.headers.get('access-control-allow-origin'), '*'); assert.match(full.headers.get('cache-control'), /no-store/);
  assert.deepEqual(new Uint8Array(await full.arrayBuffer()), data);
  for (const [r, a, b] of [['bytes=0-', 0, size], [`bytes=${PART - 3}-${PART + 4}`, PART - 3, PART + 5], ['bytes=-100', size - 100, size], [`bytes=${PART * 2}-`, PART * 2, size]]) {
    const res = await call(e, url, { headers: { range: r } }); assert.equal(res.status, 206); assert.equal(res.headers.get('content-range'), `bytes ${a}-${b - 1}/${size}`);
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), data.slice(a, b), r);
  }
  assert.equal((await call(e, url, { headers: { range: `bytes=${size}-` } })).status, 416);
  const head = await call(e, url, { method: 'HEAD' }); assert.equal(head.headers.get('content-length'), String(size)); assert.equal(await head.text(), '');
  assert.equal(parseRange('bytes=5-2', 10), null); assert.equal(parseRange('items=0-1', 10), null);
});
test('스피커용 파일: 올린 기기만 지울 수 있고, 지우면 바로 열리지 않으며, 3시간 뒤 알람으로 지워짐', async () => {
  const e = env(), f = await up(e), o = e.all.get(`cast:${f.token}`);
  assert.ok(Math.abs(o.log.alarm - Date.now() - 3 * 3600e3) < 5000);
  assert.equal((await call(e, `/${f.token}`, { method: 'DELETE', headers: { 'x-key': 'x' } })).status, 403); assert.equal((await call(e, `/${f.token}/0`, { method: 'PUT', body: 'x' })).status, 403);
  assert.equal((await call(e, `/${f.token}`, { method: 'DELETE', headers: { 'x-key': f.key } })).status, 200); assert.equal(o.m.size, 0); assert.equal((await call(e, `/${f.token}.mp3`)).status, 404);
  const g = await up(e), p = e.all.get(`cast:${g.token}`); await p.room.alarm(); assert.equal(p.m.size, 0); assert.equal((await call(e, `/${g.token}.mp3`)).status, 404);
});
test('스피커용 파일: 형식, 크기, 전체 보관량, 다른 사이트의 올리기를 막음', async () => {
  const e = env();
  for (const b of [{ size: 10, ext: 'html' }, { size: 41 * 1024 * 1024, ext: 'mp3' }, { size: -1, ext: 'mp3' }, {}]) assert.equal((await call(e, '', { method: 'POST', body: JSON.stringify(b) })).status, 400);
  assert.equal((await call(e, '', { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' }, body: '{}' })).status, 403);
  const f = await up(e, 1); assert.equal((await call(e, `/${f.token}.mp3`)).status, 404, '덜 올라간 파일은 열리지 않음');
  assert.equal((await call(e, `/${f.token}/1`, { method: 'PUT', headers: { 'x-key': f.key }, body: 'short' })).status, 400);
  for (let i = 0; i < 47; i += 1) await call(e, '', { method: 'POST', body: JSON.stringify({ size: 40 * 1024 * 1024, ext: 'mp3' }) });
  assert.equal((await call(e, '', { method: 'POST', body: JSON.stringify({ size: 40 * 1024 * 1024, ext: 'mp3' }) })).status, 507);
});
test('내 파일은 임시 주소에 올리기 전에는 Cast로 보내지 않음', () => {
  assert.equal(castDescriptor({ source: 'local', id: 'f1', stream: 'https://x.test/a.mp3' }), null);
  assert.equal(castDescriptor({ source: 'local', id: '__proto__' }), null);
});
test('임시 주소는 올린 뒤 사라질 때까지만 쓰고, 곧 사라질 주소는 새로 올리게 함', async () => {
  const kept = { a1: { url: 'https://w.test/api/cast-file/a.mp3', mime: 'audio/mpeg', token: 'a', key: 'k', until: Date.now() + 2 * 3600e3 }, a2: { url: 'u', mime: 'audio/mpeg', token: 'b', key: 'k', until: Date.now() + 60e3 }, a3: { url: 'u', mime: 'audio/mpeg', token: 'c', key: 'k', until: Date.now() - 1 } };
  const before = [globalThis.localStorage, globalThis.fetch], gone = [];
  globalThis.localStorage = { getItem: (k) => (k === 'castFiles' ? JSON.stringify(kept) : null), setItem() {}, removeItem() {} };
  globalThis.fetch = async (u, o) => { gone.push(o.method + u); return Response.json({}); };
  try {
    const m = await import('../public/cast-files.js?fresh');
    assert.deepEqual(m.castFile('a1'), { url: kept.a1.url, mime: 'audio/mpeg' }); assert.ok(m.castFile('a2')); assert.equal(m.castFile('a3'), null); assert.equal(m.castFile('constructor'), null);
    m.renewCastFile('a1'); m.renewCastFile('a2'); assert.ok(m.castFile('a1')); assert.equal(m.castFile('a2'), null); assert.deepEqual(gone, ['DELETE/api/cast-file/b']);
    m.dropCastFiles(['a1']); assert.ok(m.castFile('a1')); m.dropCastFiles(); assert.equal(m.castFile('a1'), null); assert.ok(gone.includes('DELETE/api/cast-file/a'));
  } finally { [globalThis.localStorage, globalThis.fetch] = before; }
});
