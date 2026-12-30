// 내 파일을 Cast 스피커(Nest Mini 등)로 듣기. 스피커는 휴대폰 안을 볼 수 없으므로
// 파일을 임시 주소에 잠시 올리고(src/cast-file.js), 연결을 끊으면 지웁니다.
import { fileOf, hasFile } from './local-files.js';
import { extOf } from './share-files.js';
import { store } from './storage.js';

const MAX = 40 * 1024 * 1024, TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav' };
let sent = store.get('castFiles', {}); // 새로고침해도 스피커 재생과 이어지도록 보관
const jobs = new Map();
const save = () => store.set('castFiles', sent);
export const canUpload = (t) => { const f = t?.source === 'local' && hasFile(t.id) && fileOf(t.id); return Boolean(f && f.size > 0 && f.size <= MAX && TYPES[extOf(f.name)]); };
// 스피커가 열 수 있는 주소 (아직 지워지지 않은 것만)
export function castFile(id, now = Date.now()) {
  const f = Object.hasOwn(sent, id) ? sent[id] : null;
  return f && f.until > now ? { url: f.url, mime: f.mime } : null;
}
// 곧 지워질 주소로 새로 재생을 시작하면 중간에 끊기므로, 1시간보다 적게 남았으면 다시 올리게 함
export function renewCastFile(id, now = Date.now()) {
  const f = Object.hasOwn(sent, id) ? sent[id] : null;
  if (f && f.until - 3600e3 < now) { delete sent[id]; save(); drop(f.token, f.key); }
}
export function uploadCastFile(t, onProgress = () => {}) {
  if (castFile(t.id)) return Promise.resolve();
  if (!jobs.has(t.id)) jobs.set(t.id, { watch: new Set(), run: null });
  const job = jobs.get(t.id); job.watch.add(onProgress);
  job.run ||= upload(t, (p) => job.watch.forEach((f) => f(p))).finally(() => jobs.delete(t.id));
  return job.run;
}
async function call(path, opt) {
  let res;
  try { res = await fetch(path, opt); } catch { throw new Error('인터넷 연결을 확인해 주세요.'); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || '파일을 스피커로 보내지 못했어요. 잠시 후 다시 시도해 주세요.'), { status: res.status });
  return body;
}
async function upload(t, progress) {
  if (!canUpload(t)) throw new Error('40MB 이하의 mp3, m4a, ogg, wav 파일만 스피커로 보낼 수 있어요.');
  const f = fileOf(t.id), ext = extOf(f.name);
  const { token, key, part, life } = await call('/api/cast-file', { method: 'POST', body: JSON.stringify({ size: f.size, ext }) });
  const total = Math.ceil(f.size / part); let next = 0, done = 0;
  const work = async () => {
    while (next < total) {
      const n = next++;
      for (let again = 0; ; again += 1) {
        try { await call(`/api/cast-file/${token}/${n}`, { method: 'PUT', headers: { 'x-key': key }, body: await f.slice(n * part, (n + 1) * part).arrayBuffer() }); break; }
        catch (e) { if (again >= 2) throw e; await new Promise((r) => setTimeout(r, 800)); }
      }
      done += 1; progress(Math.floor((done / total) * 100));
    }
  };
  progress(0);
  try { await Promise.all([work(), work()]); } catch (e) { drop(token, key); throw e; }
  sent[t.id] = { url: `${location.origin}/api/cast-file/${token}.${ext}`, mime: TYPES[ext], token, key, until: Date.now() + life }; save();
}
const drop = (token, key) => fetch(`/api/cast-file/${token}`, { method: 'DELETE', headers: { 'x-key': key }, keepalive: true }).catch(() => {});
// 지금 곡과 곧 나올 곡만 남기고 서버에서 지움. 인자가 없으면 모두 지움
export function dropCastFiles(keep = []) {
  for (const [id, f] of Object.entries(sent)) if (!keep.includes(id)) { drop(f.token, f.key); delete sent[id]; }
  save();
}
