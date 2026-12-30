// 재생 상태와 조작. 혼자 듣기와 같이 듣기가 같은 함수를 씁니다. 화면은 hooks로만 알립니다.
import { $, h, ask, item, note, pickFiles, share, sheet } from './ui.js';
import { api, refreshTracks, setUse } from './data.js';
import { allowedFor } from './license.js';
import { createEngine } from './engine.js';
import { bookIdOf } from './books.js';
import { createReceiver, deviceId, localIdOf, setDevice, sharedBlob, toShared } from './share-files.js';
import { cleanRooms, rememberRoom } from './rooms.js';
import { RADIO_CTX } from './radio.js';
import { isYouTubeMusicTrack, youtubeMusicPosition, youtubeMusicUrl } from './youtube-music.js';
import { createMediaControls, isPageHidden, nextBackgroundIndex, isDirectAudio } from './background.js';
import { createPlaybackProbe } from './playback-diagnostic.js';
import { matchAlternatives } from './alternatives.js';
import { cleanTrack } from './track.js';
import { canUpload, dropCastFiles, renewCastFile, uploadCastFile } from './cast-files.js';
import { createCastSender } from './cast-sender.js';
import { castDescriptor, CAST_UNSUPPORTED, disconnectPlan, nextCastIndex } from './cast-policy.js';
import { receiverInfo, validFavorite, sameReceiver } from './voice.js';
import { castControls, castTrackStatus } from './cast-ui.js';
import { createRemote } from './remote-play.js';
import { ACCEPT, localTracks, addFiles, hasFile, matchLocal, restoreFiles } from './local-files.js';
import { connectRoom, driftAction } from './room-client.js';
import { isSpoken, SOURCES, dedupe, errorText, uid } from './sources.js';
import { migrate, newId, store } from './storage.js';
import { readTaste } from './taste.js';

migrate();
export const hooks = { paint() {}, render() {}, go() {}, route: () => ({}) };

const saved = store.get('session', null);
export const S = {
  queue: saved?.queue || [], index: saved?.index ?? -1, ctx: saved?.ctx || '', playing: false, want: false, waiting: false, errors: 0,
  shuffle: store.get('shuffle', false), repeat: store.get('repeat', 'off'), volume: store.get('volume', 80), muted: false, rate: store.get('rate', 1),
  adFree: store.get('adFree', true), lockMode: store.get('lockMode',false)===true, autoBackground:store.get('autoBackground',false)===true, likes: store.get('likes', []), history: store.get('history', []), playlists: store.get('playlists', []),
  podPos: store.get('podPos', {}), books: store.get('books', []), castFiles: store.get('castFilesOk', false), rooms: cleanRooms(store.get('rooms', [])), recent: store.get('recent', []), me: store.get('me', null),
  recs: store.get('recs', {}), daily: store.get('daily', null), weekly: store.get('weekly', null), activity: store.get('activity', null),
  use: store.get('use', 'personal') === 'commercial' ? 'commercial' : 'personal', sources: store.get('sources', ['audius', 'archive', 'commons']),
  taste: readTaste(store.get('taste', null)),
  favoriteSpeaker:validFavorite(store.get('favoriteSpeaker',null)), recentSpeaker:receiverInfo(store.get('recentSpeaker',null)),
};
setUse(S.use);
export const current = () => S.queue[S.index];
export const slim = ({ desc, key, by, why, released, fresh, ...t }) => ({ ...t, savedAt: Date.now() });
export const keep = (k) => { if (!store.set(k, S[k])) note('저장 공간이 부족해 기록을 저장하지 못했어요.', true); };
const saveSession = () => { if (!R.room) store.set('session', { queue: S.queue.slice(0, 200).map(slim), index: S.index < 200 ? S.index : -1, ctx: S.ctx }); };

// 듣던 위치: 새로고침한 뒤 이어 듣기에 사용
let spot = store.get('sessionPos', null);
export const savedPos = () => (current() && spot?.id === uid(current()) ? spot.pos : 0);
export function savePos() {
  if (R.room || !engine.loaded() || !current() || uid(engine.loaded())!==uid(current())) return;
  const p=engine.position();if(!Number.isFinite(p))return;
  spot = { id: uid(current()), pos: Math.max(0,Math.floor(p)) };
  store.set('sessionPos', spot);
}

/* ---------- 재생 ---------- */
let nudge, sleepTimer = null, sleepEnd = false, backgroundNotice='', lastCheckpoint=0, checkpointKey='', backgroundApproval=null;
export const sleeping = () => Boolean(sleepTimer || sleepEnd);

