# 웨이브룸 (WaveRoom)

광고 없는 음악을 먼저 들려주는 플레이어. Vanilla JavaScript와 Cloudflare Workers로 만들었고 빌드 과정이 없습니다.

## v6.10에서 바뀐 것 — 공유 이미지

- 카카오톡·문자 등에 링크를 보내면 대표 이미지(`public/share.jpg`, 1200×630)와 이름이 미리보기로 나옵니다(Open Graph). 미리보기를 보여 줄지는 받는 앱이 정합니다.
- 이메일은 대개 링크 미리보기가 없어서, 내 라이브러리 > 설정 > 웨이브룸 공유하기에 이미지를 파일로 함께 보내는 메뉴를 넣었습니다.
- 사이트 주소를 바꾸면 `public/index.html`의 `https://music.churchoffire.workers.dev`도 고쳐야 합니다. 이미지를 바꾸면 `?v=` 숫자를 올리세요.

## v6.9에서 바뀐 것 — 오디오성경과 오디오북

- **오디오북·성경** 탭: LibriVox의 무료 낭독(퍼블릭 도메인 표시가 있는 책만)을 Internet Archive에서 찾아 재생합니다. "요한복음", "천로역정" 같은 한국어 이름으로도 찾습니다.
- **한국어 성경**: LibriVox에는 한국어 성경이 없습니다(2026-12-30 확인, 한국어 책은 3권). 한국어는 교회·방송사가 공개한 Apple 팟캐스트에서 찾습니다.
- **이어 듣기**: 책마다 마지막 장, 장마다 듣던 위치를 이 기기에 기억하고, 다음 장으로 자동으로 넘어갑니다. 책은 셔플을 켜도 순서대로 재생합니다. 재생 속도와 취침 타이머를 함께 쓸 수 있습니다.
- 장 목록은 화면이 archive.org에서 직접 받습니다(성경 전권은 수 MB). 그래서 CSP `connect-src`에 archive.org를 추가했습니다. 음원은 서버를 거치거나 저장하지 않습니다.
- 퍼블릭 도메인 표시는 미국 기준입니다. 오디오북의 Cast 전송은 지원하지 않습니다.

## v6.8에서 바뀐 것 — 찬양 라디오

