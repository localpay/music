import test from 'node:test';
import assert from 'node:assert/strict';
import { createRemote, remoteMessage } from '../public/remote-play.js';
import { chromeIntent } from '../public/cast-ui.js';

const token = 'ab'.repeat(16) + '.mp3';
function fakeAudio() {
  const r = Object.assign(new EventTarget(), { state: 'disconnected', async prompt() { r.state = 'connected'; r.dispatchEvent(new Event('connect')); } });
  return { remote: r, currentSrc: '', duration: NaN };
}
test('원격 재생: 스피커가 열 수 있는 http 주소이고 15초보다 길 때만 준비됨', async () => {
  const a = fakeAudio(), seen = [], m = createRemote(a, { connect: () => seen.push('c'), disconnect: () => seen.push('d') });
  assert.equal(m.supported, true); assert.equal(m.ready(), false);
  Object.assign(a, { currentSrc: 'blob:https://w.test/1', duration: 200 }); assert.equal(m.ready(), false, '휴대폰 안의 파일 주소는 안 됨');
  a.currentSrc = 'https://w.test/api/cast-file/' + token; assert.equal(m.ready(), true);
  a.duration = 15; assert.equal(m.ready(), false);
  assert.equal(await m.prompt(), ''); assert.equal(m.active(), true);
  a.remote.state = 'disconnected'; a.remote.dispatchEvent(new Event('disconnect')); assert.deepEqual(seen, ['c', 'd']); assert.equal(m.active(), false);
});
test('원격 재생: 기능이 없는 브라우저와 실패 이유를 구분해 알림', async () => {
  for (const a of [null, {}, { remote: {} }]) { const m = createRemote(a); assert.equal(m.supported, false); assert.equal(m.active(), false); assert.equal(m.ready(), false); }
  assert.equal(remoteMessage({ name: 'NotAllowedError' }, false), '', '사용자가 창을 닫은 것은 오류가 아님');
  assert.match(remoteMessage({ name: 'NotAllowedError' }, true), /Chrome/); assert.match(remoteMessage({ name: 'NotSupportedError' }), /Chrome/); assert.match(remoteMessage({ name: 'NotFoundError' }), /Wi-Fi/);
});
test('내 파일을 Chrome으로 넘기기: 임시 번호만 전달하고 이미 있는 파일은 다시 넣지 않음', async () => {
  const before = globalThis.localStorage, kept = { f1: { url: 'https://w.test/api/cast-file/' + token, mime: 'audio/mpeg', token: 'x', key: 'secret', until: Date.now() + 3600e3 } };
  globalThis.localStorage = { getItem: (k) => (k === 'castFiles' ? JSON.stringify(kept) : null), setItem() {}, removeItem() {} };
  try {
    // cast-files.js가 저장된 값을 읽도록 별도 과정에서 확인
    const { execFileSync } = await import('node:child_process');
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', `
      globalThis.localStorage = { getItem: (k) => (k === 'castFiles' ? ${JSON.stringify(JSON.stringify(kept))} : null), setItem() {}, removeItem() {} };
      const m = await import(${JSON.stringify(new URL('../public/cast-handoff.js', import.meta.url).href)});
      console.log(m.encodeCastHandoff({ source: 'local', id: 'f1', title: '찬양', artist: '교회' }, { position: 12, playing: true }));
    `], { encoding: 'utf8' }).trim();
    assert.ok(!out.includes('secret')); assert.ok(chromeIntent('https://w.test', out));
    const { decodeCastHandoff, importHandoffFile, resolveCastHandoff } = await import('../public/cast-handoff.js');
    const ref = decodeCastHandoff(out); assert.equal(ref.id, token); assert.equal(ref.position, 12);
    assert.equal(await resolveCastHandoff(ref, { api: () => assert.fail('검색하지 않음') }), null);
    const list = [], files = new Map(), asked = [];
    const deps = { localTracks: () => list, fileOf: (id) => files.get(id), renameFile: (id, title, artist) => Object.assign(list.find((t) => t.id === id), { title, artist }), addFiles: async ([f]) => { const t = { source: 'local', id: 'n1', title: f.name }; files.set('n1', f); list.push(t); return { added: [t] }; }, fetch: async (u) => { asked.push(u); return new Response('abc'); } };
    const t = await importHandoffFile(ref, deps); assert.equal(t.title, '찬양'); assert.equal(t.artist, '교회'); assert.equal(t.position, 12); assert.deepEqual(asked, ['/api/cast-file/' + token]); assert.equal(files.get('n1').name, '찬양.mp3');
    await importHandoffFile(ref, deps); assert.equal(list.length, 1);
    assert.equal(await importHandoffFile({ ...ref, id: '../room/abc' }, deps), null); assert.equal(await importHandoffFile(ref, { ...deps, fetch: async () => new Response('', { status: 404 }) }), null);
  } finally { globalThis.localStorage = before; }
});
