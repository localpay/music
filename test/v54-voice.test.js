import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseVoiceCommand as parse, receiverInfo, validFavorite, sameReceiver, resolveCastTarget, recognitionText, rankVoiceTracks, searchVoiceTracks, findLicensedAlternative } from '../public/voice.js';
import { audiusStream } from '../public/track.js';
import { convert } from '../src/sources/jamendo.js';

const favorite={name:'거실 (1)+',label:'receiver-a'}, recent={name:'침실 스피커',label:'receiver-b'};
const opts={favorite,recent};
const a={source:'audius',id:'Ab12',title:'Rain on Glass',artist:'Blue Room',duration:205,stream:audiusStream('Ab12'),link:'https://audius.co/example/rain',licenseUrl:'https://creativecommons.org/licenses/by/4.0/'};
const jam=convert(JSON.parse(readFileSync('test/fixtures/jamendo.json','utf8')))[0];
const local={source:'local',id:'one',title:a.title,artist:a.artist};
const yt={source:'youtube',id:'12345678901',title:'Rain on Glass',artist:'Blue Room',duration:205};

test('Voice: 일반 한국어 검색·재생 명령 및 기존 플레이어 명령 유지',()=>{
  assert.deepEqual(parse('웨이브룸 재즈 틀어줘'),{type:'search',query:'재즈',play:true});
  assert.deepEqual(parse('아이유 검색해 줘'),{type:'search',query:'아이유',play:false});
  assert.equal(parse('다음 곡').type,'next');
  assert.deepEqual(parse('볼륨 40'),{type:'volume',value:40});
  assert.equal(parse('').type,'none');
});
test('Voice: Nest Mini 명령의 앞·뒤 어순 및 현재 곡 연결',()=>{
  const expected={type:'castSearch',query:'재즈',play:true,target:{kind:'speaker'}};
  assert.deepEqual(parse('네스트 미니로 재즈 틀어줘'),expected);
  assert.deepEqual(parse('재즈를 네스트 미니로 틀어줘'),expected);
  assert.deepEqual(parse('스피커 연결해줘'),{type:'castPlay',play:false,target:{kind:'speaker'}});
  assert.equal(parse('네스트 미니 연결 해제').type,'castDisconnect');
});
test('Voice: 저장된 이름의 정규식 특수문자, 즐겨찾기, 최근 기기, 재생 조작',()=>{
  assert.deepEqual(parse('거실 (1)+로 재즈 틀어줘',opts),{type:'castSearch',query:'재즈',play:true,target:{kind:'name',name:favorite.name}});
  assert.equal(parse('즐겨찾기 스피커로 클래식 재생해줘').target.kind,'favorite');
  assert.deepEqual(parse('최근 스피커로 다음 곡'),{type:'next',target:{kind:'recent'}});
  assert.deepEqual(parse('네스트 미니로 볼륨 30'),{type:'volume',value:30,target:{kind:'speaker'}});
  assert.equal(parse('이 스피커 기억해줘').type,'favoriteSave');
  assert.equal(parse('즐겨찾기 스피커 삭제').type,'favoriteClear');
});
test('Voice: 동일곡 탐색, Cast 전용 후보, 추천·좋아요 및 팟캐스트',()=>{
  assert.deepEqual(parse('대체 음원 찾아줘'),{type:'alternative',castOnly:false});
  assert.deepEqual(parse('스피커로 보낼 수 있는 대체 음원 찾아줘'),{type:'alternative',castOnly:true});
  assert.equal(parse('네스트 미니로 오늘의 추천 틀어줘').type,'castDaily');
  assert.equal(parse('네스트 미니로 좋아요 한 곡 틀어줘').type,'castLiked');
  assert.equal(parse('네스트 미니로 팟캐스트 뉴스 틀어줘').type,'castPodcast');
});
test('Voice: 기기 이름이 같아도 저장된 기기 label이 다르면 전송 금지',()=>{
  assert.deepEqual(receiverInfo({friendlyName:favorite.name,label:favorite.label}),favorite);
  assert.equal(validFavorite({name:'거실'}),null);
  assert.equal(sameReceiver(favorite,{...favorite,label:'wrong'}),false);
  assert.equal(sameReceiver({name:favorite.name},favorite),false);
  assert.equal(sameReceiver({name:'Renamed',label:favorite.label},favorite),true);
  assert.equal(sameReceiver(favorite,{name:favorite.name,label:''}),true);
  assert.equal(sameReceiver({name:'A-B'},{name:'AB'}),false);
});
test('Voice: 연결 상태·즐겨찾기·최근기기 선택, 없는 즐겨찾기는 오류 안내',()=>{
  assert.equal(resolveCastTarget({kind:'favorite'},{}).missing,true);
  assert.equal(resolveCastTarget({kind:'recent'},{}).missing,true);
  assert.deepEqual(resolveCastTarget({kind:'speaker'},opts).device,favorite);
  assert.deepEqual(resolveCastTarget({kind:'speaker'},{...opts,connected:recent}).device,recent);
  assert.deepEqual(resolveCastTarget({kind:'favorite'},{...opts,connected:recent}).device,favorite);
  assert.deepEqual(resolveCastTarget({kind:'recent'},opts).device,recent);
  assert.deepEqual(resolveCastTarget({kind:'name',name:favorite.name},opts).device,favorite);
  assert.deepEqual(resolveCastTarget({kind:'name',name:'새 스피커'},opts).device,{name:'새 스피커',label:''});
});
test('Voice: 미완성 음성 결과는 미리보기만, 완료된 결과만 실행',()=>{
  const r=(transcript,isFinal)=>Object.assign([{transcript}],{isFinal});
  assert.deepEqual(recognitionText([r('재즈',false)]),{final:'',preview:'재즈'});
  assert.deepEqual(recognitionText([r('네스트 미니로',true),r('재즈 틀어줘',false)]),{final:'네스트 미니로',preview:'네스트 미니로 재즈 틀어줘'});
  assert.equal(recognitionText([r('x'.repeat(200),true)]).final.length,160);
});
test('Voice: 제목 및 아티스트 정확도 우선, 중복 제거, 없는 로컬 파일 제외',()=>{
  const other={...a,id:'Other',title:'Unrelated',artist:'Someone'};
  assert.deepEqual(rankVoiceTracks([other,a,a,local],'Blue Room Rain on Glass',{hasLocal:()=>false}).map(t=>t.id),[a.id,other.id]);
  assert.equal(rankVoiceTracks([other,a],'Rain on Glass')[0],a);
});
test('Voice: 여러 공식 소스 병렬 검색, 일부 실패·잘못된 source 결과 제외',async()=>{
  let started=[],resolveA,resolveJ;
  const p=searchVoiceTracks('Rain on Glass',{sources:['audius','jamendo','archive','youtube'],search:(s,q)=>{
    started.push([s,q]);if(s==='audius')return new Promise(r=>resolveA=r);
    if(s==='jamendo')return new Promise(r=>resolveJ=r);throw Error('offline');
  }});
  await Promise.resolve();
  assert.deepEqual(started.map(x=>x[0]),['audius','jamendo','archive']);
  resolveA([a,yt]);resolveJ([jam]);
  const out=await p;assert.equal(out.checked,2);assert.equal(out.failed,1);assert.deepEqual(out.tracks.map(t=>t.source),['audius','jamendo']);
});
test('Voice: Cast 검색은 YouTube·blob·외부 호스트 및 상업 모드 제한을 걸러냄',async()=>{
  const query={sources:['audius','jamendo','openverse'],local:[local],search:async s=>s==='audius'?[a,{...a,id:'Bad',stream:'https://evil.example/audio.mp3'}]:s==='jamendo'?[jam]:[{...jam,source:'openverse',stream:'https://evil.example/audio.mp3'}],adFree:false,castOnly:true};
  const personal=await searchVoiceTracks('Rain on Glass',query);
  assert.deepEqual(personal.tracks.map(t=>t.id),[a.id,jam.id]);
  const commercial=await searchVoiceTracks('Rain on Glass',{...query,use:'commercial'});
  assert.deepEqual(commercial.tracks.map(t=>t.id),[a.id]);
});
test('Voice: YouTube 공식 검색은 광고 없는 설정 OFF 및 일반 재생일 때만 fallback',async()=>{
  let calls=[];const search=async s=>{calls.push(s);return s==='youtube'?[yt]:[];};
  const options={sources:['audius'],search};
  assert.equal((await searchVoiceTracks('Rain on Glass',options)).tracks.length,0);assert.deepEqual(calls,['audius']);
  calls=[];assert.equal((await searchVoiceTracks('Rain on Glass',{...options,castOnly:true,adFree:false})).tracks.length,0);assert.deepEqual(calls,['audius']);
  calls=[];assert.deepEqual((await searchVoiceTracks('Rain on Glass',{...options,adFree:false})).tracks,[yt]);assert.deepEqual(calls,['audius','youtube']);
});
test('Voice: 대체 음원은 라이선스·제목·아티스트·재생시간 및 Cast 호스트 조건을 검증',async()=>{
  const unsafe={...jam,id:'999',stream:'https://prod-1.storage.jamendo.com/?id=999'};
  const calls=[];
  const search=async s=>{
    calls.push(s);return s==='audius'?[a,{...a,id:'Live',title:a.title+' (Live)'},{...a,id:'NoLicense',licenseUrl:''}]:[jam,unsafe,{...jam,id:'123',duration:250},{...jam,id:'456',artist:'Other'}];
  };
  const all=await findLicensedAlternative(yt,['audius','jamendo','youtube','freesound'],search,'personal');
  assert.deepEqual(calls,['audius','jamendo']);
  assert.deepEqual(all.matches.map(t=>t.id),[a.id,jam.id,unsafe.id]);
  const cast=await findLicensedAlternative(yt,['audius','jamendo'],search,'personal',{castOnly:true});
  assert.deepEqual(cast.matches.map(t=>t.id),[a.id,jam.id]);
  const commercial=await findLicensedAlternative(yt,['jamendo','audius'],search,'commercial',{castOnly:true});
  assert.deepEqual(commercial.matches.map(t=>t.id),[a.id]);
  assert.equal((await findLicensedAlternative({...yt,duration:0},['audius'],()=>{throw Error('unexpected');},'personal')).insufficient,true);
});
test('Voice: UI와 오프라인 셸, 공식 SDK 선택창 및 음성 입력 안전장치',()=>{
  const app=readFileSync('public/app.js','utf8'),html=readFileSync('public/index.html','utf8'),sw=readFileSync('public/sw.js','utf8');
  assert.match(html,/id="now-mic"/);assert.match(html,/id="cast-manage"/);assert.match(sw,/'\/voice.js'/);
  assert.match(app,/instance\.onend=.+final&&!errored&&!isPageHidden\(\)/);
  assert.match(app,/Google Cast 기기 선택/);assert.match(app,/P\.requestCastIntent\(intent\)/);
  assert.match(app,/텍스트 명령/);assert.match(app,/r\.abort\(\)/);
});
