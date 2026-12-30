// 음원 소스 한 곳 정리: 우선순위, 출처 배지, 어떤 재생기를 쓰는지, 오류 안내 문구
// adFree: 재생할 때 광고가 끼지 않는 소스. 곡에 "광고 없음"을 적는 것은 라이선스 표시가 있을 때만 (badgeOf)
export const SOURCES = {
  shared: { rank: 1.5, name: '함께 듣는 파일', badge: '방에서 함께 듣는 파일', adFree: true, player: 'audio', site: '' },
  local: { rank: 1, name: '내 파일', badge: '내 파일', adFree: true, player: 'audio', site: '' },
  audius: { rank: 2, name: 'Audius', badge: '광고 없음 · Audius', adFree: true, player: 'audio', site: 'Audius' },
  jamendo: { rank: 3, name: 'Jamendo', badge: '광고 없음 · Jamendo', adFree: true, player: 'audio', site: 'Jamendo' },
  openverse: { rank: 4, name: 'Openverse', badge: '광고 없음 · Openverse', adFree: true, player: 'audio', site: 'Openverse' },
  archive: { rank: 5, name: 'Internet Archive', badge: '광고 없음 · Internet Archive', adFree: true, player: 'audio', site: 'Internet Archive' },
  commons: { rank: 6, name: 'Wikimedia Commons', badge: '광고 없음 · 공개 음원', adFree: true, player: 'audio', site: 'Wikimedia Commons' },
  freesound: { rank: 7, name: 'Freesound 클립', badge: '광고 없음 · CC0 클립', adFree: true, player: 'audio', site: 'Freesound' },
  podcast: { rank: 8, name: '팟캐스트', badge: '팟캐스트', adFree: true, player: 'audio', site: 'Apple 팟캐스트' },
  book: { rank: 8.2, name: '오디오북', badge: '광고 없음 · LibriVox', adFree: true, player: 'audio', site: 'LibriVox' },
  station: { rank: 8.5, name: '찬양 라디오', badge: '인터넷 라디오 · 방송 광고 나올 수 있음', adFree: false, player: 'audio', site: '방송국 홈페이지' },
  youtube: { rank: 9, name: 'YouTube', badge: 'YouTube 공식 재생 · 광고 나올 수 있음', adFree: false, player: 'youtube', site: 'YouTube' },
};
export const MUSIC = ['audius', 'jamendo', 'openverse', 'archive', 'commons', 'freesound']; // 광고 없는 음악 소스
// 말소리: 듣던 위치를 기억하고 속도를 바꿀 수 있음
export const isSpoken = (t) => t?.source === 'podcast' || t?.source === 'book';
export const isMusic = (id) => MUSIC.includes(id);
export const unlabeled = (t) => isMusic(t.source) && !t.license;
export const badgeOf = (t) => (unlabeled(t) ? `${SOURCES[t.source].name} · 라이선스 미표기` : SOURCES[t.source].badge);
export const uid = (t) => `${t.source}:${t.id}`;
export const isAdFree = (t) => SOURCES[t.source].adFree;
export const byPriority = (ts) => [...ts].sort((a, b) => SOURCES[a.source].rank - SOURCES[b.source].rank);
// 소스가 섞인 목록에서만 곡마다 배지를 표시
export const showBadges = (ts) => new Set(ts.map(badgeOf)).size > 1;
export const dedupe = (ts) => { const seen = new Set(); return ts.filter((t) => !seen.has(uid(t)) && seen.add(uid(t))); };

// 같은 노래 찾기: 제목·아티스트가 같고 길이 차이가 3초 이내. 리믹스·라이브 표시는 다른 곡으로 봄
const plain = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[([](?:feat|ft|with|official|audio|mv|m\/v|prod)[^)\]]*[)\]]/g, '').replace(/\s(?:feat|ft)\.? .*$/, '').replace(/[^\p{L}\p{N}]/gu, '');
export function dedupeSongs(ts) {
  const seen = new Map();
  return ts.filter((t) => {
    const title = plain(t.title), key = title && t.artist ? `${title}|${plain(t.artist)}` : uid(t), old = seen.get(key) || [];
    if (old.some((o) => uid(o) === uid(t) || !o.duration || !t.duration || Math.abs(o.duration - t.duration) <= 3)) return false;
    seen.set(key, [...old, t]);
    return true;
  });
}
// 한 소스·한 아티스트가 목록을 차지하지 않게 고름. 곡이 모자라면 소스 상한만 풀어 채움
export function balance(ts, { limit = 40, share = 0.5, perArtist = 2 } = {}) {
  const many = new Set(ts.map((t) => t.source)).size > 1, cap = many ? Math.ceil(limit * share) : limit;
  const src = new Map(), art = new Map(), out = [], later = [];
  const add = (t) => { out.push(t); src.set(t.source, (src.get(t.source) || 0) + 1); art.set(t.artist, (art.get(t.artist) || 0) + 1); };
  for (const t of ts) { if (t.artist && (art.get(t.artist) || 0) >= perArtist) continue; if (out.length < limit && (src.get(t.source) || 0) < cap) add(t); else later.push(t); }
  for (const t of later) if (out.length < limit && !(t.artist && (art.get(t.artist) || 0) >= perArtist)) add(t);
  return out;
}

// code: 유튜브는 IFrame API 오류 번호, 나머지는 MediaError.code
export function errorText(source, code, online = true) {
  if (!online) return '인터넷이 끊겨 재생할 수 없어요. 연결을 확인해 주세요.';
  if (source === 'youtube') {
    if (code === 101 || code === 150) return '이 영상은 다른 사이트에서의 재생이 허용되지 않아요. YouTube에서 열어 주세요.';
    if (code === 100) return '삭제되었거나 비공개인 영상이에요.';
    if (code === 153) return 'YouTube가 사이트 식별 정보를 확인하지 못했어요. YouTube에서 열어 주세요.';
    if (code === 5) return 'YouTube HTML5 재생 오류예요. YouTube에서 열어 주세요.';
    if (code === 2) return 'YouTube 주소가 올바르지 않아요.';
    return 'YouTube에서 이 영상을 재생하지 못했어요.';
  }
  if (source === 'local') return '이 브라우저가 재생할 수 없는 파일이에요. mp3로 바꿔서 다시 골라 주세요.';
  if (source === 'station') return '지금은 이 방송에 연결할 수 없어요. 방송이 쉬는 중이거나 이 브라우저가 지원하지 않는 형식일 수 있어요.';
  if (code === 3) return '이 브라우저가 지원하지 않는 오디오 형식이에요.';
  return '음원을 불러오지 못했어요. 네트워크를 확인하거나 다른 곡을 골라 주세요.';
}
