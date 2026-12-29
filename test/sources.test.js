// 새 음원 소스 테스트. 실제 API를 부르지 않고 test/fixtures의 응답만 사용
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/worker.js';
import * as audius from '../src/sources/audius.js';
import * as jamendo from '../src/sources/jamendo.js';
import * as openverse from '../src/sources/openverse.js';
import * as archive from '../src/sources/archive.js';
import { GENRE_MAP, toGenre } from '../src/sources/genres.js';
import { enabledSources, getter, takeCall, ADAPTERS } from '../src/sources/index.js';
import { allowedFor, parseLicense } from '../public/license.js';
import { cleanTrack } from '../public/track.js';
import { expandQuery } from '../public/terms.js';
import { badgeOf, balance, dedupeSongs, showBadges } from '../public/sources.js';
import { searchOutcome } from '../public/search-state.js';
import { pick, tasteOf } from '../public/recommend.js';
import { GENRES } from '../public/mixes.js';

const fx = (n) => JSON.parse(readFileSync(`test/fixtures/${n}.json`, 'utf8'));
const KEYS = { JAMENDO_CLIENT_ID: 'jam-key', OPENVERSE_CLIENT_ID: 'ov-id', OPENVERSE_CLIENT_SECRET: 'ov-secret' };
const FIELDS = ['source', 'id', 'title', 'artist', 'art', 'duration', 'stream', 'link', 'genre', 'license', 'licenseUrl', 'attribution', 'adFree'];

// 가짜 인터넷: 주소별 응답. 부른 주소를 기록
let calls = [], store = new Map();
function net(over = {}) {
  calls = []; store = new Map(); openverse.forgetToken();
  globalThis.caches = { default: { match: async (k) => store.get(k.url)?.clone(), put: async (k, v) => { store.set(k.url, v); } } };
  globalThis.fetch = async (u, init = {}) => {
    const url = new URL(u); calls.push({ url, init });
    for (const [k, v] of Object.entries(over)) if (url.href.includes(k)) return typeof v === 'function' ? v(url, init) : v;
    if (url.hostname === 'api.jamendo.com') return Response.json(fx('jamendo'));
    if (url.pathname.includes('/auth_tokens/')) return Response.json({ access_token: 'tok', expires_in: 36000 });
    if (url.hostname === 'api.openverse.org') return Response.json(fx('openverse'));
    if (url.pathname === '/advancedsearch.php') return Response.json(fx('archive-search'));
    if (url.pathname === '/metadata/DWK123') return Response.json(fx('archive-item'));
    if (url.hostname === 'api.audius.co') return Response.json({ data: [{ id: 'Aa1', title: 'A', user: { name: 'u' }, duration: 100, license: null }, { id: 'Aa2', title: 'B', user: { name: 'u' }, duration: 100, license: 'Attribution CC BY', genre: 'Pop' }, { id: 'Aa3', title: 'C', user: { name: 'v' }, duration: 100, license: 'All rights reserved' }] });
    return new Response('no', { status: 404 });
  };
}
const call = async (path, env = KEYS) => { const r = await worker.fetch(new Request(`https://a.dev${path}`), env, { waitUntil() {} }); return { status: r.status, body: await r.json(), age: r.headers.get('cache-control') }; };

