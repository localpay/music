import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRooms, rememberRoom, roomText } from '../public/rooms.js';
globalThis.WebSocketRequestResponsePair ??= class {};
const { Room } = await import('../src/room.js');

test('방 목록: 최근 방이 앞에 오고, 내가 만든 방 표시와 이름을 유지하며, 20개까지', () => {
  let l = rememberRoom([], { code: 'ABCDEF', name: '구역 모임', mine: true }, 1);
  l = rememberRoom(l, { code: 'GHJKLM', name: '초대방' }, 2); l = rememberRoom(l, { code: 'ABCDEF' }, 3);
  assert.deepEqual(l.map((r) => [r.code, r.name, r.mine]), [['ABCDEF', '구역 모임', true], ['GHJKLM', '초대방', false]]);
  for (let i = 0; i < 25; i += 1) l = rememberRoom(l, { code: `AAAA${'23456789'[i % 8]}${'BCDE'[i >> 3]}` }, i);
  assert.equal(l.length, 20); assert.deepEqual(cleanRooms([{ code: '../x' }, null, 'a']), []); assert.deepEqual(cleanRooms('x'), []);
});
test('방 목록 문구', () => {
  const r = { mine: true }; assert.equal(roomText(r, { count: 2, playing: true, title: '은혜' }), '내가 만든 방 · 2명 있음 · 재생 중: 은혜');
  assert.equal(roomText({}, { count: 0, title: '' }), '초대받은 방 · 비어 있음'); assert.match(roomText(r, null, true), /지금 들어와/);
});
test('방: 만든 뒤 일주일 보관하고, 상태에는 사람 수와 곡 이름만', async () => {
  const alarms = [], ctx = { storage: { get: async () => undefined, put: async () => {}, setAlarm: async (t) => alarms.push(t), deleteAll: async () => {} }, blockConcurrencyWhile: (f) => f(), setWebSocketAutoResponse() {}, getWebSockets: () => [{ deserializeAttachment: () => ({ name: '비밀 이름' }) }] };
  const room = new Room(ctx); await null;
  await room.fetch(new Request('https://room/create', { method: 'POST', body: JSON.stringify({ code: 'ABCDEF', name: '방' }) }));
  assert.ok(Math.abs(alarms[0] - Date.now() - 7 * 864e5) < 5000);
  assert.deepEqual(await (await room.fetch(new Request('https://room/info'))).json(), { code: 'ABCDEF', name: '방', pinned: false, count: 1, playing: false, title: '' });
});
