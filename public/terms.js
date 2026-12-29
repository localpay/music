// 한국어 무드·장르 낱말 → 영어 검색어. 가수·곡 이름으로 보이는 검색어는 넓히지 않습니다.
const TERMS = [
  [/재즈|jazz/i, ['jazz']], [/로파이|lo-?fi/i, ['lofi']], [/힙합|래퍼|hip-?hop/i, ['hiphop']], [/알앤비|r\s?&\s?b|소울/i, ['soul', 'rnb']],
  [/발라드/, ['ballad']], [/클래식|교향곡|협주곡/, ['classical']], [/피아노/, ['piano']], [/기타(?:$|\s)|통기타/, ['guitar']], [/어쿠스틱/, ['acoustic']], [/포크(?:$|\s)/, ['folk']],
  [/(?:^|\s)[록락](?:$|\s|밴드|음악)|메탈/, ['rock']], [/일렉|전자 ?음악/, ['electronic']], [/하우스 ?(?:음악|$)/, ['house']], [/테크노/, ['techno']], [/앰비언트|명상/, ['ambient', 'meditation']],
  [/시티팝/, ['synthpop', 'funk']], [/(?:^|\s)비(?:$|\s)|비오는|장마|빗소리/, ['rain', 'piano']], [/(?:^|\s)눈 오는|크리스마스|캐럴/, ['christmas']], [/운동|헬스|러닝|달리기/, ['workout', 'energetic']],
  [/집중|공부|독서|코딩/, ['study', 'instrumental']], [/수면|자장가|잠들|잠잘/, ['sleep', 'calm']], [/드라이브/, ['drive', 'synthwave']], [/신나|파티/, ['party', 'dance']],
  [/잔잔|휴식|카페|힐링|편안/, ['calm', 'relaxing']], [/이별|슬픈|우울/, ['sad', 'melancholic']], [/새벽|(?:^|\s)밤(?:$|\s|에)/, ['night']], [/아침|출근/, ['morning']], [/여름/, ['summer']], [/사랑 ?노래|로맨틱/, ['romantic', 'love']],
];
// 무드 낱말을 모두 뺐을 때 남는 말이 있으면 이름이 섞인 검색어로 봄
const FILLER = /오는|날|듣기|좋은|듣는|노래|음악|곡|때|할|에|좀|틀어줘|추천|감성|분위기/g;
export function expandQuery(q) {
  const hit = TERMS.filter(([re]) => re.test(q));
  if (!hit.length) return { words: [], named: true };
  const rest = hit.reduce((s, [re]) => s.replace(new RegExp(re.source, 'giu'), ' '), q).replace(FILLER, ' ').replace(/[\s\p{P}]+/gu, '');
  const firsts = hit.map(([re, w]) => [q.search(re), w]).sort((a, b) => a[0] - b[0]).map(([, w]) => w);
  const words = [...new Set([...firsts.map((w) => w[0]), ...firsts.flatMap((w) => w.slice(1))])].slice(0, 4);
  return { words, named: rest.length > 1 };
}
