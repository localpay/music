// 앱의 시작점: 화면 이동, 재생 화면 그리기, 검색, 음성, 단축키, 설치
import { $, artOf, fmt, h, ic, item, note, setIcon, share, sheet } from './ui.js';
import { api, episodes, findShows, loadSources, refreshTracks, resolveLink, searchTracks } from './data.js';
import { findLocal, hasFile } from './local-files.js';
import { parseCommand, parseYouTubeLink } from './commands.js';
import { SOURCES, badgeOf, uid, unlabeled } from './sources.js';
import { store } from './storage.js';
import { lookupAlternatives } from './alternatives.js';
import * as P from './player.js';
import { R, S, current, engine, hooks, keep, seek, step } from './player.js';
import { NAV, VIEWS, continueCard, daily, creditSheet, needsTaste, today, trackMenu } from './views.js';

const now = () => document.body.classList.contains('now');

/* ========== 재생 화면 ========== */
for (const [id, n] of Object.entries({ 'now-close': 'down', 'now-more': 'more', 'now-like': 'heart', 't-room': 'people', 't-sleep': 'timer', 't-share': 'share', 't-queue': 'queue', 'mini-room': 'people', 'mini-like': 'heart', mic: 'mic' })) setIcon($(id), n);
$('create').append(ic('plus'), '만들기');
for (const [k, n] of [['home', '홈'], ['search', '검색'], ['library', '내 라이브러리']]) document.querySelector(`[data-nav=${k}]`).append(ic(k), n);

function button(id, icon, label, fn, pressed) {
  const b = $(id), text = icon.endsWith('x');
  b.classList.toggle('rate', text);
  if (text) { b.dataset.ic = icon; b.textContent = icon; } else setIcon(b, icon);
  b.setAttribute('aria-label', label); b.onclick = fn; b.disabled = false;
  if (pressed === undefined) b.removeAttribute('aria-pressed'); else b.setAttribute('aria-pressed', pressed);
}
const setImg = (el, src) => { if (el.getAttribute('src') !== src) el.src = src; };

