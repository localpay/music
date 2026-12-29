// 말한 문장을 명령으로 바꾸는 함수. 문구를 추가하려면 여기만 고치면 됩니다.
const END = '(?:\\s*(?:해|해줘|해 줘|해주세요|줘|주세요|틀어줘|틀어 줘|재생|재생해줘|으로|로))*$';
const rule = (body) => new RegExp(`^(?:${body})${END}`);

const RULES = [
  ['mute', rule('음소거|소리 ?(?:꺼|끄기)')],
  ['daily', rule('(?:오늘|데일리|추천) ?(?:의)? ?(?:추천|리스트|플레이리스트|곡|노래)(?: ?(?:틀어|재생))?')],
  ['forward', rule('(?:15|십오) ?초 ?(?:앞으로|건너뛰어|뒤로 ?넘겨)|앞으로 ?감기|빨리 ?감기')],
  ['back', rule('(?:15|십오) ?초 ?(?:뒤로|전으로)|되감기')],
  ['together', rule('같이 ?듣기|같이 ?듣기 ?(?:시작|열어|만들어)')],
  ['liked', rule('(?:내가 ?)?좋아요 ?(?:한|누른) ?(?:곡|노래|음악)(?:들)?(?: ?(?:틀어|재생))?')],
  ['next', rule('다음|다음 ?(?:곡|노래|거)|넘겨|넘어가|스킵|건너뛰어|건너뛰기')],
  ['prev', rule('이전|이전 ?(?:곡|노래|거)|앞 ?곡|뒤로')],
  ['pause', rule('멈춰|멈추기|정지|일시 ?정지|그만|스톱|스탑|(?:노래|음악) ?(?:꺼|멈춰|정지)|꺼')],
  ['resume', rule('재생|계속|계속 ?재생|다시 ?재생|이어서 ?재생|틀어|(?:노래|음악) ?(?:틀어|재생|켜)')],
  ['volumeUp', rule('(?:볼륨|소리|음량) ?(?:을|를)? ?(?:올려|키워|높여|크게|업)|더 크게|크게')],
  ['volumeDown', rule('(?:볼륨|소리|음량) ?(?:을|를)? ?(?:내려|줄여|낮춰|작게|다운)|더 작게|작게')],
  ['shuffle', rule('셔플|랜덤 ?재생|섞어|무작위 ?재생')],
  ['repeat', rule('반복|반복 ?재생|한 ?곡 ?반복')],
  ['like', rule('좋아요|찜|(?:이 ?(?:곡|노래) ?)?(?:좋아요|찜)')],
];

export function parseCommand(raw) {
  const text = String(raw || '').trim().replace(/[.?!,]+$/g, '').replace(/\s+/g, ' ');
  if (!text) return { type: 'none' };

  const vol = text.match(/^(?:볼륨|소리|음량)\s*(\d{1,3})\s*(?:퍼센트|%)?/);
  if (vol) return { type: 'volume', value: Math.min(100, Number(vol[1])) };
  const sleep = text.match(/^(\d{1,3})\s*분\s*(?:뒤|후|있다가?)에?\s*(?:꺼|멈춰|정지|끄)/);
  if (sleep && Number(sleep[1])) return { type: 'sleep', value: Number(sleep[1]) };
  for (const [type, re] of RULES) if (re.test(text)) return { type };

  const verb = text.match(/\s*(틀어|재생해|재생|들려|검색해|검색|찾아)\s*(?:줘|주세요|줄래|봐)?$/);
  let query = verb ? text.slice(0, verb.index) : text;
  query = query.replace(/\s*좀$/, '').replace(/(.)\s*(?:노래|음악)(?:를|을)?$/, '$1').trim();
  if (/팟캐스트/.test(query)) return { type: 'podcast', query: query.replace(/\s*팟캐스트\s*/g, ' ').trim() };
  if (!query) return { type: 'resume' };
  return { type: 'search', query, play: !(verb && /검색|찾아/.test(verb[1])) };
}

// 유튜브 링크에서 영상/재생목록 ID 추출
export function parseYouTubeLink(text) {
  let url;
  try { url = new URL(text.trim()); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let v = null;
  if (host === 'youtu.be') v = url.pathname.slice(1);
  else if (host === 'youtube.com') v = url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
  else return null;
  const list = url.searchParams.get('list');
  // RD로 시작하는 자동 믹스는 공식 API로 읽을 수 없어 영상만 사용
  const usable = list && !/^(RD|WL|LL)/.test(list) ? list : null;
  if (v && !/^[\w-]{11}$/.test(v)) v = null;
  return v || usable ? { v, list: usable } : null;
}
