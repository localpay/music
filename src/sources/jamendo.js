// Jamendo: 공식 API v3. JAMENDO_CLIENT_ID가 있을 때만 켜짐. 비상업 이용만 무료
//   약관: 곡마다 아티스트와 Jamendo 표시, Jamendo 곡 페이지로 직접 링크, 과도한 캐시 금지
import { GENRE_MAP, toGenre } from './genres.js';

// 음원 주소의 from 값은 앱을 식별하는 정보라 화면으로 보내지 않음 (Openverse도 같은 이유로 제거)
export function cleanAudio(v) {
  try { const u = new URL(v); u.searchParams.delete('from'); u.searchParams.delete('client_id'); return u.href; } catch { return ''; }
}
export function convert(body) {
  if (body?.headers?.status !== 'success') throw new Error(`Jamendo: ${body?.headers?.error_message || '알 수 없는 응답'}`);
  return (body.results || []).filter((t) => t.audio && t.license_ccurl).map((t) => {
    const tags = t.musicinfo?.tags || {};
    return {
      source: 'jamendo', id: String(t.id), title: t.name, artist: t.artist_name || '', art: t.image || t.album_image || '', duration: Number(t.duration) || 0,
      link: t.shareurl || `https://www.jamendo.com/track/${t.id}`, genre: toGenre([...(tags.genres || []), ...(tags.vartags || [])]), licenseUrl: t.license_ccurl,
      released: t.releasedate || '', stream: cleanAudio(t.audio),
    };
  });
}
async function call({ env, get }, params) {
  const url = new URL('https://api.jamendo.com/v3.0/tracks/');
  const all = { client_id: env.JAMENDO_CLIENT_ID, format: 'json', limit: '30', include: 'musicinfo', audioformat: 'mp32', imagesize: '300', ...params };
  for (const [k, v] of Object.entries(all)) url.searchParams.set(k, v); // 여러 태그는 빈칸(+)으로 구분
  return convert(await get(url));
}
export default {
  id: 'jamendo', name: 'Jamendo', hosts: ['api.jamendo.com'], timeout: 6000, ttl: 3600, perMinute: 20,
  enabled: (env, use) => Boolean(env.JAMENDO_CLIENT_ID) && use !== 'commercial',
  search: (ctx, q) => call(ctx, { search: q }),
  keywords: (ctx, words) => call(ctx, { fuzzytags: words.join(' '), order: 'popularity_month' }),
  genre: (ctx, genre) => (GENRE_MAP[genre] ? call(ctx, { fuzzytags: GENRE_MAP[genre].jamendo, order: 'popularity_month' }) : []),
  latest: (ctx) => call(ctx, { order: 'releasedate_desc' }),
  byIds: (ctx, ids) => call(ctx, { id: ids.join(' '), limit: '50' }),
};
