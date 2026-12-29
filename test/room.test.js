import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, cleanTrack, emptyRoom, livePos, newCode, CODE } from '../src/room.js';
import { parseCommand as c } from '../public/commands.js';
import { daypart } from '../public/mixes.js';

const T = (id) => ({ source: 'audius', id, title: id, artist: 'a' });
const me = { name: '나', color: 1 };
const order = (r) => r.queue.map((q) => q.track.id).join('');

test('방: 담기, 순서, 넘기기, 삭제', () => {
  const r = emptyRoom('ABCDEF', '나');
  apply(r, { t: 'add', tracks: [T('a'), T('b'), T('c')] }, me, 1000);
  assert.ok(r.playing && r.cur === 'k1');
  assert.equal(livePos(r, 6000), 5);
  apply(r, { t: 'add', tracks: [T('d')], next: true }, me, 1000);
  assert.equal(order(r), 'adbc');
  apply(r, { t: 'move', key: 'k4', to: 3 }, me, 0);
  assert.equal(order(r), 'abcd');
  assert.ok(apply(r, { t: 'step', d: 1, key: 'k1', ended: true }, me, 0));
  assert.ok(!apply(r, { t: 'step', d: 1, key: 'k1', ended: true }, me, 0), '같은 곡 종료는 한 번만');
  assert.equal(r.cur, 'k2');
  apply(r, { t: 'remove', key: 'k2' }, me, 0);
  assert.equal(r.cur, 'k3');
  apply(r, { t: 'set', key: 'k3', playing: false, pos: 30 }, me, 0);
  assert.equal(livePos(r, 9e6), 30);
  apply(r, { t: 'play', key: 'k4' }, me, 0);
  apply(r, { t: 'step', d: 1, key: 'k4', ended: true }, me, 0);
  assert.ok(!r.playing);
  apply(r, { t: 'add', tracks: [T('e')] }, me, 0);
  assert.ok(r.playing && r.queue.at(-1).key === r.cur, '끝난 뒤 담으면 이어서 재생');
});
test('방: 잘못된 곡과 과한 입력 차단', () => {
  assert.equal(cleanTrack({ source: 'x', id: '1' }), null);
  assert.equal(cleanTrack({ source: 'podcast', id: '1', stream: 'javascript:1' }), null);
  assert.equal(cleanTrack({ ...T('z'), link: 'javascript:1', stream: 'https://evil' }).link, '');
  assert.match(cleanTrack({ ...T('z'), stream: 'https://evil' }).stream, /^https:\/\/api\.audius\.co/);
  const r = emptyRoom('ABCDEF');
  apply(r, { t: 'add', tracks: Array.from({ length: 300 }, () => T('q')) }, me, 0);
  assert.equal(r.queue.length, 100);
  assert.match(newCode(), CODE);
});
test('새 음성 명령', () => {
  assert.deepEqual(c('30분 뒤에 꺼 줘'), { type: 'sleep', value: 30 });
  assert.deepEqual(c('경제 팟캐스트 틀어줘'), { type: 'podcast', query: '경제' });
  for (const [t, type] of [['15초 뒤로', 'back'], ['15초 앞으로', 'forward'], ['같이 듣기 시작해줘', 'together'], ['좋아요 한 노래 틀어줘', 'liked'], ['뒤로', 'prev'], ['좋아요', 'like']]) assert.equal(c(t).type, type, t);
  assert.equal(c('같이 걸을까 틀어줘').query, '같이 걸을까');
});
test('시간대', () => {
  assert.equal(daypart(new Date(2026, 11, 29, 2)).id, 'day-night');
  assert.equal(daypart(new Date(2026, 11, 29, 8)).id, 'day-morning');
  assert.match(daypart(new Date(2026, 11, 29, 17)).title, /화요일 저녁$/);
});
