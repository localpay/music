import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { toStation } from '../src/stations.js';
import { cleanTrack } from '../public/track.js';
import { castDescriptor } from '../public/cast-policy.js';
import { isAdFree } from '../public/sources.js';

const uuid = (n) => `9b8512b7-436d-4da8-8777-${String(n).padStart(12, '0')}`;
const st = (n, over = {}) => ({ stationuuid: uuid(n), name: `방송 ${n}`, url: `https://a${n}.test/live`, url_resolved: `https://a${n}.test/live`, homepage: 'http://h.test/', favicon: '', tags: 'christian,worship', countrycode: 'US', clickcount: n, hls: 0, lastcheckok: 1, ...over });

test('방송국 변환: https 방송은 재생, http 방송은 홈페이지 안내, 서명 주소와 재중계는 제외', () => {
  const t = toStation(st(1, { url_resolved: 'https://s.test:8443/live.m3u8', hls: 1, countrycode: 'KR' }));
  assert.equal(t.stream, 'https://s.test:8443/live.m3u8'); assert.equal(t.live, true); assert.equal(t.hls, true); assert.match(t.artist, /대한민국|한국/);
  const w = toStation(st(2, { url_resolved: 'http://mlive2.febc.net:1935/live/seoulfm/playlist.m3u8' }));
  assert.equal(w.outside, true); assert.equal(w.stream, ''); assert.equal(w.link, 'https://h.test/');
  for (const u of ['https://k.test/a.m3u8?Policy=x&Signature=y', 'https://k.test/a.m3u8?token=z', 'https://lhttp-hw.qtfm.cn/live/1/64k.mp3', 'javascript:alert(1)', 'https://u:p@k.test/']) assert.equal(toStation(st(3, { url_resolved: u })), null, u);
});
test('방송국 곡: 광고 없음으로 표시하지 않고, 형식이 다르면 버리고, Cast로 보내지 않음', () => {
  const t = toStation(st(1));
  assert.equal(isAdFree(t), false); assert.equal(castDescriptor(t), null);
  assert.equal(cleanTrack({ ...t, stream: 'http://a.test/' }), null); assert.equal(cleanTrack({ ...t, id: '../x' }), null);
});
async function call(path, reply) {
  const old = [globalThis.fetch, globalThis.caches], seen = [];
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  globalThis.fetch = async (u, init) => { const url = new URL(u); seen.push([url, init]); return reply(url); };
  try { const res = await worker.fetch(new Request(`https://w.test${path}`), {}, { waitUntil() {} }); return { seen, status: res.status, body: await res.json() }; } finally { [globalThis.fetch, globalThis.caches] = old; }
}
test('찬양 라디오 목록: 한국 방송 먼저, 중복 제거, 한 서버가 멈추면 다음 서버, 앱 이름을 밝힘', async () => {
  const r = await call('/api/stations?q=', (u) => {
    if (u.hostname.startsWith('de1')) return new Response('', { status: 503 });
    return Response.json(u.searchParams.get('countrycode') === 'KR' ? [st(1, { name: 'CBS JOY4U', countrycode: 'KR', tags: 'ccm' }), st(2, { name: '가요 FM', countrycode: 'KR', tags: 'kpop' })] : [st(50), st(60)]);
  });
  assert.deepEqual(r.body.tracks.map((t) => t.title), ['CBS JOY4U', '방송 60', '방송 50']);
  assert.ok(r.seen.every(([u, i]) => u.hostname.endsWith('.api.radio-browser.info') && /WaveRoom/.test(i.headers['User-Agent'])));
});
test('찬양 라디오: 다른 장르는 영어 태그로도 찾고, 모두 실패하면 안내, 잘못된 번호 거절', async () => {
  const r = await call('/api/stations?q=재즈', () => Response.json([]));
  assert.ok(r.seen.some(([u]) => u.searchParams.get('name') === '재즈')); assert.ok(r.seen.some(([u]) => u.searchParams.get('tag') === 'jazz'));
  assert.equal((await call('/api/stations?q=', () => new Response('', { status: 500 }))).status, 502);
  const bad = await call('/api/station-play?id=../x', () => Response.json({})); assert.equal(bad.status, 400); assert.equal(bad.seen.length, 0);
});
