// 앱의 시작점: 화면 이동, 재생 화면 그리기, 검색, 음성, 단축키, 설치
import { $, artOf, drawMotion, fmt, h, ic, item, note, setIcon, share, sheet, ask } from './ui.js';
import { api, countStation, episodes, findShows, findStations, loadSources, refreshTracks, resolveLink, searchRadio, searchTracks } from './data.js';
import { addFiles, fileOf, findLocal, hasFile, localTracks, renameFile } from './local-files.js';
import { parseYouTubeLink } from './commands.js';
import { parseVoiceCommand, searchVoiceTracks, findLicensedAlternative, resolveCastTarget, sameReceiver, recognitionText } from './voice.js';
import { isSpoken, SOURCES, badgeOf, uid, unlabeled } from './sources.js';
import { store } from './storage.js';
import { canUpload, renewCastFile } from './cast-files.js';
import { browserInfo, castTrackStatus, castControls, chromeIntent, chromeFallback } from './cast-ui.js';
import { HANDOFF_PREFIX, encodeCastHandoff, decodeCastHandoff, resolveCastHandoff, importHandoffFile, castHandoffUrl } from './cast-handoff.js';
import * as P from './player.js';
import { bindPlaybackLifecycle, isPageHidden, isDirectAudio } from './background.js';
import { isYouTubeMusicTrack, youtubeMusicUrl, youtubeMusicIntent, youtubeMusicSearch } from './youtube-music.js';
import { R, S, current, engine, hooks, keep, seek, step } from './player.js';
import { canStation, radioTracks, NAV, VIEWS, continueCard, daily, creditSheet, needsTaste, today, trackMenu, installSheet } from './views.js';

const now = () => document.body.classList.contains('now');

/* ========== 재생 화면 ========== */
for (const [id, n] of Object.entries({ 'now-close': 'down', 'now-more': 'more', 'now-like': 'heart', 't-room': 'people', 't-sleep': 'timer', 't-share': 'share', 't-queue': 'queue', 'mini-room': 'people', 'mini-like': 'heart', mic: 'mic', 'now-mic':'mic' })) setIcon($(id), n);
$('create').append(ic('plus'), '만들기');
for (const [k, n] of [['home', '홈'], ['search', '검색'], ['library', '내 라이브러리']]) document.querySelector(`[data-nav=${k}]`).append(ic(k), n);

function button(id, icon, label, fn, pressed) {
  const b = $(id), text = icon.endsWith('x');
  b.classList.toggle('rate', text);
  if (text) { b.dataset.ic = icon; b.textContent = icon; } else setIcon(b, icon);
  b.setAttribute('aria-label', label); b.onclick = fn; b.disabled = false;
  if (pressed === undefined) b.removeAttribute('aria-pressed'); else b.setAttribute('aria-pressed', pressed);
}
// 표지가 있으면 표지를, 없거나 불러오지 못하면 움직이는 그림을 보여 줌. 재생 중이고 화면에 보일 때만 움직임
const badArt = new Set();
function paintArt(t, open) {
  const bare = !t.art || badArt.has(t.art);
  for (const [name, seen] of [['now', open], ['mini', !open]]) {
    const img = $(`${name}-art`), viz = $(`${name}-viz`);
    img.hidden = bare; viz.hidden = !bare;
    if (bare) { drawMotion(viz, t); viz.classList.toggle('go', seen && S.playing); } else setImg(img, t.art);
  }
}
for (const id of ['now-art', 'mini-art']) $(id).addEventListener('error', (e) => { const src = e.target.getAttribute('src'); if (!src || badArt.has(src)) return; badArt.add(src); if (current()?.art === src) paintArt(current(), now()); });
const setImg = (el, src) => { if (el.getAttribute('src') !== src) el.src = src; };

