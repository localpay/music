// Korean text commands, official-source metadata search, and Cast receiver preferences.
// Device selection is always performed by the Google Cast chooser on a real click.
import { parseCommand } from './commands.js';
import { SOURCES, uid } from './sources.js';
import { allowedFor } from './license.js';
import { castDescriptor } from './cast-policy.js';
import { alternativeQuery, lookupAlternatives } from './alternatives.js';

const plain=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const receiverName=s=>String(s||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const textOf=s=>String(s||'').normalize('NFKC').trim().replace(/[.?!,]+$/g,'').replace(/\s+/g,' ').slice(0,240);
export function receiverInfo(device) {
  if(!device)return null;
  const name=String(device.friendlyName||device.name||'').trim().slice(0,120);
  const label=String(device.label||'').trim().slice(0,256);
  return name?{name,label}:null;
}
export const validFavorite=device=>{const d=receiverInfo(device);return d?.label?d:null;};
export function sameReceiver(a,b){
  a=receiverInfo(a);b=receiverInfo(b);
  // A saved label must never fall back to a name match (two speakers may share a name).
  return Boolean(a&&b&&(b.label?a.label&&a.label===b.label:receiverName(a.name)===receiverName(b.name)));
}
export function resolveCastTarget(target,{favorite=null,recent=null,connected=null}={}){
  if(target?.kind==='favorite')return validFavorite(favorite)?{device:favorite,hint:favorite.name}: {missing:true,hint:'즐겨 쓰는 스피커를 먼저 연결하고 저장해 주세요.'};
  if(target?.kind==='recent')return recent?{device:recent,hint:recent.name}:{missing:true,hint:'아직 연결한 스피커가 없어요.'};
  if(target?.kind==='name'){
    const known=[favorite,recent,connected].find(x=>x&&receiverName(x.name)===receiverName(target.name));
    return {device:known||{name:target.name,label:''},hint:target.name};
  }
  // Generic speaker command reuses a connected session; otherwise prefer the saved speaker.
  const device=connected||validFavorite(favorite)||null;
  return {device,hint:device?.name||'Google Cast 스피커'};
}
export function parseVoiceCommand(raw,{favorite=null,recent=null,connected=null}={}){
  let text=textOf(raw).replace(/^(?:웨이브룸|wave\s*room)[, ]+/i,'');
  if(!text)return {type:'none'};
  if(/^(?:(?:이|현재|지금)\s*)?(?:스피커|캐스트|네스트\s*미니)(?:를|을)?\s*(?:즐겨찾기(?:에)?\s*)?(?:기억|저장|등록)(?:해\s*줘|해\s*주세요|해|줘|주세요)?$/i.test(text) ||
     /^(?:즐겨\s*쓰는|즐겨찾기)\s*스피커\s*(?:저장|등록)(?:해\s*줘|해|줘|주세요)?$/.test(text))return {type:'favoriteSave'};
  if(/^(?:즐겨\s*쓰는|즐겨찾기)\s*스피커\s*(?:삭제|해제|지워|잊어)(?:해\s*줘|해|줘|주세요)?$/.test(text))return {type:'favoriteClear'};
  if(/^(?:(?:네스트\s*미니|스피커|캐스트|chromecast)\s*)?(?:연결\s*해제|연결\s*끊어|캐스트\s*종료|전송\s*중지)(?:해\s*줘|해\s*주세요|해|줘|주세요)?$/i.test(text))return {type:'castDisconnect'};
  if(/(?:대체\s*음원|동일\s*곡|같은\s*(?:노래|곡)|허가된\s*음원)/.test(text)&&/(찾아|검색|탐색|보여)/.test(text))return {type:'alternative',castOnly:/스피커|캐스트|네스트|전송/.test(text)};
  let target=null;
  // Stored receiver names are literal, never interpreted as regular expressions.
  const names=[favorite,recent,connected].map(d=>d?.name).filter(Boolean).sort((a,b)=>b.length-a.length);
  const known=names.find(n=>new RegExp('^'+esc(n)+'\\s*(?:으로|로|에)(?=\\s|$)','i').test(text));
  if(known){text=text.replace(new RegExp('^'+esc(known)+'\\s*(?:으로|로|에)\\s*','i'),'');target={kind:'name',name:known};}
  else {
    const m=text.match(/^(즐겨\s*쓰는\s*스피커|즐겨찾기\s*스피커|최근\s*(?:연결한\s*)?스피커|네스트\s*미니|nest\s*mini|(?:구글\s*)?스피커|캐스트|chromecast|(?:[\p{L}\p{N}]+\s+){1,3}스피커)\s*(?:(?:으로|로|에)\s*|\s+|$)/iu);
    if(m){
      const n=m[1],compact=plain(n);text=text.slice(m[0].length).trim();
      target=/즐겨/.test(n)?{kind:'favorite'}:/최근/.test(n)?{kind:'recent'}:
        ['네스트미니','nestmini','스피커','구글스피커','캐스트','chromecast'].includes(compact)?{kind:'speaker'}:{kind:'name',name:n};
    }
  }
  // Also recognize natural suffix: "재즈를 네스트 미니로 틀어줘".
  if(!target){
    const m=text.match(/^(.*?)\s+(네스트\s*미니|nest\s*mini|즐겨찾기\s*스피커|즐겨\s*쓰는\s*스피커|스피커|캐스트)\s*(?:으로|로|에)\s*(틀어\s*줘|틀어\s*주세요|재생(?:해\s*줘|해\s*주세요)?|보내\s*줘|연결(?:해\s*줘)?)$/iu);
    if(m){target=/즐겨/.test(m[2])?{kind:'favorite'}:{kind:'speaker'};text=(m[1].replace(/(?:을|를)$/,'')+' '+m[3]).trim();}
  }
  if(target){
    if(!text||/^(?:(?:지금|현재|이)\s*(?:곡|노래|음악)(?:을|를)?\s*)?(?:연결|보내|전송|재생|틀어|음악\s*틀어)(?:해\s*줘|해\s*주세요|해|\s*줘|\s*주세요)?$/.test(text))
      return {type:'castPlay',target,play:!/(?:연결|전송|보내)/.test(text)};
    const base=parseCommand(text);
    if(base.type==='search')return {type:base.play?'castSearch':'search',query:base.query,play:base.play,target};
    if(base.type==='resume')return {type:'castPlay',target,play:true};
    if(base.type==='podcast')return {type:'castPodcast',query:base.query,target};
    if(base.type==='liked'||base.type==='daily')return {type:base.type==='liked'?'castLiked':'castDaily',target};
    if(['pause','next','prev','volumeUp','volumeDown','volume','mute','forward','back','shuffle','repeat'].includes(base.type))return {...base,target};
    return {type:'castPlay',target,play:false};
  }
  return parseCommand(text);
}

const score=(t,q)=>{
  const title=plain(t.title),artist=plain(t.artist),query=plain(q);
  if(!query)return 0;
  if(query===title || (artist&&(query===title+artist||query===artist+title)))return 100;
  if(query===artist)return 85;
  if(title.includes(query))return 65;
  if(query.includes(title)&&title.length>=3&&artist&&query.includes(artist))return 90;
  if((title+artist).includes(query)||(artist+title).includes(query))return 60;
  if(artist.includes(query))return 45;
  return 0;
};
export function rankVoiceTracks(tracks,q,{castOnly=false,use='personal',hasLocal=()=>true}={}){
  const seen=new Set();
  return tracks.filter(t=>{
    if(!t||!SOURCES[t.source]||!t.id||!t.title||!allowedFor(t,use)||(t.source==='local'&&!hasLocal(t.id))||(castOnly&&!castDescriptor(t)))return false;
    if(seen.has(uid(t)))return false;seen.add(uid(t));return true;
  }).sort((a,b)=>score(b,q)-score(a,q)||SOURCES[a.source].rank-SOURCES[b.source].rank);
}
export async function searchVoiceTracks(q,{sources=[],search,local=[],adFree=true,castOnly=false,use='personal',hasLocal=()=>true}={}){
  const query=textOf(q).slice(0,100);
  if(!query)return {tracks:[],checked:0,failed:0};
  const ids=[...new Set(sources)].filter(id=>SOURCES[id]?.player==='audio'&&!['local','podcast'].includes(id)).slice(0,6);
  const results=await Promise.allSettled(ids.map(id=>Promise.resolve().then(()=>search(id,query))));
  let tracks=rankVoiceTracks([...(castOnly?[]:local),...results.flatMap((r,i)=>r.status==='fulfilled'&&Array.isArray(r.value)?r.value.filter(t=>t?.source===ids[i]):[])],query,{castOnly,use,hasLocal});
  let checked=results.filter(r=>r.status==='fulfilled').length,failed=results.length-checked;
  // Respect the app's ad-free preference; never search or send YouTube for Cast.
  if(!tracks.length&&!adFree&&!castOnly){
    try{const r=await search('youtube',query);checked++;tracks=rankVoiceTracks(Array.isArray(r)?r.filter(t=>t?.source==='youtube'):[],query,{use,hasLocal});}catch{failed++;}
  }
  return {tracks:tracks.slice(0,50),checked,failed};
}
export async function findLicensedAlternative(original,sources,search,use,{castOnly=false}={}){
  if(!alternativeQuery(original))return {matches:[],checked:0,failed:0,insufficient:true};
  const r=await lookupAlternatives(original,sources,search,use);
  return {...r,matches:castOnly?r.matches.filter(t=>castDescriptor(t)&&allowedFor(t,use)):r.matches,castOnly};
}

// Only final recognition is executable; partial results are purely a preview.
export function recognitionText(results){
  let final='',preview='';
  for(const r of Array.from(results||[])){
    const part=String(r[0]?.transcript||'').trim();
    if(part)preview+=(preview?' ':'')+part;
    if(part&&r.isFinal)final+=(final?' ':'')+part;
  }
  return {final:final.slice(0,160),preview:preview.slice(0,160)};
}