const engineEvents = {
  speakerUrl: (t) => (remoteMode || remote.active() ? castDescriptor(t)?.url : ''),
  state(on) {
    S.playing = on; S.waiting = false;
    if (on) { S.want = true; S.errors = 0; clearTimeout(nudge); remember(current()); feedRadio(); if (current()?.source === 'station') hooks.stationPlayed?.(current()); if (current()?.source === 'book') rememberBook(current()); }
    else if(engine.isAudio()){S.want=false;checkpoint(true);}
    notify();
  },
  waiting() { S.waiting = true; notify(); },
  progress(force) { if(engine.isAudio()){checkpoint(force);syncMedia(force);} },
  ended() {
    const t = current();
    S.playing = false;
    S.waiting=false;
    if(!R.room && engine.isAudio() && t){spot={id:uid(t),pos:0};store.set('sessionPos',spot);}
    if (isSpoken(t)) { delete S.podPos[t.id]; keep('podPos'); }
    if (sleepEnd) { sleepEnd = false; S.want = false; note('취침 타이머로 재생을 멈췄어요.'); return notify(); }
    if (R.room) { roomNext(); return; }
    if (S.repeat === 'one') { if (engine.isCast()) start(0,true,true); else { S.want=true;engine.seek(0); engine.play(); } return; }
    if ((!S.shuffle || t?.source === 'book') && S.repeat === 'off' && S.index >= S.queue.length - 1) { S.want = false; return notify(); }
    step(1, true);
  },
  error(code) {
    const t = current();
    // Jamendo 주소가 만료되었으면 새 주소를 받아 한 번만 다시 시도
    if (t?.source === 'jamendo' && !t.fresh && navigator.onLine) {
      t.fresh = true;
      refreshTracks('jamendo', [t.id]).then(([n]) => { if (!n) throw new Error(); t.stream = n.stream; if (current() === t) engine.load(t, engine.position(), S.want, engine.isCast()); }).catch(() => { if (current() === t) failed(errorText(t.source, code, navigator.onLine)); });
      return;
    }
    failed(errorText(current()?.source, code, navigator.onLine));
  },
  blocked() { S.want = S.playing = S.waiting = false; checkpoint(true); notify(); const message='브라우저가 자동재생을 막았어요. 화면을 켜고 재생 버튼을 한 번 눌러 주세요.';if(isPageHidden())backgroundNotice=message;else note(message); },
  scriptFail() { S.want = false; notify(); note('YouTube 플레이어를 불러오지 못했어요. 광고 없는 음원은 계속 들을 수 있어요.', true); },
};
let castChoice = null, localVolume = null, castLeaving = false, castRejected=false, pendingCast=null, revision=0;
export const playRevision=()=>revision;
export const cast = createCastSender({on:{
  availability() { notify(); },
  connected({resumed}) {
    castChoice=null;castLeaving=false;castRejected=false;
    const plan=pendingCast;pendingCast=null;
    const device=cast.status().device;
    const reject=message=>{
      castRejected=true;castLeaving=true;
      if(!cast.disconnect({stopReceiver:false,suppress:true}))castLeaving=false;
      note(message,true);notify();
    };
    if(R.room)return reject('같이 듣기 중에는 스피커 연결을 사용할 수 없어요.');
    if(plan&&(plan.cancelled||plan.revision!==revision))return reject('재생 선택이 바뀌었어요. 스피커로 보내지 않았어요.');
    if(plan?.expected&&!sameReceiver(device,plan.expected))return reject('요청한 스피커와 달라 전송하지 않았어요. '+plan.expected.name+' 기기를 선택해 주세요.');
    const t=plan?.tracks?plan.tracks[plan.index]:current();
    if(!t||!castDescriptor(t)||!allowedFor(t,S.use))return reject('선택한 곡은 스피커로 보낼 수 없어요.');
    if(resumed&&!plan&&!cast.canAdopt(t))return reject('다른 재생 세션은 자동으로 변경하지 않아요.');
    localVolume={volume:S.volume,muted:S.muted};
    if(device){S.recentSpeaker=receiverInfo(device);keep('recentSpeaker');}
    // SDK label stays local to this profile/origin; never sent to Workers.
    if(resumed&&!plan){engine.load(t,0,false,true,true);notify();return;}
    if(plan?.tracks){
      if(plan.replaceOriginal&&current()===plan.replaceOriginal)replaceCurrent(t,plan.replaceOriginal);
      else playList(plan.tracks,plan.index,plan.ctx||'음성 명령 · Cast');
      return;
    }
    const p=engine.loaded()===t?engine.position():savedPos()||S.podPos[t.id]||0;
    const go=plan?.play===true || (engine.loaded()===t?S.playing||S.want:true);
    start(p,go);
  },
  disconnected(snapshot, explicit, suppress) {
    const wasRemote=engine.isCast();
    if (wasRemote) engine.stop();
    if (explicit) dropCastFiles(); // 연결을 직접 끊으면 임시 파일을 바로 지움. 그 밖에는 스피커가 계속 재생 중일 수 있어 3시간 뒤 지워짐
    castLeaving=false;castChoice=null;castRejected=false;pendingCast=null;
    if (localVolume) {Object.assign(S,localVolume);localVolume=null;engine.setVolume(S.volume,S.muted);}
    const plan=disconnectPlan(snapshot,explicit,suppress);
    if (!R.room && plan && current()===plan.track) {
      spot={id:uid(plan.track),pos:Math.floor(plan.position)};store.set('sessionPos',spot);
      if (!explicit) note('스피커 연결이 끊겼어요. 이 기기에서 재생 버튼을 눌러 이어 들을 수 있어요.',true);
      // A zero position is intentional; do not substitute a stale podcast bookmark.
      start(plan.position,plan.autoplay,false,1,true);
      if(explicit)note(plan.autoplay?'휴대폰에서 이어 재생해요.':'휴대폰으로 가져왔어요. 재생 버튼을 눌러 이어 들으세요.');
    } else if (wasRemote) {S.playing=S.want=S.waiting=false;}
    notify();
  },
  disconnectFailed(message) {castLeaving=false;note(message,true);notify();},
  state(playing,waiting) {
    if (!engine.isCast()) return;
    S.playing=playing;S.waiting=waiting;
    if (!waiting) S.want=playing;
    if (playing) {S.errors=0;remember(current());}
    notify();
  },
  volume(volume,muted) {if (cast.status().connected && !castLeaving && !R.room) {S.volume=volume;S.muted=muted;notify();}},
  ended() {if (engine.isCast()) engineEvents.ended();},
  stopped() {if (engine.isCast()) {S.want=S.playing=S.waiting=false;notify();}},
  error(message) {note(message,true);if(engine.isCast()){S.want=S.playing=S.waiting=false;notify();}},
}});
// 설치한 앱에서 스피커로 듣기(remote-play.js). 재생기는 그대로 <audio>이고 소리만 스피커에서 남
let remoteMode = false, remoteLeaving = false, phoneVolume = null;
export const remote = createRemote($('audio'), {
  connecting() { phoneVolume ??= S.volume; S.volume = Math.min(S.volume, 40); engine.setVolume(S.volume, S.muted); notify(); }, // 스피커에서 갑자기 큰 소리가 나지 않게
  connect() { remoteMode = true; note('스피커에서 재생해요.'); if (!S.playing && current()) resume(); readyNextFile(); notify(); },
  disconnect() {
    const t = current(), pos = engine.position(), go = remoteLeaving && (S.playing || S.want);
    remoteMode = remoteLeaving = false;
    if (phoneVolume !== null) { S.volume = phoneVolume; phoneVolume = null; engine.setVolume(S.volume, S.muted); }
    if (t && engine.isAudio()) { if (t.source === 'local') start(pos, go, false, 1, true); else if (!go) pause(); }
    dropCastFiles();
    note(go ? '휴대폰에서 이어 재생해요.' : '스피커 연결이 끊겼어요. 재생 버튼을 누르면 휴대폰에서 들을 수 있어요.', !go);
    notify();
  },
});
export const speakerOn = () => cast.status().connected || remote.active();
// 스피커가 열 수 있는 주소로 다시 불러와 기기 선택 창을 열 준비를 함
export async function prepareRemote(t) {
  if (R.room || current() !== t || !canSendTrack(t) || !remote.supported) return false;
  if (engine.loaded() !== t || !remote.ready()) {
    remoteMode = 'prepare';
    start(engine.loaded() === t ? engine.position() : savedPos(), S.playing || S.want, false, 1, true);
    remoteMode = true;
  }
  for (let i = 0; i < 50 && current() === t; i += 1) { if (remote.ready()) return true; await new Promise((r) => setTimeout(r, 200)); }
  return false;
}
export function promptRemote() { // 누른 순간 바로 불러야 함
  remoteLeaving = remote.active();
  return remote.prompt().then((m) => { if (remote.active()) setTimeout(() => { remoteLeaving = false; }, 1500); return m; });
}
export const engine = createEngine($('audio'), engineEvents, cast);
const media=createMediaControls({on:{
  play:()=>resume(),pause:()=>pause(),stop:()=>pause(),
  next:()=>step(1),previous:()=>step(-1),
  relativeSeek:delta=>seek(engine.position()+delta),seek:p=>seek(p)
}});
export const mediaSessionSupported=()=>media.supported;
const playbackProbe=createPlaybackProbe();let probeSeek=0;
function probeSnapshot(){
  const t=current(),loaded=engine.loaded();
  const direct=Boolean(t&&loaded===t&&isDirectAudio(t)&&engine.isAudio()&&!R.room&&!cast.status().connected&&!cast.status().ending&&!castLeaving);
  return {id:t?uid(t):'',revision:revision+':'+probeSeek,rate:isSpoken(t)?S.rate:1,direct,
    playing:direct&&S.playing&&!S.waiting,position:direct?engine.position():null,duration:direct?engine.duration():null};
}
export const playbackProbeStatus=()=>playbackProbe.status();
export function beginPlaybackProbe(){if(isPageHidden())return playbackProbe.status();return playbackProbe.begin(probeSnapshot());}
export const cancelPlaybackProbe=()=>playbackProbe.cancel();

