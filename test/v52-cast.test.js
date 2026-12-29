import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { castDescriptor, buildLoadRequest, nextCastIndex, disconnectPlan } from '../public/cast-policy.js';
import { createCastSender, CAST_SDK, RECEIVER_ID } from '../public/cast-sender.js';
import { createEngine } from '../public/engine.js';
import { audiusStream } from '../public/track.js';
import { convert } from '../src/sources/jamendo.js';

const a={source:'audius',id:'Ab12',title:'Fixture A',artist:'Fixture Artist',art:'https://example.com/art.jpg',duration:180,stream:audiusStream('Ab12')};
const b={...a,id:'Bb12',title:'Fixture B',stream:audiusStream('Bb12')};
const yt={source:'youtube',id:'12345678901',title:'Official embed',stream:'https://api.audius.co/v1/tracks/Ab12/stream?app_name=sorichang'};
const local={source:'local',id:'one',stream:'blob:https://example.com/one'};
const jam=convert(JSON.parse(readFileSync('test/fixtures/jamendo.json','utf8')))[0];
const pod={source:'podcast',id:'1',stream:'https://traffic.libsyn.com/show/example.m4a'};
const arc={source:'archive',id:'test~mp3',stream:'https://archive.org/download/test/example.mp3'};
const keys=x=>Object.fromEntries(x.split(' ').map(k=>[k,k]));
const base={
  isAvailable:true, AutoJoinPolicy:keys('TAB_AND_ORIGIN_SCOPED'),
  Image:class {constructor(url){this.url=url;}},
  media:{
    MediaInfo:class {constructor(contentId,contentType){Object.assign(this,{contentId,contentType});}},
    MusicTrackMediaMetadata:class {},
    LoadRequest:class {constructor(media){this.media=media;}},
    StreamType:keys('BUFFERED'),PlayerState:keys('PLAYING PAUSED BUFFERING IDLE'),IdleReason:keys('FINISHED CANCELLED INTERRUPTED ERROR')
  }
};
test('Cast: Audius 공식 MP3, 기존 Jamendo fixture, RSS M4A, Archive MP3 허용',()=>{
  assert.deepEqual(castDescriptor(a),{url:a.stream,mime:'audio/mpeg'});
  assert.equal(castDescriptor(jam).mime,'audio/mpeg');
  assert.equal(castDescriptor(pod).mime,'audio/mp4');
  assert.equal(castDescriptor(arc).mime,'audio/mpeg');
  assert.equal(castDescriptor({...arc,source:'commons',stream:'https://upload.wikimedia.org/wikipedia/commons/a/a1/test.ogg'}).mime,'audio/ogg');
  assert.equal(castDescriptor({...arc,source:'freesound',stream:'https://cdn.freesound.org/previews/3/123_456-lq.mp3'}).mime,'audio/mpeg');
});
test('Cast: YouTube, 내 파일, 사설 호스트, 위장 호스트, 인증 토큰, 미확인 MIME 거부',()=>{
  const bad=[yt,local,{...pod,stream:'http://traffic.libsyn.com/x.mp3'},{...pod,stream:'https://127.0.0.1/x.mp3'},{...pod,stream:'https://traffic.libsyn.com.evil.com/x.mp3'},{...pod,stream:'https://evil@traffic.libsyn.com/x.mp3'},{...pod,stream:'https://traffic.libsyn.com:8443/x.mp3'},{...pod,stream:'https://traffic.libsyn.com/x.mp3?token=secret'},{...pod,stream:'https://traffic.libsyn.com/unknown'},{...a,stream:a.stream+'&extra=1'},{...jam,stream:'https://prod-1.storage.jamendo.com/?trackid=1&format=mp32&client_id=secret'},{...pod,stream:'https://unknown.example/x.mp3'}];
  for(const t of bad) assert.equal(castDescriptor(t),null,t.stream);
});
test('Cast: loadMedia 공식 필드 MIME, 메타데이터, artwork, currentTime, autoplay',()=>{
  const r=buildLoadRequest(base,{...a,album:'Fixture Album'},42,false);
  assert.equal(r.media.contentId,a.stream);assert.equal(r.media.contentType,'audio/mpeg');
  assert.equal(r.media.metadata.title,a.title);assert.equal(r.media.metadata.artist,a.artist);
  assert.equal(r.media.metadata.albumName,'Fixture Album');assert.equal(r.media.metadata.images[0].url,a.art);
  assert.equal(r.currentTime,42);assert.equal(r.autoplay,false);assert.equal(r.media.streamType,'BUFFERED');
  assert.equal(buildLoadRequest(base,a,999).currentTime,180);
  assert.equal(buildLoadRequest(base,a,-3).currentTime,0);
  assert.throws(()=>buildLoadRequest(base,yt));
});
test('Cast: 큐 건너뛰기, 반복, 방향, 셔플과 끝 처리',()=>{
  const q=[a,yt,local,b];
  assert.equal(nextCastIndex(q,1,{auto:true}),3);
  assert.equal(nextCastIndex(q,3,{auto:true}),-1);
  assert.equal(nextCastIndex(q,3,{auto:true,repeat:'all'}),0);
  assert.equal(nextCastIndex(q,2,{direction:-1}),0);
  assert.equal(nextCastIndex(q,0,{auto:true,repeat:'one'}),0);
  assert.equal(nextCastIndex(q,0,{auto:true,shuffle:true,random:()=>0}),3);
  assert.equal(nextCastIndex([yt,local],0,{repeat:'all'}),-1);
});
function fake({on={},noDevices=false,secure=true,ios=false,restored=null,endMode='event',endTimeoutMs=8000,endPollMs=250}={}) {
  const ce=keys('CAST_STATE_CHANGED SESSION_STATE_CHANGED'), ss=keys('NO_SESSION SESSION_STARTED SESSION_RESUMED SESSION_ENDING SESSION_ENDED SESSION_START_FAILED SESSION_RESUME_FAILED SESSION_STARTING'), cs=keys('NO_DEVICES_AVAILABLE NOT_CONNECTED CONNECTING CONNECTED'), re=keys('IS_PAUSED_CHANGED PLAYER_STATE_CHANGED IS_MEDIA_LOADED_CHANGED MEDIA_INFO_CHANGED CURRENT_TIME_CHANGED DURATION_CHANGED CAN_SEEK_CHANGED IS_CONNECTED_CHANGED VOLUME_LEVEL_CHANGED IS_MUTED_CHANGED');
  const cListeners={}, rListeners={}, calls=[], scripts=[];
  let media=restored, connected=false, remote, sessionState=ss.NO_SESSION;
  const session={getCastDevice:()=>({friendlyName:'Fixture Nest Mini',label:'fixture-receiver'}),getMediaSession:()=>media,async loadMedia(req){
    calls.push(['load',req]);
    const listeners=new Set();
    media={media:req.media,playerState:req.autoplay?'PLAYING':'PAUSED',idleReason:null,pos:req.currentTime,
      getEstimatedTime(){return this.pos;},addUpdateListener(fn){listeners.add(fn);},removeUpdateListener(fn){listeners.delete(fn);},
      update(alive=true){for(const fn of [...listeners])fn(alive);}};
    Object.assign(remote,{isPaused:!req.autoplay,isMediaLoaded:true,isConnected:true,duration:req.media.duration,currentTime:req.currentTime});
  }};
  const ctx={getCastState:()=>connected?cs.CONNECTED:noDevices?cs.NO_DEVICES_AVAILABLE:cs.NOT_CONNECTED,
    setOptions(o){calls.push(['options',o]);},addEventListener(k,f){cListeners[k]=f;},getCurrentSession:()=>connected?session:null,getSessionState:()=>sessionState,
    async requestSession(){if(noDevices)throw 'receiver_unavailable';connected=true;sessionState=ss.SESSION_STARTED;remote.isConnected=true;cListeners[ce.SESSION_STATE_CHANGED]({sessionState:ss.SESSION_STARTED,session});},
    endCurrentSession(stop){
      calls.push(['end',stop]);
      if(endMode==='throw')throw new Error('Fixture end failure');
      if(endMode==='delay'||endMode==='stuck'){sessionState=ss.SESSION_ENDING;return;}
      finishEnd(endMode!=='silent');
    }
  };
  const event=k=>rListeners[k]?.();
  function finishEnd(emit=true){
    connected=false;sessionState=ss.SESSION_ENDED;remote.isConnected=false;
    if(emit)cListeners[ce.SESSION_STATE_CHANGED]({sessionState:ss.SESSION_ENDED,session});
  }
  const fw={CastContext:{getInstance:()=>ctx},CastContextEventType:ce,SessionState:ss,CastState:cs,RemotePlayerEventType:re,
    RemotePlayer:class{constructor(){remote=this;Object.assign(this,{isConnected:false,isMediaLoaded:false,isPaused:true,canSeek:true,volumeLevel:.6,isMuted:false,currentTime:0});}},
    RemotePlayerController:class{addEventListener(k,f){rListeners[k]=f;}playOrPause(){calls.push(['toggle']);remote.isPaused=!remote.isPaused;media.playerState=remote.isPaused?'PAUSED':'PLAYING';media.update();}
      seek(){calls.push(['seek',remote.currentTime]);media.pos=remote.currentTime;media.update();}
      setVolumeLevel(){calls.push(['volume',remote.volumeLevel]);event('VOLUME_LEVEL_CHANGED');}
      muteOrUnmute(){calls.push(['mute']);remote.isMuted=!remote.isMuted;event('IS_MUTED_CHANGED');}
      stop(){calls.push(['stop']);if(media){media.playerState='IDLE';media.idleReason='CANCELLED';remote.isMediaLoaded=false;media.update(false);}}
    }};
  const win={isSecureContext:secure,navigator:{userAgent:ios?'iPhone':'Chrome'}};
  const doc={createElement:()=>({}),head:{append(s){scripts.push(s);}}};
  const sender=createCastSender({win,doc,on,endTimeoutMs,endPollMs});
  function init(target=sender){target.init();win.cast={framework:fw};win.chrome={cast:base};win.__onGCastApiAvailable?.(true);}
  return {sender,init,session,ctx,calls,scripts,win,doc,event,finishEnd,setEndMode(v){endMode=v;},lateEnd(){cListeners[ce.SESSION_STATE_CHANGED]({sessionState:ss.SESSION_ENDED});},silentConnect(){connected=true;sessionState=ss.SESSION_RESUMED;remote.isConnected=true;},setNoDevices(v){noDevices=v;cListeners[ce.CAST_STATE_CHANGED]?.();},get media(){return media;},get remote(){return remote;},lose(){finishEnd();}};
}
test('Cast: SDK 공식 주소, 기본 수신기, 기기 미발견 및 iOS/HTTP',async()=>{
  let f=fake({noDevices:true});f.init();assert.equal(f.scripts[0].src,CAST_SDK);
  assert.deepEqual(f.calls[0][1],{receiverApplicationId:RECEIVER_ID,autoJoinPolicy:'TAB_AND_ORIGIN_SCOPED'});
  assert.equal(f.sender.status().phase,'no-devices');assert.equal(await f.sender.request(),false);
  f=fake({ios:true});f.init();assert.equal(f.sender.status().phase,'unsupported');assert.equal(f.scripts.length,0);
  f=fake({secure:false});f.init();assert.equal(f.sender.status().phase,'unsupported');
});
test('Cast: 재생·일시정지·시크·볼륨·외부 음성 정지 상태 반영',async()=>{
  const states=[],vol=[],stops=[];
  const f=fake({on:{state:(...x)=>states.push(x),volume:(...x)=>vol.push(x),stopped:()=>stops.push(true)}});
  f.init();assert.equal(await f.sender.request(),true);assert.equal(f.sender.status().name,'Fixture Nest Mini');
  await f.sender.load(a,25,true);assert.equal(f.sender.position(),25);
  f.sender.pause();assert.deepEqual(states.at(-1),[false,false]);
  f.sender.play();assert.deepEqual(states.at(-1),[true,false]);
  f.sender.seek(48);assert.equal(f.sender.position(),48);
  f.sender.setVolume(75,true);assert.deepEqual(vol.at(-1),[75,true]);
  f.remote.volumeLevel=.33;f.remote.isMuted=false;f.event('VOLUME_LEVEL_CHANGED');assert.deepEqual(vol.at(-1),[33,false]);
  f.media.playerState='PAUSED';f.media.update();assert.deepEqual(states.at(-1),[false,false]);
  f.media.playerState='IDLE';f.media.idleReason='CANCELLED';f.media.update(false);assert.equal(stops.length,1);
});
test('Cast: FINISHED 자동 큐 전송, 음성 STOP 후 다음 곡 미전송',async()=>{
  const q=[a,yt,b];let index=0,count=0;
  const f=fake({on:{ended(){count++;const next=nextCastIndex(q,index,{auto:true});if(next>=0){index=next;f.sender.load(q[index],0,true);}}}});
  f.init();await f.sender.request();await f.sender.load(a,0,true);
  const first=f.media;first.playerState='IDLE';first.idleReason='FINISHED';first.update(false);first.update(false);
  await f.sender.flush();assert.equal(count,1);assert.equal(index,2);assert.equal(f.media.media.contentId,b.stream);
  f.media.playerState='IDLE';f.media.idleReason='CANCELLED';f.media.update(false);
  assert.equal(count,1);assert.equal(f.calls.filter(x=>x[0]==='load').length,2);
});
test('Cast: 연속 선택에서 가장 최신 곡만 전송',async()=>{
  const f=fake();f.init();await f.sender.request();f.sender.load(a,2,true);await f.sender.load(b,9,true);
  assert.equal(f.calls.filter(x=>x[0]==='load').length,1);assert.equal(f.media.media.contentId,b.stream);assert.equal(f.sender.position(),9);
});
test('Cast: 연결 해제 시 마지막 위치·재생 상태로 폰 복귀 (엔진 mock)',async()=>{
  const listeners={};const audio={currentTime:0,duration:180,addEventListener(k,cb){listeners[k]=cb;},play(){this.played=true;return Promise.resolve();},pause(){this.played=false;},removeAttribute(){this.src='';},getAttribute(){return this.src;}};
  let engine,plan;
  const f=fake({on:{disconnected(s,explicit,suppress){plan=disconnectPlan(s,explicit,suppress);engine.stop();if(plan)engine.load(plan.track,plan.position,plan.autoplay);}}});
  f.init();await f.sender.request();
  engine=createEngine(audio,{blocked(){},state(){},ended(){},waiting(){},error(){}},f.sender);
  engine.load(a,0,true,true);await f.sender.flush();engine.seek(73);
  assert.equal(engine.isCast(),true);assert.equal(audio.played,undefined);
  f.sender.disconnect();assert.equal(plan.position,73);assert.equal(plan.autoplay,true);assert.equal(engine.isCast(),false);
  listeners.loadedmetadata();assert.equal(audio.currentTime,73);assert.equal(audio.played,true);
  assert.deepEqual(f.calls.at(-1),['end',true]);
});
test('Cast: 예기치 않은 끊김은 위치 보존 및 일시정지 복귀; 방 전환은 복귀하지 않음',async()=>{
  let plan;const f=fake({on:{disconnected:(...x)=>{plan=disconnectPlan(...x);}}});
  f.init();await f.sender.request();await f.sender.load(a,18,true);f.lose();
  assert.equal(plan.position,18);assert.equal(plan.autoplay,false);
  assert.equal(disconnectPlan({track:a,position:18,playing:true},true,true),null);
});
test('Cast: UI 두 곳, 공식 스크립트 한 곳, CSP 최소 변경 및 SW 캐시',()=>{
  const html=readFileSync('public/index.html','utf8'), headers=readFileSync('public/_headers','utf8'), sw=readFileSync('public/sw.js','utf8');
  assert.match(html,/id="mini-cast"/);assert.match(html,/id="t-cast"/);assert.match(html,/id="cast-disconnect"/);
  assert.match(headers,/script-src 'self' https:\/\/www\.youtube\.com https:\/\/www\.gstatic\.com;/);
  assert.doesNotMatch(headers,/unsafe-inline|unsafe-eval/);assert.match(sw,/'\/cast-sender.js'/);assert.match(sw,/'\/cast-policy.js'/);
});
test('Cast: 실제 player.js 통합 - 재생중 넘기기, 한 번만 질문, 폰으로 복귀',async t=>{
  const f=fake(), ls=new Map(), listeners={};
  let questions=0, playing=false;
  const audio={currentTime:0,duration:180,src:'',addEventListener(k,cb){listeners[k]=cb;},
    play(){playing=true;listeners.playing?.();return Promise.resolve();},pause(){playing=false;listeners.pause?.();},
    getAttribute(){return this.src;},removeAttribute(){this.src='';}};
  const old={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,setInterval:globalThis.setInterval,setTimeout:globalThis.setTimeout};
  t.after(()=>{for(const [k,v] of Object.entries(old)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}});
  globalThis.localStorage={getItem:k=>ls.get(k),setItem:(k,v)=>ls.set(k,v),removeItem:k=>ls.delete(k)};
  globalThis.window=f.win;f.win.confirm=()=>{questions++;return true;};
  globalThis.document={...f.doc,getElementById:id=>id==='audio'?audio:{}};
  globalThis.setInterval=(...args)=>old.setInterval(...args).unref();
  globalThis.setTimeout=(...args)=>old.setTimeout(...args).unref();
  const P=await import('../public/player.js');
  P.playList([a,yt,b]);audio.currentTime=32;assert.equal(playing,true);
  f.init(P.cast);await P.cast.request();await P.cast.flush();
  assert.equal(P.engine.isCast(),true);assert.equal(playing,false);
  assert.equal(f.media.pos,32);assert.equal(P.S.playing,true);
  f.media.playerState='IDLE';f.media.idleReason='FINISHED';f.media.update(false);await P.cast.flush();
  assert.equal(P.current(),b);assert.equal(questions,1);
  P.jump(1);await P.cast.flush();assert.equal(P.current(),b);assert.equal(questions,1);
  P.seek(61);P.castAction();listeners.loadedmetadata?.();
  assert.equal(P.engine.isCast(),false);assert.equal(playing,true);assert.equal(audio.currentTime,61);
  // 새 연결에서는 이전 답변을 재사용하지 않으며, 취소는 폰으로 돌아간다.
  f.win.confirm=()=>{questions++;return false;};
  P.playList([a,{...pod,title:'Local fallback',stream:'https://unknown.example/episode.mp3'}]);
  await P.cast.request();await P.cast.flush();P.step(1);
  assert.equal(questions,2);assert.equal(P.engine.isCast(),false);assert.equal(playing,true);
  assert.equal(audio.src,'https://unknown.example/episode.mp3');
  // v5.4: mismatched identity never sends the requested tracks or stops existing speaker audio.
  P.playList([a]);
  let loads=f.calls.filter(x=>x[0]==='load').length;
  const wrong={name:'Fixture Nest Mini',label:'other-device'},right={name:'Fixture Nest Mini',label:'fixture-receiver'};
  assert.equal(await P.requestCastIntent({tracks:[b],expected:wrong,play:true}),false);
  assert.equal(f.calls.filter(x=>x[0]==='load').length,loads);
  assert.equal(P.current(),a);assert.equal(playing,true);
  assert.deepEqual(f.calls.at(-1),['end',false]);
  assert.equal(await P.requestCastIntent({tracks:[b],expected:right,play:true}),true);
  await P.cast.flush();
  assert.equal(P.current(),b);assert.equal(f.media.media.contentId,b.stream);
  assert.deepEqual(P.S.recentSpeaker,right);
  assert.equal(P.saveFavoriteSpeaker(),true);assert.deepEqual(P.S.favoriteSpeaker,right);
  assert.ok([...ls.values()].some(v=>v===JSON.stringify(right)));
  loads=f.calls.filter(x=>x[0]==='load').length;
  assert.equal(await P.requestCastIntent({tracks:[a],expected:wrong,play:true}),false);
  assert.equal(f.calls.filter(x=>x[0]==='load').length,loads);
  assert.equal(await P.requestCastIntent({tracks:[a],expected:right,play:true}),true);
  await P.cast.flush();assert.equal(f.media.media.contentId,a.stream);
  P.clearFavoriteSpeaker();assert.equal(P.S.favoriteSpeaker,null);
  P.stopCast();assert.equal(P.engine.isCast(),false);
  // Stale selection: selection is pending while the real user changes playback.
  const request=f.ctx.requestSession;let finish;
  f.ctx.requestSession=()=>new Promise(resolve=>{finish=()=>request.call(f.ctx).then(resolve);});
  P.playList([a]);loads=f.calls.filter(x=>x[0]==='load').length;
  const pending=P.requestCastIntent({tracks:[b],expected:right,play:true});
  P.pause();await finish();assert.equal(await pending,false);
  assert.equal(f.calls.filter(x=>x[0]==='load').length,loads);assert.equal(P.current(),a);
  // v5.5: tapping the actual player's control diagnoses unavailable tracks/devices,
  // and only explicit retry can invoke CAF when discovery says no devices.
  f.ctx.requestSession=request;
  let diagnoses=0;P.hooks.castHelp=()=>{diagnoses++;};
  P.playList([yt]);P.castAction();assert.equal(diagnoses,1);assert.equal(P.castControl().media.code,'youtube');
  P.playList([a]);f.setNoDevices(true);P.castAction();assert.equal(diagnoses,2);
  assert.equal(await P.requestCastIntent({allowDiscovery:true}),false);
  assert.match(P.cast.status().requestError,/찾지 못/);
  assert.equal(P.cast.status().connected,false);
  f.setNoDevices(false);assert.equal(P.castControl().action,'connect');
  assert.equal(await P.castAction(),true);await P.cast.flush();
  assert.equal(P.castControl().action,'disconnect');assert.equal(f.media.media.contentId,a.stream);
  P.castAction();assert.equal(P.cast.status().connected,false);
  // v5.7: same UI button both ways, direct disconnect without opening the diagnostic,
  // preserve speaker's latest position and restore the phone's own volume.
  P.setVolume(42);P.playList([a,b]);audio.currentTime=12;
  assert.equal(await P.castAction(),true);await P.cast.flush();
  assert.equal(f.media.pos,12);assert.equal(P.engine.isCast(),true);assert.equal(playing,false);
  f.media.pos=88.5;f.remote.volumeLevel=.9;f.event('VOLUME_LEVEL_CHANGED');
  f.setEndMode('delay');
  assert.equal(P.castAction(),true);assert.equal(P.castControl().action,'busy');
  assert.equal(P.castAction(),false);assert.equal(playing,false);assert.equal(diagnoses,2);
  P.jump(1);assert.equal(P.current(),a);
  f.finishEnd();listeners.loadedmetadata?.();
  assert.equal(P.current(),a);assert.equal(P.engine.isCast(),false);assert.equal(playing,true);
  assert.equal(audio.currentTime,88.5);assert.equal(P.S.volume,42);assert.equal(audio.volume,.42);
  assert.equal(P.castControl().action,'connect');assert.equal(P.S.queue.length,2);
  // Repeat with paused playback: both connection and return preserve paused state.
  P.pause();audio.currentTime=26;f.setEndMode('silent');
  assert.equal(await P.castAction(),true);await P.cast.flush();
  assert.equal(f.media.pos,26);assert.equal(f.media.playerState,'PAUSED');
  assert.equal(P.castAction(),true);listeners.loadedmetadata?.();
  assert.equal(P.engine.isCast(),false);assert.equal(playing,false);assert.equal(audio.currentTime,26);
  // A failed explicit disconnect leaves the current playback controllable.
  P.resume();await P.castAction();await P.cast.flush();f.setEndMode('throw');
  assert.equal(P.castAction(),false);assert.equal(P.castControl().action,'disconnect');
  assert.equal(P.engine.isCast(),true);assert.equal(P.S.playing,true);assert.equal(playing,false);
  f.setEndMode('event');P.castAction();assert.equal(playing,true);
  // v5.8: a handoff is first selected silently at the incoming position; direct
  // user request connects at that exact position, then the same icon returns.
  assert.equal(P.selectCastHandoff(b,47.5),true);listeners.loadedmetadata?.();
  assert.equal(playing,false);assert.equal(audio.currentTime,47.5);
  assert.equal(await P.requestCastIntent({play:true}),true);await P.cast.flush();
  assert.equal(f.media.pos,47.5);assert.equal(P.engine.isCast(),true);
  P.castAction();listeners.loadedmetadata?.();assert.equal(playing,true);assert.equal(audio.currentTime,47.5);
});

