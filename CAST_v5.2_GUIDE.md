# WaveRoom v5.2 — Google Cast (Nest Mini)

## 배포 방법 (기존 GitHub / Cloudflare Workers 서비스)
1. 압축을 해제하고 `sorichang/` **안의 파일**을 기존 GitHub 저장소 루트에 반영합니다. 새 폴더를 통째로 루트 안에 중첩하지 않습니다.
2. **기존 운영 Worker 이름, Durable Object 설정 및 환경변수/Secrets은 유지**합니다. ZIP의 `wrangler.jsonc`는 원본의 `sorichang` 설정 그대로입니다. 현재 운영 Worker가 `music`이고 주소가 `music.churchoffire.workers.dev`라면 기존 배포용 `wrangler.jsonc`를 그대로 보존하거나 `name`을 운영 Worker 이름과 일치시킵니다. 새 Worker를 만들면 기존 주소·저장 데이터·Secret을 유지할 수 없습니다.
3. GitHub에서 소스 반영 후 Commit → 연결된 Cloudflare Workers & Pages → 기존 프로젝트 → Deployments에서 새 배포 완료 여부를 확인합니다. 자동 배포가 설정되지 않았다면 기존 프로젝트의 설정에 따라 수동 배포하거나 터미널에서 아래 명령을 실행합니다.
   ```sh
   npm ci
   npm test
   npm run deploy
   ```
   빌드 과정이 없는 기존 Vanilla JS 구조입니다. Git 연결 배포 명령이 이미 `npx wrangler deploy` 또는 `npm run deploy`라면 그대로 사용합니다.
4. Cast에는 별도 Google Cloud API 키, OAuth, 수신기 앱 등록, 인증정보 등록이 필요하지 않습니다. 기존 검색용 `YOUTUBE_API_KEY`, `JAMENDO_CLIENT_ID`, `OPENVERSE_CLIENT_ID`, `OPENVERSE_CLIENT_SECRET`, `FREESOUND_API_KEY`는 기존 Workers Secrets에 유지합니다. 실제 값은 ZIP에 넣지 않았습니다.
5. 배포 후 HTTPS 주소를 Android Chrome 또는 데스크톱 Chrome에서 열고 새로고침합니다. 오래된 PWA 내용이 보이는 경우 페이지를 닫았다가 다시 열거나 강력 새로고침합니다. 서비스워커 캐시 버전은 v8로 변경되어 이전 셸 캐시가 제거됩니다.

## Nest Mini 초기 연결
- Google Home 앱에서 Nest Mini가 설정되고 인터넷에 연결되었는지 확인하세요.
- 폰과 Nest Mini의 Wi-Fi가 같은 네트워크인지 확인합니다. 게스트 Wi-Fi, AP 격리, VPN 또는 멀티캐스트 제한이 발견을 방해할 수 있습니다.
- WaveRoom의 Audius 또는 Jamendo에서 공개 음원을 재생합니다. 미니 플레이어 또는 지금 재생 중 화면의 Cast 아이콘을 눌러 Google의 기기 선택 창에서 Nest Mini를 선택합니다.
- 연결 후 두 화면에서 연결 상태와 기기 이름을 확인합니다. 폰의 소리는 멈추고 스피커로 전송됩니다. 기존에 일시정지한 곡은 일시정지 상태를 보존합니다.
- 곡 정보와 제목, 아티스트, HTTPS 앨범 이미지(있을 때), 오디오 MIME, 현재 재생 위치를 Default Media Receiver에 전달합니다. Google의 공식 LoadRequest 필드 이름은 `currentTime`입니다.
- Cast 버튼 또는 전체 화면의 연결 해제로 스피커를 정지하고 기존 위치에서 폰으로 복귀합니다. 예상하지 못한 네트워크 단절은 양쪽에서 동시에 재생하지 않도록 폰을 일시정지로 복귀시킵니다.

