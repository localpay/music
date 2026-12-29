// 추천 계산. 서버에 기록을 보내지 않고 이 기기의 좋아요와 재생 기록만 씁니다.
import { SOURCES, balance, isAdFree, isMusic, uid } from './sources.js';
import { tasteWeights } from './taste.js';

const DAY = 864e5;
const GENRE_KO = {
  Devotional: '찬양·가스펠', 'Lo-Fi': '로파이', Pop: '팝', Jazz: '재즈', Ambient: '앰비언트', 'Hip-Hop/Rap': '힙합', 'R&B/Soul': 'R&B', Electronic: '일렉트로닉',
  Acoustic: '어쿠스틱', Rock: '록', Classical: '클래식', House: '하우스', 'Deep House': '딥하우스', Techno: '테크노', Alternative: '얼터너티브',
  Folk: '포크', Funk: '펑크', Soundtrack: '사운드트랙', World: '월드뮤직', Latin: '라틴', Trap: '트랩', 'Drum & Bass': '드럼 앤 베이스',
};
export const genreName = (g) => GENRE_KO[g] || g;

export function random(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 좋아요는 재생 기록보다 두 배로, 처음에 고른 취향은 기록이 쌓일 때까지 크게 반영
export function tasteOf(likes, history, chosen = null) {
  const want = tasteWeights(chosen), genres = new Map(want.genres), artists = new Map(), heard = new Set();
  const add = (t, w) => {
    if (t.source === 'podcast') return;
    if (t.genre) heard.add(t.genre);
    if (t.genre) genres.set(t.genre, (genres.get(t.genre) || 0) + w);
    if (t.artist) artists.set(t.artist, (artists.get(t.artist) || 0) + w);
  };
  likes.forEach((t) => add(t, 2)); history.forEach((t) => add(t, 1));
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return { genres: top(genres), heard, picked: new Set(want.genres.keys()), mixes: want.mixes, artists: top(artists), liked: new Set(likes.map((t) => t.artist).filter(Boolean)), played: new Map(history.map((t) => [uid(t), t.savedAt || 0])) };
}

// recs: 최근 추천한 곡 { uid: 시각 }. 3일 안에 추천했거나 2일 안에 들은 곡은 뒤로 미룸
export function pick(pool, { taste, recs = {}, now = Date.now(), seed = 1, limit = 24, genre, label = '', discover = false, tone = '', share = 0.5 }) {
  const rnd = random(seed), seen = new Set();
  const scored = [];
  for (const t of pool) {
    const id = uid(t);
    if (seen.has(id) || !isAdFree(t) || t.source === 'podcast' || (t.duration && (t.duration < 45 || t.duration > 1200))) continue;
    seen.add(id);
    const heard = taste.played.get(id);
    if (discover && heard !== undefined) continue;
    let score = rnd() * 3, why = label;
    if (genre && t.genre === genre) { score += 1.5; why = `${label}에 어울리는 ${genreName(genre)}`; }
    if (t.genre && t.genre === taste.genres[0]) { score += 2; why = `${taste.heard.has(t.genre) ? '자주 듣는' : '좋아하는'} ${genreName(t.genre)}`; } else if (taste.genres.slice(1, 3).includes(t.genre)) score += 1;
    if (taste.picked.has(t.genre)) { score += 1.5; if (!taste.heard.has(t.genre)) why = `좋아하는 ${genreName(t.genre)}`; }
    // 새 소스에서 온 곡은 어디서 찾았는지 이유에 함께 적음
    if (isMusic(t.source) && t.source !== 'audius') why = `${SOURCES[t.source].site}에서 찾은 ${[tone, t.genre ? genreName(t.genre) : '곡'].filter(Boolean).join(' ')}`;
    if (taste.liked.has(t.artist)) { score += 2; why = '좋아요 한 아티스트'; }
    const stale = now - (recs[id] || 0) < 3 * DAY || now - (heard || 0) < 2 * DAY;
    scored.push({ t: { ...t, why }, score, stale });
  }
  scored.sort((a, b) => a.stale - b.stale || b.score - a.score);
  return balance(scored.map((x) => x.t), { limit, share, perArtist: 2 });
}
export const logRecs = (recs, tracks, now = Date.now()) => ({ ...Object.fromEntries(Object.entries(recs).filter(([, at]) => now - at < 7 * DAY)), ...Object.fromEntries(tracks.map((t) => [uid(t), now])) });

export const weekKey = (d = new Date()) => { const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)); return `${m.getFullYear()}-${m.getMonth() + 1}-${m.getDate()}`; };
export const newest = (tracks, now = Date.now()) => tracks.filter((t) => t.released && now - Date.parse(t.released) < 45 * DAY).sort((a, b) => Date.parse(b.released) - Date.parse(a.released));
// 좋아하는 장르의 믹스를 앞으로. 기록이 없으면 고른 무드의 믹스가 먼저
export const orderMixes = (mixes, taste) => {
  const r = (m) => { const g = taste.genres.indexOf(m.genre), k = taste.mixes.indexOf(m.id); return (k < 0 ? 50 : k) + (g < 0 ? 50 : g * 3); };
  return [...mixes].sort((a, b) => r(a) - r(b));
};

