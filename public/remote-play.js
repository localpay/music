// 설치한 앱(PWA)이나 삼성 인터넷처럼 Google Cast SDK를 쓸 수 없는 곳에서 스피커로 듣기.
// 브라우저에 들어 있는 원격 재생 기능(Remote Playback API)으로 <audio>의 소리를 스피커에 맡깁니다.
// 스피커가 직접 열 수 있는 http(s) 주소여야 하고, 기기 선택 창은 사용자가 누른 순간에만 열 수 있습니다.
export const MIN_SECONDS = 15; // 이보다 짧은 소리는 Chromium이 스피커로 보내지 않음
export function remoteMessage(e, quick) {
  if (e?.name === 'NotFoundError') return '같은 Wi-Fi에서 스피커를 찾지 못했어요. 휴대폰과 스피커가 같은 Wi-Fi인지 확인해 주세요.';
  if (e?.name === 'NotAllowedError' && !quick) return ''; // 창을 닫음
  if (e?.name === 'AbortError') return '스피커에 연결하지 못했어요. 다시 시도해 주세요.';
  if (e?.name === 'OperationError') return '기기 선택 창이 이미 열려 있어요.';
  return '이 앱에서는 기기 선택 창을 열 수 없어요. 아래의 Chrome 버튼을 이용해 주세요.';
}
export function createRemote(audio, on = {}) {
  const r = audio?.remote, supported = Boolean(r && typeof r.prompt === 'function' && r.addEventListener);
  if (supported) for (const k of ['connecting', 'connect', 'disconnect']) r.addEventListener(k, () => on[k]?.());
  const state = () => (supported ? r.state : 'disconnected');
  const ready = () => supported && /^https?:/.test(audio.currentSrc || '') && audio.duration > MIN_SECONDS;
  return {
    supported, state, ready,
    active: () => state() !== 'disconnected',
    // 연결 중이면 같은 창에서 연결을 끊을 수 있음. 실패하면 이유를, 아니면 빈 글을 돌려줌
    async prompt() {
      const at = Date.now();
      try { await r.prompt(); return ''; } catch (e) { return remoteMessage(e, Date.now() - at < 400); }
    },
  };
}