## 코드 구성
| 경로 | 역할 |
|---|---|
| public/cast-policy.js | 공개 HTTPS 소스 및 MIME 제한, loadMedia 요청, 큐 후보 결정, 해제 복귀 정책 |
| public/cast-sender.js | 공식 HTTPS CAF 로더, Default Media Receiver, CastContext / RemotePlayerController / 상태 동기화 |
| public/player.js | 선택한 곡의 Cast 전환 및 기존 재생 큐, 연결 시 1회 전송 불가 곡 처리 선택, 폰 복귀 |
| public/engine.js | 기존 audio/YouTube에 Cast 백엔드 추가 |
| public/app.js | 버튼, 기기 상태, 볼륨, 재생 UI 연동 |
| public/index.html, public/ui.js, public/style.css | 두 재생 화면 Cast 아이콘/접근 가능한 레이블/디자인 |
| public/views.js | Nest Mini 및 Bluetooth, 브라우저 상태 안내 |
| public/_headers | 기존 script-src에 Google gstatic HTTPS 호스트만 추가 |
| public/sw.js | 새 JS 캐시 등록, 버전 갱신 |
| test/v52-cast.test.js | 정책/SDK·엔진 mock/실제 player.js 통합 테스트 |
| test/v2.test.js | 기존 CSP 테스트에 의도된 gstatic 허용만 반영, 기존 보안 assertion 유지 |
| README.md, CAST_v5.2_GUIDE.md, TEST-RESULTS.md | 변경 설명 및 테스트 결과/실기기 점검 |

## 전송 정책(소스별)
- Audius: 공식 `api.audius.co/v1/tracks/{id}/stream?app_name=sorichang` MP3 URL만.
- Jamendo: `storage.jamendo.com` 및 확인된 `prod-N.storage.jamendo.com` 직접 주소, mp32/mp31/mp3 또는 알려진 오디오 확장자. 인증 정보 및 불필요한 파라미터 거부.
- Openverse: 위 Jamendo 호스트 및 Wikimedia Commons 직접 오디오 주소만.
- Internet Archive: archive.org/download 및 확인된 직접 아이템 경로, 오디오 확장자.
- Wikimedia Commons: upload.wikimedia.org/wikipedia/commons/ 공개 오디오.
- Freesound: 기존 API에서 받은 공식 MP3 previews 경로만(미리듣기 음원).
- 팟캐스트: 기존 공식 Apple 팟캐스트 조회에서 받은 공개 에피소드 URL 중 지정된 Libsyn, Megaphone, Simplecast 등 허용된 미디어 CDN과 확인 가능한 오디오 확장자만. 모든 RSS의 임의 호스트, URL에 형식이 표시되지 않는 주소, 외부 트래킹 리디렉터는 지원하지 않습니다. 추가 공급처는 `PODCAST_HOSTS`에 공식 공개 오디오 도메인을 확인한 후 개별 등록해야 합니다.
- 내 파일(blob URL), YouTube IFrame, HTTP·사용자 인증·사설/미등록 호스트는 전송하지 않습니다. Cast 불가 곡을 만나면 현재 연결 동안 한 번 선택(건너뛰기/폰에서 재생)을 요청합니다. 전화기 재생은 기존 라이선스와 공개 재생 정책을 유지합니다.
- 송신기가 전달하는 최초 URL을 검증합니다. 실제 제공자가 내부적으로 처리하는 공식 CDN 리디렉션의 최종 호스트, 파일 Content-Type과 CORS 응답까지 받는 쪽에서 제어할 수는 없습니다. 별도 스트림 프록시·추출·광고 우회·다운로드 서버는 만들지 않았습니다.

