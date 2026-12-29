import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindPlaybackLifecycle} from '../public/background.js';
import {audiusStream} from '../public/track.js';
const yt={source:'youtube',id:'Aa1Bb2Cc3Dd',title:'Fixture',artist:'Artist',duration:180};
const alt={source:'audius',id:'Ab12',title:'Fixture',artist:'Artist',duration:181,stream:audiusStream('Ab12'),link:'https://audius.co/artist/fixture',license:'CC BY 4.0'};
const a={...alt,id:'Ab13',title:'Next',stream:audiusStream('Ab13')};
const b={...a,id:'Ab14',title:'Other',stream:audiusStream('Ab14')};
const bad={...a,id:'Bad',stream:'https://evil.example/audio'};
const local={source:'local',id:'local',title:'Unavailable file'};
const yt2={...yt,id:'00000000000',title:'Second video'};
function target(base={}){const m=new Map();return Object.assign(base,{addEventListener(k,f){if(!m.has(k))m.set(k,[]);m.get(k).push(f);},fire(k){for(const f of m.get(k)||[])f({type:k});}});}
test('v6.1: lifecycle reasons distinguish visibilitychange from pagehide and freeze',()=>{
  const doc=target({hidden:false,visibilityState:'visible'}),win=target(),seen=[];
  bindPlaybackLifecycle({doc,win,checkpoint:()=>seen.push('save'),onHidden:reason=>seen.push(reason),onVisible:()=>seen.push('shown')});
  doc.hidden=true;doc.visibilityState='hidden';doc.fire('visibilitychange');doc.fire('freeze');win.fire('pagehide');
  doc.hidden=false;doc.visibilityState='visible';doc.fire('visibilitychange');
  assert.deepEqual(seen,['save','visibilitychange','save','save','pagehide','shown']);
});
test('v6.1: actual player mock – authorized switching, duplicate safety, paused/room/pagehide/blocked guards',async t=>{
  const keys=['window','document','location','YT','navigator','MediaMetadata','localStorage','setTimeout','setInterval'];
  const old=Object.fromEntries(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  t.after(()=>{for(const k of keys){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k];}});
  const set=(k,v)=>Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});
  const ls=new Map(),plays=[],videos=[],stops=[],notes={};
  let blocked=false;
  const audio=target({src:'',currentTime:0,duration:180,readyState:4,paused:true,ended:false,
    play(){plays.push(this.src);if(blocked){this.paused=true;return Promise.reject(Object.assign(Error('blocked'),{name:'NotAllowedError'}));}this.paused=false;this.fire('playing');return Promise.resolve();},
    pause(){this.paused=true;this.fire('pause');},removeAttribute(){this.src='';},load(){},getAttribute(){return this.src;}});
  const session={handlers:{},setActionHandler(k,fn){this.handlers[k]=fn;},setPositionState(){}};
  const doc=target({hidden:false,visibilityState:'visible',getElementById:id=>id==='audio'?audio:notes,createElement:()=>({}),head:{append(){}}});
  const win=target({isSecureContext:true,open(){throw Error('No external navigation');}});
  set('document',doc);set('window',win);set('location',{origin:'https://fixture.test',assign(){throw Error('No navigation');}});
  set('navigator',{onLine:true,mediaSession:session});set('MediaMetadata',class{constructor(v){Object.assign(this,v);}});
  set('localStorage',{getItem:k=>ls.get(k),setItem:(k,v)=>ls.set(k,v)});
  set('setTimeout',(...args)=>old.setTimeout.value(...args).unref());set('setInterval',(...args)=>old.setInterval.value(...args).unref());
  let pos=42,events,videoPauses=0;
  set('YT',{Player:function(_,p){events=p.events;this.setVolume=()=>{};this.loadVideoById=x=>{videos.push(x);pos=x.startSeconds;events.onStateChange({data:1});};this.cueVideoById=()=>{};this.getCurrentTime=()=>pos;this.getDuration=()=>180;this.pauseVideo=()=>{videoPauses++;events.onStateChange({data:2});};this.stopVideo=()=>{stops.push(true);events.onStateChange({data:2});};this.playVideo=()=>events.onStateChange({data:1});}});
  const P=await import('../public/player.js');
  bindPlaybackLifecycle({doc,win,checkpoint:()=>P.checkpoint(true),onHidden:P.onBackground,onVisible:P.onForeground});
  const hide=()=>{doc.hidden=true;doc.visibilityState='hidden';doc.fire('visibilitychange');};
  const show=()=>{doc.hidden=false;doc.visibilityState='visible';doc.fire('visibilitychange');};
  assert.equal(P.approvedBackgroundCandidate(),null);
  P.playList([yt,a]);win.onYouTubeIframeAPIReady();events.onReady();
  P.S.sources=['audius'];assert.equal(P.S.autoBackground,false);
  hide();assert.equal(plays.length,0);assert.equal(P.current(),yt);assert.equal(videoPauses,1);show();
  P.resume();assert.equal(P.S.playing,true);
  assert.equal(P.setLockMode(true),true);assert.equal(P.S.lockMode,true);
  assert.equal(P.setAutoBackground(true),true);assert.equal(JSON.parse(ls.get('autoBackground')),true);assert.equal(P.S.lockMode,false);
  assert.equal(P.setLockMode(true),true);assert.equal(P.S.autoBackground,false);
  assert.equal(P.setAutoBackground(true),true);assert.equal(P.S.lockMode,false);
  // Direct stream, queue order and Media Session are correct; malformed/unavailable entries skipped.
  P.playList([yt,bad,local,yt2,a,b]);hide();
  assert.equal(P.current(),a);assert.equal(P.engine.isAudio(),true);assert.equal(plays.at(-1),a.stream);
  assert.equal(P.S.playing,true);assert.equal(session.metadata.title,a.title);
  assert.deepEqual(P.S.queue,[yt,bad,local,yt2,a,b]);
  const count=plays.length;
  doc.fire('visibilitychange');win.fire('pagehide');doc.fire('freeze');
  assert.equal(plays.length,count);assert.equal(P.current(),a);
  events.onStateChange({data:1});events.onStateChange({data:0});assert.equal(P.current(),a);
  session.handlers.nexttrack();assert.equal(P.current(),b);assert.equal(plays.length,count+1);
  show();assert.equal(plays.length,count+1);assert.equal(P.current(),b);
  // Only an explicitly approved and still-valid candidate may be inserted.
  P.playList([yt,b]);assert.equal(P.approveBackgroundCandidate(yt,{...alt,title:'wrong'}),false);
  assert.equal(P.approveBackgroundCandidate(yt,{...alt,license:''}),false);
  assert.equal(P.approveBackgroundCandidate({...yt},alt),false);
  assert.equal(P.approveBackgroundCandidate(yt,alt),true);
  assert.equal(P.approvedBackgroundCandidate().id,alt.id);
  assert.equal(P.current(),yt);assert.equal(P.S.playing,true);pos=77;
  hide();assert.equal(P.current().id,alt.id);assert.equal(P.S.queue.length,3);assert.equal(P.S.queue[0],yt);assert.equal(P.S.queue[2],b);
  assert.equal(P.approvedBackgroundCandidate(),null);assert.equal(audio.currentTime,0);show();
  // Pausing via official iframe controls is also respected even if want remains true.
  P.playList([yt,a]);events.onStateChange({data:2});const paused=plays.length;hide();
  assert.equal(P.current(),yt);assert.equal(plays.length,paused);show();
  // A pagehide event is a checkpoint/pause, not an auto transition.
  P.playList([yt,a]);doc.hidden=true;doc.visibilityState='hidden';win.fire('pagehide');
  assert.equal(P.current(),yt);assert.equal(plays.length,paused);show();
  // No eligible later track: stay on paused original without wrap for repeat off.
  P.playList([a,yt],1);hide();assert.equal(P.current(),yt);assert.equal(P.S.playing,false);show();
  // Candidate rechecked against current license mode, then next valid track.
  P.playList([yt,b]);assert.equal(P.approveBackgroundCandidate(yt,{...alt,license:'CC BY-NC 4.0'}),true);P.S.use='commercial';
  hide();assert.equal(P.current(),b);assert.equal(P.S.queue.length,2);show();P.S.use='personal';
  // Room or an existing Cast connection must not change the queue.
  P.playList([yt,a]);P.R.room={};const roomCount=plays.length;hide();assert.equal(P.current(),yt);assert.equal(plays.length,roomCount);show();P.R.room=null;
  P.playList([yt,a]);const castCount=plays.length,status=P.cast.status;
  P.cast.status=()=>({...status(),connected:true});
  hide();assert.equal(P.current(),yt);assert.equal(plays.length,castCount);
  P.cast.status=status;show();
  // If the browser denies autoplay do not retry or claim success.
  P.playList([yt,a,b]);blocked=true;hide();await Promise.resolve();await Promise.resolve();
  assert.equal(P.current(),a);assert.equal(P.S.want,false);assert.equal(P.S.playing,false);
  const blockedCount=plays.length;show();assert.equal(plays.length,blockedCount);assert.match(notes.textContent,/자동재생을 막았어요/);blocked=false;
  // Toggle off is retained and preserves original video behaviour.
  assert.equal(P.setAutoBackground(false),true);assert.equal(JSON.parse(ls.get('autoBackground')),false);
  P.playList([yt,a]);hide();assert.equal(plays.length,blockedCount);assert.equal(P.current(),yt);show();
  assert.ok(stops.length>0);assert.ok(videos.length>0);
});
test('v6.1: UI exposes persistent opt-in and approved candidate; no hidden external launch',()=>{
  const html=readFileSync('public/index.html','utf8'),app=readFileSync('public/app.js','utf8'),p=readFileSync('public/player.js','utf8'),views=readFileSync('public/views.js','utf8'),sw=readFileSync('public/sw.js','utf8');
  for(const id of ['mini-auto-switch','now-auto-switch'])assert.match(html,new RegExp('id="'+id+'"'));
  assert.match(views,/백그라운드 자동 전환/);assert.match(app,/잠금 시 이 오디오로 전환 예약/);
  assert.match(app,/if\(!e\.isTrusted\)/);
  const lifecycle=p.slice(p.indexOf('export function onBackground'),p.indexOf('// The app is still in the foreground'));
  assert.doesNotMatch(lifecycle,/window\.open|location\.|youtubeMusicIntent|fetch\(|lookupAlternatives/);
  assert.match(sw,/shell-v17/);assert.match(html,/style\.css\?v=61/);
});
