// 화면 공용 도구: 요소 만들기, 아이콘, 표지 그림, 알림, 창
export const $ = (id) => document.getElementById(id);
// 글자는 항상 textContent로 넣어 입력값이 HTML로 해석되지 않게 함
export const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('--')) e.style.setProperty(k, v);
    else if (k.includes('-') || k === 'role') e.setAttribute(k, v);
    else e[k] = v;
  }
  e.append(...kids.flat(3).filter((x) => x != null && x !== false && x !== 0));
  return e;
};
// inner에는 이 파일의 고정된 그림만 들어감 (사용자 입력 금지)
const svg = (cls, box, inner) => { const t = document.createElement('template'); t.innerHTML = `<svg class="${cls}" viewBox="${box}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inner}</svg>`; return t.content.firstChild; };
const F = 'fill="currentColor"';
const ICONS = {
  cast: `<path d="M3 7V5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-7M3 11a8 8 0 0 1 8 8M3 15a4 4 0 0 1 4 4M3 19h.1"/>`,
  castOff: `<path d="M3 7V5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-7M3 11a8 8 0 0 1 8 8M3 15a4 4 0 0 1 4 4M3 19h.1M2 2l20 20"/>`,
  check: `<path d="m5 12.500 4.500 4.500L19 7.500"/>`, tune: `<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.500"/><circle cx="8" cy="16" r="2.500"/>`, yt: `<rect x="3" y="6" width="18" height="12" rx="3"/><path ${F} d="M10.500 9.500v5l4-2.500z"/>`,
  file: `<path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>`,
  mute: `<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>`,
  one: `<path d="M4 11V9.500A2.500 2.500 0 0 1 6.500 7H19M16.500 4.500 19 7l-2.500 2.500M20 13v1.500a2.500 2.500 0 0 1-2.500 2.500H5M7.500 19.500 5 17l2.500-2.500"/><text x="12" y="14.800" font-size="7.500" font-weight="800" text-anchor="middle" ${F} stroke="none">1</text>`,
  later: `<path d="M4 6h16M4 11h9M4 16h9M18 11v8M14.500 15.500 18 19l3.500-3.500"/>`, copy: `<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>`,
  down2: `<path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14"/>`, up: `<path d="M12 16V5M7.500 9 12 4.500 16.500 9M5 20h14"/>`, refresh: `<path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300L20 9.500M20 4.500v5h-5"/>`, info: `<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 7.800v.1"/>`,
  home: `<path d="M4 11l8-7 8 7v9h-5.500v-5.500h-5V20H4z"/>`, search: `<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>`,
  library: `<path d="M5 4v16M10 4v16M15 4.500l4.500 15"/>`, plus: `<path d="M12 5v14M5 12h14"/>`,
  pin: `<path d="M9 4h6l-1 6 3.500 3.500h-11L10 10zM12 13.500V20"/>`,
  mic: `<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>`,
  play: `<path ${F} d="M8 5.500v13l10.500-6.500z"/>`, pause: `<path d="M8.500 6v12M15.500 6v12" stroke-width="3.400"/>`,
  next: `<path ${F} d="M6 6v12l9-6z"/><path d="M18 6v12"/>`, prev: `<path ${F} d="M18 6v12l-9-6z"/><path d="M6 6v12"/>`,
  shuffle: `<path d="M3 7h3.500c5 0 6 10 11 10H21M3 17h3.500c1.600 0 2.800-1 3.800-2.400M13.500 9.200C14.500 7.900 15.700 7 17.500 7H21M18.500 4.500 21 7l-2.500 2.500M18.500 14.500 21 17l-2.500 2.500"/>`,
  repeat: `<path d="M4 11V9.500A2.500 2.500 0 0 1 6.500 7H19M16.500 4.500 19 7l-2.500 2.500M20 13v1.500a2.500 2.500 0 0 1-2.500 2.500H5M7.500 19.500 5 17l2.500-2.500"/>`,
  heart: `<path d="M12 19.500S4 14.800 4 9.300A4.200 4.200 0 0 1 12 7.500a4.200 4.200 0 0 1 8 1.800c0 5.500-8 10.200-8 10.200z"/>`,
  more: `<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.500"/>`, back: `<path d="M19 12H5M11 6l-6 6 6 6"/>`, down: `<path d="m5 9 7 7 7-7"/>`,
  people: `<circle cx="9" cy="8.500" r="3.500"/><path d="M2.500 19.500c.5-4 3-6 6.500-6s6 2 6.500 6M16 5.300a3.500 3.500 0 0 1 0 6.400M18.500 14c1.800.9 2.800 2.700 3 5.500"/>`,
  timer: `<circle cx="12" cy="13.500" r="7"/><path d="M12 9.500v4M9.500 3h5"/>`, share: `<circle cx="6" cy="12" r="2.500"/><circle cx="17.500" cy="5.500" r="2.500"/><circle cx="17.500" cy="18.500" r="2.500"/><path d="m8.300 10.700 7-4M8.300 13.300l7 4"/>`,
  queue: `<path d="M4 6h16M4 11h16M4 16h9M17 14v6l4-3z"/>`, grip: `<path d="M5 9h14M5 15h14"/>`, trash: `<path d="M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13"/>`,
  volume: `<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9a4 4 0 0 1 0 6"/>`, link: `<path d="M10 14 20 4M14 4h6v6M18 14v6H4V6h6"/>`, edit: `<path d="m4 20 1-4L16 5l3 3L8 19z"/>`,
  back15: `<path d="M5.500 5v4h4M5.800 9a8 8 0 1 1-1.500 6"/><text x="12.300" y="16.600" font-size="7.500" font-weight="800" text-anchor="middle" ${F} stroke="none">15</text>`,
  fwd15: `<path d="M18.500 5v4h-4M18.200 9a8 8 0 1 0 1.500 6"/><text x="11.700" y="16.600" font-size="7.500" font-weight="800" text-anchor="middle" ${F} stroke="none">15</text>`,
};
export const ic = (n) => svg('ic', '0 0 24 24', ICONS[n]);
export const setIcon = (el, n) => { if (el.dataset.ic !== n) { el.dataset.ic = n; el.replaceChildren(ic(n)); } };
export const ib = (n, label, onclick, cls = '') => h('button', { className: `ib ${cls}`, type: 'button', 'aria-label': label, onclick }, ic(n));
export const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const H = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = String(s % 60).padStart(2, '0');
  return H ? `${H}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
};
export const total = (ts) => { const m = Math.round(ts.reduce((a, t) => a + (t.duration || 0), 0) / 60); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
export const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

let noteTimer;
export function note(text, err = false) {
  clearTimeout(noteTimer);
  if (text) $('note').textContent = text;
  $('note').className = text ? `show${err ? ' err' : ''}` : '';
  if (text) noteTimer = setTimeout(() => { $('note').className = ''; }, err ? 5500 : 3200);
}

/* ---------- 추상 도형 표지 ---------- */
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const PATTERNS = {
  waves: (s) => { const amp = 5 + (s % 8), fr = 1 + ((s >>> 3) % 4) * 0.5; return range(8, (l) => `<path d="${range(27, (i) => `${i ? 'L' : 'M'}${i * 4 - 2} ${(8 + l * 9 + amp * Math.sin(((l + 1) / 9) * Math.PI) * Math.sin((i / 26) * Math.PI * 2 * fr + l * 0.55 + (s % 7))).toFixed(1)}`)}"/>`); },
  rays: (s) => `<circle cx="${62 + (s % 20)}" cy="30" r="11" fill="currentColor" stroke="none"/>` + range(18, (i) => { const a = (i / 18) * Math.PI * 2, x = 62 + (s % 20), r = i % 2 ? 34 : 27; return `<path d="M${(x + 17 * Math.cos(a)).toFixed(1)} ${(30 + 17 * Math.sin(a)).toFixed(1)}L${(x + r * Math.cos(a)).toFixed(1)} ${(30 + r * Math.sin(a)).toFixed(1)}"/>`; }),
  rings: (s) => range(7, (i) => `<circle cx="${50 + (s % 5) * 6}" cy="34" r="${5 + i * 9}"/>`),
  road: () => range(7, (i) => `<path d="M${50 + (i - 3) * 3} 6L${50 + (i - 3) * 26} 74"/>`) + '<path d="M0 6H100"/>',
  moons: (s) => range(5, (i) => { const x = 10 + i * 20, y = 18 + ((s >>> i) % 3) * 13; return `<path fill="currentColor" stroke="none" d="M${x} ${y - 9}a9 9 0 1 0 8 13a7.500 7.500 0 0 1-8-13z"/>`; }),
  rain: (s) => range(26, (i) => { const x = (i * 37 + s) % 104, y = (i * 23) % 62, l = 7 + (i % 4) * 4; return `<path d="M${x} ${y}l${-l * 0.35} ${l}"/>`; }),
  bars: (s) => range(11, (i) => { const b = 12 + ((s >>> i) % 5) * 9 + (i % 3) * 5; return `<path stroke-width="5.500" d="M${5 + i * 9} ${36 - b / 2}v${b}"/>`; }),
  arcs: () => range(3, (r) => range(5, (c) => range(3, (k) => `<path d="M${c * 24 - 12 + k * 4} ${22 + r * 20}a${11 - k * 4} ${11 - k * 4} 0 0 1 ${22 - k * 8} 0"/>`))),
  steps: (s) => range(8, (i) => `<path d="M${i * 14 - 20} 74v-${10 + (s % 4)}h14v-14h14v-14h14v-14h14v-14h14"/>`),
  dots: (s) => range(48, (i) => `<circle fill="currentColor" stroke="none" cx="${8 + (i % 8) * 12}" cy="${8 + Math.floor(i / 8) * 11}" r="${1 + ((s >>> (i % 13)) % 4) * 1.1}"/>`),
};
const KINDS = Object.keys(PATTERNS); // 이름으로 고르는 표지용. 아래 glass는 찬양 믹스 전용
PATTERNS.glass = () => range(4, (i) => `<path d="M${14 + i * 24} 78V30a10 14 0 0 1 20 0V78M${24 + i * 24} 16V78M${14 + i * 24} 46h20"/>`);
const COLORS = [['#17405c', '#8fd0ff'], ['#a63a08', '#ffc46b'], ['#0f4a3c', '#83e6bd'], ['#0b4f5e', '#6fe5ee'], ['#2d2163', '#bdaaff'], ['#7a1230', '#ff9aa8'], ['#5a3b14', '#f0c98a'], ['#4c2440', '#efaed6']];
const look = (id) => { const s = hash(id); return { bg: COLORS[s % COLORS.length][0], fg: COLORS[s % COLORS.length][1], art: KINDS[(s >>> 4) % KINDS.length] }; };
export function cover(id, title, { bg, fg, art, mood } = look(id)) {
  return h('span', { className: 'cover', '--b': bg, '--f': fg }, svg('', '0 0 100 100', `${PATTERNS[art](hash(id))}<path d="M0 58H100V100H0z" fill="${bg}" stroke="none" opacity=".86"/>`), h('span', {}, mood && h('i', { textContent: mood }), h('b', { textContent: title })));
}
const uris = new Map();
// 표지가 없는 곡(내 파일)용 그림
export function artOf(t) {
  if (t.art) return t.art;
  if (!uris.has(t.id)) { const l = look(t.id); uris.set(t.id, `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 0 72 72" color="${l.fg}" stroke="${l.fg}" fill="none" stroke-width="2.600" stroke-linecap="round"><path d="M0 0H100V100H0z" fill="${l.bg}" stroke="none"/>${PATTERNS[l.art](hash(t.id))}</svg>`)}`); }
  return uris.get(t.id);
}
// 표지가 없는 곡의 움직이는 그림. 곡마다 색과 모양이 정해져 있고, 움직임은 style.css의 .viz가 맡음
const WAVE = (y, a) => `M0 ${y}${range(8, (i) => `q12.500 ${i % 2 ? a : -a} 25 0`)}V100H0z`; // 주기 50이라 절반 옮기면 이어짐
const MOTION = {
  waves: () => `<circle class="glow" cx="50" cy="38" r="17"/><g class="flow"><path class="w1" d="${WAVE(58, 16)}"/><path class="w2" d="${WAVE(68, 13)}"/><path class="w3" d="${WAVE(79, 10)}"/></g>`,
  bars: () => `<g class="beat">${range(9, (i) => `<rect x="${11 + i * 9}" y="14" width="6" height="72" rx="3"/>`)}</g>`,
  voice: () => `<g class="talk">${range(13, (i) => { const n = 12 + 44 * Math.sin(((i + 1) / 14) * Math.PI); return `<rect x="${10.5 + i * 6.2}" y="${(50 - n / 2).toFixed(1)}" width="3.200" height="${n.toFixed(1)}" rx="1.600"/>`; })}</g>`,
  rings: () => `<g class="ring">${range(4, () => '<circle cx="50" cy="50" r="46"/>')}</g><circle class="core" cx="50" cy="50" r="11"/>`,
};
export const motionOf = (t) => (t.source === 'station' ? 'rings' : t.source === 'podcast' || t.source === 'book' ? 'voice' : ['waves', 'bars', 'rings'][(hash(t.id) >>> 7) % 3]);
export function drawMotion(el, t) {
  const key = `${t.source}:${t.id}`;
  if (el.dataset.key === key) return;
  const l = look(t.id); el.dataset.key = key;
  el.style.setProperty('--b', l.bg); el.style.setProperty('--f', l.fg);
  el.replaceChildren(svg('', '0 0 100 100', MOTION[motionOf(t)]()));
}
// 시간대 하늘과 언덕
let skies = 0;
export function sky(d) {
  const y = 190 - d.sun * 130, r = d.moon ? 40 : 92, id = `sky${skies += 1}`, c = d.moon ? '#f4f1d8' : '#ffd23f';
  return svg('', '0 0 360 240', `<defs><radialGradient id="${id}"><stop offset=".35" stop-color="${c}"/><stop offset="1" stop-color="${d.moon ? c : '#ff9a3d'}" stop-opacity="0"/></radialGradient></defs><circle cx="262" cy="${y}" r="${r}" fill="url(#${id})"/><path d="M0 178C70 130 130 196 210 160S330 150 360 170V240H0z" fill="#0b0d0c" opacity=".28"/><path d="M0 206C90 176 170 226 250 192S340 196 360 200V240H0z" fill="#0b0d0c" opacity=".38"/>`);
}

