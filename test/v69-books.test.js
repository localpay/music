import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/worker.js';
import { bibleBook, bookIdOf, bookQuery, filterChapters, toBook, toChapters } from '../public/books.js';
import { isAdFree, isSpoken } from '../public/sources.js';
import { tasteOf } from '../public/recommend.js';

const PD = 'http://creativecommons.org/publicdomain/mark/1.0/';
const f = (n, track, length = '06:42', over = {}) => [{ name: `${n}.mp3`, title: `제목 ${track}`, track: String(track), length, format: 'VBR MP3', ...over }, { name: `${n}_64kb.mp3`, title: `제목 ${track}`, track: String(track), length, format: '64Kbps MP3', ...over }, { name: `${n}_128kb.mp3`, title: `제목 ${track}`, track: String(track), length, ...over }];
const item = (over = {}, files = [...f('b_02', 2), ...f('b_01', 1), { name: 'b.m4b' }]) => ({ metadata: { identifier: 'b_librivox', title: 'Bible (WEB)', collection: ['librivoxaudio'], licenseurl: PD, ...over }, files });

test('오디오북: 책 정보에서 장을 순서대로, 데이터가 적은 파일로 고름', () => {
  const ts = toChapters(item());
  assert.deepEqual(ts.map((t) => t.title), ['제목 1', '제목 2']);
  assert.equal(ts[0].stream, 'https://archive.org/download/b_librivox/b_01_64kb.mp3'); assert.equal(ts[0].duration, 402); assert.equal(ts[0].artist, 'Bible (WEB)');
  assert.equal(bookIdOf(ts[0]), 'b_librivox'); assert.equal(isAdFree(ts[0]), true); assert.equal(isSpoken(ts[0]), true); assert.match(ts[0].attribution, /LibriVox/);
});
test('오디오북: 퍼블릭 도메인 표시가 없거나 LibriVox가 아니면 제외', () => {
  for (const m of [{ licenseurl: '' }, { licenseurl: 'http://creativecommons.org/licenses/by-nc/3.0/' }, { collection: ['opensource_audio'] }, { identifier: '../x' }]) assert.equal(toChapters(item(m)).length, 0, JSON.stringify(m));
  assert.equal(toBook({ identifier: 'a', title: 't' }), null);
  assert.equal(toBook({ identifier: 'a', title: 't', creator: '현진건', language: 'kor', runtime: '01:10:24', licenseurl: PD }).artist, '현진건 · 한국어 · 1시간');
});
test('오디오북 검색식: 한국어 성경 책 이름과 고전 제목을 영어로, 언어를 고르고, 문법 기호는 제거', () => {
  assert.match(bookQuery('요한복음', 'en'), /language:\(eng OR English\).*title:\(bible AND John\)/);
  assert.match(bookQuery('천로역정'), /Pilgrim AND Progress/); assert.match(bookQuery('성경'), /testament/);
  const evil = bookQuery('a) OR collection:(secret'); assert.doesNotMatch(evil, /collection:\(secret/); assert.match(evil, /^collection:librivoxaudio AND/);
  assert.equal(bibleBook('요한계시록'), 'Revelation'); assert.equal(bibleBook('예레미야애가 2장'), 'Lamentations');
});
test('책 안에서 장 찾기: 요한복음과 요한일서를 섞지 않고, 묶인 장도 찾음', () => {
  const ts = ['John 03', '1 John 3', 'Genesis 01', '3 John', 'Psalms 021-025', 'Psalm 119'].map((title) => ({ title }));
  const at = (q) => filterChapters(ts, q).map((t) => t.title);
  assert.deepEqual(at('요한복음 3장'), ['John 03']); assert.deepEqual(at('요한일서 3'), ['1 John 3']); assert.deepEqual(at('시편 23'), ['Psalms 021-025']); assert.deepEqual(at('시편'), ['Psalms 021-025', 'Psalm 119']); assert.deepEqual(at('gen'), ['Genesis 01']);
});
test('오디오북은 음악 취향에 섞이지 않음', () => {
  assert.deepEqual(tasteOf([], [{ source: 'book', id: 'a~b', artist: 'Bible', genre: 'x' }]).artists, []);
});
test('/api/books와 /api/book: archive.org만 부르고 잘못된 번호와 장애를 처리', async () => {
  const old = [globalThis.fetch, globalThis.caches]; let seen = [], ok = true;
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  globalThis.fetch = async (u) => { const url = new URL(u); seen.push(url); if (!ok) return new Response('', { status: 503 }); return Response.json(url.pathname.startsWith('/metadata') ? item() : { response: { docs: [{ identifier: 'b_librivox', title: 'B', licenseurl: PD }, { identifier: 'c', title: 'C' }] } }); };
  const call = async (p) => { const r = await worker.fetch(new Request(`https://w.test${p}`), {}, { waitUntil() {} }); return [r.status, await r.json()]; };
  try {
    assert.deepEqual((await call('/api/books?q=성경&lang=en'))[1].tracks.map((b) => b.id), ['b_librivox']);
    assert.equal((await call('/api/book?id=b_librivox'))[1].tracks.length, 2); assert.ok(seen.every((u) => u.hostname === 'archive.org'));
    seen = []; assert.equal((await call('/api/book?id=../x'))[0], 400); assert.equal(seen.length, 0);
    ok = false; assert.equal((await call('/api/books?q='))[0], 502);
  } finally { [globalThis.fetch, globalThis.caches] = old; }
  assert.match(readFileSync(new URL('../public/_headers', import.meta.url), 'utf8'), /connect-src[^;]*https:\/\/archive\.org/);
});
