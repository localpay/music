// 브라우저 저장소. 데이터 모양이 바뀌면 VERSION을 올리고 STEPS에 변환을 추가합니다.
import { cleanTrack, str } from './track.js';

export const VERSION = 2;
const raw = {
  get(k) { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
};
// 저장 키와 내보내기 파일의 app 값은 이전 이름(sorichang) 때와 같습니다. 바꾸면 기존 데이터를 못 읽습니다.
export const store = {
  get(k, d) { try { return JSON.parse(raw.get(k)) ?? d; } catch { return d; } },
  set: (k, v) => raw.set(k, JSON.stringify(v)),
};

const STEPS = {
  // 1 → 2: 반복이 켜기/끄기에서 세 단계로, 기본 음원이 광고 없는 곡으로 바뀜
  1: (get, set) => { if (typeof get('repeat', null) === 'boolean') set('repeat', get('repeat') ? 'one' : 'off'); set('adFree', true); },
};
export function migrate(s = store) {
  let v = s.get('version', 1);
  if (!Number.isInteger(v) || v < 1) v = 1;
  for (; v < VERSION; v += 1) STEPS[v](s.get, s.set);
  s.set('version', VERSION);
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- 플레이리스트 JSON ---------- */
export const exportPlaylists = (lists) => JSON.stringify({
  app: 'sorichang', type: 'playlists', version: VERSION, exportedAt: new Date().toISOString(),
  playlists: lists.map((p) => ({ name: p.name, tracks: p.tracks.map((t) => cleanTrack(t, { allowLocal: true })).filter(Boolean) })),
}, null, 2);

export function importPlaylists(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('JSON 파일이 아니에요. 웨이브룸에서 내보낸 파일을 골라 주세요.'); }
  if (d?.app !== 'sorichang' || !Array.isArray(d.playlists)) throw new Error('웨이브룸(이전 이름: 소리창)에서 내보낸 플레이리스트 파일이 아니에요.');
  if (d.version > VERSION) throw new Error('더 새로운 웨이브룸에서 만든 파일이에요. 앱을 새로고침한 뒤 다시 시도해 주세요.');
  const lists = d.playlists.slice(0, 100).map((p) => ({
    id: newId(), name: str(p?.name, 30).trim() || '가져온 목록',
    tracks: (Array.isArray(p?.tracks) ? p.tracks : []).slice(0, 1000).map((t) => cleanTrack(t, { allowLocal: true })).filter(Boolean).map((t) => ({ ...t, savedAt: Date.now() })),
  }));
  if (!lists.length) throw new Error('파일에 플레이리스트가 없어요.');
  return lists;
}

/* ---------- 불러온 목록 보관: 다음에 먼저 보여 주고 새로고침 ---------- */
const KEEP = 24, WEEK = 7 * 864e5;
export const freshCache = (box, now = Date.now()) => Object.fromEntries(Object.entries(box || {}).filter(([, v]) => Array.isArray(v?.data) && now - v.at < WEEK).sort((a, b) => b[1].at - a[1].at));
export function cachePut(box, path, data, now = Date.now()) {
  if (!Array.isArray(data) || !data.length) return box;
  const slim = data.slice(0, 40).map((t) => (t.desc ? { ...t, desc: t.desc.slice(0, 200) } : t));
  return Object.fromEntries(Object.entries(freshCache({ ...box, [path]: { at: now, data: slim } }, now)).slice(0, KEEP));
}
