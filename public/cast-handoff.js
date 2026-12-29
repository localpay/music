// Browser-to-browser transfer of a *public source reference*, never a media URL,
// authentication data or device ID. Receiving browser rechecks the official catalog.
import { castTrackStatus } from './cast-ui.js';
import { cleanTrack } from './track.js';
import { allowedFor } from './license.js';
import { castDescriptor } from './cast-policy.js';

export const HANDOFF_PREFIX='#/cast-handoff/';
export const HANDOFF_TTL=10*60*1000;
const IDS={
  audius:/^\w{1,20}$/,jamendo:/^\d{1,12}$/,openverse:/^[0-9a-f-]{36}$/i,
  archive:/^[\w.-]{1,100}~[a-z0-9]{1,8}$/,commons:/^\d{1,15}$/,freesound:/^\d{1,15}$/,podcast:/^\d{1,20}$/
};
const refValid=(source,id)=>Object.hasOwn(IDS,source)&&typeof id==='string'&&IDS[source].test(id);
const label=(s,n=100)=>typeof s==='string'?s.trim().slice(0,n):'';
const safePosition=(p,d=86400)=>Math.min(Number.isFinite(d)&&d>0?Math.min(d,86400):86400,Math.max(0,Number.isFinite(p)?p:0));
function showId(t){
  if(typeof t.showId==='string'&&/^\d{1,15}$/.test(t.showId))return t.showId;
  try{
    const u=new URL(t.link);
    if(u.protocol==='https:'&&['podcasts.apple.com','itunes.apple.com'].includes(u.hostname))
      return u.pathname.match(/\/id(\d{1,15})(?:\/|$)/)?.[1]||'';
  }catch{}
  return '';
}
export function encodeCastHandoff(track,{position=0,playing=false,use='personal',now=Date.now()}={}){
  if(!castTrackStatus(track,use).ok||!refValid(track.source,track.id))return null;
  const r={v:1,source:track.source,id:track.id,title:label(track.title),artist:label(track.artist),
    position:safePosition(position,Number(track.duration)),playing:playing===true,at:now,
    use:use==='commercial'?'commercial':'personal'};
  if(track.source==='podcast')r.showId=showId(track);
  const hash=HANDOFF_PREFIX+encodeURIComponent(JSON.stringify(r));
  return hash.length<=3800?hash:null;
}
export function decodeCastHandoff(hash,{now=Date.now()}={}){
  if(typeof hash!=='string'||!hash.startsWith(HANDOFF_PREFIX)||hash.length>3800)return null;
  try{
    const r=JSON.parse(decodeURIComponent(hash.slice(HANDOFF_PREFIX.length)));
    if(!r||r.v!==1||!refValid(r.source,r.id)||!Number.isFinite(r.at)||r.at>now+30000||now-r.at>HANDOFF_TTL||
        !Number.isFinite(r.position)||r.position<0||r.position>86400||typeof r.playing!=='boolean'||
        !['personal','commercial'].includes(r.use))return null;
    return {source:r.source,id:r.id,title:label(r.title),artist:label(r.artist),position:r.position,playing:r.playing,
      use:r.use,showId:r.source==='podcast'&&typeof r.showId==='string'&&/^\d{1,15}$/.test(r.showId)?r.showId:''};
  }catch{return null;}
}
// Only exact source/ID matches from the existing official catalog APIs.
// Neither a forged link nor a same-title candidate may supply the audio/rights.
export async function resolveCastHandoff(ref,{api,use='personal'}){
  if(!ref||!refValid(ref.source,ref.id))return null;
  const {source,id}=ref, policy=use==='commercial'||ref.use==='commercial'?'commercial':'personal';
  const query=(path,params)=>api(path+'?'+new URLSearchParams({...params,use:policy}));
  const find=rows=>{
    if(!Array.isArray(rows))return null;
    for(const raw of rows){
      if(raw?.source!==source||String(raw.id)!==id)continue;
      const t=cleanTrack(raw);
      if(t&&allowedFor(t,policy)&&castDescriptor(t)){
        if(source==='podcast'){const sid=showId(raw)||ref.showId;if(sid)t.showId=sid;}
        return {...t,position:safePosition(ref.position,t.duration)};
      }
    }
    return null;
  };
  if(['audius','jamendo'].includes(source))return find(await query('/api/refresh',{source,id}));
  if(source==='podcast'){
    if(ref.showId){
      const match=find(await query('/api/podcast',{id:ref.showId}));
      if(match)return match;
    }
    if(!ref.artist)return null;
    const shows=await query('/api/podcasts',{q:ref.artist});
    if(!Array.isArray(shows))return null;
    for(const show of shows.filter(s=>s?.title===ref.artist&&/^\d{1,15}$/.test(s.id)).slice(0,3)){
      const match=find(await query('/api/podcast',{id:show.id}));if(match)return match;
    }
    return null;
  }
  if(!ref.title)return null;
  return find(await query('/api/search',{source,q:ref.title}));
}
export function castHandoffUrl(origin,hash){
  try{
    const u=new URL(origin);
    if(u.protocol!=='https:'||u.username||u.password||u.port||!decodeCastHandoff(hash))return null;
    return u.origin+'/'+hash;
  }catch{return null;}
}
