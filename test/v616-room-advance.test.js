import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceId } from '../public/share-files.js';
globalThis.WebSocketRequestResponsePair ??= class {};
const { Room, apply, emptyRoom } = await import('../src/room.js');
const KEY = { a: 'a'.repeat(32), b: 'b'.repeat(32), c: 'c'.repeat(32) }, A = await deviceId(KEY.a);
const file = (n) => ({ source: 'shared', id: `${A}-f${n}`, title: `파일${n}`, artist: '', duration: 100, size: 1000, ext: 'mp3' });

async function setup() {
  const socks = [], log = { alarm: null, deleted: false };
  const ctx = { storage: { get: async () => log.saved && structuredClone(log.saved), put: async (k, v) => { log.saved = structuredClone(v); }, setAlarm: async (t) => { log.alarm = t; }, deleteAll: async () => { log.deleted = true; } }, blockConcurrencyWhile: (f) => f(), setWebSocketAutoResponse() {}, getWebSockets: () => socks, getWebSocketAutoResponseTimestamp: (w) => w.ping || null };
  const x = { socks, log, ctx, r: new Room(ctx) }; await null; x.r.r = emptyRoom('ABCDEF', '방');
  x.join = async (name) => { const w = { out: [], send(m) { this.out.push(JSON.parse(m)); }, close() {}, serializeAttachment(a) { this.att = structuredClone(a); }, deserializeAttachment() { return this.att && structuredClone(this.att); } }; socks.push(w); w.say = (m) => x.r.webSocketMessage(w, JSON.stringify(m)); await w.say({ t: 'hello', name, color: 1, key: KEY[name] }); w.last = () => w.out.filter((m) => m.queue).at(-1); return w; };
  x.sleep = async () => { clearTimeout(x.r.timer); x.r = new Room(ctx); await new Promise((f) => setTimeout(f, 1)); }; // 절전 뒤 다시 깨어남
  return x;
}
test('자동 넘김: 방이 절전에 들어갔다 깨도 받은 기록이 남아 바로 다음 곡 재생', async () => {
  const x = await setup(), a = await x.join('a'), b = await x.join('b');
  await a.say({ t: 'add', tracks: [file(1), file(2)] }); await b.say({ t: 'have', id: file(1).id }); await b.say({ t: 'have', id: file(2).id });
  assert.equal(b.last().playing, true); await x.sleep();
  await a.say({ t: 'step', d: 1, key: a.last().cur, ended: true });
  assert.equal(b.last().playing, true); assert.ok(!b.last().wait); assert.equal(b.last().queue[1].key, b.last().cur); clearTimeout(x.r.timer);
});
test('자동 넘김: 아직 못 받은 사람이 있어도 멈추지 않고, 직접 고른 곡만 기다림', async () => {
  const x = await setup(), a = await x.join('a'), b = await x.join('b');
  await a.say({ t: 'add', tracks: [file(1), file(2), file(3)] }); assert.equal(a.last().wait, file(1).id); await b.say({ t: 'have', id: file(1).id });
  await a.say({ t: 'step', d: 1, key: a.last().cur, ended: true }); assert.equal(a.last().playing, true); assert.ok(!a.last().wait);
  await a.say({ t: 'play', key: a.last().queue[2].key }); assert.equal(a.last().playing, false); assert.equal(a.last().wait, file(3).id);
  await a.say({ t: 'set', key: a.last().cur, playing: true }); assert.equal(a.last().playing, true, '재생을 누르면 바로 시작'); assert.ok(!a.last().wait); clearTimeout(x.r.timer);
});
test('화면이 꺼져 멈춘 휴대폰은 기다리지 않음', async () => {
  const x = await setup(), a = await x.join('a'), b = await x.join('b');
  b.att.at = Date.now() - 200000; b.ping = new Date(Date.now() - 150000);
  await a.say({ t: 'add', tracks: [file(1)] }); assert.equal(a.last().playing, true);
  assert.ok(a.last().members.every((m) => !('have' in m) && !('at' in m))); clearTimeout(x.r.timer);
});
test('기다리던 중 타이머가 사라져도 알람이 시작시키고, 방을 지우지 않음', async () => {
  const x = await setup(), a = await x.join('a'); await x.join('b');
  await a.say({ t: 'add', tracks: [file(1)] }); assert.ok(x.log.alarm - Date.now() < 20000); clearTimeout(x.r.timer);
  await x.r.alarm(); assert.equal(a.last().playing, true); assert.equal(x.log.deleted, false);
  x.socks.length = 0; await x.r.alarm(); assert.equal(x.log.deleted, false, '빈 방도 보관 기간 전에는 남김'); assert.ok(x.log.alarm - Date.now() > 6 * 864e5);
  x.r.r.idle = Date.now() - 8 * 864e5; await x.r.alarm(); assert.equal(x.log.deleted, true);
});
test('끝까지 간 곡에서 재생을 누르면 다음 곡으로 튀지 않고 처음부터', () => {
  const r = emptyRoom('ABCDEF', ''); apply(r, { t: 'add', tracks: [{ source: 'youtube', id: 'aaaaaaaaaaa', title: 'x', duration: 100 }] }, { name: 'a', color: 0 }, 0);
  Object.assign(r, { playing: false, pos: 500 }); apply(r, { t: 'set', key: r.cur, playing: true }, {}, 1000); assert.equal(r.pos, 0);
  Object.assign(r, { playing: false, pos: 50 }); apply(r, { t: 'set', key: r.cur, playing: true }, {}, 1000); assert.equal(r.pos, 50);
});
