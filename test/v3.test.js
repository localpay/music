import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { searchOutcome } from '../public/search-state.js';
import { MOODS, PICK_GENRES, TASTE_VERSION, makeTaste, readTaste, shouldOnboard, tasteWeights } from '../public/taste.js';
import { orderMixes, pick, resumeOf, similarPlan, tasteOf } from '../public/recommend.js';
import { showBadges } from '../public/sources.js';
import { cachePut, exportPlaylists, freshCache, importPlaylists, migrate } from '../public/storage.js';
import { GENRES, MIXES } from '../public/mixes.js';

const A = (id, x = {}) => ({ source: 'audius', id, title: id, artist: `a${id}`, duration: 200, genre: 'Pop', ...x });
const none = tasteOf([], []);

test('이름: 화면 문구는 웨이브룸, 내부 식별자와 저장 키는 그대로', () => {
  for (const f of readdirSync('public').filter((f) => /\.(js|html|webmanifest)$/.test(f))) {
    assert.ok(!readFileSync(`public/${f}`, 'utf8').replaceAll('(이전 이름: 소리창)', '').includes('소리창'), f);
  }
  const m = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  assert.deepEqual([m.name, m.short_name, m.id, m.description], ['웨이브룸', '웨이브룸', '/', '광고 없는 음악을 먼저 들려주는 플레이어']);
  assert.match(readFileSync('wrangler.jsonc', 'utf8'), /"name": "sorichang"/);
  assert.equal(JSON.parse(exportPlaylists([])).app, 'sorichang');
});
test('이름 변경 뒤에도 v2 데이터와 이전에 내보낸 파일을 읽음', () => {
  const d = { version: 2, repeat: 'all', likes: [A('x')], playlists: [{ id: 'p', name: '주말', tracks: [] }], adFree: false };
  const before = structuredClone(d);
  migrate({ get: (k, f) => (k in d ? d[k] : f), set: (k, v) => { d[k] = v; } });
  assert.deepEqual(d, before);
  assert.equal(importPlaylists('{"app":"sorichang","version":2,"playlists":[{"name":"옛 목록","tracks":[]}]}')[0].name, '옛 목록');
});

test('검색 0개: 개수 문구, 유튜브 개수 확인, 행동 버튼 3개', () => {
  const at = (counts, x = {}) => searchOutcome({ source: 'all', adFree: true, counts, ...x });
  assert.deepEqual(at({ local: 0 }), { text: '찾는 중이에요.', zero: false, actions: [], probe: false });
  const r = at({ local: 0, audius: 0 });
  assert.ok(r.zero && r.probe);
  assert.deepEqual(r.actions, ['similar', 'youtube', 'files']);
  const done = at({ local: 0, audius: 0, probe: 12 });
  assert.equal(done.text, '광고 없는 곡 0개 · YouTube 포함 시 12개');
  assert.ok(!done.probe, '한 번만 확인');
  assert.match(at({ local: 0, audius: 0, probe: 'fail' }).text, /YouTube는 확인하지 못했어요/);
  assert.equal(at({ local: 0, audius: 0, podcast: 3, probe: 1 }).actions.length, 3, '팟캐스트만 있어도 곡이 없으면 대안 표시');
});
test('검색: 결과가 있거나 실패했을 때는 0개로 취급하지 않음', () => {
  const ok = searchOutcome({ source: 'all', adFree: true, counts: { local: 2, audius: 12, podcast: 8 } });
  assert.deepEqual([ok.text, ok.actions, ok.probe], ['광고 없는 곡 14개 · 내 파일 2개 포함 · 팟캐스트 8개', [], false]);
  const bad = searchOutcome({ source: 'all', adFree: true, counts: { local: 0, audius: 'fail' } });
  assert.ok(!bad.zero && !bad.probe); assert.match(bad.text, /불러오지 못했어요/);
  const off = searchOutcome({ source: 'all', adFree: false, counts: { local: 0, audius: 0, youtube: 5 } });
  assert.deepEqual([off.text, off.actions, off.probe], ['광고 없는 곡 0개 · YouTube 5개', ['similar', 'files'], false]);
  assert.deepEqual(searchOutcome({ source: 'podcast', adFree: true, counts: { podcast: 0 } }).actions, ['similar', 'youtube', 'files']);
  assert.equal(searchOutcome({ source: 'local', adFree: true, counts: { local: 3 } }).text, '내 파일 3개');
});
test('비슷한 곡: 검색어에서 장르 추정, 모르면 취향으로', () => {
  assert.deepEqual(similarPlan('비 오는 날 재즈', none).moods, ['재즈', '비 오는 날']);
  assert.equal(similarPlan('운동할 때 듣는 힙합', none).genres[0], 'Hip-Hop/Rap');
  assert.equal(similarPlan('새벽 감성 발라드', none).genres[0], 'R&B/Soul');
  assert.ok(!similarPlan('비밀번호', none).guessed && !similarPlan('손가락', none).guessed && !similarPlan('기록', none).guessed, '단어 일부는 무시');
  assert.deepEqual(similarPlan('아이유', none, 'Lo-Fi'), { guessed: false, moods: [], genres: ['Lo-Fi'] });
  assert.equal(similarPlan('아이유', tasteOf([], [], makeTaste(['focus'], ['Jazz']))).genres[0], 'Jazz');
  for (const q of ['재즈', '로파이', '힙합', '알앤비', '발라드', '클래식', '록', '기타', '하우스', '케이팝', '시티팝', '운동', '공부', '수면', '비', '파티', '카페', '이별', '새벽', '아침']) {
    const p = similarPlan(q, none); assert.ok(p.guessed, q); assert.ok(p.genres.every((g) => GENRES.includes(g)), q);
  }
});

