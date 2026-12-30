// 화면별 내용. 각 함수는 요소 목록을 돌려주고, 재생은 player.js에 맡깁니다.
import { $, ask, artOf, cover, fmt, h, hash, ib, ic, item, note, pickFiles, saveFile, share, shareWithImage, sheet, sky, total } from './ui.js';
import { api, episodes, bookChapters, findBooks, findShows, findStations, genreTracks, latestTracks, mapped, mixTracks, pool, setUse, soon, searchRadio, searchTracks, songRadio, suggestKeywords, topShows, trending, underground } from './data.js';
import { LANGS, artOfBook, filterChapters, knownTitle } from './books.js';
import { roomText } from './rooms.js';
import { youtubeMusicRadio } from './radio.js';
import { outsideLinks } from './outside.js';
import { findLocal, forgetFile, hasFile, keptBytes, localTracks, matchLocal, renameFile } from './local-files.js';
import { ACTIVITIES, GENRES, MIXES, daypart } from './mixes.js';
import { genreName, logRecs, newest, orderMixes, pick, resumeOf, similarPlan, tasteOf, weekKey } from './recommend.js';
import { searchOutcome } from './search-state.js';
import { searchBox } from './search-suggest-view.js';
import { trackAllowedForSuggestion } from './suggestions.js';
import { USES, licenseOf, allowedFor } from './license.js';
import { isSpoken, MUSIC, SOURCES, badgeOf, balance, dedupe, dedupeSongs, isAdFree, isMusic, showBadges, uid, unlabeled } from './sources.js';
import { MOODS, MOOD_COUNT, PICK_GENRES, makeTaste, shouldOnboard } from './taste.js';
import { exportPlaylists, importPlaylists, newId, store, freshCache } from './storage.js';
import * as P from './player.js';
import { R, S, current, engine, hooks, keep } from './player.js';

const go = (to, replace) => hooks.go(to, replace);
const render = () => hooks.render();

/* ---------- 조각 ---------- */
const sec = (title, ...kids) => h('section', { className: 'sec' }, h('h2', { textContent: title }), ...kids);
const shelf = (...kids) => h('div', { className: 'shelf' }, ...kids);
const chip = (text, onclick, { icon, on, cls = '' } = {}) => { const b = h('button', { className: `chip ${cls}`, type: 'button', onclick }, icon && ic(icon), text); if (on !== undefined) b.setAttribute('aria-pressed', on); return b; };
const act = (icon, text, fn) => h(typeof fn === 'string' ? 'a' : 'button', { className: 'btn alt', ...(typeof fn === 'string' ? { href: fn } : { type: 'button', onclick: fn }) }, ic(icon), text);
// 빈 화면에는 항상 다음에 할 일을 함께 보여 줌
const empty = (t, ...next) => h('div', { className: 'empty' }, h('p', { textContent: t }), next.length > 0 && h('div', { className: 'next' }, next));
const toDaily = () => act('play', '오늘의 플레이리스트', '#/daily');
const toSearch = () => act('search', '곡 찾기', '#/search');
const none = (q) => empty(`"${q}" 결과가 없어요. 다른 말로 찾아 보세요.`, toSearch(), toDaily());
const image = (src) => h('img', { alt: '', loading: 'lazy', decoding: 'async', onerror() { this.onerror = null; this.src = '/icon.svg'; }, src: src || '/icon.svg' });
// 곡 그림을 불러오지 못하면 로고 대신 곡마다 다른 무늬로
const trackImage = (t) => { const e = image(artOf(t)); if (t.art) e.onerror = () => { e.onerror = null; e.src = artOf({ ...t, art: '' }); }; return e; };
const card = (inner, title, sub, act) => h(typeof act === 'string' ? 'a' : 'button', { className: 'card', ...(typeof act === 'string' ? { href: act } : { type: 'button', onclick: act }) }, inner, title && h('b', { textContent: title }), h('small', { textContent: sub }));
const mixCard = (m, why) => card(cover(m.id, m.title, m), '', why || m.desc, `#/mix/${m.id}`);
let showInfo = null;
const showCard = (p) => { const c = card(image(p.art), p.title, p.artist, `#/podcast/${p.id}`); c.onclick = () => { showInfo = p; }; return c; };
const trackCards = (ts, ctx, n = 14) => shelf(ts.slice(0, n).map((t, i) => card(trackImage(t), t.title, t.artist || SOURCES[t.source].name, () => P.playList(ts, i, ctx))));
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
// 실제 카드·곡 줄과 같은 크기의 자리 표시
const bone = (cls) => h('i', { className: `bone ${cls}` });
const boneCard = () => h('div', { className: 'card' }, bone('pic1'), bone('line'), bone('line short'));
const SKELETON = {
  cards: () => shelf(times(6, boneCard)),
  grid: () => h('div', { className: 'grid' }, times(6, boneCard)),
  rows: () => times(6, () => h('div', { className: 'row' }, bone('thumb'), h('span', {}, bone('line'), bone('line short')))),
};
const skeleton = (kind) => h('div', { className: 'loading', role: 'status', 'aria-label': '불러오는 중' }, SKELETON[kind]());
// 나중에 채워지는 영역. 저장본이 있으면 먼저 보여 주고 새로고침하며, 실패하면 이 영역만 다시 시도
const sameList = (a, b) => JSON.stringify([].concat(a).map((x) => x.id ?? x)) === JSON.stringify([].concat(b).map((x) => x.id ?? x));
function later(make, build, { kind = 'rows', onData, onFail } = {}) {
  const box = h('div', { className: 'later' });
  const bar = (text, retry) => h('div', { className: 'stale', role: 'status' }, h('span', { textContent: text }), retry && chip('다시 시도', run, { icon: 'refresh' }));
  const fill = (d, top) => { onData?.(d); box.replaceChildren(...[top, build(d)].flat(3).filter(Boolean)); hooks.paint(); };
  function run() {
    const p = make(), old = !p.done && p.stale;
    box.setAttribute('aria-busy', 'true');
    if (old) fill(old, bar('지난번에 불러온 목록이에요. 새로 확인하고 있어요.')); else box.replaceChildren(skeleton(kind));
    p.then((d) => { box.removeAttribute('aria-busy'); if (old && sameList(old, d)) box.querySelector('.stale')?.remove(); else fill(d); }, (e) => {
      box.removeAttribute('aria-busy');
      if (old) box.querySelector('.stale')?.replaceWith(bar(`${e.message} 지난번 목록을 보여 드려요.`, true));
      else { onFail?.(e); box.replaceChildren(h('div', { className: 'empty' }, h('p', { textContent: e.message }), h('div', { className: 'next' }, act('refresh', '다시 시도', run)))); }
    });
  }
  run();
  return box;
}
const badge = (t) => h('em', { className: `badge ${unlabeled(t) ? 'plain' : t.source}`, textContent: badgeOf(t) });
const avatar = (m) => h('i', { className: `av c${m.color}`, title: m.name, role: 'img', 'aria-label': m.name }, [...m.name][0] || '?');

