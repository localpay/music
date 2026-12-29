import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSuggestions,canSuggestRemote,isLinkQuery,metadataSuggestions,suggestionSources,trackAllowedForSuggestion} from '../public/suggestions.js';
import worker,{limited} from '../src/worker.js';
import {searchBox} from '../public/search-suggest-view.js';

const texts=xs=>xs.map(x=>x.text);
const tracks=[{title:'별빛 산책',artist:'은하수',source:'audius'},{title:'별빛 산책',artist:'은하수',source:'jamendo'},{title:'파도',artist:'모래',source:'audius'},{title:'별빛 여행',artist:'푸른 숲',source:'commons'}];
test('한글 띄어쓰기, 영어 대소문자, 최근 검색 우선 및 중복 제거',()=>{
  const s=buildSuggestions('별빛',{recent:['별빛 음악','파도','별빛 음악'],tracks});
  assert.equal(s[0].text,'별빛 음악');assert.ok(texts(s).includes('별빛 산책'));assert.equal(texts(s).filter(x=>x==='별빛 산책').length,1);assert.ok(texts(s).includes('별빛'));assert.ok(!texts(s).includes('파도'));assert.ok(s.length<=8);
  assert.ok(texts(buildSuggestions('별 빛',{tracks})).includes('별빛 산책'));
  assert.ok(texts(buildSuggestions('rain',{tracks:[{title:'Rainy Day',artist:'Test',source:'audius'}]})).includes('Rainy Day'));
});
test('검색 기록 없고 결과가 부족할 때의 관련 검색어는 곡명으로 가장하지 않음',()=>{
  const s=buildSuggestions('동방박사 별',{});
  assert.equal(s[0].text,'동방박사 별');assert.ok(s.some(x=>x.text==='동방박사 별 캐럴'&&x.kind==='keyword'));assert.ok(s.every(x=>['query','keyword'].includes(x.kind)));
  assert.equal(buildSuggestions('',{recent:['이전 검색']})[0].kind,'recent');
});
test('YouTube 링크는 추천하지 않고 기존 링크 붙여넣기 처리 보존',()=>{
  for(const q of ['https://youtu.be/12345678901','https://www.youtube.com/watch?v=12345678901','youtu.be/12345678901']){
    assert.equal(isLinkQuery(q),true);assert.deepEqual(buildSuggestions(q,{recent:['다른 곡']}),[]);assert.equal(canSuggestRemote(q),false);
  }
  assert.equal(canSuggestRemote('별'),false);assert.equal(canSuggestRemote('별빛'),true);assert.equal(canSuggestRemote('ra'),false);assert.equal(canSuggestRemote('rain'),true);assert.equal(canSuggestRemote('a'.repeat(101)),false);
});
test('공식 메타데이터 후보는 일치 항목만, 스트림이나 링크 포함 안 함',()=>{
  const s=metadataSuggestions('별빛',tracks.map(t=>({...t,stream:'https://untrusted.example/secret',link:'https://example.com'})));
  assert.ok(texts(s).includes('별빛 산책'));assert.ok(!texts(s).includes('파도'));assert.ok(s.every(x=>Object.keys(x).sort().join(',')==='kind,source,text'));
});
test('소스·광고 없는 모드·상업 모드 필터와 YouTube API 미호출',()=>{
  const enabled=['audius','archive','commons','freesound','jamendo','youtube'];
  assert.deepEqual(suggestionSources('all',enabled),['audius','jamendo']);assert.deepEqual(suggestionSources('commons',enabled),['commons']);assert.deepEqual(suggestionSources('youtube',enabled),[]);assert.deepEqual(suggestionSources('local',enabled),[]);assert.deepEqual(suggestionSources('freesound',['audius']),[]);
  assert.equal(trackAllowedForSuggestion({source:'youtube'},{source:'all',adFree:true,enabled}),false);
  assert.equal(trackAllowedForSuggestion({source:'youtube'},{source:'youtube',adFree:false,enabled}),true);
  assert.equal(trackAllowedForSuggestion({source:'jamendo'},{source:'local',enabled}),false);
  assert.equal(trackAllowedForSuggestion({source:'jamendo'},{source:'all',enabled,allowed:()=>false}),false);
});
test('Worker 자동완성 응답은 공식 검색 어댑터만 사용하며 별도 분당 호출 제한 지원',async()=>{
  const original=globalThis.fetch;const calls=[];
  globalThis.caches={default:{match:async()=>undefined,put:async()=>{}}};
  globalThis.fetch=async(u,options)=>{const url=new URL(u);calls.push(url);return Response.json({data:[{id:'Abc123',title:'River Light',user:{name:'River Artist'},duration:180,license:'CC BY 4.0',is_streamable:true,is_stream_gated:false,permalink:'/a/b'}]})};
  const call=async(q,source='audius')=>{const r=await worker.fetch(new Request('https://local.test/api/suggestions?q='+encodeURIComponent(q)+'&source='+source),{}, {waitUntil(){}});return r.json();};
  try{
    const body=await call('River');assert.ok(body.tracks.some(t=>t.text==='River Light'));assert.ok(calls.length===1);assert.equal(calls[0].hostname,'api.audius.co');assert.ok(!JSON.stringify(body).includes('stream'));
    assert.deepEqual((await call('River','youtube')).tracks,[]);assert.deepEqual((await call('R')).tracks,[]);assert.equal(calls.length,1);
    for(let i=0;i<30;i++)assert.equal(limited('suggest','test-only',500),false);
    assert.equal(limited('suggest','test-only',500),true);
  }finally{globalThis.fetch=original;}
});
// 작은 DOM 모형으로 실제 이벤트 연결을 검증합니다. 브라우저의 렌더링과는 별개입니다.
function fakeDOM(){
  class Node {
    constructor(tag){this.tag=tag;this.attrs={};this.children=[];this.handlers={};this.isConnected=true;if(tag==='template')this.content={firstChild:new Node('svg')};}
    setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]} getAttribute(k){return this.attrs[k]??null}
    append(...kids){this.children.push(...kids)} replaceChildren(...kids){this.children=kids} addEventListener(k,f){this.handlers[k]=f}
    querySelectorAll(sel){return this.children.filter(x=>x?.attrs?.role==='option')}
    blur(){this.handlers.blur?.({})}
    fire(k,props={}){const e={key:'',preventDefault(){this.prevented=true},stopPropagation(){},...props};this.handlers[k]?.(e);return e}
  }
  return{createElement:t=>new Node(t)};
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
test('검색창 동작: 키보드 선택, 클릭, Esc, 링크, 한글 IME 및 오래된 응답 무시',async()=>{
  const before=globalThis.document;globalThis.document=fakeDOM();
  const submitted=[],requests=[],resolvers=[];
  try{
    const form=searchBox({source:'all',enabled:['audius'],delay:5,getLocal:()=>({recent:['별빛 음악'],tracks}),submit:q=>submitted.push(q),request:(q,source,signal)=>{requests.push({q,signal});return new Promise(r=>resolvers.push(r));}});
    const [input,,menu]=form.children;
    input.fire('focus');assert.equal(menu.hidden,false);assert.equal(menu.children[0].children[1].textContent,'별빛 음악');
    input.value='별빛';input.fire('input');await wait(20);assert.equal(requests.length,1);
    input.value='river';input.fire('input');await wait(20);assert.equal(requests.length,2);assert.equal(requests[0].signal.aborted,true);
    resolvers[0]([{text:'별빛 옛날 결과',kind:'title',source:'audius'}]);await wait(1);
    assert.ok(menu.children.every(x=>x.children[1].textContent!=='별빛 옛날 결과'));
    resolvers[1]([{text:'River Light',kind:'title',source:'audius'}]);await wait(1);
    assert.ok(menu.children.some(x=>x.children[1].textContent==='River Light'));
    input.fire('keydown',{key:'ArrowDown'});assert.ok(input.getAttribute('aria-activedescendant'));const first=menu.children[0].children[1].textContent;
    input.fire('keydown',{key:'Enter'});assert.equal(submitted.at(-1),first);assert.equal(menu.hidden,true);
    input.fire('focus');input.fire('compositionstart');input.value='한';input.fire('input',{isComposing:true});await wait(20);assert.equal(requests.length,2);
    input.value='한글';input.fire('compositionend');assert.equal(menu.hidden,false);input.fire('keydown',{key:'Escape'});assert.equal(menu.hidden,true);
    input.value='https://youtu.be/12345678901';input.fire('input');assert.equal(menu.hidden,true);form.onsubmit({preventDefault(){}});assert.equal(submitted.at(-1),input.value);
    input.value='별빛';input.fire('focus');menu.children[0].onclick();assert.equal(submitted.at(-1),'별빛 음악');assert.equal(menu.hidden,true);
  }finally{globalThis.document=before;}
});