// 현재 곡을 바꾸면 자동 탐색. 결과가 늦게 도착해도 다른 곡에는 표시되지 않음.
let altKey = '', altResult = null, altPending = false;
const altJobs = new Map();
const altFor = (t) => [uid(t),t.title,t.artist,t.duration,S.use,S.sources.join(',')].join('|');
function findAlternatives(t, retry = false) {
  const key = altFor(t), old = altJobs.get(key);
  if (!retry && old && Date.now() - old.at < 300000) return old.job;
  const job = findLicensedAlternative(t,S.sources,searchTracks,S.use);
  altJobs.set(key,{at:Date.now(),job});
  if (altJobs.size>40) altJobs.delete(altJobs.keys().next().value);
  return job;
}
const altText = (r) => !r ? '허가된 대체 음원 자동 탐색 중…' : r.insufficient ? '곡 정보가 부족해 동일곡을 대조할 수 없어요.' : r.matches.length ? '동일곡 후보 ' + r.matches.length + '개 · 라이선스 표시 확인' : r.failed ? '일부 소스 응답 없음 · 확인된 후보가 없어요.' : '조건이 일치하는 허가된 대체 음원이 없어요.';
function paintAlternatives(t) {
  const box=$('alt-box'),yt=t?.source==='youtube',visible=!!t&&!isSpoken(t)&&!t.live&&t.source!=='shared';
  box.hidden=!visible;
  if(!visible){altKey='';altResult=null;altPending=false;return;}
  $('radio-open').hidden=!P.canRadio(t);$('radio-open').onclick=()=>P.startRadio(current());
  $('yt-open').hidden=!yt;
  if(yt)$('yt-open').href='https://www.youtube.com/watch?v='+encodeURIComponent(t.id);
  const key=altFor(t);
  if(key!==altKey){
    altKey=key;altResult=null;altPending=yt;
    // Auto-check YouTube metadata as before; other audio tracks are checked on demand.
    if(yt)findAlternatives(t).then(r=>{if(altKey!==key||!current()||altFor(current())!==key)return;altResult=r;altPending=false;paintAlternatives(t);}).catch(()=>{if(altKey===key){altResult={matches:[],failed:1};altPending=false;paintAlternatives(t);}});
  }
  const approved=P.approvedBackgroundCandidate();
  $('alt-status').textContent=approved?'잠금 시 전환 예약: '+approved.title+' · '+SOURCES[approved.source].name:altPending?altText(null):altResult?altText(altResult):'허가된 동일곡 후보 탐색';
  $('alt-open').textContent=altResult?.matches?.length?'후보 보기':altResult?'다시 찾기':'찾기';
  $('alt-open').hidden=altPending;
}
function showAlternatives(t,result,{castOnly=false,target=null}={}) {
  const r={...result,matches:castOnly?result.matches.filter(P.canSendTrack):result.matches};
  const subtitle=castOnly?'스피커 전송이 가능한 공개 오디오 후보만 표시해요.':'제목·아티스트·길이가 일치하는 후보입니다. 동일 녹음 및 이용 권리는 원본 출처에서 확인하세요.';
  const body=h('div',{className:'alt-results'},
    h('p',{textContent:altText(r)}),h('p',{textContent:subtitle+' 직접 고른 후보만 잠금 시 자동 전환을 예약할 수 있어요.'}),
    ...r.matches.map(c=>h('div',{className:'alt-choice'},h('b',{textContent:c.title+' · '+c.artist}),
      h('small',{textContent:SOURCES[c.source].name+' · '+c.license+' · '+fmt(c.duration)+(P.canSendTrack(c)?' · Cast 가능':'')}),
      h('a',{href:c.link,target:'_blank',rel:'noopener',textContent:'원본 및 라이선스 확인'}),
      !castOnly&&h('button',{className:'btn alt',type:'button',textContent:'이 음원 재생',onclick:()=>{$('dlg').close();if(current()===t&&!R.room)P.replaceCurrent(c,t);else P.playList([c],0,'허가된 대체 음원 후보');}}),
      !castOnly&&current()===t&&isYouTubeMusicTrack(t)&&!S.lockMode&&!R.room&&P.canAutoBackgroundPlay(c)&&h('button',{className:'btn alt',type:'button',textContent:'잠금 시 이 오디오로 전환 예약',onclick:()=>{
        if(P.approveBackgroundCandidate(t,c)){$('dlg').close();note('전환 예약 완료. 영상 재생 중 화면을 잠그면 이 오디오를 처음부터 재생해요.');}
        else note('곡 또는 이용 조건이 바뀌었어요. 다시 확인해 주세요.',true);
      }}),
      P.canSendTrack(c)&&!R.room&&h('button',{className:'btn alt',type:'button',textContent:'스피커로 보내기',onclick:()=>openCastIntent({tracks:[c],ctx:'허가된 대체 음원',replaceOriginal:current()===t?t:null,target,play:true})}))),
    !castOnly&&current()===t&&P.approvedBackgroundCandidate()&&h('button',{className:'btn alt',type:'button',textContent:'대체 음원 전환 예약 취소',onclick:()=>{P.clearBackgroundCandidate();$('dlg').close();note('예약을 취소했어요. 자동 전환 설정은 별도로 끌 수 있어요.');}}),
    h('button',{className:'btn alt',type:'button',textContent:'다시 찾아보기',onclick:()=>openAlternatives(t,true,{castOnly,target})}));
  sheet(castOnly?'Cast 가능한 동일곡 후보':'허가된 대체 음원',body);
}
let altDialogEpoch=0;
async function openAlternatives(t,retry=false,options={}) {
  if(!t)return note('먼저 곡을 선택해 주세요.');
  const token=++altDialogEpoch,selected=current(),epoch=voiceEpoch,policy=altFor(t);
  note('허가된 대체 음원을 찾는 중이에요.');
  try {
    const r=await findAlternatives(t,retry);
    if(token!==altDialogEpoch||voiceEpoch!==epoch||altFor(t)!==policy||(t===selected&&current()!==t))return;
    if(current()===t){altKey=altFor(t);altResult=r;altPending=false;paintAlternatives(t);}
    showAlternatives(t,r,options);
  }catch{if(token===altDialogEpoch&&voiceEpoch===epoch)note('대체 음원을 확인하지 못했어요. 다시 시도해 주세요.',true);}
}
hooks.alternatives=openAlternatives;
$('alt-open').onclick=()=>{const t=current();if(!t)return;if(altResult?.matches?.length)showAlternatives(t,altResult);else openAlternatives(t,Boolean(altResult));};
function paintCast(t) {
  const status=P.cast.status(), control=P.castControl(t);
  const away=P.remote.active(), chromeRoute=(browserDetails().samsung||!P.remote.supported)&&control.action==='help'&&!R.room&&chromeFallback(browserDetails(),status,control.media);
  for(const id of ['mini-cast','t-cast']){
    const b=$(id);setIcon(b,'cast');b.disabled=false;b.dataset.castState=control.state;b.title=control.reason;
    b.setAttribute('aria-label',chromeRoute?'Chrome에서 현재 곡 Cast 연결 이어가기':control.action==='help'?'Cast 연결 상태 및 해결 방법: '+control.reason:control.reason);
    if(chromeRoute)b.title='Chrome에서 현재 곡 Cast 연결 이어가기';
    b.setAttribute('aria-pressed',String((status.connected||away)&&control.state==='connected'));
    b.setAttribute('aria-busy',String(control.action==='busy'));
    b.onclick=P.castAction;
  }
  $('cast-status').textContent=(control.action==='busy'||away?control.reason:status.connected?status.name+' · '+(engine.isCast()?'Cast 버튼을 다시 누르면 휴대폰에서 이어 듣기':'연결 상태 확인'):chromeRoute?'이 환경에서 Cast 연결이 안 되면 Chrome으로 이어 듣기':control.reason)+(S.favoriteSpeaker?' · 즐겨찾기 '+S.favoriteSpeaker.name:'');
  $('cast-manage').onclick=speakerSheet;
  $('cast-disconnect').hidden=!status.connected&&!away;
  $('cast-disconnect').disabled=control.action==='busy';
  $('cast-disconnect').textContent=control.action==='busy'?'전환 중…':'휴대폰에서 듣기';
  $('cast-disconnect').onclick=P.stopCast;
  // The main icon can always disconnect, even if the next track is incompatible.
  $('mini-cast-disconnect').hidden=true;
  updateCastDiagnostic();
}
// Navigation is always a real, foreground user click. Never dispatch an
// Intent on screen-off, a timer callback, or completion of an async search.
function wireYouTubeMusic(link,t,{web=false,find=false}={}){
  let pos=P.savedPos();
  try{if(engine.loaded()&&uid(engine.loaded())===uid(t)){const live=engine.position();if(Number.isFinite(live))pos=live;}}catch{}
  const url=youtubeMusicUrl(t,pos),search=youtubeMusicSearch(t),android=browserDetails().android;
  if(find){link.hidden=!search;if(!search){link.removeAttribute('href');return;}}
  link.href=find?search:url;link.target=android&&!find&&!web?'_self':'_blank';
  link.onclick=e=>{
    if(!e.isTrusted){e.preventDefault();return;}
    const handoff=P.prepareYouTubeMusicHandoff(t);
    if(!handoff){e.preventDefault();note('현재 곡을 확인할 수 없어요. 연결 상태를 확인해 주세요.',true);return;}
    const next=find?youtubeMusicSearch(handoff.track):android&&!web?
      youtubeMusicIntent(handoff.track,handoff.position):handoff.url;
    if(!next){e.preventDefault();return;}
    e.currentTarget.href=next;
    note('YouTube Music에서 재생을 확인한 뒤 화면을 잠그세요.');
  };
}
function showLockChoice(t=current()){
  if(!isYouTubeMusicTrack(t)||current()!==t||isPageHidden()||!P.lockApplies())return;
  const key=altFor(t),dialog=$('dlg');
  const status=h('p',{role:'status',textContent:'허가된 동일곡 후보 확인 중…'});
  const choices=h('div',{className:'lock-choices'});
  const official=h('a',{className:'btn',target:'_blank',rel:'noopener',textContent:'YouTube Music에서 현재 곡 이어 듣기'});
  const web=h('a',{className:'btn alt',target:'_blank',rel:'noopener',textContent:'공식 웹 링크로 열기'});
  wireYouTubeMusic(official,t);wireYouTubeMusic(web,t,{web:true});
  const check=()=>dialog.open&&choices.isConnected&&current()===t&&P.lockApplies()&&!isPageHidden()&&altFor(t)===key;
  const button=(label,fn)=>h('button',{className:'btn alt',type:'button',textContent:label,onclick:fn});
  sheet('화면 끄고 듣기',h('p',{textContent:t.title+' · '+(t.artist||'YouTube')}),
    h('div',{className:'lock-choices'},official,web,
      h('p',{textContent:'공식 앱에서 재생을 확인한 뒤 화면을 잠그세요. 음악은 일반적으로 Premium이 필요해요.'}),
      status,choices,
      S.queue.some(P.canLockPlay)&&button('재생목록의 다음 오디오 곡 듣기',()=>{if(P.playLockQueue(t))dialog.close();}),
      button('공개 오디오 직접 검색',()=>{if(current()!==t)return;dialog.close();go('#/search/all/'+encodeURIComponent(t.title));}),
      button('잠금 모드 끄고 영상 재생',()=>{if(current()!==t||!P.setLockMode(false))return;dialog.close();P.resume();})));
  findAlternatives(t).then(r=>{
    if(!check())return;
    const candidates=r.matches.filter(P.canLockPlay);
    status.textContent=candidates.length?'허가된 동일곡 후보 · 원본/라이선스 확인 후 선택':r.insufficient?'곡 정보가 부족해 동일곡을 대조할 수 없어요.':r.failed?'일부 제공처에 연결하지 못했어요. 일치 후보 없음.':'확인된 동일곡 후보가 없어요.';
    choices.replaceChildren(...candidates.map(c=>h('div',{className:'alt-choice'},
      h('b',{textContent:c.title+' · '+c.artist}),h('small',{textContent:SOURCES[c.source].name+' · '+c.license+' · '+fmt(c.duration)}),
      h('a',{href:c.link,target:'_blank',rel:'noopener',textContent:'원본 및 라이선스 확인'}),
      button('이 오디오로 바꿔 처음부터 재생',()=>{if(check()&&P.playLockCandidate(t,c))dialog.close();else note('현재 곡 또는 이용 조건이 바뀌었어요.',true);}))));
  }).catch(()=>{if(check())status.textContent='동일곡 대체 음원을 찾지 못했어요. 공식 앱을 이용하거나 공개 오디오를 직접 검색하세요.';});
}
hooks.lockChoice=showLockChoice;
function lockAction(){
  const t=current();if(!t)return;
  if(!isYouTubeMusicTrack(t)&&S.lockMode){if(P.setLockMode(false))note('잠금 재생 우선 모드를 껐어요.');return;}
  if(!P.setLockMode(true))return note('스피커나 같이 듣기 연결을 해제한 후 이용해 주세요.');
  if(isYouTubeMusicTrack(t))return showLockChoice(t);
  if(P.canLockPlay(t)){
    if(!P.isOn())P.resume();
    note('잠금 재생 우선 모드를 켰어요. 소리가 나면 화면을 잠그세요.');
  }else note('이 오디오는 재생할 수 없어요. 다른 곡을 선택해 주세요.',true);
}
function toggleAutoBackground(){
  if(!P.setAutoBackground(!S.autoBackground))return note('스피커 또는 같이 듣기 연결을 먼저 해제해 주세요.');
  note(S.autoBackground?'자동 전환 켜짐 · 잠금 재생 우선 모드 대신 화면이 숨겨질 때 전환해요.':'백그라운드 자동 전환을 껐어요.');
  if(route().name==='search'&&!now())render();
}
function paintYouTubeMusic(t){
  const available=!!t&&!R.room&&!P.cast.status().connected&&!P.cast.status().ending;
  const visible=available&&isYouTubeMusicTrack(t);
  $('yt-music-panel').hidden=$('mini-yt-music').hidden=!visible;
  $('lock-dock').hidden=$('now-lock-mode').hidden=$('now-auto-switch').hidden=!available;
  $('mini-auto-switch').hidden=!visible;
  for(const id of ['mini-auto-switch','now-auto-switch']){
    const b=$(id);b.textContent=(id==='mini-auto-switch'?'자동 전환':'백그라운드 자동 전환')+(S.autoBackground?' 켜짐':' 켜기');
    b.setAttribute('aria-pressed',String(S.autoBackground));b.title='영상 재생 중 화면이 숨겨지면 예약한 오디오 또는 다음 오디오 곡으로 전환';
    b.onclick=toggleAutoBackground;
  }
  document.body.classList.toggle('ytmusic',available);
  for(const id of ['mini-lock-mode','now-lock-mode']){
    const b=$(id);b.textContent=visible?'화면 끄고 듣기 · 재생 선택':S.lockMode?'잠금 모드 켜짐 · 끄기':'화면 끄고 듣기 · 켜기';
    b.setAttribute('aria-pressed',String(S.lockMode));b.onclick=lockAction;
  }
  if(!visible){
    for(const id of ['mini-yt-music','now-yt-music','yt-music-web','yt-music-find'])$(id).removeAttribute('href');
    return;
  }
  for(const id of ['mini-yt-music','now-yt-music','yt-music-web','yt-music-find'])wireYouTubeMusic($(id),t,{web:id==='yt-music-web',find:id==='yt-music-find'});
}
function updatePlaybackDiagnostic(){
  const status=$('bg-probe-status');if(!status||!$('dlg').open)return;
  const r=P.playbackProbeStatus();
  status.textContent=r.message+(Number.isFinite(r.elapsed)?' · 숨김 '+r.elapsed+'초 / 재생 위치 증가 '+r.progress+'초':'');
  status.dataset.phase=r.phase;
  $('bg-probe-start').disabled=['waiting','hidden'].includes(r.phase);
  $('bg-probe-cancel').hidden=!['waiting','hidden'].includes(r.phase);
}
function playbackDiagnostic(){
  const browser=browserDetails(),t=current();
  const context=browser.name+(browser.standalone?' · 홈 화면 설치 앱':' · 브라우저')+' · 잠금화면 조작 API '+(P.mediaSessionSupported()?'지원':'확인되지 않음');
  sheet('백그라운드 재생 진단',
    h('div',{className:'background-diagnostic'},
      h('b',{textContent:'재생 환경'}),h('p',{textContent:context}),
      h('p',{textContent:'현재 음원: '+(t?t.title+' · '+(SOURCES[t.source]?.name||'오디오'):'선택하지 않음')}),
      browser.android&&h('section',{},
        h('h3',{textContent:'삼성 인터넷에서 듣는 경우'}),
        h('ol',{},...['삼성 인터넷 실행 → 오른쪽 아래 ☰ → 설정','유용한 기능 → 백그라운드 재생','켜짐 선택 후 웨이브룸으로 돌아가기'].map(text=>h('li',{textContent:text}))),
        h('p',{textContent:'이 설정은 지원하는 사이트의 공개 오디오 재생에 적용돼요. 웨이브룸은 설정값을 읽거나 대신 변경할 수 없어요. 설치 앱의 동작은 설치에 사용한 브라우저에 따라 달라요.'}),
        h('a',{href:'https://www.samsung.com/us/support/troubleshoot/TSG10010305/',target:'_blank',rel:'noopener',textContent:'삼성 공식 안내'})),
      h('h3',{textContent:'실제 잠금 재생 확인'}),
      h('p',{textContent:'Audius·Jamendo 등 허가된 직접 오디오, 팟캐스트 또는 내 파일을 재생 중일 때만 진단할 수 있어요. YouTube 공식 영상은 제외합니다.'}),
      h('p',{id:'bg-probe-status',role:'status','aria-live':'polite',textContent:''}),
      h('button',{id:'bg-probe-start',className:'btn',type:'button',textContent:'10초 잠금 재생 진단 시작',onclick:()=>{P.beginPlaybackProbe();updatePlaybackDiagnostic();}}),
      h('button',{id:'bg-probe-cancel',className:'btn alt',type:'button',textContent:'진단 취소',hidden:true,onclick:()=>{P.cancelPlaybackProbe();updatePlaybackDiagnostic();}}),
      h('p',{textContent:'진단은 재생 위치만 비교하며 음원을 새로 실행하지 않아요. 한 번의 관찰은 이후 재생을 보장하지 않습니다.'})));
  updatePlaybackDiagnostic();
}
hooks.backgroundHelp=playbackDiagnostic;
$('now-bg-diagnostic').onclick=playbackDiagnostic;
function paint() {
  if(isPageHidden())return; // playback/session updates run in player.js even while locked
  updatePlaybackDiagnostic();
  const t = current(), yt = t?.source === 'youtube', pod = isSpoken(t), open = now();
  $('mini').hidden = !t;
  paintCast(t);
  paintAlternatives(t);
  paintYouTubeMusic(t);
  // 유튜브는 재생 중 항상 보이는 창에서만 재생. 창이 꺼지는 것은 멈췄을 때뿐
  const video=yt&&!P.lockApplies();
  $('window').classList.toggle('off', !(video && (S.want || open)));
  document.body.classList.toggle('float', Boolean(video && S.want));
  document.body.classList.toggle('has', Boolean(t));
  $('slot').classList.toggle('yt', Boolean(video));
  document.querySelectorAll('[data-shuffle]').forEach((b) => b.setAttribute('aria-pressed', S.shuffle));
  document.querySelectorAll('[data-like]').forEach((b) => b.setAttribute('aria-pressed', S.likes.some((l) => uid(l) === b.dataset.like)));
  setIcon($('t-mute'), S.muted || !S.volume ? 'mute' : 'volume');
  $('t-mute').setAttribute('aria-label', S.muted ? '음소거 해제' : '음소거');
  $('volume').value = S.muted ? 0 : S.volume;
  const card = document.querySelector('[data-resume]');
  if (card && t && (card.dataset.resume !== uid(t) || !card.querySelector('[data-toggle=now]'))) card.replaceWith(continueCard());
  if (!t) { if (open) history.back(); return; }
  const on = P.isOn();
  document.querySelectorAll('[data-toggle=now]').forEach((b) => { setIcon(b, on ? 'pause' : 'play'); b.setAttribute('aria-label', on ? '일시정지' : `${t.title} 이어 듣기`); });
  for (const id of ['mini-play', 'k-play']) { setIcon($(id), on ? 'pause' : 'play'); $(id).setAttribute('aria-label', on ? '일시정지' : '재생'); $(id).onclick = P.toggle; }
  $('background-status').textContent=yt?(P.lockApplies()?'잠금 모드 · 재생 경로를 선택해 주세요':P.autoBackgroundApplies()?'자동 전환 대기 · '+(P.approvedBackgroundCandidate()?'예약한 오디오':'다음 오디오 곡'):'YouTube · 웨이브룸에서는 화면을 켜고 듣기'):engine.isCast()?'스피커 연결 · 화면을 잠가도 현재 곡 재생':isDirectAudio(t)?(P.mediaSessionSupported()?'화면 잠금 재생 · 잠금화면에서 조작':'화면 잠금 재생 · 잠금화면 조작은 브라우저에 따라 다름'):'';
  paintArt(t, open);
  $('mini-title').textContent = $('now-title').textContent = t.title;
  $('mini-artist').textContent = P.cast.status().ending ? '휴대폰으로 가져오는 중…' : P.cast.status().connected ? P.cast.status().name+' · Cast 버튼으로 폰 재생' : P.fileNote(t) || (P.castUpload() != null ? `스피커로 보내는 중 ${P.castUpload()}%` : S.waiting ? '불러오는 중' : t.artist || SOURCES[t.source].name);
  const a = $('now-artist');
  a.textContent = [t.artist || (t.by && `${t.by.name}님${t.source === 'shared' ? '의 파일' : '이 추가'}`), t.link && `${SOURCES[t.source].site}에서 보기`].filter(Boolean).join(' · ');
  if (t.link) a.href = t.link; else a.removeAttribute('href');
  $('now-badge').textContent = badgeOf(t); $('now-badge').className = `badge ${unlabeled(t) ? 'plain' : t.source}`;
  $('credit-more').hidden = !SOURCES[t.source].site || pod || yt; $('credit-lic').hidden = !t.license;
  const lic = $('credit-lic');
  lic.textContent = t.license || '';
  if (t.licenseUrl) lic.href = t.licenseUrl; else lic.removeAttribute('href');
  $('now-from').textContent = R.room ? '같이 듣는 중' : pod ? (t.source === 'book' ? '오디오북 재생' : '팟캐스트에서 재생') : '재생 중';
  $('now-ctx').textContent = R.room ? P.fileNote(t) || S.ctx : pod ? t.artist : S.ctx || '재생목록';
  for (const id of ['now-like', 'mini-like']) $(id).setAttribute('aria-pressed', P.liked(t));
  for (const id of ['t-room', 'mini-room']) $(id).setAttribute('aria-pressed', Boolean(R.room));
  $('t-sleep').setAttribute('aria-pressed', P.sleeping());
  if (pod) {
    button('k-left', `${R.room ? 1 : S.rate}x`, `재생 속도 ${R.room ? 1 : S.rate}배`, rateMenu); $('k-left').disabled = Boolean(R.room || engine.isCast());
    button('k-prev', 'back15', '15초 뒤로', () => seek(engine.position() - 15));
    button('k-next', 'fwd15', '15초 앞으로', () => seek(engine.position() + 15));
    button('k-right', 'next', '다음 회차', () => step(1));
  } else {
    const m = P.repeatMode();
    button('k-left', 'shuffle', R.room ? '남은 곡 섞기' : '셔플', P.flipShuffle, R.room ? undefined : S.shuffle);
    button('k-prev', 'prev', '이전 곡', () => step(-1));
    button('k-next', 'next', '다음 곡', () => step(1));
    button('k-right', m === 'one' ? 'one' : 'repeat', { off: '반복 꺼짐', all: '전체 반복', one: '한 곡 반복' }[m], P.flipRepeat, m !== 'off');
  }
  $('about').hidden = !t.desc; $('about').querySelector('p').textContent = t.desc || '';
  document.querySelectorAll('.row[data-uid]').forEach((r) => {
    const me = r.dataset.uid === uid(t) && (!r.dataset.i || Number(r.dataset.i) === S.index);
    r.classList.toggle('on', me);
    if (me) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current');
  });
  place(); tick();
}
const rateMenu = () => sheet('재생 속도', [0.8, 1, 1.2, 1.5, 1.8, 2].map((r) => item('timer', `${r}배`, () => P.setRate(r), r === S.rate)));
const sleepMenu = () => sheet('취침 타이머', [15, 30, 60].map((m) => item('timer', `${m}분 뒤`, () => P.setSleep(m))), item('timer', '이 곡이 끝나면', () => P.setSleep('end')), P.sleeping() && item('trash', '타이머 끄기', () => P.setSleep(0)));