export function syncMedia(force=false){
  const t=current(), loaded=engine.loaded();
  const active=!!(t&&loaded&&uid(t)===uid(loaded)&&(engine.isAudio()||engine.isCast()));
  media.sync({track:t,active,playing:S.playing||S.waiting&&S.want,duration:active?engine.duration():0,position:active?engine.position():0,
    rate:isSpoken(t)&&!R.room&&!engine.isCast()?S.rate:1,album:S.ctx,force});
}
function notify(){syncMedia();hooks.paint();}
export function checkpoint(force=false){
  const t=current(), loaded=engine.loaded();
  if(R.room||!t||!loaded||uid(t)!==uid(loaded))return;
  const key=uid(t), now=Date.now(), p=engine.position();
  if(!Number.isFinite(p)||(!force&&key===checkpointKey&&now-lastCheckpoint<5000))return;
  checkpointKey=key;lastCheckpoint=now;
  // A finished track is saved at its start, not its end.
  if(!S.want && !S.playing && engine.duration()>0 && p>=engine.duration()){
    spot={id:key,pos:0};store.set('sessionPos',spot);
    if(isSpoken(t)){delete S.podPos[t.id];keep('podPos');}
    return;
  }
  savePos();
  if(isSpoken(t)){
    if(p>10)S.podPos[t.id]=Math.floor(p);else delete S.podPos[t.id];
    S.podPos=Object.fromEntries(Object.entries(S.podPos).slice(-300));keep('podPos');
  }
}
export function onBackground(reason='visibilitychange'){
  playbackProbe.hidden(probeSnapshot(),reason);
  const t=current();
  if(t?.source==='youtube' && !engine.isCast()){
    // Only confirmed, actively playing video is eligible. A user pause or
    // failed/pending play is never a reason to start a different audio track.
    const wasActive=S.want||S.playing||S.waiting;
    const active=S.want&&S.playing&&engine.loaded()===t;
    const eligible=reason==='visibilitychange'&&isPageHidden()&&active&&autoBackgroundApplies();
    let candidate=null,index=-1;
    if(eligible){
      const approval=backgroundApproval;
      // No asynchronous lookup, navigation, or unapproved substitution here.
      if(approval?.original===t&&S.sources.includes(approval.candidate.source)){
        const [validated]=matchAlternatives(t,[approval.candidate],S.use);
        if(validated&&canAutoBackgroundPlay(validated))candidate=validated;
      }
      if(!candidate)index=nextBackgroundIndex(S.queue,S.index,{auto:true,repeat:S.repeat,shuffle:S.shuffle&&current()?.source!=='book',canPlay:canAutoBackgroundPlay});
    }
    clearTimeout(nudge);
    if(eligible&&(candidate||index>=0)){
      // Stop and deactivate the iframe before selecting local/direct audio.
      // Repeated hidden/pagehide events cannot advance this audio a second time.
      revision++;checkpoint(true);S.want=S.playing=S.waiting=false;engine.stop();backgroundApproval=null;
      if(candidate){
        const next=S.queue[S.index+1];
        if(next&&uid(next)===uid(candidate))S.index++;
        else {S.queue.splice(S.index+1,0,candidate);S.index++;}
        // Use the revalidated authorized stream even if it was already queued.
        S.queue[S.index]=candidate;
        backgroundNotice='화면이 보이지 않아 선택해 둔 대체 오디오를 처음부터 재생 요청했어요.';
      }else{
        S.index=index;backgroundNotice='화면이 보이지 않아 재생목록의 다음 오디오로 전환 요청했어요.';
      }
      S.errors=0;start(0,true,true,1,true);return;
    }
    S.want=S.playing=S.waiting=false;engine.pause();
    if(wasActive)backgroundNotice=eligible?'잠금 재생 가능한 다음 오디오가 없어 YouTube 영상을 멈췄어요. 화면을 켜고 공개 오디오 또는 공식 앱을 선택해 주세요.':'YouTube 영상 재생이 멈췄어요. 화면을 잠그기 전에 ‘YouTube Music에서 이어 듣기’를 눌러 주세요.';
    notify();
  }
  // Native audio and Cast remain untouched. Never force playback on resume.
}
export function onForeground(){
  playbackProbe.visible(probeSnapshot());
  syncMedia(true);hooks.paint();
  if(backgroundNotice){note(backgroundNotice);backgroundNotice='';}
}

// The app is still in the foreground and the user has explicitly chosen the
// official external service. Never open an app from onBackground/onForeground.
export function prepareYouTubeMusicHandoff(expected=current()){
  const t=current();
  if(!isYouTubeMusicTrack(t)||!isYouTubeMusicTrack(expected)||uid(t)!==uid(expected)||
     R.room||cast.status().connected||cast.status().ending||castLeaving||isPageHidden())return null;
  const loaded=engine.loaded();
  if(loaded&&uid(loaded)!==uid(t))return null;
  let p=savedPos();
  try{if(loaded){const v=engine.position();if(Number.isFinite(v))p=v;}}catch{}
  p=youtubeMusicPosition(p,Number(t.duration));
  const url=youtubeMusicUrl(t,p);if(!url)return null;
  revision++;clearTimeout(nudge);backgroundNotice='';backgroundApproval=null;
  spot={id:uid(t),pos:p};store.set('sessionPos',spot);saveSession();
  S.want=S.playing=S.waiting=false;
  // Stop the official iframe rather than leave it competing with the external app.
  // The selected track and saved position remain; resume is always manual.
  if(loaded)engine.stop();
  notify();return {track:t,position:p,url};
}

// The preference is local and opt-in; no background video or app launch.
export const lockApplies=()=>S.lockMode&&!R.room&&!cast.status().connected&&!cast.status().ending&&!castLeaving;
export const canLockPlay=t=>isDirectAudio(t)&&allowedFor(t,S.use)&&(t.source!=='local'||hasFile(t.id));
export const autoBackgroundApplies=()=>S.autoBackground&&!R.room&&!cast.status().connected&&!cast.status().ending&&!castLeaving&&!castRejected&&!pendingCast;
// Only direct playable audio from the existing catalog/local files. Do not
// send arbitrary imported URL values into the auto transition.
export function canAutoBackgroundPlay(t){
  if(!canLockPlay(t))return false;
  if(t.source==='local')return hasFile(t.id);
  const clean=cleanTrack(t);
  if(!clean?.stream||typeof t.stream!=='string')return false;
  try{return new URL(t.stream).href===new URL(clean.stream).href&&!new URL(t.stream).username&&!new URL(t.stream).password;}catch{return false;}
}
export function setAutoBackground(enabled){
  if(R.room||cast.status().connected||cast.status().ending||castLeaving||isPageHidden())return false;
  S.autoBackground=Boolean(enabled);if(!S.autoBackground)backgroundApproval=null;
  // Foreground video must be available for a later automatic transition.
  // The v6.0 proactive audio-only mode is a different, mutually exclusive choice.
  if(S.autoBackground&&S.lockMode){S.lockMode=false;keep('lockMode');revision++;}
  keep('autoBackground');notify();return true;
}
export const approvedBackgroundCandidate=()=>backgroundApproval&&backgroundApproval.original===current()?backgroundApproval.candidate:null;
export function approveBackgroundCandidate(original,candidate){
  if(current()!==original||!isYouTubeMusicTrack(original)||S.lockMode||isPageHidden()||
      R.room||cast.status().connected||cast.status().ending||castLeaving||pendingCast)return false;
  const [valid]=matchAlternatives(original,[candidate],S.use);
  if(!valid||!S.sources.includes(valid.source)||!canAutoBackgroundPlay(valid))return false;
  backgroundApproval={original,candidate:valid};return setAutoBackground(true);
}
export function clearBackgroundCandidate(){backgroundApproval=null;notify();}
export function setLockMode(enabled){
  if(R.room||cast.status().connected||cast.status().ending||castLeaving||isPageHidden())return false;
  if(S.lockMode===Boolean(enabled))return true;
  S.lockMode=Boolean(enabled);revision++;keep('lockMode');
  if(S.lockMode&&S.autoBackground){S.autoBackground=false;backgroundApproval=null;keep('autoBackground');}
  if(S.lockMode&&current()?.source==='youtube')prepareYouTubeMusicHandoff(current());
  notify();return true;
}
export function playLockCandidate(original,candidate){
  if(!lockApplies()||isPageHidden()||current()!==original)return false;
  const [valid]=matchAlternatives(original,[candidate],S.use);
  if(!valid||!canLockPlay(valid))return false;
  // A separate licensed recording may differ in timing. Explicitly replace
  // only the selected queue slot, not the user's saved playlists.
  S.queue[S.index]=valid;S.errors=0;start(0,true,false,1,true);hooks.render();return true;
}
export function playLockQueue(original){
  if(!lockApplies()||isPageHidden()||current()!==original)return false;
  const i=nextBackgroundIndex(S.queue,S.index,{direction:1,canPlay:canLockPlay});
  if(i<0)return false;
  S.index=i;S.errors=0;start();hooks.render();return true;
}

