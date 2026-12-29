# WaveRoom v5.8 — 삼성 인터넷 / 홈 화면 설치 앱 Cast 연결 개선

## 원인 및 개선 범위
Chrome에서 같은 음원과 Nest Mini가 정상 동작한다면 계정·스피커보다 현재 브라우저/PWA의 Web Sender 지원 또는 세션 상태 차이를 먼저 의심할 수 있습니다. 단, 실제 삼성 기기의 SDK 상태를 직접 확인하지 않았으므로 정확한 원인이 확정된 것은 아닙니다.

Google Cast Web Sender SDK는 Cast를 지원하는 브라우저에서만 사용할 수 있습니다. PWA는 독립 Android Cast 앱이 아닙니다. 이 패치는 브라우저 내부에 없는 기능을 강제로 활성화하지 않습니다.

- 기존 SDK가 실제로 지원되는 경우: 미니/전체 재생 화면의 같은 버튼으로 연결·해제, 동일 위치 휴대폰 복귀.
- SDK 이벤트를 놓친 경우: 화면 복귀·사용자 클릭 때 공식 SDK의 현재 세션 및 연결 상태로 재동기화. 상태가 바뀐 동일 클릭에서 연결을 반대로 실행하지 않음.
- 삼성 인터넷/설치 앱이 지원되지 않거나 기기 미발견/실패인 경우: "Chrome에서 현재 곡 이어 듣기"를 우선 표시.
- 현재 곡의 공개 소스 ID와 재생 위치 및 재생 상태를 전송하고 원래 앱은 일시정지. 이전 앱의 큐 보존. 수신 Chrome에서는 사용자가 선택하면 새 큐가 현재 한 곡으로 교체됨.
- 기존 공식 목록 API로 같은 ID를 확인한 다음에만 재생/전송. 유사곡 자동 대체 없음. Audius·Jamendo는 ID 조회, 기타 공개 음악은 공식 검색 결과의 ID 일치, 팟캐스트는 공식 회차 목록의 ID 일치 방식. 일부 곡은 제공처가 응답하지 않거나 검색 결과에 표시되지 않으면 복귀하지 못할 수 있음.
- Android Intent가 막히면 같은 곡 주소 복사 → Chrome 주소창 붙여넣기. 링크의 곡명 등 공개 메타데이터는 사용자가 선택한 한 곡의 것만 포함; 위치 및 사용 모드는 URL fragment에 담고 HTTP 요청에 보내지 않습니다. 인증정보, 스피커 ID, 음원 URL, 라이브러리/큐를 담지 않음. 10분 유효, 수신 후 주소에서 즉시 제거.
- Chrome 일반 탭에서 사용자가 기기 선택 버튼을 누르는 경우에만 CAF 연결을 시작. 자동 연결·자동 재생 없음 (전송 선택 후에는 이전 재생 상태 유지).
- YouTube/내 파일/미허용 URL 및 라이선스 정책 그대로.

공식 문서:
- https://developers.google.com/cast/docs/web_sender
- https://developer.chrome.com/docs/android/intents
- https://developers.google.com/cast/docs/android_sender/integrate
- https://docs.audius.co/sdk/tracks/

## 설치 및 배포
1. 기존 v5.7 GitHub 프로젝트 루트에 패치 ZIP을 압축 해제합니다. Full ZIP은 기존과 같은 sorichang/ 폴더를 포함합니다.
2. 공개 공식 소스 ID 조회를 위한 Worker 코드(src/worker.js, src/sources/audius.js)도 함께 변경되므로 public 파일만 덮어쓰지 말고 패치 전체를 반영합니다.
3. npm test를 실행하고 커밋·푸시 후 Cloudflare Workers 배포 성공을 확인합니다. 기존 환경변수 및 시크릿 그대로 사용합니다.
4. 삼성 인터넷과 설치 앱을 완전히 닫고 다시 열거나 새로고침합니다. PWA Service Worker shell v14.
5. Chrome 일반 탭에서도 같은 사이트를 새로고침하세요. 두 환경이 v5.8이어야 이어 듣기 기능을 사용할 수 있습니다.

## 갤럭시 수동 확인
- [ ] Chrome 일반 탭에서 Audius/Jamendo 공개 음원으로 Cast 연결 및 해제 정상 확인.
- [ ] 삼성 인터넷 또는 설치 앱에서 지원 여부 확인. 직접 연결 가능하면 동일 버튼 연결/해제.
- [ ] 기기 미발견 또는 SDK 미지원일 때 Cast 클릭 → "Chrome에서 현재 곡 이어 듣기" 클릭.
- [ ] 원래 앱이 일시정지되고 Chrome 일반 탭에서 "현재 곡 이어 듣기" 창 표시.
- [ ] 이전 음원·재생 위치가 맞는지 확인하고 "Nest Mini에 연결" 클릭, 기기 선택.
- [ ] 연결 후 활성 Cast 버튼을 다시 클릭하여 스피커 정지 및 같은 위치 휴대폰 재생 확인.
- [ ] Chrome 열기가 막힐 경우 "현재 곡 주소 복사"를 사용하여 Chrome 일반 탭 주소창에 붙여넣기.
- [ ] Google Chrome에서 홈 화면 추가/앱 설치를 다시 해 볼 수 있으나, Chrome에서 만든 PWA라도 Cast 지원은 기기/버전에 따라 달라집니다. 일반 탭을 우선 사용해야 할 수 있습니다.

## 한계 및 네이티브 앱 방향
이 패치는 기존 웹앱 개선입니다. 삼성 인터넷 또는 설치 앱의 화면 안에서 Chrome과 완전히 같은 직접 연결을 보장할 수 없습니다. 브라우저에서 제공하지 않는 제어 기능은 Web Sender로 우회할 수 없습니다. 브라우저를 열지 않고 설치 아이콘 내에서 직접 제어하려면 별도 Android APK에 공식 Google Cast Android Sender SDK를 통합해야 합니다. 이번 패치에는 APK가 포함되지 않습니다.

실제 갤럭시/Nest Mini 수동 검증은 미실시. Chromium 실행 파일이 실제로 존재하지 않아 Playwright UI 시나리오는 실행하지 못했습니다. 모의 API/CAF 기반 npm test로 기능 검증했습니다.
