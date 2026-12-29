// 소리를 내는 부분. 두 재생기(<audio>, 유튜브 공식 플레이어)가 같은 인터페이스를 가집니다.
//   load(track, 위치, 바로재생) play() pause() seek(초) position() duration() setVolume(0~100) stop()
import { SOURCES } from './sources.js';
import { fileOf } from './local-files.js';

function createAudio(audio, on) {
  let track = null, blob = '';
  const live = (fn) => () => { if (track) fn(); };
  const play = () => audio.play().catch((e) => { if (e.name === 'NotAllowedError') on.blocked(); });
  const free = () => { if (blob) URL.revokeObjectURL(blob); blob = ''; };
  audio.addEventListener('playing', live(() => on.state(true)));
  audio.addEventListener('pause', live(() => { if (!audio.ended) on.state(false); }));
  audio.addEventListener('ended', live(() => on.ended()));
  audio.addEventListener('waiting', live(() => on.waiting()));
  audio.addEventListener('error', live(() => { if (audio.getAttribute('src')) on.error(audio.error?.code || 0); }));
  return {
    load(t, pos, go) {
      audio.pause(); free(); track = t;
      if (t.source === 'local') blob = URL.createObjectURL(fileOf(t.id)); // 파일은 기기 안에서만 읽음
      audio.src = blob || t.stream;
      if (pos > 0) audio.addEventListener('loadedmetadata', () => { if (track === t) audio.currentTime = pos; }, { once: true });
      if (go) play();
    },
    stop() { track = null; audio.pause(); audio.removeAttribute('src'); free(); },
    play, pause: () => audio.pause(),
    seek(p) { audio.currentTime = p; },
    position: () => audio.currentTime || 0,
    duration: () => audio.duration,
    setVolume(v) { audio.volume = v / 100; },
    setRate(r) { audio.defaultPlaybackRate = audio.playbackRate = r; },
    // 모바일은 손으로 누른 순간에만 소리를 허용하므로 미리 풀어 둠
    unlock() { if (track) return; audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA='; audio.play().catch(() => {}); },
  };
}

function createYouTube(on) {
  let yt = null, ready = false, asked = false, pending = null, active = false, volume = 80;
  const begin = ([videoId, startSeconds, go]) => (go ? yt.loadVideoById({ videoId, startSeconds }) : yt.cueVideoById({ videoId, startSeconds }));
  // 유튜브 곡을 쓸 때만 공식 스크립트를 불러옴
  function prepare() {
    if (asked) return;
    asked = true;
    window.onYouTubeIframeAPIReady = () => {
      yt = new YT.Player('yt', {
        width: 320, height: 240, playerVars: { playsinline: 1, controls: 1, rel: 0, origin: location.origin },
        events: {
          onReady() { ready = true; yt.setVolume(volume); if (pending) begin(pending); pending = null; },
          onStateChange({ data }) { if (!active) return; if (data === 1) on.state(true); if (data === 2) on.state(false); if (data === 0) on.ended(); },
          onError({ data }) { if (active) on.error(data); },
          onAutoplayBlocked() { if (active) on.blocked(); },
        },
      });
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { asked = false; s.remove(); on.scriptFail(); };
    document.head.append(s);
  }
  return {
    prepare,
    load(t, pos, go) { active = true; prepare(); if (ready) begin([t.id, pos, go]); else pending = [t.id, pos, go]; },
    stop() { active = false; pending = null; if (ready) yt.stopVideo(); },
    play() { if (ready) yt.playVideo(); else if (pending) pending[2] = true; },
    pause() { if (ready) yt.pauseVideo(); else if (pending) pending[2] = false; },
    seek(p) { if (ready) yt.seekTo(p, true); else if (pending) pending[1] = p; },
    position: () => (ready && yt.getCurrentTime?.()) || 0,
    duration: () => (ready && yt.getDuration?.()) || 0,
    setVolume(v) { volume = v; if (ready) yt.setVolume(v); },
  };
}

export function createEngine(audioEl, on, cast = null) {
  const players = { audio: createAudio(audioEl, on), youtube: createYouTube(on), cast };
  let track = null, now = null, rate = 1;
  const applyRate = () => players.audio.setRate(track?.source === 'podcast' ? rate : 1);
  return {
    loaded: () => track,
    prepareYouTube: players.youtube.prepare,
    unlock() { if (!track) players.audio.unlock(); },
    isCast: () => Boolean(cast && now === cast),
    load(t, pos = 0, go = true, useCast = false, adopt = false) {
      const next = useCast ? cast : players[SOURCES[t.source].player];
      if (now && now !== next) now.stop();
      track = t; now = next;
      if (!adopt || !next.adopt?.(t)) next.load(t, pos, go);
      applyRate();
    },
    stop() { now?.stop(); track = now = null; },
    play() { now?.play(); }, pause() { now?.pause(); }, seek(p) { now?.seek(p); },
    position: () => now?.position() || 0,
    duration() { const d = now?.duration(); return Number.isFinite(d) && d > 0 ? d : track?.duration || 0; },
    setVolume(v, muted = false) { if (cast && now === cast) cast.setVolume(v, muted); else { players.audio.setVolume(muted ? 0 : v); players.youtube.setVolume(muted ? 0 : v); } },
    setRate(r) { rate = r; applyRate(); },
    // 같이 듣기에서 작은 오차를 부드럽게 맞출 때 아주 조금 빠르거나 느리게
    nudge(r) { if (now === players.audio) players.audio.setRate(r); },
  };
}
