// 내 파일: 고른 오디오를 이 기기 안에만 보관하고 재생합니다(file-store.js). 서버로 보내지 않습니다.
import { store } from './storage.js';
import { allFiles, askPersist, dropFile, putFile } from './file-store.js';

export const ACCEPT = '.mp3,.m4a,.ogg,.wav,audio/mpeg,audio/mp4,audio/ogg,audio/wav';
const OK = /\.(mp3|m4a|ogg|wav)$/i;
const files = new Map(); // id → File. 앱을 열 때 보관함에서 다시 채움(restoreFiles)
const kept = new Set(); // 보관함에 저장된 id
let known = store.get('files', []);

// "01. 가수 - 제목.mp3" → { artist, title }
export function guessName(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const clean = base.replace(/^\(?\d{1,3}\)?(?:\s*[.)]\s*|\s+-\s+|\s+(?=\S+ - ))/, '') || base;
  const m = clean.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: clean };
}
// 같은 파일을 다시 고르면 같은 번호가 나와 기존 목록과 이어짐
export function fileId(f) {
  let a = 5381, b = 52711;
  for (const c of `${f.name}|${f.size}|${f.lastModified}`) { const n = c.codePointAt(0); a = (a * 33 ^ n) >>> 0; b = (b * 31 + n) >>> 0; }
  return a.toString(36) + b.toString(36);
}

const readDuration = (file) => new Promise((done) => {
  const a = new Audio(), url = URL.createObjectURL(file);
  const end = (v) => { clearTimeout(t); a.removeAttribute('src'); URL.revokeObjectURL(url); done(v); };
  const t = setTimeout(() => end(0), 4000);
  a.preload = 'metadata';
  a.onloadedmetadata = () => end(Number.isFinite(a.duration) ? Math.round(a.duration) : 0);
  a.onerror = () => end(0);
  a.src = url;
});

export const hasFile = (id) => files.has(id);
export const fileOf = (id) => files.get(id);
export const localTracks = () => known;
const save = () => store.set('files', known);

// mp3 안에 적힌 제목·가수(ID3v2). 오래된 국내 파일은 글자가 EUC-KR인 경우가 많음
export function readId3(buf) {
  const b = new Uint8Array(buf), out = {};
  if (b.length < 10 || String.fromCharCode(b[0], b[1], b[2]) !== 'ID3') return out;
  const ver = b[3], safe = (i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3], plain = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  if (ver !== 3 && ver !== 4) return out;
  const end = Math.min(b.length, 10 + safe(6));
  for (let i = 10; i + 10 <= end;) {
    const id = String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]), size = ver === 4 ? safe(i + 4) : plain(i + 4);
    if (!/^[A-Z0-9]{4}$/.test(id) || !size || i + 10 + size > end) break;
    if (id === 'TIT2' || id === 'TPE1') {
      const enc = b[i + 10], d = b.subarray(i + 11, i + 10 + size);
      let name = ['', 'utf-16', 'utf-16be', 'utf-8'][enc] ?? '';
      if (!name) name = d.some((x) => x > 127) ? 'euc-kr' : 'utf-8';
      let text = '';
      try { text = new TextDecoder(name).decode(d); } catch { /* 모르는 글자 */ }
      text = text.replace(/^\uFEFF/, '').split('\0')[0].trim();
      if (text && !text.includes('\uFFFD')) out[id === 'TIT2' ? 'title' : 'artist'] = text.slice(0, 200);
    }
    i += 10 + size;
  }
  return out;
}
async function describe(f) {
  let tag = {};
  if (/\.mp3$/i.test(f.name)) try { tag = readId3(await f.slice(0, 262144).arrayBuffer()); } catch { /* 파일 이름만 사용 */ }
  const guess = guessName(f.name);
  return tag.title ? { title: tag.title, artist: tag.artist || guess.artist } : guess;
}