// 유튜브 창은 옮기면 다시 로딩되므로 자리만 맞춤
function place() {
  const w = $('window').style;
  if (now() && $('slot').classList.contains('yt')) {
    const r = $('slot').getBoundingClientRect(), b = $('now').getBoundingClientRect();
    Object.assign(w, { left: `${r.left}px`, top: `${r.top - b.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  } else Object.assign(w, { left: '', top: '', width: '', height: '' });
}
addEventListener('resize', place); $('now').addEventListener('scroll', place);

let scrubbing = false;
function times(p, d) { $('seek').disabled = Boolean(current()?.live); if (current()?.live) { $('cur').textContent = ''; $('dur').textContent = '라이브'; return; } $('cur').textContent = fmt(p); $('dur').textContent = isSpoken(current()) && d ? `-${fmt(d - p)}` : fmt(d); }
function tick() {
  const t = current();
  if (!t || scrubbing || isPageHidden()) return;
  const loaded = engine.loaded(), d = loaded ? engine.duration() : t.duration || 0, p = loaded ? engine.position() : P.savedPos() || S.podPos[t.id] || 0;
  $('seek').max = Math.floor(d); $('seek').value = p; $('seek').setAttribute('aria-valuetext', `${fmt(p)} / ${fmt(d)}`);
  times(p, d);
  $('mini-bar').style.setProperty('--p', `${d && !t.live ? Math.min(100, (p / d) * 100) : 0}%`);

}
setInterval(tick, 500);
// Native audio uses its own timeupdate events, not a throttled UI timer.
setInterval(()=>{if(S.playing&&!engine.isAudio())P.checkpoint();},5000);
bindPlaybackLifecycle({checkpoint:()=>P.checkpoint(true),onHidden:P.onBackground,onVisible:P.onForeground});
$('seek').oninput = () => { scrubbing = true; times(Number($('seek').value), Number($('seek').max)); };
$('seek').onchange = () => { scrubbing = false; if (engine.loaded()) seek(Number($('seek').value)); };

/* ========== 이동 ========== */
let last = { name: 'home', args: [] }, shown = '';
function route() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'home').split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  if (parts[0] === 'now') return last;
  return { name: Object.hasOwn(VIEWS, parts[0]) ? parts[0] : 'home', args: parts.slice(1) };
}
function render() {
  const r = last = route();
  shown = JSON.stringify(r);
  $('view').replaceChildren(...VIEWS[r.name](...r.args).flat(3).filter(Boolean));
  document.querySelectorAll('[data-nav]').forEach((a) => (a.dataset.nav === NAV[r.name] ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.body.classList.toggle('choosing', r.name === 'taste');
  paint();
}
function go(to, replace) { if (location.hash === to) render(); else if (replace) { history.replaceState(null, '', to); onRoute(); } else location.hash = to; }
let wasOpen = false;
function onRoute() {
  if(location.hash==='#/install'){history.replaceState(null,'',location.pathname+'#/home');onRoute();return installSheet(browserDetails());}
  if(location.hash.startsWith(HANDOFF_PREFIX)){
    const ref=decodeCastHandoff(location.hash);
    // The fragment is never sent to the server; remove it immediately from URL/history.
    history.replaceState(null,'',location.pathname+location.search+'#/home');
    onRoute();
    if(ref&&!new URLSearchParams(location.search).has('room'))showIncomingCastHandoff(ref);
    else note('이어 듣기 주소가 만료되었거나 올바르지 않아요. 원래 앱에서 다시 시도해 주세요.',true);
    return;
  }
  const open = location.hash === '#/now' && Boolean(current());
  if (location.hash === '#/now' && !open) return go('#/home', true);
  document.body.classList.toggle('now', open);
  $('now').inert = !open; $('view').inert = $('dock').inert = open;
  if ($('dlg').open) $('dlg').close();
  if (open) { $('now').scrollTop = 0; $('now-close').focus({ preventScroll: true }); } else if (wasOpen) $('mini-open').focus({ preventScroll: true });
  wasOpen = open;
  paint();
  if (!open && JSON.stringify(route()) !== shown) { render(); scrollTo(0, 0); }
}
addEventListener('hashchange', onRoute);

/* ========== 검색 ========== */
async function search(q, source = 'all', play = false) {
  q = q.trim();
  const link = parseYouTubeLink(q);
  try {
    if (link) { // 잠금 모드에서는 공식 영상 대신 재생 경로 선택 안내
      if(!P.lockApplies())engine.prepareYouTube();
      note('YouTube 링크를 여는 중이에요.');
      const ts = await resolveLink(link);
      if (ts[0]?.title === 'YouTube 영상' && !ts[0].artist) note('검색 API 키가 없어 공식 영상 링크만 사용할 수 있어요.');
      if (!ts.length) return note('외부 재생이 허용되지 않은 영상이에요. YouTube에서 열어 주세요.', true);
      if (link.list && R.room) return P.playAll(ts);
      return P.playList(ts, link.v ? Math.max(0, ts.findIndex((t) => t.id === link.v)) : 0, 'YouTube 링크', { exact: true });
    }
    if (/^https?:\/\//i.test(q)) return note(/youtu/.test(q) ? 'YouTube 주소가 올바르지 않아요. 영상 주소를 다시 확인해 주세요.' : '주소로는 YouTube 링크만 열 수 있어요.', true);
    S.recent = [q, ...S.recent.filter((x) => x !== q)].slice(0, 10); keep('recent');
    go(`#/search/${source}/${encodeURIComponent(q)}`);
    if (!play) return;
    if (source === 'book') return;
    if (source === 'station') { const ts = (await findStations(q)).filter(canStation); if (ts.length) P.playList(ts, 0, '찬양 라디오'); return; }
    if (source === 'radio') { const ts = S.adFree ? [] : await searchRadio(q); if (ts.length) P.playList(ts, 0, `"${q}" 라디오`); return; }
    if (source === 'podcast') { const [p] = await findShows(q); if (p) P.playList(await episodes(p.id), 0, p.title); return; }
    // 재생 순서: 내 파일 → 광고 없는 음원 → (토글을 껐을 때만) 유튜브
    const mine = findLocal(q).filter((t) => hasFile(t.id));
    let ts = mine;
    for (const id of S.sources) { if (ts.length) break; try { ts = await searchTracks(id, q); } catch { /* 다음 소스로 */ } }
    if (!ts.length && !S.adFree) ts = await searchTracks('youtube', q);
    if (ts.length) P.playList(ts, 0, `"${q}" 검색`); else note('광고 없는 곡 중에는 없어요. 다른 말로 찾아 보세요.');
  } catch (e) { note(e.message, true); }
}

/* ========== 음성·텍스트 명령과 스피커 ========== */
let voiceEpoch=0;
const preferences=()=>({favorite:S.favoriteSpeaker,recent:S.recentSpeaker,connected:P.cast.status().device});
let diagnostic=null;
function browserDetails(){
  return browserInfo(navigator,Boolean(window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone));
}
function updateCastDiagnostic(){
  if(!diagnostic||!diagnostic.box.isConnected||!$('dlg').open)return;
  const {t,box,mediaLine,networkLine,primary,problem,intent,chromeLink,copyLink,chromeMessage,browser}=diagnostic;
  const status=P.cast.status(),changed=!intent?.tracks&&t!==current();
  const state=castControls(status,t,{use:S.use,room:!!R.room});
  mediaLine.textContent='현재 음원: '+(changed?'곡이 변경됐어요. 다시 확인해 주세요.':state.media.reason);
  const inApp=!browser.samsung&&P.remote.supported&&browser.android&&status.phase==='unsupported';
  networkLine.textContent=browser.samsung?'연결 방법: Chrome (삼성 인터넷은 Nest Mini를 찾지 못해요)':inApp?'연결 방법: 이 앱의 기기 선택 창':'Google Cast: '+status.reason;
  problem.textContent=status.requestError||'';
  problem.hidden=!status.requestError||browser.samsung;
  primary.hidden=browser.samsung||!state.canChoose||changed||!state.media.ok||Boolean(R.room);
  primary.textContent=status.phase==='no-devices'?'Google Cast 기기 선택 다시 시도':'Google Cast 기기 선택';
  box.dataset.castState=state.state;
  const canTransfer=browser.android&&(t?.source!=='local'||!browser.chrome||browser.standalone)&&state.media.ok&&!changed&&!R.room&&!status.connected&&!status.ending;
  chromeLink.hidden=copyLink.hidden=chromeMessage.hidden=!canTransfer;
  const preferred=browser.samsung||chromeFallback(browser,status,state.media);
  chromeLink.classList.toggle('alt',!preferred);
  chromeMessage.textContent=browser.samsung?'곡이 Chrome으로 넘어가요. Chrome에서 “Nest Mini에 연결”을 누르세요. 이 앱의 재생은 멈춰요.':inApp?'기기 선택 창이 안 열리거나 연결이 안 되면 Chrome으로 넘겨 들으세요. 이 앱의 재생은 멈춰요.':preferred?'Chrome에서 정상 연결되는 경우 이 브라우저 또는 설치 앱의 Cast 기능 차이일 수 있어요. 현재 곡과 위치를 Chrome으로 가져가세요. 원래 앱은 일시정지됩니다.':'Chrome 탭으로 현재 곡을 가져가면 원래 앱은 일시정지됩니다.';
  primary.classList.toggle('alt',preferred);
}
async function copyWaveRoomAddress(){
  const url=location.origin+'/';
  try{await navigator.clipboard.writeText(url);note('웨이브룸 주소를 복사했어요. Chrome 주소창에 붙여넣으세요.');}
  catch{sheet('웨이브룸 주소',h('p',{textContent:'주소를 길게 눌러 복사한 뒤 Chrome 주소창에 붙여넣으세요.'}),h('input',{type:'url',value:url,readOnly:true,onclick:e=>e.target.select()}));}
}
// The click itself opens Chrome. Never launch another browser automatically.
function transferHash(t,intent){
  if(R.room||P.cast.status().connected)return null;
  const same=current()&&uid(current())===uid(t);
  const active=same&&engine.loaded()&&uid(engine.loaded())===uid(t);
  const position=active?engine.position():same?P.savedPos():0;
  return encodeCastHandoff(t,{position,playing:intent?.play===true||Boolean(active&&(S.playing||S.want)),use:S.use});
}
function pauseForChrome(){
  if(S.playing||S.want||S.waiting){P.checkpoint(true);P.pause();}
}
function launchChromeHandoff(event,t,intent){
  if(!intent?.tracks&&current()!==t){event.preventDefault();return note('선택한 곡이 바뀌었어요. 다시 Cast 버튼을 눌러 주세요.');}
  const hash=transferHash(t,intent), url=hash&&chromeIntent(location.origin,hash);
  if(!url){event.preventDefault();return note('현재 곡을 Chrome으로 전달할 수 없어요. 다시 곡을 선택해 주세요.',true);}
  event.currentTarget.href=url;pauseForChrome();
  note('Chrome에서 이어 듣기 창을 확인하세요. 열리지 않으면 현재 곡 주소를 복사해 Chrome 주소창에 붙여넣으세요.');
}
async function copyCastHandoff(t,intent){
  if(!intent?.tracks&&current()!==t)return note('선택한 곡이 바뀌었어요. 다시 확인해 주세요.');
  const revision=P.playRevision();
  const hash=transferHash(t,intent),url=hash&&castHandoffUrl(location.origin,hash);
  if(!url)return note('이어 듣기 주소를 만들 수 없어요.',true);
  try{await navigator.clipboard.writeText(url);if(revision===P.playRevision())pauseForChrome();note('현재 곡 주소를 복사했어요. Chrome 주소창에 붙여넣으세요.');}
  catch{sheet('Chrome에서 현재 곡 이어 듣기',h('p',{textContent:'주소를 복사해 Chrome 주소창에 직접 붙여넣으세요. 원래 앱은 일시정지한 뒤 이동해 주세요.'}),h('input',{type:'url',value:url,readOnly:true,onclick:e=>e.target.select()}),h('button',{className:'btn alt',textContent:'원래 앱 일시정지',onclick:pauseForChrome}));}
}
let receiveEpoch=0;
async function showIncomingCastHandoff(ref){
  const epoch=++receiveEpoch;
  const body=h('div',{className:'cast-diagnostic'},h('p',{role:'status',textContent:'공식 음원 목록에서 같은 곡을 확인하는 중…'}));
  sheet('현재 곡 이어 듣기',body);
  try{
    const mine=ref.source==='local',result=mine?await importHandoffFile(ref,{addFiles,renameFile,localTracks,fileOf}):await resolveCastHandoff(ref,{api,use:S.use});
    if(mine&&result){body.replaceChildren(h('p',{role:'status',textContent:'파일을 받았어요. 스피커로 보낼 준비를 하는 중…'}));await P.prepareFileCast(result);}
    if(epoch!==receiveEpoch||!body.isConnected||!$('dlg').open)return;
    if(!result)throw new Error('미확인 곡');
    const {position,...t}=result;
    const choose=(toCast)=>{
      if(!P.canSendTrack(t))return note('현재 이용 모드에서 허용되지 않는 음원이에요.',true);
      if(P.cast.status().connected||R.room)return note('이 브라우저의 기존 스피커 또는 같이 듣기 연결을 먼저 해제해 주세요.',true);
      if(toCast){
        const st=P.cast.refresh();
        if(!['ready','no-devices'].includes(st.phase))return note(st.reason+' Chrome 일반 탭인지 확인해 주세요.',true);
      }
      if(!P.selectCastHandoff(t,position))return note('현재 곡을 가져오지 못했어요.',true);
      $('dlg').close();go('#/now',true);
      // Must stay in the user's click stack to open the official CAF chooser.
      if(toCast)P.requestCastIntent({play:ref.playing,allowDiscovery:true}).then(ok=>{if(!ok&&P.cast.status().requestError)hooks.castRequestFailed?.();});
      else P.resume();
    };
    body.replaceChildren(h('div',{className:'cast-diag-card'},h('b',{textContent:t.title}),h('p',{textContent:[t.artist,SOURCES[t.source].name].filter(Boolean).join(' · ')}),
      h('p',{textContent:'이어서 들을 위치: '+fmt(position)+' · '+(ref.playing?'재생':'일시정지')})),
      h('button',{className:'btn',type:'button',textContent:'Nest Mini에 연결',onclick:()=>choose(true)}),
      h('button',{className:'btn alt',type:'button',textContent:'휴대폰에서 재생',onclick:()=>choose(false)}),
      h('p',{textContent:'스피커는 Google의 기기 선택 창에서 선택하세요. 이 브라우저의 현재 재생목록은 선택 시 이 곡으로 교체됩니다. 원래 앱의 목록은 유지됩니다.'}),
      item('down','취소',()=>{}));
  }catch{
    if(epoch!==receiveEpoch||!body.isConnected||!$('dlg').open)return;
    body.replaceChildren(ref.source==='local'?h('p',{textContent:'파일을 가져오지 못했어요. 임시 주소가 지워졌을 수 있어요. 원래 앱에서 스피커 버튼을 다시 눌러 주세요.'}):h('p',{textContent:'공식 제공처에서 같은 곡을 확인하지 못했어요. 음원이 삭제되었거나 검색 결과가 달라졌을 수 있습니다. 다른 곡으로 자동 바꾸지 않아요.'}),
      ref.source!=='local'&&h('button',{className:'btn alt',textContent:'곡명으로 직접 검색',onclick:()=>{$('dlg').close();go('#/search/'+ref.source+'/'+encodeURIComponent(ref.title||ref.artist));}}),item('down','닫기',()=>{}));
  }
}
// 내 파일을 스피커가 열 수 있게 올리는 단계. 다 올리면 같은 창에 "Google Cast 기기 선택"이 나타남
function castFileBox(t,intent,target){
  if(!canUpload(t)||castTrackStatus(t,S.use).ok||R.room)return null;
  const line=h('p',{className:'cast-diag-line',role:'status',textContent:S.castFiles?'파일을 임시 주소에 잠시 올려 스피커로 보내요.':'파일이 웨이브룸 서버의 임시 주소에 잠시 올라가고, 스피커가 그 주소로 재생해요. 연결을 끊으면 바로, 늦어도 3시간 뒤에는 지워져요.'});
  const btn=h('button',{className:'btn',type:'button',textContent:'이 파일을 스피커로 듣기',onclick:()=>{
    btn.disabled=true;
    P.prepareFileCast(t,p=>{line.textContent=`스피커로 보낼 준비 중 ${p}%`;}).then(()=>{if(!btn.isConnected||!$('dlg').open)return;if(P.cast.status().connected)$('dlg').close();else castDiagnostic({t,intent,target});},e=>{btn.disabled=false;line.textContent=e.message;});
  }});
  if(browserDetails().samsung&&S.castFiles)queueMicrotask(()=>btn.click()); // 이미 동의했으면 바로 준비
  return h('div',{className:'cast-file'},btn,line);
}
// 설치한 앱이나 삼성 인터넷에서 바로 연결하는 단계
function remoteBox(t,browser,status){
  if(!P.remote.supported||!browser.android||browser.samsung||!castTrackStatus(t,S.use).ok||t!==current()||R.room||status.connected||(status.phase==='ready'&&browser.chrome&&!browser.standalone))return null;
  const line=h('p',{className:'cast-diag-line',role:'status',textContent:'스피커가 열 수 있는지 확인하는 중…'});
  const btn=h('button',{className:'btn',type:'button',disabled:true,textContent:'이 앱에서 스피커 선택',onclick:()=>{
    if(current()!==t)return castDiagnostic();
    P.promptRemote().then(m=>{if(P.remote.active()){if(btn.isConnected)$('dlg').close();}else if(m)line.textContent=m;});
  }});
  P.prepareRemote(t).then(ok=>{btn.disabled=!ok;line.textContent=ok?'누르면 휴대폰의 기기 선택 창이 열려요. Nest Mini를 고르세요.':'이 곡은 이 앱에서 스피커로 보낼 수 없어요. 15초보다 짧은 곡인지 확인하거나 Chrome 버튼을 이용해 주세요.';});
  return h('div',{className:'cast-file'},btn,line);
}
function castDiagnostic({t=current(),intent=null,target=null}={}){
  const browser=browserDetails(),status=P.cast.status();
  if(t?.source==='local'&&!status.connected)renewCastFile(t.id); // 곧 지워질 주소면 다시 올림
  const mode=browser.standalone?' · 홈 화면 앱(PWA)':'';
  const source=t?SOURCES[t.source]?.name||t.source:'선택 없음';
  const mediaLine=h('p',{className:'cast-diag-line'}),networkLine=h('p',{className:'cast-diag-line','role':'status'}),problem=h('p',{className:'cast-diag-error',hidden:true});
  const primary=h('button',{className:'btn',type:'button',hidden:true,onclick:()=>{
    if(!intent?.tracks&&current()!==t)return castDiagnostic();
    const st=P.cast.refresh(),control=castControls(st,t,{use:S.use,room:!!R.room});
    if(!control.canChoose||!control.media.ok)return updateCastDiagnostic();
    // Close the sheet and ask CAF directly from this real user gesture.
    $('dlg').close();
    P.requestCastIntent({...intent,play:intent?.play??false,allowDiscovery:true}).then(ok=>{if(!ok&&P.cast.status().requestError&&!$('dlg').open)castDiagnostic({t,intent,target});});
  }});
  const chromeLink=h('a',{className:'btn alt cast-diag-link',href:chromeIntent(location.origin)||'#',hidden:true,textContent:browser.samsung?'Chrome으로 보내서 듣기':'Chrome에서 현재 곡 이어 듣기',onclick:e=>launchChromeHandoff(e,t,intent)});
  const copyLink=h('button',{className:'btn alt',type:'button',hidden:true,textContent:'현재 곡 주소 복사',onclick:()=>copyCastHandoff(t,intent)});
  const chromeMessage=h('p',{className:'cast-diag-line',hidden:true});
  const box=h('div',{className:'cast-diagnostic'},h('div',{className:'cast-diag-card'},h('b',{textContent:'연결 상태 확인'}),h('p',{textContent:'브라우저: '+browser.name+mode}),h('p',{textContent:'선택한 곡: '+(t?.title||'없음')+' · '+source}),mediaLine,networkLine,intent?.expected&&h('p',{textContent:'요청한 스피커: '+intent.expected.name}),Boolean(R.room)&&h('p',{textContent:'같이 듣기 중에는 Cast를 연결할 수 없어요.'}),problem),
    remoteBox(t,browser,status),primary,castFileBox(t,intent,target),chromeMessage,chromeLink,
    browser.samsung&&h('div',{className:'cast-file'},h('a',{className:'btn alt cast-diag-link',href:chromeIntent(location.origin,'#/install')||'#',textContent:'Chrome용 앱으로 다시 설치하기'}),h('p',{className:'cast-diag-line',textContent:'Chrome으로 설치한 앱은 Chrome의 연결 기능을 그대로 써서, 매번 넘길 필요가 없어요.'})),
    copyLink,
    h('button',{className:'btn alt',type:'button',textContent:'연결 상태 다시 확인',onclick:()=>{P.cast.refresh({retry:true});updateCastDiagnostic();}}),
    status.connected&&item('castOff','휴대폰에서 이어 듣기',P.stopCast),
    browser.android&&!browser.chrome&&!browser.samsung&&!castTrackStatus(t,S.use).ok&&chromeIntent(location.origin)&&h('a',{className:'btn alt cast-diag-link',href:chromeIntent(location.origin),textContent:'Google Chrome에서 열기'}),
    h('button',{className:'btn alt',type:'button',textContent:'웨이브룸 주소 복사',onclick:copyWaveRoomAddress}),
    t&&!castTrackStatus(t,S.use).ok&&!canUpload(t)&&t.source!=='podcast'&&item('search','허가된 동일곡 후보 찾기',()=>openAlternatives(t,false,{castOnly:true,target})),
    t&&!castTrackStatus(t,S.use).ok&&!canUpload(t)&&item('search','전송 가능한 공개 오디오 찾기',()=>findCastAudio(t)),
    h('h3',{textContent:'Nest Mini 연결 방법'}),
    h('p',{textContent:'1. 휴대폰과 Nest Mini를 같은 Wi-Fi에 연결하고 Google Home 앱에서 스피커가 표시되는지 확인하세요.'}),
    h('p',{textContent:browser.samsung?'2. 위의 “Chrome으로 보내서 듣기”를 누르거나, Chrome용 앱으로 다시 설치하세요.':browser.webview||browser.standalone?'2. 위의 “이 앱에서 스피커 선택”을 누르세요. 기기 선택 창이 안 열리면 “Chrome에서 현재 곡 이어 듣기”를 누르세요.':'2. Cast를 지원하는 최신 Chrome에서 열고 기기 아이콘을 다시 누르세요.'}),
    h('h3',{textContent:'블루투스로 듣기'}),
    h('p',{textContent:'“헤이 구글, 블루투스 페어링”이라고 말한 뒤, 휴대폰 설정 → 블루투스에서 Nest Mini를 선택하세요. 연결되면 웨이브룸의 정상 재생 소리가 스피커에서 들려요.'}),
    h('a',{className:'cast-diag-link',href:'https://support.google.com/googlehome/answer/7381505?hl=ko',target:'_blank',rel:'noopener',textContent:'Google 공식 블루투스 연결 도움말'}),
    h('a',{className:'cast-diag-link',href:'https://support.google.com/googlecast/answer/3249268?hl=ko',target:'_blank',rel:'noopener',textContent:'Google Cast 기기 미발견 도움말'}),
    !status.connected&&item('refresh','페이지 새로고침 (재생 중이면 중단될 수 있어요)',()=>{P.checkpoint(true);location.reload();}),
    item('down','닫기',()=>{}));
  diagnostic={t,box,mediaLine,networkLine,problem,primary,intent,chromeLink,copyLink,chromeMessage,browser};
  sheet('Nest Mini · 스피커 연결',box);
  updateCastDiagnostic();
}
hooks.castHelp=castDiagnostic;
hooks.castRequestFailed=()=>{if(!$('dlg').open)castDiagnostic();};
async function findCastAudio(t){
  const r=route(),q=r.name==='search'&&r.args[1]?r.args[1]:t?.artist||t?.title||'피아노';
  const epoch=++voiceEpoch,revision=P.playRevision();
  note('전송 가능한 공개 오디오 검색 중: '+q);
  try{
    const out=await searchVoiceTracks(q,{sources:S.sources,search:searchTracks,castOnly:true,use:S.use,adFree:true});
    if(epoch!==voiceEpoch||revision!==P.playRevision())return;
    sheet('Cast 가능한 공개 오디오',h('p',{textContent:'현재 곡과 동일한 녹음을 보장하지 않는 검색 결과예요. 재생할 곡을 선택하세요.'}),
      !out.tracks.length&&h('p',{textContent:'전송 조건을 만족하는 결과가 없어요. 다른 검색어로 찾아보세요.'}),
      ...out.tracks.slice(0,12).map(track=>h('div',{className:'alt-choice'},h('b',{textContent:track.title+' · '+(track.artist||'')}),h('small',{textContent:SOURCES[track.source].name+' · '+(track.license||'제공처 이용 조건 확인')}),h('button',{className:'btn alt',type:'button',textContent:'이 음원 선택',onclick:()=>openCastIntent({tracks:[track],ctx:'Cast 가능 오디오',play:true})}))),
      item('search','검색 화면에서 직접 찾기',()=>go('#/search/all/'+encodeURIComponent(q))));
  }catch{note('공개 오디오를 찾지 못했어요. 다시 시도하세요.',true);}
}
function speakerSheet(){
  const status=P.cast.status(),favorite=S.favoriteSpeaker,recent=S.recentSpeaker;
  sheet('스피커 관리',
    h('p',{textContent:status.connected?'연결됨: '+status.name:status.reason}),
    item('info','Nest Mini 연결 상태 및 해결 방법',()=>castDiagnostic()),
    h('p',{textContent:favorite?'즐겨 쓰는 스피커: '+favorite.name:'저장된 즐겨 쓰는 스피커가 없어요.'}),
    recent&&h('p',{textContent:'최근 연결: '+recent.name}),
    status.connected&&status.device?.label&&item('heart',favorite&&sameReceiver(status.device,favorite)?'현재 스피커가 즐겨찾기에 저장됨':'현재 스피커 즐겨찾기 저장',()=>P.saveFavoriteSpeaker(),Boolean(favorite&&sameReceiver(status.device,favorite))),
    favorite&&item('trash','즐겨찾기 삭제',P.clearFavoriteSpeaker),
    current()&&item('cast',favorite?'즐겨 쓰는 스피커로 재생':'현재 곡 스피커로 보내기',()=>openCastIntent({target:favorite?{kind:'favorite'}:{kind:'speaker'},play:true})),
    current()&&recent&&(!favorite||!sameReceiver(recent,favorite))&&item('cast','최근 연결한 스피커로 재생',()=>openCastIntent({target:{kind:'recent'},play:true})),
    current()&&favorite&&item('cast','다른 스피커 선택',()=>{if(status.connected)return note('현재 연결을 해제한 후 기기를 선택해 주세요.');openCastIntent({target:{kind:'any'},play:true});}),
    status.connected&&item('castOff','휴대폰에서 이어 듣기',P.stopCast),
    h('p',{textContent:'스피커 이름과 식별 정보는 이 브라우저에만 저장됩니다. 신규 연결은 Google의 기기 선택 창에서 확인해야 해요.'}));
}
hooks.speakerSettings=speakerSheet;
function openCastIntent({tracks=null,index=0,ctx='',target=null,play=true,replaceOriginal=null}={}){
  if(R.room)return note('같이 듣기 방에서는 Cast를 사용할 수 없어요.',true);
  const status=P.cast.refresh(),t=tracks?tracks[index]:current();
  if(!t)return note('먼저 곡을 선택하거나 곡명으로 음성 명령해 주세요.');
  const resolved=target?.kind==='any'?{device:null,hint:'Google Cast 스피커'}:resolveCastTarget(target,preferences());
  if(resolved.missing)return note(resolved.hint,true);
  const intent={tracks,index,ctx,expected:resolved.device,play,replaceOriginal};
  if(!P.canSendTrack(t))return castDiagnostic({t,intent,target});
  if(!status.connected&&status.phase!=='ready')return castDiagnostic({t,intent,target});
  if(status.connected){
    if(resolved.device&&!sameReceiver(status.device,resolved.device)){
      sheet('다른 스피커에 연결되어 있어요',h('p',{textContent:status.name+' 연결 중 · 요청: '+resolved.hint}),h('p',{textContent:'현재 연결을 해제한 뒤 다시 명령해 주세요.'}),item('castOff','현재 연결 해제',P.stopCast));return;
    }
    $('dlg').close();return P.requestCastIntent(intent);
  }
  const submit=()=>{
    if(!tracks&&current()!==t)return note('현재 곡이 바뀌었어요. 다시 선택해 주세요.',true);
    // Direct click is required for the SDK chooser; no automatic device selection.
    P.requestCastIntent(intent).then(ok=>{if(!ok&&P.cast.status().requestError&&!$('dlg').open)castDiagnostic({t,intent,target});});
  };
  sheet('스피커로 전송',h('p',{textContent:t.title+' · '+(t.artist||SOURCES[t.source].name)}),
    h('p',{textContent:'선택할 스피커: '+resolved.hint}),h('p',{textContent:status.reason}),
    h('p',{textContent:'Google 기기 선택 창에서 스피커를 직접 선택해 주세요. 즐겨찾기와 다른 기기를 선택하면 전송하지 않아요.'}),
    item('cast','Google Cast 기기 선택',submit));
}
function rememberQuery(q){S.recent=[q,...S.recent.filter(x=>x!==q)].slice(0,10);keep('recent');}
async function voiceSearch(c,epoch){
  const q=c.query?.trim();if(!q)return note('곡명이나 아티스트를 말씀해 주세요.');
  if(c.type==='search'&&!c.play)return search(q,'all',false);
  if(parseYouTubeLink(q)&&c.type==='search')return search(q,'all',true);
  const revision=P.playRevision(),use=S.use,sourceIds=S.sources.join(',');
  const castOnly=c.type==='castSearch';
  if(castOnly&&R.room)return note('같이 듣기 방에서는 Cast를 사용할 수 없어요.',true);
  rememberQuery(q);if(!castOnly)go('#/search/all/'+encodeURIComponent(q));note('음성 명령 검색 중: '+q);
  const r=await searchVoiceTracks(q,{sources:S.sources,search:searchTracks,local:findLocal(q),adFree:S.adFree,castOnly,use,hasLocal:hasFile});
  if(epoch!==voiceEpoch||revision!==P.playRevision()||use!==S.use||sourceIds!==S.sources.join(','))return;
  if(!r.tracks.length)return note(castOnly?'허용된 스피커 전송용 오디오를 찾지 못했어요. 곡명을 다시 확인해 주세요.':r.failed?'일부 제공처에 연결하지 못했어요. 검색 결과를 확인해 주세요.':'재생 가능한 곡이 없어요.',true);
  const t=r.tracks[0];
  if(castOnly)return openCastIntent({tracks:r.tracks,ctx:'음성 검색 · '+q,target:c.target,play:true});
  note('검색 결과 재생: '+t.title+(t.artist?' · '+t.artist:''));
  P.playList(r.tracks,0,'음성 검색 · '+q);
}
async function voicePodcast(c,epoch){
  if(!c.query)return go('#/search/podcast');
  if(c.type==='castPodcast'&&R.room)return note('같이 듣기 중에는 Cast를 사용할 수 없어요.',true);
  const revision=P.playRevision(),[show]=await findShows(c.query);
  if(!show||epoch!==voiceEpoch||revision!==P.playRevision())return;
  let tracks=await episodes(show.id);
  if(epoch!==voiceEpoch||revision!==P.playRevision())return;
  if(c.type==='castPodcast'){tracks=tracks.filter(P.canSendTrack);if(!tracks.length)return note('스피커로 전송 가능한 팟캐스트가 없어요.');return openCastIntent({tracks,ctx:show.title,target:c.target,play:true});}
  if(tracks.length)P.playList(tracks,0,show.title);
}
async function run(text){
  const epoch=++voiceEpoch;altDialogEpoch++;P.cancelCastIntent();
  const c=parseVoiceCommand(text,preferences());
  try{
    if(c.type==='favoriteSave')return P.saveFavoriteSpeaker();
    if(c.type==='favoriteClear')return P.clearFavoriteSpeaker();
    if(c.type==='castDisconnect')return P.cast.status().connected?P.stopCast():note('연결된 스피커가 없어요.');
    if(c.type==='alternative')return openAlternatives(current(),false,{castOnly:c.castOnly});
    if(c.type==='castPlay')return openCastIntent({target:c.target,play:c.play});
    if(c.type==='castLiked'||c.type==='castDaily'){
      if(R.room)return note('같이 듣기 중에는 Cast를 사용할 수 없어요.');
      const revision=P.playRevision(),tracks=(c.type==='castLiked'?S.likes:(await daily()).tracks).filter(P.canSendTrack);
      if(epoch!==voiceEpoch||revision!==P.playRevision())return;
      if(!tracks.length)return note('스피커로 보낼 수 있는 곡이 없어요.');
      return openCastIntent({tracks,ctx:c.type==='castLiked'?'좋아요 · Cast':'오늘의 추천 · Cast',target:c.target});
    }
    if(c.type==='castSearch'||c.type==='search')return await voiceSearch(c,epoch);
    if(c.type==='castPodcast'||c.type==='podcast')return await voicePodcast(c,epoch);
    if(c.target){
      const status=P.cast.status(),resolved=resolveCastTarget(c.target,preferences());
      if(resolved.missing||!status.connected||resolved.device&&!sameReceiver(status.device,resolved.device))return note(resolved.missing?resolved.hint:'요청한 스피커가 연결되어 있지 않아요. 먼저 연결해 주세요.',true);
    }
    const act={
      next:()=>step(1),prev:()=>step(-1),pause:P.pause,resume:P.resume,mute:P.mute,
      forward:()=>seek(engine.position()+15),back:()=>seek(engine.position()-15),
      volumeUp:()=>P.setVolume(S.volume+15),volumeDown:()=>P.setVolume(S.volume-15),volume:()=>P.setVolume(c.value),
      shuffle:P.flipShuffle,repeat:P.flipRepeat,like:()=>P.like(current()),
      liked:()=>S.likes.length?P.playAll(S.likes,'좋아요 한 곡'):note('아직 좋아요 한 곡이 없어요.'),
      daily:async()=>{const revision=P.playRevision();go('#/daily');const d=await daily();if(epoch===voiceEpoch&&revision===P.playRevision())P.playAll(d.tracks,today().title);},
      sleep:()=>P.setSleep(c.value),together:P.askHost,none:()=>note('잘 못 들었어요. 다시 말해 주세요.')
    };
    return await act[c.type]?.();
  }catch(e){if(epoch===voiceEpoch)note(e?.message||'음성 명령을 실행할 수 없어요.',true);}
}
const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
let rec=null;
function micState(on){for(const id of ['mic','now-mic'])$(id).setAttribute('aria-pressed',String(on));}
function voiceCommandSheet(){
  ask('음성·텍스트 명령',[{label:'명령',ph:'예: 네스트 미니로 재즈 틀어줘',max:160}],'실행',text=>run(text),'예: 아이유 검색해 줘 / 재즈 틀어줘 / 즐겨찾기 스피커로 음악 틀어줘 / 대체 음원 찾아줘');
}
hooks.voiceCommands=voiceCommandSheet;
function startSpeech(){
  if(!Rec){note('이 브라우저에서는 음성 인식을 사용할 수 없어요. 텍스트 명령을 입력하세요.',true);return voiceCommandSheet();}
  if(isPageHidden())return;
  if(rec){rec.stop();return;}
  // Don't pause or restart an unrelated song and don't play any silent unlock audio.
  voiceEpoch++;altDialogEpoch++;P.cancelCastIntent();
  let final='',errored=false;
  const instance=new Rec();rec=instance;
  Object.assign(instance,{lang:'ko-KR',continuous:false,interimResults:true,maxAlternatives:1});
  instance.onresult=e=>{const result=recognitionText(e.results);final=result.final;note('“'+result.preview+'”');};
  instance.onerror=e=>{errored=true;note(/not-allowed|service-not-allowed/.test(e.error)?'마이크 접근 권한을 확인해 주세요.':'음성 인식이 중단됐어요. 텍스트 명령도 사용할 수 있어요.',true);};
  instance.onend=()=>{if(rec!==instance)return;rec=null;micState(false);if(final&&!errored&&!isPageHidden())run(final);else if(!errored)note('명령을 듣지 못했어요. 다시 시도해 주세요.');};
  micState(true);note('듣고 있어요. “네스트 미니로 재즈 틀어줘”처럼 말해 주세요.');
  try{instance.start();}catch{rec=null;micState(false);voiceCommandSheet();}
}
$('mic').onclick=$('now-mic').onclick=startSpeech;
document.addEventListener('visibilitychange',()=>{if(isPageHidden()&&rec){const r=rec;rec=null;micState(false);try{r.abort();}catch{}}});
/* ========== 단축키 ========== */
addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || $('dlg').open || e.target.closest?.('input, textarea, select')) return;
  if (e.key === '/') { e.preventDefault(); if (now()) history.back(); go('#/search'); setTimeout(() => document.querySelector('.find input')?.focus(), 60); return; }
  if (!current() || (e.key === ' ' && e.target.closest?.('button, a'))) return;
  const act = { ' ': P.toggle, ArrowLeft: () => seek(engine.position() - 10), ArrowRight: () => seek(engine.position() + 10), ArrowUp: () => P.setVolume(S.volume + 5), ArrowDown: () => P.setVolume(S.volume - 5), m: P.mute, n: () => step(1), p: () => step(-1) }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (act) { e.preventDefault(); act(); }
});