// 출처 표시: 제목, 아티스트, 라이선스, 원본 링크
export function creditSheet(t) {
  const l = licenseOf(t), link = (href, text) => (href ? h('a', { href, textContent: text, target: '_blank', rel: 'noopener' }) : text);
  sheet('출처와 라이선스', h('dl', { className: 'credit' }, [['제목', t.title], ['아티스트', t.artist || '표시 없음'], ['라이선스', l ? link(l.url, l.name) : '표시 없음'], ['제공', SOURCES[t.source].site], ['원본', link(t.link, `${SOURCES[t.source].site}에서 열기`)]].map(([k, v]) => [h('dt', { textContent: k }), h('dd', {}, v)])),
    l?.nc && l.code !== 'arr' && h('p', { textContent: 'NC 라이선스라 상업적으로 쓸 수 없어요.' }),
    t.attribution && item('copy', '출처 문구 복사', async () => { try { await navigator.clipboard.writeText(t.attribution); note('출처 문구를 복사했어요.'); } catch { note(t.attribution); } }));
}
export function trackMenu(t, extra = []) {
  if (t.source === 'shared') { sheet(t.title, h('p', { textContent: '방에 있는 동안만 함께 듣는 파일이에요. 내 라이브러리에는 저장되지 않아요.' }), item('share', '방에 초대하기', P.invite), item('queue', '방 재생목록 보기', () => go('#/queue')), extra); return; }
  sheet(t.title, P.canRadio(t) && item('play', '이 곡으로 라디오 듣기', () => P.startRadio(t)),
    t.source === 'youtube' && !t.live && item('yt', 'YouTube Music에서 라디오 열기', () => window.open(youtubeMusicRadio(t.id), '_blank', 'noopener,noreferrer')),
    item('later', '다음 곡으로 추가', () => P.enqueue(t, true)), item('plus', '재생목록 끝에 넣기', () => P.enqueue(t)),
    item('library', '플레이리스트에 담기', () => P.addTo(t)), item('heart', P.liked(t) ? '좋아요 취소' : '좋아요', () => P.like(t)),
    t.artist && t.source === 'audius' && item('search', `${t.artist} 더 듣기`, () => go(`#/artist/audius/${encodeURIComponent(t.artist)}`)),
    !isSpoken(t) && !t.live && item('search', '허가된 대체 음원 찾기', () => hooks.alternatives?.(t)),
    t.source === 'youtube' && matchLocal(t) && item('yt', '내 파일 대신 YouTube 영상으로 재생', () => P.playList([t], 0, 'YouTube', { exact: true })),
    t.source === 'local' && hasFile(t.id) && item('people', R.room ? '방에 담아 같이 듣기' : '다른 사람과 같이 듣기', () => P.shareFile(t)),
    t.source === 'local' && item('edit', '제목과 가수 고치기', () => ask('제목과 가수', [{ label: '제목', value: t.title, max: 100 }, { label: '가수', value: t.artist || '', max: 60, ph: '예: F.I.A' }], '저장', (title, artist) => { Object.assign(t, renameFile(t.id, title, artist)); note('고쳤어요. 검색할 때 이 이름으로 찾아요.'); render(); })),
    t.source === 'youtube' && item('yt', 'YouTube에서 열기', () => window.open('https://www.youtube.com/watch?v=' + encodeURIComponent(t.id), '_blank', 'noopener,noreferrer')),
    isMusic(t.source) && item('info', '출처와 라이선스', () => creditSheet(t)),
    t.link && item('share', '원본 링크 공유', () => share(t.title, t.link)), extra);
}
function row(t, onclick, { sub, tail, cls = '', extra, quick, mixed } = {}) {
  const lost = t.source === 'local' && !hasFile(t.id), mineToo = t.source === 'youtube' && matchLocal(t);
  const el = h('div', { className: `row ${cls}${mixed ? ' mixed' : ''}${quick ? ' quickrow' : ''}`, 'data-uid': uid(t) },
    h('button', { className: 'hit', type: 'button', onclick }, trackImage(t), h('span', {}, h('b', { textContent: t.title }),
      h('small', { textContent: lost ? '파일을 다시 골라야 들을 수 있어요' : sub || [t.live && '라이브', mineToo && '내 파일로 재생', t.artist, t.why].filter(Boolean).join(' · ') }), mixed && badge(t))),
    tail ?? [quick && ib('later', `${t.title} 다음 곡으로 추가`, () => P.enqueue(t, true)), h('button', { className: 'ib like', type: 'button', 'data-like': uid(t), 'aria-label': `${t.title} 좋아요`, 'aria-pressed': P.liked(t), onclick: () => P.like(t) }, ic('heart')), ib('more', `${t.title} 더 보기`, () => trackMenu(t, extra?.() || []))]);
  if (current() && uid(current()) === uid(t)) el.classList.add('on');
  return el;
}
// 유튜브만 있는 목록은 곡마다 배지를 다는 대신 위에 한 번만 안내
const adNote = (ts) => ts.length > 0 && ts.every((t) => t.source === 'youtube') && h('p', { className: 'badge youtube', textContent: SOURCES.youtube.badge });
const rows = (ts, ctx, opt) => { const mixed = showBadges(ts); return [adNote(ts), ts.map((t, i) => row(t, () => P.playList(ts, i, ctx), { mixed, ...opt?.(t, i) }))]; };
const shuffleBtn = () => h('button', { className: 'ib', type: 'button', 'data-shuffle': '', 'aria-label': '셔플', 'aria-pressed': S.shuffle, onclick: P.flipShuffle }, ic('shuffle'));
const actions = (tracks, ctx, ...extra) => h('div', { className: 'acts' }, ...extra, h('span', { className: 'sp' }), shuffleBtn(), h('button', { className: 'big', type: 'button', 'aria-label': '모두 재생', onclick: () => P.playAll(tracks, ctx) }, ic('play')));
const backBtn = () => ib('back', '뒤로', () => (history.length > 1 ? history.back() : go('#/home')));
const head = (title, back, ...r) => h('div', { className: 'top' }, back && backBtn(), h('h1', { textContent: title }), ...r);
const count = (ts) => h('p', { className: 'meta', textContent: `${ts.length}곡 · 전체 ${total(ts)}` });
const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : `${Math.max(1, Math.round(n / 1e6))}MB`);
const hero = (art, title, sub) => h('div', { className: 'hero mix' }, backBtn(), art, h('div', {}, h('h1', { textContent: title }), sub && h('p', { className: 'meta', textContent: sub })));

/* ---------- 추천 ---------- */
const taste = () => tasteOf(S.likes, S.history, S.taste);
const seed = () => Math.floor(Math.random() * 2 ** 31);
const remember = (ts) => { S.recs = logRecs(S.recs, ts); keep('recs'); };
export const today = () => daypart(new Date(), S.activity?.day === new Date().toDateString() ? S.activity.id : undefined);

// 새 소스에서 같은 장르의 곡을 보탬. 느리거나 실패한 소스는 빼고 진행
const others = () => S.sources.filter((id) => id !== 'audius' && id !== 'freesound');
const extra = (...genres) => others().flatMap((id) => genres.map((g) => soon(genreTracks(id, g))));
const withLatest = () => others().filter((id) => ['jamendo', 'archive'].includes(id)).map((id) => soon(latestTracks(id)));
const found = (t) => (t.source === 'audius' ? t : { ...t, why: `${SOURCES[t.source].site}에서 찾은 ${t.genre ? genreName(t.genre) : '곡'}` });
const blend = (ts, limit = 40) => balance(dedupeSongs(ts), { limit }).map(found);
const interleave = (ts) => { const by = MUSIC.map((id) => ts.filter((t) => t.source === id)); return Array.from({ length: Math.max(0, ...by.map((x) => x.length)) }, (_, i) => by.map((x) => x[i])).flat().filter(Boolean); };

// 곡 라디오의 다음 곡들. 유튜브 곡과 내 파일은 유튜브에서, 나머지와 광고 없는 모드에서는 광고 없는 소스에서 찾음
async function freeRadio(t) {
  const known = GENRES.includes(t.genre) ? [t.genre] : [], plan = similarPlan(`${t.genre || ''} ${t.title} ${t.artist || ''}`, taste(), today().activity.genre);
  const genres = [...new Set([...known, ...(known.length && !plan.guessed ? [] : plan.genres)])].slice(0, 2);
  const ts = await pool(...genres.map((g) => trending(g, 'month')), ...extra(...genres));
  return pick(dedupeSongs(ts.filter((x) => uid(x) !== uid(t))), { tone: '', taste: taste(), seed: seed(), limit: 40, genre: genres[0], label: genreName(genres[0]) });
}
export async function radioTracks(t) {
  if (S.adFree || S.lockMode || !['youtube', 'local'].includes(t.source)) return freeRadio(t);
  try { const ts = await songRadio(t); if (ts.length) return ts; } catch (e) { note(`${e.message} 광고 없는 곡으로 이어 드려요.`, true); }
  return freeRadio(t);
}

let making = null, turn = 0; // 같은 목록을 동시에 두 번 만들지 않고, 취향이 바뀌면 만들던 것은 버림
export function daily(force = false) {
  const d = today();
  if (!force && S.daily?.key === d.key) return Promise.resolve(S.daily);
  if (making?.key === d.key && !force) return making.job;
  const mineTurn = turn;
  const job = (async () => {
    const t = taste(), genres = [...new Set([d.activity.genre, d.genre, ...t.genres.slice(0, 3)])];
    const mine = [...S.likes, ...S.history].filter((x) => isAdFree(x) && x.source === 'audius');
    const files = localTracks().filter((x) => hasFile(x.id));
    let found;
    try { found = await pool(...genres.map((g) => trending(g, 'month')), ...extra(...genres.slice(0, 2))); } catch (e) { if (!mine.length && !files.length) throw e; found = []; }
    const opt = { taste: t, recs: S.recs, seed: seed() };
    const own = pick(files, { ...opt, limit: 3, label: '내 파일에서' });
    const fresh = pick(dedupeSongs([...found, ...mine]), { ...opt, tone: d.tag, limit: 24 - own.length, genre: d.activity.genre, label: d.activity.name });
    const tracks = [...fresh]; own.forEach((x, i) => tracks.splice(2 + i * 6, 0, x));
    const made = { key: d.key, tags: [...new Set([d.activity.name, `${d.tag} ${genreName(d.activity.genre)}`, ...genres.slice(1, 3).map(genreName), t.genres[0] && '내 취향'])].filter(Boolean), tracks };
    if (mineTurn === turn) { remember(tracks); S.daily = made; keep('daily'); }
    return made;
  })();
  making = { key: d.key, job };
  job.finally(() => { if (making?.job === job) making = null; }).catch(() => {});
  return job;
}
function weekly() {
  const key = weekKey(), old = S.weekly;
  if (old?.key === key && old.tracks.length) return Object.assign(Promise.resolve(old.tracks), { done: true });
  const t = taste(), gs = t.genres.length ? t.genres.slice(0, 3) : ['Pop', 'Lo-Fi', 'R&B/Soul'];
  const p = pool(underground(), ...gs.map((g) => trending(g, 'month')), ...extra(...gs.slice(0, 2))).then((list) => {
    const tracks = pick(dedupeSongs(list), { taste: t, recs: S.recs, seed: seed(), limit: 25, label: '아직 안 들어 본 곡', discover: true });
    S.weekly = { key, tracks }; keep('weekly'); remember(tracks);
    return tracks;
  });
  if (old?.tracks.length) p.stale = old.tracks;
  return p;
}
const FIND = {
  new: { title: '신곡', desc: '최근 45일 안에 나온 곡', bg: '#0b4f5e', fg: '#6fe5ee', art: 'steps', load: () => mapped(pool(trending(), underground(), ...taste().genres.slice(0, 2).map((g) => trending(g)), trending('Pop'), ...withLatest()), (ts) => blend(newest(ts))) },
  weekly: { title: '위클리 추천', desc: '월요일마다 바뀌는 안 들어 본 곡', bg: '#7a1230', fg: '#ff9aa8', art: 'arcs', load: weekly },
  hidden: { title: '숨은 곡', desc: '아직 덜 알려진 아티스트', bg: '#4c2440', fg: '#efaed6', art: 'rings', load: () => mapped(pool(underground(), ...extra(taste().genres[0] || 'Ambient')), (ts) => blend(interleave(ts))) },
};
function sorted(ts, id) { const day = new Date().toDateString(); return [...ts].sort((a, b) => hash(day + id + a.id) - hash(day + id + b.id)); }

function dayHero(d, big) {
  const el = h('div', { className: 'day', '--a': d.sky[0], '--z': d.sky[1] }, sky(d),
    h('div', {}, h('small', { textContent: big ? '오늘의 플레이리스트' : '지금 이 시간' }), h('b', { textContent: d.title }), h('small', { textContent: `다음 업데이트: ${d.next}` })));
  if (big) return el;
  const open = h('a', { className: 'cover-link', href: '#/daily', 'aria-label': `${d.title} 열기` });
  return h('div', { className: 'daywrap' }, el, open, h('button', { className: 'big', type: 'button', 'aria-label': `${d.title} 재생`, onclick: async () => { try { const x = await daily(); P.playAll(x.tracks, d.title); } catch (e) { note(e.message, true); } } }, ic('play')));
}

