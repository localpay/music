import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindPlaybackLifecycle,createMediaControls,isDirectAudio,isPageHidden,nextBackgroundIndex} from '../public/background.js';
import {createEngine} from '../public/engine.js';

const a={source:'audius',id:'Ab12',title:'Fixture A',artist:'Fixture Artist',duration:180,stream:'https://api.audius.co/v1/tracks/Ab12/stream?app_name=sorichang',art:'https://example.com/art.jpg'};
const b={...a,id:'Bb12',title:'Fixture B',stream:'https://api.audius.co/v1/tracks/Bb12/stream?app_name=sorichang'};
const yt={source:'youtube',id:'12345678901',title:'Official player'};
const local={source:'local',id:'local'};
const pod={source:'podcast',id:'101',title:'Fixture Podcast',artist:'Host',duration:400,stream:'https://traffic.libsyn.com/show/example.mp3'};
function mockSession(){
  return {metadata:null,playbackState:'none',handlers:{},position:null,clearCount:0,
    setActionHandler(k,fn){this.handlers[k]=fn;if(fn===null)this.clearCount++;},
    setPositionState(v){this.position=v;}};
}
const Metadata=class {constructor(o){Object.assign(this,o);}};
function eventTarget(base={}){
  const map=new Map();
  return Object.assign(base,{
    addEventListener(k,cb){if(!map.has(k))map.set(k,new Set());map.get(k).add(cb);},
    removeEventListener(k,cb){map.get(k)?.delete(cb);},
    fire(k){for(const f of map.get(k)||[])f({type:k});}
  });
}
function mockAudio(){
  let src='';
  const el=eventTarget({currentTime:0,duration:180,readyState:0,paused:true,ended:false,plays:0,pauses:0,
    play(){this.plays++;this.paused=false;this.ended=false;this.fire('playing');return Promise.resolve();},
    pause(){const was=this.paused;this.paused=true;this.pauses++;if(!was)this.fire('pause');},
    load(){this.readyState=0;this.currentTime=0;},
    getAttribute(k){return k==='src'?src:'';},removeAttribute(){src='';this.load();},
    metadataReady(){this.readyState=1;this.fire('loadedmetadata');},
    end(){this.currentTime=this.duration;this.ended=true;this.paused=true;this.fire('pause');this.fire('ended');},
  });
  Object.defineProperty(el,'src',{get(){return src;},set(v){src=v;el.currentTime=0;el.readyState=0;el.paused=true;el.ended=false;}});
  return el;
}
const callbacks=()=>({state(){},ended(){},waiting(){},error(){},blocked(){},scriptFail(){}});
test('Background: direct sources only; mixed queue skips video; repeat/shuffle/boundaries',()=>{
  assert.equal(isDirectAudio(a),true);assert.equal(isDirectAudio(local),true);assert.equal(isDirectAudio(pod),true);
  assert.equal(isDirectAudio(yt),false);assert.equal(isDirectAudio({source:'unknown'}),false);
  const q=[a,yt,local,b];
  assert.equal(nextBackgroundIndex(q,0,{auto:true,canPlay:t=>t.source!=='local'}),3);
  assert.equal(nextBackgroundIndex(q,3,{auto:true}),-1);
  assert.equal(nextBackgroundIndex(q,3,{auto:true,repeat:'all'}),0);
  assert.equal(nextBackgroundIndex(q,0,{auto:true,repeat:'one'}),0);
  assert.equal(nextBackgroundIndex(q,3,{direction:-1,canPlay:t=>t.source!=='local'}),0);
  assert.equal(nextBackgroundIndex(q,0,{auto:true,shuffle:true,random:()=>.999}),3);
  assert.equal(nextBackgroundIndex([yt,yt],0,{auto:true,repeat:'all'}),-1);
  assert.equal(nextBackgroundIndex([a,yt],0,{auto:true}),-1);
});
test('Background: Media Session title/artist/artwork, actual state and bounded position',()=>{
  const session=mockSession(),m=createMediaControls({session,Metadata});
  m.sync({track:a,active:true,playing:true,duration:180,position:32,album:'Queue'});
  assert.equal(session.metadata.title,a.title);assert.equal(session.metadata.artist,a.artist);assert.equal(session.metadata.album,'Queue');
  assert.equal(session.metadata.artwork[0].src,a.art);assert.equal(session.playbackState,'playing');assert.equal(session.position.position,32);
  m.sync({track:a,active:true,playing:false,duration:180,position:999});
  assert.equal(session.playbackState,'paused');assert.equal(session.position.position,180);
  m.sync({track:pod,active:true,playing:true,duration:400,position:-2,rate:1.5});
  assert.equal(session.position.position,0);assert.equal(session.position.playbackRate,1.5);
  assert.equal(session.metadata.artwork[0].src,'/icon-192.png');
  m.sync({track:pod,active:true,playing:true,duration:Infinity,position:2});assert.equal(session.position,undefined);
});
test('Background: lockscreen play, pause, stop, next/previous, seek offsets and handler cleanup for YouTube',()=>{
  const calls=[],session=mockSession();
  const m=createMediaControls({session,Metadata,on:Object.fromEntries(['play','pause','stop','next','previous','relativeSeek','seek'].map(k=>[k,(...v)=>calls.push([k,...v])]))});
  m.sync({track:a,active:true,playing:true,position:1,duration:20});
  session.handlers.play();session.handlers.pause();session.handlers.stop();session.handlers.nexttrack();session.handlers.previoustrack();
  session.handlers.seekbackward({seekOffset:10});session.handlers.seekforward({});session.handlers.seekto({seekTime:13});session.handlers.seekto({seekTime:NaN});
  assert.deepEqual(calls,[['play'],['pause'],['stop'],['next'],['previous'],['relativeSeek',-10],['relativeSeek',15],['seek',13]]);
  const stale=session.handlers.play;
  m.sync({track:yt,active:true,playing:true});assert.equal(session.metadata,null);assert.equal(session.playbackState,'none');assert.equal(session.handlers.play,null);
  stale();assert.equal(calls.length,8);
});
test('Background: media controls remain registered when direct audio advances',()=>{
  const session=mockSession(),m=createMediaControls({session,Metadata});
  m.sync({track:a,active:true,playing:true,position:179,duration:180});const f=session.handlers.nexttrack;
  m.sync({track:b,active:true,playing:true,position:0,duration:180});assert.equal(session.handlers.nexttrack,f);assert.equal(session.clearCount,0);assert.equal(session.metadata.title,b.title);
});
test('Background: missing/partially supported Media Session does not break playback',()=>{
  const none=createMediaControls({session:null,Metadata:null});assert.equal(none.supported,false);assert.doesNotThrow(()=>none.sync({track:a,active:true,playing:true}));
  const partial={setActionHandler(){throw Error('not supported');},setPositionState(){throw Error('not supported');}};
  assert.doesNotThrow(()=>{const m=createMediaControls({session:partial,Metadata:null});m.sync({track:a,active:true,playing:true,duration:20,position:1});m.clear();});
});
test('Background: visibility/freeze/pagehide checkpoints, resume never issues play',()=>{
  const doc=eventTarget({hidden:false,visibilityState:'visible'}),win=eventTarget(),events=[];
  const unbind=bindPlaybackLifecycle({doc,win,checkpoint:()=>events.push('save'),onHidden:()=>events.push('hidden'),onVisible:()=>events.push('visible')});
  doc.hidden=true;doc.visibilityState='hidden';assert.equal(isPageHidden(doc),true);doc.fire('visibilitychange');doc.fire('freeze');win.fire('pagehide');doc.fire('resume');
  doc.hidden=false;doc.visibilityState='visible';doc.fire('visibilitychange');win.fire('pageshow');
  assert.deepEqual(events,['save','hidden','save','save','hidden','visible','visible']);
  unbind();doc.fire('visibilitychange');assert.equal(events.length,7);
});
test('Background: existing native audio element reused; source transitions do not explicitly pause',()=>{
  const audio=mockAudio(),states=[],positions=[],engine=createEngine(audio,{...callbacks(),state:on=>states.push(on),progress:force=>positions.push(force)});
  engine.load(a,0,true);audio.metadataReady();audio.currentTime=30;audio.fire('timeupdate');
  assert.equal(audio.plays,1);assert.equal(engine.position(),30);assert.equal(positions.at(-1),false);
  engine.load(b,0,true);audio.metadataReady();
  assert.equal(audio.plays,2);assert.equal(audio.pauses,0);assert.equal(engine.loaded(),b);
  // The old source may have queued a pause event before new playback.
  audio.fire('pause');assert.equal(states.at(-1),true);
  engine.pause();assert.equal(states.at(-1),false);
});
test('Background: pending resume/seek applied at metadata and persists target before load',()=>{
  const audio=mockAudio(),engine=createEngine(audio,callbacks());
  engine.load(a,34,true);assert.equal(engine.position(),34);
  engine.seek(67);assert.equal(engine.position(),67);audio.metadataReady();assert.equal(audio.currentTime,67);
  engine.seek(12);assert.equal(audio.currentTime,12);assert.equal(engine.position(),12);
});
test('Background: stale play rejection ignored; user/OS pause not force-restarted',async()=>{
  const audio=mockAudio(),errors=[],states=[];let rejectOld;
  audio.play=function(){this.plays++;this.paused=false;this.fire('playing');if(this.plays===1)return new Promise((_,reject)=>rejectOld=reject);return Promise.resolve();};
  const engine=createEngine(audio,{...callbacks(),blocked:()=>errors.push('blocked'),error:e=>errors.push(e),state:on=>states.push(on)});
  engine.load(a,0,true);engine.load(b,0,true);
  rejectOld(Object.assign(new Error('old request'),{name:'NotAllowedError'}));await Promise.resolve();await Promise.resolve();assert.deepEqual(errors,[]);
  audio.paused=true;audio.fire('pause');assert.equal(states.at(-1),false);assert.equal(audio.plays,2);
});
test('Background: actual player.js lock/unlock, mixed queue, Media Session events and resume checkpoint',async t=>{
  const session=mockSession(),audio=mockAudio(),ls=new Map(),doc=eventTarget({hidden:false,visibilityState:'visible',getElementById:id=>id==='audio'?audio:{}}),win=eventTarget({isSecureContext:true,navigator:{userAgent:'Chrome'}});
  const keys=['window','document','navigator','MediaMetadata','localStorage','setTimeout','setInterval'];
  const old=Object.fromEntries(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  t.after(()=>{for(const k of keys){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k];}});
  function set(k,v){Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
  set('window',win);set('document',doc);set('navigator',{mediaSession:session,onLine:true});set('MediaMetadata',Metadata);
  set('localStorage',{getItem:k=>ls.get(k),setItem:(k,v)=>ls.set(k,v)});
  set('setInterval',(...args)=>old.setInterval.value(...args).unref());set('setTimeout',(...args)=>old.setTimeout.value(...args).unref());
  const P=await import('../public/player.js');
  bindPlaybackLifecycle({doc,win,checkpoint:()=>P.checkpoint(true),onHidden:P.onBackground,onVisible:P.onForeground});
  P.playList([a,yt,b]);audio.metadataReady();audio.currentTime=41;audio.fire('timeupdate');
  assert.equal(P.S.playing,true);assert.equal(session.playbackState,'playing');
  doc.hidden=true;doc.visibilityState='hidden';doc.fire('visibilitychange');
  assert.equal(audio.paused,false);assert.equal(audio.plays,1);assert.equal(JSON.parse(ls.get('sessionPos')).pos,41);
  session.handlers.pause();assert.equal(audio.paused,true);assert.equal(P.S.want,false);assert.equal(session.playbackState,'paused');
  session.handlers.play();assert.equal(audio.paused,false);assert.equal(audio.plays,2);
  session.handlers.seekto({seekTime:47});assert.equal(audio.currentTime,47);
  audio.end();audio.metadataReady();assert.equal(P.current(),b);assert.equal(audio.paused,false);assert.equal(session.metadata.title,b.title);assert.equal(session.clearCount,0);
  assert.equal(P.S.queue[1].source,'youtube'); // No deletion or background playback of video.
  audio.currentTime=25;audio.paused=true;audio.fire('pause');assert.equal(P.S.want,false);
  const before=audio.plays;
  doc.hidden=false;doc.visibilityState='visible';doc.fire('visibilitychange');assert.equal(audio.plays,before);
  assert.equal(JSON.parse(ls.get('sessionPos')).pos,25);
  P.playList([pod]);audio.metadataReady();audio.duration=400;audio.currentTime=84;P.setRate(1.5);assert.equal(session.position.playbackRate,1.5);
  doc.hidden=true;doc.visibilityState='hidden';doc.fire('visibilitychange');assert.equal(JSON.parse(ls.get('podPos'))[pod.id],84);
  // Hidden selection may not start a YouTube iframe.
  P.playList([yt]);assert.equal(P.engine.loaded(),null);assert.equal(P.S.want,false);assert.equal(session.handlers.play,null);
});
test('Background: native audio shell, lifecycle import, no wake lock or audio caching',()=>{
  const html=readFileSync('public/index.html','utf8'),app=readFileSync('public/app.js','utf8'),sw=readFileSync('public/sw.js','utf8');
  assert.match(html,/<audio id="audio" preload="metadata"><\/audio>/);
  assert.match(html,/id="background-status"/);assert.match(app,/bindPlaybackLifecycle/);
  assert.match(sw,/sorichang-shell-v11/);assert.match(sw,/'\/background.js'/);
  assert.doesNotMatch(readFileSync('public/background.js','utf8'),/navigator\.wakeLock|new AudioContext|new Audio\(/);
  assert.match(sw,/url\.origin !== location\.origin/);
});
test('Background: official YouTube iframe never starts while document is hidden',async t=>{
  const keys=['window','document','location','YT'];
  const old=Object.fromEntries(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  t.after(()=>{for(const k of keys){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k];}});
  const doc={hidden:false,visibilityState:'visible',createElement:()=>({}),head:{append(){}}};
  function set(k,v){Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
  let events,loads=0,cues=0,plays=0,pauses=0;
  set('document',doc);set('window',{});set('location',{origin:'https://fixture.test'});
  set('YT',{Player:function(_,p){events=p.events;this.setVolume=()=>{};this.loadVideoById=()=>loads++;this.cueVideoById=()=>cues++;this.pauseVideo=()=>pauses++;this.playVideo=()=>plays++;this.stopVideo=()=>{};}});
  const engine=createEngine(mockAudio(),callbacks());
  engine.load(yt,0,true);window.onYouTubeIframeAPIReady();events.onReady();assert.equal(loads,1);
  doc.hidden=true;doc.visibilityState='hidden';
  engine.play();assert.equal(plays,0);
  events.onStateChange({data:1});assert.equal(pauses,1);
  engine.load(yt,0,true);assert.equal(cues,1);assert.equal(loads,1);
});
