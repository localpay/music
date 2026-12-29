// 같이 듣기 방 하나 = Durable Object 하나. 규칙(apply)과 연결 관리(Room)를 나눠 둠
import { cleanTrack, str } from '../public/track.js';
export { cleanTrack };

export const CODE = /^[2-9A-HJ-NP-Z]{6}$/;
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map((n) => ALPHABET[n % 32]).join('');

const MAX_TRACKS = 100, MAX_MEMBERS = 20, DAY = 864e5;
export const emptyRoom = (code, name) => ({ code, name: str(name, 24).trim() || '함께 듣는 방', repeat: 'off', queue: [], cur: null, playing: false, pos: 0, at: 0, seq: 0, n: 0 });
export const livePos = (r, now) => (r.playing ? r.pos + (now - r.at) / 1000 : r.pos);

// 방 상태를 바꾸는 규칙. 바뀐 것이 있으면 true
export function apply(r, m, by, now) {
  const idx = r.queue.findIndex((q) => q.key === r.cur);
  const set = (cur, playing, pos) => { Object.assign(r, { cur, playing, pos, at: now }); r.seq += 1; };
  const go = (i) => { const q = r.queue[i]; if (q) set(q.key, true, 0); else set(r.cur, false, 0); };
  const find = () => r.queue.findIndex((q) => q.key === m.key);
  switch (m.t) {
    case 'add': {
      const items = (Array.isArray(m.tracks) ? m.tracks : []).slice(0, MAX_TRACKS).map((t) => cleanTrack(t)).filter(Boolean)
        .slice(0, MAX_TRACKS - r.queue.length).map((track) => ({ key: `k${++r.n}`, track, by }));
      if (!items.length) return false;
      const finished = !r.playing && idx === r.queue.length - 1;
      r.queue.splice(m.next && idx >= 0 ? idx + 1 : r.queue.length, 0, ...items);
      if (!r.cur || (finished && r.pos === 0)) set(items[0].key, true, 0);
      return true;
    }
    case 'remove': {
      const i = find();
      if (i < 0) return false;
      r.queue.splice(i, 1);
      if (i === idx) { if (r.queue[i]) go(i); else set(null, false, 0); }
      return true;
    }
    case 'move': {
      const i = find(), to = Math.trunc(m.to);
      if (i < 0 || !(to >= 0 && to < r.queue.length)) return false;
      r.queue.splice(to, 0, ...r.queue.splice(i, 1));
      return true;
    }
    case 'play': { const i = find(); if (i < 0) return false; go(i); return true; }
    case 'step': {
      if (m.key !== r.cur || idx < 0) return false; // 여러 명이 동시에 보내도 한 번만 넘어감
      if (m.ended && !r.playing) return false;
      if (m.ended && r.repeat === 'one') go(idx);
      else if (m.d > 0 && idx === r.queue.length - 1 && r.repeat === 'all') go(0);
      else go(m.d < 0 ? Math.max(0, idx - 1) : idx + 1);
      return true;
    }
    case 'set': {
      if (m.key !== r.cur || idx < 0) return false;
      const pos = Number.isFinite(m.pos) ? Math.max(0, Math.min(864e2, m.pos)) : livePos(r, now);
      set(r.cur, typeof m.playing === 'boolean' ? m.playing : r.playing, pos);
      return true;
    }
    case 'shuffle': {
      for (let i = r.queue.length - 1; i > idx + 1; i -= 1) {
        const j = idx + 1 + Math.floor(Math.random() * (i - idx));
        [r.queue[i], r.queue[j]] = [r.queue[j], r.queue[i]];
      }
      return true;
    }
    case 'repeat': { if (!['off', 'all', 'one'].includes(m.mode)) return false; r.repeat = m.mode; return true; }
    case 'dedupe': { // 재생 중인 곡은 남기고 중복만 뺌
      const id = (q) => `${q.track.source}:${q.track.id}`, seen = new Set(idx >= 0 ? [id(r.queue[idx])] : []), n = r.queue.length;
      r.queue = r.queue.filter((q) => q.key === r.cur || (!seen.has(id(q)) && seen.add(id(q))));
      return r.queue.length !== n;
    }
    default: return false;
  }
}

