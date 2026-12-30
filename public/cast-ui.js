// Cast transport eligibility and browser discovery are independent. A help button
// stays interactive even when an honest connection attempt is not possible.
import { canUpload } from './cast-files.js';
import { castDescriptor } from './cast-policy.js';
import { allowedFor } from './license.js';

export function browserInfo(nav={}, standalone=false){
  const ua=String(nav.userAgent||'');
  const ios=/iPhone|iPad|iPod/i.test(ua)||(nav.platform==='MacIntel'&&nav.maxTouchPoints>1);
  const android=/Android/i.test(ua);
  const samsung=/SamsungBrowser/i.test(ua);
  const webview=android&&(/; wv\)|\bwv\b|\bFBAN\/|\bFBAV\/|\bInstagram\b/i.test(ua)||/Version\/4\.0.*Chrome\//i.test(ua))&&!samsung;
  const chrome=/Chrome\/|CriOS\//i.test(ua)&&!samsung&&!webview&&!/Edg(?:A|iOS)?\/|OPR\//i.test(ua);
  return {name:samsung?'삼성 인터넷':webview?'앱 내부 브라우저':chrome?'Chrome':ios?'iOS/iPadOS 브라우저':'웹 브라우저',android,ios,chrome,samsung,webview,standalone:Boolean(standalone)};
}
export function castTrackStatus(t,use='personal'){
  if(!t)return {ok:false,code:'empty',reason:'먼저 재생할 곡을 선택해 주세요.'};
  if(t.source==='youtube')return {ok:false,code:'youtube',reason:'현재 곡은 YouTube 공식 영상입니다. WaveRoom에서 오디오를 별도로 Cast할 수 없어요. 공개 오디오로 바꾸거나 블루투스로 들으세요.'};
  if(t.source==='local')return castDescriptor(t)?{ok:true,code:'local',reason:'스피커로 보낼 준비가 됐어요.'}:
    {ok:false,code:'local',reason:canUpload(t)?'내 파일은 스피커가 열 수 있게 잠시 올린 뒤 들을 수 있어요. 아래 버튼을 눌러 주세요.':'이 파일은 스피커로 보낼 수 없어요. 40MB 이하의 mp3, m4a, ogg, wav 파일인지 확인하거나 블루투스로 들으세요.'};
  if(!allowedFor(t,use))return {ok:false,code:'license',reason:'현재 이용 모드에서 허용되지 않는 음원이에요.'};
  if(!castDescriptor(t))return {ok:false,code:t.source==='podcast'?'podcast':'url',reason:t.source==='podcast'?'이 팟캐스트의 공개 오디오 주소 또는 형식은 현재 Cast 지원 범위에 포함되지 않아요. 블루투스나 다른 곡을 이용해 주세요.':'현재 곡의 공개 HTTPS 오디오 주소 또는 형식이 Cast 허용 조건을 충족하지 않아요.'};
  return {ok:true,code:'audio',reason:'직접 전송 가능한 공개 오디오'};
}
export function castControls(status,track,{use='personal',room=false,leaving=false,rejected=false}={}){
  const media=castTrackStatus(track,use);
  if(leaving||status.ending)return {action:'busy',state:'waiting',reason:'휴대폰으로 가져오는 중…',media,canChoose:false};
  if(status.connected)return {action:'disconnect',state:rejected?'help':'connected',reason:rejected?'연결 해제: '+(status.name||'Cast 스피커'):'휴대폰에서 이어 듣기 · '+(status.name||'Cast 스피커'),media,canChoose:false};
  if(room)return {action:'help',state:'help',reason:'같이 듣기 방에서는 Cast를 사용할 수 없어요.',media,canChoose:false};
  if(!media.ok)return {action:'help',state:'help',reason:media.reason,media,canChoose:false};
  const canChoose=status.phase==='ready'||status.phase==='no-devices';
  if(status.phase==='connecting')return {action:'busy',state:'waiting',reason:'스피커 연결 중…',media,canChoose:false};
  if(status.phase==='ready')return {action:'connect',state:'ready',reason:'Cast 기기 선택',media,canChoose};
  return {action:'help',state:['loading','connecting'].includes(status.phase)?'waiting':'help',reason:status.reason,media,canChoose};
}
export function castRequestError(error){
  const code=String(typeof error==='string'?error:error?.code||'').toLowerCase();
  if(code==='cancel')return '';
  if(code==='receiver_unavailable')return '전송 가능한 스피커를 찾지 못했어요. 동일한 Wi-Fi와 Google Home 설정을 확인하세요.';
  if(code==='timeout')return '스피커 선택 또는 연결 시간이 초과됐어요. 다시 시도해 주세요.';
  if(code==='extension_missing'||code==='not_supported')return '이 브라우저에서 Cast 기능을 사용할 수 없어요. Chrome에서 열어 보세요.';
  return 'Google Cast 연결을 완료하지 못했어요. 스피커와 브라우저의 연결 상태를 확인해 주세요.';
}
// Detect actual SDK capability, not a user-agent blacklist. Browser/PWA is context only.
export function chromeFallback(browser,status,media){
  return Boolean(browser.android&&!status.connected&&media.ok&&
    (status.phase==='unsupported'||status.phase==='no-devices'||status.requestError)&&
    (!browser.chrome||browser.standalone));
}
// Android's explicit Chrome handoff. Optional local URL fragment carries a public
// source reference; no query/stream/credentials and no automatic app launch.
export function chromeIntent(origin,fragment=''){
  try{
    const u=new URL(origin);
    if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
    if(fragment&&fragment!=='#/install'&&(!/^#\/cast-handoff\/[A-Za-z0-9.%_!~*'()\-]+$/.test(fragment)||fragment.length>3800))return null;
    return 'intent://'+u.hostname+'/'+fragment+'#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url='+encodeURIComponent(u.origin+'/')+';end';
  }catch{return null;}
}
