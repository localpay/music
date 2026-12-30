import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRooms, rememberRoom, roomText } from '../public/rooms.js';
globalThis.WebSocketRequestResponsePair ??= class {};
const { Room } = await import('../src/room.js');
const ME = 'a'.repeat(32), OTHER = 'b'.repeat(32), DAY = 864e5;

async function make(body) {
  const log = { alarm: 0, deleted: false }, sock = { closed: 0, out: [], send(m) { this.out.push(JSON.parse(m)); }, close(c) { this.closed = c; }, deserializeAttachment: () => ({ id: '1', name: '손님', color: 0, dev: 'x' }) };
  const ctx = { storage: { get: async () => undefined, put: async () => {}, setAlarm: async (t) => { log.alarm = (t - Date.now()) / DAY; }, deleteAll: async () => { log.deleted = true; }, deleteAlarm: async () => {} }, blockConcurrencyWhile: (f) => f(), setWebSocketAutoResponse() {}, getWebSockets: () => [sock] };
  const r = new Room(ctx); await null;
  const post = async (path, b) => { const res = await r.fetch(new Request(`https://room/${path}`, { method: 'POST', body: JSON.stringify(b) })); return [res.status, await res.json()]; };
  await post('create', { code: 'ABCDEF', name: '구역 모임', ...body });
  return { r, log, sock, post };
}
test('고정 방: 오래 보관하고, 고정을 풀면 일주일로 돌아감', async () => {
  const x = await make({ key: ME, pinned: true }); assert.equal(Math.round(x.log.alarm), 365);
  assert.deepEqual(await x.post('manage', { key: ME, action: 'pin', pinned: false }), [200, { name: '구역 모임', pinned: false }]); assert.equal(Math.round(x.log.alarm), 7);
  await x.post('manage', { key: ME, action: 'rename', name: '  새벽기도  ' }); assert.equal(x.sock.out.at(-1).name, '새벽기도');
});
test('고정 방: 만든 기기가 아니면 관리할 수 없고, 주인 번호를 알리지 않음', async () => {
  const x = await make({ key: ME });
  for (const key of [OTHER, '', undefined, 'short']) assert.equal((await x.post('manage', { key, action: 'close' }))[0], 403);
  assert.equal(x.log.deleted, false); assert.equal((await x.post('manage', { key: ME, action: 'x' }))[0], 400); assert.equal((await x.post('manage', { key: ME, action: 'rename', name: ' ' }))[0], 400);
  await x.post('manage', { key: ME, action: 'pin', pinned: true }); const last = x.sock.out.at(-1); assert.equal(last.pinned, true); assert.equal('owner' in last, false);
});
test('방 없애기: 모두 내보내고 저장된 내용을 지움', async () => {
  const x = await make({ key: ME, pinned: true }); assert.equal((await x.post('manage', { key: ME, action: 'close' }))[0], 200);
  assert.equal(x.sock.closed, 4001); assert.equal(x.log.deleted, true); await x.r.webSocketClose(x.sock, 4001);
  assert.equal((await x.r.fetch(new Request('https://room/info'))).status, 404);
});
test('방 목록: 고정 방이 먼저 오고 밀려나지 않음', () => {
  let l = rememberRoom([], { code: 'ABCDEF', name: '고정', mine: true, pinned: true }, 1);
  for (let i = 0; i < 25; i += 1) l = rememberRoom(l, { code: `AAAA${'23456789'[i % 8]}${'BCDE'[i >> 3]}` }, i + 2);
  assert.equal(l.length, 20); assert.equal(l[0].code, 'ABCDEF'); assert.equal(rememberRoom(l, { code: 'ABCDEF' })[0].pinned, true); assert.match(roomText(l[0]), /^내 고정 방/);
  assert.equal(cleanRooms(rememberRoom(l, { code: 'ABCDEF', pinned: false })).find((r) => r.code === 'ABCDEF').pinned, false);
});
