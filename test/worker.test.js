import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

const cached = new Map();
globalThis.caches = { default: { match: async (k) => cached.get(k.url)?.clone(), put: async (k, v) => cached.set(k.url, v) } };
const call = async (path, env = { YOUTUBE_API_KEY: 'k' }) => {
  const r = await worker.fetch(new Request(`https://a.dev${path}`), env, { waitUntil() {} });
  return { status: r.status, body: await r.json() };
};

test('유튜브 검색은 외부 재생이 막힌 영상을 제외하고 키를 노출하지 않음', async () => {
  let n = 0;
  globalThis.fetch = async (u) => {
    n += 1;
    const url = new URL(u);
    if (url.pathname.endsWith('/search')) return Response.json({ items: [{ id: { videoId: 'a' } }, { id: { videoId: 'b' } }] });
    const v = (id, embeddable) => ({ id, status: { embeddable }, contentDetails: { duration: 'PT3M' }, snippet: { title: id, channelTitle: '가수 - Topic', thumbnails: {} } });
    return Response.json({ items: [v('b', false), v('a', true)] });
  };
  const { body } = await call('/api/search?q=IU');
  assert.equal(body.tracks.length, 1);
  assert.equal(body.tracks[0].artist, '가수');
  assert.ok(!JSON.stringify(body).includes('key='));
  await call('/api/search?q=iu%20');
  assert.equal(n, 2, '같은 검색은 캐시 사용');
});
test('검색 한도 초과 안내', async () => {
  globalThis.fetch = async () => Response.json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 });
  assert.equal((await call('/api/search?q=other')).status, 429);
});
test('Audius는 유료 제한 곡을 제외', async () => {
  globalThis.fetch = async () => Response.json({ data: [
    { id: 'YmJWK', title: 't', user: { name: 'u' }, duration: 9, permalink: '/u/t', is_streamable: true, is_stream_gated: false, artwork: { '480x480': 'x' } },
    { id: 'g', title: 'g', is_stream_gated: true }] });
  const { body } = await call('/api/search?source=audius&q=lofi', {});
  assert.equal(body.tracks.length, 1);
  assert.match(body.tracks[0].stream, /\/tracks\/YmJWK\/stream\?app_name=/);
});
test('팟캐스트: 인기 목록과 회차', async () => {
  globalThis.fetch = async (u) => String(u).includes('toppodcasts')
    ? Response.json({ feed: { entry: { 'im:name': { label: '손에 잡히는 경제' }, 'im:artist': { label: 'MBC' }, 'im:image': [{ label: 'https://x/a.jpg/170x170bb.png' }], id: { attributes: { 'im:id': '437788220' } } } } })
    : Response.json({ results: [{ kind: 'podcast', collectionId: 1 }, { trackId: 1000809867067, trackName: 'e', collectionName: 'c', episodeUrl: 'http://x/e.mp3', episodeContentType: 'audio', trackTimeMillis: 1347000 }] });
  assert.deepEqual((await call('/api/podcasts')).body.tracks, [{ id: '437788220', title: '손에 잡히는 경제', artist: 'MBC', art: 'https://x/a.jpg/400x400bb.png' }]);
  const { tracks } = (await call('/api/podcast?id=437788220')).body;
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].stream, 'https://x/e.mp3');
  assert.equal(tracks[0].duration, 1347);
});
