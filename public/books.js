// 오디오북과 오디오성경: LibriVox(자원봉사 낭독, 퍼블릭 도메인). 목록과 파일은 Internet Archive의 공식 주소에서 받습니다.
// 서버는 책 찾기만 하고, 장 목록은 화면이 직접 받아 정리합니다. 서버와 화면이 함께 씁니다.
import { parseLicense } from './license.js';
import { cleanTrack } from './track.js';

export const BOOK_ID = /^[\w.-]{1,100}$/;
export const LANGS = [['ko', '한국어', 'kor OR Korean'], ['en', '영어', 'eng OR English'], ['zh', '중국어', 'zho OR chi OR Chinese'], ['ja', '일본어', 'jpn OR Japanese'], ['es', '스페인어', 'spa OR Spanish'], ['', '모든 언어', '']];
const BIBLE = [['창세기', 'Genesis'], ['출애굽기', 'Exodus'], ['레위기', 'Leviticus'], ['민수기', 'Numbers'], ['신명기', 'Deuteronomy'], ['여호수아', 'Joshua'], ['사사기', 'Judges'], ['룻기', 'Ruth'], ['사무엘상', '1 Samuel'], ['사무엘하', '2 Samuel'], ['열왕기상', '1 Kings'], ['열왕기하', '2 Kings'], ['역대상', '1 Chronicles'], ['역대하', '2 Chronicles'], ['에스라', 'Ezra'], ['느헤미야', 'Nehemiah'], ['에스더', 'Esther'], ['욥기', 'Job'], ['시편', 'Psalm'], ['잠언', 'Proverbs'], ['전도서', 'Ecclesiastes'], ['아가', 'Song of'], ['이사야', 'Isaiah'], ['예레미야애가', 'Lamentations'], ['예레미야', 'Jeremiah'], ['에스겔', 'Ezekiel'], ['다니엘', 'Daniel'], ['호세아', 'Hosea'], ['요엘', 'Joel'], ['아모스', 'Amos'], ['오바댜', 'Obadiah'], ['요나', 'Jonah'], ['미가', 'Micah'], ['나훔', 'Nahum'], ['하박국', 'Habakkuk'], ['스바냐', 'Zephaniah'], ['학개', 'Haggai'], ['스가랴', 'Zechariah'], ['말라기', 'Malachi'],
  ['마태복음', 'Matthew'], ['마가복음', 'Mark'], ['누가복음', 'Luke'], ['요한복음', 'John'], ['사도행전', 'Acts'], ['로마서', 'Romans'], ['고린도전서', '1 Corinthians'], ['고린도후서', '2 Corinthians'], ['갈라디아서', 'Galatians'], ['에베소서', 'Ephesians'], ['빌립보서', 'Philippians'], ['골로새서', 'Colossians'], ['데살로니가전서', '1 Thessalonians'], ['데살로니가후서', '2 Thessalonians'], ['디모데전서', '1 Timothy'], ['디모데후서', '2 Timothy'], ['디도서', 'Titus'], ['빌레몬서', 'Philemon'], ['히브리서', 'Hebrews'], ['야고보서', 'James'], ['베드로전서', '1 Peter'], ['베드로후서', '2 Peter'], ['요한일서', '1 John'], ['요한이서', '2 John'], ['요한삼서', '3 John'], ['유다서', 'Jude'], ['요한계시록', 'Revelation']];
const CLASSICS = [['천로역정', "Pilgrim's Progress"], ['그리스도를본받아', 'Imitation of Christ'], ['고백록', 'Confessions'], ['이솝', 'Aesop'], ['셜록홈즈', 'Sherlock Holmes'], ['오만과편견', 'Pride and Prejudice'], ['톰소여', 'Tom Sawyer'], ['이상한나라의앨리스', 'Alice in Wonderland'], ['크리스마스캐럴', 'Christmas Carol'], ['보물섬', 'Treasure Island'], ['작은아씨들', 'Little Women'], ['빨간머리앤', 'Anne of Green Gables']];
const find = (list, q) => { const s = String(q).replace(/\s+/g, ''); return list.find(([ko]) => s.includes(ko))?.[1] || ''; };
export const bibleBook = (q) => find(BIBLE, q);
export const knownTitle = (q) => Boolean(bibleBook(q) || find(CLASSICS, q) || /성경|성서|바이블/.test(q));
const safe = (q) => String(q).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w && !/^(AND|OR|NOT|TO)$/i.test(w)).slice(0, 6);

