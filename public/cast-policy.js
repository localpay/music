// Cast는 공개 직접 오디오만 전달한다. 브라우저의 쿠키·인증정보나 파일은 전달하지 않는다.
import { castFile } from './cast-files.js';
import { audiusStream } from './track.js';
const TYPES = {mp3:'audio/mpeg', m4a:'audio/mp4', aac:'audio/aac', ogg:'audio/ogg', oga:'audio/ogg', opus:'audio/ogg', wav:'audio/wav', flac:'audio/flac'};
const PODCAST_HOSTS = new Set(['media.blubrry.com','traffic.libsyn.com','hwcdn.libsyn.com','traffic.megaphone.fm','cdn.simplecast.com','media.simplecast.com','audio.simplecast.com','feeds.soundcloud.com','media.transistor.fm','d3ctxlq1ktw2nl.cloudfront.net','audio.ausha.co','media.rss.com','media.acast.com','sphinx.acast.com','cdn.podbean.com','mcdn.podbean.com']);
export const CAST_UNSUPPORTED = '이 곡은 스피커로 보낼 수 없어요. 블루투스 연결을 이용해 주세요.';
function secure(value) {
  try {
    const u = new URL(value);
    if (u.protocol === 'https:' && !u.username && !u.password && !u.port && !/^\d|^\[|(?:^|\.)localhost$|\.local$/i.test(u.hostname) && u.href.length <= 4096) return u;
  } catch {}
  return null;
}
const archiveHost = h => h === 'archive.org' || /^ia\d+\.us\.archive\.org$/.test(h);
export function castDescriptor(t) {
  if (t?.source === 'local') return castFile(t.id); // 임시 주소에 올린 동안만
  if (!t || t.source === 'youtube') return null;
  const u = secure(t.stream);
  if (!u) return null;
  const host = u.hostname, path = u.pathname;
  // 직접 오디오의 확장자 또는 공식 소스가 명시한 형식만 사용한다.
  const ext = path.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  let mime = TYPES[ext];
  // URL에 사용자 인증·서명 토큰을 전달하지 않는다.
  if ([...u.searchParams.keys()].some(k => /^(?:token|access_token|auth|authorization|api[-_]?key|client_id|from|signature|sig|x-amz-.+|password|credential)$/i.test(k))) return null;
  switch (t.source) {
    case 'audius':
      if (!/^\w{1,20}$/.test(t.id) || u.href !== audiusStream(t.id)) return null;
      mime = 'audio/mpeg'; break; // 공식 tracks/{id}/stream MP3
    case 'jamendo':
    case 'openverse':
      if ((host === 'storage.jamendo.com' || /^prod-\d+\.storage\.jamendo\.com$/.test(host)) && (/^\/(?:download|stream)\//.test(path) || (path==='/' && /^\d+$/.test(u.searchParams.get('trackid')||'')))) {
        if ([...u.searchParams.keys()].some(k=>!['trackid','format'].includes(k))) return null;
        if (!mime && ['mp32','mp31','mp3'].includes(u.searchParams.get('format'))) mime = 'audio/mpeg';
      } else if (!(t.source === 'openverse' && host === 'upload.wikimedia.org' && path.startsWith('/wikipedia/commons/'))) return null;
      break;
    case 'archive':
      if (!archiveHost(host) || !(/^\/download\//.test(path) || /^\/\d+\/items\//.test(path))) return null; break;
    case 'commons':
      if (host !== 'upload.wikimedia.org' || !path.startsWith('/wikipedia/commons/')) return null; break;
    case 'freesound':
      if (host !== 'cdn.freesound.org' || !/^\/previews\/[^?#]+\.mp3$/i.test(path)) return null; break;
    case 'podcast':
      // RSS의 공개 미디어 주소라도 등록한 미디어 호스트와 형식만 허용.
      if (!PODCAST_HOSTS.has(host) && !/^m\d+\.podbean\.com$/.test(host)) return null;
      break;
    default: return null;
  }
  if (!mime) return null;
  u.hash = '';
  return {url:u.href, mime};
}
export function buildLoadRequest(api, t, position = 0, autoplay = true) {
  const d = castDescriptor(t);
  if (!d) throw new Error(CAST_UNSUPPORTED);
  const media = new api.media.MediaInfo(d.url, d.mime);
  media.streamType = api.media.StreamType.BUFFERED;
  if (Number(t.duration) > 0) media.duration = Number(t.duration);
  const metadata = new api.media.MusicTrackMediaMetadata();
  metadata.title = String(t.title || '').slice(0,200);
  metadata.artist = String(t.artist || '').slice(0,100);
  if (t.album) metadata.albumName = String(t.album).slice(0,150);
  const art = secure(t.art);
  if (art) metadata.images = [new api.Image(art.href)];
  media.metadata = metadata;
  media.customData = {app:'waveroom', key: t.source + ':' + t.id};
  const req = new api.media.LoadRequest(media);
  req.currentTime = Math.max(0, Math.min(Number.isFinite(+position) ? +position : 0, Number(t.duration) > 0 ? Number(t.duration) : Infinity));
  req.autoplay = Boolean(autoplay);
  return req;
}
// 자동 진행은 반복 꺼짐일 때 큐 끝을 넘기지 않는다. 수동 다음/이전은 기존 앱처럼 순환한다.
export function nextCastIndex(queue, index, {direction=1, auto=false, repeat='off', shuffle=false, canPlay=castDescriptor, random=Math.random, includeCurrent=false}={}) {
  const n=queue.length;
  if (!n) return -1;
  if (auto && repeat==='one' && canPlay(queue[index])) return index;
  const choices=[];
  if (includeCurrent && canPlay(queue[index])) choices.push(index);
  for (let step=1; step<n; step++) {
    let i=index+step*direction;
    if (auto && repeat==='off' && !shuffle && (i<0 || i>=n)) break;
    i=(i+n)%n;
    if (canPlay(queue[i])) choices.push(i);
  }
  if (!choices.length && !includeCurrent && (!auto || repeat==='all') && canPlay(queue[index])) return index;
  return choices.length ? choices[shuffle ? Math.floor(random()*choices.length) : 0] : -1;
}
export function disconnectPlan(snapshot, explicit, suppress=false) {
  if (suppress || !snapshot?.track) return null;
  return {track:snapshot.track, position:Math.max(0, Number(snapshot.position)||0), autoplay:Boolean(explicit && snapshot.playing)};
}
