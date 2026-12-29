// 내 파일: 고른 오디오를 기기 안에서만 재생합니다. 서버로 보내지 않고, 저장하는 것은 제목 같은 정보뿐입니다.
import { store } from './storage.js';

export const ACCEPT = '.mp3,.m4a,.ogg,.wav,audio/mpeg,audio/mp4,audio/ogg,audio/wav';
const OK = /\.(mp3|m4a|ogg|wav)$/i;
const files = new Map(); // id → File. 새로고침하면 비워지므로 다시 골라야 함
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

export async function addFiles(list) {
  const added = [], rejected = [];
  for (const f of list) {
    if (!OK.test(f.name)) { rejected.push(f.name); continue; }
    const id = fileId(f), old = known.find((t) => t.id === id);
    files.set(id, f);
    added.push(old || { source: 'local', id, ...guessName(f.name), art: '', link: '', duration: await readDuration(f) });
  }
  const ids = new Set(added.map((t) => t.id));
  known = [...added, ...known.filter((t) => !ids.has(t.id))].slice(0, 500);
  save();
  return { added, rejected };
}
export function forgetFile(id) { files.delete(id); known = known.filter((t) => t.id !== id); save(); }
export function findLocal(q) { const s = q.toLowerCase(); return known.filter((t) => `${t.artist} ${t.title}`.toLowerCase().includes(s)); }