/* ========== 파일 끌어다 놓기 ========== */
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); document.body.classList.add('drop'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); document.body.classList.remove('drop'); P.takeFiles([...e.dataTransfer.files]); });

/* ========== 연결 ========== */
Object.assign(hooks, { paint, render, go, route, search, radio: radioTracks, stationPlayed: countStation });
$('dlg').onclick = (e) => { if (e.target === $('dlg')) $('dlg').close(); };
$('create').onclick = () => {
  const old = P.lastRoom();
  sheet('만들기', item('library', '새 플레이리스트', () => P.newPlaylist()), item('file', '내 파일 추가', () => P.chooseFiles()), item('people', R.room ? '듣고 있는 방 열기' : '같이 듣기 시작', P.askHost), !R.room && item('link', '코드로 참여', () => P.askJoin()), old && item('refresh', '듣던 방 다시 들어가기', () => P.openRoom(old)));
};
$('mini-open').onclick = () => go('#/now');
$('now-close').onclick = () => history.back();
$('now-more').onclick = () => trackMenu(current());
$('now-like').onclick = $('mini-like').onclick = () => P.like(current());
$('credit-more').onclick = () => creditSheet(current());
$('t-room').onclick = $('mini-room').onclick = P.askHost;
$('t-sleep').onclick = sleepMenu;
$('t-share').onclick = () => { const t = current(); if (R.room) P.invite(); else if (t.link) share(t.title, t.link); else P.shareFile(t); };
$('t-queue').onclick = () => go('#/queue');
$('t-mute').onclick = P.mute;
$('volume').oninput = (e) => P.setVolume(Number(e.target.value));
if (/iP(hone|ad|od)/.test(navigator.userAgent)) document.body.classList.add('ios'); // 아이폰은 기기 버튼으로 음량 조절
addEventListener('offline', () => note('인터넷이 끊겼어요. 내 파일은 계속 들을 수 있어요.', true));

