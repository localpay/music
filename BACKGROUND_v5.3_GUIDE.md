# WaveRoom v5.3 — 화면 잠금·백그라운드 재생

## 적용 전제
기존 Cloudflare Workers에 설치한 WaveRoom PWA를 업데이트합니다. 홈 화면 앱 이름, 앱 아이콘, manifest ID, start_url, scope, 기존 저장 키, Google Cast 연동 및 소스 정책을 유지합니다. 별도 앱 설치나 새 API 키는 없습니다. 실제 Android의 전원 버튼/잠금화면 동작은 이 개발 환경에서 실기기로 검사하지 않았습니다.

## 1. GitHub / Cloudflare 적용
- v5.2가 배포되어 있다면 교체 패치 ZIP을 풀고 내부의 `public/`, `test/`, README 및 가이드 파일을 기존 GitHub 저장소 루트에 덮어씁니다. `wrangler.jsonc`, Workers Secrets, Durable Objects는 교체하지 않습니다.
- v5.2 이전이거나 새로 설치하는 경우 전체 ZIP의 `sorichang/` **안의 내용**을 사용하세요. 운영 Worker 이름과 기존 배포 설정은 반드시 유지합니다. 기존 운영 주소가 `https://music.churchoffire.workers.dev`라면 새 Worker를 만들지 않습니다.
- GitHub Commit → Cloudflare 기존 Worker의 Deployments에서 정상 배포를 확인합니다. 기존 자동 배포 설정을 유지합니다. 터미널 사용 시:
  ```sh
  npm ci
  npm test
  npm run deploy
  ```
- 이미 설치한 홈 화면의 웨이브룸을 닫았다가 다시 열어 새로고침하세요. 앱의 서비스워커 셸 버전이 v9로 업데이트됩니다. 재설치/저장소 삭제는 기본적으로 필요 없으며 기존 재생기록·플레이리스트를 보존합니다.

## 2. 갤럭시에서 설정(재생이 끊길 때)
1. 폰 홈/앱스 화면의 웨이브룸 아이콘을 길게 누르기 → 앱 정보(ⓘ) → 배터리 → 제한 없음(메뉴가 제공되는 경우).
2. 설정 → 배터리(또는 디바이스 케어 → 배터리) → 백그라운드 사용 제한 → 절전 예외 앱(자동 절전 제외 앱) → 웨이브룸 추가. 절전 앱/초절전 앱 목록에도 들어 있지 않은지 확인합니다.
3. 웨이브룸 항목이 나타나지 않거나 여전히 끊긴다면 설치에 사용한 브라우저(권장: Chrome)의 앱 정보 → 배터리 설정도 확인합니다.
4. 진단 중에는 절전 모드를 일시 해제해 비교하고, 잠금화면 미디어 컨트롤/알림이 제한되어 있지 않은지 확인합니다. 절전 제한 완화는 배터리 소모가 증가할 수 있습니다. 메뉴 이름은 Android/One UI 버전에 따라 다릅니다.
5. WaveRoom 실행 → Audius 또는 Jamendo에서 실제 재생을 시작 → 전원 버튼으로 화면 잠금. 잠금화면과 알림창의 미디어 버튼으로 다음 곡, 이전 곡, 일시정지/재생 및 기기에서 지원하는 시크를 조작합니다.