// 검색어와 언어 → Internet Archive 검색식. 한국어 책 이름은 영어 제목으로도 찾음
export function bookQuery(q = '', lang = '') {
  const l = LANGS.find(([id]) => id === lang)?.[2], parts = ['collection:librivoxaudio', 'mediatype:audio', 'licenseurl:*publicdomain*'];
  if (l) parts.push(`language:(${l})`);
  const book = bibleBook(q), classic = find(CLASSICS, q);
  if (book) parts.push(`title:(bible AND ${safe(book).join(' AND ')})`);
  else if (/성경|성서|바이블|bible/i.test(q)) parts.push('title:(bible OR testament OR 聖經 OR 聖書 OR 성경)');
  else if (classic) parts.push(`title:(${safe(classic.replace(/'s\b/, '')).join(' AND ')})`);
  else if (safe(q).length) { const w = safe(q).join(' AND '); parts.push(`(title:(${w}) OR creator:(${w}) OR subject:(${w}))`); }
  return parts.join(' AND ');
}
const one = (v) => String((Array.isArray(v) ? v[0] : v) || '');
export const seconds = (v) => one(v).split(':').reduce((a, n) => a * 60 + (Number(n) || 0), 0);
export const artOfBook = (id) => `https://archive.org/services/img/${id}`;
const LANG_KO = { kor: '한국어', korean: '한국어', eng: '영어', english: '영어', zho: '중국어', chi: '중국어', chinese: '중국어', jpn: '일본어', japanese: '일본어', spa: '스페인어', spanish: '스페인어', fre: '프랑스어', fra: '프랑스어', french: '프랑스어', ger: '독일어', deu: '독일어', german: '독일어' };
export function toBook(d) {
  if (!BOOK_ID.test(d?.identifier || '') || !['pd', 'cc0'].includes(parseLicense(one(d.licenseurl))?.code)) return null;
  const hours = seconds(d.runtime) / 3600;
  return { id: d.identifier, title: one(d.title).slice(0, 200), artist: [one(d.creator).slice(0, 80), LANG_KO[one(d.language).toLowerCase()], hours && (hours < 1 ? `${Math.max(1, Math.round(hours * 60))}분` : `${Math.round(hours)}시간`)].filter(Boolean).join(' · '), art: artOfBook(d.identifier) };
}
const short = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h.toString(36); };
// 책 정보 → 장 목록. 말소리라 데이터가 적게 드는 64kbps 파일을 먼저 고름
export function toChapters(item) {
  const m = item?.metadata, lic = parseLicense(one(m?.licenseurl));
  if (!m || !BOOK_ID.test(m.identifier || '') || ![].concat(m.collection || []).includes('librivoxaudio') || !['pd', 'cc0'].includes(lic?.code)) return [];
  const best = new Map();
  for (const f of item.files || []) {
    if (!/\.mp3$/i.test(f.name) || String(f.private) === 'true') continue;
    const k = f.name.replace(/(?:_(?:vbr|64kb|128kb))?\.mp3$/i, ''), old = best.get(k);
    if (!old || (/64kb/i.test(f.name) && !/64kb/i.test(old.name))) best.set(k, f);
  }
  const num = (f) => parseInt(f.track, 10) || Infinity;
  return [...best.entries()].sort(([a, x], [b, y]) => (num(x) - num(y) || 0) || a.localeCompare(b, 'en', { numeric: true })).map(([k, f]) => cleanTrack({
    source: 'book', id: `${m.identifier}~${short(k)}`, title: one(f.title) || k.split('/').pop().replace(/_/g, ' '), artist: one(m.title), art: artOfBook(m.identifier),
    duration: Math.round(seconds(f.length)), link: `https://archive.org/details/${m.identifier}`, licenseUrl: lic.url,
    stream: `https://archive.org/download/${m.identifier}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
  })).filter(Boolean);
}
export const bookIdOf = (t) => (t?.source === 'book' ? t.id.split('~')[0] : '');
// 책 안에서 장 찾기: "요한복음 3" → "John 3"
export function filterChapters(ts, q) {
  const book = bibleBook(q), n = String(q).match(/\d+/)?.[0], plain = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (!book) { const w = plain(q).split(' ').filter(Boolean); return ts.filter((t) => w.every((x) => plain(t.title).includes(x))); }
  const name = plain(book), lead = /^\d/.test(name) ? '' : '(?<![123] |first |second |third )';
  const re = new RegExp(`${lead}\\b${name}s?\\b`);
  return ts.filter((t) => { const s = plain(t.title); if (!re.test(s)) return false; if (!n) return true; const rest = s.slice(s.search(re)).replace(re, '').match(/\d+/g)?.map(Number) || []; return rest.length > 1 && rest[1] > rest[0] ? Number(n) >= rest[0] && Number(n) <= rest[1] : rest[0] === Number(n); });
}
