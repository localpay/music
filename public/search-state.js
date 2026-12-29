import { SOURCES, isMusic } from './sources.js';

// 검색 결과 판단: 몇 곡을 찾았는지 한 줄 문구와, 결과가 없을 때 보여줄 행동
// sources: 켜져 있는 광고 없는 음악 소스 목록. counts.plain = 라이선스 표시가 없는 곡 수
// counts 값: undefined = 찾는 중, 숫자 = 개수, 'fail' = 실패. probe = 유튜브에 있는지 개수만 확인한 값
const isNum = (v) => typeof v === 'number';

export function searchOutcome({ source, adFree, counts, sources = ['audius'] }) {
  const both = source === 'all', music = both || isMusic(source), ids = both ? sources : [source];
  const local = both ? counts.local || 0 : 0;
  const wait = { text: '찾는 중이에요.', zero: false, actions: [], probe: false };
  const nums = ids.map((i) => counts[i]).filter(isNum), pending = ids.some((i) => counts[i] === undefined);
  const found = nums.length ? nums.reduce((a, b) => a + b, local) : pending ? undefined : 'fail';
  if (found === undefined || (found === 0 && pending)) return wait;
  const zero = found === 0;
  const parts = [];

  if (music) {
    const plain = counts.plain || 0;
    parts.push(found === 'fail' ? '광고 없는 곡을 불러오지 못했어요' : `광고 없는 곡 ${found - plain}개`);
    if (ids.length > 1 && found !== 'fail') {
      for (const i of ids) { const n = counts[i], name = SOURCES[i].name; if (n === undefined) parts.push(`${name} 찾는 중`); else if (n === 'fail') parts.push(`${name} 응답 없음`); else if (n) parts.push(`${name} ${n}`); }
    }
    if (plain) parts.push(`라이선스 미표기 ${plain}개 별도`);
    if (zero && adFree) {
      if (counts.probe === undefined) parts.push('YouTube 확인 중');
      else parts.push(isNum(counts.probe) ? `YouTube 포함 시 ${found + counts.probe}개` : 'YouTube는 확인하지 못했어요');
    }
    if (local) parts.push(`내 파일 ${local}개 포함`);
    if (both && counts.podcast) parts.push(isNum(counts.podcast) ? `팟캐스트 ${counts.podcast}개` : '팟캐스트는 불러오지 못했어요');
    if (both && !adFree && counts.youtube !== undefined) parts.push(isNum(counts.youtube) ? `YouTube ${counts.youtube}개` : 'YouTube는 불러오지 못했어요');
  } else {
    const name = SOURCES[source].name;
    parts.push(found === 'fail' ? `${name} 결과를 불러오지 못했어요` : `${name} ${found}개`);
  }
  return {
    text: parts.join(' · '), zero,
    actions: zero ? ['similar', ...(adFree ? ['youtube'] : []), 'files'] : [],
    probe: zero && adFree && music && counts.probe === undefined, // 0개일 때만 유튜브 개수를 물어봄
  };
}
