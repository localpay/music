import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPlaybackProbe} from '../public/playback-diagnostic.js';
const direct={id:'audius:Ab12',direct:true,playing:true,position:30,duration:180,revision:'1:0',rate:1};
test('v6.2: passive test requires direct active audio; no forced media action',()=>{
  const p=createPlaybackProbe();
  assert.equal(p.begin({...direct,direct:false}).phase,'not-ready');
  assert.equal(p.begin({...direct,playing:false}).phase,'not-ready');
  assert.equal(p.begin({...direct,position:175}).phase,'not-ready');
  assert.equal(p.begin({...direct,rate:0}).phase,'not-ready');
  assert.equal(p.begin(direct).phase,'waiting');
  assert.equal(p.hidden(direct,'pagehide').phase,'waiting');
  assert.equal(p.cancel().phase,'idle');
});
test('v6.2: compares actual elapsed time and playback advancement; duplicate events are harmless',()=>{
  let time=1000;const p=createPlaybackProbe({clock:()=>time});
  p.begin(direct);assert.equal(p.hidden(direct,'visibilitychange').phase,'hidden');
  time+=3000;p.hidden({...direct,position:33},'visibilitychange');
  time+=9000;const r=p.visible({...direct,position:42});
  assert.equal(r.phase,'observed');assert.equal(r.elapsed,12);assert.equal(r.progress,12);
  assert.deepEqual(p.visible({...direct,position:55}),r);
});
test('v6.2: distinguish interruption, partial, short test, changed track, seek and rate',()=>{
  let time=2000;const p=createPlaybackProbe({clock:()=>time});
  const run=(after,ms=12000,before=direct)=>{p.begin(before);p.hidden(before,'visibilitychange');time+=ms;return p.visible({...before,...after});};
  assert.equal(run({playing:false,position:30}).phase,'interrupted');
  assert.equal(run({position:34}).phase,'partial');
  assert.equal(run({position:33},3000).phase,'inconclusive');
  assert.equal(run({id:'audius:Other',position:42}).phase,'inconclusive');
  assert.equal(run({revision:'1:1',position:42}).phase,'inconclusive');
  assert.equal(run({position:100}).phase,'inconclusive');
  assert.equal(run({position:20}).phase,'inconclusive');
  assert.equal(run({position:48},12000,{...direct,rate:1.5}).phase,'observed');
});
function target(base={}){const m=new Map();return Object.assign(base,{addEventListener(k,f){if(!m.has(k))m.set(k,[]);m.get(k).push(f);},fire(k){for(const f of m.get(k)||[])f({type:k});}});}
test('v6.2: actual player fixture observes native audio lock, rejects video, never starts or seeks media',async t=>{
  const keys=['window','document','navigator','localStorage','setTimeout','setInterval','location'];
  const old=Object.fromEntries(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)])),oldNow=Date.now;
  t.after(()=>{Date.now=oldNow;for(const k of keys){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k];}});
  const set=(k,v)=>Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});
  let now=100000,plays=0,pauses=0;Date.now=()=>now;
  const audio=target({src:'',currentTime:0,duration:180,readyState:4,paused:true,ended:false,
    play(){plays++;this.paused=false;this.fire('playing');return Promise.resolve();},
    pause(){pauses++;this.paused=true;this.fire('pause');},removeAttribute(){this.src='';},load(){},getAttribute(){return this.src;}});
  const ls=new Map(),notes={};const doc=target({hidden:false,visibilityState:'visible',getElementById:id=>id==='audio'?audio:notes,createElement:()=>({}),head:{append(){}}});
  set('document',doc);set('window',target({isSecureContext:true,open(){throw Error('No automatic launch');}}));
  set('navigator',{onLine:true});set('localStorage',{getItem:k=>ls.get(k),setItem:(k,v)=>ls.set(k,v)});set('location',{origin:'https://fixture.test'});
  set('setTimeout',(...args)=>old.setTimeout.value(...args).unref());set('setInterval',(...args)=>old.setInterval.value(...args).unref());
  const P=await import('../public/player.js');
  const a={source:'audius',id:'Ab12',title:'Fixture',artist:'Artist',duration:180,stream:'https://api.audius.co/v1/tracks/Ab12/stream?app_name=sorichang'};
  const yt={source:'youtube',id:'12345678901',title:'Video',duration:180};
  assert.equal(P.beginPlaybackProbe().phase,'not-ready');
  P.playList([a]);audio.currentTime=20;
  assert.equal(P.beginPlaybackProbe().phase,'waiting');
  doc.hidden=true;doc.visibilityState='hidden';P.onBackground();now+=12000;audio.currentTime=32;
  doc.hidden=false;doc.visibilityState='visible';P.onForeground();
  assert.equal(P.playbackProbeStatus().phase,'observed');assert.equal(P.playbackProbeStatus().progress,12);
  assert.equal(plays,1);assert.equal(pauses,0);assert.equal(audio.currentTime,32);
  // A user-induced seek invalidates the comparison, even if it resembles elapsed time.
  P.beginPlaybackProbe();doc.hidden=true;doc.visibilityState='hidden';P.onBackground();now+=12000;P.seek(44);
  doc.hidden=false;doc.visibilityState='visible';P.onForeground();assert.equal(P.playbackProbeStatus().phase,'inconclusive');
  P.playList([yt]);assert.equal(P.beginPlaybackProbe().phase,'not-ready');assert.equal(plays,1);
});
test('v6.2: official Samsung help visible; no settings manipulation or hidden playback; new module cached',()=>{
  const html=readFileSync('public/index.html','utf8'),app=readFileSync('public/app.js','utf8'),probe=readFileSync('public/playback-diagnostic.js','utf8'),sw=readFileSync('public/sw.js','utf8');
  assert.match(html,/id="now-bg-diagnostic"/);assert.match(app,/유용한 기능 → 백그라운드 재생/);assert.match(app,/samsung\.com\/us\/support\/troubleshoot\/TSG10010305/);
  assert.doesNotMatch(probe,/\.play\(|\.seek\(|setTimeout|setInterval|window\.open|fetch\(/);
  assert.match(sw,/shell-v18/);assert.match(sw,/'\/playback-diagnostic.js'/);
});