// 현재 곡을 바꾸면 자동 탐색. 결과가 늦게 도착해도 다른 곡에는 표시되지 않음.
let altKey = '', altResult = null, altPending = false;
const altJobs = new Map();
const altFor = (t) => [uid(t),t.title,t.artist,t.duration,S.use,S.sources.join(',')].join('|');
function findAlternatives(t, retry = false) {
  const key = altFor(t), old = altJobs.get(key);
  if (!retry && old && Date.now() - old.at < 300000) return old.job;
  const job = lookupAlternatives(t,S.sources,searchTracks,S.use);
  altJobs.set(key,{at:Date.now(),job});
  if (altJobs.size>40) altJobs.delete(altJobs.keys().next().value);
  return job;
}
const altText = (r) => !r ? '허가된 대체 음원 자동 탐색 중…' : r.insufficient ? '곡 정보가 부족해 동일곡을 대조할 수 없어요.' : r.matches.length ? '동일곡 후보 ' + r.matches.length + '개 · 라이선스 표시 확인' : r.failed ? '일부 소스 응답 없음 · 확인된 후보가 없어요.' : '조건이 일치하는 허가된 대체 음원이 없어요.';
function paintAlternatives(t) {
  const box=$('alt-box'), yt=t?.source==='youtube';
  box.hidden=!yt;
  if (!yt) { altKey=''; altResult=null; return; }
  $('yt-open').href='https://www.youtube.com/watch?v='+encodeURIComponent(t.id);
  const key=altFor(t);
  if (key!==altKey) {
    altKey=key; altResult=null; altPending=true;
    findAlternatives(t).then(r=>{if(altKey!==key||!current()||altFor(current())!==key)return;altResult=r;altPending=false;paintAlternatives(t);});
  }
  $('alt-status').textContent=altText(altResult);
  $('alt-open').hidden=altPending || !altResult || !altResult.matches.length;
}
function showAlternatives(t,r) {
  const body = h('div', {className:'alt-results'},h('p',{textContent:altText(r)}),
    r.matches.length && h('p',{textContent:'제목·아티스트·길이가 일치하는 후보입니다. 동일 녹음 및 권리 여부는 원본 출처의 라이선스에서 확인하세요. 자동으로 교체하지 않습니다.'}),
    ...r.matches.map(c=>h('div',{className:'alt-choice'},h('b',{textContent:c.title+' · '+c.artist}),h('small',{textContent:SOURCES[c.source].name+' · '+c.license+' · '+fmt(c.duration)}),h('a',{href:c.link,target:'_blank',rel:'noopener',textContent:'원본 및 라이선스 확인'}),h('button',{className:'btn alt',type:'button',textContent:'이 음원 재생',onclick:()=>{ $('dlg').close(); if(current()===t&&!R.room) P.replaceCurrent(c,t); else P.playList([c],0,'허가된 대체 음원 후보'); }}))),
    r.failed && h('button',{className:'btn alt',type:'button',textContent:'다시 찾아보기',onclick:()=>openAlternatives(t,true)}));
  sheet('허가된 대체 음원',body);
}
async function openAlternatives(t,retry=false) {
  if (!t) return;
  note('허가된 대체 음원을 찾는 중이에요.');
  showAlternatives(t,await findAlternatives(t,retry));
}
hooks.alternatives=openAlternatives;
$('alt-open').onclick=()=>{if(current()&&altResult)showAlternatives(current(),altResult);};
function paintCast(t) {
  const status=P.cast.status(), hint=P.castHint(t), enabled=P.castEnabled(t);
  for (const id of ['mini-cast','t-cast']) {
    const b=$(id);setIcon(b,'cast');b.disabled=!enabled;b.title=hint;
    b.setAttribute('aria-label',status.connected?'Cast 연결 해제: '+status.name:'스피커로 전송: '+hint);
    b.setAttribute('aria-pressed',status.connected);
    b.onclick=P.castAction;
  }
  $('cast-status').textContent=status.connected?status.name+' · '+(enabled?'스피커에서 재생':hint):hint;
  $('cast-disconnect').hidden=!status.connected;
  $('cast-disconnect').onclick=P.stopCast;
  $('mini-cast-disconnect').hidden=!status.connected||enabled;
  setIcon($('mini-cast-disconnect'),'castOff');$('mini-cast-disconnect').onclick=P.stopCast;
}
function paint() {
  const t = current(), yt = t?.source === 'youtube', pod = t?.source === 'podcast', open = now();
  $('mini').hidden = !t;
  paintCast(t);
  paintAlternatives(t);
  // 유튜브는 재생 중 항상 보이는 창에서만 재생. 창이 꺼지는 것은 멈췄을 때뿐
  $('window').classList.toggle('off', !(yt && (S.want || open)));
  document.body.classList.toggle('float', Boolean(yt && S.want));
  document.body.classList.toggle('has', Boolean(t));
  $('slot').classList.toggle('yt', Boolean(yt));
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
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = on ? 'playing' : 'paused';
  setImg($('mini-art'), artOf(t)); setImg($('now-art'), artOf(t));
  $('mini-title').textContent = $('now-title').textContent = t.title;
  $('mini-artist').textContent = P.cast.status().connected ? P.cast.status().name+' · '+(S.waiting?'불러오는 중':S.playing?'스피커 재생':'연결됨') : S.waiting ? '불러오는 중' : t.artist || SOURCES[t.source].name;
  const a = $('now-artist');
  a.textContent = [t.artist, t.link && `${SOURCES[t.source].site}에서 보기`].filter(Boolean).join(' · ');
  if (t.link) a.href = t.link; else a.removeAttribute('href');
  $('now-badge').textContent = badgeOf(t); $('now-badge').className = `badge ${unlabeled(t) ? 'plain' : t.source}`;
  $('credit-more').hidden = !SOURCES[t.source].site || pod || yt; $('credit-lic').hidden = !t.license;
  const lic = $('credit-lic');
  lic.textContent = t.license || '';
  if (t.licenseUrl) lic.href = t.licenseUrl; else lic.removeAttribute('href');
  $('now-from').textContent = R.room ? '같이 듣는 중' : pod ? '팟캐스트에서 재생' : '재생 중';
  $('now-ctx').textContent = R.room ? S.ctx : pod ? t.artist : S.ctx || '재생목록';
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
function times(p, d) { $('cur').textContent = fmt(p); $('dur').textContent = current()?.source === 'podcast' && d ? `-${fmt(d - p)}` : fmt(d); }
function tick() {
  const t = current();
  if (!t || scrubbing) return;
  const loaded = engine.loaded(), d = loaded ? engine.duration() : t.duration || 0, p = loaded ? engine.position() : P.savedPos() || S.podPos[t.id] || 0;
  $('seek').max = Math.floor(d); $('seek').value = p; $('seek').setAttribute('aria-valuetext', `${fmt(p)} / ${fmt(d)}`);
  times(p, d);
  $('mini-bar').style.setProperty('--p', `${d ? Math.min(100, (p / d) * 100) : 0}%`);
  if (t.source === 'podcast' && S.playing && p > 10) S.podPos[t.id] = Math.floor(p);
  if (S.playing && loaded?.source !== 'youtube' && d >= p) try { navigator.mediaSession?.setPositionState?.({ duration: d, position: p, playbackRate: t.source === 'podcast' && !R.room && !engine.isCast() ? S.rate : 1 }); } catch { /* 미지원 */ }
}
setInterval(tick, 500);
const savePod = () => { S.podPos = Object.fromEntries(Object.entries(S.podPos).slice(-100)); keep('podPos'); };
setInterval(() => { if (!S.playing) return; P.savePos(); if (current()?.source === 'podcast') savePod(); }, 5000);
addEventListener('pagehide', () => { P.savePos(); savePod(); });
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
    if (link) { // 링크를 직접 붙여넣은 경우에만 토글과 상관없이 유튜브 재생
      engine.prepareYouTube();
      note('YouTube 링크를 여는 중이에요.');
      const ts = await resolveLink(link);
      if (ts[0]?.title === 'YouTube 영상' && !ts[0].artist) note('검색 API 키가 없어 공식 플레이어로 영상 링크만 열어요.');
      if (!ts.length) return note('외부 재생이 허용되지 않은 영상이에요. YouTube에서 열어 주세요.', true);
      if (link.list && R.room) return P.playAll(ts);
      return P.playList(ts, link.v ? Math.max(0, ts.findIndex((t) => t.id === link.v)) : 0, 'YouTube 링크');
    }
    if (/^https?:\/\//i.test(q)) return note(/youtu/.test(q) ? 'YouTube 주소가 올바르지 않아요. 영상 주소를 다시 확인해 주세요.' : '주소로는 YouTube 링크만 열 수 있어요.', true);
    S.recent = [q, ...S.recent.filter((x) => x !== q)].slice(0, 10); keep('recent');
    go(`#/search/${source}/${encodeURIComponent(q)}`);
    if (!play) return;
    if (source === 'podcast') { const [p] = await findShows(q); if (p) P.playList(await episodes(p.id), 0, p.title); return; }
    // 재생 순서: 내 파일 → 광고 없는 음원 → (토글을 껐을 때만) 유튜브
    const mine = findLocal(q).filter((t) => hasFile(t.id));
    let ts = mine;
    for (const id of S.sources) { if (ts.length) break; try { ts = await searchTracks(id, q); } catch { /* 다음 소스로 */ } }
    if (!ts.length && !S.adFree) ts = await searchTracks('youtube', q);
    if (ts.length) P.playList(ts, 0, `"${q}" 검색`); else note('광고 없는 곡 중에는 없어요. 다른 말로 찾아 보세요.');
  } catch (e) { note(e.message, true); }
}

