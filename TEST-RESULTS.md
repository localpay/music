# WaveRoom v5.3 테스트 결과

- Node.js v24.24.0 / npm 11.21.3
- `npm test`: 기존 81개 + 화면 잠금/백그라운드 신규 12개 = 93개 성공 / 실패 0 / 건너뜀 0.
- 전체 public/src JS `node --check` 통과.
- 실제 갤럭시 잠금화면 및 OS 배터리 정책, 스피커 출력은 미검증. 수동 체크리스트는 BACKGROUND_v5.3_GUIDE.md 참고.

## 실제 npm test 출력

```text
npm warn Unknown env config "http-proxy". This will stop working in the next major version of npm. See `npm help npmrc` for supported config options.

> test
> node --test

✔ 재생 조작 명령 (11.429694ms)
✔ 검색 명령 (5.140895ms)
✔ 유튜브 링크 (0.515875ms)
✔ 재생 시간 (0.431077ms)
✔ 방: 담기, 순서, 넘기기, 삭제 (3.774638ms)
✔ 방: 잘못된 곡과 과한 입력 차단 (7.212348ms)
✔ 새 음성 명령 (7.430134ms)
✔ 시간대 (1.036809ms)
✔ Jamendo: 공통 형식 변환, 키처럼 보이는 값 제거, 라이선스 없는 곡 제외 (31.880318ms)
✔ Openverse: 밀리초 변환, music만, 재생할 수 없는 주소와 라이선스 없는 곡 제외, 토큰 재사용 (11.171802ms)
✔ Internet Archive: 라이선스가 분명한 음반만, 곡 고르기, 음반 하나가 실패해도 나머지 표시 (9.588241ms)
✔ Audius: 라이선스 표시가 없으면 "광고 없음"이라고 적지 않음 (3.243696ms)
✔ 라이선스 해석: 아는 것만, 나머지는 추측하지 않음 (0.693707ms)
✔ 상업 모드: NC·미표기·Jamendo 제외, 질의에도 반영 (13.09584ms)
✔ 출처 표시: 제목, 아티스트, 라이선스, 원본 링크 (1.728042ms)
✔ 음원 주소: 허용된 곳만 통과 (0.885546ms)
✔ 서버는 정해진 공식 API로만 나감 (SSRF 차단) (1.314338ms)
✔ 키가 없으면 그 소스만 조용히 꺼짐 (3.273491ms)
✔ 한 소스가 실패하거나 느려도 나머지는 정상, 오류에 키가 새지 않음 (5.22441ms)
✔ Worker 캐시 재사용, 소스별 호출 제한 (1.74847ms)
✔ 만료된 Jamendo 주소 새로 받기 (1.884774ms)
✔ 중복 제거: 제목·아티스트·재생 시간 (0.393166ms)
✔ 한국어 검색어 넓히기: 무드는 영어로, 가수·곡명은 원문만 (4.769299ms)
✔ 장르 매핑표: 공통 장르를 모두 다루고, 소스 태그를 되돌림 (0.243936ms)
✔ 추천 비율: 한 소스 절반, 한 아티스트 두 곡까지, 이유에 소스 표시 (2.377125ms)
✔ 검색 결과 0개: 모든 소스가 끝난 뒤에만 대안 버튼 표시 (0.314448ms)
✔ 저장소: 예전 데이터를 새 버전으로 바꾸고 두 번 바꾸지 않음 (3.47038ms)
✔ 플레이리스트 내보내기·가져오기와 잘못된 파일 (4.212137ms)
✔ 내 파일: 파일명에서 제목과 가수 추정 (2.137968ms)
✔ 소스 우선순위, 중복 제거, 오류 문구 (0.747878ms)
✔ 추천: 광고 없는 곡만, 취향 반영, 최근 추천 제외, 한 가수 두 곡까지 (4.602989ms)
✔ 신곡 정렬, 믹스 순서, 주 단위 (0.883632ms)
✔ 시간대: 평일·주말·활동별 제목 (0.574845ms)
✔ 같이 듣기: 위치 보정과 재연결 간격 (0.824101ms)
✔ 방: 반복, 중복 제거, 내 파일 차단 (1.531184ms)
✔ 과도한 요청 제한 (1.035857ms)
✔ 음성: 음소거, 오늘의 추천 (5.446576ms)
✔ PWA와 정책: 저장 목록이 실제 파일과 맞고, API와 음원은 캐시하지 않음 (1.45994ms)
✔ 이름: 화면 문구는 웨이브룸, 내부 식별자와 저장 키는 그대로 (8.242445ms)
✔ 이름 변경 뒤에도 v2 데이터와 이전에 내보낸 파일을 읽음 (1.092082ms)
✔ 검색 0개: 개수 문구, 유튜브 개수 확인, 행동 버튼 3개 (1.214141ms)
✔ 검색: 결과가 있거나 실패했을 때는 0개로 취급하지 않음 (0.547233ms)
✔ 비슷한 곡: 검색어에서 장르 추정, 모르면 취향으로 (7.172874ms)
✔ 온보딩: 좋아요와 기록이 모두 없고 고른 적 없을 때만 (0.666336ms)
✔ 취향 저장: 버전, 3개 제한, 모르는 값 제거 (0.480659ms)
✔ 취향 반영: 추천 곡, 이유, 믹스 순서가 바로 바뀜 (2.658462ms)
✔ 홈 이어 듣기: 듣던 곡, 없으면 최근 곡, 팟캐스트 위치 (0.606865ms)
✔ 배지: 소스가 섞인 목록에서만 (1.012934ms)
✔ 저장해 둔 결과: 최근 24개, 일주일, 빈 결과는 저장 안 함 (4.618658ms)
✔ 색: 노란색은 재생 버튼, 선택 상태에만 (3.519632ms)
✔ Commons: 공식 PD/CC0, audio만 검색; 비허용 호스트와 불명확/제한 라이선스 배제 (9.046467ms)
✔ Freesound: CC0 공식 preview만, 비상업 모드, 키는 서버 헤더에만 (4.386193ms)
✔ 동일곡 대조: 제목·아티스트·3초 이내·허용 라이선스, 라이브/커버/클립/표시없음 제외 (8.17039ms)
✔ 자동 탐색 병렬 실행 및 일부 실패 허용, 클립·YouTube 검색 없음 (1.485739ms)
✔ Worker 실제 라우팅: Commons/Freesound, 소스 목록, 비상업 모드 키 미설정 차단 (23.026551ms)
✔ 공식 YouTube 오류 설명 및 제한 유지 (0.330238ms)
✔ API 키 미설정 단일 영상 링크만 공식 IFrame에 전달, 목록과 제한 오류는 그대로 (6.663622ms)
✔ 공식 IFrame 제어 계약과 autoplay blocked 이벤트(모의 플레이어) (4.960186ms)
✔ 한글 띄어쓰기, 영어 대소문자, 최근 검색 우선 및 중복 제거 (8.312144ms)
✔ 검색 기록 없고 결과가 부족할 때의 관련 검색어는 곡명으로 가장하지 않음 (1.402062ms)
✔ YouTube 링크는 추천하지 않고 기존 링크 붙여넣기 처리 보존 (1.655005ms)
✔ 공식 메타데이터 후보는 일치 항목만, 스트림이나 링크 포함 안 함 (1.05327ms)
✔ 소스·광고 없는 모드·상업 모드 필터와 YouTube API 미호출 (0.576969ms)
✔ Worker 자동완성 응답은 공식 검색 어댑터만 사용하며 별도 분당 호출 제한 지원 (16.650377ms)
✔ 검색창 동작: 키보드 선택, 클릭, Esc, 링크, 한글 IME 및 오래된 응답 무시 (73.645374ms)
✔ Cast: Audius 공식 MP3, 기존 Jamendo fixture, RSS M4A, Archive MP3 허용 (8.975075ms)
✔ Cast: YouTube, 내 파일, 사설 호스트, 위장 호스트, 인증 토큰, 미확인 MIME 거부 (1.022573ms)
✔ Cast: loadMedia 공식 필드 MIME, 메타데이터, artwork, currentTime, autoplay (1.135975ms)
✔ Cast: 큐 건너뛰기, 반복, 방향, 셔플과 끝 처리 (1.627995ms)
✔ Cast: SDK 공식 주소, 기본 수신기, 기기 미발견 및 iOS/HTTP (2.685392ms)
✔ Cast: 재생·일시정지·시크·볼륨·외부 음성 정지 상태 반영 (9.181259ms)
✔ Cast: FINISHED 자동 큐 전송, 음성 STOP 후 다음 곡 미전송 (0.993929ms)
✔ Cast: 연속 선택에서 가장 최신 곡만 전송 (1.057397ms)
✔ Cast: 연결 해제 시 마지막 위치·재생 상태로 폰 복귀 (엔진 mock) (3.107892ms)
✔ Cast: 예기치 않은 끊김은 위치 보존 및 일시정지 복귀; 방 전환은 복귀하지 않음 (3.944797ms)
✔ Cast: UI 두 곳, 공식 스크립트 한 곳, CSP 최소 변경 및 SW 캐시 (0.802901ms)
✔ Cast: 실제 player.js 통합 - 재생중 넘기기, 한 번만 질문, 폰으로 복귀 (22.904884ms)
✔ Background: direct sources only; mixed queue skips video; repeat/shuffle/boundaries (1.849879ms)
✔ Background: Media Session title/artist/artwork, actual state and bounded position (0.916243ms)
✔ Background: lockscreen play, pause, stop, next/previous, seek offsets and handler cleanup for YouTube (1.437258ms)
✔ Background: media controls remain registered when direct audio advances (0.210734ms)
✔ Background: missing/partially supported Media Session does not break playback (0.597878ms)
✔ Background: visibility/freeze/pagehide checkpoints, resume never issues play (0.520964ms)
✔ Background: existing native audio element reused; source transitions do not explicitly pause (0.890515ms)
✔ Background: pending resume/seek applied at metadata and persists target before load (0.318316ms)
✔ Background: stale play rejection ignored; user/OS pause not force-restarted (0.629808ms)
✔ Background: actual player.js lock/unlock, mixed queue, Media Session events and resume checkpoint (10.932454ms)
✔ Background: native audio shell, lifecycle import, no wake lock or audio caching (0.530793ms)
✔ Background: official YouTube iframe never starts while document is hidden (0.963352ms)
✔ 유튜브 검색은 외부 재생이 막힌 영상을 제외하고 키를 노출하지 않음 (18.224955ms)
✔ 검색 한도 초과 안내 (1.803343ms)
✔ Audius는 유료 제한 곡을 제외 (4.742359ms)
✔ 팟캐스트: 인기 목록과 회차 (4.413023ms)
ℹ tests 93
ℹ suites 0
ℹ pass 93
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 526.811958

```