export function castControl(t=current()){
  if(remote.active())return {action:'disconnect',state:'connected',reason:'스피커에서 재생 중 · 다시 누르면 연결을 끊을 수 있어요',media:castTrackStatus(t,S.use),canChoose:false};
  return castControls(cast.status(),t,{use:S.use,room:!!R.room,leaving:castLeaving,rejected:castRejected});
}
export const castHint=(t=current())=>castControl(t).reason;
export const castEnabled=(t=current())=>['connect','disconnect'].includes(castControl(t).action);
export function saveFavoriteSpeaker(){
  const d=validFavorite(cast.status().device);
  if(!cast.status().connected||!d||castRejected){note('먼저 Cast 스피커에 연결해 주세요. 기기 식별 정보를 확인해야 저장할 수 있어요.');return false;}
  S.favoriteSpeaker=d;keep('favoriteSpeaker');note(d.name+' 스피커를 즐겨찾기에 저장했어요.');notify();return true;
}
export function clearFavoriteSpeaker(){S.favoriteSpeaker=null;keep('favoriteSpeaker');notify();note('즐겨 쓰는 스피커를 삭제했어요.');}
export function cancelCastIntent(){if(pendingCast)pendingCast.cancelled=true;}
// 내 파일을 스피커로: 처음 한 번 동의를 받아 기억. 다음 두 곡은 미리 올려 끊김을 줄임
let castUp = null;
export const castUpload = () => castUp;
export async function prepareFileCast(t, onProgress) {
  S.castFiles = true; store.set('castFilesOk', true);
  await uploadCastFile(t, onProgress);
  if (cast.status().connected && !R.room && current() === t && !engine.isCast()) start(engine.position(), true);
}
function readyNextFile() {
  const n = S.queue.length, soon = S.repeat === 'one' ? [] : [1, 2].map((d) => S.queue[(S.index + d) % n]);
  const files = soon.filter((t) => t && S.castFiles && canUpload(t));
  dropCastFiles([current(), ...files].map((t) => t.id));
  files.reduce((p, t) => p.then(() => (speakerOn() ? uploadCastFile(t).catch(() => {}) : null)), Promise.resolve()).then(() => { if (files.length && !speakerOn()) dropCastFiles(); });
}
export function canSendTrack(t){return !!(t&&castDescriptor(t)&&allowedFor(t,S.use));}
export function requestCastIntent({tracks=null,index=0,ctx='',expected=null,play=false,replaceOriginal=null,allowDiscovery=false}={}){
  if(R.room||castLeaving||castRejected)return Promise.resolve(false);
  const t=tracks?tracks[index]:current();
  if(!canSendTrack(t)){note(castTrackStatus(t,S.use).reason,true);return Promise.resolve(false);}
  const status=cast.refresh();
  if(status.connected){
    if(expected&&!sameReceiver(status.device,expected)){note('현재 연결된 '+status.name+' 대신 '+expected.name+' 기기를 선택하려면 먼저 연결을 해제해 주세요.',true);return Promise.resolve(false);}
    if(tracks){if(replaceOriginal&&current()===replaceOriginal)replaceCurrent(t,replaceOriginal);else playList(tracks,index,ctx||'음성 명령 · Cast');}
    else if(!engine.isCast())start(engine.loaded()===t?engine.position():savedPos(),play||S.playing||S.want);
    else if(play)resume();
    return Promise.resolve(true);
  }
  if(status.phase!=='ready'&&!(allowDiscovery&&status.phase==='no-devices')){note(status.reason,true);return Promise.resolve(false);}
  const plan={tracks,index,ctx,expected,play,replaceOriginal,revision,cancelled:false};
  pendingCast=plan;
  // Must run directly from a click/tap. Do not call requestSession from speech onend.
  return cast.request({allowNoDevices:allowDiscovery}).then(ok=>{if(pendingCast===plan){pendingCast=null;if(!ok)note(cast.status().requestError||'스피커 선택을 완료하지 않았어요. 다시 시도해 주세요.');}return ok;});
}
export function castAction() {
  if(remote.active())return promptRemote().then(m=>{if(m)note(m,true);});
  // A refresh can complete a pending handoff; never reconnect on that same tap.
  if(castLeaving||cast.status().ending){note('휴대폰으로 가져오는 중이에요.');return false;}
  const previous=cast.status().connected;
  cast.refresh();
  // A missed SDK event recovered by refresh must not invert the tap's meaning.
  if(previous!==cast.status().connected){note(cast.status().connected?'이미 스피커에 연결되어 있어요.':'스피커 연결이 이미 해제됐어요.');return false;}
  const control=castControl();
  if(control.action==='disconnect'){
    castLeaving=true;
    const ok=cast.disconnect(castRejected?{stopReceiver:false,suppress:true}:{});
    if(!ok)castLeaving=false;
    notify();return ok;
  }
  if(control.action==='busy'){note(control.reason);return false;}
  if(control.action==='connect')return requestCastIntent().then(ok=>{if(!ok&&cast.status().requestError)hooks.castRequestFailed?.();return ok;});
  hooks.castHelp?.();
}
export function stopCast() {if(remote.active())return castAction();if(cast.status().connected && !castLeaving)return castAction();return false;}
function failed(text) {
  S.playing = S.waiting = false; S.errors += 1;
  note(text, true);
  // 여러 곡이 연달아 실패하면 멈춤
  if (R.room || !navigator.onLine || S.errors >= 3 || S.queue.length < 2) { S.want = false; return notify(); }
  notify();
  const t = current();
  const next=()=>{if(current()===t && S.want && !S.playing)step(1,true);};
  if(isPageHidden()&&engine.isAudio())queueMicrotask(next);else setTimeout(next,1500);
}
function start(pos = 0, play = true, auto = false, direction = 1, exactPosition = false) {
  revision++;
  const t = current();
  if (!t) return;
  if(backgroundApproval&&backgroundApproval.original!==t)backgroundApproval=null;
  clearTimeout(nudge);
  S.playing = S.waiting = false; S.want = play;
  if (!R.room) saveSession();
  if ((castLeaving||castRejected) && !R.room) { S.want=false; notify(); return; }
  if (isPageHidden() && t.source==='youtube' && !cast.status().connected) {
    engine.stop();S.want=S.playing=S.waiting=false;
    backgroundNotice='화면이 꺼져 YouTube 영상은 재생하지 않았어요. 화면을 켠 후 재생해 주세요.';
    notify();return;
  }
  if(lockApplies()&&t.source==='youtube'){
    engine.stop();S.want=S.playing=S.waiting=false;
    spot={id:uid(t),pos:youtubeMusicPosition(pos,Number(t.duration))};store.set('sessionPos',spot);
    notify();
    if(play&&!isPageHidden())hooks.lockChoice?.(t);
    return;
  }
  castUp = null;
  if (remoteMode === true && !remote.active()) { remoteMode = false; if (!cast.status().connected) dropCastFiles(); } // 준비만 하고 연결하지 않은 채 다른 곡으로 넘어감
  if (!R.room && speakerOn() && t.source === 'local') renewCastFile(t.id);
  if (!R.room && speakerOn() && !castDescriptor(t) && canUpload(t) && allowedFor(t, S.use) && S.castFiles) {
    // 스피커에 연결된 채 내 파일로 넘어옴: 올린 뒤 같은 곡이면 이어서 보냄
    engine.stop(); S.waiting = true; hooks.paint();
    const at = revision;
    uploadCastFile(t, (p) => { if (at === revision) { castUp = p; hooks.paint(); } }).then(() => { if (at === revision) start(pos, play, auto, direction, exactPosition); },
      (e) => { if (at === revision) { castUp = null; S.waiting = S.want = false; note(e.message, true); notify(); } });
    return;
  }
  if (!R.room && remote.active() && !canSendTrack(t)) {
    const i = auto ? nextCastIndex(S.queue, S.index, { direction, auto, repeat: S.repeat, shuffle: S.shuffle, canPlay: (x) => (castDescriptor(x) || S.castFiles && canUpload(x)) && allowedFor(x, S.use) }) : -1;
    if (i >= 0) { S.index = i; return start(0, play, auto, direction); }
    note('이 곡은 스피커로 보낼 수 없어 휴대폰에서 재생해요.', true);
  }
  if (!R.room && cast.status().connected && (!castDescriptor(t) || !allowedFor(t,S.use))) {
    engine.stop();
    if (!castChoice) {
      castChoice=window.confirm(CAST_UNSUPPORTED+'\n\n확인: 이 곡을 건너뛰고 스피커로 계속 듣기\n취소: 연결을 해제하고 폰에서 듣기\n(선택은 연결하는 동안 유지돼요.)')?'skip':'phone';
    }
    if (castChoice==='phone') {
      castLeaving=true;
      if(!cast.disconnect({override:{track:t,position:pos,playing:play}})){castLeaving=false;S.want=false;}
      notify(); return;
    }
    const i=nextCastIndex(S.queue,S.index,{direction,auto,repeat:S.repeat,shuffle:S.shuffle,canPlay:x=>(castDescriptor(x)||S.castFiles&&canUpload(x))&&allowedFor(x,S.use)});
    if (i<0) { S.want=false; note('이후 스피커로 보낼 수 있는 곡이 없어요.'); notify(); return; }
    S.index=i;return start(0,play,auto,direction);
  }
  if (!allowedFor(t, S.use)) {
    engine.stop();
    return failed('상업 모드에서 쓸 수 없는 라이선스라 재생하지 않았어요.');
  }
  if (t.source === 'local' && !hasFile(t.id)) {
    engine.stop();
    if (auto) return failed('파일을 다시 골라야 하는 곡이라 다음 곡으로 넘어가요.');
    S.want = false; notify();
    return repick();
  }
  if (t.source === 'shared' && !sharedBlob(t.id)) { engine.stop(); S.waiting = true; files?.want(t); hooks.paint(); return; }
  if (!exactPosition && !pos && isSpoken(t) && !R.room) pos = S.podPos[t.id] || 0;
  if (isSpoken(t) && !exactPosition && t.duration > 60 && pos > t.duration - 5) pos = 0; // 끝까지 들은 회차는 처음부터
  // Keep the native media session registered across direct-audio track changes.
  // The video window still needs its foreground layout before an iframe load.
  if(t.source==='youtube')notify();
  else {S.waiting=Boolean(play);hooks.paint();}
  engine.load(t, pos, play, !R.room && cast.status().connected);
  if (engine.isCast() || remote.active()) readyNextFile();
  if (play && t.source === 'youtube') nudge = setTimeout(() => { if (!S.playing && S.want) note('재생이 안 되면 영상 창을 한 번 눌러 주세요.'); }, 4000);
  checkpoint(true);syncMedia(true);hooks.paint();
}
function remember(t) {
  if (!t || t.source === 'shared' || (S.history[0] && uid(S.history[0]) === uid(t))) return;
  S.history = dedupe([slim(t), ...S.history]).slice(0, 100);
  keep('history');
}