## 3. 기술적 변경
- 하나의 기존 HTMLAudioElement를 계속 재사용해 직접 오디오 곡 변경 시 불필요한 pause와 새 요소 생성 없이 다음 소스를 재생합니다.
- 오디오의 loadedmetadata, playing, pause, ended, timeupdate, seeked, durationchange를 사용합니다. 화면 갱신 타이머와 미디어 상태·위치 저장을 분리합니다.
- 잠금화면의 공식 Media Session에 제목·아티스트·앨범 이미지·재생 상태·위치·팟캐스트 배속을 전달합니다. 플레이어 제어는 현재 실제 오디오/기존 Cast 곡에만 활성화됩니다.
- visibilitychange, pagehide, freeze에서 실제 위치를 체크포인트로 저장하되 직접 오디오는 중단하거나 강제로 재시작하지 않습니다. 이어 듣기는 실제 재생 상태 및 사용자 조작을 존중합니다.
- 혼합 재생목록에서 화면이 꺼진 동안 다음 곡이 YouTube 영상이면 건너뛰고 허용된 직접 오디오 곡으로 진행합니다. 목록 자체는 변경하지 않습니다. 반복·셔플·라이선스·내 파일의 이용 가능 여부를 반영합니다.
- YouTube 공식 IFrame은 화면이 숨겨지면 일시정지하며, 화면이 꺼졌을 때 재생을 시작하지 않습니다. 미디어 추출, 광고 제거, 숨겨진 영상 재생, 가짜 무음 keepalive, 화면 wake lock, OS 제한의 우회 기능은 추가하지 않았습니다.
- 외부 음원은 서비스워커에 캐시하지 않습니다. 기존 저장소와 서비스워커의 앱 셸 업데이트만 유지합니다.
- 전화 통화, 시스템 오디오 포커스 상실, 잠금화면에서 사용자가 일시정지한 상황을 존중합니다. 화면을 다시 켰다고 자동으로 재생하지 않습니다.

## 4. 적용 파일
public/background.js (신규), public/engine.js, public/player.js, public/app.js, public/index.html, public/style.css, public/views.js, public/sw.js, test/v53-background.test.js (신규), README.md, TEST-RESULTS.md, BACKGROUND_v5.3_GUIDE.md

## 5. 실기기 테스트 체크리스트 (미실행)
- [ ] 갤럭시 홈 화면 앱 아이콘으로 실행 후 Audius 또는 Jamendo 곡 재생, 전원 버튼으로 즉시 화면 잠금.
- [ ] 잠금 후 5분 이상 현재 곡 소리가 이어지는지 확인.
- [ ] 잠금 상태에서 자연 종료: 직접 오디오 두 곡 이상 다음 곡 자동 재생.
- [ ] 잠금화면 / 알림창에서 제목, 앨범 이미지, 이전/다음, 재생/일시정지, 시크 확인.
- [ ] 화면 잠금 중 직접 오디오 → YouTube → 직접 오디오 큐에서 YouTube는 재생하지 않고 이후 오디오로 이동.
- [ ] YouTube가 재생 중일 때 화면 잠금 → 일시정지, 잠금 해제 후 사용자의 재생 요청으로만 재개.
- [ ] 내 파일을 선택하여 화면 잠금·해제 시 이어 재생. 외부로 전송하지 않음.
- [ ] 팟캐스트 위치·배속 유지 확인.
- [ ] 화면 잠금 중 블루투스 이어폰의 재생/정지 조작, 전화 통화 또는 다른 음악 앱으로 오디오 포커스가 이동했을 때 강제 재시작 없음.
- [ ] 앱을 강제 종료하고 다시 열었을 때 마지막 저장 위치부터 수동 이어 듣기(내 파일은 다시 선택해야 할 수 있음).
- [ ] Google Cast 연결과 해제, 기존 검색/자동완성/같이 듣기 기능 회귀 확인.

## 6. 제한
PWA는 Android 네이티브 미디어 재생용 foreground service가 아닙니다. 시스템의 배터리 정책, Chrome 또는 설치 브라우저의 동작, 네트워크·음원 형식·CORS, 탭·프로세스·앱 강제 종료에 의해 멈출 수 있습니다. 백그라운드에서 실제 재생 이벤트가 전달되지 않으면 다음 곡 전송이나 취침 타이머도 지연될 수 있습니다. 강제 종료 후 자동 시작하지 않습니다. 잠금화면 UI와 조작 버튼은 플랫폼 버전에 따라 달라지고, 매우 짧은 클립은 미디어 알림이 표시되지 않을 수 있습니다. YouTube 영상의 백그라운드 재생은 공식 정책에 따라 지원하지 않습니다.

## 공식 참고
- Chrome Media Session / 미디어 알림: https://developer.chrome.com/blog/media-session
- MDN MediaSession: https://developer.mozilla.org/en-US/docs/Web/API/MediaSession
- 삼성 배터리 최적화: https://www.samsungsvc.co.kr/solution/540313
- 삼성 절전 모드: https://www.samsungsvc.co.kr/solution/1260763
- YouTube 개발자 정책: https://developers.google.com/youtube/terms/developer-policies-guide?hl=ko
