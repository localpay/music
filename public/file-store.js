// 내 파일 보관함: 고른 음원을 이 기기의 브라우저 저장소(IndexedDB)에만 둡니다. 서버로 보내지 않습니다.
const DB = 'waveroom-files', STORE = 'files';
let opening = null;
const open = () => (opening ||= new Promise((ok, no) => {
  if (!globalThis.indexedDB) return no(new Error('no indexedDB'));
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
  r.onsuccess = () => { r.result.onclose = () => { opening = null; }; ok(r.result); };
  r.onerror = () => no(r.error);
}).catch((e) => { opening = null; throw e; }));

async function run(mode, job) {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction(STORE, mode), req = job(tx.objectStore(STORE));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = tx.onabort = () => no(tx.error || new Error('저장 실패'));
  });
}
export const putFile = (id, file) => run('readwrite', (s) => s.put({ id, file }));
export const dropFile = (id) => run('readwrite', (s) => s.delete(id));
export const allFiles = async () => (await run('readonly', (s) => s.getAll())) || [];
// 브라우저가 공간이 모자랄 때 먼저 지우지 않도록 부탁 (거절될 수 있음)
export const askPersist = async () => { try { return await navigator.storage?.persist?.() ?? false; } catch { return false; } };