/* ---------- 내 파일 ---------- */
export const chooseFiles = (play = true) => pickFiles(ACCEPT, true, (fs) => takeFiles(fs, play));
export async function takeFiles(fs, play = true) {
  note('파일을 읽는 중이에요.');
  const { added, rejected, unsaved } = await addFiles(fs);
  if (rejected.length) note(`mp3, m4a, ogg, wav만 열 수 있어요. 뺀 파일: ${rejected.slice(0, 3).join(', ')}${rejected.length > 3 ? ` 외 ${rejected.length - 3}개` : ''}`, true);
  else if (unsaved.length) note(`저장 공간이 부족해 ${unsaved.length}개는 이번에만 들을 수 있어요. 필요 없는 파일을 빼고 다시 추가해 주세요.`, true);
  else note(`${added.length}개 파일을 이 기기에 보관했어요. 다음에도 바로 들을 수 있어요.`);
  if (!added.length) return;
  const i = added.findIndex((t) => t.id === current()?.id);
  if (!R.room && current()?.source === 'local' && !engine.loaded() && i >= 0) start(savedPos()); // 다시 고른 파일이면 그 곡부터
  else if (play) { if (R.room) roomAdd(added); else playList(added, 0, '내 파일'); }
  notify(); hooks.render();
}
const repick = () => sheet('파일을 다시 골라 주세요', h('p', { textContent: '이 기기에 보관되지 않은 파일이에요. 같은 파일을 고르면 보관하고 이어서 들을 수 있어요.' }), item('file', '파일 고르기', () => chooseFiles(false)));

// 보관해 둔 파일을 다시 연결하고 화면을 새로 그림
// 듣던 책: 책마다 마지막으로 들은 장을 기억
function rememberBook(t) {
  const id = bookIdOf(t);
  S.books = [{ id, title: t.artist, art: t.art, chapter: t.id, name: t.title }, ...S.books.filter((b) => b.id !== id)].slice(0, 20);
  keep('books'); hooks.bookPlayed?.();
}
export const wakeFiles = async () => { if (await restoreFiles()) { notify(); hooks.render(); } };
// 유튜브 곡과 같은 노래가 내 파일에 있으면 내 파일로 바꿈
const own = (t) => (R.room ? t : matchLocal(t) || t);