/* ========== 음성 명령 ========== */
function run(text) {
  const c = parseCommand(text);
  const act = {
    next: () => step(1), prev: () => step(-1), pause: P.pause, resume: P.resume, mute: P.mute,
    forward: () => seek(engine.position() + 15), back: () => seek(engine.position() - 15),
    volumeUp: () => P.setVolume(S.volume + 15), volumeDown: () => P.setVolume(S.volume - 15), volume: () => P.setVolume(c.value),
    shuffle: P.flipShuffle, repeat: P.flipRepeat, like: () => P.like(current()),
    liked: () => (S.likes.length ? P.playAll(S.likes, '좋아요 한 곡') : note('아직 좋아요 한 곡이 없어요.')),
    daily: () => { go('#/daily'); daily().then((d) => P.playAll(d.tracks, today().title), (e) => note(e.message, true)); },
    sleep: () => P.setSleep(c.value), together: P.askHost,
    podcast: () => (c.query ? search(c.query, 'podcast', true) : go('#/search/podcast')),
    search: () => search(c.query, 'all', c.play), none: () => note('잘 못 들었어요. 다시 말해 주세요.'),
  };
  act[c.type]();
  return c;
}
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
$('mic').onclick = () => {
  if (!Rec) return note('이 브라우저는 음성 인식을 지원하지 않아요. 크롬이나 사파리에서 열어 주세요.', true);
  if (rec) return rec.stop();
  engine.unlock();
  const was = S.playing;
  if (was) engine.pause(); // 노래가 마이크로 들어가지 않게 내 기기만 잠시 멈춤
  let heard = '', errored = false;
  rec = new Rec();
  Object.assign(rec, { lang: 'ko-KR', interimResults: true, maxAlternatives: 1 });
  rec.onresult = (e) => { heard = [...e.results].map((r) => r[0].transcript).join(''); note(`"${heard}"`); };
  rec.onerror = (e) => { errored = true; note(/not-allowed/.test(e.error) ? '마이크 사용이 막혀 있어요. 브라우저 설정에서 허용해 주세요.' : '잘 못 들었어요. 다시 말해 주세요.', true); };
  rec.onend = () => {
    rec = null; $('mic').setAttribute('aria-pressed', 'false');
    let c = { type: 'none' };
    if (heard) c = run(heard); else if (!errored) note('잘 못 들었어요. 다시 말해 주세요.');
    if (was && !['pause', 'next', 'prev', 'resume'].includes(c.type)) engine.play();
  };
  $('mic').setAttribute('aria-pressed', 'true');
  note('듣고 있어요. "비 오는 날 재즈 틀어줘"처럼 말해 주세요.');
  try { rec.start(); } catch { rec = null; $('mic').setAttribute('aria-pressed', 'false'); }
};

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
Object.assign(hooks, { paint, render, go, route, search });
$('dlg').onclick = (e) => { if (e.target === $('dlg')) $('dlg').close(); };
$('create').onclick = () => {
  const old = P.lastRoom();
  sheet('만들기', item('library', '새 플레이리스트', () => P.newPlaylist()), item('file', '내 파일 추가', () => P.chooseFiles()), item('people', R.room ? '듣고 있는 방 열기' : '같이 듣기 시작', P.askHost), !R.room && item('link', '코드로 참여', () => P.askJoin()), old && item('refresh', `듣던 방 다시 들어가기 (${old})`, () => P.askJoin(old)));
};
$('mini-open').onclick = () => go('#/now');
$('now-close').onclick = () => history.back();
$('now-more').onclick = () => trackMenu(current());
$('now-like').onclick = $('mini-like').onclick = () => P.like(current());
$('credit-more').onclick = () => creditSheet(current());
$('t-room').onclick = $('mini-room').onclick = P.askHost;
$('t-sleep').onclick = sleepMenu;
$('t-share').onclick = () => { const t = current(); if (R.room) P.invite(); else if (t.link) share(t.title, t.link); else note('내 파일은 링크로 공유할 수 없어요.'); };
$('t-queue').onclick = () => go('#/queue');
$('t-mute').onclick = P.mute;
$('volume').oninput = (e) => P.setVolume(Number(e.target.value));
if ('mediaSession' in navigator) {
  const on = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { /* 미지원 */ } };
  on('play', P.resume); on('pause', P.pause); on('nexttrack', () => step(1)); on('previoustrack', () => step(-1));
  on('seekbackward', () => seek(engine.position() - 15)); on('seekforward', () => seek(engine.position() + 15)); on('seekto', (d) => seek(d.seekTime));
}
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
if (current()?.source === 'youtube') engine.prepareYouTube();
const code = new URLSearchParams(location.search).get('room');
// 첫 실행이면 취향 고르기부터. 방 초대 링크로 왔거나 다른 화면을 직접 연 경우에는 방해하지 않음
if (needsTaste() && !code && /^(#\/home|#\/?)?$/.test(location.hash)) history.replaceState(null, '', '#/taste');
onRoute(); if (!shown) render();
P.cast.init();
syncSources().then(refreshJamendo);
refreshSaved();
if (code) { history.replaceState(null, '', `/${location.hash}`); P.askJoin(code.toUpperCase().slice(0, 6)); }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
