# WaveRoom v5.9 — YouTube Music에서 화면 잠그고 듣기

## 사용 방법 (Android / Chrome / 삼성 인터넷 / 홈 화면 설치 앱)

1. WaveRoom에서 YouTube 결과를 선택하고 재생합니다.
2. 화면을 잠그기 **전에** 미니 플레이어의 '화면 끄고 듣기 · YouTube Music에서 열기' 또는 전체 재생 화면의 'YouTube Music에서 이어 듣기'를 탭합니다.
3. YouTube Music 공식 앱이 열렸는지, 동일한 영상인지, 재생 위치가 맞는지 확인합니다. 필요하면 공식 앱에서 재생 버튼을 누릅니다.
4. 실제 재생이 시작된 뒤 휴대폰 화면을 잠급니다. 음악의 백그라운드 재생은 일반적으로 YouTube Music Premium 또는 YouTube Premium 등 해당 계정·지역의 이용 조건을 충족해야 합니다.
5. WaveRoom으로 돌아오려면 최근 앱에서 WaveRoom을 선택하세요. WaveRoom은 전환 직전의 곡·큐·위치를 저장합니다. YouTube Music 재생을 먼저 멈춘 뒤 WaveRoom의 재생 버튼을 눌러 주세요.

공식 앱으로 열리지 않으면 전체 플레이어에서 '웹에서 열기'를 누르거나 설치된 YouTube Music을 직접 이용하세요. 영상이 YouTube Music에서 제공되지 않으면 '곡명으로 찾기'로 공식 검색 결과를 열고 원하는 곡을 직접 선택할 수 있습니다.

## 구현 및 제한

- Android: 사용자가 직접 탭한 링크만 고정 공식 YouTube Music 앱 패키지(com.google.android.apps.youtube.music)로 전달합니다. 브라우저의 Intent 지원 및 앱 연결 설정에 따라 동작이 다를 수 있습니다.
- 일반 HTTPS 링크: https://music.youtube.com/watch?v=VIDEO_ID&t=SECONDS . 실제 앱이 동일 영상 및 타임스탬프를 받아들일지는 외부 서비스가 결정합니다.
- 사용자의 화면 잠금 이벤트, 페이지 숨김, 앱 복귀 등을 이용한 외부 앱 자동 실행은 구현하지 않았습니다. Android 백그라운드 활동 및 브라우저 정책상 이를 일반 웹앱에서 신뢰성 있게 지원할 수 없습니다.
- YouTube 영상은 WaveRoom이 보이지 않는 상태에서는 기존 정책대로 중지합니다. 숨겨진 임베드 재생, 광고 제거, 스트림 추출, 구독 우회를 하지 않습니다.
- WaveRoom 큐는 로컬에 보존되지만 YouTube Music 큐로 자동 복제하지 않습니다. YouTube Music의 재생 위치·일시정지·다음 곡을 WaveRoom과 실시간 동기화하지 않습니다.
- 기존 Audius, Jamendo, 팟캐스트, 로컬 오디오 등 직접 재생 가능한 소스의 잠금 재생 및 Cast 동작에는 변경이 없습니다. 같이 듣기 방 및 연결/전환 중인 Cast에서는 외부 전환 버튼을 표시하지 않습니다.

## 배포

기존 v5.8에 Patch ZIP을 압축 해제하여 동일 경로에 덮어쓰고 GitHub 저장소에 커밋하세요. Full ZIP은 sorichang 폴더 전체로 구성됩니다. Cloudflare Workers의 기존 자동 배포 또는 기존 npm deploy 절차를 사용합니다. 새 API 키, 비밀값, 환경변수 또는 서버 설정은 필요하지 않습니다. PWA 셸 캐시 v15가 적용될 때까지 설치 앱을 완전히 닫고 다시 여세요. 앱 삭제나 저장 데이터 초기화는 필요하지 않습니다.

## 수동 확인 체크리스트

- [ ] Android Chrome: YouTube 영상 시작 → 미니 버튼 탭 → 공식 앱에서 동일 영상/위치 확인 → 재생 → 잠금.
- [ ] 삼성 인터넷 및 기존 설치 PWA: 위와 동일하게 확인. Intent 제한 시 '웹에서 열기'로 공식 링크 확인.
- [ ] YouTube Music 미설치: 웹 링크가 유효하고 WaveRoom 곡/큐가 보존되는지 확인.
- [ ] YouTube Music에서 미제공 영상: 곡명 공식 검색으로 이동하는지 확인.
- [ ] 구독 조건 충족 계정: 화면 잠금 뒤 실제 음악 지속 재생 및 잠금화면 조작 확인.
- [ ] 외부 앱 전환 후 WaveRoom을 다시 열 때 자동 이중 재생이 없고 수동 재생으로 원래 위치에 복귀하는지 확인.
- [ ] 직접 오디오의 잠금 재생, Cast 토글, 큐, NOIR 아이콘이 이전과 같은지 확인.

## 공식 참고
- Chrome Android Intents: https://developer.chrome.com/docs/android/intents
- Android 백그라운드 Activity 실행 제한: https://developer.android.com/guide/components/activities/background-starts
- YouTube API Services Developer Policies: https://developers.google.com/youtube/terms/developer-policies
- YouTube Music Premium 혜택: https://support.google.com/youtubemusic/answer/6313540
- YouTube Music 공식 Android 앱: https://play.google.com/store/apps/details?id=com.google.android.apps.youtube.music

자동화 테스트는 실제 플레이어 모듈의 fixture/mock을 포함합니다. 물리적 Android 기기/실제 YouTube Music 및 Nest Mini, 실제 배포 환경에서는 테스트하지 않았습니다.