test('Jamendo: 공통 형식 변환, 키처럼 보이는 값 제거, 라이선스 없는 곡 제외', async () => {
  net();
  const { body } = await call('/api/search?source=jamendo&q=rain');
  assert.equal(body.tracks.length, 2);
  const [t] = body.tracks;
  for (const f of FIELDS) assert.ok(f in t, f);
  assert.deepEqual([t.id, t.title, t.artist, t.duration, t.genre, t.license, t.adFree], ['1848357', 'Rain on Glass', 'Blue Room', 205, 'Jazz', 'CC BY-NC-ND 3.0', true]);
  assert.equal(t.link, 'https://www.jamendo.com/track/1848357');
  assert.equal(t.stream, 'https://prod-1.storage.jamendo.com/?trackid=1848357&format=mp32');
  assert.ok(!/SECRET|jam-key/.test(JSON.stringify(body)));
  assert.equal(calls[0].url.searchParams.get('client_id'), 'jam-key');
  assert.throws(() => jamendo.convert({ headers: { status: 'failed', error_message: 'bad' } }), /bad/);
});
test('Openverse: 밀리초 변환, music만, 재생할 수 없는 주소와 라이선스 없는 곡 제외, 토큰 재사용', async () => {
  net();
  const { body } = await call('/api/search?source=openverse&q=night');
  assert.deepEqual(body.tracks.map((t) => t.title), ['Night Train', 'Free Prelude']);
  assert.deepEqual([body.tracks[0].duration, body.tracks[0].license, body.tracks[1].license, body.tracks[1].genre], [214, 'CC BY-SA 3.0', 'CC0', 'Classical']);
  await call('/api/search?source=openverse&q=other');
  assert.equal(calls.filter((c) => c.url.pathname.includes('auth_tokens')).length, 1);
  const s = calls.find((c) => c.url.pathname === '/v1/audio/');
  assert.equal(s.url.searchParams.get('category'), 'music'); assert.equal(s.init.headers.authorization, 'Bearer tok');
  assert.ok(!/tok"|ov-secret/.test(JSON.stringify(body)));
});
test('Internet Archive: 라이선스가 분명한 음반만, 곡 고르기, 음반 하나가 실패해도 나머지 표시', async () => {
  net();
  const { body, status } = await call('/api/search?source=archive&q=downtown');
  assert.equal(status, 200);
  assert.deepEqual(body.tracks.map((t) => t.title), ['Downtown Irony', 'April Showers', '04 #Long?']);
  const [t] = body.tracks;
  assert.deepEqual([t.duration, t.genre, t.license, t.artist], [261, 'Hip-Hop/Rap', 'CC BY-NC-ND 3.0', 'ProleteR']);
  assert.equal(body.tracks[2].stream, 'https://archive.org/download/DWK123/disc%202/04%20%23Long%3F.mp3');
  assert.ok(!calls.some((c) => c.url.pathname.includes('wh028')), 'Sampling 라이선스는 조회하지 않음');
  const item = fx('archive-item');
  for (const bad of [{ licenseurl: undefined }, { licenseurl: 'http://example.com/mine' }, { collection: ['opensource'] }, { 'access-restricted-item': 'true' }]) assert.deepEqual(archive.convert({ ...item, metadata: { ...item.metadata, ...bad } }), []);
  assert.deepEqual(archive.safeWords('a) OR licenseurl:* NOT "b"'), ['a', 'licenseurl', 'b'], '검색 문법 주입 차단');
});
test('Audius: 라이선스 표시가 없으면 "광고 없음"이라고 적지 않음', async () => {
  net();
  const { body } = await call('/api/search?source=audius&q=a');
  assert.deepEqual(body.tracks.map((t) => [t.license, t.adFree]), [['', false], ['CC BY', true], ['All rights reserved', true]]);
  assert.equal(badgeOf(body.tracks[0]), 'Audius · 라이선스 미표기');
  assert.equal(badgeOf(body.tracks[1]), '광고 없음 · Audius');
  assert.ok(showBadges(body.tracks));
  assert.equal(audius.convert({ data: [{ id: 'g', is_stream_gated: true }] }).length, 0);
});

test('라이선스 해석: 아는 것만, 나머지는 추측하지 않음', () => {
  const p = (v) => parseLicense(v)?.name ?? null;
  assert.equal(p('http://creativecommons.org/licenses/by-nc-sa/2.5/es/'), 'CC BY-NC-SA 2.5');
  assert.equal(p('http://creativecommons.org/licenses/by-nd-nc/1.0/'), 'CC BY-NC-ND 1.0');
  assert.equal(p('Attribution NonCommercial CC BY-NC'), 'CC BY-NC');
  assert.equal(p('https://creativecommons.org/publicdomain/zero/1.0/'), 'CC0');
  for (const v of ['', null, 'free', 'http://creativecommons.org/licenses/sampling+/1.0/', 'http://creativecommons.org/licenses/nc-sampling+/1.0/', 'http://evil.com/licenses/by/3.0/']) assert.equal(p(v), null, v);
  assert.equal(parseLicense('javascript:alert(1)//creativecommons.org/licenses/by/3.0/').url, 'https://creativecommons.org/licenses/by/3.0/', '주소는 확인된 형식만');
});
test('상업 모드: NC·미표기·Jamendo 제외, 질의에도 반영', async () => {
  net();
  assert.deepEqual((await call('/api/search?source=audius&q=a&use=commercial')).body.tracks.map((t) => t.license), ['CC BY']);
  assert.deepEqual((await call('/api/search?source=openverse&q=a&use=commercial')).body.tracks.map((t) => t.title), ['Free Prelude']);
  assert.equal(calls.at(-1).url.searchParams.get('license_type'), 'commercial');
  assert.deepEqual((await call('/api/search?source=jamendo&q=a&use=commercial')).body, { tracks: [], disabled: true });
  assert.equal((await call('/api/search?source=archive&q=a&use=commercial')).body.tracks.length, 0);
  assert.match(calls.find((c) => c.url.pathname === '/advancedsearch.php').url.searchParams.get('q'), /NOT licenseurl:\*nc\*/);
  assert.ok(allowedFor({ source: 'podcast' }, 'commercial') && allowedFor({ source: 'jamendo', license: 'CC BY-NC' }, 'personal'));
});
test('출처 표시: 제목, 아티스트, 라이선스, 원본 링크', async () => {
  net();
  const [t] = (await call('/api/search?source=jamendo&q=rain')).body.tracks;
  assert.equal(t.attribution, '"Rain on Glass" - Blue Room (CC BY-NC-ND 3.0), Jamendo https://www.jamendo.com/track/1848357');
  assert.equal(t.licenseUrl, 'https://creativecommons.org/licenses/by-nc-nd/3.0/');
  const forged = cleanTrack({ ...t, license: '', licenseUrl: '', attribution: '내 곡', adFree: true });
  assert.equal(forged, null, '라이선스를 지운 곡은 방이나 가져오기에서도 거절');
});
test('음원 주소: 허용된 곳만 통과', () => {
  const base = { source: 'jamendo', id: '1', title: 't', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' };
  const ok = (stream, x = {}) => Boolean(cleanTrack({ ...base, ...x, stream }));
  assert.ok(ok('https://prod-1.storage.jamendo.com/?trackid=1'));
  for (const u of ['http://prod-1.storage.jamendo.com/', 'https://evil.com/?storage.jamendo.com', 'https://storage.jamendo.com.evil.com/', 'https://a@storage.jamendo.com/', 'https://storage.jamendo.com:8443/', 'https://169.254.169.254/', 'javascript:1', '']) assert.ok(!ok(u), u);
  assert.ok(ok('https://ia800.us.archive.org/1/x.mp3', { source: 'archive', id: 'item~a1' }));
  assert.ok(!ok('https://archive.org/x.mp3', { source: 'archive', id: '../x~a1' }));
  assert.equal(cleanTrack({ ...base, stream: 'https://prod-1.storage.jamendo.com/', art: 'https://evil.com/a.png' }).art, '');
});
test('서버는 정해진 공식 API로만 나감 (SSRF 차단)', async () => {
  net();
  for (const a of Object.values(ADAPTERS)) await assert.rejects(getter(a)('https://169.254.169.254/latest'), /허용되지 않은/, a.id);
  await assert.rejects(getter(ADAPTERS.archive)('http://archive.org/x'), /허용되지 않은/);
  assert.equal(calls.length, 0);
  await getter(ADAPTERS.archive)('https://archive.org/metadata/DWK123');
  assert.equal(calls[0].init.redirect, 'manual');
});

test('키가 없으면 그 소스만 조용히 꺼짐', async () => {
  net();
  assert.deepEqual((await call('/api/sources', {})).body.tracks, ['audius', 'archive', 'commons']);
  assert.deepEqual((await call('/api/sources')).body.tracks, ['audius', 'jamendo', 'openverse', 'archive', 'commons']);
  assert.deepEqual(enabledSources({ OPENVERSE_CLIENT_ID: 'only-id' }), ['audius', 'archive', 'commons']);
  for (const s of ['jamendo', 'openverse', 'freesound']) {
    const r = await call(`/api/search?source=${s}&q=a`, {});
    assert.deepEqual([r.status, r.body, r.age], [200, { tracks: [], disabled: true }, 'no-store'], '나중에 키를 넣으면 바로 켜지도록 캐시하지 않음');
  }
  assert.equal(calls.length, 0);
  assert.equal((await call('/api/search?source=audius&q=a', {})).body.tracks.length, 3);
});
test('한 소스가 실패하거나 느려도 나머지는 정상, 오류에 키가 새지 않음', async () => {
  net({ 'api.jamendo.com': new Response('err', { status: 500 }), 'api.openverse.org': () => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); } });
  const log = console.error; const logs = []; console.error = (...a) => logs.push(a.join(' '));
  const r = await Promise.all(['audius', 'jamendo', 'openverse', 'archive'].map((s) => call(`/api/search?source=${s}&q=zz`)));
  console.error = log;
  assert.deepEqual(r.map((x) => x.status), [200, 502, 504, 200]);
  assert.match(r[2].body.error, /늦어/);
  assert.ok(!/jam-key|ov-secret/.test(JSON.stringify(r) + logs));
  const o = searchOutcome({ source: 'all', adFree: true, sources: ['audius', 'jamendo', 'openverse', 'archive'], counts: { local: 0, audius: 9, jamendo: 'fail', openverse: undefined, archive: 4, plain: 2 } });
  assert.equal(o.text, '광고 없는 곡 11개 · Audius 9 · Jamendo 응답 없음 · Openverse 찾는 중 · Internet Archive 4 · 라이선스 미표기 2개 별도');
});
test('Worker 캐시 재사용, 소스별 호출 제한', async () => {
  net();
  const a = await call('/api/search?source=jamendo&q=Same');
  const n = calls.length; await call('/api/search?source=jamendo&q=same%20');
  assert.equal(calls.length, n); assert.equal(a.age, 'public, max-age=3600', 'Jamendo는 짧게');
  const r = Array.from({ length: 4 }, () => takeCall('t', 3, 0));
  assert.deepEqual(r, [true, true, true, false]); assert.ok(takeCall('t', 3, 61000));
});
test('만료된 Jamendo 주소 새로 받기', async () => {
  net();
  assert.equal((await call('/api/refresh?source=jamendo&id=1848357,2,bad')).body.tracks.length, 2);
  assert.equal(calls[0].url.searchParams.get('id'), '1848357 2');
  assert.equal((await call('/api/refresh?source=archive&id=1')).status, 400);
  assert.equal((await call('/api/genre?source=constructor&genre=Pop')).status, 400);
});

