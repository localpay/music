// API 키를 브라우저에 노출하지 않기 위한 검색 서버 (Cloudflare Workers)
import { MIXES, GENRES } from '../public/mixes.js';
import { toEpisode, toShow, toTopShow, podcastUrl } from '../public/podcast.js';
import { ADAPTERS, SourceError, USER_AGENT, enabledSources, runSource, searchSource, syncResting } from './sources/index.js';
import { canSuggestRemote, metadataSuggestions, suggestionSources } from '../public/suggestions.js';
import { bookQuery, toBook, toChapters, BOOK_ID } from '../public/books.js';
import { countPlay, findStations } from './stations.js';
import { castRoute } from './cast-file.js';
import { mixRadio, radioQueries } from '../public/radio.js';
import { newCode, CODE } from './room.js';
export { Room } from './room.js';

const YT = 'https://www.googleapis.com/youtube/v3';

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const json = (body, status = 200, maxAge = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    },
  });

export function parseDuration(iso = '') {
  const m = iso.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 0;
  const [, d, h, min, s] = m.map((n) => Number(n) || 0);
  return d * 86400 + h * 3600 + min * 60 + s;
}

async function yt(env, path, params) {
  if (!env.YOUTUBE_API_KEY) {
    throw new ApiError(503, 'YOUTUBE_API_KEY가 아직 설정되지 않았어요. Cloudflare 설정에서 추가해 주세요.');
  }
  const url = new URL(`${YT}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('key', env.YOUTUBE_API_KEY);
  const res = await fetch(url);
  if (!res.ok) {
    const reason = (await res.json().catch(() => null))?.error?.errors?.[0]?.reason || '';
    if (res.status === 429 || /quota|rateLimit/i.test(reason)) {
      throw new ApiError(429, '오늘의 유튜브 검색 한도를 다 썼어요. 링크 붙여넣기나 광고 없는 음원 검색은 계속 쓸 수 있어요.');
    }
    if (res.status === 404) throw new ApiError(404, '목록을 찾을 수 없어요. 비공개이거나 자동 생성된 믹스일 수 있어요.');
    throw new ApiError(502, `유튜브가 요청을 거절했어요 (${reason || res.status}). API 키 설정을 확인해 주세요.`);
  }
  return res.json();
}

async function ytVideos(env, ids) {
  if (!ids.length) return [];
  const data = await yt(env, 'videos', { part: 'snippet,contentDetails,status', id: ids.join(',') });
  const byId = new Map(data.items.map((v) => [v.id, v]));
  return ids.map((id) => byId.get(id)).filter((v) => v?.status?.embeddable).map((v) => ({
    source: 'youtube',
    id: v.id,
    title: v.snippet.title,
    artist: v.snippet.channelTitle.replace(/ - Topic$/, ''),
    art: v.snippet.thumbnails?.medium?.url || v.snippet.thumbnails?.default?.url || '',
    duration: parseDuration(v.contentDetails.duration),
    ...(v.snippet.liveBroadcastContent === 'live' ? { live: true } : {}),
    link: `https://www.youtube.com/watch?v=${v.id}`,
  }));
}

async function searchYouTube(env, q) {
  const data = await yt(env, 'search', {
    part: 'id', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true',
    maxResults: '25', regionCode: 'KR', relevanceLanguage: 'ko', q,
  });
  return ytVideos(env, data.items.map((i) => i.id.videoId).filter(Boolean));
}

// 지금 방송 중인 라이브만. 방송국을 찾는 말이 있으면 음악 분류 밖(뉴스, 종교 방송)까지 찾음
async function searchRadio(env, q) {
  const station = /라디오|방송|radio|\bfm\b/i.test(q);
  const data = await yt(env, 'search', {
    part: 'id', type: 'video', eventType: 'live', ...(station ? {} : { videoCategoryId: '10' }), videoEmbeddable: 'true',
    maxResults: '25', regionCode: 'KR', relevanceLanguage: 'ko', q,
  });
  return (await ytVideos(env, data.items.map((i) => i.id.videoId).filter(Boolean))).filter((t) => t.live);
}