test('온보딩: 좋아요와 기록이 모두 없고 고른 적 없을 때만', () => {
  assert.ok(shouldOnboard({ taste: null, likes: [], history: [] }));
  assert.ok(!shouldOnboard({ taste: null, likes: [A('a')], history: [] }));
  assert.ok(!shouldOnboard({ taste: null, likes: [], history: [A('a')] }));
  assert.ok(!shouldOnboard({ taste: makeTaste(['focus']), likes: [], history: [] }), '완료 후 다시 안 뜸');
  assert.ok(!shouldOnboard({ taste: readTaste(JSON.parse(JSON.stringify(makeTaste()))), likes: [], history: [] }), '건너뛴 뒤에도 안 뜸');
});
test('취향 저장: 버전, 3개 제한, 모르는 값 제거', () => {
  const t = makeTaste(['focus', 'focus', 'x', 'drive', 'rain', 'sleep'], ['Jazz', '<b>', 'Jazz'], 5);
  assert.deepEqual(t, { version: TASTE_VERSION, moods: ['focus', 'drive', 'rain'], genres: ['Jazz'], skipped: false, at: 5 });
  assert.deepEqual(readTaste(JSON.parse(JSON.stringify(t))), t);
  assert.ok(makeTaste().skipped);
  for (const bad of [null, 'x', {}, { version: 'a' }]) assert.equal(readTaste(bad), null);
  assert.deepEqual(readTaste({ version: 1, moods: 'x', genres: null }).moods, []);
  assert.equal(MOODS.length, 8);
  for (const m of MOODS) { assert.ok(m.genres.every((g) => GENRES.includes(g)), m.id); assert.ok(m.mixes.every((x) => MIXES.some((y) => y.id === x)), m.id); }
  assert.ok(PICK_GENRES.every((g) => GENRES.includes(g)));
});
test('취향 반영: 추천 곡, 이유, 믹스 순서가 바로 바뀜', () => {
  const chosen = makeTaste(['drive', 'workout', 'party'], ['Jazz']), t = tasteOf([], [], chosen);
  assert.equal(t.genres[0], 'Jazz');
  assert.equal(tasteWeights(chosen).genres.get('Electronic'), 3);
  const pool = [...Array.from({ length: 20 }, (_, i) => A(`p${i}`, { genre: 'Classical' })), ...Array.from({ length: 10 }, (_, i) => A(`j${i}`, { genre: 'Jazz' }))];
  const list = pick(pool, { taste: t, seed: 3, limit: 10 });
  assert.ok(list.filter((x) => x.genre === 'Jazz').length >= 8);
  assert.equal(list.find((x) => x.genre === 'Jazz').why, '좋아하는 재즈');
  assert.ok(pick(pool, { taste: none, seed: 3, limit: 10 }).filter((x) => x.genre === 'Jazz').length < 8);
  assert.notDeepEqual(orderMixes(MIXES, t).map((m) => m.id), MIXES.map((m) => m.id));
  const calm = tasteOf([], [], makeTaste(['sleep', 'rain', 'evening']));
  assert.deepEqual(new Set(orderMixes(MIXES, calm).slice(0, 4).map((m) => m.id)), new Set(calm.mixes), '고른 무드의 믹스가 맨 앞');
  const later = tasteOf(Array.from({ length: 6 }, (_, i) => A(`r${i}`, { genre: 'Rock' })), [], chosen);
  assert.equal(later.genres[0], 'Rock', '좋아요가 쌓이면 실제 기록이 앞섬');
});

test('홈 이어 듣기: 듣던 곡, 없으면 최근 곡, 팟캐스트 위치', () => {
  const pod = { source: 'podcast', id: '7', title: 'e' };
  assert.equal(resumeOf({ current: undefined, history: [] }), null);
  assert.deepEqual(resumeOf({ current: A('a'), history: [pod], at: 61.7 }).pos, 61);
  assert.deepEqual(resumeOf({ current: undefined, history: [pod], podPos: { 7: 90 } }), { track: pod, pos: 90, fromHistory: true });
});
test('배지: 소스가 섞인 목록에서만', () => {
  assert.ok(!showBadges([A('a'), A('b')])); assert.ok(!showBadges([]));
  assert.ok(showBadges([A('a'), { source: 'youtube' }]));
});
test('저장해 둔 결과: 최근 24개, 일주일, 빈 결과는 저장 안 함', () => {
  let box = {};
  for (let i = 0; i < 40; i += 1) box = cachePut(box, `/api/${i}`, [A('a', { desc: 'x'.repeat(900) })], 1000 + i);
  assert.equal(Object.keys(box).length, 24);
  assert.ok(box['/api/39'] && !box['/api/0']); assert.equal(box['/api/39'].data[0].desc.length, 200);
  assert.equal(cachePut(box, '/api/z', []), box);
  assert.deepEqual(freshCache(box, 1000 + 8 * 864e5), {});
  assert.deepEqual(freshCache({ bad: 1, worse: { at: 1 } }, 2), {});
});
test('색: 노란색은 재생 버튼, 선택 상태에만', () => {
  const css = readFileSync('public/style.css', 'utf8');
  const used = [...css.matchAll(/([^{}]+)\{[^{}]*var\(--hot\)[^{}]*\}/g)].map((m) => m[1].trim());
  assert.ok(used.length);
  for (const s of used) assert.match(s, /aria-pressed=true|aria-selected=true|:checked|\.big|\.row\.on/, s);
});
