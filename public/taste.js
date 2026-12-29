// 첫 실행에서 고르는 취향: 무드 8개 중 3개와 좋아하는 장르. 저장 모양이 바뀌면 TASTE_VERSION을 올립니다.
export const TASTE_VERSION = 1;
export const MOOD_COUNT = 3;
export const MOODS = [
  { id: 'commute', name: '출근길 상쾌함', genres: ['Pop', 'Acoustic'], mixes: ['happy', 'acoustic'], bg: '#1d5a8c', fg: '#ffd08a', art: 'rays' },
  { id: 'focus', name: '집중', genres: ['Ambient', 'Classical'], mixes: ['focus', 'classic'], bg: '#0f4a3c', fg: '#83e6bd', art: 'rings' },
  { id: 'drive', name: '밤 드라이브', genres: ['Electronic', 'R&B/Soul'], mixes: ['drive', 'night'], bg: '#0b4f5e', fg: '#6fe5ee', art: 'road' },
  { id: 'workout', name: '운동', genres: ['Hip-Hop/Rap', 'Rock'], mixes: ['workout', 'rock'], bg: '#7a1230', fg: '#ff9aa8', art: 'bars' },
  { id: 'evening', name: '잔잔한 저녁', genres: ['Lo-Fi', 'Jazz'], mixes: ['calm', 'rain'], bg: '#5a3b14', fg: '#f0c98a', art: 'waves' },
  { id: 'rain', name: '비 오는 날', genres: ['Jazz', 'Lo-Fi'], mixes: ['rain', 'calm'], bg: '#2b3a4a', fg: '#b9cfe0', art: 'rain' },
  { id: 'party', name: '신나는 파티', genres: ['House', 'Pop'], mixes: ['happy', 'drive'], bg: '#a63a08', fg: '#ffc46b', art: 'dots' },
  { id: 'sleep', name: '잠들기 전', genres: ['Ambient', 'Acoustic'], mixes: ['night', 'focus'], bg: '#2d2163', fg: '#bdaaff', art: 'moons' },
];
export const PICK_GENRES = ['Pop', 'R&B/Soul', 'Hip-Hop/Rap', 'Lo-Fi', 'Jazz', 'Acoustic', 'Electronic', 'House', 'Rock', 'Classical', 'Ambient', 'Folk', 'Devotional'];

const only = (list, allowed) => [...new Set(Array.isArray(list) ? list : [])].filter((x) => allowed.includes(x));
export const makeTaste = (moods = [], genres = [], now = Date.now()) => ({
  version: TASTE_VERSION, moods: only(moods, MOODS.map((m) => m.id)).slice(0, MOOD_COUNT), genres: only(genres, PICK_GENRES), skipped: !moods.length && !genres.length, at: now,
});
// 저장된 값을 읽을 때: 모르는 항목은 버리고, 읽을 수 없으면 null
export function readTaste(raw) {
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.version) || raw.version < 1) return null;
  return { ...makeTaste(raw.moods, raw.genres, raw.at), version: TASTE_VERSION };
}
// 좋아요와 기록이 모두 없고, 고르거나 건너뛴 적이 없을 때만
export const shouldOnboard = ({ taste, likes, history }) => !taste && !likes.length && !history.length;

// 추천에 쓰는 점수: 직접 고른 장르 6, 무드에 딸린 장르 3
export function tasteWeights(taste) {
  const genres = new Map(), mixes = [];
  for (const id of taste?.moods || []) {
    const m = MOODS.find((x) => x.id === id);
    if (!m) continue;
    m.genres.forEach((g) => genres.set(g, (genres.get(g) || 0) + 3));
    mixes.push(...m.mixes);
  }
  for (const g of taste?.genres || []) genres.set(g, (genres.get(g) || 0) + 6);
  return { genres, mixes: [...new Set(mixes)] };
}
