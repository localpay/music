import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { migrate, exportPlaylists, importPlaylists, VERSION } from '../public/storage.js';
import { guessName, fileId } from '../public/local-files.js';
import { errorText, byPriority, dedupe, SOURCES } from '../public/sources.js';
import { pick, tasteOf, logRecs, newest, orderMixes, weekKey } from '../public/recommend.js';
import { daypart, MIXES } from '../public/mixes.js';
import { driftAction, retryDelay } from '../public/room-client.js';
import { parseCommand as c } from '../public/commands.js';
import { apply, emptyRoom, takeToken } from '../src/room.js';
import { limited } from '../src/worker.js';

const A = (id, x = {}) => ({ source: 'audius', id, title: id, artist: `a${id}`, duration: 200, genre: 'Pop', ...x });
const mem = (d) => ({ d, get: (k, f) => (k in d ? d[k] : f), set: (k, v) => { d[k] = v; } });

test('저장소: 예전 데이터를 새 버전으로 바꾸고 두 번 바꾸지 않음', () => {
  const s = mem({ repeat: true, likes: [1] });
  migrate(s);
  assert.deepEqual(s.d, { repeat: 'one', likes: [1], adFree: true, version: VERSION });
  s.d.adFree = false; migrate(s);
  assert.equal(s.d.adFree, false);
});
test('플레이리스트 내보내기·가져오기와 잘못된 파일', () => {
  const text = exportPlaylists([{ name: '주말', tracks: [A('x1'), { source: 'local', id: 'abc1', title: '내 곡' }, { source: 'bad', id: '1' }] }]);
  const [p] = importPlaylists(text);
  assert.equal(p.name, '주말');
  assert.deepEqual(p.tracks.map((t) => t.source), ['audius', 'local']);
  assert.throws(() => importPlaylists('{'), /JSON/);
  assert.throws(() => importPlaylists('{"app":"x"}'), /소리창/);
  assert.throws(() => importPlaylists(JSON.stringify({ app: 'sorichang', version: 99, playlists: [] })), /새로운/);
  const evil = importPlaylists(JSON.stringify({ app: 'sorichang', version: 1, playlists: [{ name: 'e', tracks: [{ ...A('z'), link: 'javascript:alert(1)', stream: 'https://evil' }] }] }));
  assert.equal(evil[0].tracks[0].link, '');
  assert.match(evil[0].tracks[0].stream, /^https:\/\/api\.audius\.co/);
});
test('내 파일: 파일명에서 제목과 가수 추정', () => {
  assert.deepEqual(guessName('01. 아이유 - 밤편지.mp3'), { artist: '아이유', title: '밤편지' });
  assert.deepEqual(guessName('03 Band - Some_Song.m4a'), { artist: 'Band', title: 'Some Song' });
  assert.deepEqual(guessName('녹음 파일.wav'), { artist: '', title: '녹음 파일' });
  assert.deepEqual(guessName('99.mp3'), { artist: '', title: '99' });
  assert.deepEqual(guessName('24 Hours.mp3'), { artist: '', title: '24 Hours' });
  const f = { name: '가.mp3', size: 1, lastModified: 2 };
  assert.equal(fileId(f), fileId({ ...f }));
  assert.match(fileId(f), /^[a-z0-9]{1,20}$/);
});
test('소스 우선순위, 중복 제거, 오류 문구', () => {
  assert.deepEqual(byPriority([{ source: 'youtube' }, { source: 'podcast' }, { source: 'local' }, { source: 'audius' }]).map((t) => t.source), ['local', 'audius', 'podcast', 'youtube']);
  assert.equal(dedupe([A('a'), A('a'), A('b')]).length, 2);
  assert.match(errorText('youtube', 150), /허용되지 않아요/);
  assert.match(errorText('local', 4), /mp3/);
  assert.match(errorText('audius', 2, false), /인터넷/);
  assert.match(SOURCES.youtube.badge, /광고 나올 수 있음/);
});
test('추천: 광고 없는 곡만, 취향 반영, 최근 추천 제외, 한 가수 두 곡까지', () => {
  const now = Date.parse('2026-12-29T08:00:00Z');
  const pool = [...Array.from({ length: 30 }, (_, i) => A(`p${i}`)), ...Array.from({ length: 5 }, (_, i) => A(`same${i}`, { artist: '한가수' })), { source: 'youtube', id: 'y', title: 'y', duration: 200 }, A('long', { duration: 5000 })];
  const taste = tasteOf([A('l', { genre: 'Jazz', artist: 'ap3' })], [A('p1', { savedAt: now - 1000 })]);
  assert.equal(taste.genres[0], 'Jazz');
  const first = pick(pool, { taste, now, seed: 1, limit: 10, genre: 'Pop', label: '아침' });
  assert.equal(first.length, 10);
  assert.ok(first.every((t) => t.source === 'audius' && t.why && t.id !== 'long' && t.id !== 'p1'));
  assert.ok(first.filter((t) => t.artist === '한가수').length <= 2);
  assert.equal(first.find((t) => t.artist === 'ap3')?.why ?? '좋아요 한 아티스트', '좋아요 한 아티스트');
  const second = pick(pool, { taste, now, seed: 2, limit: 10, recs: logRecs({}, first, now) });
  assert.equal(second.filter((t) => first.some((f) => f.id === t.id)).length, 0, '새로 만들면 겹치지 않음');
  assert.deepEqual(Object.keys(logRecs({ old: now - 8 * 864e5 }, [], now)), []);
  assert.ok(!pick(pool, { taste, now, limit: 50, discover: true }).some((t) => t.id === 'p1'));
});
test('신곡 정렬, 믹스 순서, 주 단위', () => {
  const now = Date.parse('2026-12-29');
  assert.deepEqual(newest([A('a', { released: '2026-12-01' }), A('b', { released: '2026-12-20' }), A('c', { released: '2025-01-01' })], now).map((t) => t.id), ['b', 'a']);
  assert.equal(orderMixes(MIXES, tasteOf([A('x', { genre: 'Rock' })], []))[0].genre, 'Rock');
  assert.equal(weekKey(new Date(2026, 11, 28)), weekKey(new Date(2027, 0, 3)));
  assert.equal(new Set(MIXES.map((m) => m.art)).size, MIXES.length, '카드마다 다른 패턴');
});
test('시간대: 평일·주말·활동별 제목', () => {
  assert.equal(daypart(new Date(2026, 11, 29, 8)).title, '버스 창가 자리 화요일 아침');
  assert.equal(daypart(new Date(2027, 0, 1, 18)).title, '퇴근길 노을 금요일 저녁');
  assert.equal(daypart(new Date(2026, 11, 29, 8), 'workout').title, '숨이 차오르는 화요일 아침');
});
test('같이 듣기: 위치 보정과 재연결 간격', () => {
  assert.deepEqual(driftAction(0.1, 'audius'), { rate: 1 });
  assert.deepEqual(driftAction(-1, 'audius'), { rate: 1.04 });
  assert.deepEqual(driftAction(3, 'audius'), { seek: true });
  assert.deepEqual(driftAction(3, 'youtube'), {});
  assert.equal(retryDelay(20), 15000);
});
test('방: 반복, 중복 제거, 내 파일 차단', () => {
  const r = emptyRoom('ABCDEF', '거실'), me = { name: 'n', color: 0 };
  apply(r, { t: 'add', tracks: [A('a'), A('b'), A('a'), { source: 'local', id: 'abc' }] }, me, 0);
  assert.equal(r.queue.length, 3);
  assert.ok(apply(r, { t: 'dedupe' }, me, 0)); assert.equal(r.queue.length, 2);
  apply(r, { t: 'repeat', mode: 'one' }, me, 0);
  apply(r, { t: 'step', d: 1, key: 'k1', ended: true }, me, 0); assert.equal(r.cur, 'k1');
  apply(r, { t: 'step', d: 1, key: 'k1' }, me, 0); assert.equal(r.cur, 'k2');
  apply(r, { t: 'repeat', mode: 'all' }, me, 0);
  apply(r, { t: 'step', d: 1, key: 'k2', ended: true }, me, 0); assert.ok(r.cur === 'k1' && r.playing);
  assert.ok(!apply(r, { t: 'repeat', mode: '<b>' }, me, 0));
});
test('과도한 요청 제한', () => {
  const b = { tokens: 20, at: 0, over: 0 }, out = Array.from({ length: 100 }, () => takeToken(b, 0));
  assert.equal(out.filter((x) => x === 'ok').length, 20);
  assert.equal(out.at(-1), 'kick');
  assert.equal(takeToken({ tokens: 0, at: 0, over: 3 }, 5000), 'ok');
  const r = Array.from({ length: 8 }, () => limited('room', '1.1.1.1', 0));
  assert.deepEqual(r, [false, false, false, false, false, false, true, true]);
  assert.equal(limited('room', '1.1.1.1', 70000), false);
});
test('음성: 음소거, 오늘의 추천', () => {
  assert.equal(c('음소거').type, 'mute'); assert.equal(c('소리 꺼줘').type, 'mute'); assert.equal(c('노래 꺼줘').type, 'pause');
  assert.equal(c('오늘의 추천 틀어줘').type, 'daily');
  assert.equal(c('오늘 날씨 틀어줘').query, '오늘 날씨');
});
test('PWA와 정책: 저장 목록이 실제 파일과 맞고, API와 음원은 캐시하지 않음', () => {
  const sw = readFileSync('public/sw.js', 'utf8'), have = readdirSync('public');
  for (const f of have.filter((f) => /\.(js|css)$/.test(f) && f !== 'sw.js')) assert.ok(sw.includes(`'/${f}'`), f);
  for (const [, f] of sw.matchAll(/'\/([\w.-]+)'/g)) assert.ok(have.includes(f), f);
  assert.match(sw, /url\.origin !== location\.origin/); assert.match(sw, /startsWith\('\/api\/'\)/);
  assert.match(readFileSync('public/_headers', 'utf8'), /script-src 'self' https:\/\/www\.youtube\.com https:\/\/www\.gstatic\.com;/);
  const ui = readFileSync('public/index.html', 'utf8');
  assert.ok(!/<script(?![^>]*src=)/.test(ui) && !/ style=| on\w+=/.test(ui), 'CSP에 막히는 인라인 코드 없음');
});
