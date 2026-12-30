// 같이 듣기 방에서 내 파일 함께 듣기. 파일을 조각으로 나눠 방 서버가 바로 전달하고(저장하지 않음),
// 받은 사람은 방에 있는 동안만 메모리에 둡니다. 서버(src/room.js)와 화면이 함께 씁니다.
import { fileOf, hasFile } from './local-files.js';

export const CHUNK = 256 * 1024, MAX_FILE = 40 * 1024 * 1024, HEAD = 64;
export const SHARED_ID = /^[0-9a-f]{16}-[a-z0-9]{1,20}$/;
const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav' };
export const extOf = (name) => String(name || '').split('.').pop().toLowerCase();
export const chunks = (size) => Math.ceil(size / CHUNK);
export const chunkSize = (size, n) => Math.min(CHUNK, size - n * CHUNK);
export const ownerOf = (id) => String(id).slice(0, 16);
// 기기 비밀값에서 만든 공개 번호. 비밀값은 방 서버만 확인하고 다른 사람에게는 이 번호만 보임
export async function deviceId(secret) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`waveroom:${secret}`));
  return [...new Uint8Array(d).subarray(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
// 조각 앞에 "번호 순서" 64바이트를 붙임
export function pack(id, n, body) {
  const out = new Uint8Array(HEAD + body.byteLength);
  out.fill(32, 0, HEAD); out.set(new TextEncoder().encode(`${id} ${n}`), 0); out.set(new Uint8Array(body), HEAD);
  return out.buffer;
}
export function unpack(buf) {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength <= HEAD) return null;
  const m = new TextDecoder().decode(new Uint8Array(buf, 0, HEAD)).trim().match(/^([0-9a-f]{16}-[a-z0-9]{1,20}) (\d{1,4})$/);
  return m && { id: m[1], n: Number(m[2]), size: buf.byteLength - HEAD };
}
export function toShared(t, dev) {
  const f = fileOf(t.id);
  if (!f || !f.size || f.size > MAX_FILE) return null;
  return { source: 'shared', id: `${dev}-${t.id}`, title: t.title, artist: t.artist, art: '', duration: t.duration, size: f.size, ext: extOf(f.name) };
}

const got = new Map(); // id → Blob
let me = '';
export const setDevice = (dev) => { me = dev; };
export const localIdOf = (id) => (me && ownerOf(id) === me ? id.slice(17) : '');
export const sharedBlob = (id) => (hasFile(localIdOf(id)) ? fileOf(localIdOf(id)) : got.get(id));

// 받기: 한 번에 네 조각씩 요청하고, 오지 않는 조각은 다시 요청
export function createReceiver({ send, sendRaw, onReady, onProgress, onFail }) {
  const jobs = new Map();
  const ask = (job, n) => { job.asked.set(n, Date.now()); send({ t: 'get', id: job.id, n }); };
  const pump = (job) => { while (job.asked.size < 4 && job.next < job.total) ask(job, job.next++); };
  const timer = setInterval(() => {
    for (const job of jobs.values()) for (const [n, at] of job.asked) if (Date.now() - at > 7000) {
      if ((job.retry += 1) > 40) { jobs.delete(job.id); onFail(job.id); break; }
      ask(job, n);
    }
  }, 1500);
  return {
    want(t) {
      if (sharedBlob(t.id) || jobs.has(t.id)) return;
      const job = { id: t.id, size: t.size, type: TYPES[t.ext] || 'audio/mpeg', total: chunks(t.size), next: 0, parts: [], done: 0, retry: 0, asked: new Map() };
      jobs.set(t.id, job); pump(job);
    },
    chunk(buf) {
      const c = unpack(buf), job = c && jobs.get(c.id);
      if (!job || !job.asked.has(c.n) || c.size !== chunkSize(job.size, c.n)) return;
      job.asked.delete(c.n); job.parts[c.n] = new Blob([new Uint8Array(buf, HEAD)]); job.done += 1; job.retry = 0;
      if (job.done < job.total) { pump(job); return onProgress(job.id); }
      jobs.delete(job.id); got.set(job.id, new Blob(job.parts, { type: job.type })); onReady(job.id);
    },
    // 내 파일을 달라는 요청에 답함
    async give({ id, n }) {
      const f = hasFile(localIdOf(id)) && fileOf(localIdOf(id));
      if (!f) return send({ t: 'gone', id });
      try { sendRaw(pack(id, n, await f.slice(n * CHUNK, (n + 1) * CHUNK).arrayBuffer())); } catch { send({ t: 'gone', id }); }
    },
    progress: (id) => { const j = jobs.get(id); return j ? Math.floor((j.done / j.total) * 100) : null; },
    // 지금과 곧 나올 곡만 받아 두고, 목록에서 빠진 파일은 메모리에서 지움
    keepOnly(ids) { for (const id of got.keys()) if (!ids.has(id)) got.delete(id); for (const id of jobs.keys()) if (!ids.has(id)) jobs.delete(id); },
    close() { clearInterval(timer); jobs.clear(); got.clear(); },
  };
}