/* ---------- 라이브러리 관리 ---------- */
const importFile = () => pickFiles('.json,application/json', false, async ([f]) => {
  try {
    if (f.size > 5e6) throw new Error('파일이 너무 커요. 5MB까지 가져올 수 있어요.');
    const lists = importPlaylists(await f.text());
    S.playlists = [...lists, ...S.playlists]; keep('playlists');
    note(`플레이리스트 ${lists.length}개를 가져왔어요.`); go('#/library'); render();
  } catch (e) { note(e.message, true); }
});
const fileName = (n) => `waveroom-${n.replace(/[^\p{L}\p{N}_-]+/gu, '-')}.json`;
let installer = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e; });
// 삼성 인터넷 앱은 Nest Mini에 연결할 수 없어, Chrome으로 열어 다시 설치하게 안내(#/install)
export function installSheet(browser) {
  const line = h('p', { className: 'cast-diag-line', role: 'status', textContent: '버튼이 반응하지 않으면 Chrome 오른쪽 위 메뉴(⋮) → 홈 화면에 추가 → 설치를 누르세요.' });
  sheet('Chrome용 웨이브룸 설치',
    !browser.chrome ? h('p', { textContent: '지금 화면은 Chrome이 아니에요. Chrome에서 이 주소를 열어 주세요.' }) : browser.standalone ? h('p', { textContent: '이미 Chrome용 앱으로 열려 있어요.' }) : h('div', { className: 'cast-file' },
      h('button', { className: 'btn', type: 'button', textContent: '앱 설치', onclick: () => {
        if (!installer) { line.textContent = '설치 창을 바로 열 수 없어요. Chrome 오른쪽 위 메뉴(⋮) → 홈 화면에 추가 → 설치를 누르세요. 이미 설치했다면 홈 화면에서 여세요.'; return; }
        installer.prompt(); installer = null;
      } }), line),
    h('p', { textContent: '설치한 뒤에는 삼성 인터넷으로 만든 예전 웨이브룸 아이콘을 지우세요. 이름이 같아 헷갈릴 수 있어요. 지우기 전에 내 파일의 원본이 휴대폰에 있는지 확인하세요.' }),
    h('p', { textContent: '내 파일과 재생목록은 자동으로 옮겨지지 않아요. 새 앱의 내 파일에서 다시 골라 주세요.' }),
    item('down', '닫기', () => {}));
}
export const helpSheet = () => sheet('도움말 · 화면 잠금 재생 / Google Cast',
  h('h3',{textContent:'화면을 끄고 계속 듣기'}),
  item('info','백그라운드 재생 진단 · 삼성 인터넷 설정',()=>hooks.backgroundHelp?.()),
  h('p',{textContent:'백그라운드 자동 전환을 켜면 정상 재생 중이던 YouTube 영상은 화면이 숨겨질 때 멈추고, 미리 예약한 허가된 대체 오디오 또는 큐의 다음 오디오로 재생을 요청해요. 일시정지 상태에서는 전환하지 않아요. 화면 잠금 외에 앱 또는 탭 전환도 포함돼요. 브라우저가 재생을 차단하면 화면을 켜고 다시 재생해야 해요.'}),
  h('p',{textContent:'동일곡 후보 보기에서 원본 및 라이선스를 확인한 뒤 “잠금 시 이 오디오로 전환 예약”을 누르면 현재 영상에 한해 해당 오디오를 처음부터 재생해요. 영상과 원래 큐는 보존되고, 예약은 현재 앱 방문 동안만 유지돼요. 예약이 없거나 유효하지 않으면 다음 오디오 곡으로 넘어가요. 이 모드와 잠금 재생 우선 모드는 동시에 사용하지 않아요.'}),
  h('p',{textContent:'검색의 ‘잠금 재생 우선’ 또는 미니 플레이어의 ‘화면 끄고 듣기’를 켜면 재생목록에서 오디오 곡을 먼저 선택하고 YouTube 영상은 자동 다음 곡에서 제외해요. YouTube 곡을 직접 고르면 공식 앱 또는 허가된 동일곡 후보를 선택할 수 있어요. 모드 설정은 이 기기에 저장돼요.'}),
  h('p',{textContent:'공개 오디오(Audius, Jamendo 등), 팟캐스트, 내 파일은 재생 버튼을 눌러 소리가 나면 전원 버튼으로 화면을 잠가도 재생을 이어갈 수 있어요. 잠금화면의 미디어 알림 또는 이어폰 버튼으로 재생을 조작할 수 있어요.'}),
  h('p',{textContent:'갤럭시에서 재생이 끊기면 설정 → 애플리케이션 → 웨이브룸 → 배터리 → 제한 없음(표시될 때)을 선택하고, 배터리 → 백그라운드 사용 제한 → 절전 예외 앱에서 웨이브룸을 추가하세요. 설치 기반 브라우저(Chrome)의 설정도 확인하세요. 절전 예외는 배터리 사용량이 늘 수 있어요.'}),
  h('p',{textContent:'화면이 꺼진 동안에는 재생목록의 YouTube 영상은 건너뛰고 허용된 오디오 곡을 이어서 재생해요. 화면을 켜면 YouTube 공식 플레이어를 다시 사용할 수 있어요. YouTube 음악은 화면을 잠그기 전에 미니 플레이어의 ‘화면 끄고 듣기’ 또는 전체 화면의 ‘YouTube Music에서 이어 듣기’를 누르세요. 공식 앱에 같은 영상 ID와 재생 위치를 전달하며, 앱에서 재생을 확인한 후 화면을 잠그면 됩니다. 시스템이 웹 앱을 강제 종료하면 마지막 저장 위치에서 수동으로 이어 들을 수 있어요.'}),
  h('h3',{textContent:'음성 명령 / 즐겨 쓰는 스피커'}),
  h('p',{textContent:'웨이브룸 마이크를 눌러 “재즈 틀어줘”, “네스트 미니로 재즈 틀어줘”, “즐겨찾기 스피커로 음악 틀어줘”, “대체 음원 찾아줘”라고 말해 보세요. 연결되지 않았으면 기기 선택 버튼을 눌러야 해요. 이미 연결한 스피커는 다음 곡, 정지, 볼륨 등을 음성으로 조작할 수 있어요.'}),
  h('p',{textContent:'스피커 관리에서 현재 연결한 기기를 즐겨찾기에 저장하거나 삭제할 수 있어요. 음성 인식은 브라우저 기능이며 마이크 권한과 인터넷이 필요할 수 있고, 인식 중 브라우저 제공 서비스로 음성이 전송될 수 있어요. 항상 듣는 기능은 아니에요.'}),
  h('h3',{textContent:'Nest Mini로 듣기'}),
  h('p',{textContent:'현재 Cast 상태: '+P.cast.status().reason}),
  item('info','Nest Mini 연결 상태 및 해결 방법',()=>hooks.castHelp?.()),
  h('p',{textContent:'Cast 아이콘의 작은 노란 점은 연결 진단이 필요하다는 뜻입니다. 아이콘을 누르면 브라우저·곡·스피커 상태를 확인할 수 있어요. 삼성 인터넷이나 홈 화면 앱에서 안 되면 ‘Chrome에서 현재 곡 이어 듣기’를 누르세요. 같은 곡과 위치가 전달되고 Chrome에서 스피커를 선택할 수 있어요. 브라우저 자체가 지원하지 않는 Cast를 웹앱에서 강제로 활성화할 수는 없어요.'}),
  P.current?.() && P.castHint()!==P.cast.status().reason && h('p',{textContent:'현재 곡: '+P.castHint()}),
  h('p',{textContent:'1. 폰(권장: Android Chrome)과 Nest Mini를 같은 Wi-Fi에 연결하고 Google Home 앱에서 스피커 설정을 완료하세요.'}),
  h('p',{textContent:'2. 공개 오디오 곡을 골라 미니 플레이어 또는 전체 재생 화면의 Cast 버튼을 눌러 스피커를 선택하세요. 연결된 Cast 버튼을 다시 누르면 스피커를 정지하고 같은 위치에서 휴대폰으로 이어 들어요. 일시정지 상태는 유지해요. 화면의 재생·이동·음량 버튼으로 조작할 수 있어요.'}),
  h('p',{textContent:'3. Cast가 안 되면 Google Home → 스피커 → 설정 → 오디오 → 페어링된 블루투스 기기에서 페어링 모드를 켜고 폰의 Bluetooth 설정에서 스피커를 연결하세요. 내 파일과 YouTube도 기존의 정상 재생 방식으로 들을 수 있어요.'}),
  h('p',{textContent:'“헤이 구글, 음악 틀어줘”의 기본 음악 서비스는 웨이브룸으로 변경할 수 없어요. Cast 중에는 같이 듣기 방·팟캐스트 배속을 지원하지 않으며, 브라우저를 닫으면 다음 곡 전송이 중단될 수 있어요.'}),
  h('h3',{textContent:'단축키와 잠금화면'}),
  h('dl', { className: 'keysheet' }, [['Space', '재생, 일시정지'], ['← →', '10초 이동'], ['↑ ↓', '음량'], ['M', '음소거'], ['N, P', '다음 곡, 이전 곡'], ['/', '검색']].map(([k, v]) => [h('dt', { textContent: k }), h('dd', { textContent: v })])),
  h('p', { textContent: '오디오 음원은 공식 Media Session으로 잠금화면과 이어폰 버튼에서 조작할 수 있어요. 전화 통화, 강제 종료, 배터리 정책 또는 브라우저 제한은 존중하며 자동으로 강제 재시작하지 않아요.' }),
  h('p', { textContent: '웨이브룸 내 YouTube 영상은 화면이 꺼지면 일시정지해요. YouTube Music 앱의 화면 잠금 음악 재생은 일반적으로 Premium 이용 조건이 적용되고, 앱/영상에 따라 위치 전달이나 자동 재생이 제한될 수 있어요. 화면이 꺼진 뒤에는 다른 앱을 자동으로 실행하지 않아요.' }));
