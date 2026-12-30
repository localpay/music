// 소리를 내는 부분. 두 재생기(<audio>, 유튜브 공식 플레이어)가 같은 인터페이스를 가집니다.
//   load(track, 위치, 바로재생) play() pause() seek(초) position() duration() setVolume(0~100) stop()
import { SOURCES, isSpoken } from './sources.js';
import { fileOf } from './local-files.js';
import { sharedBlob } from './share-files.js';
import { isPageHidden } from './background.js';

function createAudio(audio, on) {
  let track=null, blob='', generation=0, attempt=0, pending=null, intended=false, stale=false;
  const free=()=>{if(blob)URL.revokeObjectURL(blob);blob='';};
  const live=fn=>()=>{if(track)fn();};
  const applySeek=()=>{
    if(pending===null)return;
    const d=audio.duration, p=Number.isFinite(d)&&d>0?Math.min(d,pending):pending;
    try{audio.currentTime=p;pending=null;}catch{/* metadata not ready; retry on loadedmetadata */}
  };
  const seek=p=>{
    pending=Math.max(0,Number(p)||0);
    if(audio.readyState>=1)applySeek();
    else {try{audio.currentTime=pending;}catch{}}
  };
  const play=()=>{
    if(!track)return;
    // 라이브 방송은 멈췄다 켜면 예전 소리가 아니라 지금 방송부터 다시 받음
    if(stale){stale=false;audio.src=track.stream;}
    intended=true;
    const token=generation,id=++attempt;
    const rejected=e=>{
      if(token!==generation||id!==attempt||!track||!intended)return;
      intended=false;
      if(e?.name==='AbortError'){on.state(false);return;}
      if(e?.name==='NotAllowedError')on.blocked();
      else on.error(e?.name==='NotSupportedError'?4:0);
    };
    try{Promise.resolve(audio.play()).catch(rejected);}catch(e){rejected(e);}
  };
  audio.addEventListener('loadedmetadata',live(()=>{applySeek();on.progress?.(true);}));
  audio.addEventListener('playing',live(()=>{if(audio.paused===true||!intended)return;on.state(true);on.progress?.(true);}));
  audio.addEventListener('pause',live(()=>{
    // A queued pause event from changing src must not override a newer play().
    if(audio.paused===false||audio.ended)return;
    intended=false;attempt++;on.state(false);on.progress?.(true);
  }));
  audio.addEventListener('ended',live(()=>{
    if(audio.ended===false||!intended)return;
    intended=false;attempt++;on.ended();
  }));
  audio.addEventListener('waiting',live(()=>{if(intended&&audio.paused!==true)on.waiting();}));
  audio.addEventListener('timeupdate',live(()=>on.progress?.(false)));
  audio.addEventListener('seeked',live(()=>on.progress?.(true)));
  audio.addEventListener('durationchange',live(()=>on.progress?.(true)));
  audio.addEventListener('error',live(()=>{if(audio.getAttribute('src')){intended=false;attempt++;on.error(audio.error?.code||0);}}));
  return {
    load(t,pos,go){
      generation++;attempt++;intended=Boolean(go);stale=false;
      const old=blob;blob='';track=t;pending=pos>0?pos:null;
      const url=t.source==='local'&&on.speakerUrl?.(t); // 스피커로 들을 때는 스피커가 열 수 있는 임시 주소
      if(!url&&(t.source==='local'||t.source==='shared'))blob=URL.createObjectURL(t.source==='local'?fileOf(t.id):sharedBlob(t.id));
      // Preserve the original element and its media session across tracks.
      // src changes reset the media resource; don't pause before the next play.
      audio.preload='auto';
      audio.src=blob||url||t.stream;
      // Set the default playback start position immediately; metadata event retries.
      try{audio.currentTime=Math.max(0,pos||0);}catch{}
      if(old)URL.revokeObjectURL(old);
      if(go)play();else audio.pause();
    },
    stop(){generation++;attempt++;intended=false;track=null;pending=null;audio.pause();audio.removeAttribute('src');audio.load?.();free();},
    play,
    pause(){intended=false;attempt++;audio.pause();stale=Boolean(track?.live);},
    seek,
    position:()=>pending??(audio.currentTime||0),
    duration:()=>audio.duration,
    setVolume(v){audio.volume=v/100;},
    setRate(r){audio.defaultPlaybackRate=audio.playbackRate=r;},
    // Existing room user-gesture unlock; never called by visibility/background code.
    unlock(){if(track)return;audio.src='data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACAAZGF0YQAAAAA=';audio.play().catch(()=>{});},
  };
}

function createYouTube(on) {
  let yt = null, ready = false, asked = false, pending = null, active = false, volume = 80;
  // 라이브는 시작 위치를 주지 않아 항상 지금 방송부터 재생
  const begin = ([videoId, startSeconds, go, live]) => { const v = live ? { videoId } : { videoId, startSeconds }; return go && !isPageHidden() ? yt.loadVideoById(v) : yt.cueVideoById(v); };
  // 유튜브 곡을 쓸 때만 공식 스크립트를 불러옴
  function prepare() {
    if (asked) return;
    asked = true;
    window.onYouTubeIframeAPIReady = () => {
      yt = new YT.Player('yt', {
        width: 320, height: 240, playerVars: { playsinline: 1, controls: 1, rel: 0, origin: location.origin },
        events: {
          onReady() { ready = true; yt.setVolume(volume); if (pending) begin(pending); pending = null; },
          onStateChange({ data }) { if (!active) return; if (data === 1) { if(isPageHidden()){yt.pauseVideo();on.state(false);}else on.state(true); } if (data === 2) on.state(false); if (data === 0) on.ended(); },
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
    load(t, pos, go) { active = true; prepare(); if (ready) begin([t.id, pos, go, t.live]); else pending = [t.id, pos, go, t.live]; },
    stop() { active = false; pending = null; if (ready) yt.stopVideo(); },
    play() { if(isPageHidden())return; if (ready) yt.playVideo(); else if (pending) pending[2] = true; },
    pause() { if (ready) yt.pauseVideo(); else if (pending) pending[2] = false; },
    seek(p) { if (ready) yt.seekTo(p, true); else if (pending) pending[1] = p; },
    position: () => (ready ? yt.getCurrentTime?.() : pending?.[1]) || 0,
    duration: () => (ready && yt.getDuration?.()) || 0,
    setVolume(v) { volume = v; if (ready) yt.setVolume(v); },
  };
}

export function createEngine(audioEl, on, cast = null) {
  const players = { audio: createAudio(audioEl, on), youtube: createYouTube(on), cast };
  let track = null, now = null, rate = 1;
  const applyRate = () => players.audio.setRate(isSpoken(track) ? rate : 1);
  return {
    loaded: () => track,
    prepareYouTube: players.youtube.prepare,
    unlock() { if (!track) players.audio.unlock(); },
    isCast: () => Boolean(cast && now === cast),
    isAudio: () => now === players.audio,
    load(t, pos = 0, go = true, useCast = false, adopt = false) {
      const next = useCast ? cast : players[SOURCES[t.source].player];
      if (t.live) pos = 0;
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