// 유튜브 정보는 30일 넘게 보관하지 않고 새로 받아 옴
async function refreshSaved() {
  const lists = () => [S.likes, S.history, ...S.playlists.map((p) => p.tracks)];
  const old = [...new Set(lists().flat().filter((t) => t.source === 'youtube' && !(Date.now() - t.savedAt < 25 * 864e5)).map((t) => t.id))].slice(0, 50);
  if (!old.length) return;
  try {
    const fresh = new Map((await api(`/api/resolve?v=${old.join(',')}`)).map((t) => [t.id, P.slim(t)]));
    const fix = (ts) => ts.flatMap((t) => (t.source !== 'youtube' || !old.includes(t.id) ? [t] : fresh.has(t.id) ? [fresh.get(t.id)] : []));
    S.likes = fix(S.likes); S.history = fix(S.history); S.playlists.forEach((p) => { p.tracks = fix(p.tracks); });
    ['likes', 'history', 'playlists'].forEach(keep);
    render();
  } catch { /* 다음 접속 때 다시 시도 */ }
}
// Jamendo 곡 정보도 25일이 지나면 새로 받고, 내려간 곡은 뺌
async function refreshJamendo() {
  if (!S.sources.includes('jamendo')) return;
  const lists = () => [S.likes, S.history, ...S.playlists.map((p) => p.tracks)];
  const old = [...new Set(lists().flat().filter((t) => t.source === 'jamendo' && !(Date.now() - t.savedAt < 25 * 864e5)).map((t) => t.id))].slice(0, 50);
  if (!old.length) return;
  try {
    const fresh = new Map((await refreshTracks('jamendo', old)).map((t) => [t.id, P.slim(t)]));
    const fix = (ts) => ts.flatMap((t) => (t.source !== 'jamendo' || !old.includes(t.id) ? [t] : fresh.has(t.id) ? [fresh.get(t.id)] : []));
    S.likes = fix(S.likes); S.history = fix(S.history); S.playlists.forEach((p) => { p.tracks = fix(p.tracks); });
    ['likes', 'history', 'playlists'].forEach(keep);
  } catch { /* 다음 접속 때 다시 시도 */ }
}
// 켜져 있는 소스 확인. 실패하면 지난번에 알던 목록을 그대로 씀
export async function syncSources() {
  try {
    const ids = (await loadSources()).filter((id) => SOURCES[id]);
    if (ids.length && ids.join() !== S.sources.join()) { S.sources = ids; store.set('sources', ids); paint(); if (['search', 'home'].includes(route().name) && !now()) render(); }
  } catch { /* 지난 목록 사용 */ }
}
hooks.syncSources = syncSources;
engine.setVolume(S.volume); engine.setRate(S.rate);
if (current()?.source === 'youtube'&&!P.lockApplies()) engine.prepareYouTube();
const code = new URLSearchParams(location.search).get('room');
// 첫 실행이면 취향 고르기부터. 방 초대 링크로 왔거나 다른 화면을 직접 연 경우에는 방해하지 않음
if (needsTaste() && !code && /^(#\/home|#\/?)?$/.test(location.hash)) history.replaceState(null, '', '#/taste');
onRoute(); if (!shown) render();
P.cast.init();
const refreshCast=()=>{if(!isPageHidden())P.cast.refresh();};
addEventListener('focus',refreshCast);
addEventListener('pageshow',refreshCast);
addEventListener('online',refreshCast);
document.addEventListener('visibilitychange',refreshCast);
P.wakeFiles();
syncSources().then(refreshJamendo);
refreshSaved();
if (code) { history.replaceState(null, '', `/${location.hash}`); P.askJoin(code.toUpperCase().slice(0, 6)); }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