/* ---------- 조작 ---------- */
function waitForCastReturn(){
  if(!castLeaving&&!cast.status().ending)return false;
  note('휴대폰으로 가져오는 중이에요. 전환 후 곡을 선택해 주세요.');return true;
}
// 방에 담기 전에: 라이브는 빼고, 내 파일은 동의를 받은 뒤 방에서 들을 수 있는 형태로 바꿈
let agreed = false;
const agree = () => agreed || new Promise((done) => {
  const dlg = $('dlg'), end = (yes) => { dlg.removeEventListener('close', closed); done(yes); };
  // 바로 앞에 닫힌 창의 신호가 늦게 올 수 있어, 이 창이 정말 닫혔을 때만 취소로 봄
  const closed = () => setTimeout(() => { if (!dlg.open || !yes.isConnected) end(false); }, 60);
  const yes = item('people', '방에서 함께 듣기', () => { agreed = true; end(true); });
  sheet('내 파일을 방 사람들과 함께 들을까요?',
    h('p', { textContent: '파일이 인터넷을 거쳐 방에 있는 사람들에게 전달돼요. 서버에는 저장하지 않고, 받은 사람도 방에 있는 동안만 들을 수 있어요.' }),
    h('p', { textContent: '직접 녹음했거나 함께 들어도 된다고 허락받은 파일만 담아 주세요. 내가 방에 있어야 다른 사람이 들을 수 있어요.' }), yes);
  dlg.addEventListener('close', closed);
});
async function forRoom(tracks) {
  let ts = tracks.filter((t) => !t.live && t.source !== 'shared');
  if (ts.length < tracks.length) note('라이브 라디오는 같이 듣기 방에 담을 수 없어요.', true);
  if (ts.some((t) => t.source === 'local')) {
    const yes = await agree(), id = await device;
    const made = ts.map((t) => (t.source !== 'local' ? t : yes ? toShared(t, id) : null));
    if (yes && made.some((t) => !t)) note('40MB가 넘거나 이 기기에 없는 파일은 방에 담을 수 없어요.', true);
    ts = made.filter(Boolean);
  }
  return ts.map(slim);
}
async function roomAdd(tracks, next = false) {
  const room = R.room, ok = await forRoom(tracks.slice(0, 50));
  if (ok.length && R.room === room && room.send({ t: 'add', tracks: ok, next }) && ok.length === tracks.length) note(ok.length === 1 ? `방에 담았어요: ${ok[0].title}` : `${ok.length}곡을 방에 담았어요.`);
}
export function selectCastHandoff(t,position){
  if(R.room||cast.status().connected||waitForCastReturn()||!canSendTrack(t))return false;
  Object.assign(S,{queue:[t],index:0,ctx:'Chrome에서 이어 듣기',errors:0});
  start(position,false,false,1,true);return true;
}
export function playList(tracks, i = 0, ctx = '', { exact = false } = {}) {
  if (!tracks[i]||waitForCastReturn()) return;
  if (R.room) return roomAdd([tracks[i]]);
  const queue = exact ? [...tracks] : tracks.map(own);
  if (queue[i] !== tracks[i]) note('내 파일에 있는 곡이라 광고 없이 재생해요.');
  Object.assign(S, { queue, index: i, ctx, errors: 0 });
  start();
}
// 곡 라디오: 고른 곡을 바로 재생하고 비슷한 곡을 뒤에 이어 붙임. 끝에 가까워지면 지금 곡을 기준으로 더 찾음
export const canRadio = (t) => Boolean(t && !R.room && !t.live && !isSpoken(t));
export function startRadio(t) {
  if (!canRadio(t) || waitForCastReturn()) return;
  const ctx = RADIO_CTX + t.title.slice(0, 60);
  feeding = null; fedAt = '';
  if (current() && uid(current()) === uid(t) && engine.loaded()) { Object.assign(S, { queue: [current()], index: 0, ctx, errors: 0 }); saveSession(); notify(); hooks.render(); }
  else playList([t], 0, ctx);
  note('비슷한 곡을 찾고 있어요.');
  feedRadio(true);
}
let feeding = null, fedAt = '';
export async function feedRadio(first = false) {
  const seed = current(), ctx = S.ctx;
  if (feeding || R.room || !seed || !ctx?.startsWith(RADIO_CTX) || S.queue.length - S.index > 3) return;
  const key = `${uid(seed)}|${S.queue.length}`;
  if (key === fedAt) return; // 같은 자리에서 검색 한도를 거듭 쓰지 않음
  fedAt = key;
  const job = feeding = {};
  try {
    const got = await hooks.radio(seed);
    if (job !== feeding || R.room || S.ctx !== ctx) return;
    const have = new Set(S.queue.map(uid)), more = got.map(own).filter((t) => !have.has(uid(t)) && have.add(uid(t))).slice(0, 25);
    if (S.index > 60) { S.queue.splice(0, S.index - 20); S.index = 20; }
    S.queue.push(...more); saveSession(); notify();
    if (first) note(more.length ? `비슷한 곡 ${more.length}곡을 이어서 재생해요.` : '비슷한 곡을 찾지 못했어요. 다른 곡으로 시도해 보세요.', !more.length);
    if (hooks.route().name === 'queue') hooks.render();
  } catch (e) { if (job === feeding) note(e.message, true); } finally { if (job === feeding) feeding = null; }
}
export function replaceCurrent(t, original) {
  if (R.room || current() !== original || !allowedFor(t, S.use)||waitForCastReturn()) return;
  S.queue[S.index] = t; S.errors = 0; start(); hooks.render();
}
export function playAll(tracks, ctx) {
  if (!tracks.length) return;
  if (R.room) return roomAdd(tracks);
  const eligible=lockApplies()?tracks.map((t,i)=>canLockPlay(t)?i:-1).filter(i=>i>=0):[];
  const i=eligible.length?eligible[S.shuffle?Math.floor(Math.random()*eligible.length):0]:S.shuffle?Math.floor(Math.random()*tracks.length):0;
  playList(tracks,i,ctx);
}
export function enqueue(t, next = false) {
  if (R.room) return roomAdd([t], next);
  if (!current()) return playList([t]);
  t = own(t);
  S.queue.splice(next ? S.index + 1 : S.queue.length, 0, t);
  saveSession();
  note(next ? '다음 곡으로 넣었어요.' : '재생목록에 넣었어요.');
  if (hooks.route().name === 'queue') hooks.render();
}
export function jump(i) { if(waitForCastReturn())return; if (R.room) R.room.send({ t: 'play', key: S.queue[i].key }); else { S.index = i; S.errors = 0; start(); } }
export function resume() {
  revision++;
  if (!current()) return note('먼저 듣고 싶은 노래를 골라 주세요.');
  if(isPageHidden() && current().source==='youtube')return;
  if(lockApplies()&&current().source==='youtube'){
    if(engine.loaded())prepareYouTubeMusicHandoff(current());
    return hooks.lockChoice?.(current());
  }
  if (!engine.loaded()) {if(R.room){R.room.send({t:'set',key:R.key,playing:true});return start(base?expected():0,true);} return start(savedPos());}
  S.want = true;if(engine.isAudio()&&!S.playing)S.waiting=true;notify();
  if (R.room) R.room.send({ t: 'set', key: R.key, playing: true });
  engine.play();
}
export function pause() {
  revision++;
  if (!current()) return;
  S.want = false;
  if (R.room) R.room.send({ t: 'set', key: R.key, playing: false, pos: engine.position() });
  engine.pause(); S.playing=S.waiting=false; checkpoint(true); notify();
}
export const isOn = () => S.playing || (S.want && (current()?.source === 'youtube' || S.waiting));
export const toggle = () => (isOn() ? pause() : resume());
export function seek(p) {
  if (current()?.live) return; // 라이브는 위치를 옮길 수 없음
  probeSeek++;
  const d = engine.duration();
  p = Math.max(0, d ? Math.min(d, p) : p);
  engine.seek(p);checkpoint(true);syncMedia(true);
  if (R.room) R.room.send({ t: 'set', key: R.key, pos: p });
}
export function step(d, auto = false) {
  if(waitForCastReturn())return;
  const n = S.queue.length;
  if (!n) return;
  if (d < 0 && engine.position() > 5) return seek(0);
  if (R.room) return R.room.send({ t: 'step', d, key: R.key });
  let i;
  if((isPageHidden()&&!cast.status().connected)||lockApplies()){
    i=nextBackgroundIndex(S.queue,S.index,{direction:d,auto,repeat:S.repeat,shuffle:S.shuffle,
      canPlay:isPageHidden()&&S.autoBackground?canAutoBackgroundPlay:canLockPlay});
    if(i<0){S.want=S.playing=S.waiting=false;engine.pause();checkpoint(true);
      backgroundNotice='잠금 재생 가능한 오디오 곡이 없어요.';notify();if(!isPageHidden()){note(backgroundNotice);backgroundNotice='';}return;}
    if(S.queue[(S.index+d+n)%n]?.source==='youtube'){backgroundNotice='YouTube 영상은 건너뛰고 재생목록의 오디오 곡을 이어서 들었어요.';if(!isPageHidden()){note(backgroundNotice);backgroundNotice='';}}
  } else {
    i=(S.index+d+n)%n;
    if(S.shuffle&&n>1&&current()?.source!=='book')do{i=Math.floor(Math.random()*n);}while(i===S.index);
  }
  if (!auto) S.errors = 0;
  S.index = i; start(0, true, auto, d);
}
export function removeAt(i) {
  if (R.room) return R.room.send({ t: 'remove', key: S.queue[i].key });
  const was = i === S.index;
  if(was&&waitForCastReturn())return;
  if(was)revision++;
  S.queue.splice(i, 1);
  if (i < S.index || (was && i >= S.queue.length)) S.index -= 1;
  if (was) { if (current()) start(0, S.want); else { S.index = -1; S.want = S.playing = false; engine.stop(); } }
  saveSession(); notify(); hooks.render();
}
export function moveTo(i, to) {
  if (i === to || to < 0 || to >= S.queue.length) return;
  if (R.room) R.room.send({ t: 'move', key: S.queue[i].key, to });
  const cur = current();
  S.queue.splice(to, 0, ...S.queue.splice(i, 1));
  S.index = S.queue.indexOf(cur);
  saveSession();
}
export function removeDupes() {
  if (R.room) { R.room.send({ t: 'dedupe' }); return note('중복 곡을 뺐어요.'); }
  const cur = current(), n = S.queue.length, id = cur && uid(cur);
  S.queue = dedupe(S.queue.filter((t) => t === cur || uid(t) !== id));
  S.index = S.queue.indexOf(cur);
  note(n === S.queue.length ? '중복 곡이 없어요.' : `중복 ${n - S.queue.length}곡을 뺐어요.`);
  saveSession(); hooks.render();
}
export function setVolume(v) { S.volume = Math.max(0, Math.min(100, Math.round(v))); S.muted = false; engine.setVolume(S.volume); if(!engine.isCast()&&!remote.active()) keep('volume'); notify(); }
export function mute() { S.muted = !S.muted; engine.setVolume(S.volume,S.muted); notify(); }
export function setRate(r) { probeSeek++;S.rate = r; engine.setRate(r); keep('rate'); syncMedia(true);notify(); }
export const repeatMode = () => (R.room ? R.state?.repeat || 'off' : S.repeat);
export function flipShuffle() {
  if (R.room) { R.room.send({ t: 'shuffle' }); return note('남은 곡을 섞었어요.'); }
  S.shuffle = !S.shuffle; keep('shuffle'); notify(); note(`셔플을 ${S.shuffle ? '켰어요' : '껐어요'}.`);
}
export function flipRepeat() {
  const m = { off: 'all', all: 'one', one: 'off' }[repeatMode()];
  if (R.room) R.room.send({ t: 'repeat', mode: m }); else { S.repeat = m; keep('repeat'); notify(); }
  note({ off: '반복을 껐어요.', all: '전체 반복을 켰어요.', one: '한 곡 반복을 켰어요.' }[m]);
}
export function setSleep(min) {
  clearTimeout(sleepTimer); sleepTimer = null; sleepEnd = min === 'end';
  if (min > 0) sleepTimer = setTimeout(() => { sleepTimer = null; S.want = false; engine.pause(); S.playing=S.waiting=false;checkpoint(true);notify(); note('취침 타이머로 재생을 멈췄어요.'); }, min * 60000);
  note(min === 'end' ? '이 곡이 끝나면 멈출게요.' : min ? `${min}분 뒤에 멈출게요.` : '취침 타이머를 껐어요.');
  notify();
}