test('Cast v5.7: no event but confirmed SDK end returns once, ignores late notification',async()=>{
  const plans=[];const f=fake({endMode:'silent',on:{disconnected:(...x)=>plans.push(disconnectPlan(...x))}});
  f.init();await f.sender.request();await f.sender.load(a,7,true);
  f.media.pos=62.25;
  assert.equal(f.sender.disconnect(),true);assert.equal(f.sender.status().ending,false);
  assert.equal(f.sender.status().connected,false);assert.deepEqual(plans,[{track:a,position:62.25,autoplay:true}]);
  f.lateEnd();assert.equal(plans.length,1);
  await f.sender.request();f.lateEnd();
  assert.equal(f.sender.status().connected,true);assert.equal(plans.length,1);
  f.setEndMode('event');f.sender.disconnect();
});
test('Cast v5.7: waits for delayed receiver stop; duplicate taps and late events cannot double-play',async()=>{
  const plans=[];const f=fake({endMode:'delay',on:{disconnected:(...x)=>plans.push(disconnectPlan(...x))}});
  f.init();await f.sender.request();await f.sender.load(a,9,true);f.media.pos=33.75;
  assert.equal(f.sender.disconnect(),true);
  assert.equal(f.sender.disconnect(),false);assert.equal(f.sender.status().ending,true);
  assert.equal(f.calls.filter(x=>x[0]==='end').length,1);
  f.sender.refresh();assert.equal(plans.length,0);
  f.media.pos=34.5;f.finishEnd();f.lateEnd();
  assert.deepEqual(plans,[{track:a,position:33.75,autoplay:true}]);
  assert.equal(f.sender.status().ending,false);
});
test('Cast v5.7: missed end event recovered by polling, without a second user gesture',async()=>{
  const plans=[];const f=fake({endMode:'delay',endPollMs:5,endTimeoutMs:200,on:{disconnected:(...x)=>plans.push(disconnectPlan(...x))}});
  f.init();await f.sender.request();await f.sender.load(a,10,true);
  f.sender.disconnect();f.finishEnd(false);
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.deepEqual(plans,[{track:a,position:10,autoplay:true}]);
  assert.equal(f.sender.status().connected,false);
});
test('Cast v5.7: stop timeout permits retry, and never falsely starts local audio',async()=>{
  const plans=[],failures=[];const f=fake({endMode:'stuck',endTimeoutMs:15,endPollMs:5,on:{disconnected:(...x)=>plans.push(disconnectPlan(...x)),disconnectFailed:x=>failures.push(x)}});
  f.init();await f.sender.request();await f.sender.load(a,12,true);
  f.sender.disconnect();await new Promise(resolve=>setTimeout(resolve,60));
  assert.equal(plans.length,0);assert.equal(failures.length,1);
  assert.equal(f.sender.status().connected,true);assert.equal(f.sender.status().ending,false);
  f.setEndMode('event');assert.equal(f.sender.disconnect(),true);assert.equal(plans.length,1);
  assert.equal(plans[0].autoplay,true);
});
test('Cast v5.7: synchronous end failure preserves speaker and supports retry',async()=>{
  const plans=[],failures=[];const f=fake({endMode:'throw',on:{disconnected:(...x)=>plans.push(disconnectPlan(...x)),disconnectFailed:x=>failures.push(x)}});
  f.init();await f.sender.request();await f.sender.load(a,17,true);
  assert.equal(f.sender.disconnect(),false);assert.equal(f.sender.status().ending,false);
  assert.equal(f.sender.status().connected,true);assert.equal(failures.length,1);assert.equal(plans.length,0);
  f.setEndMode('event');assert.equal(f.sender.disconnect(),true);assert.equal(plans[0].position,17);
});
test('Cast v5.7: both UI buttons use same toggle and expose active/transition states',()=>{
  const app=readFileSync('public/app.js','utf8'),css=readFileSync('public/style.css','utf8'),sw=readFileSync('public/sw.js','utf8');
  assert.match(app,/for\(const id of \['mini-cast','t-cast'\]\)/);
  assert.match(app,/b.onclick=P.castAction/);
  assert.match(app,/aria-busy/);assert.match(app,/Cast 버튼을 다시 누르면 휴대폰에서 이어 듣기/);
  assert.match(css,/\.cast-btn\[data-cast-state=connected\]/);assert.match(sw,/shell-v17/);
});

