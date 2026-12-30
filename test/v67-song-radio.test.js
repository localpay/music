import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { mixRadio, radioQueries, split, youtubeMusicRadio } from '../public/radio.js';

test('라디오: 제목과 채널에서 가수와 곡 이름을 나눔', () => {
  assert.deepEqual(split('F.I.A - 나는 일어섭니다 (Official MV)', 'FIA Official'), { who: 'F.I.A', name: '나는 일어섭니다' });
  assert.deepEqual(split('은혜 - 손경민', '손경민'), { who: '손경민', name: '은혜' });
  assert.deepEqual(split('시간을 뚫고 | WELOVE', '위러브'), { who: '위러브', name: '시간을 뚫고' });
  assert.equal(split('Song', 'Adele - Topic').who, 'Adele');
});
test('라디오: 태그와 주제로 분위기를 정하고 언어에 맞게 검색', () => {
  assert.deepEqual(radioQueries({ title: '은혜', artist: '손경민', tags: ['찬양'] }), { artist: '손경민', similar: '찬양 CCM' });
  assert.equal(radioQueries({ title: 'Blue', artist: 'Trio', topics: ['https://en.wikipedia.org/wiki/Jazz'] }).similar, 'jazz');
  assert.equal(radioQueries({ title: '노래', artist: '가수', tags: ['가수', '노래'] }).similar, '인기 가요');
});
const v = (id, title, artist = 'x' + id, over = {}) => ({ source: 'youtube', id, title, artist, duration: 200, ...over });
test('라디오: 같은 노래, 라이브, 짧거나 긴 영상과 중복을 빼고 2:1로 섞음', () => {
  const out = mixRadio({ id: 's', title: 'F.I.A - 나는 일어섭니다', artist: 'FIA' },
    [v('s', '원곡'), v('1', '나는 일어섭니다 피아노 커버'), v('2', '가'), v('3', '나', 'x', { live: true }), v('4', '다', 'x', { duration: 3600 }), v('5', '라', 'x', { duration: 40 }), v('6', '마'), v('7', '바')],
    [v('2', '가'), v('8', 'F.I.A - 다른 곡', 'FIA')]);
  assert.deepEqual(out.map((t) => t.id), ['2', '6', '8', '7']);
});
test('라디오: 공식 API만 검색 2번으로 부르고 24시간 보관, 한쪽이 실패해도 이어짐', async () => {
  const old = [globalThis.fetch, globalThis.caches], seen = [];
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  globalThis.fetch = async (u) => {
    const url = new URL(u); seen.push(url);
    if (url.pathname.endsWith('/search')) return url.searchParams.get('q') === '손경민' ? new Response('{}', { status: 500 }) : Response.json({ items: [{ id: { videoId: 'bbbbbbbbbbb' } }] });
    const id = url.searchParams.get('id');
    return Response.json({ items: [{ id, snippet: { title: id[0] === 'a' ? '은혜' : '충만', channelTitle: '손경민', tags: ['ccm'] }, contentDetails: { duration: 'PT4M' }, status: { embeddable: true } }] });
  };
  try {
    const call = (q, env = { YOUTUBE_API_KEY: 'k' }) => worker.fetch(new Request(`https://w.test/api/radio?${q}`), env, { waitUntil() {} });
    const res = await call('v=aaaaaaaaaaa');
    assert.deepEqual((await res.json()).tracks.map((t) => t.id), ['bbbbbbbbbbb']);
    assert.ok(seen.every((u) => u.hostname === 'www.googleapis.com')); assert.equal(seen.filter((u) => u.pathname.endsWith('/search')).length, 2);
    assert.match(res.headers.get('cache-control'), /86400/);
    assert.equal((await call('v=bad')).status, 400); assert.equal((await call('q=')).status, 400); assert.equal((await call('q=a', {})).status, 503);
  } finally { [globalThis.fetch, globalThis.caches] = old; }
});
test('YouTube Music 라디오 링크: 올바른 영상 번호만', () => {
  assert.equal(new URL(youtubeMusicRadio('HsCp5LG_zNE')).hostname, 'music.youtube.com'); assert.equal(youtubeMusicRadio('x&list=1'), null);
});