// 곡 하나로 만드는 라디오: 곡 정보 1번, 공식 검색 2번(비슷한 분위기, 같은 가수)
async function songRadio(env, { v, title, artist }) {
  let seed = { id: v || '', title, artist };
  if (v) {
    const item = (await yt(env, 'videos', { part: 'snippet,topicDetails', id: v })).items?.[0];
    if (!item) throw new ApiError(404, '이 곡의 정보를 찾을 수 없어요.');
    seed = { id: v, title: item.snippet.title, artist: item.snippet.channelTitle, tags: item.snippet.tags || [], topics: item.topicDetails?.topicCategories || [] };
  }
  const plan = radioQueries(seed), ko = /[가-힣]/.test(`${seed.title} ${seed.artist}`);
  const find = async (q) => {
    const data = await yt(env, 'search', { part: 'id', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true', videoSyndicated: 'true', maxResults: '50', regionCode: 'KR', ...(ko ? { relevanceLanguage: 'ko' } : {}), q });
    return ytVideos(env, data.items.map((i) => i.id.videoId).filter(Boolean));
  };
  const [similar, same] = await Promise.allSettled([find(plan.similar), find(plan.artist)]);
  if (similar.status === 'rejected' && same.status === 'rejected') throw similar.reason;
  return mixRadio(seed, similar.value || [], same.value || []);
}

async function archiveJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(12000) }).catch(() => null);
  if (!res?.ok) throw new ApiError(502, '오디오북 서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.');
  return res.json();
}
async function findBooks(q, lang) {
  const url = new URL('https://archive.org/advancedsearch.php');
  for (const [k, v] of [['q', bookQuery(q, lang)], ...['identifier', 'title', 'creator', 'language', 'runtime', 'licenseurl'].map((f) => ['fl[]', f]), ['sort[]', 'downloads desc'], ['rows', 60], ['output', 'json']]) url.searchParams.append(k, v);
  const body = await archiveJson(url);
  if (!body?.response) throw new ApiError(502, '오디오북 서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.');
  return body.response.docs.map(toBook).filter(Boolean);
}

async function itunes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new ApiError(502, '팟캐스트 서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.');
  return res.json();
}