- **찬양 라디오**: 검색의 "찬양 라디오" 탭에서 CBS JOY4U 같은 인터넷 라디오를 듣습니다. 방송국 이름이나 장르로도 찾습니다. 한국 방송이 먼저 나옵니다.
- 목록은 [Radio Browser](https://api.radio-browser.info/) 공개 API에서 받습니다(키 없음, YouTube 한도와 무관, 1시간 재사용). 소리는 서버를 거치지 않고 방송국에서 직접 재생하며 저장하지 않습니다.
- 서명된 임시 주소와 제3자 재중계로 확인된 주소는 뺍니다. http로만 방송하는 곳(극동방송, WOWCCM)은 https 화면에서 재생할 수 없어 방송국 홈페이지로 연결합니다.
- 목록이 공개라는 것이 방송의 외부 재생 허락을 뜻하지는 않습니다. 교회 사이트 등으로 널리 쓰려면 방송국에 확인하세요. "상업적 이용"으로 설정하면 이 탭이 나오지 않습니다.
- 라이브라서 되감기, 같이 듣기, Cast는 지원하지 않습니다.

## v6.7에서 바뀐 것 — 곡 라디오

- **이 곡으로 라디오**: 곡 메뉴나 재생 화면에서 누르면 고른 곡부터 재생하고 비슷한 곡을 이어 붙입니다. 끝나기 세 곡 전쯤 그때 듣던 곡을 기준으로 더 찾습니다.
- **YouTube 곡과 내 파일**: 곡의 제목·가수·태그·주제로 공식 YouTube Data API 검색을 두 번(비슷한 분위기, 같은 가수) 해서 2:1로 섞습니다. 같은 노래의 다른 버전, 90초 미만, 15분 초과 영상은 뺍니다. 내 파일은 제목과 가수 이름만 검색에 쓰고 파일은 보내지 않습니다.
- **다른 광고 없는 곡, "광고 없는 곡만 보기", 잠금 재생 우선**: 광고 없는 소스에서 같은 장르로 이어 갑니다. YouTube 검색 한도를 다 썼을 때도 이쪽으로 넘어갑니다.
- **YouTube Music에서 라디오 열기**: YouTube Music이 직접 만드는 라디오를 공식 앱이나 웹에서 엽니다. 이 목록을 받는 공식 API는 없어서(관련 영상 기능은 2023-08-07 종료) 웨이브룸 안으로 가져오지 않습니다. 링크 형식은 공식 문서에 없어 바뀔 수 있습니다.
- YouTube 검색 기본 한도는 하루 100회입니다. 곡 라디오는 시작하거나 이어 붙일 때마다 2회를 쓰고, 같은 곡의 결과는 24시간 재사용합니다.

## v6.6에서 바뀐 것 — YouTube 라디오

- **YouTube 라디오**: 검색의 "YouTube 라디오" 탭에서 지금 방송 중인 라이브를 찾습니다. 공식 YouTube Data API(`eventType=live`)로 찾고 공식 IFrame Player로만 재생하며, 광고가 나올 수 있습니다. 음악 라이브를 찾고, 검색어에 "라디오", "방송", "FM"이 있으면 방송국까지 넓힙니다.
- 라디오 검색도 YouTube API 하루 한도를 씁니다. 그래서 전체 검색에서는 검색어에 "라디오"가 있을 때만 자동으로 찾고, 나머지는 버튼을 눌러야 찾습니다. 결과는 30분 동안 재사용합니다.
- 라이브는 되감기와 같이 듣기를 지원하지 않습니다. 화면을 끄면 다른 YouTube 영상처럼 멈춥니다.
- **다른 사이트에서 찾기**: Pixabay 음악만 남겼습니다(`public/outside.js`). Pixabay 공식 API에는 음악 검색이 없어 검색 페이지로 연결합니다.

## v6.4에서 바뀐 것 — 내 파일 보관과 무료 음원 확대

- **내 파일 보관**: 한 번 고른 음원을 이 기기의 브라우저 저장소(IndexedDB)에 보관해 새로고침하거나 앱을 다시 열어도 바로 재생합니다. 서버로 보내지 않습니다. 브라우저의 사이트 데이터를 지우거나 시크릿 모드를 닫으면 함께 지워지므로 원본은 따로 두세요. 공간이 부족하면 그 파일은 이번 방문에서만 재생됩니다.
- **내 파일 우선 재생**: YouTube 곡과 제목이 같고 가수나 길이(±5초)도 맞는 내 파일이 있으면 내 파일을 재생합니다. 파일에 가수 정보가 없으면 제목이 4자 이상일 때 제목만으로 연결합니다. 라이브·커버·리믹스 표시가 다르면 바꾸지 않습니다. 곡 메뉴에서 YouTube 영상으로 재생할 수 있고, 같이 듣기 방과 직접 붙여 넣은 YouTube 링크에는 적용하지 않습니다.
- **제목·가수 읽기와 고치기**: mp3 태그(ID3v2.3/2.4, 옛 EUC-KR 포함)를 읽고, 곡 메뉴에서 고칠 수 있습니다.
- **Wikimedia Commons 허용 범위 확대**: CC0·퍼블릭 도메인에 더해 CC BY·CC BY-SA를 출처와 함께 표시합니다. NC·ND·불명확한 라이선스, MIDI, 30초 미만, 60MB 초과, 발음·낭독 파일은 제외합니다.
- **찬양·찬송가 검색**: "찬양", "찬송가", "예배" 같은 말과 널리 알려진 찬송가·캐럴 22곡의 한국어 제목을 영어로도 찾습니다. 찬양 장르와 "고요한 예배당" 믹스를 추가했습니다.
- **더 많은 결과**: Internet Archive는 앨범 6개 대신 9개를 살피고, 전체 검색에 "광고 없는 곡 더 보기"를 추가했습니다.

## v6.3에서 바뀐 것 — 검색 오류 안내 정리

- **Openverse**: 2026년 12월 초부터 서버에서 보내는 요청을 Cloudflare 확인 화면(403)으로 막고 있습니다. 인증된 키도 같습니다([Openverse 이슈 5956](https://github.com/WordPress/openverse/issues/5956)). 막힌 것을 알아채면 30분간 쉬게 하고 검색에서 조용히 뺍니다. 30분마다 다시 확인해 열리면 저절로 켜집니다. 확인 화면을 우회하지 않습니다.
- **Wikimedia Commons**: 검색 서버가 잠깐 붐빌 때 0.8초 뒤 한 번 다시 시도합니다. 요청에 앱 이름과 주소를 밝힙니다. 다른 주소로 배포하면 `src/sources/index.js`의 `USER_AGENT`를 바꾸세요.
- **화면**: 여러 소스가 실패하면 한 줄로 모아 보여 주고, 버튼 하나로 함께 다시 시도합니다.

## v6.2에서 바뀐 것 — 삼성 인터넷 백그라운드 설정 안내 및 실제 재생 진단

- 설정·도움말·전체 플레이어에 백그라운드 재생 진단을 추가했습니다. Android에서는 삼성 인터넷의 기본 설정 경로와 삼성 공식 지원 링크를 안내합니다.
- 공개 오디오, 팟캐스트, 내 파일의 현재 재생 상태에서 진단을 시작하고 10초 이상 화면을 잠근 뒤 돌아오면 경과 시간과 실제 재생 위치의 증가를 비교합니다. 이어 재생 관측/부분 증가/중단/판단 불가를 표시합니다.
- 진단은 관찰만 합니다. 브라우저 설정 변경, 자동 음원 시작/시크, 타이머, 숨겨진 영상 재생을 하지 않습니다. YouTube는 진단 대상에서 제외합니다.
- 브라우저 이름/설치 앱 여부/Media Session 지원 여부는 감지 가능한 범위에서 표시하며 설정값을 읽거나 재생을 보장하지 않습니다. v6.1의 자동 전환 및 기존 Worker·Cast·NOIR 유지, PWA shell v18.
- [상세 안내 및 수동 확인](SAMSUNG_BACKGROUND_v6.2_GUIDE.md).

## v6.1에서 바뀐 것 — 백그라운드 자동 전환

- 검색·설정·미니/전체 플레이어에서 백그라운드 자동 전환을 켜고 끌 수 있습니다. 기본값은 꺼짐이며 기존 앱 저장 방식으로 설정을 기억합니다.
- 일반 화면에서 YouTube 영상을 정상 재생 중, 페이지가 숨겨지는 순간에 공식 영상 재생을 먼저 중지하고 이미 승인한 공개 오디오 또는 큐의 다음 허용 오디오를 재생 요청합니다. 화면 잠금뿐 아니라 탭/앱 전환도 숨김 이벤트에 해당합니다.
- 동일곡 후보 상세에서 원본 및 라이선스를 확인한 뒤 해당 후보를 1회 예약할 수 있습니다. 명시적으로 고른 후보만 검증해 원래 큐의 영상 다음에 추가하고 처음부터 재생합니다. 저장된 재생목록은 수정하지 않습니다. 예약이 없다면 이후 재생 가능한 큐 항목을 찾아 전환하며, 없으면 정지합니다.
- 멈춘 영상, 모드 꺼짐, Cast 및 같이 듣기 세션, pagehide·freeze 자체에는 전환하지 않습니다. 재생을 막는 브라우저/OS를 강제로 재시작하지 않습니다. 화면을 다시 켜도 자동으로 원래 영상에 돌아가지 않습니다.
- v6.0 잠금 재생 우선 모드와는 서로 배타적입니다. 자동 전환 설정을 켜면 일반 화면에서는 YouTube를 재생할 수 있습니다. 두 모드 중 하나를 선택합니다.
- YouTube 공식 앱 연결은 사용자의 직접 클릭으로만 유지합니다. 숨겨진 영상 재생, 스트림 추출, 광고/구독 우회 없음.
- PWA shell v17, 기존 Worker·NOIR·Cast 유지. [상세 가이드 및 수동 시험](AUTO_BACKGROUND_v6.1_GUIDE.md).

## v6.0에서 바뀐 것 — Smart Playback 잠금 재생 우선 모드

- 검색, 설정, 미니 및 전체 플레이어에서 잠금 재생 우선 모드를 켜고 끌 수 있습니다. 기본값은 꺼짐이며 선택한 설정은 기기에 남습니다.
- YouTube 곡 선택 시에는 모드가 켜져 있으면 영상을 재생하지 않고 공식 YouTube Music 연결 또는 허가된 동일곡 후보를 선택하는 화면을 엽니다.
- 공개 오디오 후보는 기존 공식 API의 메타데이터를 비교하며, 사용자가 원본·라이선스를 확인해 선택하면 현재 큐 항목만 변경하고 처음부터 직접 재생합니다.
- 전체 재생과 다음/이전 곡에서 잠금 재생 가능 오디오를 고릅니다. 화면이 잠겨도 브라우저가 허용하는 동안 HTML 오디오 및 Media Session으로 이어 듣습니다. YouTube 영상이 나중에 화면 밖에서 시작되지 않도록 합니다.
- 앱 전환/구독·지역 제한 우회, 스트림 추출은 제공하지 않습니다. YouTube Music의 앱 실행은 사용자 클릭 전용, 일반적으로 Premium이 필요합니다.
- 기존 NOIR 아이콘, Cast, Worker 설정·데이터 유지. PWA shell v16. [상세 안내](SMART_PLAYBACK_v6.0_GUIDE.md).

## v5.9에서 바뀐 것 — YouTube Music 공식 앱으로 이어 듣기

- YouTube 곡의 미니 플레이어와 전체 재생 화면에 공식 YouTube Music에서 이어 듣기 버튼을 추가했습니다.
- Android에서는 사용자의 탭으로 공식 앱 열기를 시도하며, 현재 영상 ID와 재생 위치를 전달합니다. 공식 HTTPS 링크 및 제목·아티스트로 찾기 버튼도 제공합니다.
- 전환 시 WaveRoom 자체 영상은 정지하고 현재 곡·큐·재생 위치를 보존합니다. 외부 서비스의 진행 상황은 동기화하지 않습니다.
- 화면을 잠근 뒤 외부 앱을 자동 실행하지 않습니다. 잠그기 전에 버튼을 눌러 YouTube Music에서 재생 여부를 확인해야 하며 음악의 화면 잠금 재생은 일반적으로 Premium이 필요합니다.
- 허가된 직접 오디오의 기존 잠금 재생, Cast, NOIR 아이콘, 데이터 및 Worker 설정을 유지했습니다. PWA shell v15.
- [사용 및 배포 안내](YOUTUBE_MUSIC_v5.9_GUIDE.md).

## v5.8에서 바뀐 것 — 삼성 인터넷 / 설치 앱 Cast 연결 보완

- 앱에 복귀할 때 공식 CAF의 세션 상태를 재확인합니다. 연결 이벤트를 놓쳐 아이콘이 계속 연결 중 또는 해제 상태로 남는 사례를 보완했습니다.
- 삼성 인터넷·PWA에서도 SDK가 실제로 지원되면 기존 Cast 버튼의 연결/해제를 그대로 사용합니다. 지원되지 않거나 기기를 찾지 못하면 Chrome에서 현재 곡 이어 듣기를 우선 안내합니다.
- Android의 사용자 클릭 기반 Chrome Intent로 이동하거나, 현재 곡 주소를 복사하여 Chrome 일반 탭에서 엽니다. 곡 ID와 위치·재생 여부만 전달하고 공식 음원 목록에서 정확한 ID를 다시 확인합니다. 인증정보나 스트림 URL은 전달하지 않습니다.
- 설치 앱 자체의 미지원 Cast 기능을 강제로 활성화하는 업데이트는 아닙니다. 원래 브라우저와 관계없이 설치 아이콘 안에서 직접 Cast하려면 별도 Android 네이티브 Sender SDK 앱이 필요합니다.
- [사용 및 배포 방법](CAST_v5.8_ANDROID_BROWSER_GUIDE.md). PWA shell v14, NOIR 아이콘과 기존 데이터 유지.

## v5.7에서 바뀐 것 — Cast 버튼으로 스피커 ↔ 휴대폰 전환

- 미니 플레이어 및 전체 재생 화면의 같은 Cast 버튼을 눌러 기기를 선택하고, 녹색 연결 상태에서 다시 눌러 스피커를 정지하고 휴대폰에서 이어 듣습니다.
- 현재 곡, 정확한 재생 위치, 재생/일시정지 상태, 큐와 휴대폰의 기존 음량을 유지합니다. 별도 해제 확인창 없이 전환합니다.
- Google Cast SDK의 세션 종료 이벤트 및 상태 확인을 사용합니다. 종료 중에는 중복 요청을 막고, 종료 확인 실패 시 다시 누를 수 있도록 합니다.
- PWA Shell 캐시 v13. NOIR 아이콘 및 기존 Worker 설정과 데이터는 유지합니다.
- [배포 및 Nest Mini 수동 확인 안내](CAST_v5.7_TOGGLE_GUIDE.md).

## v5.6에서 바뀐 것 — NOIR 설치 아이콘 및 모바일 버튼 정렬

- C안 NOIR(플래티넘 W, 블랙 배경, 라임 포인트) 아이콘을 PWA, 마스커블, 파비콘, Apple Touch, 미디어 기본 artwork 전부에 적용했습니다.
- Nest Mini 연결 진단의 Chrome 열기 링크를 일반 버튼과 동일하게 세로 및 가로 중앙 정렬했습니다. 긴 문구도 줄바꿈과 상하 여백을 유지합니다.
- Service Worker 셸을 v12로 갱신했습니다. 앱 ID와 기존 데이터, Worker 설정, 재생·Cast 기능은 그대로입니다.
- [배포 및 확인 안내](ICON_v5.6_GUIDE.md)를 참고하세요.

## v5.5에서 바뀐 것 — Nest Mini 연결 아이콘 개선

- Cast 아이콘의 회색 비활성 문제를 개선했습니다. 전달 가능하고 스피커가 발견되면 연결, 다른 상태에서는 연결 진단을 표시합니다. 지원 불가능한 전송을 강제로 허용하지 않습니다.
- 현재 브라우저·음원 출처·SDK/스피커 미발견 상태 확인, 기기 선택 다시 시도, Android Chrome 열기/주소 복사, 허가된 공개 오디오 후보 검색 및 Bluetooth 연결 안내를 제공합니다.
- SDK 이벤트, 화면 복귀 후 상태 갱신 및 스크립트 재실패 복구 기능을 추가했습니다. 기존 v5.4 음성 명령, 즐겨찾기, 백그라운드 기능과 정책은 유지됩니다.
- 자세한 절차와 실제 Nest Mini 확인은 [CAST_v5.5_CONNECTION_FIX.md](CAST_v5.5_CONNECTION_FIX.md)를 참고하세요.

## v5.4에서 바뀐 것 — 음성 검색·재생 / 즐겨 쓰는 Cast 스피커 / 동일곡 후보

- 웨이브룸 마이크로 한국어 명령을 말하면 활성 공식 소스와 내 파일을 검색하고, 곡 재생 및 기존 재생 제어를 실행합니다. 미지원 브라우저는 설정의 텍스트 명령을 사용합니다.
- “네스트 미니로 재즈 틀어줘”, “즐겨찾기 스피커로 클래식 틀어줘”로 전송 가능한 오디오를 찾습니다. 신규 연결에서는 공식 Google Cast 선택 창에서 사용자가 기기를 선택하고, 기존 연결 중에는 재생을 제어합니다.
- 즐겨찾기 스피커는 명시적으로 저장/삭제하고 최근 연결 기기를 기억합니다. 기기 식별 정보는 해당 브라우저에만 저장하며, 다른 기기를 선택했을 때 전송하지 않습니다.
- 모든 지원 곡의 대체 음원 찾기, 음성 명령, Cast 가능 후보 필터와 소스·라이선스 확인을 연결했습니다. 사용자 선택 전 자동 교체하지 않습니다.
- 신규 API 키·Worker 설정 변경 없음. 기존 Cast/백그라운드 및 키워드 추천 유지. 자세한 사용법과 배포·실기기 체크리스트는 [VOICE_v5.4_GUIDE.md](VOICE_v5.4_GUIDE.md)를 참고하세요.

## v5.3에서 바뀐 것 — 화면 잠금 및 백그라운드 오디오

- 홈 화면에 설치한 PWA에서 직접 오디오(Audius, Jamendo 등), 팟캐스트, 내 파일을 재생한 뒤 화면을 잠가도 해당 브라우저·Android가 허용하는 범위에서 재생을 이어가도록 개선했습니다.
- 하나의 HTML audio 요소를 유지하고 공식 Media Session, 오디오 이벤트 기반 위치 저장, 화면 상태 체크포인트 및 잠금 중 큐 전환을 연동했습니다. 잠금화면/이어폰 재생 제어를 지원하며 사용자의 정지와 시스템 제약을 존중합니다.
- 잠금 중 YouTube 영상은 재생하지 않으며, 이후 허용된 직접 오디오를 선택합니다. 스트림 추출·광고 우회·강제 깨우기 기능은 포함하지 않습니다.
- 기존 Cast 기능·홈 화면 설치·배포 설정 유지. 자세한 배포, 갤럭시 배터리 설정, 실기기 체크리스트는 [BACKGROUND_v5.3_GUIDE.md](BACKGROUND_v5.3_GUIDE.md)를 참고하세요.

## v5.2에서 바뀐 것 — Google Cast / Nest Mini

- 공식 Google Cast Web Sender CAF와 기본 수신기(별도 수신기 등록 없음)를 연결했습니다. 미니 플레이어와 전체 재생 화면에서 직접 공개 오디오를 전송할 수 있습니다.
- 기기 발견, 현재 곡·위치·제목·아티스트·앨범 이미지, 원격 재생/일시정지·시크·음량·다음/이전(큐), 음성 정지 및 연결 해제 상태를 관리합니다.
- 허용된 공개 HTTPS 공급처의 직접 오디오만 전송합니다. YouTube, 내 파일, 미등록 호스트/형식은 제외합니다. 기본 음악 서비스 변경, 광고 우회, 스트림 추출은 구현하지 않습니다.
- 같은 Wi-Fi에서 Android/PC Chrome을 우선 사용하며, 자세한 배포·Nest Mini 확인 순서와 제약은 [CAST_v5.2_GUIDE.md](CAST_v5.2_GUIDE.md)를 확인하세요. v5.1 키워드 자동완성과 이전 기능은 유지됩니다.

## v5에서 바뀐 것

- **광고 없는 음원 소스 2개 확대**: Wikimedia Commons(명시적인 CC0/퍼블릭 도메인 오디오, 별도 키 없음)와 Freesound(CC0 음악·앰비언스 클립, 공식 MP3 미리듣기, API 키 필요).
- **동일곡 후보 자동 탐색**: YouTube 곡을 선택하면 제목·아티스트·재생 길이(±3초)를 기준으로 Audius, Jamendo, Openverse, Internet Archive를 병렬 검색합니다. 명시적인 허용 라이선스를 표시한 곡만 후보로 표시합니다. 라이브·커버·리믹스 등의 표기는 제거하지 않으며, 라이선스 미표기·All rights reserved·길이 미상의 곡이나 Freesound 클립·Commons의 작곡가/업로더 표기는 동일곡 후보에서 제외합니다.
- **후보 확인 및 선택**: 지금 재생 중 화면에서 후보 보기 → 제공처·라이선스·원본 확인 → 이 음원 재생. 사용자의 확인 없이는 자동으로 곡을 교체하지 않으며 동일 녹음임을 보증하지 않습니다. 같이 듣기에서는 기존 방 동작(곡 추가)을 유지합니다.
- **YouTube 공식 플레이어 개선**: 영상 링크만 붙여넣을 때는 Data API 키를 설정하지 않아도 공식 IFrame 플레이어로 열 수 있습니다(곡 정보 자동 조회는 불가). 검색·재생목록 조회에는 여전히 Data API 키가 필요합니다. 자동재생 차단·오류 153·외부 재생 제한 안내 및 YouTube에서 열기 버튼을 추가했습니다. 광고 및 접근 제한은 그대로 적용됩니다.
- 소스·플레이리스트 저장 키 및 Cloudflare Worker 이름은 기존과 동일합니다. PWA 셸 캐시를 갱신했습니다.

## v4에서 바뀐 것

- **광고 없는 음원 소스 추가**: Jamendo, Openverse, Internet Archive. 키가 없는 소스는 조용히 꺼지고 나머지는 그대로 동작합니다.
- **검색**: 소스를 동시에 찾아 먼저 온 결과부터 보여 주고, 소스별 곡 수·필터·다시 시도, 중복 제거, 한국어 무드 검색어 넓히기를 지원합니다.
- **라이선스**: 재생 화면과 곡 메뉴에서 출처와 라이선스를 확인할 수 있고, 설정에서 개인·비상업 모드와 상업 모드를 고를 수 있습니다.
- **추천**: 새 소스를 섞되 한 소스는 절반, 한 아티스트는 두 곡까지만 담습니다. 곡이 모자라면 소스 상한만 풉니다.

v3에서 이름을 소리창에서 웨이브룸으로 바꿨습니다. 저장 키와 Worker 이름(`sorichang`)은 그대로입니다. Worker 이름을 바꾸면 주소가 달라져 브라우저 기록과 Secret이 따라오지 않습니다.

## 음원 소스 정책

| 순위 | 소스 | 배지 | 키 | 라이선스 확인 | 상업 모드 |
|---|---|---|---|---|---|
| 1 | 내 파일 | 내 파일 | 없음 | 사용자 책임. 기기 밖으로 보내지 않음 | 그대로 |
| 2 | Audius | 광고 없음 · Audius | 없음 | 곡별 `license`. 없으면 "라이선스 미표기"로 표시 | 상업 이용을 허용한 CC만 |
| 3 | Jamendo | 광고 없음 · Jamendo | `JAMENDO_CLIENT_ID` | 곡별 `license_ccurl` | 꺼짐 (별도 계약 필요) |
| 4 | Openverse | 광고 없음 · Openverse | `OPENVERSE_CLIENT_ID`, `OPENVERSE_CLIENT_SECRET` | 곡별 `license_url` | NC와 Jamendo 파일 제외 |
| 5 | Internet Archive | 광고 없음 · Internet Archive | 없음 | 넷레이블 음반의 `licenseurl`. 불명확하면 제외 | NC 제외 |
| 6 | Wikimedia Commons | 광고 없음 · 공개 음원 | 없음 | CC0·퍼블릭 도메인·CC BY·CC BY-SA가 명시된 파일만 | 사용 가능 |
| 7 | Freesound 클립 | 광고 없음 · CC0 클립 | `FREESOUND_API_KEY` | CC0, 공식 MP3 미리듣기 | 꺼짐 (별도 계약 필요) |
| 8 | 팟캐스트 | 팟캐스트 | 없음 | 제작자가 RSS로 공개한 오디오. 방송 안에 광고가 있을 수 있음 | 그대로 |
| 9 | YouTube | YouTube 공식 재생 · 광고 나올 수 있음 | `FREESOUND_API_KEY` | [Freesound API 신청](https://freesound.org/apiv2/apply/)에서 비상업용 API 키를 발급받아 Secret으로 등록합니다. |
| `YOUTUBE_API_KEY` | 공식 IFrame Player, 항상 200px 이상으로 표시 | 그대로 |

- **ccMixter는 넣지 않았습니다.** API는 응답하지만 음원 파일을 다른 사이트에서 재생하면 403으로 거절합니다(2026-12-29 확인).
- 음원은 브라우저가 원본 주소에서 직접 재생합니다. 이 서버는 오디오를 프록시하거나 저장하지 않습니다.
- 새 소스의 음원 주소는 `*.storage.jamendo.com`, `upload.wikimedia.org`, `*.archive.org`, `cdn.freesound.org/previews/…mp3`만 통과합니다(`public/track.js`).
- CSP의 `img-src`와 `media-src`는 v3부터 `https:`를 허용해 새로 넓히지 않았습니다. Audius의 분산 서버와 팟캐스트 제작자 서버는 주소가 정해져 있지 않아 더 좁히면 재생이 끊깁니다.
- 홈과 추천은 YouTube를 쓰지 않습니다. YouTube는 "광고 없는 곡만 보기"를 끄거나, 링크를 붙여넣거나, 같이 듣는 친구가 담았을 때만 나옵니다. 광고 없는 곡이 0개일 때는 YouTube에 몇 개 있는지 개수만 확인합니다.
- 광고 차단·스킵, 스트림 추출, 다운로드, 플레이어 숨기기, 인증·지역 제한 우회는 넣지 않습니다.

공식 문서: [Commons Action API](https://www.mediawiki.org/wiki/API:Imageinfo), [Commons 라이선스 메타데이터](https://commons.wikimedia.org/wiki/Commons:Machine-readable_data), [Freesound API](https://freesound.org/docs/api/resources_apiv2.html), [Freesound API 약관](https://freesound.org/docs/api/terms_of_use.html), [YouTube IFrame Player](https://developers.google.com/youtube/iframe_api_reference), [Jamendo API](https://developer.jamendo.com/v3.0/tracks), [Jamendo API 약관](https://devportal.jamendo.com/api_terms_of_use), [Openverse 약관](https://docs.openverse.org/terms_of_service.html), [Internet Archive 개발자 문서](https://archive.org/developers/), [ccMixter Query API](https://ccmixter.org/query-api), [Wikimedia 파일 재사용](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia)

## 로컬 실행

Node.js 22 이상이 필요합니다.

```
npm install
npm test
npm run dev        # http://localhost:8787
```

키를 쓰려면 `.dev.vars.example`을 `.dev.vars`로 복사하고 값을 넣습니다. 키가 없어도 Audius, Internet Archive, Wikimedia Commons, 팟캐스트, 내 파일 및 YouTube 단일 영상 링크의 공식 IFrame 재생은 동작합니다(제공처 재생 제한 적용).

## Cloudflare 배포

1. GitHub 저장소에 이 폴더 **안의** 파일을 올립니다. `wrangler.jsonc`가 저장소 맨 위에 있어야 합니다.
2. Cloudflare의 Workers & Pages에서 저장소를 가져옵니다. Worker 이름은 `sorichang`, 배포 명령은 `npx wrangler deploy`, 빌드 명령은 비워 둡니다.
3. (선택) 아래 키를 Worker 설정의 변수 및 비밀에 **비밀(Secret)** 유형으로 추가합니다. GitHub에는 올리지 마세요.

### API 키 발급

| Secret 이름 | 발급 방법 |
|---|---|
| `JAMENDO_CLIENT_ID` | [devportal.jamendo.com](https://devportal.jamendo.com)에서 가입하고 앱을 만들면 Client ID가 나옵니다. 비상업 이용만 무료입니다. 광고나 수익이 있는 서비스라면 licensing@jamendo.com에 문의해야 합니다. |
| `OPENVERSE_CLIENT_ID`, `OPENVERSE_CLIENT_SECRET` | 아래 명령을 한 번 실행하고, 받은 메일의 링크로 인증합니다. |
| `FREESOUND_API_KEY` | [Freesound API 신청](https://freesound.org/apiv2/apply/)에서 비상업용 API 키를 발급받아 Secret으로 등록합니다. |
| `YOUTUBE_API_KEY` | Google Cloud에서 *YouTube Data API v3*를 켜고 API 키를 만듭니다. |

```
curl -X POST https://api.openverse.org/v1/auth_tokens/register/ \
  -H "Content-Type: application/json" \
  -d '{"name":"내 웨이브룸 이름","description":"Personal music player","email":"내 메일"}'
```

터미널에서 등록하려면 `npx wrangler secret put JAMENDO_CLIENT_ID`처럼 이름마다 실행합니다. 터미널 배포는 `npx wrangler login`, `npm run deploy` 순서입니다. 키를 추가하면 다음에 앱을 열 때 그 소스가 자동으로 켜집니다.

## 파일 역할

| 파일 | 역할 |
|---|---|
| `public/app.js` | 시작점. 화면 이동, 재생 화면, 검색, 음성, 단축키 |
| `public/player.js` | 재생 상태와 조작, 같이 듣기 |
| `public/views.js` | 화면별 내용 |
| `public/engine.js` | 소스별 재생기를 같은 인터페이스로 묶음 |
| `public/sources.js` | 소스 우선순위, 배지, 오류 문구 |
| `public/recommend.js`, `mixes.js` | 추천 계산, 시간대·활동·무드 설정 |
| `public/taste.js` | 취향 고르기의 무드·장르, 저장 버전, 표시 조건 |
| `public/alternatives.js` | 동일곡 후보의 라이선스·메타데이터 대조 및 병렬 탐색 |
| `public/search-state.js` | 검색 개수 문구와 결과가 없을 때의 행동 |
| `public/local-files.js` | 내 파일 |
| `public/storage.js` | 저장 데이터 버전 관리, 플레이리스트 JSON |
| `public/track.js` | 곡 데이터 검증 (서버와 공용) |
| `public/data.js`, `podcast.js` | API 호출과 지난 결과 보관, 팟캐스트 변환 |
| `public/room-client.js` | 재연결, 위치 오차 보정 |
| `public/commands.js` | 음성 명령 |
| `public/ui.js`, `style.css` | 공용 화면 도구, 디자인 |
| `public/sw.js`, `_headers` | PWA 화면 캐시, 보안 헤더(CSP) |
| `public/license.js` | 라이선스 해석, 이용 방식 판단 (서버와 공용) |
| `public/terms.js` | 한국어 무드 검색어 → 영어 낱말 |
| `public/file-store.js` | 내 파일 보관함(IndexedDB) |
| `public/outside.js` | 외부 사이트 검색 링크 목록 |
| `public/radio.js` | 곡 라디오의 검색어와 섞는 규칙 |
| `src/stations.js` | 인터넷 라디오 방송국 찾기(Radio Browser) |
| `public/books.js` | 오디오북·성경 검색식, 장 목록, 한국어 책 이름 |
| `src/sources/` | 소스 어댑터(audius, jamendo, openverse, archive, commons, freesound), 실행기(index), 장르 매핑표(genres) |
| `src/worker.js` | 검색·추천 API, 요청 제한 |
| `src/room.js` | 같이 듣기 방 (Durable Object) |

## 단축키와 음성

- `Space` 재생, `←` `→` 10초, `↑` `↓` 음량, `M` 음소거, `N` `P` 다음·이전, `/` 검색
- "아이유 노래 틀어줘", "오늘의 추천 틀어줘", "경제 팟캐스트 틀어줘", "15초 뒤로", "30분 뒤에 꺼줘", "볼륨 50", "같이 듣기 시작"

## 제한 사항

- YouTube 공식 재생에서는 광고가 나올 수 있고, 검색은 기본 하루 100회입니다.
- 모바일 브라우저에서는 백그라운드 재생이 제한될 수 있습니다. YouTube는 화면을 끄면 멈출 수 있습니다.
- 내 파일은 기기 밖으로 업로드되지 않습니다. 그래서 같이 듣기에 담을 수 없습니다. 브라우저의 사이트 데이터를 지우면 보관한 파일도 지워지며, 같은 파일을 고르면 목록이 이어집니다.
- m4a, ogg 재생 여부는 브라우저에 따라 다릅니다.
- Jamendo, Openverse, Internet Archive는 인디·넷레이블 음악 중심이라 국내 인기곡은 거의 기대하기 어렵습니다. Commons는 공개 녹음·클래식 중심이며 Freesound는 음악 또는 앰비언스 클립(30~900초, 공식 미리듣기)입니다. 모든 상업 음원의 대체 곡을 찾을 수 있는 것은 아닙니다.
- Commons의 파일 정보에는 길이가 누락될 수 있으며 브라우저에서 지원하는 오디오 코덱으로만 재생됩니다. 대체 후보의 제목/아티스트/길이는 제공처 메타데이터이며 권리 검증 또는 오디오 지문 대조가 아닙니다.
- 신규 API는 자동 테스트에서 모의 공식 응답으로 검증했습니다. 실제 Cloudflare 배포 후 외부 API 응답, 키 활성화, 브라우저 기기별 재생을 별도로 확인하세요.
- Openverse의 음악 결과는 수집 코드상 Jamendo 곡이라 Jamendo와 많이 겹칩니다. Jamendo 키를 먼저 등록하는 편이 효과가 큽니다.
- 라이선스는 각 소스와 올린 사람이 적은 표시를 그대로 보여 줍니다. 정확성을 보증하지 않습니다.
- 호출 한도: Jamendo 월 35,000회(비상업), Openverse 등록 키 기준 하루 10,000회(공개 코드의 기본값), Internet Archive는 공개된 고정 수치를 찾지 못했습니다.
- Audius는 인디·해외 곡이 많아 국내 인기곡이 부족할 수 있습니다.
- 비슷한 곡은 검색어 속 장르·무드 낱말로 추정합니다. 가수 이름만으로는 장르를 알 수 없어 고른 취향이나 시간대에 맞는 곡을 보여 줍니다.
- 지난 결과는 곡 정보만 최대 24개 목록, 7일 동안 브라우저에 보관합니다. 음원은 보관하지 않습니다.
- 좋아요, 플레이리스트, 재생 기록은 이 브라우저에만 저장됩니다. 옮기려면 JSON으로 내보내세요.
- 오프라인에서는 앱 화면만 열립니다. 음원은 캐시하지 않습니다.
- 요청 제한과 소스별 호출 제한은 서버 인스턴스마다 따로 셉니다. 공개 서비스로 크게 운영하면 Cloudflare의 Rate Limiting 규칙을 추가하세요.
- 같이 듣기 방은 최대 20명, 100곡이며 모두 나가면 하루 뒤 지워집니다.
