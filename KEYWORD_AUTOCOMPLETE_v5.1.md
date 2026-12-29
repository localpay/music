# WaveRoom v5.1 검색어 자동완성 패치

## 주요 변경
- 검색창 포커스: 최근 검색과 추천 키워드 표시.
- 입력 즉시 최대 8개 표시: 최근 검색/기기에 저장된 곡명·아티스트, 이전 공식 검색 결과.
- 한글 입력 조합이 끝나고 650ms간 입력이 멈추면 선택한 소스(전체 검색 시 활성화된 공식 음악 소스 중 최대 2개)를 검색해 관련 실제 메타데이터를 보강.
- 실제 메타데이터가 부족하면 입력한 검색어에 장르/음악 유형을 덧붙여 검색어를 확장. 이는 실존 곡명 또는 인기 검색 순위를 의미하지 않음.
- 클릭·터치 또는 방향키(↑/↓) 및 Enter로 선택. Esc 및 포커스 이탈로 닫기.
- YouTube 링크 붙여넣기 동작 그대로 유지.
- 개인 재생 목록, 최근 기록은 추천 API에 보내지 않음. 입력한 검색어만 공식 음원 검색용으로 전송.
- 공식 YouTube Data API 검색 쿼터를 보존하기 위해 키 입력 중에는 YouTube API를 호출하지 않음. 예전에 공식 검색으로 캐시된 YouTube 메타데이터는 YouTube 포함 모드에서 추천에 사용, 실제 검색은 기존 방식으로 수행. YouTube의 비공식 자동완성·스크래핑 미사용.
- 요청 취소, 중복 제거, 응답 순서 역전 방지, 650ms 지연, 서버 분당 30회 제한, 3분 추천 캐시, 오류 시 로컬 추천 유지.

## GitHub/Cloudflare 웹페이지 배포법
1. 기존 v5.0 저장소의 최상위 디렉터리에서 Add file → Upload files.
2. 이 패치 ZIP 압축을 풀고 **public, src, test 하위 파일과 이 설명 파일**을 같은 경로에 업로드하여 덮어쓰기. ZIP 자체나 상위 폴더를 업로드하지 않음.
3. Commit message: WaveRoom v5.1 - Keyword autocomplete.
4. Commit changes. Cloudflare Worker 연결이 설정된 경우 자동 배포. Deployments에서 최신 배포 성공 확인.
5. 브라우저에서 기존 접속주소 새로고침. PWA는 새 서비스워커 캐시(v7)를 사용.
6. 검색창에 '동방박사 별', '재즈', '피아노' 등을 입력하고 추천을 선택해 확인.

**기존 Worker 이름, wrangler.jsonc, API 키, 저장 키, Durable Objects 설정은 패치에 포함하지 않으므로 그대로 유지됩니다.** 기존 v5.0이 설치된 저장소용입니다. 신규 API 키나 별도 DB는 필요하지 않습니다.

## 변경 파일
- public/suggestions.js (신규)
- public/search-suggest-view.js (신규)
- public/views.js
- public/data.js
- public/style.css
- public/sw.js
- src/worker.js
- test/v51-suggestions.test.js (신규)

## 검증
- 기존 62개 + 신규 7개: 총 **69개 통과 / 0개 실패**.
- 공식 소스 및 Worker 응답은 모의 API로 검증. 실제 검색창 이벤트 연결은 소형 DOM 모형으로 검증.
- 실서비스의 API 응답·Chromium 모바일/PC 시각 및 터치 렌더링은 배포 후 실제 기기에서 별도 확인 필요.
