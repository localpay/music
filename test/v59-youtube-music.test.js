import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isYouTubeMusicTrack,youtubeMusicPosition,youtubeMusicUrl,youtubeMusicIntent,youtubeMusicSearch,YTM_PACKAGE} from '../public/youtube-music.js';
import {bindPlaybackLifecycle} from '../public/background.js';

const yt={source:'youtube',id:'Aa1Bb2Cc3Dd',title:'Fixture video',artist:'Fixture artist',duration:180,
  stream:'https://evil.example/audio',link:'https://evil.example/track?token=secret'};
const a={source:'audius',id:'Ab12',title:'A',duration:180,stream:'https://api.audius.co/v1/tracks/Ab12/stream?app_name=sorichang'};
test('YouTube Music: only the selected official video ID and bounded timestamp are passed',()=>{
  const u=new URL(youtubeMusicUrl(yt,73.8));
  assert.equal(u.origin,'https://music.youtube.com');assert.equal(u.pathname,'/watch');
  assert.deepEqual([...u.searchParams],[['v',yt.id],['t','73']]);
  assert.equal(new URL(youtubeMusicUrl(yt,-4)).searchParams.has('t'),false);
  assert.equal(new URL(youtubeMusicUrl(yt,999)).searchParams.get('t'),'180');
  assert.equal(youtubeMusicPosition(Infinity,180),0);
  assert.equal(youtubeMusicPosition(999999,0),86400);
  assert.doesNotMatch(u.href,/evil|token|secret|stream/);
});
test('YouTube Music: invalid ID, unrelated source and malformed inputs cannot navigate',()=>{
  for(const bad of [null,{},a,{...yt,source:'local'},{...yt,id:'Aa1Bb2Cc3Dd&next=x'},{...yt,id:'../evil'},{...yt,id:12345678901}]){
    assert.equal(isYouTubeMusicTrack(bad),false);
    assert.equal(youtubeMusicUrl(bad,20),null);
    assert.equal(youtubeMusicIntent(bad,20),null);
    assert.equal(youtubeMusicSearch(bad),null);
  }
});
test('YouTube Music: Android Intent uses fixed official package and identical HTTPS fallback',()=>{
  const url=youtubeMusicUrl(yt,64),intent=youtubeMusicIntent(yt,64);
  assert.equal(YTM_PACKAGE,'com.google.android.apps.youtube.music');
  assert.equal(intent,'intent://music.youtube.com/watch?v='+yt.id+'&t=64#Intent;scheme=https;package='+YTM_PACKAGE+';S.browser_fallback_url='+encodeURIComponent(url)+';end');
  assert.doesNotMatch(intent,/evil|token|secret|autoplay|credential/);
});
test('YouTube Music: user-selected search link only, exact search is not an automatic track substitution',()=>{
  const u=new URL(youtubeMusicSearch({...yt,title:'한글 제목 & test',artist:'가수'}));
  assert.equal(u.origin,'https://music.youtube.com');assert.equal(u.pathname,'/search');
  assert.deepEqual([...u.searchParams],[['q','한글 제목 & test 가수']]);
  assert.equal(youtubeMusicSearch({...yt,title:'YouTube 영상'}),null);
});
function target(base={}){
  const m=new Map();
  return Object.assign(base,{addEventListener(k,f){if(!m.has(k))m.set(k,[]);m.get(k).push(f);},fire(k){for(const f of m.get(k)||[])f({type:k});}});
}
test('YouTube Music: real player handoff stops iframe, keeps original queue and position; no hidden/foreground launch',async t=>{
  const keys=['window','document','location','YT','navigator','localStorage','setTimeout','setInterval'];
  const old=Object.fromEntries(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  t.after(()=>{for(const k of keys){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k];}});
  const set=(k,v)=>Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});
  const ls=new Map(),loads=[],stops=[],states=[],notes={};
  const audio=target({pause(){},removeAttribute(){},load(){},getAttribute(){return '';}});
  const doc=target({hidden:false,visibilityState:'visible',getElementById:id=>id==='audio'?audio:notes,createElement:()=>({}),head:{append(){}}});
  const win=target({isSecureContext:true,open(){throw Error('No external window may be opened by player/lifecycle');}});
  set('document',doc);set('window',win);set('location',{origin:'https://fixture.test',assign(){throw Error('No navigation');},replace(){throw Error('No navigation');}});
  set('navigator',{onLine:true});set('localStorage',{getItem:k=>ls.get(k),setItem:(k,v)=>ls.set(k,v)});
  set('setTimeout',(...args)=>old.setTimeout.value(...args).unref());set('setInterval',(...args)=>old.setInterval.value(...args).unref());
  let currentPos=0,events;
  set('YT',{Player:function(_,p){
    events=p.events;
    this.setVolume=()=>{};this.loadVideoById=r=>{loads.push(r);currentPos=r.startSeconds;events.onStateChange({data:1});};
    this.cueVideoById=r=>{currentPos=r.startSeconds;states.push('cue');};this.getCurrentTime=()=>currentPos;this.getDuration=()=>180;
    this.pauseVideo=()=>{states.push('pause');events.onStateChange({data:2});};this.playVideo=()=>events.onStateChange({data:1});
    this.stopVideo=()=>{stops.push(true);currentPos=0;events.onStateChange({data:2});};
  }});
  const P=await import('../public/player.js');
  bindPlaybackLifecycle({doc,win,checkpoint:()=>P.checkpoint(true),onHidden:P.onBackground,onVisible:P.onForeground});
  P.playList([yt,a]);win.onYouTubeIframeAPIReady();events.onReady();currentPos=75.8;
  assert.equal(P.S.playing,true);
  doc.hidden=true;doc.visibilityState='hidden';doc.fire('visibilitychange');
  assert.equal(P.S.playing,false);assert.equal(states.at(-1),'pause');
  assert.equal(P.prepareYouTubeMusicHandoff(yt),null);assert.equal(stops.length,0);
  doc.hidden=false;doc.visibilityState='visible';doc.fire('visibilitychange');
  assert.equal(P.S.playing,false);assert.match(notes.textContent,/YouTube Music/);
  P.resume();currentPos=77.9;
  assert.equal(P.prepareYouTubeMusicHandoff({...yt,id:'00000000000'}),null);
  const h=P.prepareYouTubeMusicHandoff(yt);
  assert.equal(h.position,77);assert.equal(h.url,youtubeMusicUrl(yt,77));
  assert.equal(stops.length,1);assert.equal(P.engine.loaded(),null);
  assert.deepEqual(P.S.queue,[yt,a]);assert.equal(P.current(),yt);
  assert.equal(P.S.want,false);assert.equal(P.S.playing,false);assert.equal(P.savedPos(),77);
  assert.equal(JSON.parse(ls.get('sessionPos')).pos,77);
  // A late event or a return from the external application cannot start anything.
  events.onStateChange({data:1});events.onStateChange({data:0});
  doc.hidden=true;doc.visibilityState='hidden';doc.fire('visibilitychange');
  doc.hidden=false;doc.visibilityState='visible';doc.fire('visibilitychange');
  assert.equal(P.S.playing,false);assert.equal(loads.length,1);assert.equal(P.current(),yt);
  assert.equal(P.prepareYouTubeMusicHandoff(yt).position,77); // unloaded track uses saved position
  P.resume();assert.equal(loads.at(-1).startSeconds,77);assert.equal(P.S.playing,true);
  P.R.room={};assert.equal(P.prepareYouTubeMusicHandoff(yt),null);P.R.room=null;
});
test('YouTube Music: both direct controls and official fallback exposed; lifecycle never starts an app',()=>{
  const html=readFileSync('public/index.html','utf8'),app=readFileSync('public/app.js','utf8'),player=readFileSync('public/player.js','utf8'),bg=readFileSync('public/background.js','utf8'),sw=readFileSync('public/sw.js','utf8'),css=readFileSync('public/style.css','utf8');
  for(const id of ['mini-yt-music','now-yt-music','yt-music-web','yt-music-find'])assert.match(html,new RegExp('id="'+id+'"'));
  assert.match(app,/if\(!e\.isTrusted\)\{e\.preventDefault\(\);return;\}/);
  assert.match(app,/P\.prepareYouTubeMusicHandoff\(t\)/);
  assert.match(app,/youtubeMusicIntent\(handoff\.track,handoff\.position\)/);
  assert.doesNotMatch(bg,/youtubeMusic|intent:|window\.open|location\.(assign|href)/);
  const lifecycle=player.slice(player.indexOf('export function onBackground'),player.indexOf('// The app is still in the foreground'));
  assert.doesNotMatch(lifecycle,/prepareYouTubeMusicHandoff|youtubeMusicIntent|window\.open|location\./);
  assert.match(css,/body\.ytmusic:not\(\.now\) #window\{bottom:calc\(var\(--nav\) \+ 122px/);
  assert.match(sw,/shell-v18/);assert.match(sw,/'\/youtube-music.js'/);
});
