// WaveRoom 검색창: ARIA combobox + 키보드/터치 선택 + 한글 IME + 네트워크 디바운스.
import { h, ic } from './ui.js';
import { buildSuggestions, canSuggestRemote, isLinkQuery, suggestionSources } from './suggestions.js';

const LABEL={recent:'최근 검색',title:'곡명',artist:'아티스트',keyword:'관련 검색어',query:'입력한 검색어'};
let nextId=0;
export function searchBox({value='',source='all',enabled=[],getLocal,request,submit,delay=650}) {
  const id='keyword-list-'+(++nextId);
  const input=h('input',{type:'search',enterKeyHint:'search',maxLength:300,value,placeholder:'곡, 아티스트, 팟캐스트',
    'aria-label':'검색어 또는 YouTube 링크','aria-autocomplete':'list','aria-haspopup':'listbox','aria-controls':id,'aria-expanded':'false',role:'combobox',autocomplete:'off'});
  const menu=h('div',{id,className:'keyword-menu',role:'listbox','aria-label':'추천 검색어',hidden:true});
  const status=h('span',{className:'keyword-a11y',role:'status','aria-live':'polite','aria-atomic':'true'});
  let list=[], active=-1, remote=[], composing=false, open=false, timer, blurTimer, controller, revision=0;
  const clear=()=>{clearTimeout(timer);controller?.abort();controller=null;revision++;};
  function close(){clear();open=false;active=-1;list=[];menu.hidden=true;menu.replaceChildren();input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');status.textContent='';}
  function select(i,scroll=false){
    active=i;
    menu.querySelectorAll('[role=option]').forEach((node,j)=>node.setAttribute('aria-selected',String(j===i)));
    if(i<0)input.removeAttribute('aria-activedescendant');
    else {
      input.setAttribute('aria-activedescendant',id+'-'+i);
      if(scroll)menu.children[i]?.scrollIntoView?.({block:'nearest'});
    }
  }
  function commit(text){
    if(composing)return;
    const q=String(text||'').trim();
    if(!q)return;
    input.value=q;close();input.blur();submit(q);
  }
  function draw(){
    if(!open||composing||!input.isConnected)return;
    const old=list[active]?.text;
    list=buildSuggestions(input.value,{...getLocal(),source,remote});
    active=old?list.findIndex(x=>x.text===old):-1;
    menu.replaceChildren(...list.map((x,i)=>h('div',{id:id+'-'+i,role:'option','aria-selected':String(i===active),
      className:'keyword-option',onmousedown:e=>e.preventDefault(),onclick:()=>commit(x.text),onmouseenter:()=>select(i)},
      ic('search'),h('span',{className:'keyword-text',textContent:x.text}),h('small',{textContent:LABEL[x.kind]||''}))));
    menu.hidden=!list.length;input.setAttribute('aria-expanded',String(list.length>0));
    if(active<0)input.removeAttribute('aria-activedescendant');else input.setAttribute('aria-activedescendant',id+'-'+active);
    status.textContent=list.length?'추천 검색어 '+list.length+'개':'';
  }
  function update(network=true){
    clear();remote=[];active=-1;
    if(composing||isLinkQuery(input.value)){close();return;}
    open=true;draw();
    const q=input.value.trim(), version=revision;
    if(!network||!canSuggestRemote(q)||!suggestionSources(source,enabled).length)return;
    timer=setTimeout(async()=>{
      if(!input.isConnected||!open||revision!==version)return;
      const c=new AbortController();controller=c;
      const timeout=setTimeout(()=>c.abort(),8500);
      try {
        const data=await request(q,source,c.signal);
        if(revision===version&&open&&input.isConnected&&!c.signal.aborted&&input.value.trim()===q){remote=Array.isArray(data)?data:[];draw();}
      } catch { /* 오프라인·할당량·서버 오류가 나도 로컬 추천은 유지 */ }
      finally{clearTimeout(timeout);if(controller===c)controller=null;}
    },delay);
  }
  input.addEventListener('focus',()=>{clearTimeout(blurTimer);update();});
  input.addEventListener('input',e=>{if(!composing&&!e.isComposing)update();});
  input.addEventListener('compositionstart',()=>{composing=true;close();});
  input.addEventListener('compositionend',()=>{composing=false;update();});
  input.addEventListener('blur',()=>{blurTimer=setTimeout(close,100);});
  input.addEventListener('keydown',e=>{
    if(composing||e.isComposing||e.keyCode===229)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      if(!open)update();
      if(!list.length)return;
      e.preventDefault();
      const n=list.length;
      select(active<0?(e.key==='ArrowDown'?0:n-1):(active+(e.key==='ArrowDown'?1:n-1))%n,true);
    } else if(e.key==='Enter'&&active>=0&&!menu.hidden){
      e.preventDefault();commit(list[active].text);
    } else if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();close();}
    else if(e.key==='Tab'){close();}
  });
  const form=h('form',{className:'find keyword-find',role:'search',onsubmit:e=>{
    e.preventDefault();if(!composing)commit(input.value);
  }},input,h('button',{type:'submit',textContent:'검색'}),menu,status);
  return form;
}
