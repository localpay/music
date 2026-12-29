// 메타데이터 대조만 수행. 오디오 분석/추출/다운로드를 하지 않으며 동일 녹음임을 보증하지 않음.
import { licenseOf, allowedFor } from './license.js';
import { byPriority, dedupe, uid } from './sources.js';
import { cleanTrack } from './track.js';
// Commons는 Artist가 작곡가 또는 업로더일 수 있고 Freesound는 클립이므로 동일곡 후보에서 제외.
export const MATCH_SOURCES = ['audius','jamendo','openverse','archive'];
const plain = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function titleFor(t) {
  let s = String(t.title || '').normalize('NFKC').trim();
  // 공식 영상/오디오 같은 배포 표기만 제거. live, remix, cover, instrumental, feat, remaster 등은 보존.
  s = s.replace(/\s*[[(]\s*(?:official\s+(?:music\s+)?(?:video|audio)|official\s+m\/?v)\s*[\])]\s*$/i,'').trim();
  // 제목이 '아티스트 - 곡명' 형식이고 채널명과 아티스트가 같은 경우에만 앞부분 제거
  const split = s.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (split && plain(split[1]) === plain(t.artist)) s = split[2];
  return s;
}
export function alternativeQuery(t) {
  if (!t || !plain(t.artist) || !plain(titleFor(t)) || !Number.isFinite(t.duration) || t.duration <= 0) return '';
  return (titleFor(t) + ' ' + t.artist).slice(0,100);
}
export function matchAlternatives(original, candidates, use = 'personal') {
  if (!alternativeQuery(original)) return [];
  const title = plain(titleFor(original)), artist = plain(original.artist);
  return dedupe(byPriority(candidates.flatMap((c) => {
    if (!MATCH_SOURCES.includes(c?.source) || uid(c) === uid(original)) return [];
    const t = cleanTrack(c), l = t && licenseOf(t);
    if (!t || !t.stream || !t.link || !l || l.code === 'arr' || !allowedFor(t,use) || !t.duration || !t.artist) return [];
    return plain(titleFor(t)) === title && plain(t.artist) === artist && Math.abs(t.duration-original.duration)<=3 ? [t] : [];
  })));
}
export async function lookupAlternatives(t, sources, search, use = 'personal') {
  const q = alternativeQuery(t);
  if (!q) return { matches:[], checked:0, failed:0, insufficient:true };
  const ids = [...new Set(sources)].filter(id=>MATCH_SOURCES.includes(id));
  const results = await Promise.allSettled(ids.map(id=>Promise.resolve().then(()=>search(id,q))));
  return { matches:matchAlternatives(t,results.flatMap(r=>r.status==='fulfilled'&&Array.isArray(r.value)?r.value:[]),use), checked:results.filter(r=>r.status==='fulfilled').length, failed:results.filter(r=>r.status==='rejected').length };
}
