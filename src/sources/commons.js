// Wikimedia Commons 공식 Action API. 공개 파일 중 CC0/퍼블릭 도메인 표시가 명시된 오디오만.
import { GENRE_MAP, toGenre } from './genres.js';
import { parseLicense } from '../../public/license.js';
const plain = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const pd = (m) => {
  const url = String(m?.LicenseUrl?.value || '');
  const label = String(m?.LicenseShortName?.value || '');
  const l = /^https?:\/\/(?:www\.)?creativecommons\.org\/publicdomain\/(?:zero|mark)\/1\.0\/?$/i.test(url) ? parseLicense(url) : /^(?:CC0(?: 1\.0)?|public domain|PDM)$/i.test(label) && !url ? parseLicense(label) : null;
  return l && ['cc0', 'pd'].includes(l.code) ? l : null;
};
export function convert(body) {
  return (body?.query?.pages || []).flatMap((p) => {
    const i = p.imageinfo?.[0], m = i?.extmetadata, l = pd(m);
    if (!l || !i || i.filehidden || !(i.mediatype === 'AUDIO' || /^audio\//i.test(i.mime || ''))) return [];
    const length = i.metadata?.find((v) => /^(length|duration)$/i.test(v.name))?.value;
    return [{
      source: 'commons', id: String(p.pageid), title: plain(m?.ObjectName?.value) || String(p.title).replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' '),
      artist: plain(m?.Artist?.value), duration: Number(p.videoinfo?.[0]?.duration || i.duration || length) || 0,
      stream: i.url, link: 'https://commons.wikimedia.org/?curid=' + encodeURIComponent(p.pageid),
      licenseUrl: l.url, genre: toGenre([plain(m?.Categories?.value)]),
    }];
  });
}
const BUSY = /too-busy|ratelimited|maxlag|readonly/;
async function search(ctx, q) {
  const terms = String(q).replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim().slice(0, 100);
  if (!terms) return [];
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  for (const [k,v] of Object.entries({ action:'query', format:'json', formatversion:'2', generator:'search', gsrnamespace:'6', gsrlimit:'30', gsrsearch:terms + ' music filetype:audio', prop:'imageinfo', iiprop:'url|mime|mediatype|metadata|extmetadata' })) u.searchParams.set(k,v);
  let body = await ctx.get(u);
  // 검색 서버가 잠깐 붐빌 때가 있어 한 번만 쉬었다가 다시 시도
  if (BUSY.test(body.error?.code)) { await new Promise((r) => { setTimeout(r, 800); }); body = await ctx.get(u); }
  if (body.error) throw Object.assign(new Error(`Commons API: ${body.error.code}`), { busy: BUSY.test(body.error.code) });
  return convert(body);
}
export default { id:'commons', name:'Wikimedia Commons', hosts:['commons.wikimedia.org'], timeout:7000, ttl:21600, perMinute:25,
  enabled:()=>true, search, keywords:(ctx, w)=>search(ctx,w.slice(0,2).join(' ')), genre:(ctx,g)=>search(ctx,GENRE_MAP[g]?.archive[0] || g) };