const useSheet = () => sheet('음원 이용 방식', h('p', { textContent: '상업 모드에서는 상업 이용을 허용한 CC·퍼블릭 도메인 곡만 보여 드려요. NC 라이선스, 라이선스 표시가 없는 곡, 상업 이용에 별도 계약이 필요한 Jamendo와 Freesound는 빠져요. 이 설정은 법률 자문이 아니니 실제 이용 전에 곡의 라이선스를 확인해 주세요.' }),
  Object.entries(USES).map(([k, name]) => item(k === S.use ? 'check' : 'info', `${name} 모드`, () => {
    if (k === S.use) return;
    S.use = k; keep('use'); setUse(k); turn += 1; making = null; S.daily = S.weekly = null; keep('daily'); keep('weekly');
    note(`${name} 모드로 바꿨어요.`); hooks.syncSources?.().then(render);
  }, k === S.use)));
// 이미지는 누르기 전에 미리 받아 둠. 누른 뒤 받으면 브라우저가 공유 창을 막을 수 있음
function shareApp() {
  const url = `${location.origin}/`, text = '웨이브룸에서 음악, 찬양, 오디오성경을 들어 보세요.';
  let file = null;
  fetch('/share.jpg').then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) file = new File([b], 'waveroom.jpg', { type: 'image/jpeg' }); }).catch(() => {});
  sheet('웨이브룸 공유', item('link', '링크 보내기 · 카카오톡, 문자', () => share('웨이브룸', url)), item('plus', '이미지와 함께 보내기 · 이메일', () => shareWithImage(file, '웨이브룸', text, url)));
}
const settings = () => sheet('설정',item('link','웨이브룸 공유하기',()=>setTimeout(shareApp)),item('info','백그라운드 재생 진단',()=>hooks.backgroundHelp?.()),item(S.autoBackground?'check':'tune','백그라운드 자동 전환: '+(S.autoBackground?'켜짐':'꺼짐'),()=>{if(P.setAutoBackground(!S.autoBackground)){note('백그라운드 자동 전환 '+(S.autoBackground?'켜짐':'꺼짐'));render();}else note('스피커 또는 같이 듣기 연결을 먼저 해제해 주세요.');},S.autoBackground),item(S.lockMode?'check':'tune','잠금 재생 우선: '+(S.lockMode?'켜짐':'꺼짐'),()=>{if(P.setLockMode(!S.lockMode)){note('잠금 재생 우선 '+(S.lockMode?'켜짐':'꺼짐'));render();}else note('스피커 또는 같이 듣기 연결을 먼저 해제해 주세요.');},S.lockMode), item('mic','음성·텍스트 명령',()=>hooks.voiceCommands?.()),item('cast','즐겨 쓰는 스피커 관리',()=>hooks.speakerSettings?.()), item('tune', '취향 다시 고르기', () => go('#/taste')), item('info', `음원 이용 방식: ${USES[S.use]}`, () => setTimeout(useSheet)), item('down2', '모든 플레이리스트 내보내기', () => (S.playlists.length ? saveFile(fileName('playlists'), exportPlaylists(S.playlists)) : note('내보낼 플레이리스트가 없어요.'))), item('up', '플레이리스트 가져오기', importFile),
  installer && item('plus', '홈 화면에 앱 설치', () => { installer.prompt(); installer = null; }), item('info', '도움말 · 화면 잠금 재생 / Nest Mini', () => setTimeout(helpSheet)));

/* ---------- 순서 바꾸기: 끌거나 키보드 위아래 ---------- */
function grip(t, i) {
  const b = ib('grip', `${t.title} 순서 바꾸기. 위아래 화살표로 이동`, null, 'grip');
  b.onkeydown = (e) => {
    const to = i + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0);
    if (to === i) return;
    e.preventDefault();
    if (to < 0 || to >= S.queue.length) return;
    P.moveTo(i, to); render(); document.querySelectorAll('.grip')[to]?.focus();
  };
  b.onpointerdown = (e) => {
    e.preventDefault(); b.setPointerCapture(e.pointerId);
    const el = b.closest('.row'), list = el.parentElement, h0 = el.offsetHeight, y0 = e.clientY;
    let to = i; hooks.dragging = true; el.classList.add('drag');
    b.onpointermove = (m) => {
      const dy = m.clientY - y0;
      to = Math.max(0, Math.min(S.queue.length - 1, i + Math.round(dy / h0)));
      el.style.transform = `translateY(${dy}px)`;
      [...list.children].forEach((c, j) => { if (c !== el) c.style.transform = j > i && j <= to ? `translateY(-${h0}px)` : j < i && j >= to ? `translateY(${h0}px)` : ''; });
    };
    b.onpointerup = b.onpointercancel = (u) => {
      b.onpointermove = b.onpointerup = b.onpointercancel = null; hooks.dragging = false;
      if (u.type === 'pointerup' && S.queue[i] && uid(S.queue[i]) === uid(t)) P.moveTo(i, to);
      render();
    };
  };
  return b;
}

/* ---------- 화면 ---------- */
/* ---------- 홈: 이어 듣기와 탭 ---------- */
export function continueCard() {
  const r = resumeOf({ current: current(), history: S.history, podPos: S.podPos, at: engine.loaded() ? engine.position() : P.savedPos() });
  if (!r) {
    return h('section', { className: 'resume first', 'data-resume': '', 'aria-label': '이어 듣기' }, h('div', {}, h('small', { textContent: '이어 듣기' }), h('b', { textContent: '첫 곡을 골라 볼까요?' })),
      h('div', { className: 'next' }, act('search', '곡 찾기', '#/search'), act('file', '내 파일', () => P.chooseFiles())));
  }
  const { track: t, pos, fromHistory } = r;
  const play = () => { if (fromHistory) P.playList(S.history, 0, '최근 들은 곡'); else P.toggle(); };
  return h('section', { className: 'resume', 'data-resume': uid(t), 'aria-label': '이어 듣기' }, trackImage(t),
    h('div', {}, h('small', { textContent: '이어 듣기' }), h('b', { textContent: t.title }), h('small', { textContent: [t.artist, pos > 5 && `${fmt(pos)}부터`].filter(Boolean).join(' · ') })),
    h('button', { className: 'ib play2', type: 'button', 'data-toggle': fromHistory ? '' : 'now', 'aria-label': `${t.title} 이어 듣기`, onclick: play }, ic('play')));
}
const TABS = {
  mix: ['믹스', (t) => {
    const artists = [...new Set([...S.likes, ...S.history].filter((x) => x.source === 'audius' && x.artist).map((x) => x.artist))].sort((a, b) => t.artists.indexOf(a) - t.artists.indexOf(b)).slice(0, 6);
    const why = (m) => (!t.picked.has(m.genre) && !t.heard.has(m.genre) ? (t.mixes.includes(m.id) ? '고른 무드에 맞춘 믹스' : '') : t.genres.slice(0, 4).includes(m.genre) ? `${t.heard.has(m.genre) ? '자주 듣는' : '좋아하는'} ${genreName(m.genre)}` : '');
    return [sec('내가 즐겨 듣는 믹스', shelf(orderMixes(MIXES, t).map((m) => mixCard(m, why(m))))),
      artists.length > 0 && sec('자주 듣는 아티스트 믹스', shelf(artists.map((a) => card(cover(a, a), '', S.likes.some((l) => l.artist === a) ? '좋아요 한 아티스트' : '최근 들은 아티스트', `#/artist/audius/${encodeURIComponent(a)}`))))];
  }],
  fresh: ['새 음악', () => [sec('새로운 음악 찾기', shelf(Object.entries(FIND).map(([id, f]) => card(cover(`find-${id}`, f.title, f), '', f.desc, `#/find/${id}`)))),
    sec('이번 주 인기 음원', later(() => trending(), (ts) => (ts.length ? trackCards(ts, '이번 주 인기 음원') : empty('지금은 보여 드릴 곡이 없어요.', toDaily())), { kind: 'cards' }))]],
  mine: ['내 음악', () => [h('div', { className: 'quick' }, h('button', { type: 'button', onclick: () => P.chooseFiles() }, ic('file'), h('span', {}, h('b', { textContent: '내 파일 듣기' }), h('small', { textContent: 'mp3, m4a, ogg, wav' }))), h('a', { href: '#/liked' }, ic('heart'), h('span', {}, h('b', { textContent: '좋아요 한 곡' }), h('small', { textContent: `${S.likes.length}곡` })))),
    sec('최근 들은 곡', S.history.length ? trackCards(S.history, '최근 들은 곡', 12) : empty('아직 들은 곡이 없어요.', toDaily()))]],
  cast: ['팟캐스트', () => [sec('인기 팟캐스트', later(topShows, (ps) => (ps.length ? shelf(ps.map(showCard)) : empty('지금은 보여 드릴 팟캐스트가 없어요.', act('search', '팟캐스트 찾기', '#/search/podcast'))), { kind: 'cards' }))]],
};
let tab = 'mix';
function homeTabs() {
  const panel = h('div', { id: 'home-panel', role: 'tabpanel' });
  const keys = Object.keys(TABS);
  const list = h('div', { className: 'tabs', role: 'tablist', 'aria-label': '더 둘러보기' }, keys.map((k) => h('button', { type: 'button', role: 'tab', id: `tab-${k}`, 'aria-controls': 'home-panel', textContent: TABS[k][0], onclick: () => show(k) })));
  function show(k, focus) {
    tab = k;
    [...list.children].forEach((b, i) => { const on = keys[i] === k; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
    panel.setAttribute('aria-labelledby', `tab-${k}`);
    panel.replaceChildren(...TABS[k][1](taste()).flat(3).filter(Boolean));
    hooks.paint();
  }
  list.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); show(keys[(keys.indexOf(tab) + d + keys.length) % keys.length], true); } };
  show(tab);
  return [list, panel];
}

