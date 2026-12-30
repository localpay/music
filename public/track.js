// 공통 곡 형식과 검증. 서버(소스 어댑터, 같이 듣기 방)와 화면(가져오기)이 같은 규칙을 씁니다.
//   source, id, title, artist, art, duration, stream, link, genre, license, licenseUrl, attribution, adFree
import { licenseFields, licenseOf } from './license.js';

export const str = (v, n) => String(v ?? '').slice(0, n);
export const https = (v) => (/^https:\/\//.test(v) ? str(v, 1000) : '');
const ID = {
  youtube: /^[\w-]{11}$/, audius: /^\w{1,20}$/, podcast: /^\d{1,20}$/, local: /^[a-z0-9]{1,20}$/, station: /^[0-9a-f-]{36}$/,
  jamendo: /^\d{1,12}$/, openverse: /^[0-9a-f-]{36}$/, archive: /^[\w.-]{1,100}~[a-z0-9]{1,8}$/, book: /^[\w.-]{1,100}~[a-z0-9]{1,8}$/, commons: /^\d{1,15}$/, freesound: /^\d{1,15}$/,
};
const SITE = { audius: 'Audius', jamendo: 'Jamendo', openverse: 'Openverse', archive: 'Internet Archive', commons: 'Wikimedia Commons', freesound: 'Freesound', book: 'LibriVox' };

// 새 소스는 확인된 주소의 음원·그림만 허용. 다른 주소가 섞여 들어오면 버림
const host = (...ends) => (h) => ends.some((e) => h === e || h.endsWith(`.${e}`));
const STREAM = { jamendo: host('storage.jamendo.com'), openverse: host('storage.jamendo.com', 'upload.wikimedia.org'), archive: host('archive.org'), book: host('archive.org'), commons: host('upload.wikimedia.org'), freesound: host('cdn.freesound.org') };
const ART = { jamendo: host('usercontent.jamendo.com'), openverse: host('usercontent.jamendo.com', 'upload.wikimedia.org'), archive: host('archive.org'), book: host('archive.org'), commons: host('upload.wikimedia.org'), freesound: host('cdn.freesound.org') };
function onHost(v, ok) {
  let u;
  try { u = new URL(v); } catch { return ''; }
  return u.protocol === 'https:' && !u.username && !u.password && !u.port && ok(u.hostname) && u.href.length <= 1000 ? u.href : '';
}
// 방송국 주소는 정해져 있지 않아 https만 허용. 서버가 부르지 않고 <audio>에서만 사용
function secureStream(v) { try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 1000 ? u.href : ''; } catch { return ''; } }
export const audiusStream = (id) => `https://api.audius.co/v1/tracks/${encodeURIComponent(id)}/stream?app_name=sorichang`;

// 같이 듣기 방 안에서만 쓰는 곡. 파일 주소 대신 주인 번호와 크기를 가짐
function cleanShared(t) {
  const size = Math.trunc(Number(t.size));
  if (!/^[0-9a-f]{16}-[a-z0-9]{1,20}$/.test(t.id) || !(size > 0 && size <= 40 * 1024 * 1024) || !['mp3', 'm4a', 'ogg', 'wav'].includes(t.ext)) return null;
  return { source: 'shared', id: t.id, title: str(t.title, 200) || '제목 없음', artist: str(t.artist, 100), art: '', link: '', duration: Math.max(0, Math.min(86400, Number(t.duration) || 0)), size, ext: t.ext };
}
// 내 파일(local)은 기기 밖에서 재생할 수 없으므로 allowLocal일 때만 통과
export function cleanTrack(t, { allowLocal = false, allowShared = false } = {}) {
  if (t?.source === 'shared') return allowShared ? cleanShared(t) : null;
  if (!t || !Object.hasOwn(ID, t.source) || !ID[t.source].test(t.id) || (t.source === 'local' && !allowLocal)) return null;
  const strict = STREAM[t.source];
  const out = {
    source: t.source, id: str(t.id, 120), title: str(t.title, 200) || '제목 없음', artist: str(t.artist, 100),
    art: strict ? onHost(t.art, ART[t.source]) : https(t.art), link: https(t.link), duration: Math.max(0, Math.min(86400, Number(t.duration) || 0)),
  };
  if (t.source === 'youtube' && t.live === true) out.live = true;
  if (t.genre) out.genre = str(t.genre, 40);
  if (t.source === 'audius') out.stream = audiusStream(out.id);
  if (t.source === 'podcast' && !(out.stream = https(t.stream))) return null;
  if (strict && !(out.stream = onHost(t.stream, strict))) return null;
  if (t.source === 'station') { if (!(out.stream = secureStream(t.stream))) return null; out.live = true; }
  // 표시 문구와 adFree는 받은 값을 믿지 않고 라이선스에서 다시 계산
  if (SITE[t.source]) Object.assign(out, licenseFields({ ...out, license: str(t.license, 80), licenseUrl: str(t.licenseUrl, 200) }, SITE[t.source]));
  if (strict && (!out.license || licenseOf(out)?.code === 'arr')) return null;
  if (out.source === 'commons' && !['cc0','pd','by','by-sa'].includes(licenseOf(out)?.code)) return null;
  if (out.source === 'freesound' && (licenseOf(out)?.code !== 'cc0' || !/^\/previews\/[^?#]+\.mp3$/i.test(new URL(out.stream).pathname))) return null; // 새 소스는 라이선스가 분명한 곡만
  return out;
}