// 연결마다 한꺼번에 20번, 이후 초당 4번까지. 계속 넘기면 연결을 끊음
export function takeToken(b, now) {
  b.tokens = Math.min(20, b.tokens + ((now - b.at) / 1000) * 4); b.at = now;
  if (b.tokens < 1) { b.over += 1; return b.over > 60 ? 'kick' : 'drop'; }
  b.tokens -= 1; b.over = Math.max(0, b.over - 1);
  return 'ok';
}

export class Room {
  constructor(ctx) {
    this.ctx = ctx;
    this.buckets = new WeakMap();
    ctx.blockConcurrencyWhile(async () => { this.r = await ctx.storage.get('room'); });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/create') {
      const { code, name } = await request.json();
      if (!this.r) { this.r = emptyRoom(code, name); await this.save(); await this.ctx.storage.setAlarm(Date.now() + DAY); }
      return Response.json({ ok: true });
    }
    if (!this.r) return Response.json({ error: '없거나 끝난 방이에요. 코드를 다시 확인해 주세요.' }, { status: 404 });
    if (pathname === '/info') return Response.json({ code: this.r.code, name: this.r.name });
    if (request.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 426 });
    if (this.ctx.getWebSockets().length >= MAX_MEMBERS) return Response.json({ error: '방이 가득 찼어요.' }, { status: 409 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  save() { return this.ctx.storage.put('room', this.r); }

  broadcast(except) {
    const all = this.ctx.getWebSockets().filter((w) => w !== except);
    const members = all.map((w) => w.deserializeAttachment()).filter(Boolean);
    const { at, n, ...r } = this.r;
    const msg = JSON.stringify({ ...r, pos: livePos(this.r, Date.now()), members });
    for (const w of all) if (w.deserializeAttachment()) try { w.send(msg); } catch { /* 끊긴 연결 */ }
    return members.length;
  }

  // 입장·퇴장 알림 (본인 제외)
  event(kind, who) {
    const name = who.deserializeAttachment()?.name;
    if (!name) return;
    const msg = JSON.stringify({ t: 'event', kind, name });
    for (const w of this.ctx.getWebSockets()) if (w !== who && w.deserializeAttachment()) try { w.send(msg); } catch { /* 끊긴 연결 */ }
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 100000 || !this.r) return;
    let b = this.buckets.get(ws);
    if (!b) this.buckets.set(ws, b = { tokens: 20, at: Date.now(), over: 0 });
    const verdict = takeToken(b, Date.now());
    if (verdict === 'kick') { try { ws.close(1008, 'too many messages'); } catch { /* 이미 닫힘 */ } return; }
    if (verdict === 'drop') return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m?.t === 'hello') {
      const old = ws.deserializeAttachment();
      ws.serializeAttachment({ id: old?.id || crypto.randomUUID(), name: str(m.name, 12).trim() || '손님', color: Math.abs(Math.trunc(m.color) || 0) % 8 });
      this.broadcast();
      if (!old) this.event('join', ws);
      return;
    }
    const me = ws.deserializeAttachment();
    if (!me || !m || !apply(this.r, m, { name: me.name, color: me.color }, Date.now())) return;
    await this.save();
    this.broadcast();
  }

  async webSocketClose(ws, code) {
    try { ws.close([1004, 1005, 1006, 1015].includes(code) ? 1000 : code); } catch { /* 이미 닫힘 */ }
    await this.left(ws);
  }
  async webSocketError(ws) { await this.left(ws); }

  async left(ws) {
    if (!this.r) return;
    this.event('leave', ws);
    if (this.broadcast(ws)) return;
    const now = Date.now(); // 모두 나가면 멈추고 하루 뒤 정리
    Object.assign(this.r, { pos: livePos(this.r, now), playing: false, at: now });
    await this.save();
    await this.ctx.storage.setAlarm(now + DAY);
  }
  async alarm() {
    if (this.ctx.getWebSockets().length) return this.ctx.storage.setAlarm(Date.now() + DAY);
    await this.ctx.storage.deleteAll();
    this.r = undefined;
  }
}
