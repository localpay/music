import test from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK, chunkSize, chunks, deviceId, pack, unpack } from '../public/share-files.js';
import { cleanTrack } from '../public/track.js';

globalThis.WebSocketRequestResponsePair ??= class {};
const { Room, apply, emptyRoom } = await import('../src/room.js');
const KEY = { a: 'a'.repeat(32), b: 'b'.repeat(32), c: 'c'.repeat(32) }, DEV = { a: await deviceId(KEY.a), b: await deviceId(KEY.b) };
const size = CHUNK + 1000;
const file = (dev, id = 'f1', over = {}) => ({ source: 'shared', id: `${dev}-${id}`, title: '간증', artist: '나', duration: 100, size, ext: 'mp3', ...over });
const song = { source: 'youtube', id: 'aaaaaaaaaaa', title: '영상', duration: 100 };

async function room() {
  const socks = [], stored = [];
  const ctx = { storage: { get: async () => undefined, put: async (k, v) => { stored.push(JSON.stringify(v)); }, setAlarm: async () => {}, deleteAll: async () => {} }, blockConcurrencyWhile: (f) => f(), setWebSocketAutoResponse() {}, getWebSockets: () => socks };
  const r = new Room(ctx); await null; r.r = emptyRoom('ABCDEF', '방');
  const join = async (name) => { const w = { out: [], bin: [], att: null, send(m) { if (typeof m === 'string') this.out.push(JSON.parse(m)); else this.bin.push(m); }, close() {}, serializeAttachment(a) { this.att = a; }, deserializeAttachment() { return this.att; } }; socks.push(w); await r.webSocketMessage(w, JSON.stringify({ t: 'hello', name, color: 1, key: KEY[name] })); w.say = (m) => r.webSocketMessage(w, m instanceof ArrayBuffer ? m : JSON.stringify(m)); w.last = () => w.out.filter((m) => m.queue).at(-1); w.leave = async () => { await r.webSocketClose(w, 1000); socks.splice(socks.indexOf(w), 1); }; return w; };
  return { r, join, stored, done: () => clearTimeout(r.timer) };
}
test('방 파일: 조각을 묶고 풀며, 깨진 조각은 버림', () => {
  assert.equal(chunks(size), 2); assert.equal(chunkSize(size, 1), 1000);
  assert.deepEqual(unpack(pack(`${DEV.a}-f1`, 1, new ArrayBuffer(1000))), { id: `${DEV.a}-f1`, n: 1, size: 1000 });
  assert.equal(unpack(new ArrayBuffer(10)), null); assert.equal(unpack(new ArrayBuffer(200)), null);
});
test('방 파일: 방 밖에서는 통과하지 않고, 주인만 담을 수 있으며, 크기와 형식을 검사', () => {
  assert.equal(cleanTrack(file(DEV.a)), null); assert.ok(cleanTrack(file(DEV.a), { allowShared: true }));
  for (const x of [{ size: 0 }, { size: 41 * 1024 * 1024 }, { ext: 'html' }, { id: 'x' }]) assert.equal(cleanTrack(file(DEV.a, 'f1', x), { allowShared: true }), null);
  const r = emptyRoom('ABCDEF', ''); assert.equal(apply(r, { t: 'add', tracks: [file(DEV.a)] }, { name: 'b', color: 0, dev: DEV.b }, 0), false);
  assert.equal(apply(r, { t: 'add', tracks: [file(DEV.a)] }, { name: 'a', color: 0, dev: DEV.a }, 0), true); assert.deepEqual(r.queue[0].by, { name: 'a', color: 0 });
});
test('방 파일: 모두 받을 때까지 기다리고, 주인은 조각을 한 번만 보내며, 저장소에는 내용이 남지 않음', async () => {
  const x = await room(), a = await x.join('a'), b = await x.join('b'), c = await x.join('c'), id = `${DEV.a}-f1`;
  await a.say({ t: 'add', tracks: [file(DEV.a)] });
  assert.equal(b.last().playing, false); assert.equal(b.last().wait, id);
  await b.say({ t: 'get', id, n: 1 }); await c.say({ t: 'get', id, n: 1 });
  assert.equal(a.out.filter((m) => m.t === 'get').length, 1);
  const body = pack(id, 1, new Uint8Array(1000).fill(7).buffer);
  await b.say(body); assert.equal(c.bin.length, 0, '주인이 아닌 사람이 보낸 조각은 무시');
  await a.say(pack(id, 1, new ArrayBuffer(999))); assert.equal(b.bin.length, 0, '크기가 다르면 무시');
  await a.say(body); assert.equal(b.bin.length, 1); assert.equal(c.bin.length, 1);
  await b.say({ t: 'get', id, n: 1 }); assert.equal(b.bin.length, 2, '잠깐 둔 조각으로 바로 응답'); assert.equal(a.out.filter((m) => m.t === 'get').length, 1);
  await b.say({ t: 'get', id, n: 2 }); assert.equal(a.out.filter((m) => m.t === 'get').length, 1, '없는 조각은 요청하지 않음');
  await b.say({ t: 'have', id }); assert.equal(b.last().playing, false);
  await c.say({ t: 'have', id }); assert.equal(b.last().playing, true); assert.equal(b.last().wait, null);
  assert.ok(x.stored.every((s) => s.length < 2000)); assert.ok(!JSON.stringify(b.out).includes(KEY.a), '비밀값은 다른 사람에게 보내지 않음'); x.done();
});
test('방 파일: 주인이 나가면 건너뛰고, 기다리던 사람이 나가면 바로 시작', async () => {
  let x = await room(), a = await x.join('a'), b = await x.join('b');
  await a.say({ t: 'add', tracks: [file(DEV.a), song] }); await a.leave();
  assert.equal(b.last().queue.find((q) => q.key === b.last().cur).track.source, 'youtube'); assert.equal(b.last().playing, true); assert.ok(b.out.some((m) => m.kind === 'skip')); x.done();
  x = await room(); a = await x.join('a'); b = await x.join('b');
  await a.say({ t: 'add', tracks: [file(DEV.a)] }); assert.equal(a.last().playing, false); await b.leave(); assert.equal(a.last().playing, true); x.done();
});
test('방 파일: 주인이 없는 파일만 반복해도 멈추지 않고 끝남, 기기에서 지운 파일은 목록에서 빠짐', async () => {
  let x = await room(), a = await x.join('a'), b = await x.join('b');
  await a.say({ t: 'add', tracks: [file(DEV.a), file(DEV.a, 'f2')] }); await a.say({ t: 'repeat', mode: 'all' }); await a.leave();
  assert.equal(b.last().playing, false); x.done();
  x = await room(); a = await x.join('a'); b = await x.join('b'); await a.say({ t: 'add', tracks: [file(DEV.a), song] });
  await b.say({ t: 'gone', id: `${DEV.a}-f1` }); assert.equal(a.last().queue.length, 2); await a.say({ t: 'gone', id: `${DEV.a}-f1` }); assert.equal(b.last().queue.length, 1); assert.equal(b.last().playing, true); x.done();
});