## 실제 Nest Mini 수동 확인(미실행)
- [ ] Android Chrome에서 버튼 활성화 및 이름 표시, Nest Mini 연결.
- [ ] PC Chrome에서도 검색 및 연결, iOS/미지원 브라우저에는 비활성화 이유 노출.
- [ ] Audius 및 Jamendo에서 공개 MP3 각각 재생 시작, 폰 소리 중복 없음.
- [ ] 재생 중 30초 이상 듣다가 전송 → 위치 이어받기.
- [ ] 폰에서 일시정지/재개, 10초 이동, 다음/이전, 스피커 볼륨 및 음소거.
- [ ] “헤이 구글, 일시정지” / 볼륨 변경 → 폰 UI 반영; “헤이 구글, 정지” → 큐 자동 진행 안 함.
- [ ] 정상 곡 종료 → 큐의 다음 공개 음원 재생, 큐 끝에서 멈춤(일반 반복 꺼짐).
- [ ] 큐의 YouTube/내 파일에서 선택창 한 번 안내; 건너뛰기 및 다음 연결의 폰 복귀 각각 확인.
- [ ] Cast 연결 해제 → 스피커 멈춤, 폰에서 동일 위치와 상태 복귀.
- [ ] Wi-Fi 단절 → 이전 위치 유지하고 폰에서 일시정지로 복귀.
- [ ] Chrome 개발자 도구 Console에 SDK/CSP 오류가 없는지 확인하고, 기기에서 실제 URL·코덱·CORS 검증.
- [ ] 기존 YouTube 공식 플레이어, 검색 자동완성, 기존 라이브러리, 소스 검색 및 같이 듣기 확인.

## Bluetooth 대체 연결
Google Home 앱 → 해당 Nest Mini → 설정 → 오디오 → 페어링된 블루투스 기기 → 페어링 모드 사용(메뉴명은 앱 버전에 따라 다를 수 있음). 폰의 설정 → Bluetooth에서 Nest Mini를 선택한 다음 WaveRoom에서 평소처럼 재생합니다. 이 경우 폰이 직접 오디오를 재생하여 스피커로 전달합니다.

## 제약
- Google Nest의 음성 명령 기본 음악 서비스에는 임의 웹사이트를 등록할 수 없습니다. 이 버전은 화면에서 직접 Cast하는 기능입니다.
- Cast 웹 Sender는 HTTPS, Cast 지원 브라우저가 필요하며 iOS Chrome에서는 공식 지원되지 않습니다. Android에서도 브라우저/OS 버전에 따라 지원이 다릅니다. 삼성 인터넷/인앱 브라우저/PWA에서는 Chrome을 권장합니다.
- 스피커 기종별 코덱, 공급처 CORS/Range/지역·인증 등 실제 오디오 재생 문제는 기기에서만 확인 가능합니다. URL 형식과 provider 계약 기반 MIME 판정이므로 실 응답을 보장하지 않습니다.
- 사용자 선택과 큐는 브라우저가 관리합니다. 탭 종료·백그라운드 중단 후 스피커의 현재 곡이 계속될 수 있지만 다음 곡의 전송을 보장하지 않습니다. 백그라운드에서 브라우저가 확인 대화상자를 표시하지 않을 수도 있습니다.
- 같이 듣기 방과 Cast는 별도 재생 권한이므로 동시에 사용하지 않습니다. Cast 중 팟캐스트 배속은 기본 1배입니다.
- Nest Mini는 화면이 없는 스피커이므로 앨범 이미지 등은 미디어 정보로 보내고, 실제 표시 여부는 Google Home 및 기기에 따라 다릅니다.
- SDK 모의 테스트가 모두 통과했지만 실기기가 없는 작업 환경에서 실제 CAF 연결·CSP·소리 출력까지 검증하지 않았습니다.

## 공식 참고 자료
- https://developers.google.com/cast/docs/web_sender
- https://developers.google.com/cast/docs/web_sender/integrate
- https://developers.google.com/cast/docs/reference/web_sender/chrome.cast.media.LoadRequest
- https://developers.google.com/cast/docs/registration
- https://developers.google.com/cast/docs/media
- https://api.audius.co/v1
