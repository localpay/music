// 같이 듣기 연결: 자동 재연결, 왕복 시간 측정, 재생 위치 오차 판단

// drift = 내 위치 - 방 위치(초). 크면 이동, 작으면 속도로 따라잡음
export function driftAction(drift, source) {
  const d = Math.abs(drift);
  if (source === 'youtube') return d > 4 ? { seek: true } : {};
  if (d > 2) return { seek: true };
  return { rate: d > 0.35 ? (drift > 0 ? 0.96 : 1.04) : 1 };
}
export const retryDelay = (tries) => Math.min(15000, 500 * 2 ** tries);

export function connectRoom(code, me, { onState, onEvent, onStatus, onFile, onChunk }) {
  let ws, closed = false, tries = 0, timer, ping, sent = 0, rtt = 0;
  const beat = () => { if (ws.readyState === 1) { sent = performance.now(); ws.send('ping'); } };
  function open() {
    clearTimeout(timer);
    const s = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room/${code}/ws`);
    s.binaryType = 'arraybuffer';
    s.onopen = () => { tries = 0; onStatus('on'); s.send(JSON.stringify({ t: 'hello', ...me })); beat(); ping = setInterval(beat, 25000); };
    s.onmessage = (e) => {
      if (e.data === 'pong') { rtt = performance.now() - sent; return; }
      if (typeof e.data !== 'string') { onChunk?.(e.data); return; }
      const m = JSON.parse(e.data);
      if (m.t === 'get' || m.t === 'nofile') { onFile?.(m); return; }
      if (m.t === 'event') onEvent(m); else onState(m, Math.min(2000, rtt) / 2000);
    };
    s.onclose = (e) => {
      if (s !== ws) return;
      clearInterval(ping);
      if (closed) return;
      if (e.code === 4001) { closed = true; onStatus('closed'); return; }
      if (e.code === 1008) { closed = true; onStatus('kicked'); return; }
      tries += 1;
      if (tries > 8) { onStatus('lost'); return; }
      onStatus('retry'); timer = setTimeout(open, retryDelay(tries));
    };
  }
  const online = () => { if (!closed && ws.readyState > 1) { tries = 0; onStatus('retry'); open(); } };
  addEventListener('online', online);
  open();
  return {
    code, retry: online,
    send(m) { if (ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } onStatus('retry'); return false; },
    sendRaw(buf) { if (ws.readyState === 1) ws.send(buf); },
    close() { closed = true; clearTimeout(timer); clearInterval(ping); removeEventListener('online', online); ws.close(1000); },
  };
}
