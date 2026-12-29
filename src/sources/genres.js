// 웨이브룸 공통 장르 ↔ 소스별 장르·태그. Audius는 공통 이름을 그대로 씁니다.
//   jamendo: fuzzytags(하나라도 맞으면) / archive: subject / match: 소스가 준 태그를 공통 장르로 되돌릴 때
export const GENRE_MAP = {
  Devotional: { jamendo: 'gospel worship christian', archive: ['gospel', 'hymns', 'worship'], match: /gospel|worship|\bhymns?\b|devotional|\bpraise\b|christian music|sacred/i },
  'Lo-Fi': { jamendo: 'lofi chillhop downtempo', archive: ['lo-fi', 'downtempo'], match: /lo-?fi|chill ?-?hop|down-?tempo|chill-?out|trip-?hop/i },
  'Deep House': { jamendo: 'deephouse', archive: ['deep house'], match: /deep ?house/i },
  'Drum & Bass': { jamendo: 'drumnbass', archive: ['drum and bass', 'dnb'], match: /drum ?(?:&|n|and|'n'?) ?bass|\bdnb\b|jungle/i },
  Trap: { jamendo: 'trap', archive: ['trap'], match: /\btrap\b/i },
  House: { jamendo: 'house', archive: ['house'], match: /\bhouse\b/i },
  Techno: { jamendo: 'techno', archive: ['techno'], match: /techno/i },
  'Hip-Hop/Rap': { jamendo: 'hiphop rap', archive: ['hip-hop', 'hip hop'], match: /hip-? ?hop|\brap\b|boom ?bap/i },
  'R&B/Soul': { jamendo: 'rnb soul', archive: ['soul', 'rnb'], match: /r ?(?:&|n) ?b\b|\bsoul\b/i },
  Jazz: { jamendo: 'jazz', archive: ['jazz'], match: /jazz|swing|bossa/i },
  Classical: { jamendo: 'classical', archive: ['classical', 'piano'], match: /classic(?:al)?\b|orchestra|baroque|piano ?solo/i },
  Ambient: { jamendo: 'ambient', archive: ['ambient'], match: /ambient|drone|meditat|new ?age/i },
  Folk: { jamendo: 'folk', archive: ['folk'], match: /\bfolk\b|country/i },
  Acoustic: { jamendo: 'acoustic singersongwriter', archive: ['acoustic'], match: /acoustic|singer-? ?songwriter/i },
  Funk: { jamendo: 'funk', archive: ['funk'], match: /\bfunk|disco/i },
  Soundtrack: { jamendo: 'soundtrack', archive: ['soundtrack'], match: /soundtrack|cinematic|\bfilm/i },
  Latin: { jamendo: 'latin', archive: ['latin'], match: /latin|salsa|samba|reggaeton/i },
  World: { jamendo: 'world', archive: ['world'], match: /\bworld|ethnic/i },
  Alternative: { jamendo: 'alternative indie', archive: ['indie', 'alternative'], match: /alternative|\bindie/i },
  Rock: { jamendo: 'rock', archive: ['rock'], match: /\brock|metal|punk/i },
  Electronic: { jamendo: 'electronic', archive: ['electronic', 'electronica'], match: /electro|\bidm\b|synth|\bedm\b/i },
  Pop: { jamendo: 'pop', archive: ['pop'], match: /\bpop\b|indie-?pop/i },
};
// 앞에 있는 태그를 먼저 봄. 맞는 것이 없으면 빈 값
export function toGenre(tags) {
  for (const tag of (tags || []).filter(Boolean)) for (const [genre, { match }] of Object.entries(GENRE_MAP)) if (match.test(tag)) return genre;
  return '';
}