// 결과: { tracks, ttl } . 오디오 파일은 어떤 소스도 이 서버를 거치지 않고, 화면이 원본 주소에서 직접 재생
async function handle(url, env) {
  const p = url.searchParams, use = p.get('use') === 'commercial' ? 'commercial' : 'personal';
  const source = p.get('source') || 'youtube', music = Object.hasOwn(ADAPTERS, source);
  const list = async (job, ttl = 21600) => ({ tracks: await job, ttl });
  const genreOf = () => { const g = p.get('genre') || ''; if (g && !GENRES.includes(g)) throw new ApiError(400, '지원하지 않는 장르예요.'); return g; };

  switch (url.pathname) {
    case '/api/sources': await syncResting(); return { tracks: enabledSources(env, use), ttl: 0 };
    case '/api/suggestions': {
      const q = (p.get('q') || '').trim().slice(0, 100);
      if (!canSuggestRemote(q)) return { tracks: [], ttl: 0 };
      const ids = suggestionSources(source, enabledSources(env,use));
      if (!ids.length) return { tracks: [], ttl: 0 };
      // 공식 검색 어댑터를 재사용하고 곡명·아티스트 후보 문자열만 반환. YouTube는 호출하지 않음.
      const results=await Promise.allSettled(ids.map(id=>runSource(id,env,use,(a,ctx)=>a.search(ctx,q))));
      const valid=results.filter(r=>r.status==='fulfilled');
      const tracks=metadataSuggestions(q,valid.flatMap(r=>r.value.tracks),12);
      return { tracks, ttl: valid.length===ids.length ? 180 : 0 };
    }
    case '/api/search': {
      const q = (p.get('q') || '').trim().slice(0, 100);
      if (!q) throw new ApiError(400, '검색어를 입력해 주세요.');
      if (source === 'youtube' && p.get('live') === '1') return list(searchRadio(env, q), 1800); // 방송이 끝날 수 있어 30분만 보관
      return music ? runSource(source, env, use, (a, ctx) => searchSource(a, ctx, q)) : list(searchYouTube(env, q));
    }
    case '/api/books': return list(findBooks((p.get('q') || '').trim().slice(0, 60), p.get('lang') || ''), 86400);
    case '/api/book': { // 화면이 직접 받지 못했을 때만 사용
      const id = p.get('id') || '';
      if (!BOOK_ID.test(id)) throw new ApiError(400, '책 주소가 올바르지 않아요.');
      return list(archiveJson(`https://archive.org/metadata/${id}`).then(toChapters), 86400);
    }
    case '/api/stations':
      try { return { tracks: await findStations((p.get('q') || '').trim().slice(0, 60)), ttl: 3600 }; }
      catch { throw new ApiError(502, '라디오 목록 서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.'); }
    case '/api/station-play': {
      const id = p.get('id') || '';
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new ApiError(400, '방송국 번호가 올바르지 않아요.');
      await countPlay(id);
      return { tracks: [], ttl: 0 };
    }
    case '/api/radio': {
      const v = p.get('v') || '', title = (p.get('q') || '').trim().slice(0, 100), artist = (p.get('a') || '').trim().slice(0, 60);
      if (v ? !/^[\w-]{11}$/.test(v) : !title) throw new ApiError(400, '라디오를 만들 곡을 골라 주세요.');
      return list(songRadio(env, { v, title, artist }), 86400);
    }
    case '/api/genre': {
      const g = genreOf();
      if (!music || !g) throw new ApiError(400, '지원하지 않는 요청이에요.');
      return runSource(source, env, use, (a, ctx) => a.genre(ctx, g));
    }
    case '/api/latest': {
      if (!music || !ADAPTERS[source].latest) throw new ApiError(400, '지원하지 않는 요청이에요.');
      return runSource(source, env, use, (a, ctx) => a.latest(ctx));
    }
    case '/api/refresh': { // 만료되었을 수 있는 주소와 저장된 곡 정보를 새로 받음
      const idPattern=source==='audius'?/^\w{1,20}$/:/^\d{1,12}$/;
      const ids = (p.get('id') || '').split(',').filter((x) => idPattern.test(x)).slice(0, source==='audius'?1:50);
      if (!music || !ADAPTERS[source].byIds || !ids.length) throw new ApiError(400, '지원하지 않는 요청이에요.');
      return { ...await runSource(source, env, use, (a, ctx) => a.byIds(ctx, ids)), ttl: 0 };
    }
    case '/api/mix': {
      const mix = MIXES.find((m) => m.id === p.get('id'));
      if (!mix) throw new ApiError(404, '없는 믹스예요.');
      return p.get('source') === 'youtube' ? list(searchYouTube(env, mix.yt)) : runSource('audius', env, use, (a, ctx) => a.genre(ctx, mix.genre));
    }
    case '/api/trending': {
      const g = genreOf(), time = p.get('time') || 'week';
      if (!['week', 'month'].includes(time)) throw new ApiError(400, '지원하지 않는 장르예요.');
      return runSource('audius', env, use, (a, ctx) => a.genre(ctx, g, time));
    }
    case '/api/underground': return runSource('audius', env, use, (a, ctx) => a.underground(ctx));
    case '/api/podcasts': {
      const q = (p.get('q') || '').trim().slice(0, 100);
      if (!q) return list(itunes(podcastUrl.top()).then((d) => [].concat(d.feed?.entry || []).map(toTopShow)));
      return list(itunes(podcastUrl.search(q)).then((d) => (d.results || []).map(toShow)));
    }
    case '/api/podcast': { // 새 회차가 빨리 보이도록 30분만 보관
      const id = p.get('id') || '';
      if (!/^\d{1,15}$/.test(id)) throw new ApiError(400, '팟캐스트 주소가 올바르지 않아요.');
      return list(itunes(podcastUrl.show(id)).then((d) => (d.results || []).filter((r) => r.episodeUrl && r.episodeContentType !== 'video').map(toEpisode)), 1800);
    }
    case '/api/resolve': {
      const pl = p.get('list');
      if (pl) {
        if (!/^[\w-]{10,64}$/.test(pl)) throw new ApiError(400, '재생목록 주소가 올바르지 않아요.');
        const data = await yt(env, 'playlistItems', { part: 'contentDetails', maxResults: '50', playlistId: pl });
        return list(ytVideos(env, data.items.map((i) => i.contentDetails.videoId)));
      }
      const ids = (p.get('v') || '').split(',').filter((v) => /^[\w-]{11}$/.test(v)).slice(0, 50);
      if (!ids.length) throw new ApiError(400, '영상 주소가 올바르지 않아요.');
      return list(ytVideos(env, ids));
    }
    default: throw new ApiError(404, '없는 주소예요.');
  }
}

