import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { cleanTrack } from '../public/track.js';
import { matchLocal } from '../public/local-files.js';
import { youtubeMusicUrl } from '../public/youtube-music.js';

const video = (id, live, embeddable = true) => ({ id, snippet: { title: id, channelTitle: '채널', liveBroadcastContent: live }, contentDetails: { duration: 'P0D' }, status: { embeddable } });
async function call(path) {
  const seen = [], put = [], old = [globalThis.fetch, globalThis.caches];
  globalThis.caches = { default: { match: async () => undefined, put: async (k) => { put.push(k.url); } } };
  globalThis.fetch = async (u) => {
    const url = new URL(u); seen.push(url);
    return Response.json(url.pathname.endsWith('/search') ? { items: ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'].map((videoId) => ({ id: { videoId } })) } : { items: [video('aaaaaaaaaaa', 'live'), video('bbbbbbbbbbb', 'none'), video('ccccccccccc', 'live', false)] });
  };
  try {
    const res = await worker.fetch(new Request(`https://w.test${path}`), { YOUTUBE_API_KEY: 'k' }, { waitUntil() {} });
    return { seen, put, res, body: await res.json() };
  } finally { [globalThis.fetch, globalThis.caches] = old; }
}
test('라디오 검색: 방송 중이고 퍼갈 수 있는 라이브만, 검색 1번으로', async () => {
  const { seen, body, res, put } = await call('/api/search?source=youtube&live=1&q=재즈');
  assert.deepEqual(body.tracks.map((t) => [t.id, t.live]), [['aaaaaaaaaaa', true]]);
  assert.equal(seen.length, 2); assert.equal(seen[0].searchParams.get('eventType'), 'live'); assert.equal(seen[0].searchParams.get('videoCategoryId'), '10');
  assert.match(res.headers.get('cache-control'), /max-age=1800/); assert.match(put[0], /live=1/, '일반 검색과 따로 보관');
});
test('라디오 검색: 방송국 이름이면 음악 분류로 좁히지 않고, 일반 검색은 그대로', async () => {
  const a = await call('/api/search?source=youtube&live=1&q=기독교 라디오'), b = await call('/api/search?source=youtube&q=재즈');
  assert.equal(a.seen[0].searchParams.get('videoCategoryId'), null); assert.equal(b.seen[0].searchParams.get('eventType'), null);
  assert.equal(b.body.tracks.length, 2);
});
test('라이브 표시는 유튜브에만 남고, 내 파일로 바꾸거나 위치를 이어 붙이지 않음', () => {
  const t = cleanTrack({ source: 'youtube', id: 'aaaaaaaaaaa', title: '찬양 라디오', artist: 'A', live: true });
  assert.equal(t.live, true); assert.equal(cleanTrack({ source: 'audius', id: 'a1', title: 'x', live: true }).live, undefined);
  assert.equal(matchLocal(t, [{ source: 'local', id: '1', title: '찬양 라디오', artist: 'A' }]), null);
  assert.doesNotMatch(youtubeMusicUrl(t, 500), /[?&]t=/);
});