/* ---------- 검색: 결과가 없을 때 할 수 있는 일 ---------- */
const ALTS = {
  similar: (q) => act('play', '비슷한 광고 없는 곡 듣기', `#/similar/${encodeURIComponent(q)}`),
  youtube: (q) => act('yt', 'YouTube 포함해서 다시 찾기', () => { S.adFree = false; keep('adFree'); note('"광고 없는 곡만 보기"를 껐어요. YouTube 곡은 광고가 나올 수 있어요.'); hooks.search(q, 'all'); }),
  files: () => act('file', '내 파일 추가하기', () => P.chooseFiles()),
};

// 지금 방송 중인 유튜브 라이브. 다른 곡처럼 공식 플레이어로만 재생
const RADIO = ['로파이', '재즈', '찬양', '찬양 피아노', 'CCM', '클래식', '카페 음악', '수면 음악', '기독교 라디오', '라디오 방송'];
const radioSection = (q, max = 25) => sec('YouTube 라디오', later(() => searchRadio(q), (ts) => (ts.length ? rows(ts.slice(0, max), `"${q}" 라디오`) : empty(`지금 방송 중인 "${q}" 라디오가 없어요. 더 짧은 말로 찾아 보세요.`))));

// 오디오북과 오디오성경
let bookLang = null; // 고르기 전에는 녹음이 가장 많은 영어. 한국어 검색어는 모든 언어에서 찾음
const bookCard = (b, sub = b.artist, onclick) => { const c = card(image(b.art), b.title, sub, `#/book/${encodeURIComponent(b.id)}`); if (onclick) c.onclick = onclick; return c; };
const heard = () => S.books.length > 0 && sec('듣던 책', shelf(S.books.map((b) => bookCard(b, `${b.name}부터 이어 듣기`))));
const SHOWS = ['오디오성경', '성경 낭독', '성경 통독', '드라마 바이블', '오디오북'];
function bookSection(q) {
  const lang = bookLang ?? (/[가-힣]/.test(q) && !knownTitle(q) ? '' : 'en');
  const langs = h('div', { className: 'seg', role: 'group', 'aria-label': '낭독 언어' }, LANGS.map(([id, name]) => chip(name, () => { bookLang = id; render(); }, { on: lang === id })));
  const grid = (word) => later(() => findBooks(word, lang), (bs) => (bs.length ? h('div', { className: 'grid' }, bs.map((b) => bookCard(b))) : empty(lang === 'ko' ? '한국어 낭독은 아직 몇 권뿐이에요. 아래 한국어 방송에서 찾아 보세요.' : '맞는 책을 찾지 못했어요. 영어 제목이나 작가 이름으로 찾아 보세요.')), { kind: 'grid' });
  const korean = sec('한국어 성경·오디오북 방송', h('p', { className: 'meta', textContent: '교회와 방송사가 팟캐스트로 공개한 낭독이에요. 방송에 따라 해설이나 광고가 함께 나올 수 있어요.' }),
    q ? later(() => findShows(q), (ps) => (ps.length ? shelf(ps.map(showCard)) : empty('맞는 방송이 없어요.')), { kind: 'cards' })
      : [h('div', { className: 'seg' }, SHOWS.map((x) => chip(x, () => hooks.search(x, 'podcast')))), later(() => findShows('오디오성경'), (ps) => (ps.length ? shelf(ps.map(showCard)) : null), { kind: 'cards' })]);
  const about = h('p', { className: 'meta', textContent: 'LibriVox 자원봉사자가 저작권이 끝난 책을 읽은 녹음이에요. "요한복음", "천로역정"처럼 한국어로 찾아도 돼요.' });
  if (q) return [sec('무료 오디오북', about, langs, grid(q)), korean];
  return [heard(), korean, sec('오디오성경', about, langs, grid('성경')), sec('오디오북', grid(''))].filter(Boolean);
}

// 인터넷 라디오 방송국. 이 기기가 HLS를 재생할 수 없으면 그 방송은 뺌
const hls = () => Boolean(document.createElement('audio').canPlayType('application/vnd.apple.mpegurl'));
export const canStation = (t) => Boolean(t.stream) && (!t.hls || hls());
const stationSection = (q, max = 60) => sec('찬양 라디오',
  max > 10 && h('p', { className: 'meta', textContent: '방송국이 직접 내보내는 24시간 방송이에요. 방송에 따라 말씀이나 광고가 나올 수 있어요. 방송국 이름이나 "재즈" 같은 장르로도 찾을 수 있어요.' }),
  later(() => findStations(q), (all) => {
    const ts = all.filter(canStation).slice(0, max), web = all.filter((t) => t.outside).slice(0, max > 10 ? 6 : 2);
    if (!ts.length && !web.length) return empty(`"${q}" 방송을 찾지 못했어요. 방송국 이름을 짧게 넣어 보세요.`, act('play', '찬양 라디오 전체 보기', '#/search/station'));
    return [rows(ts, '찬양 라디오'), web.length > 0 && [h('p', { className: 'meta', textContent: '아래 방송은 보안 연결(https)을 지원하지 않아 방송국 홈페이지에서 들을 수 있어요.' }),
      h('div', { className: 'next' }, web.map((t) => h('a', { className: 'btn alt', href: t.link, target: '_blank', rel: 'noopener noreferrer' }, ic('link'), t.title)))]];
  }));

// 검색용 공개 API가 없는 곳은 공식 검색으로 연결하고, 받은 파일을 내 파일에 넣어 듣게 함
const moreFree = (q) => sec('다른 사이트에서 찾기',
  h('p', { className: 'meta', textContent: '검색어를 그대로 넣어 각 사이트의 검색 결과를 열어요. 이용 조건을 확인하고 받은 mp3를 내 파일에 넣으면 광고 없이 들을 수 있고, 다음 검색부터 맨 위에 나와요.' }),
  h('div', { className: 'next' }, outsideLinks(q).map(({ name, url }) => h('a', { className: 'btn alt', href: url, target: '_blank', rel: 'noopener noreferrer' }, ic('link'), name)), act('file', '내 파일 추가하기', () => P.chooseFiles(false))));

// 광고 없는 음악 소스들을 동시에 찾고, 먼저 온 결과부터 보여 줌. 늦게 온 곡은 아래에 붙여 화면이 밀리지 않게 함
function musicSection(q, ids, { all, ctx, onCount }) {
  const got = new Map(), state = {}, shown = [];
  let limit = 8;
  const names = h('div', { className: 'seg', role: 'group', 'aria-label': '아티스트' }), body = h('div'), status = h('div'), bones = skeleton('rows');
  const more = act('plus', '광고 없는 곡 더 보기', () => { limit = Infinity; draw(); });
  more.hidden = true;
  const el = sec(all ? '광고 없는 음원' : SOURCES[ids[0]].name, names, body, bones, h('div', { className: 'next' }, more), status);
  function draw() {
    const merged = dedupeSongs([...got.values()].flat()), per = {};
    const list = merged.filter((t) => { per[t.source] = (per[t.source] || 0) + 1; return !all || per[t.source] <= limit; });
    // 이미 보여 준 곡은 자리를 지키고 새 곡만 뒤에 추가
    const keepIds = new Set(list.map(uid)), old = shown.filter((t) => keepIds.has(uid(t))), oldIds = new Set(old.map(uid));
    shown.splice(0, shown.length, ...old, ...list.filter((t) => !oldIds.has(uid(t))));
    const artists = [...new Map(merged.filter((t) => t.artist).map((t) => [t.artist, t.source]))].slice(0, 8);
    names.replaceChildren(...(artists.length > 1 ? artists.map(([a, s]) => h('a', { className: 'chip', href: `#/artist/${s}/${encodeURIComponent(a)}`, textContent: a })) : []));
    body.replaceChildren(...rows([...shown], ctx, () => ({ quick: true })).flat(3).filter(Boolean));
    more.hidden = list.length >= merged.length;
    // 안내 문구는 그대로, 실패한 소스는 한 줄로 모으고 버튼 하나로 함께 다시 시도
    const failed = ids.filter((id) => state[id]?.retry), notes = ids.filter((id) => state[id]?.text && !state[id].retry);
    const line = (text, retry) => h('div', { className: 'stale', role: 'status' }, h('span', { textContent: text }), retry && chip('다시 시도', retry, { icon: 'refresh' }));
    status.replaceChildren(...notes.map((id) => line(state[id].text)), ...(failed.length ? [line(failed.length > 1 ? `${failed.map((id) => SOURCES[id].name).join(', ')} 결과를 불러오지 못했어요.` : state[failed[0]].text, () => { failed.forEach(load); draw(); })] : []));
    const waiting = ids.some((id) => state[id]?.wait);
    if (waiting && !shown.length) body.after(bones); else bones.remove();
    const counts = { plain: merged.filter(unlabeled).length };
    for (const id of ids) counts[id] = got.has(id) ? merged.filter((t) => t.source === id).length : state[id]?.wait ? undefined : 'fail';
    queueMicrotask(() => { el.hidden = !waiting && !shown.length && !status.childElementCount; });
    onCount(counts); hooks.paint();
  }
  function load(id) {
    const p = searchTracks(id, q);
    state[id] = { wait: true };
    if (!p.done && p.stale) { got.set(id, p.stale); state[id].text = `${SOURCES[id].name}: 지난번 결과를 먼저 보여 드려요.`; }
    p.then((ts) => {
      got.set(id, ts); state[id] = {};
      // 전체 검색에서는 조용히 빼고, 그 소스만 골랐을 때는 이유를 알려 줌
      if (ts.paused && !all) state[id].text = `${SOURCES[id].name}가 지금 서버 접속을 막고 있어 잠시 쉬고 있어요. 열리면 저절로 다시 켜져요.`;
      draw();
    }, (e) => { state[id] = { text: e.message + (got.has(id) ? ' 지난번 결과를 보여 드려요.' : ''), retry: true }; draw(); });
    return p;
  }
  ids.forEach(load);
  queueMicrotask(draw);
  return el;
}

