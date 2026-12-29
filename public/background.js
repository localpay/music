// Native HTML audio + Media Session. No wake lock, silent keepalive, worker audio,
// concealed video or forced restart. OS controls remain authoritative.
import { SOURCES } from './sources.js';

export const isPageHidden = (doc=globalThis.document) => doc?.visibilityState==='hidden' || doc?.hidden===true;
export const isDirectAudio = t => Boolean(t && SOURCES[t.source]?.player==='audio');

// While locked, never start a YouTube iframe from the queue. The queue itself is
// untouched; only the next index is chosen. Repeat/shuffle semantics mirror the app.
export function nextBackgroundIndex(queue, index, {direction=1, auto=false, repeat='off', shuffle=false, canPlay=isDirectAudio, random=Math.random}={}) {
  const n=queue.length;
  if (!n) return -1;
  const allowed=t=>isDirectAudio(t)&&canPlay(t);
  if (auto && repeat==='one' && allowed(queue[index])) return index;
  const candidates=[];
  for(let k=1;k<n;k++){
    let i=index+k*(direction<0?-1:1);
    if (auto && repeat==='off' && !shuffle && (i<0 || i>=n)) break;
    i=(i+n)%n;
    if(allowed(queue[i])) candidates.push(i);
  }
  if(candidates.length) return candidates[shuffle?Math.min(candidates.length-1,Math.floor(random()*candidates.length)):0];
  return (!auto || repeat==='all') && allowed(queue[index]) ? index : -1;
}

const actions=['play','pause','stop','nexttrack','previoustrack','seekbackward','seekforward','seekto'];
function artwork(t) {
  const fallback=[{src:'/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/icon-512.png',sizes:'512x512',type:'image/png'}];
  try {
    const u=new URL(t.art);
    if(u.protocol==='https:' && !u.username && !u.password) return [{src:u.href},...fallback];
  } catch {}
  return fallback;
}
export function createMediaControls({session=globalThis.navigator?.mediaSession, Metadata=globalThis.MediaMetadata, on={}}={}) {
  let enabled=false, key='', lastState='', lastPosition='', lastAt=0;
  const optional=fn=>{try{fn();}catch{/* API support differs across browsers */}};
  const act=(name,fn)=>optional(()=>session.setActionHandler(name,fn));
  const call=(name,...args)=>{if(enabled)on[name]?.(...args);};
  function enable(){
    enabled=true;
    act('play',()=>call('play'));act('pause',()=>call('pause'));act('stop',()=>call('stop'));
    act('nexttrack',()=>call('next'));act('previoustrack',()=>call('previous'));
    const offset=d=>Number.isFinite(d?.seekOffset)&&d.seekOffset>0?d.seekOffset:15;
    act('seekbackward',d=>call('relativeSeek',-offset(d)));
    act('seekforward',d=>call('relativeSeek',offset(d)));
    act('seekto',d=>{if(Number.isFinite(d?.seekTime))call('seek',Math.max(0,d.seekTime));});
  }
  function clear(){
    if(!session||!enabled)return;
    enabled=false;key=lastState=lastPosition='';lastAt=0;
    for(const a of actions)act(a,null);
    optional(()=>{session.metadata=null;});optional(()=>{session.playbackState='none';});
    optional(()=>session.setPositionState());
  }
  function sync({track,active,playing,duration,position,rate=1,album='',force=false}={}){
    // The top-level session belongs solely to its native audio or existing Cast.
    // Never install background handlers for YouTube's iframe.
    if(!session)return;
    if(!active||!isDirectAudio(track)){clear();return;}
    if(!enabled)enable();
    const id=JSON.stringify([track.source,track.id,track.title,track.artist,track.art,album]);
    if(id!==key){
      key=id;force=true;lastPosition='';
      if(typeof Metadata==='function')optional(()=>{session.metadata=new Metadata({title:track.title||'웨이브룸',artist:track.artist||'',album:album||'웨이브룸',artwork:artwork(track)});});
    }
    const state=playing?'playing':'paused';
    if(state!==lastState){lastState=state;force=true;optional(()=>{session.playbackState=state;});}
    if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(position)){
      if(lastPosition!=='unknown'){lastPosition='unknown';optional(()=>session.setPositionState());}
      return;
    }
    const p=Math.max(0,Math.min(duration,position)), r=Number.isFinite(rate)&&rate>0?rate:1;
    const posKey=JSON.stringify([duration,p,r]), now=Date.now();
    if(force || (posKey!==lastPosition && now-lastAt>=1000)){
      lastAt=now;lastPosition=posKey;
      optional(()=>session.setPositionState({duration,position:p,playbackRate:r}));
    }
  }
  return {sync,clear,supported:Boolean(session),active:()=>enabled};
}

// Pass the event reason so the caller may opt in to an already authorized
// audio transition on visibilitychange only; pagehide/freeze never initiate it.
export function bindPlaybackLifecycle({doc=globalThis.document,win=globalThis.window,onHidden=()=>{},onVisible=()=>{},checkpoint=()=>{}}={}){
  const records=[];
  function add(target,event,fn){if(target?.addEventListener){target.addEventListener(event,fn);records.push([target,event,fn]);}}
  const hidden=reason=>{checkpoint();onHidden(reason);};
  const visible=()=>{if(!isPageHidden(doc))onVisible();};
  add(doc,'visibilitychange',()=>isPageHidden(doc)?hidden('visibilitychange'):visible());
  add(win,'pagehide',()=>hidden('pagehide'));
  add(doc,'freeze',checkpoint);
  add(win,'pageshow',visible);
  add(doc,'resume',visible);
  return ()=>{for(const [target,event,fn] of records)target.removeEventListener?.(event,fn);};
}