test('중복 제거: 제목·아티스트·재생 시간', () => {
  const t = (source, id, title, artist, duration) => ({ source, id, title, artist, duration });
  const out = dedupeSongs([t('audius', '1', 'Night Train (feat. Jo)', 'The Ones', 214), t('jamendo', '2', 'night train', 'the ones', 216), t('openverse', '3', 'Night Train', 'The Ones', 260), t('archive', '4', 'Night Train (Remix)', 'The Ones', 214), t('archive', '5', 'Night Train', 'Other', 214), t('archive', '6', 'Untitled', '', 90), t('archive', '7', 'Untitled', '', 90)]);
  assert.deepEqual(out.map((x) => x.id), ['1', '3', '4', '5', '6', '7'], '길이·리믹스·가수가 다르면 다른 곡');
});
test('한국어 검색어 넓히기: 무드는 영어로, 가수·곡명은 원문만', async () => {
  assert.deepEqual(expandQuery('비 오는 날 재즈').words, ['rain', 'jazz', 'piano']);
  assert.ok(!expandQuery('비 오는 날 재즈').named && !expandQuery('잔잔한 카페 음악').named);
  for (const q of ['아이유', '아이유 밤편지', '비밀번호 486', '잔나비 주저하는 연인들을 위해']) assert.ok(expandQuery(q).named, q);
  net(); await call(`/api/search?source=jamendo&q=${encodeURIComponent('비 오는 날 재즈')}`);
  assert.deepEqual(calls.map((c) => c.url.searchParams.get('search') || c.url.searchParams.get('fuzzytags')), ['비 오는 날 재즈', 'rain jazz piano']);
  net(); await call(`/api/search?source=jamendo&q=${encodeURIComponent('아이유')}`);
  assert.equal(calls.length, 1);
});
test('장르 매핑표: 공통 장르를 모두 다루고, 소스 태그를 되돌림', () => {
  for (const g of GENRES) assert.ok(GENRE_MAP[g]?.jamendo && GENRE_MAP[g].archive.length, g);
  assert.deepEqual([['Instrumental Hip-Hop', 'jazz'], ['chillout'], ['deep house'], ['r&b'], ['indie', 'pop'], ['xyz'], undefined].map(toGenre), ['Hip-Hop/Rap', 'Lo-Fi', 'Deep House', 'R&B/Soul', 'Alternative', '', '']);
});
test('추천 비율: 한 소스 절반, 한 아티스트 두 곡까지, 이유에 소스 표시', () => {
  const T = (source, i, x = {}) => ({ source, id: `${source}${i}`, title: `${source}${i}`, artist: `${source}${i}`, duration: 200, genre: 'Classical', ...x });
  const pool = [...Array.from({ length: 40 }, (_, i) => T('audius', i)), ...Array.from({ length: 10 }, (_, i) => T('jamendo', i)), ...Array.from({ length: 10 }, (_, i) => T('archive', i, { artist: 'same' }))];
  const out = pick(pool, { taste: tasteOf([], []), seed: 5, limit: 20, tone: '잔잔한' });
  const n = (s) => out.filter((t) => t.source === s).length;
  assert.equal(out.length, 20); assert.ok(n('jamendo') >= 6, `jamendo ${n('jamendo')}`); assert.ok(n('archive') <= 2);
  assert.equal(out.find((t) => t.source === 'jamendo').why, 'Jamendo에서 찾은 잔잔한 클래식');
  assert.equal(balance(pool, { limit: 16 }).filter((t) => t.source === 'audius').length, 8);
  assert.equal(balance(pool.slice(0, 40), { limit: 30 }).length, 30, '한 소스뿐이면 상한 없이 채움');
});
test('검색 결과 0개: 모든 소스가 끝난 뒤에만 대안 버튼 표시', () => {
  const at = (counts) => searchOutcome({ source: 'all', adFree: true, sources: ['audius', 'jamendo'], counts: { local: 0, ...counts } });
  assert.equal(at({ audius: 0 }).text, '찾는 중이에요.');
  assert.deepEqual(at({ audius: 0, jamendo: 0, probe: 5 }).actions, ['similar', 'youtube', 'files']);
  assert.equal(at({ audius: 9, jamendo: 11 }).text, '광고 없는 곡 20개 · Audius 9 · Jamendo 11');
  assert.equal(at({ audius: 'fail', jamendo: 'fail' }).actions.length, 0);
});