/* ---------- 아래에서 올라오는 창 ---------- */
export function sheet(title, ...kids) {
  const d = $('dlg');
  d.replaceChildren(h('h2', { id: 'dlg-title', textContent: title }), ...kids.flat(3).filter(Boolean));
  if (!d.open) d.showModal();
}
export const item = (icon, text, fn, pressed) => { const b = h('button', { className: 'item', type: 'button', onclick: () => { $('dlg').close(); fn(); } }, ic(icon), text); if (pressed !== undefined) b.setAttribute('aria-pressed', pressed); return b; };
export function ask(title, fields, button, fn, hint) {
  const inputs = fields.map((f) => h('input', { type: 'text', required: true, maxLength: f.max || 30, value: f.value || '', placeholder: f.ph || '', autocomplete: 'off', autocapitalize: f.caps ? 'characters' : 'off' }));
  const form = h('form', {}, fields.map((f, i) => h('label', {}, f.label, inputs[i])), h('button', { className: 'btn', textContent: button }));
  form.onsubmit = (e) => { e.preventDefault(); const v = inputs.map((i) => i.value.trim()); if (v.every(Boolean)) { $('dlg').close(); fn(...v); } };
  sheet(title, hint && h('p', { textContent: hint }), form);
}
export async function share(title, url) {
  try {
    if (navigator.share) await navigator.share({ title, url });
    else { await navigator.clipboard.writeText(url); note('링크를 복사했어요.'); }
  } catch (e) { if (e.name !== 'AbortError') note(url); }
}
// 이메일처럼 링크 미리보기가 없는 곳을 위해 대표 이미지를 파일로 함께 보냄. 파일 공유가 안 되면 링크만
export async function shareWithImage(file, title, text, url) {
  const data = { files: [file], title, text: `${text}\n${url}` };
  if (!file || !navigator.canShare?.(data)) return share(title, url);
  try { await navigator.share(data); } catch (e) { if (e.name !== 'AbortError') await share(title, url); }
}
export function saveFile(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function pickFiles(accept, multiple, fn) {
  const i = h('input', { type: 'file', accept, multiple });
  i.onchange = () => { if (i.files.length) fn([...i.files]); };
  i.click();
}
