// 검색어 자동완성: 실제 곡명·아티스트 메타데이터와 최근 검색어를 우선하고,
// 데이터가 부족할 때는 실제 곡 제목인 것처럼 꾸미지 않고 검색어 확장만 제안합니다.
const tidy = (v) => String(v ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 100);
export const keywordKey = (v) => tidy(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const isLinkQuery = (v) => /^(?:https?:\/\/|www\.|youtu\.be\/|(?:m\.)?youtube\.com\/)/i.test(String(v || '').trim());
export const canSuggestRemote = (v) => {
  const s = tidy(v), key = keywordKey(s);
  return !isLinkQuery(s) && key.length >= (/\p{Script=Hangul}/u.test(s) ? 2 : 3) && String(v ?? '').trim().length <= 100;
};
const priority = ['audius', 'jamendo', 'openverse', 'commons', 'archive', 'freesound'];
// 전체 검색에서는 가벼운 공식 음악 API 최대 2개만. YouTube의 비공식 추천 API나
// Data API 검색 쿼터는 자동완성에 사용하지 않습니다.
export function suggestionSources(source, enabled = []) {
  if (source === 'all') return priority.filter(id => enabled.includes(id) && id !== 'freesound').slice(0, 2);
  return priority.includes(source) && enabled.includes(source) ? [source] : [];
}
function matchScore(query, candidate) {
  const q = keywordKey(query), c = keywordKey(candidate);
  if (!q || !c) return 0;
  if (q === c) return 45;
  if (c.startsWith(q)) return 40;
  if (c.includes(q)) return 25;
  const tokens = tidy(query).split(' ').map(keywordKey).filter(Boolean);
  return tokens.length > 1 && tokens.every(t=>c.includes(t)) ? 18 : 0;
}
const entry = (text, kind, source='') => ({text:tidy(text), kind, source});
function trackEntries(tracks = []) {
  return tracks.flatMap(t => {
    const title = tidy(t?.title), artist = tidy(t?.artist), source = t?.source || '';
    const out = [];
    if (title && title !== '제목 없음' && title !== 'YouTube 영상') out.push(entry(title, 'title', source));
    if (artist) out.push(entry(artist, 'artist', source));
    if (title && artist && title !== 'YouTube 영상') {
      out.push(entry(artist+' '+title, 'title', source));
      out.push(entry(title+' '+artist, 'title', source));
    }
    return out;
  });
}
const best = (items, limit) => {
  const seen = new Set();
  return items.filter(x=>{const k=keywordKey(x.text);return k&&!isLinkQuery(x.text)&&!seen.has(k)&&seen.add(k);}).slice(0,limit);
};
// 공식 API 경로는 실제 메타데이터에서 관련성이 있는 문자열만 반환.
export function metadataSuggestions(query, tracks, limit=12) {
  return best(trackEntries(tracks)
    .map((x,i)=>({...x, score:matchScore(query,x.text)+(x.kind==='title'?2:0),i}))
    .filter(x=>matchScore(query,x.text)>0)
    .sort((a,b)=>b.score-a.score||a.i-b.i)
    .map(({text,kind,source})=>({text,kind,source})),limit);
}
const DISCOVER = ['잔잔한 피아노 연주곡','비 오는 날 재즈','새벽 감성 음악','집중하기 좋은 음악','드라이브 음악','어쿠스틱 기타','클래식 명곡','크리스마스 캐럴','수면 음악','신나는 팝','찬양 음악','로파이 음악','힙합 음악'];
const suffixes=(q,source)=>{
  if(source==='podcast') return ['팟캐스트','인터뷰','이야기'];
  if(source==='local') return [];
  if(/성탄|크리스마스|캐럴|동방박사|찬양|christmas/i.test(q)) return ['캐럴','찬양','어린이 찬양','연주곡','노래'];
  if(/[가-힣]/.test(q)) return ['노래','음악','연주곡','모음','라이브','어쿠스틱'];
  return ['music','songs','instrumental','acoustic','live'];
};
export function buildSuggestions(query, {recent=[],tracks=[],remote=[],source='all',limit=8}={}) {
  const q=tidy(query);
  if(isLinkQuery(q)) return [];
  if(!q) return best([...recent.map(x=>entry(x,'recent')),...DISCOVER.map(x=>entry(x,'keyword'))],limit);
  if(!keywordKey(q)) return [];
  const candidates=[
    ...recent.map(x=>({...entry(x,'recent'),boost:14})),
    ...trackEntries(tracks).map(x=>({...x,boost:8})),
    ...remote.filter(x=>x&&['title','artist'].includes(x.kind)).map(x=>({...entry(x.text,x.kind,x.source),boost:5})),
    ...DISCOVER.map(x=>({...entry(x,'keyword'),boost:0})),
  ].map((x,i)=>({...x,match:matchScore(q,x.text),i})).filter(x=>x.match>0)
    .sort((a,b)=>(b.match+b.boost)-(a.match+a.boost)||a.i-b.i)
    .map(({text,kind,source})=>({text,kind,source}));
  // 최근·실제 메타데이터를 우선하되, 입력한 원문은 항상 선택지에 보존.
  const first=best([...candidates.slice(0,5),entry(q,'query'),...candidates.slice(5)],limit);
  const expansions=keywordKey(q).length>=2?suffixes(q,source)
    .filter(s=>!keywordKey(q).endsWith(keywordKey(s)))
    .map(s=>entry(q+' '+s,'keyword')):[];
  return best([...first,...expansions],limit);
}
export function trackAllowedForSuggestion(t,{source='all',adFree=true,enabled=[],allowed=()=>true}={}) {
  if(!t||!allowed(t)) return false;
  const id=t.source;
  if(id==='youtube'&&adFree) return false;
  if(source!=='all'&&source!==id) return false;
  return id==='local'||id==='podcast'||id==='youtube'||enabled.includes(id);
}