export async function addFiles(list) {
  const added = [], rejected = [], unsaved = [];
  let asked = false;
  for (const f of list) {
    if (!OK.test(f.name)) { rejected.push(f.name); continue; }
    const id = fileId(f), old = known.find((t) => t.id === id);
    files.set(id, f);
    if (!asked) { asked = true; await askPersist(); }
    try { await putFile(id, f); kept.add(id); } catch { unsaved.push(f.name); } // 공간이 모자라면 이번 방문에서만 재생
    added.push(old || { source: 'local', id, ...await describe(f), art: '', link: '', duration: await readDuration(f) });
  }
  const ids = new Set(added.map((t) => t.id));
  known = [...added, ...known.filter((t) => !ids.has(t.id))].slice(0, 500);
  save();
  return { added, rejected, unsaved };
}
export async function forgetFile(id) {
  files.delete(id); kept.delete(id); known = known.filter((t) => t.id !== id); save();
  try { await dropFile(id); } catch { /* 보관함을 쓸 수 없는 브라우저 */ }
}
export function renameFile(id, title, artist) { known = known.map((t) => (t.id === id ? { ...t, title, artist } : t)); save(); return known.find((t) => t.id === id); }
export const isKept = (id) => kept.has(id);
export const keptBytes = () => [...kept].reduce((a, id) => a + (files.get(id)?.size || 0), 0);
// 앱을 열 때 한 번: 보관해 둔 파일을 다시 연결
export async function restoreFiles() {
  let rows;
  try { rows = await allFiles(); } catch { return 0; }
  const have = new Set(known.map((t) => t.id)), lost = [];
  for (const { id, file } of rows) {
    if (!file) continue;
    if (!files.has(id)) files.set(id, file);
    kept.add(id);
    if (!have.has(id)) lost.push({ source: 'local', id, ...await describe(file), art: '', link: '', duration: await readDuration(file) });
  }
  if (lost.length) { known = [...lost, ...known]; save(); }
  return rows.length;
}

/* ---------- 제목으로 찾기 ---------- */
const plain = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function findLocal(q) {
  const whole = plain(q), words = String(q).split(/\s+/).map(plain).filter(Boolean);
  if (!whole) return [];
  return known.filter((t) => { const s = plain(`${t.artist} ${t.title}`), r = plain(`${t.title} ${t.artist}`); return s.includes(whole) || r.includes(whole) || words.every((w) => s.includes(w)); });
}
// 배포용 꼬리말만 떼고 라이브·커버·리믹스 같은 표시는 남겨 다른 녹음과 섞이지 않게 함
const EXTRA = /[([【][^)\]】]*(?:official|m\/?v|music video|audio|lyrics?|가사|공식|자막|full ?ver|4k|hd)[^)\]】]*[)\]】]/gi;
const memo = new Map();
const titles = (t) => {
  const key = String(t.title || '');
  if (!memo.has(key)) { if (memo.size > 2000) memo.clear(); memo.set(key, cut(t)); }
  return memo.get(key);
};
const cut = (t) => {
  const s = String(t.title || '').normalize('NFKC').replace(EXTRA, ' ').replace(/^\s*\d{1,3}\s*[.)]\s*/, '');
  return new Set([s, ...s.split(/\s+[-–—|｜/]\s+/)].map((x) => plain(x.replace(/^\s*\d{1,3}\s*[.)]\s*/, ''))).filter((x) => x.length >= 2));
};
// 유튜브 곡과 같은 노래로 보이는 내 파일. 제목이 같고, 가수나 길이도 맞거나 파일에 가수 정보가 없을 때만
export function matchLocal(t, list = known.filter((x) => files.has(x.id))) {
  if (!t || t.source !== 'youtube' || t.live) return null;
  const want = titles(t), who = plain(t.artist), all = plain(t.title);
  const score = (f) => {
    const name = [...titles({ title: f.title })][0];
    if (!name || !want.has(name)) return 0;
    const a = plain(f.artist), gap = f.duration && t.duration ? Math.abs(f.duration - t.duration) : null;
    if (a && who && (a.includes(who) || who.includes(a) || all.includes(a))) return 3;
    if (gap !== null && gap <= 5) return 2;
    return !a && name.length >= 4 ? 1 : 0;
  };
  return list.map((f) => [score(f), f]).filter(([n]) => n).sort((x, y) => y[0] - x[0])[0]?.[1] || null;
}
