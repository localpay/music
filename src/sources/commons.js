// Wikimedia Commons 공식 Action API. CC0·퍼블릭 도메인·CC BY·CC BY-SA 표시가 분명한 음악만.
// CC BY 계열은 재생 화면의 출처 표시로 조건을 지킵니다.
import { GENRE_MAP, toGenre } from './genres.js';
import { parseLicense } from '../../public/license.js';
const plain = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const FREE = ['cc0', 'pd', 'by', 'by-sa'];
const licence = (m) => {
  const url = String(m?.LicenseUrl?.value || '').trim(), label = String(m?.LicenseShortName?.value || '').trim();
  const l = url ? parseLicense(url) : /^(?:CC0(?: 1\.0)?|public domain|PDM|CC BY(?:-SA)? \d\.\d)$/i.test(label) ? parseLicense(label) : null;
  return l && FREE.includes(l.code) ? l : null;
};
// 말소리·발음·효과음 파일은 음악이 아니므로 제외
const NOT_MUSIC = /pronunciation|spoken|speech|interview|lecture|podcast|audiobook|librivox|lingua libre|sound effects?|bird ?(?:song|call)|animal sounds|phonem/i;
// "Performance: 연주자; Composition: ..." 형식이면 연주자만
const performer = (s) => (s.match(/Performance[^:;]*:\s*([^;]+)/i)?.[1] || s).trim().slice(0, 100);
export function convert(body) {
  return [...(body?.query?.pages || [])].sort((a, b) => (a.index || 0) - (b.index || 0)).flatMap((p) => {
    const i = p.imageinfo?.[0], m = i?.extmetadata, l = licence(m), cats = plain(m?.Categories?.value);
    if (!l || !i || i.filehidden || !(i.mediatype === 'AUDIO' || /^audio\//i.test(i.mime || '')) || /midi/i.test(i.mime || '') || /\.midi?(?:\?|$)/i.test(i.url || '')) return [];
    if (NOT_MUSIC.test(`${cats} ${p.title}`)) return [];
    const duration = Number(i.duration || i.metadata?.find((v) => /^(length|duration)$/i.test(v.name))?.value) || 0;
    if ((duration && (duration < 30 || duration > 3600)) || i.size > 60e6) return []; // 짧은 견본과 데이터가 많이 드는 큰 파일 제외
    return [{
      source: 'commons', id: String(p.pageid), title: plain(m?.ObjectName?.value) || String(p.title).replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' '),
      artist: performer(plain(m?.Artist?.value)), duration: Math.round(duration),
      stream: String(i.url).split('?')[0], link: 'https://commons.wikimedia.org/?curid=' + encodeURIComponent(p.pageid),
      licenseUrl: l.url, license: l.name, genre: toGenre(cats.split('|')),
    }];
  });
}
const BUSY = /too-busy|ratelimited|maxlag|readonly/;
async function search(ctx, q) {
  const terms = String(q).replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim().slice(0, 100);
  if (!terms) return [];
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  for (const [k,v] of Object.entries({ action:'query', format:'json', formatversion:'2', generator:'search', gsrnamespace:'6', gsrlimit:'50', gsrsearch:terms + ' filetype:audio', prop:'imageinfo', iiprop:'url|mime|mediatype|size|extmetadata', iiextmetadatafilter:'LicenseUrl|LicenseShortName|Artist|ObjectName|Categories' })) u.searchParams.set(k,v);
  let body = await ctx.get(u);
  // 검색 서버가 잠깐 붐빌 때가 있어 한 번만 쉬었다가 다시 시도
  if (BUSY.test(body.error?.code)) { await new Promise((r) => { setTimeout(r, 800); }); body = await ctx.get(u); }
  if (body.error) throw Object.assign(new Error(`Commons API: ${body.error.code}`), { busy: BUSY.test(body.error.code) });
  return convert(body);
}
export default { id:'commons', name:'Wikimedia Commons', hosts:['commons.wikimedia.org'], timeout:7000, ttl:21600, perMinute:25,
  enabled:()=>true, search, keywords:(ctx, w)=>search(ctx,w[0]==='hymn'?'church hymn':w.slice(0,2).join(' ')), genre:(ctx,g)=>search(ctx,g==='Devotional'?'church hymn':(GENRE_MAP[g]?.archive[0] || g) + ' music') };