/* ---------- 화면 ---------- */
const SITES = { audius: 'https://audius.co', jamendo: 'https://www.jamendo.com', openverse: 'https://openverse.org', archive: 'https://archive.org/details/netlabels', commons: 'https://commons.wikimedia.org/', freesound: 'https://freesound.org/' };
export const needsTaste = () => shouldOnboard(S);
export const NAV = { home: 'home', daily: 'home', mix: 'home', find: 'home', artist: 'home', podcast: 'home', book: 'search', search: 'search', similar: 'search', library: 'library', liked: 'library', history: 'library', playlist: 'library', files: 'library', taste: 'library' };
// 같이 듣기 방: 저장된 목록을 바로 보여 주고, 방마다 지금 상태를 확인해 채움. 끝난 방은 목록에서 뺌
let allRooms = false;
function roomMenu(r, here) {
  sheet(r.name, h('p', { textContent: `방 코드 ${r.code}${r.pinned ? ' · 고정 방' : ''}` }), item('people', here ? '방 열기' : '들어가기', () => P.openRoom(r.code)), item('share', '초대 링크 보내기', () => P.inviteTo(r)),
    r.mine && item('pin', r.pinned ? '고정 풀기' : '고정 방으로 바꾸기', () => P.manageRoom(r.code, { action: 'pin', pinned: !r.pinned })),
    r.mine && item('edit', '방 이름 바꾸기', () => ask('방 이름 바꾸기', [{ label: '방 이름', value: r.name, max: 24 }], '저장', (name) => P.manageRoom(r.code, { action: 'rename', name }))),
    here && item('back', '방에서 나가기', () => P.leaveRoom()),
    !here && !(r.mine && r.pinned) && item('trash', '목록에서 지우기', () => { P.dropRoom(r.code); note('목록에서 지웠어요. 방은 그대로 있어서 코드나 초대 링크로 다시 들어갈 수 있어요.'); render(); }),
    r.mine && item('trash', '방 없애기', () => sheet(`"${r.name}"을 없앨까요?`, h('p', { textContent: '들어와 있는 사람은 모두 나가게 되고, 담아 둔 곡 목록과 초대 링크도 사라져요. 되돌릴 수 없어요.' }), item('trash', '방 없애기', () => P.manageRoom(r.code, { action: 'close' })))));
}
function roomRow(r) {
  const here = R.room?.code === r.code, sub = h('small', { textContent: roomText(r, null, here) });
  const el = h('div', { className: `row${here ? ' on' : ''}`, 'data-room': r.code },
    h('button', { className: 'hit', type: 'button', onclick: () => P.openRoom(r.code) }, h('i', { className: 'roomic' }, ic(r.pinned ? 'pin' : 'people')), h('span', {}, h('b', { textContent: r.name }), sub)),
    ib('share', `${r.name} 초대 링크 보내기`, () => P.inviteTo(r)),
    ib('more', `${r.name} 더 보기`, () => roomMenu(r, here)));
  if (!here) api(`/api/room/${r.code}`).then((info) => { Object.assign(r, { pinned: Boolean(info.pinned), name: info.name || r.name }); el.querySelector('b').textContent = r.name; keep('rooms'); sub.textContent = roomText(r, info); }, (e) => {
    if (e.status === 404) { P.dropRoom(r.code); el.remove(); } else sub.textContent = roomText(r, { failed: true });
  });
  return el;
}
function roomList() {
  const show = allRooms ? S.rooms : S.rooms.slice(0, 4), left = S.rooms.length - show.length;
  const box = sec('같이 듣기 방',
    show.length ? show.map(roomRow) : h('p', { className: 'meta', textContent: '내가 만든 방과 초대받아 들어간 방이 여기에 모여요.' }),
    h('div', { className: 'next' }, left > 0 && chip(`방 ${left}개 더 보기`, () => { allRooms = true; render(); }), chip('새 방 만들기', () => (R.room ? note('지금 있는 방에서 나간 뒤 만들 수 있어요.') : P.newRoom()), { icon: 'plus' }), chip('고정 방 만들기', () => (R.room ? note('지금 있는 방에서 나간 뒤 만들 수 있어요.') : P.pinnedRoom()), { icon: 'pin' }), chip('코드로 참여', () => P.askJoin(), { icon: 'link' })));
  box.classList.add('rooms');
  return box;
}