// 과도한 요청 막기: 같은 IP에서 1분에 검색 240번, 방 만들기 6번 (서버 한 대 기준의 간단한 제한)
const hits = new Map();
export function limited(kind, ip, now = Date.now()) {
  if (!ip) return false;
  if (hits.size > 5000) hits.clear();
  const k = `${kind}|${ip}`, h = hits.get(k);
  if (!h || now > h.until) { hits.set(k, { n: 1, until: now + 60000 }); return false; }
  h.n += 1;
  return h.n > (kind === 'room' ? 6 : kind === 'manage' || kind === 'castnew' ? 20 : kind === 'suggest' ? 30 : 240);
}
const tooMany = () => json({ error: '요청이 너무 많아요. 1분 뒤에 다시 시도해 주세요.' }, 429);

async function rooms(request, url, env) {
  if (!env.ROOMS) return json({ error: '같이 듣기가 아직 설정되지 않았어요.' }, 503);
  if (url.pathname === '/api/room' && request.method === 'POST') {
    if (limited('room', request.headers.get('cf-connecting-ip'))) return tooMany();
    const code = newCode();
    const { name, key, pinned } = await request.json().catch(() => ({}));
    await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch('https://room/create', { method: 'POST', body: JSON.stringify({ code, name, key, pinned: pinned === true }) });
    return json({ code });
  }
  const m = url.pathname.match(/^\/api\/room\/([A-Z0-9]+)(\/ws)?$/);
  if (m && !m[2] && CODE.test(m[1]) && request.method === 'POST') { // 만든 사람의 방 관리
    if (limited('manage', request.headers.get('cf-connecting-ip'))) return tooMany();
    const body = await request.text();
    if (body.length > 500) return json({ error: '허용되지 않은 요청이에요.' }, 400);
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch('https://room/manage', { method: 'POST', body });
  }
  if (!m || !CODE.test(m[1]) || request.method !== 'GET') return json({ error: '방 코드를 다시 확인해 주세요.' }, 404);
  const room = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
  if (!m[2]) return room.fetch('https://room/info');
  if (request.headers.get('origin') !== url.origin) return json({ error: '허용되지 않은 요청이에요.' }, 403);
  return room.fetch(new Request('https://room/ws', request));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    // 스피커는 다른 사이트처럼 접속하므로, 임시 파일 읽기만 출처 검사 앞에서 처리
    if (/^\/api\/cast-file\/[0-9a-f]{32}\.\w+$/.test(url.pathname) && ['GET', 'HEAD'].includes(request.method)) return limited('castget', request.headers.get('cf-connecting-ip')) ? tooMany() : castRoute(request, url, env);
    // 다른 사이트가 내 검색 한도를 쓰지 못하게 막음
    const site = request.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin') return json({ error: '허용되지 않은 요청이에요.' }, 403);
    if (limited('api', request.headers.get('cf-connecting-ip'))) return tooMany();
    if (url.pathname === '/api/suggestions' && limited('suggest', request.headers.get('cf-connecting-ip'))) return tooMany();
    if (/^\/api\/cast-file(\/|$)/.test(url.pathname)) return request.method === 'POST' && limited('castnew', request.headers.get('cf-connecting-ip')) ? tooMany() : castRoute(request, url, env);
    if (/^\/api\/room(\/|$)/.test(url.pathname)) return rooms(request, url, env);
    if (request.method !== 'GET') return json({ error: '지원하지 않는 요청이에요.' }, 405);

    const p = url.searchParams;
    const norm = ['source', 'q', 'id', 'v', 'list', 'genre', 'time', 'use', 'live', 'a', 'lang'].filter((k) => p.has(k))
      .map((k) => `${k}=${encodeURIComponent(k === 'q' ? p.get(k).trim().toLowerCase() : p.get(k))}`).join('&');
    const key = new Request(`${url.origin}${url.pathname}?${norm}`);
    const cache = caches.default;
    const hit = await cache.match(key);
    if (hit) return hit;
    try {
      const { tracks, ttl = 0, disabled, paused } = await handle(url, env);
      const res = json(paused ? { tracks, disabled, paused } : disabled ? { tracks, disabled } : { tracks }, 200, disabled ? 0 : ttl);
      if (ttl && !disabled) ctx.waitUntil(cache.put(key, res.clone())); // 소스마다 정한 시간만 재사용
      return res;
    } catch (e) {
      const known = e instanceof ApiError || e instanceof SourceError;
      if (!known) console.error(e);
      return json({ error: known ? e.message : '음악 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.' }, e.status || 502);
    }
  },
};