/* ---------- 좋아요와 플레이리스트 ---------- */
export const liked = (t) => S.likes.some((l) => uid(l) === uid(t));
export function like(t) {
  if (!t) return;
  if (t.source === 'shared') { const mine = localTracks().find((x) => x.id === localIdOf(t.id)); if (!mine) return note('다른 사람의 파일은 방에서만 들을 수 있어요.', true); t = mine; }
  const had = liked(t);
  S.likes = had ? S.likes.filter((l) => uid(l) !== uid(t)) : [slim(t), ...S.likes];
  keep('likes'); notify();
  note(had ? '좋아요를 취소했어요.' : '좋아요에 담았어요.');
  if (['liked', 'library'].includes(hooks.route().name)) hooks.render();
}
export const newPlaylist = (tracks = []) => ask('새 플레이리스트', [{ label: '이름', ph: '예: 주말 아침' }], '만들기', (name) => {
  const p = { id: newId(), name, tracks: tracks.map(slim) };
  S.playlists.unshift(p); keep('playlists');
  if (tracks.length) { note(`"${name}"에 담았어요.`); if (hooks.route().name === 'library') hooks.render(); } else hooks.go(`#/playlist/${p.id}`);
});
export const addTo = (t) => sheet('플레이리스트에 담기', item('plus', '새 플레이리스트', () => newPlaylist([t])), S.playlists.map((p) => item('library', p.name, () => {
  if (p.tracks.some((x) => uid(x) === uid(t))) return note('이미 담긴 곡이에요.');
  p.tracks.push(slim(t)); keep('playlists'); note(`"${p.name}"에 담았어요.`);
})));

/* ---------- 같이 듣기 ---------- */
export const R = { room: null, state: null, key: null, status: 'off' };
let seq = -1, base = null, lastPos = 0, lastFix = 0;
const expected = () => base.pos + (base.playing ? (performance.now() - base.at) / 1000 : 0);

// 파일 전달. 비밀값은 이 기기에만 두고 방에는 거기서 만든 번호로 표시됨
let files = null;
const secret = store.get('device', null) || (() => { const k = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join(''); store.set('device', k); return k; })();
const device = deviceId(secret).then((id) => { setDevice(id); return id; });
let painted = 0;
const openFiles = (room) => createReceiver({
  send: (m) => room.send(m), sendRaw: (b) => room.sendRaw(b),
  onProgress() { if (performance.now() - painted > 300) { painted = performance.now(); hooks.paint(); } },
  onReady(id) { reported.add(id); room.send({ t: 'have', id }); if (R.room === room && current()?.id === id && !engine.loaded()) start(expected(), base.playing); hooks.paint(); },
  onFail(id) { if (current()?.id === id) { S.waiting = false; note('파일을 받지 못했어요. 파일 주인의 휴대폰 화면이 꺼져 있을 수 있어요. 다음 곡으로 넘기거나 잠시 후 다시 재생해 주세요.', true); notify(); } },
});
// 재생 막대에 보여 줄 파일 상태
export function fileNote(t) {
  if (!R.room || t?.source !== 'shared') return '';
  const p = files?.progress(t.id);
  if (p != null) return `파일 받는 중 ${p}%`;
  return R.state?.wait === t.id ? '모두 받으면 함께 시작해요' : '';
}
// 곡이 끝나면 방의 답을 기다리지 않고 다음 곡을 바로 이어 틂. 소리가 끊기면 화면이 꺼진 휴대폰이 재생을 멈추기 때문
let moved = null;
const reported = new Set();
function roomNext() {
  const from = R.key, mode = R.state?.repeat || 'off', last = S.index >= S.queue.length - 1;
  R.room.send({ t: 'step', d: 1, key: from, ended: true });
  const i = mode === 'one' ? S.index : !last ? S.index + 1 : mode === 'all' ? 0 : -1, t = S.queue[i];
  if (!t || (t.source === 'shared' && !sharedBlob(t.id))) return notify();
  moved = { from, at: performance.now() }; S.index = i; R.key = t.key;
  base = { pos: 0, playing: true, at: performance.now() };
  start(0, true, true);
}
function applyRoom(r, delay) {
  const first = !R.state;
  // 방금 다음 곡으로 넘어갔는데 아직 이전 곡이 적힌 소식이 오면 재생은 건드리지 않음
  if (moved && r.cur === moved.from && r.cur !== R.key && performance.now() - moved.at < 5000) { R.state = r; return; }
  if (r.cur !== moved?.from) moved = null;
  R.state = r;
  const noted = S.rooms.find((x) => x.code === r.code), pinned = Boolean(r.pinned);
  if (first || noted?.name !== r.name || noted?.pinned !== pinned) { S.rooms = rememberRoom(S.rooms, { code: r.code, name: r.name, pinned }); keep('rooms'); if (hooks.route().name === 'library') hooks.render(); }
  base = { pos: r.pos + (r.playing ? delay : 0), playing: r.playing, at: performance.now() };
  S.queue = r.queue.map((q) => ({ ...q.track, key: q.key, by: q.by }));
  S.index = r.queue.findIndex((q) => q.key === r.cur);
  S.ctx = r.name;
  // 모두의 화면이 꺼져 있던 사이 곡이 끝났으면 끝난 자리를 재생하지 않고 다음 곡으로
  const span = current()?.duration;
  const alone = (r.members || []).length < 2, late = alone ? span + 3 : span * 1.1 + 30; // 길이 정보가 조금 틀린 파일을 자르지 않도록 여유를 둠
  if (r.playing && span > 0 && r.pos > late && !(r.cur === R.key && S.playing)) { R.key = r.cur; R.room.send({ t: 'step', d: 1, key: r.cur, ended: true }); return notify(); }
  if (r.cur !== R.key) {
    R.key = r.cur;
    if (current()) start(base.pos, r.playing); else { S.want = S.playing = false; engine.stop(); }
  } else if (r.seq !== seq && current()) {
    if(isPageHidden()&&current().source==='youtube'){S.want=S.playing=S.waiting=false;engine.pause();seq=r.seq;notify();return;}
    S.want = r.playing;
    if (Math.abs(engine.position() - base.pos) > 2) engine.seek(base.pos);
    if (r.playing && !S.playing) engine.play();
    if (!r.playing && S.playing) engine.pause();
  }
  if (r.wait && r.seq !== seq && sharedBlob(r.wait)) R.room.send({ t: 'have', id: r.wait });
  seq = r.seq;
  // 지금 곡과 다음 두 곡까지 미리 받음
  const soon = S.queue.slice(Math.max(0, S.index), Math.max(0, S.index) + 3).filter((t) => t.source === 'shared');
  files?.keepOnly(new Set([...soon, ...S.queue.slice(Math.max(0, S.index - 1), S.index)].map((t) => t.id)));
  soon.forEach((t) => { if (!sharedBlob(t.id)) files?.want(t); else if (!localIdOf(t.id) && !reported.has(t.id)) { reported.add(t.id); R.room.send({ t: 'have', id: t.id }); } });
  notify();
  if (first || (hooks.route().name === 'queue' && !hooks.dragging)) hooks.render();
}
// 5초마다 방의 위치와 비교해 작은 오차는 속도로, 큰 오차는 이동으로 맞춤
setInterval(() => {
  const p = engine.position(), moving = p !== lastPos;
  lastPos = p;
  if (!R.room || R.status !== 'on' || !base?.playing || !S.playing || !moving) return;
  const d = engine.duration(), e = expected();
  if (d && e > d - 3) return;
  const a = driftAction(p - e, current().source);
  if (a.seek && performance.now() - lastFix > 15000) { lastFix = performance.now(); engine.nudge(1); engine.seek(e); } else if (a.rate) engine.nudge(a.rate);
}, 5000);

