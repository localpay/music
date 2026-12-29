// Freesound 공식 API: CC0 음악/앰비언스 클립의 공식 MP3 미리듣기만. 상업 모드는 API 약관에 따라 비활성.
import { GENRE_MAP, toGenre } from './genres.js';
const isCC0 = (v) => /^(Creative Commons 0|CC0|https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?|https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/legalcode)$/i.test(String(v || ''));
export function convert(body) {
  return (body?.results || []).filter((s) => isCC0(s.license) && !s.is_explicit && !s.is_remix && s.duration >= 30 && s.duration <= 900 && s.previews?.['preview-hq-mp3']).map((s) => ({
    source:'freesound', id:String(s.id), title:String(s.name || '').replace(/\.[a-z0-9]{2,5}$/i,''), artist:s.username, duration:s.duration,
    stream:s.previews['preview-hq-mp3'], link:'https://freesound.org/s/' + encodeURIComponent(s.id) + '/',
    licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/', genre:toGenre(s.tags),
  }));
}
async function search(ctx, q) {
  const words = String(q).replace(/[^\p{L}\p{N}\s-]/gu,' ').trim().slice(0,100);
  if (!words) return [];
  const u = new URL('https://freesound.org/apiv2/search/');
  for (const [k,v] of Object.entries({ query:words, filter:'license:"Creative Commons 0" AND duration:[30 TO 900] AND tag:(music OR ambient OR instrumental)', fields:'id,name,username,duration,license,previews,tags,is_explicit,is_remix', page_size:'30' })) u.searchParams.set(k,v);
  return convert(await ctx.get(u,{headers:{authorization:'Token ' + ctx.env.FREESOUND_API_KEY}}));
}
export default { id:'freesound', name:'Freesound 클립', hosts:['freesound.org'], timeout:7000, ttl:3600, perMinute:20,
  enabled:(env,use)=>Boolean(env.FREESOUND_API_KEY)&&use!=='commercial', search, keywords:(ctx,w)=>search(ctx,w.slice(0,2).join(' ')), genre:(ctx,g)=>search(ctx,GENRE_MAP[g]?.archive[0] || g) };
