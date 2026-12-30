// 곡 하나에서 이어지는 라디오. 유튜브의 "관련 영상" 공식 기능은 2023년 8월에 없어져서,
// 곡 정보(가수, 태그, 주제)로 공식 검색을 두 번 하고 결과를 섞습니다. 서버와 화면이 함께 씁니다.
export const RADIO_CTX = '라디오 · ';
const plain = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const NOISE = /[([【][^)\]】]*[)\]】]/g;
// 제목과 채널 이름에서 가수와 곡 이름을 나눔. "가수 - 제목"이 보통이고, 채널 이름이 뒤쪽이면 "제목 - 가수"
export function split(title, artist) {
  const clean = String(title || '').replace(NOISE, ' ').split(/\s*[|｜]\s*/).map((x) => x.trim()).find(Boolean) || String(title || '').trim();
  const channel = String(artist || '').replace(/ - Topic$|VEVO$/i, '').replace(/\s*(?:official|공식)(?:\s*(?:channel|채널))?\s*$/i, '').trim();
  const [a, ...rest] = clean.split(/\s+[-–—]\s+/).map((x) => x.trim()).filter(Boolean), b = rest.join(' ');
  if (!b) return { who: channel || a || clean, name: a || clean };
  return plain(b) === plain(channel) ? { who: channel, name: a } : { who: a, name: b };
}
// [찾을 말, 한국어 검색어, 영어 검색어]
const STYLES = [
  [/찬양|찬송|ccm|워십|복음성가|예배|가스펠|gospel|worship|hymn|christian/i, '찬양 CCM', 'worship songs'], [/재즈|\bjazz\b/i, '재즈', 'jazz'], [/로파이|lo-?fi/i, '로파이', 'lofi'],
  [/트로트|trot\b/i, '트로트', 'trot'], [/힙합|hip.?hop|\brap\b/i, '힙합', 'hip hop'], [/발라드|ballad/i, '발라드', 'ballad'], [/알앤비|\br&b\b|rhythm.and.blues|\bsoul\b/i, 'R&B', 'R&B'],
  [/클래식|교향곡|협주곡|classical/i, '클래식', 'classical music'], [/국악|판소리|민요|가야금/i, '국악', 'korean traditional music'], [/인디|\bindie\b|independent.music/i, '인디 음악', 'indie music'],
  [/메탈|\bmetal\b/i, '메탈', 'metal'], [/록 ?음악|밴드|\brock\b/i, '록 밴드', 'rock'], [/포크|통기타|\bfolk\b|country.music/i, '포크', 'folk'], [/ost\b|soundtrack/i, 'OST', 'soundtrack'],
  [/일렉트로닉|\bedm\b|electronic|house.music|techno/i, 'EDM', 'electronic music'], [/케이팝|k-?pop|아이돌/i, '케이팝', 'kpop'], [/피아노|\bpiano\b/i, '피아노 연주곡', 'piano music'], [/\bpop\b|팝송/i, '인기곡', 'pop songs'],
];
// seed: { title, artist, tags, topics } → 공식 검색에 쓸 말 두 개
export function radioQueries({ title = '', artist = '', tags = [], topics = [] }) {
  const who = split(title, artist).who.slice(0, 60);
  const ko = /[가-힣]/.test(`${title} ${artist}`), topicText = topics.map((t) => decodeURIComponent(String(t).split('/').pop() || '').replace(/_/g, ' ')).join(' ');
  const style = [`${title} ${artist}`, tags.join(' '), topicText].map((text) => STYLES.find(([re]) => re.test(text))).find(Boolean);
  const tag = tags.find((x) => { const p = plain(x); return p.length > 1 && p.length < 16 && !plain(title).includes(p) && !plain(who).includes(p) && !p.includes(plain(who)) && !/shorts|official|music|video|mv|뮤비|가사|lyrics/i.test(x); });
  return { artist: who, similar: style ? style[ko ? 1 : 2] : tag || (ko ? '인기 가요' : 'popular songs') };
}
// 같은 노래의 다른 버전, 짧은 영상, 긴 모음 영상과 이미 있는 곡을 빼고 비슷한 곡 2 : 같은 가수 1로 섞음
export function mixRadio(seed, similar, same, { limit = 60 } = {}) {
  const used = new Set([seed.id]), want = plain(split(seed.title, seed.artist).name);
  const ok = (t) => {
    if (!t || used.has(t.id) || t.live || (t.duration && (t.duration < 90 || t.duration > 900))) return false;
    const name = plain(t.title);
    if (want && (plain(split(t.title, t.artist).name) === want || (want.length > 3 && name.includes(want)))) return false;
    used.add(t.id); return true;
  };
  const per = {}, few = (t) => { const k = plain(t.artist); per[k] = (per[k] || 0) + 1; return per[k] <= 4; };
  const a = similar.filter(ok).filter(few), b = same.filter(ok).slice(0, 20), out = [];
  while ((a.length || b.length) && out.length < limit) out.push(...a.splice(0, 2), ...b.splice(0, 1));
  return out.slice(0, limit);
}
// 진짜 YouTube Music 라디오. 목록을 읽어 오지 않고 공식 서비스에서 엽니다.
export const youtubeMusicRadio = (id) => (/^[\w-]{11}$/.test(id) ? `https://music.youtube.com/watch?v=${id}&list=RDAMVM${id}` : null);
