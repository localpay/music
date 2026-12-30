// 소스 어댑터 모음과 공통 실행기: 켜짐 확인, 호출 제한, 시간 제한, 공통 형식 변환, 라이선스 필터
//   어댑터 모양: { id, name, hosts, timeout, ttl, perMinute, enabled(env, use), search, keywords, genre, latest?, byIds? }
import audius from './audius.js';
import jamendo from './jamendo.js';
import openverse from './openverse.js';
import archive from './archive.js';
import commons from './commons.js';
import freesound from './freesound.js';
import { cleanTrack } from '../../public/track.js';
import { allowedFor } from '../../public/license.js';
import { expandQuery, hymnTitle } from '../../public/terms.js';
import { dedupeSongs } from '../../public/sources.js';

export const ADAPTERS = { audius, jamendo, openverse, archive, commons, freesound };
export class SourceError extends Error { constructor(status, message) { super(message); this.status = status; } }

// 쉬는 소스: 상대 서버가 봇 확인 화면으로 서버 접속을 막으면 30분 동안 부르지 않고 조용히 뺌.
// 막는 장치를 피해 가지 않으며, 시간이 지나면 한 번 다시 확인해 열려 있으면 저절로 켜짐
const REST = 30 * 60000, resting = new Map();
const restKey = (id) => new Request(`https://waveroom.internal/rest/${id}`);
export const isResting = (id, now = Date.now()) => (resting.get(id) || 0) > now;
export const wakeAll = () => resting.clear();
async function rest(id) {
  resting.set(id, Date.now() + REST);
  try { await caches.default.put(restKey(id), new Response('1', { headers: { 'cache-control': `max-age=${REST / 1000}` } })); } catch { /* 이 서버 메모리만 사용 */ }
}
// 다른 서버 인스턴스가 이미 알아낸 상태를 함께 씀
export async function syncResting() {
  await Promise.all(Object.keys(ADAPTERS).filter((id) => !isResting(id)).map(async (id) => {
    try { if (await caches.default.match(restKey(id))) resting.set(id, Date.now() + 5 * 60000); } catch { /* 캐시 없음 */ }
  }));
}
export const enabledSources = (env, use) => Object.values(ADAPTERS).filter((a) => a.enabled(env, use) && !isResting(a.id)).map((a) => a.id);

// 공식 API에 어떤 앱인지 밝힘. Wikimedia 규칙에 따라 연락할 수 있는 주소를 포함
export const USER_AGENT = 'WaveRoom/6.9 (https://music.churchoffire.workers.dev/; music player)';

// 소스별 분당 호출 제한 (서버 인스턴스마다 따로 셈)
const used = new Map();
export function takeCall(id, perMinute, now = Date.now()) {
  const u = used.get(id);
  if (!u || now >= u.until) { used.set(id, { n: 1, until: now + 60000 }); return true; }
  u.n += 1;
  return u.n <= perMinute;
}

// 정해진 공식 API 주소로만 나감. 리다이렉트는 Audius(공식 분산 서버)만 허용
export function getter(adapter) {
  const signal = AbortSignal.timeout(adapter.timeout);
  return async (target, { follow = false, ...init } = {}) => {
    const url = new URL(target);
    if (url.protocol !== 'https:' || !adapter.hosts.includes(url.hostname)) throw new SourceError(500, '허용되지 않은 주소예요.');
    const res = await fetch(url, { ...init, headers: { 'User-Agent': USER_AGENT, ...init.headers }, signal, redirect: follow ? 'follow' : 'manual' });
    if (res.headers.get('cf-mitigated') === 'challenge') throw Object.assign(new SourceError(403, `${adapter.name} 접속 확인 화면`), { blocked: true });
    if (!res.ok) throw new SourceError(res.status, `${adapter.name} ${res.status}`);
    return res.json();
  };
}

export async function runSource(id, env, use, job) {
  const adapter = ADAPTERS[id];
  if (!adapter.enabled(env, use)) return { tracks: [], disabled: true };
  if (isResting(id)) return { tracks: [], disabled: true, paused: true };
  if (!takeCall(id, adapter.perMinute)) throw new SourceError(429, `${adapter.name} 요청이 많아요. 1분 뒤에 다시 시도해 주세요.`);
  let found;
  try { found = await job(adapter, { env, use, get: getter(adapter) }); } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new SourceError(504, `${adapter.name} 응답이 늦어 건너뛰었어요.`);
    if (e?.blocked) { console.error(id, e.message); await rest(id); return { tracks: [], disabled: true, paused: true }; }
    if (e?.busy) throw new SourceError(503, `${adapter.name} 검색이 붐벼요. 잠시 후 다시 시도해 주세요.`);
    console.error(id, e?.message); // 주소에 키가 들어 있을 수 있어 메시지만 남김
    throw new SourceError(502, `${adapter.name}에서 불러오지 못했어요. 잠시 후 다시 시도해 주세요.`);
  }
  const tracks = (found || []).map((t) => { const c = cleanTrack(t); return c && { ...c, released: t.released || '' }; }).filter((t) => t && allowedFor(t, use));
  return { tracks: dedupeSongs(tracks).slice(0, 40), ttl: adapter.ttl };
}

// 원문 검색이 먼저. 무드·장르로만 된 검색어면 영어 검색어 결과를 뒤에 덧붙임
export async function searchSource(adapter, ctx, q) {
  const { words, named } = expandQuery(q);
  const jobs = [adapter.search(ctx, q)], hymn = hymnTitle(q);
  if (hymn) jobs.push(adapter.search(ctx, hymn));
  if (!hymn && words.length && !named && /[가-힣]/.test(q)) jobs.push(adapter.keywords(ctx, words));
  const r = await Promise.allSettled(jobs.map((j) => Promise.resolve(j)));
  if (r.every((x) => x.status === 'rejected')) throw r[0].reason;
  return r.flatMap((x) => (x.status === 'fulfilled' ? x.value : []));
}
