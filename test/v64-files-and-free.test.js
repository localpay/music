import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchLocal, readId3 } from '../public/local-files.js';
import { convert } from '../src/sources/commons.js';
import { cleanTrack } from '../public/track.js';
import { expandQuery, hymnTitle } from '../public/terms.js';
import { GENRE_MAP } from '../src/sources/genres.js';
import { MIXES } from '../public/mixes.js';

const yt = (title, artist = '', duration = 0) => ({ source: 'youtube', id: 'abcdefghijk', title, artist, duration });
const mine = (title, artist = '', duration = 0) => ({ source: 'local', id: title, title, artist, duration });

test('내 파일 매칭: 제목과 가수가 같으면 연결', () => {
  assert.ok(matchLocal(yt('F.I.A - 나는 일어섭니다 (Official MV)', 'FIA Official', 200), [mine('나는 일어섭니다', 'F.I.A')]));
  assert.ok(matchLocal(yt('나는 일어섭니다', '채널', 200), [mine('01. 나는 일어섭니다', '', 202)]), '번호를 떼고 길이로 확인');
  assert.equal(matchLocal(yt('같은 제목 노래', '가수A', 200), [mine('같은 제목 노래', '가수B', 260)]), null, '다른 가수의 동명곡');
  assert.equal(matchLocal(yt('은혜', '가수A', 200), [mine('은혜')]), null, '짧은 제목만으로는 연결하지 않음');
});
test('내 파일 매칭: 라이브, 커버, 리믹스와 다른 소스는 바꾸지 않음', () => {
  const f = [mine('나는 일어섭니다', 'F.I.A', 200)];
  for (const t of ['나는 일어섭니다 (Live)', '나는 일어섭니다 (피아노 커버)', '나는 일어섭니다 Remix']) assert.equal(matchLocal(yt(t, 'F.I.A', 200), f), null, t);
  assert.equal(matchLocal({ ...yt('나는 일어섭니다', 'F.I.A', 200), source: 'jamendo' }, f), null);
});
const frame = (id, enc, bytes) => [...Buffer.from(id), 0, 0, 0, bytes.length + 1, 0, 0, enc, ...bytes];
const tag = (...fr) => { const b = fr.flat(); return Uint8Array.from([...Buffer.from('ID3'), 3, 0, 0, 0, 0, b.length >> 7, b.length & 127, ...b]).buffer; };
test('ID3 제목: UTF-16과 옛 EUC-KR 한글을 읽고, 깨진 태그는 무시', () => {
  const u16 = [0xff, 0xfe, ...Buffer.from('은혜', 'utf16le')], euc = [0xc0, 0xba, 0xc7, 0xfd];
  assert.deepEqual(readId3(tag(frame('TIT2', 1, u16), frame('TPE1', 0, euc))), { title: '은혜', artist: '은혜' });
  assert.deepEqual(readId3(new Uint8Array(40).buffer), {});
  assert.deepEqual(readId3(tag(frame('TIT2', 3, [65])).slice(0, 15)), {});
});
const page = (over = {}, m = {}) => ({ pageid: 1, index: 1, title: 'File:A.ogg', imageinfo: [{ url: 'https://upload.wikimedia.org/a/A.ogg?utm_source=x', mime: 'application/ogg', mediatype: 'AUDIO', duration: 130.3, extmetadata: { LicenseShortName: { value: 'Public domain' }, Artist: { value: 'Composition: 전통; Performance: 공군 군악대; Recording: X' }, ObjectName: { value: 'Amazing Grace' }, ...m }, ...over }] });
test('Commons: 링크 없는 퍼블릭 도메인, 연주자 이름, 추적 주소 제거', () => {
  const [t] = convert({ query: { pages: [page()] } }).map((x) => cleanTrack(x));
  assert.equal(t.artist, '공군 군악대'); assert.equal(t.stream, 'https://upload.wikimedia.org/a/A.ogg'); assert.equal(t.duration, 130); assert.equal(t.adFree, true); assert.ok(t.licenseUrl);
});
test('Commons: CC BY-SA는 출처와 함께 받고 MIDI, 짧은 소리, 발음 파일, 불명확한 라이선스는 제외', () => {
  const run = (...p) => convert({ query: { pages: p } }).map((x) => cleanTrack(x)).filter(Boolean);
  const [t] = run(page({}, { LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' } }));
  assert.equal(t.license, 'CC BY-SA 4.0'); assert.ok(t.attribution);
  assert.equal(run(page({ mime: 'audio/midi' }), page({ duration: 3 }), page({}, { Categories: { value: 'Lingua Libre pronunciation' } }), page({}, { LicenseShortName: { value: 'GFDL' } }), page({}, { LicenseShortName: { value: '' } })).length, 0);
});
test('찬송가 제목과 찬양 낱말을 영어로도 찾음', () => {
  assert.equal(hymnTitle('나 같은 죄인 살리신'), 'Amazing Grace'); assert.equal(hymnTitle('아무 노래'), '');
  assert.match(JSON.stringify(expandQuery('조용한 찬양')), /hymn/);
  assert.ok(GENRE_MAP.Devotional); assert.ok(MIXES.some((m) => m.genre === 'Devotional'));
});
test('파일 보관함은 기기 안에서만 동작: 서버 전송 코드 없음', () => {
  const src = readFileSync(new URL('../public/file-store.js', import.meta.url), 'utf8') + readFileSync(new URL('../public/local-files.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
});