export function enterRoom(code, { name = '', mine = false, pinned } = {}) {
  revision++;
  if(cast.status().connected){castLeaving=true;if(!cast.disconnect({suppress:true})){castLeaving=false;return;} }
  leaveRoom(true);
  engine.unlock();
  Object.assign(S, { queue: [], index: -1, want: false, playing: false });
  engine.stop(); engine.setRate(1);
  R.status = 'retry';
  store.set('lastRoom', { code, at: Date.now() });
  S.rooms = rememberRoom(S.rooms, { code, name, mine, pinned }); keep('rooms');
  R.room = connectRoom(code, { ...S.me, key: secret }, {
    onFile(m) { if (m.t === 'get') files?.give(m); else if (current()?.id === m.id && !sharedBlob(m.id)) note('파일 주인이 방에 없어 받을 수 없어요.', true); },
    onChunk: (b) => files?.chunk(b),
    onState: applyRoom,
    onEvent(m) { note(m.kind === 'skip' ? `파일 주인이 방에 없어 "${m.name}"을 건너뛰었어요.` : `${m.name}님이 ${m.kind === 'join' ? '들어왔어요' : '나갔어요'}.`); },
    onStatus(s) {
      if (R.status === s) return;
      R.status = s;
      if (s !== 'on') reported.clear();
      if (s === 'lost') note('방과 연결이 끊겼어요. 재생목록 화면에서 다시 연결해 주세요.', true);
      if (s === 'closed') { const { code: gone, name } = { code: R.room.code, name: R.state?.name }; leaveRoom(true); dropRoom(gone); note(`"${name || '방'}"이 없어졌어요.`); hooks.go('#/library'); return; }
      if (s === 'kicked') { leaveRoom(true); note('요청이 너무 많아 방에서 나왔어요. 잠시 후 다시 참여해 주세요.', true); }
      if (hooks.route().name === 'queue') hooks.render();
    },
  });
  files = openFiles(R.room);
  hooks.go('#/queue');
}
export function leaveRoom(silent) {
  if (!R.room) return;
  R.room.close();
  Object.assign(R, { room: null, state: null, key: null, status: 'off' }); seq = -1; base = null; moved = null; reported.clear();
  // 내가 담은 파일은 내 파일로 되돌리고, 다른 사람의 파일은 목록에서 뺌
  const cur = current(), mine = (t) => localTracks().find((x) => x.id === localIdOf(t.id));
  if (cur?.source === 'shared') { engine.stop(); S.want = S.playing = S.waiting = false; }
  const kept = S.queue.map((t) => [t, t.source === 'shared' ? mine(t) : t]).filter(([, t]) => t);
  S.index = kept.findIndex(([t]) => t === cur); if (S.index < 0 && kept.length) S.index = 0;
  S.queue = kept.map(([, { key, by, ...t }]) => t); S.ctx = '';
  files?.close(); files = null;
  engine.setRate(S.rate);
  if (!silent) { store.set('lastRoom', null); note('방에서 나왔어요. 내 라이브러리에서 다시 들어갈 수 있어요.'); }
  notify(); hooks.render();
}
async function hostRoom(name, tracks, pinned = false) {
  const carry = await forRoom(tracks || S.queue.slice(Math.max(0, S.index), Math.max(0, S.index) + 50));
  if (tracks && !carry.length) return;
  try {
    const { code } = await api('/api/room', { method: 'POST', body: JSON.stringify({ name, key: secret, pinned }) });
    enterRoom(code, { name, mine: true, pinned });
    if (carry.length) { const wait = setInterval(() => { if (R.state) { clearInterval(wait); R.room.send({ t: 'add', tracks: carry }); } }, 100); setTimeout(() => clearInterval(wait), 8000); }
    if (tracks) sheet('방이 열렸어요', h('p', { textContent: '초대 링크를 받은 사람은 앱 설치 없이 바로 같이 들을 수 있어요.' }), item('share', '초대 링크 보내기', invite));
  } catch (e) { note(e.message, true); }
}
async function joinRoom(code) {
  try { const { name, pinned } = await api(`/api/room/${code}`); enterRoom(code, { name, pinned: Boolean(pinned) }); }
  catch (e) { if (e.status === 404 && S.rooms.some((r) => r.code === code)) { dropRoom(code); hooks.render(); } note(e.message, true); }
}
// 내가 만든 방 관리
export async function manageRoom(code, change) {
  try {
    const res = await api(`/api/room/${code}`, { method: 'POST', body: JSON.stringify({ key: secret, ...change }) });
    if (change.action === 'close') { if (R.room?.code !== code) { dropRoom(code); note('방을 없앴어요.'); hooks.render(); } return; }
    S.rooms = cleanRooms(S.rooms.map((r) => (r.code === code ? { ...r, name: res.name, pinned: res.pinned } : r))); keep('rooms');
    note(change.action === 'rename' ? '방 이름을 바꿨어요.' : res.pinned ? '고정 방으로 바꿨어요. 모두 나가도 없어지지 않아요.' : '고정을 풀었어요. 모두 나가고 일주일이 지나면 없어져요.');
    hooks.render();
  } catch (e) { note(e.message, true); }
}
export const pinnedRoom = () => ask('고정 방 만들기', [nick(), { label: '방 이름', max: 24, ph: '예: 구역 모임' }], '고정 방 만들기', (n, room) => { setMe(n); hostRoom(room, null, true); }, '모두 나가도 없어지지 않고, 초대 링크와 담아 둔 곡이 그대로 남는 방이에요.');
export function dropRoom(code) { S.rooms = S.rooms.filter((r) => r.code !== code); keep('rooms'); }
// 목록에서 들어가기. 이름을 정한 적이 없으면 먼저 물어봄
export const openRoom = (code) => (R.room?.code === code ? hooks.go('#/queue') : S.me?.name ? joinRoom(code) : askJoin(code));
export const inviteTo = (r) => share(`웨이브룸 "${r.name}" 방에서 같이 들어요`, `${location.origin}/?room=${r.code}`);
const nick = () => ({ label: '내 이름', max: 12, value: S.me?.name, ph: '친구에게 보일 이름' });
const setMe = (name) => { S.me = { name, color: S.me?.color ?? Math.floor(Math.random() * 8) }; keep('me'); };
// 만든 적이 있거나 초대받은 방이 있으면 먼저 보여 줌
export const askHost = () => (R.room ? hooks.go('#/queue') : !S.rooms.length ? newRoom() : sheet('같이 듣기', S.rooms.slice(0, 4).map((r) => item('people', `${r.name} 들어가기`, () => openRoom(r.code))), item('plus', '새 방 만들기', newRoom), item('link', '코드로 참여', () => askJoin())));
export const newRoom = () => (ask('같이 듣기 시작', [nick(), { label: '방 이름', max: 24, value: '함께 듣는 방' }], '방 만들기', (n, room) => { setMe(n); hostRoom(room); }, '듣던 목록을 친구와 이어서 들어요. 모두가 곡을 담고 순서를 바꿀 수 있어요.'));
// 내 파일을 다른 사람과 함께 듣기: 방이 있으면 담고, 없으면 방을 만들어 초대
export const shareFile = (t) => (R.room ? roomAdd([t]).then(() => R.room && sheet('방에 초대하기', item('share', '초대 링크 보내기', invite)))
  : ask('내 파일 같이 듣기', [nick(), { label: '방 이름', max: 24, value: '함께 듣는 방' }], '방 만들기', (n, room) => { setMe(n); hostRoom(room, [t]); }, `"${t.title}"을 함께 들을 방을 만들어요.`));
export const askJoin = (code = '') => ask('코드로 참여', [{ label: '방 코드 6자리', max: 6, value: code, caps: true }, nick()], '참여하기', (c, n) => { setMe(n); joinRoom(c.toUpperCase()); });
export const invite = () => share(`웨이브룸 "${R.state?.name || '같이 듣기'}" 방에서 같이 들어요`, `${location.origin}/?room=${R.room.code}`);
export const lastRoom = () => { const l = store.get('lastRoom', null); return !R.room && l && Date.now() - l.at < 864e5 ? l.code : null; };

export const siteOf = (t) => SOURCES[t.source].site;
