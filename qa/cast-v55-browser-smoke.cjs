// Optional headless UI regression test. Requires Playwright + Chromium installed
// outside the app; no additional application dependency, live API or Cast device.
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../public');
const ORIGIN='https://waveroom.fixture.invalid';
const a={source:'audius',id:'Ab12',title:'Fixture piano audio',artist:'Fixture artist',duration:120,stream:'https://api.audius.co/v1/tracks/Ab12/stream?app_name=sorichang',license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/'};
const yt={source:'youtube',id:'12345678901',title:'Fixture official video',artist:'Fixture channel',duration:120};
const sdk=`
(()=>{let state='NO_DEVICES_AVAILABLE', session=null, listeners={}, loads=[], media=null, chooserCount=0,endCount=0,holdEnd=false;
const keys=x=>Object.fromEntries(x.split(' ').map(k=>[k,k]));
const s={getCastDevice:()=>({friendlyName:'Fixture Nest Mini',label:'fixture'}),getMediaSession:()=>media,async loadMedia(r){loads.push(r);media={media:r.media,playerState:r.autoplay?'PLAYING':'PAUSED',getEstimatedTime:()=>r.currentTime,addUpdateListener(){},removeUpdateListener(){}};}};
const ctx={getCastState:()=>state,getCurrentSession:()=>session,setOptions(){},addEventListener(k,fn){listeners[k]=fn;},async requestSession(){chooserCount++;if(state==='NO_DEVICES_AVAILABLE')throw 'receiver_unavailable';session=s;state='CONNECTED';listeners.SESSION_STATE_CHANGED({sessionState:'SESSION_STARTED',session});},endCurrentSession(){endCount++;if(!holdEnd)finishEnd();}};
function finishEnd(){session=null;state='NOT_CONNECTED';listeners.SESSION_STATE_CHANGED({sessionState:'SESSION_ENDED'});}
window.cast={framework:{CastContext:{getInstance:()=>ctx},CastState:keys('NO_DEVICES_AVAILABLE NOT_CONNECTED CONNECTING CONNECTED'),CastContextEventType:keys('CAST_STATE_CHANGED SESSION_STATE_CHANGED'),SessionState:keys('SESSION_STARTED SESSION_RESUMED SESSION_ENDED SESSION_STARTING SESSION_START_FAILED SESSION_RESUME_FAILED'),RemotePlayerEventType:{},RemotePlayer:class {constructor(){this.volumeLevel=.8;}},RemotePlayerController:class{}}};
window.chrome=window.chrome||{};window.chrome.cast={isAvailable:true,AutoJoinPolicy:{TAB_AND_ORIGIN_SCOPED:'TAB_AND_ORIGIN_SCOPED'},Image:class{},media:{MediaInfo:class{constructor(contentId,contentType){Object.assign(this,{contentId,contentType});}},MusicTrackMediaMetadata:class{},LoadRequest:class{constructor(media){this.media=media;}},StreamType:{BUFFERED:'BUFFERED'},PlayerState:keys('PLAYING PAUSED BUFFERING IDLE'),IdleReason:keys('FINISHED CANCELLED INTERRUPTED ERROR')}};
window.fixtureCast={found(){state='NOT_CONNECTED';listeners.CAST_STATE_CHANGED();},loads:()=>loads,chooserCount:()=>chooserCount,holdEnd(){holdEnd=true;},endCount:()=>endCount,finishEnd};window.__onGCastApiAvailable(true);
})();`;
function type(file){return ({'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'})[path.extname(file)]||'application/octet-stream';}
async function open(browser,track,unsupported){
  const c=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block',userAgent:unsupported?'Mozilla/5.0 (Linux; Android 15; SM-S938N) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 SamsungBrowser/28.0':'Mozilla/5.0 (Linux; Android 15; SM-S938N) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'});
  await c.addInitScript(({track})=>{localStorage.setItem('version','2');localStorage.setItem('session',JSON.stringify({queue:[track],index:0,ctx:'Fixture'}));localStorage.setItem('sources',JSON.stringify(['audius']));localStorage.setItem('adFree','false');},{track});
  await c.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.hostname==='www.gstatic.com'&&u.pathname.includes('cast_sender.js'))return r.fulfill({contentType:'text/javascript',body:unsupported?'window.__onGCastApiAvailable(false);':sdk});
    if(u.origin!==ORIGIN)return r.abort();
    if(u.pathname.startsWith('/api/'))return r.fulfill({contentType:'application/json',body:JSON.stringify(u.pathname==='/api/sources'?['audius']:(u.pathname==='/api/search'||u.pathname==='/api/refresh')&&u.searchParams.get('source')==='audius'?{tracks:[a]}:[])});
    const f=path.join(root,u.pathname==='/'?'index.html':u.pathname);
    if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});
    return r.fulfill({contentType:type(f),body:fs.readFileSync(f)});
  });
  const p=await c.newPage();const errors=[];p.on('pageerror',e=>errors.push(String(e)));
  await p.goto(ORIGIN+'/#/search/all/piano');
  await p.locator('#mini-cast').waitFor({state:'visible'});
  await p.waitForFunction(()=>document.getElementById('mini-cast').dataset.castState==='help');
  return {c,p,errors};
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  try{
    let {c,p,errors}=await open(browser,yt,true);
    assert.equal(await p.locator('#mini-cast').isEnabled(),true);
    await p.locator('#mini-cast').click();
    await p.getByRole('heading',{name:'Nest Mini · 스피커 연결'}).waitFor();
    await p.getByText('브라우저: 삼성 인터넷',{exact:true}).waitFor();
    assert.match(await p.locator('.cast-diag-card').innerText(),/현재 곡은 YouTube 공식 영상/);
    assert.match(await p.getByRole('link',{name:'Google Chrome에서 열기'}).getAttribute('href'),/^intent:\/\/waveroom\.fixture\.invalid\//);
    // v5.6: inspect the real text box relative to its action rectangle.
    // The Chrome anchor previously had display:block with a fixed height.
    const buttons=await p.locator('.cast-diagnostic .btn:not([hidden])').evaluateAll(els=>els.map(el=>{
      const style=getComputedStyle(el), rect=el.getBoundingClientRect(), range=document.createRange();
      range.selectNodeContents(el);const text=range.getBoundingClientRect();
      return {label:el.textContent,display:style.display,align:style.alignItems,justify:style.justifyContent,
        delta:Math.abs((text.top+text.bottom-rect.top-rect.bottom)/2),height:rect.height,decoration:style.textDecorationLine};
    }));
    assert.ok(buttons.length>=3);
    for(const b of buttons){assert.equal(b.display,'flex',b.label);assert.equal(b.align,'center',b.label);assert.equal(b.justify,'center',b.label);assert.ok(b.delta<=3,b.label+' '+b.delta);assert.ok(b.height>=52,b.label);}
    assert.equal(buttons.find(b=>b.label==='Google Chrome에서 열기').decoration,'none');

    assert.equal(await p.getByRole('button',{name:'Google Cast 기기 선택',exact:true}).count(),0);
    // Alternative search is explicitly selected, never implicitly played.
    await p.getByRole('button',{name:'전송 가능한 공개 오디오 찾기'}).click();
    await p.getByRole('heading',{name:'Cast 가능한 공개 오디오'}).waitFor();
    assert.match(await p.locator('#dlg').innerText(),/Fixture piano audio/);
    assert.equal(await p.locator('#mini-title').innerText(),yt.title);
    assert.deepEqual(errors,[]);
    await c.close();
    console.log('PASS Samsung UA + official video: clickable icon, true media/browser diagnosis, Chrome handoff, manual public-audio candidate');
    ({c,p,errors}=await open(browser,a,false));
    await p.locator('#mini-cast').click();
    await p.getByRole('button',{name:'Google Cast 기기 선택 다시 시도',exact:true}).click();
    await p.getByText(/전송 가능한 스피커를 찾지 못했어요/).waitFor();
    assert.equal(await p.evaluate(()=>window.fixtureCast.chooserCount()),1);
    assert.equal(await p.evaluate(()=>window.fixtureCast.loads().length),0);
    await p.evaluate(()=>window.fixtureCast.found());
    await p.getByRole('button',{name:'Google Cast 기기 선택',exact:true}).waitFor();
    await p.getByRole('button',{name:'Google Cast 기기 선택',exact:true}).click();
    await p.waitForFunction(()=>window.fixtureCast.loads().length===1);
    assert.equal(await p.locator('#mini-cast').getAttribute('aria-pressed'),'true');
    assert.equal(await p.evaluate(()=>window.fixtureCast.loads()[0].media.contentId),a.stream);
    await p.evaluate(()=>window.fixtureCast.holdEnd());
    await p.locator('#mini-cast').click();
    await p.waitForFunction(()=>document.getElementById('mini-cast').getAttribute('aria-busy')==='true');
    assert.equal(await p.locator('#mini-artist').innerText(),'휴대폰으로 가져오는 중…');
    await p.locator('#mini-cast').click();
    assert.equal(await p.evaluate(()=>window.fixtureCast.endCount()),1);
    assert.equal(await p.evaluate(()=>window.fixtureCast.chooserCount()),2);
    await p.evaluate(()=>window.fixtureCast.finishEnd());
    await p.waitForFunction(()=>document.getElementById('mini-cast').dataset.castState==='ready');
    assert.equal(await p.locator('#mini-cast').getAttribute('aria-pressed'),'false');
    assert.equal(await p.locator('#mini-cast').getAttribute('aria-busy'),'false');
    assert.deepEqual(errors,[]);
    await c.close();
    console.log('PASS Chrome UA + direct audio: missing device retry, live readiness, CAF load mock, disconnect');
    // v5.8: simulate a Samsung/PWA -> Chrome user-initiated handoff. Cancel the
    // OS intent in the test only; use its HTTPS fragment in a second context.
    ({c,p,errors}=await open(browser,a,true));
    await p.locator('#mini-cast').click();
    const openChrome=p.getByRole('link',{name:'Chrome에서 현재 곡 이어 듣기'});
    await openChrome.waitFor();
    await openChrome.evaluate(el=>el.addEventListener('click',e=>e.preventDefault(),{once:true}));
    await openChrome.click();
    const intentUrl=await openChrome.getAttribute('href');
    const hash=intentUrl.slice(intentUrl.indexOf('#/cast-handoff/'),intentUrl.lastIndexOf('#Intent;'));
    assert.ok(hash.startsWith('#/cast-handoff/'));
    assert.match(intentUrl,/package=com.android.chrome/);
    assert.deepEqual(errors,[]);await c.close();
    ({c,p,errors}=await open(browser,a,false));
    await p.goto(ORIGIN+'/'+hash);
    await p.getByRole('heading',{name:'현재 곡 이어 듣기'}).waitFor();
    await p.getByRole('button',{name:'Nest Mini에 연결'}).waitFor();
    assert.equal(await p.evaluate(()=>window.fixtureCast.chooserCount()),0);
    assert.ok(!(await p.evaluate(()=>location.hash)).includes('cast-handoff'));
    await p.evaluate(()=>window.fixtureCast.found());
    await p.getByRole('button',{name:'Nest Mini에 연결'}).click();
    await p.waitForFunction(()=>window.fixtureCast.loads().length===1);
    assert.equal(await p.evaluate(()=>window.fixtureCast.loads()[0].media.contentId),a.stream);
    assert.deepEqual(errors,[]);await c.close();
    console.log('PASS Samsung UA to Chrome: exact public reference, no auto-cast, explicit chooser');
    console.log('3/3 browser scenarios passed (no real speaker or external audio).');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
