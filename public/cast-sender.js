import { buildLoadRequest, castDescriptor } from './cast-policy.js';
import { castRequestError } from './cast-ui.js';
export const CAST_SDK = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
export const RECEIVER_ID = 'CC1AD845';
const noop = () => {};
export function createCastSender({win=globalThis.window, doc=globalThis.document, on={}, endTimeoutMs=8000, endPollMs=250}={}) {
  const emit=(name,...args)=>(on[name]||noop)(...args);
  let fw, api, context, remote, controller, session, media, mediaListener;
  let phase='loading', name='', device=null, reason='Cast 지원 여부를 확인 중이에요.', track=null, last={position:0,playing:false};
  let loading=false, generation=0, chain=Promise.resolve(), ending=null, loadIntent=null, started=false, ended=false;
  let timer, endTimer, script, sdkFailure='', requestError='', requestInFlight=false, attempt=0;
  const status=()=>({phase,name,reason,connected:!!session,ending:!!ending,device:device?{...device}:null,sdkReady:!!context,sdkFailure,requestError});
  function display(p,r='') { phase=p; reason=r; emit('availability',status()); }
  function availability() {
    if (!context) return;
    if(ending && reconcileEnding())return;
    let state;
    try{state=context.getCastState();}catch{return display('unsupported','Cast 상태를 확인하지 못했어요. 새로고침해 주세요.');}
    // Some mobile/standalone runtimes resume from the background after missing
    // the session event. Reconcile only official CAF state, never UA sniffing.
    if(!ending){
      try{
        const actual=context.getCurrentSession(),st=fw.SessionState||{},ss=context.getSessionState?.();
        const closed=(st.NO_SESSION&&ss===st.NO_SESSION)||(st.SESSION_ENDED&&ss===st.SESSION_ENDED);
        const live=state===fw.CastState.CONNECTED||(st.SESSION_STARTED&&ss===st.SESSION_STARTED)||(st.SESSION_RESUMED&&ss===st.SESSION_RESUMED);
        if(session&&!actual&&(closed||state===fw.CastState.NOT_CONNECTED||state===fw.CastState.NO_DEVICES_AVAILABLE)){
          disconnected();return;
        }
        if(!session&&actual&&live&&!closed){connect(actual,!requestInFlight);return;}
      }catch{/* wait for CAF event; do not invent connection status */}
    }
    if (ending) display('connected','휴대폰으로 가져오는 중…');
    else if (session) display('connected', name+' 연결됨');
    else if(requestInFlight || state===fw.CastState.CONNECTING || state===fw.CastState.CONNECTED) display('connecting','스피커 연결 중…');
    else if (state===fw.CastState.NO_DEVICES_AVAILABLE) display('no-devices','같은 Wi-Fi에서 Cast 기기를 아직 찾지 못했어요.');
    else if(state===fw.CastState.NOT_CONNECTED) {if(phase==='no-devices')requestError='';display('ready','Cast 기기를 선택할 수 있어요.');}
    else display('loading','Cast 기기 상태를 확인 중이에요.');
  }
  const sdkAvailable=()=>Boolean(win?.cast?.framework && win?.chrome?.cast?.isAvailable);
  function unsupported(code,message){sdkFailure=code;display('unsupported',message);}
  function ready(ok) {
    clearTimeout(timer);
    if(context)return;
    if(!ok||!win?.cast?.framework||!win?.chrome?.cast){
      return unsupported('sdk-unavailable','현재 브라우저에서 Google Cast SDK를 사용할 수 없어요. Chrome에서 열어 보세요.');
    }
    try {
      fw=win.cast.framework; api=win.chrome.cast;
      const ctx=fw.CastContext.getInstance();
      remote=new fw.RemotePlayer(); controller=new fw.RemotePlayerController(remote);
      // Finish options before publishing context, so a failed init cannot appear ready.
      ctx.setOptions({receiverApplicationId:api.media.DEFAULT_MEDIA_RECEIVER_APP_ID||RECEIVER_ID,autoJoinPolicy:api.AutoJoinPolicy.TAB_AND_ORIGIN_SCOPED});
      context=ctx;
      context.addEventListener(fw.CastContextEventType.CAST_STATE_CHANGED,availability);
      context.addEventListener(fw.CastContextEventType.SESSION_STATE_CHANGED,sessionEvent);
      for (const key of ['IS_PAUSED_CHANGED','PLAYER_STATE_CHANGED','IS_MEDIA_LOADED_CHANGED','MEDIA_INFO_CHANGED','CURRENT_TIME_CHANGED','DURATION_CHANGED','CAN_SEEK_CHANGED','IS_CONNECTED_CHANGED','VOLUME_LEVEL_CHANGED','IS_MUTED_CHANGED']) {
        if (fw.RemotePlayerEventType[key]) controller.addEventListener(fw.RemotePlayerEventType[key],()=>remoteEvent(key));
      }
      sdkFailure='';requestError='';
      availability();
      if(context.getCurrentSession())connect(context.getCurrentSession(),true);
    } catch {
      context?.removeEventListener?.(fw.CastContextEventType.CAST_STATE_CHANGED,availability);
      context?.removeEventListener?.(fw.CastContextEventType.SESSION_STATE_CHANGED,sessionEvent);
      context=null;
      unsupported('sdk-init','Cast SDK를 초기화하지 못했어요. Chrome과 네트워크 설정을 확인해 주세요.');
    }
  }
  function init() {
    if (started) return;
    started=true;
    if (!win?.isSecureContext) return unsupported('insecure','HTTPS로 접속해야 Cast를 사용할 수 있어요.');
    const nav=win.navigator||{};
    if (/iPhone|iPad|iPod/.test(nav.userAgent||'') || (nav.platform==='MacIntel' && nav.maxTouchPoints>1)) return unsupported('ios','iOS/iPadOS 웹 브라우저는 Google Cast Web Sender를 지원하지 않아요.');
    const id=++attempt;
    sdkFailure='';requestError='';
    win.__onGCastApiAvailable=ok=>{if(attempt===id)ready(ok);};
    if(sdkAvailable())return ready(true);
    display('loading','Google Cast SDK를 불러오는 중이에요.');
    script=doc.createElement('script');
    script.src=CAST_SDK; script.async=true;
    script.onerror=()=>{if(attempt===id&&!context){clearTimeout(timer);unsupported('sdk-load','Google Cast SDK를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');}};
    timer=setTimeout(()=>{if(attempt===id&&!context){if(sdkAvailable())ready(true);else unsupported('sdk-timeout','Google Cast SDK 응답이 지연됐어요. Chrome 및 네트워크를 확인해 주세요.');}},12000);
    doc.head.append(script);
  }
  // Refresh on return to screen and on an explicit diagnostic click. Never start
  // a Cast session or scan the local network ourselves.
  function refresh({retry=false}={}){
    if(context){availability();return status();}
    if(['insecure','ios'].includes(sdkFailure))return status();
    if(sdkAvailable()){ready(true);return status();}
    if(!started){init();return status();}
    if(retry&&phase==='unsupported'&&['sdk-load','sdk-timeout'].includes(sdkFailure)){
      clearTimeout(timer);script?.remove?.();started=false;init();
    }
    return status();
  }
  function connect(s,resumed=false) {
    if (!s || session===s) return;
    clearTimeout(endTimer);session=s; ending=null; requestError=''; const receiver=s.getCastDevice();
    name=String(receiver?.friendlyName||'Cast 스피커');try{name=decodeURIComponent(name);}catch{}name=name.slice(0,120);
    device={name,label:String(receiver?.label||'').slice(0,256)};
    display('connected',name+' 연결됨');
    emit('connected',{resumed});
    emit('volume',Math.round((remote.volumeLevel??0.8)*100),Boolean(remote.isMuted));
  }
  function sessionEvent(e) {
    const st=fw.SessionState;
    if (e.sessionState===st.SESSION_STARTED || e.sessionState===st.SESSION_RESUMED) connect(e.session||context.getCurrentSession(),e.sessionState===st.SESSION_RESUMED);
    else if (e.sessionState===st.SESSION_ENDED) {
      if(e.session && session && e.session!==session)return;
      // Ignore an unscoped late end notification after a new live session.
      if(!e.session && !ending && session && context.getCurrentSession()===session &&
         [st.SESSION_STARTED,st.SESSION_RESUMED].filter(Boolean).includes(context.getSessionState?.()))return;
      disconnected();
    }
    else if (e.sessionState===st.SESSION_START_FAILED || e.sessionState===st.SESSION_RESUME_FAILED) { availability(); emit('error','스피커에 연결하지 못했어요.'); }
    else if (e.sessionState===st.SESSION_STARTING) display('connecting','스피커 연결 중…');
  }
  function detachMedia() {
    if (media && mediaListener) media.removeUpdateListener?.(mediaListener);
    media=null; mediaListener=null;
  }
  function snapshot() {
    let pos, playing=last.playing;
    if(!loading&&!ended&&media){
      try{pos=media.getEstimatedTime?.();}catch{}
      if(media.playerState===api.media.PlayerState.PAUSED||media.playerState===api.media.PlayerState.IDLE)playing=false;
      else if(media.playerState===api.media.PlayerState.PLAYING)playing=true;
    }
    return {position:Number.isFinite(pos)?Math.max(0,pos):last.position,playing,track};
  }
  // Reconcile missed SESSION_ENDED events against the official CAF session state.
  // Do not start the phone while CAF still reports an in-progress disconnect.
  function reconcileEnding(){
    if(!ending||!session)return false;
    try{
      const st=fw.SessionState, sdkState=context.getSessionState?.();
      if(st.SESSION_ENDING && sdkState===st.SESSION_ENDING)return false;
      const current=context.getCurrentSession();
      if(!current || (st.SESSION_ENDED && sdkState===st.SESSION_ENDED) ||
         (st.NO_SESSION && sdkState===st.NO_SESSION)){
        disconnected();return true;
      }
    }catch{}
    return false;
  }
  function failEnding(intent){
    if(ending!==intent)return;
    clearTimeout(endTimer);ending=null;
    // Resume status updates without falsely claiming a handoff or stopping playback.
    try{
      if(loading && track && !intent.suppress){load(track,last.position,last.playing);}
      else if(track && !intent.suppress){const m=session?.getMediaSession();if(match(m)){bind(m);sync(m);}}
    }catch{}
    availability();
    emit('disconnectFailed','스피커 연결 해제를 확인하지 못했어요. Cast 버튼을 다시 눌러 주세요.');
  }
  function watchEnding(intent){
    if(ending!==intent||reconcileEnding())return;
    if(Date.now()>=intent.deadline){failEnding(intent);return;}
    endTimer=setTimeout(()=>watchEnding(intent),endPollMs);
  }
  function disconnected() {
    if (!session) {availability(); return;}
    const old=ending?.snapshot||snapshot(), explicit=!!ending?.stop, suppress=!!ending?.suppress;
    clearTimeout(endTimer);generation++; detachMedia(); session=null; track=null; loadIntent=null; loading=false; ended=false; ending=null; name=''; device=null;
    availability();
    emit('disconnected',old,explicit,suppress);
  }
  function match(m,t=track) {
    return !!(m && t && m.media?.contentId===castDescriptor(t)?.url && m.media?.customData?.app==='waveroom' && m.media.customData.key===t.source+':'+t.id);
  }
  function bind(m) {
    if (!m || media===m || !match(m)) return;
    detachMedia(); media=m; ended=false;
    const token=generation;
    mediaListener=alive=>{
      if (token!==generation || m!==media || !track || ending || loading) return;
      // FINISHED만 큐 진행. 음성 Stop(CANCELLED/INTERRUPTED)은 다음 곡을 시작하지 않는다.
      if (!alive || m.playerState===api.media.PlayerState.IDLE) settle(m);
      else sync(m);
    };
    m.addUpdateListener?.(mediaListener);
  }
  function settle(m) {
    if (!track || ended || ending || loading) return;
    ended=true;
    const finished=m.idleReason===api.media.IdleReason.FINISHED;
    last={position:finished?(Number(m.media?.duration)||last.position):last.position,playing:false};
    emit('state',false,false);
    if (finished) emit('ended');
    else if (m.idleReason===api.media.IdleReason.ERROR) emit('error','스피커에서 음원을 재생하지 못했어요. 형식 또는 제공처의 재생 제한을 확인해 주세요.');
    else emit('stopped');
  }
  function sync(m=media) {
    if (!session || !track || !m || loading || ending || ended) return;
    const ps=m.playerState;
    if (ps===api.media.PlayerState.IDLE) { if (m.idleReason) settle(m); return; }
    const pos=m.getEstimatedTime?.()??remote.currentTime;
    const playing=ps===api.media.PlayerState.PLAYING || (!ps && !remote.isPaused);
    const buffering=ps===api.media.PlayerState.BUFFERING;
    last={position:Number.isFinite(pos)?pos:last.position,playing:buffering?last.playing:playing};
    emit('state',last.playing,buffering);
  }
  function remoteEvent(key) {
    if(ending){if(key==='IS_CONNECTED_CHANGED')reconcileEnding();return;}
    if (!session) return;
    if (key==='VOLUME_LEVEL_CHANGED' || key==='IS_MUTED_CHANGED') {
      emit('volume',Math.round((remote.volumeLevel??0)*100),Boolean(remote.isMuted)); return;
    }
    if (!track || loading || remote.isConnected===false) return;
    const m=session.getMediaSession();
    if (match(m)) bind(m);
    if (media) {
      if (media.playerState===api.media.PlayerState.IDLE && media.idleReason) settle(media);
      else sync(media);
    }
  }
  function canAdopt(t) { const m=session?.getMediaSession(); return match(m,t) && m.playerState!==api.media.PlayerState.IDLE; }
  function adopt(t) {
    const m=session?.getMediaSession();
    if (!match(m,t) || m.playerState===api.media.PlayerState.IDLE) return false;
    generation++; detachMedia(); track=t; loading=false; bind(m); sync(m); return true;
  }
  function load(t,pos=0,go=true) {
    if (!session || !castDescriptor(t)) {emit('error','이 곡은 Cast로 전송할 수 없어요.');return;}
    const s=session, token=++generation;
    detachMedia(); track=t; loading=true; ended=false;
    last={position:pos,playing:go}; loadIntent={pos,go};
    emit('state',false,true);
    // 이전 요청과 새 요청의 도착 순서가 뒤바뀌지 않도록 직렬화한다.
    chain=chain.catch(noop).then(async()=>{
      if (token!==generation || session!==s || ending) return;
      const intent=loadIntent;
      try {
        const req=buildLoadRequest(api,t,intent.pos,intent.go);
        await s.loadMedia(req);
        if (token!==generation || session!==s || ending) return;
        loading=false;
        const m=s.getMediaSession();
        if (match(m)) bind(m);
        else {
          // CAF can deliver MEDIA_INFO_CHANGED just after loadMedia resolves.
          setTimeout(()=>{if(token===generation && session===s && !ending && !media){last.playing=false;ended=true;emit('state',false,false);emit('error','스피커의 재생 상태를 확인하지 못했어요.');}},5000);
        }
        if (intent!==loadIntent) {
          if (loadIntent.pos!==intent.pos && remote.canSeek) {remote.currentTime=loadIntent.pos;controller.seek();}
          if (loadIntent.go===remote.isPaused) controller.playOrPause();
        }
        sync(m);
      } catch {
        if (token!==generation || session!==s || ending) return;
        loading=false; last.playing=false; ended=true; emit('state',false,false);
        emit('error','스피커에서 음원을 열지 못했어요. 공개 URL, CORS 또는 오디오 형식을 확인해 주세요.');
      }
    });
    return chain;
  }
  function playing(go) {
    if(ending){if(ending.stop&&!ending.suppress)ending.snapshot={...ending.snapshot,playing:go};return;}
    if (!session || !track) return;
    if (loading) {loadIntent={...loadIntent,go};last.playing=go;return;}
    if (ended || !media || !remote.isMediaLoaded) { if (go) load(track,ended && last.position>=Number(track.duration||Infinity)?0:last.position,true);return; }
    if (go===remote.isPaused) {last.playing=go;controller.playOrPause();}
  }
  function seek(pos) {
    if(ending){if(ending.stop&&!ending.suppress)ending.snapshot={...ending.snapshot,position:pos};return;}
    if (!session || !track) return;
    if (loading) {loadIntent={...loadIntent,pos};last.position=pos;return;}
    if (ended) {last.position=pos;return;}
    if (remote.canSeek) {remote.currentTime=pos;controller.seek();last.position=pos;}
  }
  function stop() {
    generation++; loading=false; ended=false; track=null; loadIntent=null; last={position:0,playing:false};
    const s=session;
    const had=!!media; detachMedia();
    if (!s || ending) return;
    if (had && remote.isMediaLoaded) controller.stop();
    // 이미 제출한 loadMedia가 늦게 성공해도 정지한다.
    const token=generation;
    chain=chain.catch(noop).then(()=>{if (session===s && generation===token && !track && !ending && s.getMediaSession()?.media?.customData?.app==='waveroom') controller.stop();});
  }
  async function request({allowNoDevices=false}={}) {
    if (!context||requestInFlight) return false;
    availability(); // SDK may have changed discovery state since the icon painted.
    if (phase!=='ready'&&!(allowNoDevices&&phase==='no-devices'))return false;
    requestError='';requestInFlight=true;
    display('connecting','스피커를 선택해 주세요.');
    try { await context.requestSession(); connect(context.getCurrentSession()); return !!session; }
    catch(error){requestError=castRequestError(error);return false;}
    finally{requestInFlight=false;availability();}
  }
  function disconnect({stopReceiver=true,suppress=false,override=null}={}) {
    if (!session || ending) return false;
    const intent={stop:stopReceiver,suppress,snapshot:override||snapshot(),deadline:Date.now()+endTimeoutMs};
    ending=intent;display('connected','휴대폰으로 가져오는 중…');
    // A true stop ends playback on the receiver, not just the phone's control session.
    try {
      context.endCurrentSession(stopReceiver);
      watchEnding(intent);
      return true;
    }catch {
      if(ending!==intent||reconcileEnding())return true;
      failEnding(intent);return false;
    }
  }
  function volume(v,muted=false) {
    if (!session || ending) return;
    const level=Math.max(0,Math.min(1,v/100));
    if (Math.abs(remote.volumeLevel-level)>0.005) {remote.volumeLevel=level;controller.setVolumeLevel();}
    // setVolumeLevel(>0)이 자동으로 음소거를 풀 수 있어 현재 값을 다시 확인
    if (Boolean(remote.isMuted)!==Boolean(muted)) controller.muteOrUnmute();
  }
  return {init,refresh,status,request,disconnect,canAdopt,adopt,load,stop,play:()=>playing(true),pause:()=>playing(false),seek,
    position:()=>last.position,duration:()=>Number(loading?track?.duration:(media?.media?.duration||track?.duration))||0,
    setVolume:volume,snapshot,loaded:()=>track,flush:()=>chain};
}
