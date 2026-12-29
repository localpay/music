// 무드 믹스와 시간대·활동 추천 설정. genre = Audius 장르, yt = 광고 없는 곡만 보기를 껐을 때 쓰는 유튜브 검색어
export const MIXES = [
  { id: 'calm', mood: 'Chill', title: '느긋한 오후', desc: '잔잔한 로파이', bg: '#17405c', fg: '#8fd0ff', art: 'waves', yt: '잔잔한 인디 R&B', genre: 'Lo-Fi' },
  { id: 'happy', mood: 'Happy', title: '기분 좋은 날', desc: '발걸음이 가벼워지는 팝', bg: '#a63a08', fg: '#ffc46b', art: 'rays', yt: '기분 좋아지는 신나는 팝', genre: 'Pop' },
  { id: 'focus', mood: 'Focus', title: '조용히 집중', desc: '가사 없는 배경 음악', bg: '#0f4a3c', fg: '#83e6bd', art: 'rings', yt: '집중 피아노 연주곡', genre: 'Ambient' },
  { id: 'drive', mood: 'Drive', title: '창문 내리고', desc: '드라이브용 일렉트로닉', bg: '#0b4f5e', fg: '#6fe5ee', art: 'road', yt: '드라이브 시티팝', genre: 'Electronic' },
  { id: 'night', mood: 'Night', title: '불 끄고 듣기', desc: '늦은 밤의 소울', bg: '#2d2163', fg: '#bdaaff', art: 'moons', yt: '새벽 감성 R&B', genre: 'R&B/Soul' },
  { id: 'rain', mood: 'Rain', title: '비 오는 창가', desc: '재즈와 피아노', bg: '#2b3a4a', fg: '#b9cfe0', art: 'rain', yt: '비 오는 날 재즈', genre: 'Jazz' },
  { id: 'workout', mood: 'Workout', title: '한 세트 더', desc: '운동할 때 듣는 힙합', bg: '#7a1230', fg: '#ff9aa8', art: 'bars', yt: '운동할 때 듣는 힙합', genre: 'Hip-Hop/Rap' },
  { id: 'acoustic', mood: 'Acoustic', title: '나무 의자', desc: '기타 한 대와 목소리', bg: '#5a3b14', fg: '#f0c98a', art: 'arcs', yt: '어쿠스틱 기타 인디', genre: 'Acoustic' },
  { id: 'rock', mood: 'Loud', title: '볼륨 끝까지', desc: '밴드 사운드', bg: '#3b3b12', fg: '#e6e96b', art: 'steps', yt: '밴드 록 명곡', genre: 'Rock' },
  { id: 'classic', mood: 'Classic', title: '빈 객석', desc: '클래식 소품', bg: '#4c2440', fg: '#efaed6', art: 'dots', yt: '클래식 명곡', genre: 'Classical' },
  { id: 'praise', mood: 'Praise', title: '고요한 예배당', desc: '찬양과 가스펠', bg: '#1f3f6b', fg: '#f3d9a4', art: 'glass', yt: '은혜로운 찬양', genre: 'Devotional' },
];

// from시부터 다음 구간 전까지. sun = 해의 높이(0~1), 밤은 달
export const DAYPARTS = [
  { id: 'day-dawn', from: 4, name: '새벽', titles: ['아직 파란 창문', '첫차 기다리는'], sky: ['#1b2550', '#c4707a'], sun: 0.12, tag: '고요한', genre: 'Ambient', act: ['sleep', 'sleep'] },
  { id: 'day-morning', from: 7, name: '아침', titles: ['버스 창가 자리', '커피 내리는'], sky: ['#3f7fd0', '#ffc36a'], sun: 0.45, tag: '상쾌한', genre: 'Acoustic', act: ['commute', 'rest'] },
  { id: 'day-noon', from: 11, name: '한낮', titles: ['햇빛 드는 골목', '점심 산책'], sky: ['#1f6fbd', '#8cc9e6'], sun: 0.85, tag: '산뜻한', genre: 'Pop', act: ['focus', 'walk'] },
  { id: 'day-evening', from: 16, name: '저녁', titles: ['퇴근길 노을', '느리게 걷는'], sky: ['#40358a', '#ff8a4c'], sun: 0.25, tag: '노을', genre: 'R&B/Soul', act: ['commute', 'walk'] },
  { id: 'day-night', from: 20, name: '밤', titles: ['스탠드 하나 켠', '창밖이 조용한'], sky: ['#0d1430', '#3c3f8f'], sun: 0.7, moon: true, tag: '잔잔한', genre: 'Lo-Fi', act: ['rest', 'rest'] },
];
export const ACTIVITIES = [
  { id: 'commute', name: '출퇴근길', title: '이어폰 한쪽씩', genre: 'Pop' },
  { id: 'focus', name: '집중', title: '알림 꺼 둔', genre: 'Ambient' },
  { id: 'workout', name: '운동', title: '숨이 차오르는', genre: 'Hip-Hop/Rap' },
  { id: 'walk', name: '산책', title: '한 정거장 걷는', genre: 'Acoustic' },
  { id: 'rest', name: '휴식', title: '소파에 기댄', genre: 'Lo-Fi' },
  { id: 'sleep', name: '잠들기 전', title: '이불 속', genre: 'Ambient' },
];

const hourText = (h) => `${h < 12 ? '오전' : '오후'} ${h > 12 ? h - 12 : h}시`;
export function daypart(date = new Date(), activityId) {
  const h = date.getHours(), weekend = [0, 6].includes(date.getDay());
  const i = h < 4 ? DAYPARTS.length - 1 : DAYPARTS.findLastIndex((d) => d.from <= h);
  const part = DAYPARTS[i], usual = part.act[Number(weekend)];
  const activity = ACTIVITIES.find((a) => a.id === activityId) || ACTIVITIES.find((a) => a.id === usual);
  const day = ['일', '월', '화', '수', '목', '금', '토'][date.getDay()];
  const phrase = activity.id === usual ? part.titles[Number(weekend)] : activity.title;
  return {
    ...part, activity, weekend, title: `${phrase} ${day}요일 ${part.name}`, next: hourText(DAYPARTS[(i + 1) % DAYPARTS.length].from),
    key: `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}|${part.id}|${activity.id}`,
  };
}
// 서버가 허용하는 장르 목록
export const GENRES = [...new Set([...MIXES, ...DAYPARTS, ...ACTIVITIES].map((m) => m.genre)), 'Alternative', 'House', 'Deep House', 'Techno', 'Folk', 'Funk', 'Soundtrack', 'World', 'Latin', 'Trap', 'Drum & Bass'];
