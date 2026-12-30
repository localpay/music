// 인터넷 라디오 방송국 찾기: Radio Browser 공개 API(https://api.radio-browser.info, 키 없음, 목록은 퍼블릭 도메인).
// 방송국의 주소만 받고, 소리는 이 서버를 거치지 않고 화면이 방송국에서 직접 재생합니다.
import { USER_AGENT } from './sources/index.js';
import { cleanTrack } from '../public/track.js';
import { expandQuery } from '../public/terms.js';

const SERVERS = ['de1.api.radio-browser.info', 'fi1.api.radio-browser.info'];
export const FAITH = /찬양|찬송|ccm|워십|복음|기독|예배|가스펠|christian|gospel|worship|hymn|praise/i;
const KOREAN_FAITH = /\bCBS\b|극동|FEBC|CTS|GOODTV|찬양|찬송|CCM|복음|기독|christian|gospel|worship/i;
const TALK = /preaching|teaching|sermon|talk|news/i;
const RELAY = /(?:^|\.)(?:qtfm\.cn|duckdns\.org)$/i; // 방송국이 아닌 곳이 다시 내보내는 주소

async function ask(path, params = {}) {
  let last;
  for (const host of SERVERS) { // 한 서버가 멈추면 다음 서버
    const url = new URL(`https://${host}/json/${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(6000), redirect: 'manual' });
      if (res.ok) return await res.json();
      last = new Error(`radio ${res.status}`);
    } catch (e) { last = e; }
  }
  throw last;
}
const country = (code) => { try { return new Intl.DisplayNames('ko', { type: 'region' }).of(code) || ''; } catch { return ''; } };
export function toStation(s) {
  let u;
  try { u = new URL(s.url_resolved || s.url); } catch { return null; }
  // 잠깐만 쓸 수 있게 서명된 주소는 방송국이 외부 재생을 제한한 것이므로 쓰지 않음
  if (!/^https?:$/.test(u.protocol) || u.username || RELAY.test(u.hostname) || /[?&](?:token|policy|signature|expires|key-pair-id)=/i.test(u.search) || s.lastcheckok === 0) return null;
  const tags = String(s.tags || '').split(',').map((x) => x.trim()).filter((x) => x && x.length < 24).slice(0, 3).join(', ');
  const base = { source: 'station', id: String(s.stationuuid), title: String(s.name || '').trim(), artist: [country(s.countrycode), tags].filter(Boolean).join(' · '), art: s.favicon, link: String(s.homepage || '').replace(/^http:/, 'https:') };
  if (u.protocol === 'https:') { const t = cleanTrack({ ...base, stream: u.href }); return t && { ...t, ...(s.hls ? { hls: true } : {}) }; }
  // http 방송은 https 화면에서 브라우저가 막음. 중계하지 않고 방송국 홈페이지로 안내
  const t = cleanTrack({ ...base, stream: 'https://radio.invalid/' });
  return t?.link ? { ...t, stream: '', outside: true } : null;
}
export async function findStations(q = '') {
  const common = { hidebroken: 'true', order: 'clickcount', reverse: 'true' }, faith = !q || FAITH.test(q);
  const jobs = faith ? [ask('stations/search', { ...common, countrycode: 'KR', limit: '300' }).then((r) => r.filter((s) => KOREAN_FAITH.test(`${s.name} ${s.tags}`))),
    ...['worship', 'gospel', 'christian music', 'hymns'].map((tag) => ask('stations/search', { ...common, tag, is_https: 'true', limit: '30' }))]
    : [ask('stations/search', { ...common, name: q, limit: '40' }), ...expandQuery(q).words.slice(0, 1).map((tag) => ask('stations/search', { ...common, tag, is_https: 'true', limit: '40' }))];
  const done = await Promise.allSettled(jobs), rows = done.flatMap((r) => (r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : []));
  if (done.every((r) => r.status === 'rejected')) throw done[0].reason;
  const score = (s) => (s.countrycode === 'KR' ? 1e6 : 0) - (faith && TALK.test(`${s.name} ${s.tags}`) && !/music|worship|ccm/i.test(s.tags) ? 1e5 : 0) + (Number(s.clickcount) || 0);
  const seen = new Set();
  return rows.sort((a, b) => score(b) - score(a)).map(toStation).filter((t) => t && [t.id, t.title.toLowerCase(), t.stream || t.id].every((k) => !seen.has(k)) && [t.id, t.title.toLowerCase(), t.stream || t.id].forEach((k) => seen.add(k)) === undefined).slice(0, 60);
}
// 재생 횟수를 알려 달라는 Radio Browser의 요청에 따름. 방송국 번호만 보냄
export const countPlay = (id) => ask(`url/${id}`).catch(() => null);
