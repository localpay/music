import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { encodeCastHandoff, decodeCastHandoff, castHandoffUrl, resolveCastHandoff, HANDOFF_PREFIX, HANDOFF_TTL } from '../public/cast-handoff.js';
import { browserInfo, chromeFallback, chromeIntent, castControls } from '../public/cast-ui.js';
import { audiusStream } from '../public/track.js';
import worker from '../src/worker.js';

const a={source:'audius',id:'Aa1',title:'한글 피아노',artist:'Fixture artist',duration:203,stream:audiusStream('Aa1'),license:'CC BY 4.0',art:'https://example.test/art?token=secret',link:'https://audius.co/u/t',device:'private-receiver',apiKey:'SENSITIVE'};
const jam={source:'jamendo',id:'1848357',title:'Rain on Glass',artist:'Blue Room',duration:205,stream:'https://prod-1.storage.jamendo.com/?trackid=1848357&format=mp32',license:'CC BY-NC-ND 3.0'};
const pod={source:'podcast',id:'1234',title:'Episode',artist:'Show',duration:100,link:'https://podcasts.apple.com/kr/podcast/show/id456?i=1234',stream:'https://traffic.libsyn.com/show/episode.mp3'};
const arc={source:'archive',id:'DWK123~mp3',title:'Fixture song',artist:'Singer',duration:123,license:'CC0',stream:'https://archive.org/download/DWK123/example.mp3'};
const ref=(t,opts={})=>decodeCastHandoff(encodeCastHandoff(t,opts));
const decodedPayload=h=>JSON.parse(decodeURIComponent(h.slice(HANDOFF_PREFIX.length)));
test('v5.8: Samsung and installed Android app use fallback only when actual SDK cannot connect',()=>{
  const samsung=browserInfo({userAgent:'Android Chrome/131.0 SamsungBrowser/28.0'});
  const pwa=browserInfo({userAgent:'Android Chrome/131.0'},true);
  const chrome=browserInfo({userAgent:'Android Chrome/131.0'});
  const media={ok:true};
  for(const b of [samsung,pwa]){
    assert.equal(chromeFallback(b,{phase:'unsupported'},media),true);
    assert.equal(chromeFallback(b,{phase:'no-devices'},media),true);
    assert.equal(chromeFallback(b,{phase:'ready'},media),false);
    assert.equal(chromeFallback(b,{phase:'connected',connected:true},media),false);
    assert.equal(castControls({phase:'ready'},a).action,'connect');
    assert.equal(castControls({phase:'connected',connected:true},a).action,'disconnect');
    assert.equal(chromeFallback(b,{phase:'unsupported'},{ok:false}),false);
  }
  assert.equal(chromeFallback(chrome,{phase:'unsupported'},media),false);
});
test('v5.8: transfer only public ID, labels, position and intent; never stream/token/art/device/credentials',()=>{
  const hash=encodeCastHandoff(a,{position:73.25,playing:true});
  const p=decodedPayload(hash);
  assert.deepEqual(Object.keys(p).sort(),['v','source','id','title','artist','position','playing','at','use'].sort());
  assert.equal(p.id,a.id);assert.equal(p.title,a.title);assert.equal(p.position,73.25);
  assert.equal(p.playing,true);assert.doesNotMatch(hash,/token|secret|SENSITIVE|private-receiver|https/i);
  const r=decodeCastHandoff(hash);assert.equal(r.position,73.25);assert.equal(r.playing,true);
  const url=castHandoffUrl('https://music.example/path?key=secret#private',hash);
  assert.equal(new URL(url).search,'');assert.equal(new URL(url).hash,hash);
  const intent=chromeIntent('https://music.example',hash);
  assert.equal(intent.slice(0,intent.lastIndexOf('#Intent;')),'intent://music.example/'+hash);
  assert.match(intent,/package=com\.android\.chrome/);
  assert.doesNotMatch(intent,/secret|token|SENSITIVE/);
  assert.equal(chromeIntent('https://music.example','#/cast-handoff/ok#Intent;package=evil;end'),null);
  assert.equal(chromeIntent('http://music.example',hash),null);
});
test('v5.8: stale, malformed and ineligible handoffs rejected; no arbitrary browser target',()=>{
  const now=Date.now();
  const hash=encodeCastHandoff(a,{now,position:999});
  assert.equal(decodeCastHandoff(hash,{now}).position,a.duration);
  assert.equal(decodeCastHandoff(hash,{now:now+HANDOFF_TTL+1}),null);
  assert.equal(decodeCastHandoff(hash,{now:now-31000}),null);
  assert.equal(decodeCastHandoff('#/cast-handoff/%E0%A4%A'),null);
  const forged={...decodedPayload(hash),source:'youtube',id:'12345678901'};
  assert.equal(decodeCastHandoff(HANDOFF_PREFIX+encodeURIComponent(JSON.stringify(forged)),{now}),null);
  assert.equal(encodeCastHandoff({...a,source:'youtube',id:'12345678901'}),null);
  assert.equal(encodeCastHandoff({source:'local',id:'123',stream:'blob:https://example.test/x'}),null);
  assert.equal(encodeCastHandoff({...a,stream:'https://evil.test/audio.mp3'}),null);
  assert.equal(encodeCastHandoff(jam,{use:'commercial'}),null);
});
test('v5.8: Audius and Jamendo look up exact ID and restore bounded position, not the input media link',async()=>{
  for(const t of [a,jam]){
    const r=ref(t,{position:68.5,playing:true});
    const calls=[];
    const out=await resolveCastHandoff({...r,stream:'https://evil.test/forged.mp3'},{api:async path=>{
      calls.push(path);return [{...t,id:'9999'},t];
    }});
    const u=new URL(calls[0],'https://music.example');assert.equal(u.pathname,'/api/refresh');
    assert.equal(u.searchParams.get('source'),t.source);assert.equal(u.searchParams.get('id'),t.id);
    assert.equal(out.stream,t.stream);assert.equal(out.id,t.id);assert.equal(out.position,68.5);
  }
});
test('v5.8: never substitutes title matches or trusts forged URL or license fields',async()=>{
  const r=ref(arc);
  assert.equal(await resolveCastHandoff(r,{api:async()=>[{...arc,id:'Other~mp3'}]}),null);
  assert.equal(await resolveCastHandoff({...r,stream:arc.stream,license:'CC0'},{api:async()=>[{...arc,stream:'https://evil.test/f.mp3'}]}),null);
  assert.equal(await resolveCastHandoff({...r,license:'CC0'},{api:async()=>[{...arc,license:'All rights reserved'}]}),null);
  let called=false;
  assert.equal(await resolveCastHandoff({...r,id:'../escape'},{api:async()=>{called=true;return [arc];}}),null);
  assert.equal(called,false);
  assert.equal((await resolveCastHandoff(r,{api:async()=>[arc]})).id,arc.id);
});
test('v5.8: stricter of source and receiving browser commercial modes applies',async()=>{
  const r=ref(jam);
  let path;
  assert.equal(await resolveCastHandoff(r,{use:'commercial',api:async p=>{path=p;return [jam];}}),null);
  assert.match(path,/use=commercial/);
  const r2=ref(a,{use:'commercial'});
  assert.equal(await resolveCastHandoff(r2,{use:'personal',api:async p=>{assert.match(p,/use=commercial/);return [{...a,license:''}];}}),null);
});
test('v5.8: podcast show ID is recovered from official listing, exact episode required',async()=>{
  const r=ref(pod,{position:31});
  assert.equal(r.showId,'456');
  let calls=[];
  const out=await resolveCastHandoff(r,{api:async p=>{calls.push(p);return [pod];}});
  assert.match(calls[0],/\/api\/podcast\?id=456/);
  assert.equal(out.id,pod.id);assert.equal(out.position,31);
  const old=ref({...pod,link:''},{position:0});assert.equal(old.showId,'');
  calls=[];
  const found=await resolveCastHandoff(old,{api:async p=>{calls.push(p);return p.startsWith('/api/podcasts?')?[{title:'Show',id:'456'}]:[pod];}});
  assert.equal(found.id,pod.id);assert.equal(calls.length,2);
});
test('v5.8: Worker Audius exact-id official metadata, gated/private and malformed IDs rejected',async t=>{
  const oldFetch=globalThis.fetch,oldCache=globalThis.caches;
  t.after(()=>{globalThis.fetch=oldFetch;globalThis.caches=oldCache;});
  globalThis.caches={default:{match:async()=>undefined,put:async()=>{}}};
  const calls=[];
  globalThis.fetch=async u=>{
    const url=new URL(u);calls.push(url);
    const id=url.pathname.split('/').at(-1);
    return Response.json({data:{id,title:'Fixture',user:{name:'u'},is_streamable:true,is_stream_gated:id==='gated',is_unlisted:id==='hidden'}});
  };
  const req=async id=>worker.fetch(new Request('https://music.example/api/refresh?source=audius&id='+encodeURIComponent(id)),{},{waitUntil(){}});
  const good=await req('Ab12');assert.equal(good.status,200);const body=await good.json();
  assert.equal(body.tracks[0].id,'Ab12');
  assert.equal(calls[0].origin,'https://api.audius.co');assert.equal(calls[0].pathname,'/v1/tracks/Ab12');
  assert.deepEqual((await (await req('gated')).json()).tracks,[]);
  assert.deepEqual((await (await req('hidden')).json()).tracks,[]);
  assert.equal((await req('../x')).status,400);assert.equal(calls.length,3);
});
test('v5.8: route consumes fragment; CAF chooser invoked only from user click, module in cached shell',()=>{
  const app=readFileSync('public/app.js','utf8'),sw=readFileSync('public/sw.js','utf8');
  assert.match(app,/location\.hash\.startsWith\(HANDOFF_PREFIX\)/);
  assert.match(app,/history\.replaceState\(null,'',location\.pathname\+location\.search\+'#\/home'\)/);
  assert.match(app,/textContent:'Nest Mini에 연결',onclick:\(\)=>choose\(true\)/);
  assert.match(app,/textContent:'현재 곡 주소 복사'/);
  assert.match(app,/pauseForChrome\(\)/);
  assert.match(sw,/shell-v17/);assert.match(sw,/'\/cast-handoff.js'/);
});
