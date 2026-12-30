// 서버(/api)에서 곡과 팟캐스트를 가져오는 곳. 이번 방문 동안은 기억해 두고, 지난 방문의 결과는
// 약속(promise)의 stale에 담아 화면이 먼저 보여 줄 수 있게 합니다. 음원 파일은 저장하지 않습니다.
import { cachePut, freshCache, store } from './storage.js';
import { toChapters } from './books.js';
import { podcastUrl, toEpisode, toShow, toTopShow } from './podcast.js';

// 이용 방식(개인·비상업 / 상업)을 모든 음악 요청에 붙임
let use = 'personal';
export const setUse = (v) => { use = v; };
const LIMIT = { audius: 8000, jamendo: 8000, openverse: 9000, archive: 11000, commons: 9000, freesound: 9000 }; // 소스별로 기다리는 시간

export async function api(path, opt) {
  let res;
  try { res = await fetch(path, opt); } catch (e) { throw new Error(e?.name === 'TimeoutError' ? '응답이 늦어 건너뛰었어요.' : '인터넷 연결을 확인해 주세요.'); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || '불러오지 못했어요. 잠시 후 다시 시도해 주세요.'), { status: res.status });
  if (body.paused) return Object.assign([], { paused: true }); // 상대 서버가 막아 잠시 쉬는 소스
  return body.tracks || body;
}
const memo = new Map();
let box = freshCache(store.get('apiCache', {}));
function once(path, make) {
  if (memo.has(path)) return memo.get(path);
  const p = make().then((d) => {
    p.done = true;
    if (path.includes('source=jamendo') || path.includes('live=1') || path.startsWith('/api/radio') || path.startsWith('/api/book?')) return d; // Jamendo는 약관에 따라, 라이브는 방송이 끝날 수 있어, 라디오는 목록이 길어 기기에 보관하지 않음
    box = cachePut(box, path, d);
    if (!store.set('apiCache', box)) { box = {}; store.set('apiCache', box); }
    return d;
  });
  if (box[path]) p.stale = box[path].data;
  memo.set(path, p);
  p.catch(() => memo.delete(path)); // 실패는 기억하지 않아 다시 시도할 수 있음
  return p;
}
// 결과와 저장본에 같은 가공을 적용
export function mapped(p, fn) {
  const q = p.then(fn);
  q.done = p.done;
  if (p.stale) q.stale = fn(p.stale);
  return q;
}
const cached = (path, source) => { const full = use === 'commercial' ? `${path}${path.includes('?') ? '&' : '?'}use=commercial` : path; return once(full, () => api(full, source ? { signal: AbortSignal.timeout(LIMIT[source]) } : undefined)); };

// 서버에 키가 등록된 소스만 돌아옴
export const loadSources = () => cached('/api/sources');
export const genreTracks = (source, genre) => cached(`/api/genre?source=${source}&genre=${encodeURIComponent(genre)}`, source);
export const latestTracks = (source) => cached(`/api/latest?source=${source}`, source);
export const refreshTracks = (source, ids) => api(`/api/refresh?source=${source}&id=${ids.join(',')}`);
// 느린 소스는 정한 시간까지만 기다림. 늦게 온 결과는 기억해 두었다가 다음에 사용
export function soon(p, ms = 3500) {
  const q = p.done ? p : Promise.race([p, new Promise((_, no) => { setTimeout(() => no(new Error('응답이 늦어 건너뛰었어요.')), ms); })]);
  if (q !== p) { q.done = p.done; q.stale = p.stale || []; q.catch(() => {}); }
  return q;
}