export const VIEWS = {
  home: () => [
    head('웨이브룸', false, chip(R.room ? '같이 듣는 중' : '같이 듣기', P.askHost, { icon: 'people' })),
    dayHero(today()), continueCard(), homeTabs(),
    h('footer', {}, S.sources.includes('openverse') && h('p', { textContent: '이 앱은 Openverse API를 사용해 만들었으며, Openverse가 보증하거나 인증한 것은 아닙니다.' }), [...S.sources.filter((id) => SITES[id]).map((id) => [SITES[id], `음원 제공 ${SOURCES[id].name}`]), ['https://podcasts.apple.com/kr', '팟캐스트 정보 Apple'], ['https://www.youtube.com/t/terms', 'YouTube 서비스 약관'], ['https://policies.google.com/privacy', 'Google 개인정보처리방침']].map(([href, textContent]) => h('a', { href, textContent, target: '_blank', rel: 'noopener' }))),
  ],
  // 첫 실행 온보딩 겸 취향 다시 고르기
  taste() {
    const first = needsTaste(), moods = new Set(S.taste?.moods), genres = new Set(S.taste?.genres);
    const done = h('button', { className: 'btn', type: 'button' });
    const finish = (t) => {
      S.taste = t; keep('taste');
      if (!t.skipped) { turn += 1; making = null; S.daily = S.weekly = null; keep('daily'); keep('weekly'); note('고른 취향으로 추천을 새로 만들어요.'); }
      go('#/home', true);
    };
    const sync = () => { const left = MOOD_COUNT - moods.size; done.disabled = left > 0; done.textContent = left > 0 ? `무드 ${left}개 더 고르기` : '이 취향으로 시작'; };
    const pickOne = (set, id, max) => (e) => {
      if (set.has(id)) set.delete(id); else if (set.size >= max) return note(`무드는 ${max}개까지 고를 수 있어요. 하나를 빼고 골라 주세요.`); else set.add(id);
      e.currentTarget.setAttribute('aria-pressed', set.has(id)); sync();
    };
    done.onclick = () => finish(makeTaste([...moods], [...genres]));
    sync();
    return [h('div', { className: 'setup' }, h('h1', { textContent: first ? '어떤 순간에 음악을 듣나요?' : '취향 다시 고르기' }), h('p', { className: 'meta', textContent: `무드 ${MOOD_COUNT}개를 고르면 플레이리스트와 믹스에 바로 반영돼요. 이 기기에만 저장돼요.` }),
      h('div', { className: 'moods', role: 'group', 'aria-label': '무드' }, MOODS.map((m) => h('button', { type: 'button', 'aria-pressed': moods.has(m.id), 'aria-label': m.name, onclick: pickOne(moods, m.id, MOOD_COUNT) }, cover(`mood-${m.id}`, m.name, { bg: m.bg, fg: m.fg, art: m.art }), h('i', { className: 'tick' }, ic('check'))))),
      h('h2', { textContent: '좋아하는 장르' }), h('p', { className: 'meta', textContent: '여러 개를 골라도 되고, 안 골라도 괜찮아요.' }),
      h('div', { className: 'wrap', role: 'group', 'aria-label': '장르' }, PICK_GENRES.map((g) => chip(genreName(g), pickOne(genres, g, 99), { on: genres.has(g) }))),
      h('div', { className: 'bar' }, first ? h('button', { className: 'btn alt', type: 'button', textContent: '건너뛰기', onclick: () => finish(makeTaste()) }) : h('button', { className: 'btn alt', type: 'button', textContent: '취소', onclick: () => go('#/library', true) }), done))];
  },
  daily() {
    const d = today();
    const choose = (id) => { S.activity = { id, day: new Date().toDateString() }; keep('activity'); render(); };
    return [h('div', { className: 'hero' }, backBtn(), dayHero(d, true)),
      h('div', { className: 'seg', role: 'group', 'aria-label': '지금 하는 일' }, ACTIVITIES.map((a) => chip(a.name, () => choose(a.id), { on: a.id === d.activity.id }))),
      later(() => daily(), (x) => (x.tracks.length ? [
        h('p', { className: 'tags' }, x.tags.map((g) => h('span', { textContent: g }))), count(x.tracks),
        actions(x.tracks, d.title, ib('refresh', '새로 만들기', async () => { note('다른 곡으로 새로 만들고 있어요.'); try { await daily(true); render(); } catch (e) { note(e.message, true); } }), ib('library', '플레이리스트로 저장', () => P.newPlaylist(x.tracks))),
        rows(x.tracks, d.title)] : empty('지금은 추천할 곡이 없어요. 다른 활동을 골라 보세요.', toSearch())))];
  },
  search(source, q) {
    const kinds = [['all', '전체'], ['local', '내 파일'], ...S.sources.map((id) => [id, SOURCES[id].name]), ['book', '오디오북·성경'], ['podcast', '팟캐스트'], ...(S.use === 'commercial' ? [] : [['station', '찬양 라디오']]), ...(S.adFree ? [] : [['youtube', 'YouTube']]), ['radio', 'YouTube 라디오']];
    if (!kinds.some(([k]) => k === source)) source = 'all';
    const form = searchBox({value:q||'',source,enabled:S.sources,submit:text=>hooks.search(text,source),request:suggestKeywords,getLocal:()=>{
      // 저장된 메타데이터만 읽으며 개인 라이브러리/최근 기록을 서버로 보내지 않음
      const cached=Object.entries(freshCache(store.get('apiCache',{}))).flatMap(([key,v])=>v.data.map(t=>({...t,source:t.source||(key.startsWith('/api/podcasts')?'podcast':'')})));
      const tracks=[...localTracks(),...S.likes.slice(0,1000),...S.history,...S.queue.slice(0,200),...S.playlists.slice(0,40).flatMap(p=>(p.tracks||[]).slice(0,50)),...cached]
        .filter(t=>trackAllowedForSuggestion(t,{source,adFree:S.adFree,enabled:S.sources,allowed:t=>allowedFor(t,S.use)}));
      return {recent:S.recent,tracks};
    }});
    const flip = h('input', { type: 'checkbox', role: 'switch', checked: S.adFree, onchange: () => { S.adFree = flip.checked; keep('adFree'); if (!S.adFree) note('YouTube 곡도 함께 보여 드려요. 재생할 때 광고가 나올 수 있어요.'); render(); } });
    const lock=h('input',{type:'checkbox',role:'switch',checked:S.lockMode,onchange:()=>{if(!P.setLockMode(lock.checked)){lock.checked=S.lockMode;note('스피커 또는 같이 듣기 연결을 먼저 해제해 주세요.');}else {note('잠금 재생 우선 '+(S.lockMode?'켜짐':'꺼짐'));render();}}});
    const autoBg=h('input',{type:'checkbox',role:'switch',checked:S.autoBackground,onchange:()=>{if(!P.setAutoBackground(autoBg.checked)){autoBg.checked=S.autoBackground;note('스피커 또는 같이 듣기 연결을 먼저 해제해 주세요.');}else {note(S.autoBackground?'자동 전환 켜짐 · 화면이 숨겨질 때 오디오로 전환해요.':'자동 전환 꺼짐');render();}}});
    const out = [head('검색'), form, h('label', {className:'switch'}, h('span',{textContent:'백그라운드 자동 전환'}),autoBg), h('label', { className: 'switch' }, h('span', { textContent: '잠금 재생 우선' }), lock), h('label', { className: 'switch' }, h('span', { textContent: '광고 없는 곡만 보기' }), flip),
      h('div', { className: 'seg', role: 'group', 'aria-label': '소스' }, kinds.map(([k, l]) => chip(l, () => go(`#/search/${k}${q ? `/${encodeURIComponent(q)}` : ''}`), { on: k === source })))];
    if (source === 'book') return [...out, ...bookSection(q)];
    if (source === 'station') return [...out, stationSection(q)];
    if (!q && source === 'radio') return [...out, sec('YouTube 라디오', h('p', { className: 'meta', textContent: '지금 방송 중인 YouTube 라이브 라디오를 찾아요. 분위기, 장르나 방송국 이름으로 검색해 보세요.' }),
      h('div', { className: 'seg' }, RADIO.map((r) => chip(r, () => hooks.search(r, 'radio')))))];
    if (!q) {
      if (S.recent.length) out.push(sec('최근 검색', h('div', { className: 'seg' }, S.recent.map((r) => chip(r, () => hooks.search(r, source))), chip('기록 지우기', () => { S.recent = []; keep('recent'); render(); }, { icon: 'trash' }))));
      if (S.use !== 'commercial') out.push(h('div', { className: 'next' }, act('play', '24시간 찬양 라디오', '#/search/station'), act('library', '오디오성경·오디오북', '#/search/book')));
      out.push(sec('둘러보기', h('div', { className: 'grid' }, MIXES.map((m) => mixCard(m)))));
      return out;
    }
    const show = (k) => source === k || source === 'all', all = source === 'all', opt = () => ({ quick: true }), ctx = `"${q}" 검색`;
    const mine = show('local') ? findLocal(q) : [], counts = { local: mine.length };
    const found = h('p', { className: 'found', role: 'status' }), alts = h('div', { className: 'next alts' });
    let asked = false;
    const update = () => {
      const o = searchOutcome({ source, adFree: S.adFree, counts, sources: S.sources });
      found.textContent = o.text;
      if (alts.childElementCount !== o.actions.length) alts.replaceChildren(...o.actions.map((k) => ALTS[k](q)));
      // 광고 없는 곡이 0개일 때만 유튜브에 몇 개 있는지 개수를 확인 (목록에는 넣지 않음)
      if (o.probe && !asked) { asked = true; searchTracks('youtube', q).then((ts) => { counts.probe = ts.length; }, () => { counts.probe = 'fail'; }).finally(update); }
    };
    const part = (k, title, make, build, kind) => {
      const el = sec(title, later(make, build, { kind, onData: (d) => { counts[k] = d.length; el0(!d.length); update(); }, onFail: () => { counts[k] = 'fail'; el0(false); update(); } }));
      function el0(hide) { queueMicrotask(() => { el.hidden = hide; }); } // 0개인 소스는 위의 한 줄 안내로 충분
      return el;
    };
    if (source === 'radio') {
      if (S.adFree) return [...out, empty('YouTube 라디오는 광고가 나올 수 있어서 "광고 없는 곡만 보기"를 켠 동안에는 찾지 않아요.', act('yt', '끄고 라디오 찾기', () => { S.adFree = false; keep('adFree'); render(); }))];
      return [...out, radioSection(q)];
    }
    out.push(found, alts);
    if (mine.length) out.push(sec('내 파일', rows(mine, ctx, opt)));
    const ids = all ? S.sources : S.sources.filter((id) => id === source);
    if (ids.length) out.push(musicSection(q, ids, { all, ctx, onCount: (c) => { Object.assign(counts, c); update(); } }));
    if (show('podcast')) out.push(part('podcast', '팟캐스트', () => findShows(q), (ps) => (all ? shelf : (...k) => h('div', { className: 'grid' }, ...k))(ps.map(showCard)), all ? 'cards' : 'grid'));
    if (show('youtube') && !S.adFree) out.push(part('youtube', 'YouTube', () => searchTracks('youtube', q), (ts) => rows(all ? ts.slice(0, 10) : ts, ctx, opt)));
    // 라디오 검색은 하루 검색 한도를 따로 쓰므로, 라디오를 찾는 말이 아니면 버튼을 눌렀을 때만 찾음
    if (all && !S.adFree) out.push(/라디오|radio/i.test(q) ? radioSection(q, 5) : h('div', { className: 'next' }, act('play', `"${q}" YouTube 라디오 찾기`, `#/search/radio/${encodeURIComponent(q)}`)));
    if (all && S.use !== 'commercial' && /찬양|찬송|ccm|기독|복음|워십|극동|cbs|라디오|radio/i.test(q)) out.push(stationSection(/라디오|radio/i.test(q) ? q.replace(/라디오|radio/gi, ' ').trim() : q, 4));
    if (all && /성경|성서|오디오북|낭독|복음$|[기서편]$|책/.test(q)) out.push(h('div', { className: 'next' }, act('library', `"${q}" 오디오북·성경에서 찾기`, `#/search/book/${encodeURIComponent(q)}`)));
    if (all || source === 'local') out.push(moreFree(q));
    update();
    return out;
  },
  similar(q = '') {
    const plan = similarPlan(q, taste(), today().activity.genre), name = `"${q}"와 비슷한 곡`;
    const list = () => mapped(pool(...plan.genres.map((g) => trending(g, 'month')), ...extra(...plan.genres.slice(0, 2))), (ts) => pick(dedupeSongs(ts), { tone: plan.moods[0] === genreName(plan.genres[0]) ? '' : plan.moods[0], taste: taste(), seed: hash(q + new Date().toDateString()), limit: 25, genre: plan.genres[0], label: plan.moods[0] || '내 취향' }));
    return [hero(cover(`similar-${q}`, plan.moods[0] || '내 취향'), '비슷한 광고 없는 곡', plan.guessed ? `검색어 "${q}"에서 ${plan.moods.join(', ')} 분위기를 찾았어요.` : `"${q}"에서 장르를 알 수 없어 ${plan.genres.map(genreName).join(', ')} 인기곡으로 골랐어요.`),
      later(list, (ts) => (ts.length ? [count(ts), actions(ts, name, ib('library', '플레이리스트로 저장', () => P.newPlaylist(ts))), rows(ts, name)] : empty('비슷한 곡을 찾지 못했어요.', toSearch(), toDaily())))];
  },
  mix(id, source) {
    const m = MIXES.find((x) => x.id === id);
    if (!m) return VIEWS.home();
    if (S.adFree || source !== 'youtube') source = 'audius';
    return [hero(cover(m.id, m.title, m), m.title, `${m.mood} · ${m.desc}`),
      !S.adFree && h('div', { className: 'seg' }, chip('광고 없는 곡', () => go(`#/mix/${id}`), { on: source === 'audius' }), chip('YouTube', () => go(`#/mix/${id}/youtube`), { on: source === 'youtube' })),
      later(() => (source === 'youtube' ? mapped(mixTracks(id, source), (ts) => sorted(ts, id)) : mapped(pool(mixTracks(id, source), ...extra(m.genre)), (ts) => blend(interleave(sorted(ts, id))))), (ts) => (ts.length ? [count(ts), actions(ts, m.title, ib('library', '플레이리스트로 저장', () => P.newPlaylist(ts))), rows(ts, m.title)] : none(m.title)))];
  },
  find(id) {
    const f = Object.hasOwn(FIND, id) ? FIND[id] : FIND.new;
    return [hero(cover(`find-${id}`, f.title, f), f.title, f.desc), later(f.load, (ts) => (ts.length ? [count(ts), actions(ts, f.title, ib('library', '플레이리스트로 저장', () => P.newPlaylist(ts))), rows(ts, f.title)] : empty('지금은 보여 드릴 곡이 없어요.', toDaily())))];
  },
  artist(source, name = '') {
    return [hero(cover(name, name), `${name} 믹스`), later(() => searchTracks(S.sources.includes(source) ? source : 'audius', name), (ts) => (ts.length ? [actions(ts, `${name} 믹스`), rows(ts, `${name} 믹스`)] : none(name)))];
  },
  book(id) {
    return [later(() => bookChapters(id), (ts) => {
      if (!ts.length) return [head('오디오북', true), empty('들을 수 있는 장이 없어요.', act('search', '다른 책 찾기', '#/search/book'))];
      const name = ts[0].artist, art = image(artOfBook(id)), spot = () => ts.findIndex((t) => t.id === S.books.find((b) => b.id === id)?.chapter);
      art.className = 'pic';
      // 장이 아주 많은 책은 고른 곳 앞뒤만 재생목록에 담음
      const play = (t) => { const i = ts.indexOf(t), from = Math.max(0, i - 20); P.playList(ts.slice(from, from + 170), i - from, name); };
      // 듣는 동안 장이 넘어가면 버튼의 문구도 바꿈
      const label = h('span', {}), relabel = () => { const i = spot(); label.textContent = i >= 0 ? `${ts[i].title}부터 이어 듣기` : '처음부터 듣기'; };
      hooks.bookPlayed = relabel; relabel();
      const list = h('div', {}), more = act('plus', '더 보기', () => { shown += 100; draw(); });
      let shown = 100, word = '';
      const draw = () => {
        const hit = word ? filterChapters(ts, word) : ts;
        list.replaceChildren(...hit.slice(0, shown).map((t) => row(t, () => play(t), { cls: 'ep', sub: S.podPos[t.id] ? `${fmt(S.podPos[t.id])}부터 이어 듣기` : `${Math.max(1, Math.round(t.duration / 60))}분` })), ...(hit.length ? [] : [empty('맞는 장이 없어요.')]));
        more.hidden = hit.length <= shown; hooks.paint();
      };
      const box = h('input', { type: 'search', className: 'field', placeholder: '장 찾기: 요한복음 3, John 3', 'aria-label': '장 찾기', oninput: () => { word = box.value.trim(); shown = 100; draw(); } });
      queueMicrotask(draw);
      return [hero(art, name, `${ts.length}개 · 전체 ${total(ts)} · 퍼블릭 도메인`), h('div', { className: 'next' }, h('button', { className: 'btn alt', type: 'button', onclick: () => play(ts[Math.max(0, spot())]) }, ic('play'), label)), ts.length > 30 && box, list, h('div', { className: 'next' }, more)];
    })];
  },
  podcast(id) {
    const info = showInfo?.id === id ? showInfo : null;
    return [later(() => episodes(id), (es) => {
      const name = info?.title || es[0]?.artist || '팟캐스트', art = image(info?.art || es[0]?.art);
      art.className = 'pic';
      return [hero(art, name, info?.artist), es.length ? actions(es, name) : empty('들을 수 있는 회차가 없어요.', act('search', '팟캐스트 찾기', '#/search/podcast')),
        rows(es, name, (e) => ({ cls: 'ep', sub: `${e.date ? new Date(e.date).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) : ''} · ${S.podPos[e.id] ? `${fmt(S.podPos[e.id])}부터 이어 듣기` : `${Math.round(e.duration / 60)}분`}` }))];
    })];
  },
  library() {
    return [head('내 라이브러리', false, ib('more', '설정', settings), ib('plus', '새 플레이리스트', () => P.newPlaylist())), roomList(), h('div', { className: 'grid' },
      card(cover('likes', '좋아요', { bg: '#3a2f33', fg: '#e3ccd2', art: 'dots' }), '좋아요 한 곡', `${S.likes.length}곡`, '#/liked'),
      card(cover('files', '내 파일', { bg: '#2a2e2b', fg: '#d5dad2', art: 'bars' }), '내 파일', `${localTracks().length}곡`, '#/files'),
      card(cover('history', '최근', { bg: '#2a2e2b', fg: '#a9b0a8', art: 'waves' }), '최근 들은 곡', `${S.history.length}곡`, '#/history'),
      S.books.length > 0 && card(image(S.books[0].art), '듣던 책', S.books[0].title, `#/book/${encodeURIComponent(S.books[0].id)}`),
      S.playlists.map((p) => card(cover(p.id, p.name), p.name, `${p.tracks.length}곡`, `#/playlist/${p.id}`)))];
  },
  liked: () => [head('좋아요 한 곡', true), S.likes.length ? [count(S.likes), actions(S.likes, '좋아요 한 곡'), rows(S.likes, '좋아요 한 곡')] : empty('하트를 누른 곡이 여기에 모여요.', toDaily(), toSearch())],
  history: () => [head('최근 들은 곡', true), S.history.length ? rows(S.history, '최근 들은 곡') : empty('아직 들은 곡이 없어요.', toDaily(), toSearch())],
  files() {
    const ts = localTracks(), lost = ts.filter((t) => !hasFile(t.id)).length;
    return [head('내 파일', true), h('p', { className: 'meta', textContent: `이 기기의 브라우저에만 보관해요. 방에 담으면 방 사람들에게 전달되고, 스피커로 들으면 서버에 잠시 올렸다가 지워요.${keptBytes() ? ` 지금 ${size(keptBytes())}를 쓰고 있어요.` : ''} 방문 기록과 사이트 데이터를 지우면 함께 지워지니 원본은 따로 보관해 주세요.` }),
      lost > 0 && h('p', { className: 'warn', textContent: `${lost}곡은 이 기기에 보관되어 있지 않아요. 같은 파일을 한 번만 다시 고르면 계속 들을 수 있어요.` }),
      h('div', { className: 'acts' }, h('button', { className: 'btn', type: 'button', textContent: '파일 고르기', onclick: () => P.chooseFiles(!ts.length) }), h('span', { className: 'sp' }), ts.length > lost && [shuffleBtn(), h('button', { className: 'big', type: 'button', 'aria-label': '모두 재생', onclick: () => P.playAll(ts.filter((t) => hasFile(t.id)), '내 파일') }, ic('play'))]),
      ts.length ? rows(ts, '내 파일', (t) => ({ extra: () => [item('trash', '기기에서 지우기', async () => { await forgetFile(t.id); render(); })] })) : empty('아직 추가한 파일이 없어요. 위의 파일 고르기를 눌러 주세요.')];
  },
  playlist(id) {
    const p = S.playlists.find((x) => x.id === id);
    if (!p) return VIEWS.library();
    const save = () => { keep('playlists'); render(); };
    const menu = () => sheet(p.name, item('edit', '이름 바꾸기', () => ask('이름 바꾸기', [{ label: '이름', value: p.name }], '저장', (n) => { p.name = n; save(); })),
      item('copy', '복제', () => { const c = { id: newId(), name: `${p.name} 복사본`.slice(0, 30), tracks: p.tracks.map((t) => ({ ...t })) }; S.playlists.unshift(c); keep('playlists'); note('플레이리스트를 복제했어요.'); go(`#/playlist/${c.id}`); }),
      item('copy', '중복 곡 빼기', () => { const n = p.tracks.length; p.tracks = dedupe(p.tracks); note(n === p.tracks.length ? '중복 곡이 없어요.' : `중복 ${n - p.tracks.length}곡을 뺐어요.`); save(); }),
      item('down2', 'JSON으로 내보내기', () => saveFile(fileName(p.name), exportPlaylists([p]))),
      item('trash', '플레이리스트 삭제', () => sheet(`"${p.name}"을 삭제할까요?`, h('p', { textContent: '삭제하면 되돌릴 수 없어요.' }), item('trash', '삭제', () => { S.playlists = S.playlists.filter((x) => x !== p); keep('playlists'); go('#/library', true); }))));
    return [head(p.name, true, ib('more', '플레이리스트 관리', menu)), p.tracks.length ? [count(p.tracks), actions(p.tracks, p.name),
      rows(p.tracks, p.name, (t) => ({ extra: () => [item('trash', '여기서 빼기', () => { p.tracks = p.tracks.filter((x) => x !== t); save(); })] }))]
      : empty('곡 옆의 점 세 개를 누르고 "플레이리스트에 담기"를 골라 주세요.', toSearch())];
  },
  queue() {
    const st = { on: '연결됨', retry: '다시 연결하는 중', lost: '연결 끊김' }[R.status], mode = P.repeatMode();
    const tail = (t, i) => h('div', { className: 'tail' }, t.by && avatar(t.by), i === S.index && S.queue.length > 1 && ib('next', '다음 곡으로 넘기기', () => P.step(1)), ib('trash', `${t.title} 빼기`, () => P.removeAt(i)), grip(t, i));
    const mixed = showBadges(S.queue);
    const list = h('div', { id: 'qlist' }, S.queue.map((t, i) => {
      const el = row(t, () => (i === S.index ? P.toggle() : P.jump(i)), { sub: t.by ? `${t.by.name}님${t.source === 'shared' ? '의 파일' : '이 추가'} · ${t.artist}` : t.artist, tail: tail(t, i), mixed });
      el.dataset.i = i; el.classList.toggle('on', i === S.index);
      return el;
    }));
    const tile = (icon, text, fn, on) => { const b = h('button', { type: 'button', onclick: fn }, ic(icon), text); if (on !== undefined) b.setAttribute('aria-pressed', on); return b; };
    return [head(R.room ? R.state?.name || '방에 들어가는 중' : '재생목록', true, S.queue.length > 1 && chip('중복 빼기', P.removeDupes)),
      R.room && [h('p', { className: 'meta' }, '방 코드 ', h('span', { className: 'code', textContent: R.room.code }), h('span', { className: `status ${R.status}`, role: 'status', textContent: st })),
        h('div', { className: 'people' }, (R.state?.members || []).map(avatar), h('span', { className: 'sp' }), R.status === 'lost' && chip('다시 연결', () => R.room.retry(), { icon: 'refresh' }), chip('초대', P.invite, { icon: 'plus' }), chip('나가기', () => P.leaveRoom(), { cls: 'bad' }))],
      S.queue.length ? list : empty(R.room ? '첫 곡을 담아 보세요. 검색이나 믹스에서 고르면 모두에게 재생돼요.' : '재생 중인 곡이 없어요.', toSearch(), toDaily()),
      h('div', { className: 'tiles' }, tile('shuffle', R.room ? '섞기' : '셔플', P.flipShuffle, R.room ? undefined : S.shuffle), tile(mode === 'one' ? 'one' : 'repeat', { off: '반복', all: '전체 반복', one: '한 곡 반복' }[mode], () => { P.flipRepeat(); if (!R.room) render(); }, mode !== 'off'), tile('plus', '곡 추가', () => (R.room ? sheet('방에 곡 추가', item('search', '검색해서 추가', () => go('#/search')), item('library', '보관한 내 파일에서 고르기', () => go('#/files')), item('file', '휴대폰에서 새 파일 고르기', () => P.chooseFiles())) : (() => go('#/search'))()))),
      !R.room && h('p', {}, chip('이 목록으로 같이 듣기', P.newRoom, { icon: 'people' }))];
  },
};
