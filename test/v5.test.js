import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import commons, {convert as commonsConvert} from '../src/sources/commons.js';
import free, {convert as freeConvert} from '../src/sources/freesound.js';
import {cleanTrack} from '../public/track.js';
import {allowedFor} from '../public/license.js';
import {alternativeQuery,matchAlternatives,lookupAlternatives} from '../public/alternatives.js';
import {enabledSources} from '../src/sources/index.js';
import {errorText} from '../public/sources.js';

const file=(id=1,license='https://creativecommons.org/publicdomain/zero/1.0/',url='https://upload.wikimedia.org/wikipedia/commons/a/ab/test.ogg',mime='audio/ogg')=>({pageid:id,title:'File:Example.ogg',imageinfo:[{url,mime,metadata:[{name:'length',value:180}],extmetadata:{LicenseUrl:{value:license},Artist:{value:'<b>Example artist</b>'},ObjectName:{value:'Example melody'}}}]});
const sound=(id=3,license='Creative Commons 0',url='https://cdn.freesound.org/previews/3/3_1-hq.mp3')=>({id,name:'Ambient test.wav',username:'Example',license,duration:85,tags:['ambient'],previews:{'preview-hq-mp3':url}});
test('Commons: 공식 PD/CC0/CC BY(-SA), audio만 검색; 비허용 호스트와 불명확/제한 라이선스 배제',async()=>{
  const body={query:{pages:[file(),file(2,'https://creativecommons.org/licenses/by/4.0/'),file(3,'https://creativecommons.org/publicdomain/mark/1.0/','https://untrusted.example/track.ogg'),file(4,'https://creativecommons.org/publicdomain/zero/1.0/','https://upload.wikimedia.org/x.jpg','image/jpeg'),file(5,'https://creativecommons.org/licenses/by-nc/4.0/'),file(6,'https://creativecommons.org/licenses/by-nd/4.0/'),file(7,'')]}};
  const ts=commonsConvert(body).map(t=>cleanTrack(t)).filter(Boolean);
  assert.deepEqual(ts.map(t=>t.license),['CC0','CC BY 4.0']);assert.equal(ts[0].artist,'Example artist');assert.equal(ts[0].duration,180);
  let req;await commons.search({get:async(u,opt)=>{req={u,opt};return body}},'piano');
  assert.equal(req.u.hostname,'commons.wikimedia.org');assert.equal(req.u.searchParams.get('gsrnamespace'),'6');assert.match(req.u.searchParams.get('gsrsearch'),/filetype:audio/);
  assert.equal(allowedFor(ts[0],'commercial'),true);
});
test('Freesound: CC0 공식 preview만, 비상업 모드, 키는 서버 헤더에만',async()=>{
  const body={results:[sound(),sound(4,'Attribution'),sound(5,'Creative Commons 0','https://untrusted.example/s.mp3'),{...sound(6),is_remix:true}]};
  const ts=freeConvert(body).map(t=>cleanTrack(t)).filter(Boolean);assert.equal(ts.length,1);assert.equal(ts[0].license,'CC0');
  assert.equal(allowedFor(ts[0],'commercial'),false);assert.equal(free.enabled({},'personal'),false);assert.equal(free.enabled({FREESOUND_API_KEY:'x'},'commercial'),false);
  assert.ok(enabledSources({FREESOUND_API_KEY:'x'},'personal').includes('freesound'));
  let req;await free.search({env:{FREESOUND_API_KEY:'testSecret'},get:async(u,opt)=>{req={u,opt};return body}},'ambient');
  assert.equal(req.u.hostname,'freesound.org');assert.ok(!req.u.href.includes('testSecret'));assert.equal(req.opt.headers.authorization,'Token testSecret');
});
const original={source:'youtube',id:'12345678901',title:'Artist - Sample (Official Audio)',artist:'Artist',duration:183};
const candidate=(over={})=>({source:'jamendo',id:'123',title:'Sample',artist:'Artist',duration:181,licenseUrl:'https://creativecommons.org/licenses/by/4.0/',stream:'https://prod-1.storage.jamendo.com/?id=123',link:'https://www.jamendo.com/track/123',...over});
test('동일곡 대조: 제목·아티스트·3초 이내·허용 라이선스, 라이브/커버/클립/표시없음 제외',()=>{
  assert.equal(alternativeQuery(original),'Sample Artist');assert.deepEqual(matchAlternatives(original,[
    candidate(),candidate({id:'1',title:'Sample (Live)'}),candidate({id:'2',artist:'Other'}),candidate({id:'3',duration:188}),candidate({id:'4',licenseUrl:''}),candidate({id:'5',licenseUrl:'',license:'All rights reserved'}),candidate({id:'6',source:'freesound'}),candidate({id:'7',duration:0})
  ]).map(t=>t.id),['123']);
  assert.deepEqual(matchAlternatives(original,[candidate()],'commercial'),[]);
  assert.equal(alternativeQuery({...original,duration:0}),'');
  assert.equal(matchAlternatives({...original,title:'Sample (Remix)'},[candidate()]).length,0);
});
test('자동 탐색 병렬 실행 및 일부 실패 허용, 클립·YouTube 검색 없음',async()=>{
  const calls=[];const r=await lookupAlternatives(original,['audius','jamendo','commons','freesound','youtube'],async(id,q)=>{calls.push([id,q]);if(id==='audius')throw Error('timeout');return [candidate()]});
  assert.deepEqual(calls.map(x=>x[0]),['audius','jamendo']);assert.equal(r.matches.length,1);assert.equal(r.failed,1);
  const no=await lookupAlternatives({...original,artist:''},['audius'],()=>{throw Error('unexpected')});assert.equal(no.insufficient,true);
});
test('Worker 실제 라우팅: Commons/Freesound, 소스 목록, 비상업 모드 키 미설정 차단',async()=>{
  globalThis.caches={default:{match:async()=>undefined,put:async()=>{}}};let called=[];
  globalThis.fetch=async(u,init)=>{let url=new URL(u);called.push([url,init]);return Response.json(url.hostname==='commons.wikimedia.org'?{query:{pages:[file()]}}:{results:[sound()]})};
  const call=async(path,env={})=>(await worker.fetch(new Request('https://local.test'+path),env,{waitUntil(){}})).json();
  assert.equal((await call('/api/search?source=commons&q=piano')).tracks[0].source,'commons');
  assert.deepEqual((await call('/api/search?source=freesound&q=piano')), {tracks:[],disabled:true});
  assert.equal((await call('/api/search?source=freesound&q=piano',{FREESOUND_API_KEY:'k'})).tracks[0].source,'freesound');
  assert.deepEqual(await call('/api/search?source=freesound&q=piano&use=commercial',{FREESOUND_API_KEY:'k'}),{tracks:[],disabled:true});
  assert.equal(called.length,2);
});
test('공식 YouTube 오류 설명 및 제한 유지',()=>{
  assert.match(errorText('youtube',153),/식별/);assert.match(errorText('youtube',150),/허용되지/);assert.match(errorText('youtube',100),/비공개/);
});
test('API 키 미설정 단일 영상 링크만 공식 IFrame에 전달, 목록과 제한 오류는 그대로',async()=>{
  const {resolveLink}=await import('../public/data.js');
  globalThis.fetch=async()=>Response.json({error:'키 미설정'},{status:503});
  const [t]=await resolveLink({v:'12345678901'});
  assert.equal(t.source,'youtube');assert.equal(t.id,'12345678901');assert.equal(t.stream,undefined);assert.equal(t.duration,0);
  await assert.rejects(resolveLink({v:'12345678901',list:'abcdefghijk'}),/키 미설정/);
  globalThis.fetch=async()=>Response.json({error:'허용되지 않는 요청'},{status:403});
  await assert.rejects(resolveLink({v:'12345678901'}),/허용되지/);
});
test('공식 IFrame 제어 계약과 autoplay blocked 이벤트(모의 플레이어)',async()=>{
  const {createEngine}=await import('../public/engine.js');
  const orig={window:globalThis.window,document:globalThis.document,YT:globalThis.YT,location:globalThis.location};
  let events, params, loaded, blocked=0, script;
  const audio={addEventListener(){},pause(){},removeAttribute(){}};
  try {
    globalThis.window={};globalThis.location={origin:'https://local.test'};globalThis.document={createElement(){return {};},head:{append(s){script=s;}}};
    globalThis.YT={Player:function(id,p){params=p;events=p.events;this.setVolume=()=>{};this.loadVideoById=(v)=>{loaded=v;};this.stopVideo=()=>{};}};
    const engine=createEngine(audio,{blocked(){blocked++}});
    engine.load(original,0,true);assert.equal(script.src,'https://www.youtube.com/iframe_api');
    globalThis.window.onYouTubeIframeAPIReady();events.onReady();assert.equal(params.playerVars.origin,'https://local.test');assert.equal(params.playerVars.controls,1);assert.equal(loaded.videoId,original.id);events.onAutoplayBlocked();assert.equal(blocked,1);
  } finally {Object.assign(globalThis,orig);}
});