// 추천은 일반 검색 결과 캐시나 재생 기록에 저장하지 않고 짧은 메모리 캐시만 사용.
const suggestMemo = new Map();
export async function suggestKeywords(q, source='all', signal) {
  const path=`/api/suggestions?source=${encodeURIComponent(source)}&q=${encodeURIComponent(q)}&use=${use}`;
  const old=suggestMemo.get(path);
  if(old&&Date.now()-old.at<180000)return old.data;
  const data=await api(path,{signal});
  if(!signal?.aborted&&Array.isArray(data)){
    suggestMemo.set(path,{at:Date.now(),data});
    if(suggestMemo.size>40)suggestMemo.delete(suggestMemo.keys().next().value);
  }
  return data;
}
export const searchTracks = (source, q) => cached(`/api/search?source=${source}&q=${encodeURIComponent(q)}`, LIMIT[source] && source);
export const searchRadio = (q) => cached(`/api/search?source=youtube&live=1&q=${encodeURIComponent(q)}`);
export const findBooks = (q = '', lang = '') => cached(`/api/books?q=${encodeURIComponent(q)}&lang=${lang}`);
// 성경 전권은 목록이 수 MB라 화면이 Internet Archive에서 직접 받아 정리하고, 막히면 서버를 거침
export const bookChapters = (id) => once(`/api/book?id=${id}`, async () => {
  try { const res = await fetch(`https://archive.org/metadata/${id}`, { signal: AbortSignal.timeout(15000) }); const ts = res.ok ? toChapters(await res.json()) : []; if (ts.length) return ts; } catch { /* 서버로 다시 시도 */ }
  return api(`/api/book?id=${id}`);
});
export const findStations = (q = '') => cached(`/api/stations?q=${encodeURIComponent(q)}`);
const counted = new Set();
export function countStation(t) { if (counted.has(t.id)) return; counted.add(t.id); api(`/api/station-play?id=${t.id}`).catch(() => {}); }
export function songRadio(t) {
  const path = `/api/radio?${t.source === 'youtube' ? `v=${t.id}` : `q=${encodeURIComponent(t.title)}&a=${encodeURIComponent(t.artist || '')}`}`;
  return once(path, () => api(path));
}
export const trending = (genre = '', time = 'week') => cached(`/api/trending?genre=${encodeURIComponent(genre)}&time=${time}`);
export const underground = () => cached('/api/underground');
export const mixTracks = (id, source) => cached(`/api/mix?id=${id}&source=${source}`);
export async function resolveLink(l) {
  try { return await api(l.list ? `/api/resolve?list=${l.list}` : `/api/resolve?v=${l.v}`); }
  catch (e) {
    // API 키 미설정일 때 단일 영상 주소만 공식 플레이어에 넘김. 접근 제한은 IFrame에서 그대로 적용.
    if (e.status !== 503 || l.list || !/^[\w-]{11}$/.test(l.v || '')) throw e;
    return [{source:'youtube',id:l.v,title:'YouTube 영상',artist:'',duration:0,link:'https://www.youtube.com/watch?v='+l.v}];
  }
}
// 일부가 실패해도 나머지나 저장본으로 추천을 만듦
export function pool(...jobs) {
  const p = Promise.allSettled(jobs).then((r) => {
    const ok = r.flatMap((x, i) => (x.status === 'fulfilled' ? x.value : jobs[i].stale || []));
    const bad = r.find((x) => x.status === 'rejected');
    if (!ok.length && bad) throw bad.reason;
    return ok;
  });
  p.done = jobs.every((j) => j.done);
  if (!p.done && jobs.every((j) => j.stale)) p.stale = jobs.flatMap((j) => j.stale);
  return p;
}

// 팟캐스트는 서버에서 막히면 브라우저가 Apple의 공개 목록을 직접 받아 옴
const podcastApi = (path, url, map) => once(path, async () => {
  try { return await api(path); } catch (e) {
    try { return map(await (await fetch(url)).json()); } catch { throw e; }
  }
});
export const topShows = () => podcastApi('/api/podcasts', podcastUrl.top(), (d) => [].concat(d.feed?.entry || []).map(toTopShow));
export const findShows = (q) => podcastApi(`/api/podcasts?q=${encodeURIComponent(q)}`, podcastUrl.search(q), (d) => d.results.map(toShow));
export const episodes = (id) => podcastApi(`/api/podcast?id=${id}`, podcastUrl.show(id), (d) => d.results.filter((r) => r.episodeUrl && r.episodeContentType !== 'video').map(toEpisode));
