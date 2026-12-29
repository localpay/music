// Internet Archive: 넷레이블 컬렉션 가운데 licenseurl이 분명한 CC·퍼블릭 도메인 음반만
//   1) advancedsearch로 음반을 찾고 2) metadata로 라이선스를 다시 확인한 뒤 곡 파일을 고름
import { GENRE_MAP, toGenre } from './genres.js';
import { parseLicense } from '../../public/license.js';

const ALBUMS = 9; // 무료 요금제의 요청당 외부 호출 50회 안에서
const list = (v) => (Array.isArray(v) ? v : String(v || '').split(';')).map((s) => s.trim()).filter(Boolean);
const one = (v) => (Array.isArray(v) ? v[0] : v) || '';
const seconds = (v) => String(v || 0).split(':').reduce((a, n) => a * 60 + (Number(n) || 0), 0);
const short = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h.toString(36); };
// 검색 문법 기호를 없애 질의를 바꾸지 못하게 함
export const safeWords = (q) => q.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w && !/^(AND|OR|NOT|TO)$/i.test(w)).slice(0, 6);

export function convert(item, { limit = 4, words = [] } = {}) {
  const m = item?.metadata, lic = parseLicense(one(m?.licenseurl));
  if (!m || !lic || lic.code === 'arr' || one(m.mediatype) !== 'audio' || !list(m.collection).includes('netlabels') || String(m['access-restricted-item']) === 'true') return [];
  const id = m.identifier, tags = list(m.subject), base = (n) => n.replace(/(_vbr|_64kb)?\.mp3$/i, '');
  const best = new Map();
  for (const f of item.files || []) {
    if (!/\.mp3$/i.test(f.name) || String(f.private) === 'true') continue;
    const k = base(f.name), old = best.get(k);
    if (!old || (/64Kb/i.test(old.format) && !/64Kb/i.test(f.format))) best.set(k, f);
  }
  const hit = (f) => words.some((w) => String(f.title || f.name).toLowerCase().includes(w.toLowerCase()));
  const files = [...best.values()].sort((a, b) => hit(b) - hit(a) || (parseInt(a.track, 10) || 99) - (parseInt(b.track, 10) || 99) || a.name.localeCompare(b.name));
  return files.map((f) => ({
    source: 'archive', id: `${id}~${short(f.name)}`, title: one(f.title) || base(f.name).split('/').pop().replace(/_/g, ' '), artist: one(f.artist) || one(f.creator) || one(m.creator),
    art: `https://archive.org/services/img/${id}`, duration: Math.round(seconds(f.length)), link: `https://archive.org/details/${id}`, genre: toGenre([one(f.genre), ...tags]),
    licenseUrl: lic.url, released: one(m.publicdate).replace(' ', 'T'), stream: `https://archive.org/download/${id}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
  })).filter((t) => t.duration >= 45 && t.duration <= 1800).slice(0, limit);
}

async function albums({ get, use }, where, sort, opt) {
  const url = new URL('https://archive.org/advancedsearch.php');
  const q = `collection:netlabels AND mediatype:audio AND licenseurl:*creativecommons*${use === 'commercial' ? ' AND NOT licenseurl:*nc*' : ''}${where ? ` AND (${where})` : ''}`;
  for (const [k, v] of [['q', q], ['fl[]', 'identifier'], ['fl[]', 'licenseurl'], ['sort[]', sort], ['rows', ALBUMS * 2], ['output', 'json']]) url.searchParams.append(k, v);
  const body = await get(url);
  if (!body?.response) throw new Error('Internet Archive: 검색 응답 없음');
  const ids = body.response.docs.filter((d) => parseLicense(one(d.licenseurl)) && /^[\w.-]{1,100}$/.test(d.identifier)).slice(0, ALBUMS).map((d) => d.identifier);
  const items = await Promise.allSettled(ids.map((id) => get(`https://archive.org/metadata/${id}`)));
  return items.flatMap((r) => (r.status === 'fulfilled' ? convert(r.value, opt) : [])); // 음반 하나가 실패해도 나머지는 보여 줌
}
const any = (field, words) => words.map((w) => `${field}:"${w}"`).join(' OR ');
export default {
  id: 'archive', name: 'Internet Archive', hosts: ['archive.org'], timeout: 9000, ttl: 86400, perMinute: 20,
  enabled: () => true,
  search(ctx, q) {
    const words = safeWords(q);
    if (!words.length) return [];
    const all = `(${words.join(' AND ')})`;
    return albums(ctx, `title:${all} OR creator:${all} OR subject:${all}`, 'downloads desc', { words });
  },
  keywords: (ctx, words) => albums(ctx, any('subject', words), 'downloads desc', { limit: 3, words }),
  genre: (ctx, genre) => (GENRE_MAP[genre] ? albums(ctx, any('subject', GENRE_MAP[genre].archive), 'downloads desc', { limit: 3 }) : []),
  latest: (ctx) => albums(ctx, '', 'publicdate desc', { limit: 3 }),
};
