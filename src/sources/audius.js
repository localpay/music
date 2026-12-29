// Audius: 키 없이 쓰는 공식 공개 API. 곡마다 라이선스 표시가 없을 수 있음
import { audiusStream } from '../../public/track.js';

const API = 'https://api.audius.co/v1/tracks';
const map = (t) => ({
  source: 'audius', id: t.id, title: t.title, artist: t.user?.name || '', art: t.artwork?.['480x480'] || t.artwork?.['150x150'] || '',
  duration: t.duration || 0, link: t.permalink ? `https://audius.co${t.permalink}` : 'https://audius.co', genre: t.genre || '', license: t.license || '',
  released: t.release_date || t.created_at || '', stream: audiusStream(t.id),
});
export const convert = (body) => (Array.isArray(body?.data)?body.data:body?.data?[body.data]:[]).filter((t) => t.is_streamable !== false && !t.is_stream_gated && !t.is_delete && !t.is_unlisted && !t.is_private).map(map);

async function call({ env, get }, path, params) {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries({ ...params, app_name: 'sorichang' })) if (v) url.searchParams.set(k, v);
  return convert(await get(url, { follow: true, headers: env.AUDIUS_BEARER_TOKEN ? { authorization: `Bearer ${env.AUDIUS_BEARER_TOKEN}` } : {} }));
}
export default {
  id: 'audius', name: 'Audius', hosts: ['api.audius.co'], timeout: 6000, ttl: 21600, perMinute: 120,
  enabled: () => true,
  search: (ctx, q) => call(ctx, 'search', { query: q }),
  keywords: (ctx, words) => call(ctx, 'search', { query: words.slice(0, 2).join(' ') }),
  genre: (ctx, genre, time = 'month') => call(ctx, 'trending', { genre, time }),
  byIds: (ctx, ids) => call(ctx, encodeURIComponent(ids[0]), {}),
  underground: (ctx) => call(ctx, 'trending/underground', { limit: '60' }),
};