test('Cast v5.7: pause or seek while waiting for handoff changes local intent without restarting receiver',async()=>{
  const plans=[];const f=fake({endMode:'delay',on:{disconnected:(...x)=>plans.push(disconnectPlan(...x))}});
  f.init();await f.sender.request();await f.sender.load(a,9,true);
  f.sender.disconnect();f.sender.pause();f.sender.seek(21);
  assert.equal(f.calls.filter(x=>x[0]==='toggle'||x[0]==='seek').length,0);
  f.finishEnd();assert.deepEqual(plans,[{track:a,position:21,autoplay:false}]);
});

test('Cast v5.8: stale session on mobile focus is reconciled from official SDK, no fake auto-play',async()=>{
  const plans=[],connections=[];const f=fake({on:{connected:e=>connections.push(e),disconnected:(...x)=>plans.push(disconnectPlan(...x))}});
  f.init();await f.sender.request();await f.sender.load(a,31,true);
  f.finishEnd(false);assert.equal(f.sender.status().connected,true);
  f.sender.refresh();assert.equal(f.sender.status().connected,false);
  assert.equal(plans[0].position,31);assert.equal(plans[0].autoplay,false);
  f.silentConnect();f.sender.refresh();
  assert.equal(f.sender.status().connected,true);assert.deepEqual(connections.at(-1),{resumed:true});
  f.sender.disconnect();
});
