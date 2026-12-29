import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browserInfo, castTrackStatus, castControls, castRequestError, chromeIntent } from '../public/cast-ui.js';
import { createCastSender } from '../public/cast-sender.js';
import { audiusStream } from '../public/track.js';
const a={source:'audius',id:'Ab12',title:'Test audio',stream:audiusStream('Ab12')};
const yt={source:'youtube',id:'12345678901',title:'Fixture video',stream:a.stream};
const local={source:'local',id:'one',stream:'blob:https://test/one'};
const bad={source:'podcast',id:'1',stream:'https://unknown.example/podcast.mp3'};
const S=(phase,extra={})=>({phase,reason:'SDK '+phase,connected:phase==='connected',...extra});
test('Cast v5.5: Samsung Internet vs Chrome vs embedded browser & iOS detection (informational only)',()=>{
  const samsung='Mozilla/5.0 (Linux; Android 15; SM-S938N) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 SamsungBrowser/28.0';
  assert.equal(browserInfo({userAgent:samsung}).name,'삼성 인터넷');
  assert.equal(browserInfo({userAgent:samsung}).chrome,false);
  assert.equal(browserInfo({userAgent:samsung.replace(' SamsungBrowser/28.0','')},true).chrome,true);
  assert.equal(browserInfo({userAgent:'Mozilla/5.0 (Linux; Android 15; wv) Version/4.0 Chrome/131.0'}).webview,true);
  assert.equal(browserInfo({userAgent:'iPhone CriOS/131'}).ios,true);
});
test('Cast v5.5: media and SDK are independent; YouTube/local/unknown podcast cannot actually transmit',()=>{
  assert.equal(castTrackStatus(a).ok,true);
  assert.equal(castTrackStatus({source:'podcast',stream:'https://traffic.libsyn.com/episode.mp3'}).ok,true);
  assert.equal(castTrackStatus(yt).code,'youtube');
  assert.equal(castTrackStatus(local).code,'local');
  assert.equal(castTrackStatus(bad).code,'podcast');
  assert.equal(castTrackStatus({...a,stream:'https://evil.example/one.mp3'}).ok,false);
  assert.equal(castTrackStatus(a,'commercial').code,'license');
  for(const t of [yt,local,bad,null]){const c=castControls(S('ready'),t);assert.equal(c.action,'help');assert.equal(c.canChoose,false);}
});
test('Cast v5.5: ready only grants direct connect while every blocked state offers help',()=>{
  assert.equal(castControls(S('ready'),a).action,'connect');
  assert.equal(castControls(S('ready'),a,{room:true}).action,'help');
  for(const phase of ['loading','unsupported','no-devices']){
    const c=castControls(S(phase),a);assert.equal(c.action,'help');assert.equal(c.canChoose,phase==='no-devices');
  }
});
test('Cast v5.5: existing session can disconnect regardless of current media',()=>{
  for(const t of [a,yt,local,bad,null])assert.equal(castControls(S('connected'),t).action,'disconnect');
  assert.equal(castControls(S('connected'),a,{leaving:true}).action,'busy');
  assert.equal(castControls(S('connecting'),a).action,'busy');
  assert.equal(castControls(S('connected'),a,{rejected:true}).state,'help');
});
test('Cast v5.5: official request errors, no misleading success or cancellation error',()=>{
  assert.match(castRequestError('receiver_unavailable'),/스피커를 찾지 못/);
  assert.match(castRequestError({code:'TIMEOUT'}),/초과/);
  assert.match(castRequestError('extension_missing'),/Chrome/);
  assert.equal(castRequestError('cancel'),'');
  assert.match(castRequestError('other'),/완료하지 못/);
});
test('Cast v5.5: explicit Android Chrome handoff only carries HTTPS origin',()=>{
  const link=chromeIntent('https://music.example/secret?q=a#private');
  assert.match(link,/^intent:\/\/music\.example\/#Intent;scheme=https;package=com\.android\.chrome;/);
  assert.doesNotMatch(link,/secret|private|q=a/);
  assert.equal(chromeIntent('http://music.example'),null);
  assert.equal(chromeIntent('https://user:pw@music.example'),null);
});
function mock(){
  let state='NO_DEVICES_AVAILABLE',calls=0;
  const scripts=[], listeners={};
  const ctx={getCastState:()=>state,getCurrentSession:()=>null,setOptions(){},addEventListener(k,v){listeners[k]=v;},async requestSession(){calls++;throw 'receiver_unavailable';}};
  const fw={CastContext:{getInstance:()=>ctx},CastState:{NO_DEVICES_AVAILABLE:'NO_DEVICES_AVAILABLE',NOT_CONNECTED:'NOT_CONNECTED',CONNECTING:'CONNECTING',CONNECTED:'CONNECTED'},CastContextEventType:{CAST_STATE_CHANGED:'CAST_STATE_CHANGED',SESSION_STATE_CHANGED:'SESSION_STATE_CHANGED'},RemotePlayerEventType:{},RemotePlayer:class{},RemotePlayerController:class{}};
  const win={isSecureContext:true,navigator:{userAgent:'Chrome'}};
  const doc={createElement:()=>({remove(){this.removed=true;}}),head:{append(s){scripts.push(s);}}};
  return {win,doc,scripts,ctx,get calls(){return calls;},setState(v,notify=true){state=v;if(notify)listeners.CAST_STATE_CHANGED?.();},ready(){win.cast={framework:fw};win.chrome={cast:{isAvailable:true,media:{},AutoJoinPolicy:{TAB_AND_ORIGIN_SCOPED:'TAB_AND_ORIGIN_SCOPED'}}};win.__onGCastApiAvailable(true);}};
}
test('Cast v5.5: missed device detection updates automatically and on focus recheck',async()=>{
  const f=mock(), sender=createCastSender(f);sender.init();f.ready();
  assert.equal(sender.status().phase,'no-devices');assert.equal(sender.status().sdkReady,true);
  assert.equal(await sender.request(),false);assert.equal(f.calls,0);
  assert.equal(await sender.request({allowNoDevices:true}),false);assert.equal(f.calls,1);
  assert.match(sender.status().requestError,/찾지 못/);
  f.setState('NOT_CONNECTED',false);
  assert.equal(sender.refresh().phase,'ready');
  f.setState('NO_DEVICES_AVAILABLE');
  assert.equal(sender.status().phase,'no-devices');
  assert.equal(f.scripts.length,1);
});
test('Cast v5.5: network/script failure can be retried and late callbacks do not replace newer attempt',()=>{
  const f=mock(), sender=createCastSender(f);sender.init();
  const old=f.win.__onGCastApiAvailable;
  f.scripts[0].onerror();assert.equal(sender.status().sdkFailure,'sdk-load');
  sender.refresh({retry:true});assert.equal(f.scripts.length,2);assert.equal(f.scripts[0].removed,true);
  old(false);assert.equal(sender.status().phase,'loading');
  f.ready();assert.equal(sender.status().phase,'no-devices');assert.equal(sender.status().sdkFailure,'');
  sender.init();sender.refresh({retry:true});assert.equal(f.scripts.length,2);
});
test('Cast v5.5: unsupported SDK can recover when browser API arrives later',()=>{
  const f=mock(), sender=createCastSender(f);sender.init();
  f.win.__onGCastApiAvailable(false);
  assert.equal(sender.status().sdkFailure,'sdk-unavailable');assert.equal(sender.status().sdkReady,false);
  sender.refresh({retry:true});assert.equal(f.scripts.length,1);
  f.ready();assert.equal(sender.status().sdkReady,true);
});
test('Cast v5.5: HTML icons not disabled; diagnostic click and cache-busted module included',()=>{
  const html=readFileSync('public/index.html','utf8'),app=readFileSync('public/app.js','utf8'),sw=readFileSync('public/sw.js','utf8');
  for(const id of ['mini-cast','t-cast']){const tag=html.match(new RegExp('<button id="'+id+'"[^>]*>'))[0]; assert.doesNotMatch(tag,/\bdisabled\b/);}
  assert.match(app,/b\.disabled=false;b\.dataset\.castState/);
  assert.match(app,/Google Chrome에서 열기/);
  assert.match(app,/전송 가능한 공개 오디오 찾기/);
  assert.match(sw,/sorichang-shell-v17/);
  assert.match(sw,/'\/cast-ui.js'/);
});
