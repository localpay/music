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
import { expandQuery } from '../../public/terms.js';
import { dedupeSongs } from '../../public/sources.js';

export const ADAPTERS = { audius, jamendo, openverse, archive, commons, freesound };
export class SourceError extends Error { constructor(status, message) { super(message); this.status = status; } }
export const enabledSources = (env, use) => Object.values(ADAPTERS).filter((a) => a.enabled(env, use)).map((a) => a.id);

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
    const res = await fetch(url, { ...init, signal, redirect: follow ? 'follow' : 'manual' });
    if (!res.ok) throw new SourceError(res.status, `${adapter.name} ${res.status}`);
    return res.json();
  };
}

export async function runSource(id, env, use, job) {
  const adapter = ADAPTERS[id];
  if (!adapter.enabled(env, use)) return { tracks: [], disabled: true };
  if (!takeCall(id, adapter.perMinute)) throw new SourceError(429, `${adapter.name} 요청이 많아요. 1분 뒤에 다시 시도해 주세요.`);
  let found;
  try { found = await job(adapter, { env, use, get: getter(adapter) }); } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new SourceError(504, `${adapter.name} 응답이 늦어 건너뛰었어요.`);
    console.error(id, e?.message); // 주소에 키가 들어 있을 수 있어 메시지만 남김
    throw new SourceError(502, `${adapter.name}에서 불러오지 못했어요. 잠시 후 다시 시도해 주세요.`);
  }
  const tracks = (found || []).map((t) => { const c = cleanTrack(t); return c && { ...c, released: t.released || '' }; }).filter((t) => t && allowedFor(t, use));
  return { tracks: dedupeSongs(tracks).slice(0, 40), ttl: adapter.ttl };
}

// 원문 검색이 먼저. 무드·장르로만 된 검색어면 영어 검색어 결과를 뒤에 덧붙임
export async function searchSource(adapter, ctx, q) {
  const { words, named } = expandQuery(q);
  const jobs = [adapter.search(ctx, q)];
  if (words.length && !named && /[가-힣]/.test(q)) jobs.push(adapter.keywords(ctx, words));
  const r = await Promise.allSettled(jobs.map((j) => Promise.resolve(j)));
  if (r.every((x) => x.status === 'rejected')) throw r[0].reason;
  return r.flatMap((x) => (x.status === 'fulfilled' ? x.value : []));
}
