// 앱 안에서 결과를 가져올 수 없는 사이트: 공식 검색 페이지로 연결만 합니다. 곡 목록이나 파일을 서버로 읽어 오지 않습니다.
// 사이트를 더하려면 { name, url } 한 줄을 추가하세요. q는 이미 주소용으로 인코딩된 검색어입니다.
export const OUTSIDE = [
  { name: 'Pixabay 음악', url: (q) => `https://pixabay.com/ko/music/search/${q}/` },
];
export const outsideLinks = (q) => OUTSIDE.map((s) => ({ name: s.name, url: s.url(encodeURIComponent(String(q).trim().slice(0, 100))) }));
