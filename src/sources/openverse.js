// Openverse: 공개 라이선스 검색 API. 키(client id/secret)가 있을 때만 켜짐 (키 없는 검색은 하루 한도가 매우 작음)
//   ccMixter·Freesound 항목은 파일을 직접 재생할 수 없거나 미리듣기라서 제외 (허용 주소는 public/track.js)
import { toGenre } from './genres.js';

const API = 'https://api.openverse.org/v1';
export const convert = (body) => (body?.results || []).filter((t) => t.url && t.license_url && !t.mature && t.category === 'music').map((t) => {
  const link = t.foreign_landing_url || '';
  return {
    source: 'openverse', id: t.id, title: t.title || '', artist: t.creator || '', art: '', duration: Math.round((t.duration || 0) / 1000), // 밀리초 → 초
    link: link.replace(/^http:/, 'https:'), genre: toGenre([...(t.genres || []), ...(t.tags || []).map((x) => x.name)]), licenseUrl: t.license_url, released: '', stream: t.url,
  };
});

let token = null; // { value, until } 서버 메모리에만 보관
async function auth({ env, get }) {
  if (token && Date.now() < token.until) return token.value;
  const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: env.OPENVERSE_CLIENT_ID, client_secret: env.OPENVERSE_CLIENT_SECRET });
  const r = await get(`${API}/auth_tokens/token/`, { method: 'POST', body });
  if (!r?.access_token) throw new Error('Openverse: 토큰을 받지 못함');
  token = { value: r.access_token, until: Date.now() + Math.max(60, (r.expires_in || 3600) - 60) * 1000 };
  return token.value;
}
export const forgetToken = () => { token = null; };

async function call(ctx, q) {
  const url = new URL(`${API}/audio/`);
  const all = { q, category: 'music', page_size: '20', license_type: ctx.use === 'commercial' ? 'commercial' : 'all' };
  for (const [k, v] of Object.entries(all)) url.searchParams.set(k, v);
  try { return convert(await ctx.get(url, { headers: { authorization: `Bearer ${await auth(ctx)}` } })); } catch (e) { if (e.status === 401) forgetToken(); throw e; }
}
export default {
  id: 'openverse', name: 'Openverse', hosts: ['api.openverse.org'], timeout: 7000, ttl: 21600, perMinute: 30,
  enabled: (env) => Boolean(env.OPENVERSE_CLIENT_ID && env.OPENVERSE_CLIENT_SECRET),
  search: call,
  keywords: (ctx, words) => call(ctx, words.slice(0, 2).join(' ')),
  genre: (ctx, genre) => call(ctx, genre.replace(/[/&-]/g, ' ').toLowerCase()),
};
