// v6.3: 막힌 소스는 조용히 쉬게 하고, 붐비는 소스는 한 번 다시 시도
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/worker.js';
import { USER_AGENT, enabledSources, isResting, wakeAll } from '../src/sources/index.js';
import { forgetToken } from '../src/sources/openverse.js';
import { api } from '../public/data.js';

const ENV = { OPENVERSE_CLIENT_ID: 'i', OPENVERSE_CLIENT_SECRET: 's' };
const BUSY = { error: { code: 'cirrussearch-too-busy-error', info: 'Search is currently too busy.' } };
const challenge = () => new Response('<title>Just a moment...</title>', { status: 403, headers: { 'cf-mitigated': 'challenge', 'content-type': 'text/html' } });
let calls = [], store = new Map();
function net(reply) {
  calls = []; store = new Map(); wakeAll(); forgetToken();
  globalThis.caches = { default: { match: async (k) => store.get(k.url)?.clone(), put: async (k, v) => { store.set(k.url, v); } } };
  globalThis.fetch = async (u, init = {}) => { calls.push({ url: new URL(u), init }); return reply(new URL(u), calls.length); };
}
async function call(path) { const log = console.error; console.error = () => {}; try { const r = await worker.fetch(new Request(`https://a.dev${path}`), ENV, { waitUntil() {} }); return { status: r.status, body: await r.json(), age: r.headers.get('cache-control') }; } finally { console.error = log; } }

test('Openverse 접속 확인 화면: 오류 대신 쉬고, 반복해서 부르지 않음', async () => {
  net(challenge);
  const r = await call('/api/search?source=openverse&q=a');
  assert.deepEqual([r.status, r.body, r.age], [200, { tracks: [], disabled: true, paused: true }, 'no-store']);
  const n = calls.length;
  assert.equal((await call('/api/search?source=openverse&q=b')).body.paused, true);
  assert.equal(calls.length, n, '쉬는 동안 상대 서버를 부르지 않음');
  assert.ok(!(await call('/api/sources')).body.tracks.includes('openverse'));
  assert.ok(!isResting('openverse', Date.now() + 31 * 60000), '30분 뒤 다시 확인');
});
test('다른 서버 인스턴스도 쉬는 상태를 함께 알고, 깨어나면 다시 켜짐', async () => {
  net(challenge); await call('/api/search?source=openverse&q=a');
  wakeAll(); assert.ok(enabledSources(ENV).includes('openverse'));
  assert.ok(!(await call('/api/sources')).body.tracks.includes('openverse'));
  net(challenge); assert.ok((await call('/api/sources')).body.tracks.includes('openverse'));
});
test('일반 403은 쉬게 하지 않고 오류로 알림', async () => {
  net(() => new Response('{}', { status: 403 }));
  assert.equal((await call('/api/search?source=openverse&q=a')).status, 502);
  assert.ok(!isResting('openverse'));
});
test('Commons 붐빔: 한 번 다시 시도해 성공, 결과 0건은 오류가 아님', async () => {
  net((u, n) => Response.json(n === 1 ? BUSY : { batchcomplete: true }));
  const r = await call(`/api/search?source=commons&q=${encodeURIComponent('나는 일어섭니다')}`);
  assert.deepEqual([r.status, r.body, calls.length], [200, { tracks: [] }, 2]);
});
test('Commons가 계속 붐비면 한 번만 더 시도하고 이유를 알림', async () => {
  net(() => Response.json(BUSY));
  const r = await call('/api/search?source=commons&q=piano');
  assert.equal(r.status, 503); assert.match(r.body.error, /붐벼요/); assert.equal(calls.length, 2);
});
test('앱 정보를 밝히고, 인증 헤더는 그대로 보냄', async () => {
  net((u) => Response.json(u.pathname.includes('auth_tokens') ? { access_token: 'tok', expires_in: 3600 } : { results: [] }));
  await call('/api/search?source=openverse&q=a');
  assert.ok(calls.every((c) => c.init.headers['User-Agent'] === USER_AGENT)); assert.match(USER_AGENT, /https:\/\//);
  assert.equal(calls.at(-1).init.headers.authorization, 'Bearer tok');
});
test('화면: 쉬는 소스는 빈 목록으로 받고, 실패 안내는 한 줄로 모음', async () => {
  globalThis.fetch = async () => Response.json({ tracks: [], disabled: true, paused: true });
  const r = await api('/x'); assert.ok(Array.isArray(r) && r.length === 0 && r.paused);
  assert.match(readFileSync('public/views.js', 'utf8'), /failed\.forEach\(load\)/);
});