/* ---------- 비슷한 곡: 검색어에서 장르·무드 추정 ---------- */
const HINTS = [
  [/찬양|찬송|ccm|워십|복음성가|예배|가스펠|gospel|worship|hymn/i, '찬양', ['Devotional', 'Acoustic']],
  [/재즈|jazz/i, '재즈', ['Jazz', 'Lo-Fi']], [/로파이|lo-?fi/i, '로파이', ['Lo-Fi']], [/힙합|래퍼|랩(?:$|\s)|\brap\b|hip-?hop/i, '힙합', ['Hip-Hop/Rap', 'Trap']],
  [/알앤비|r\s?&\s?b|\brnb\b|소울|\bsoul\b/i, 'R&B', ['R&B/Soul']], [/발라드|ballad/i, '발라드', ['R&B/Soul', 'Acoustic']],
  [/클래식|피아노|교향곡|협주곡|classical|piano/i, '클래식', ['Classical', 'Ambient']], [/(?:^|\s)[록락](?:$|\s|밴드|음악|발라드)|밴드|메탈|\brock\b|metal/i, '록', ['Rock', 'Alternative']],
  [/어쿠스틱|기타|포크|acoustic|guitar|\bfolk\b/i, '어쿠스틱', ['Acoustic', 'Folk']], [/일렉|하우스|테크노|\bedm\b|electronic|house|techno/i, '일렉트로닉', ['Electronic', 'House']],
  [/케이팝|k-?pop|아이돌|댄스|\bpop\b|(?:^|\s)팝/i, '팝', ['Pop', 'Electronic']], [/시티팝|드라이브|city ?pop|drive/i, '드라이브', ['Electronic', 'Funk']],
  [/운동|헬스|러닝|달리기|workout|\bgym\b|running/i, '운동', ['Hip-Hop/Rap', 'Electronic']], [/집중|공부|독서|코딩|study|focus/i, '집중', ['Ambient', 'Lo-Fi']],
  [/수면|자장가|명상|잠들|sleep|meditation/i, '잠들기 전', ['Ambient', 'Classical']], [/(?:^|\s)비(?:$|\s)|비오는|장마|\brain/i, '비 오는 날', ['Jazz', 'Lo-Fi']],
  [/신나|파티|기분 ?좋|happy|party/i, '신나는', ['Pop', 'House']], [/잔잔|휴식|카페|힐링|chill|cafe/i, '잔잔한', ['Lo-Fi', 'Acoustic']],
  [/이별|슬픈|슬플|우울|외로|\bsad\b/i, '차분한', ['R&B/Soul', 'Lo-Fi']], [/새벽|(?:^|\s)밤|night/i, '밤', ['R&B/Soul', 'Lo-Fi']], [/아침|출근|morning/i, '아침', ['Acoustic', 'Pop']],
];
export function similarPlan(q, taste, fallback = 'Pop') {
  const hit = HINTS.filter(([re]) => re.test(q));
  if (hit.length) return { guessed: true, moods: hit.map(([, n]) => n).slice(0, 3), genres: [...new Set(hit.flatMap(([, , g]) => g))].slice(0, 4) };
  return { guessed: false, moods: [], genres: taste.genres.length ? taste.genres.slice(0, 3) : [fallback] };
}

/* ---------- 이어 듣기 ---------- */
export function resumeOf({ current, history, podPos = {}, at = 0 }) {
  const track = current || history[0];
  if (!track) return null;
  return { track, pos: Math.floor((current && at) || (track.source === 'podcast' && podPos[track.id]) || 0), fromHistory: !current };
}
