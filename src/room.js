// 같이 듣기 방 하나 = Durable Object 하나. 규칙(apply)과 연결 관리(Room)를 나눠 둠
import { cleanTrack, str } from '../public/track.js';
import { CastFile } from './cast-file.js';
import { chunks, chunkSize, deviceId, ownerOf, unpack } from '../public/share-files.js';
export { cleanTrack };

export const CODE = /^[2-9A-HJ-NP-Z]{6}$/;
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map((n) => ALPHABET[n % 32]).join('');

const MAX_TRACKS = 100, MAX_MEMBERS = 20, DAY = 864e5, KEEP = 7 * DAY, KEEP_PINNED = 365 * DAY; // 모두 나간 방을 남겨 두는 기간. 고정 방은 1년 동안 아무도 안 들어오면 정리
const HOLD = 12000, QUIET = 100000, CACHE = 32 * 1024 * 1024; // 사람이 고른 곡에서 기다리는 시간, 응답이 없는 연결로 보는 시간, 메모리에 잠깐 두는 조각의 합
export const emptyRoom = (code, name) => ({ code, name: str(name, 24).trim() || '함께 듣는 방', repeat: 'off', queue: [], cur: null, playing: false, pos: 0, at: 0, seq: 0, n: 0 });
const ended = (t, pos) => t?.duration > 0 && pos >= t.duration - 1;
export const livePos = (r, now) => (r.playing ? r.pos + (now - r.at) / 1000 : r.pos);

// 방 상태를 바꾸는 규칙. 바뀐 것이 있으면 true
export function apply(r, m, { dev = '', ...by } = {}, now) {
  const idx = r.queue.findIndex((q) => q.key === r.cur);
  const set = (cur, playing, pos) => { Object.assign(r, { cur, playing, pos, at: now }); r.seq += 1; };
  const go = (i) => { const q = r.queue[i]; if (q) set(q.key, true, 0); else set(r.cur, false, 0); };
  const find = () => r.queue.findIndex((q) => q.key === m.key);
  switch (m.t) {
    case 'add': {
      const items = (Array.isArray(m.tracks) ? m.tracks : []).slice(0, MAX_TRACKS).map((t) => cleanTrack(t, { allowShared: true }))
        .filter((t) => t && (t.source !== 'shared' || (dev && ownerOf(t.id) === dev))) // 파일은 주인만 담을 수 있음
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
      let pos = Number.isFinite(m.pos) ? Math.max(0, Math.min(864e2, m.pos)) : livePos(r, now);
      if (m.playing === true && ended(r.queue[idx].track, pos)) pos = 0; // 이미 끝까지 간 곡은 처음부터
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
export function takeToken(b, now, cap = 20, rate = 4) {
  b.tokens = Math.min(cap, b.tokens + ((now - b.at) / 1000) * rate); b.at = now;
  if (b.tokens < 1) { b.over += 1; return b.over > 60 ? 'kick' : 'drop'; }
  b.tokens -= 1; b.over = Math.max(0, b.over - 1);
  return 'ok';
}

export class Room {
  constructor(ctx) {
    this.ctx = ctx;
    this.buckets = new WeakMap();
    this.fileBuckets = new WeakMap();
    this.asking = new Map(); // "번호:순서" → { to, at }
    this.cache = new Map(); this.cached = 0; // 늦게 요청한 사람을 위해 메모리에만 잠깐 둠. 저장소에는 쓰지 않음
    ctx.blockConcurrencyWhile(async () => { this.r = await ctx.storage.get('room'); if (this.r?.wait) this.hold(this.r.wait, 5000); });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/cast-')) return (this.castFile ||= new CastFile(this.ctx.storage)).handle(request); // 스피커용 임시 파일을 맡은 객체
    if (pathname === '/create') {
      const { code, name, key, pinned } = await request.json();
      if (!this.r) {
        const owner = await this.device(key);
        this.r = { ...emptyRoom(code, name), ...(owner ? { owner, pinned: pinned === true } : {}), idle: Date.now() };
        await this.save(); await this.ctx.storage.setAlarm(Date.now() + this.keep());
      }
      return Response.json({ ok: true });
    }
    if (!this.r) return Response.json({ error: '없거나 끝난 방이에요. 코드를 다시 확인해 주세요.' }, { status: 404 });
    if (pathname === '/manage') return this.manage(await request.json().catch(() => ({})));
    if (pathname === '/info') return Response.json({ code: this.r.code, name: this.r.name, pinned: Boolean(this.r.pinned), count: this.sockets().length, playing: this.r.playing, title: this.r.queue.find((q) => q.key === this.r.cur)?.track.title || '' });
    if (request.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 426 });
    if (this.ctx.getWebSockets().length >= MAX_MEMBERS) return Response.json({ error: '방이 가득 찼어요.' }, { status: 409 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  keep() { return this.r?.pinned ? KEEP_PINNED : KEEP; }
  async device(key) { const k = str(key, 64); return k.length >= 32 ? deviceId(k) : ''; }
  // 고정, 이름 바꾸기, 방 없애기: 만든 기기에서만. 주인 기록이 없는 예전 방은 처음 관리하는 기기가 주인이 됨
  async manage({ key, action, name, pinned }) {
    const dev = await this.device(key), r = this.r, no = (error, status) => Response.json({ error }, { status });
    if (!dev || (r.owner && r.owner !== dev)) return no('방을 만든 기기에서만 바꿀 수 있어요.', 403);
    if (action === 'close') {
      for (const w of this.ctx.getWebSockets()) try { w.close(4001, 'closed'); } catch { /* 이미 닫힘 */ }
      clearTimeout(this.timer); this.cache.clear(); this.cached = 0; this.r = undefined;
      await this.ctx.storage.deleteAlarm?.(); await this.ctx.storage.deleteAll();
      return Response.json({ ok: true });
    }
    if (action === 'pin') r.pinned = pinned === true;
    else if (action === 'rename' && str(name, 24).trim()) r.name = str(name, 24).trim();
    else return no('허용되지 않은 요청이에요.', 400);
    r.owner = dev;
    await this.save(); await this.ctx.storage.setAlarm(Date.now() + this.keep());
    this.broadcast();
    return Response.json({ name: r.name, pinned: Boolean(r.pinned) });
  }
  save() { return this.ctx.storage.put('room', this.r); }

  broadcast(except) {
    const all = this.ctx.getWebSockets().filter((w) => w !== except);
    const members = all.map((w) => w.deserializeAttachment()).filter(Boolean).map(({ have, at: since, ...m }) => m);
    const { at, n, owner, idle, ...r } = this.r;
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

  /* ---------- 파일 함께 듣기 ---------- */
  sockets() { return this.ctx.getWebSockets().filter((w) => w.deserializeAttachment()); }
  owner(id) { return this.sockets().find((w) => w.deserializeAttachment().dev === ownerOf(id)); }
  sharedTrack(id) { return this.r.queue.find((q) => q.track.source === 'shared' && q.track.id === id)?.track; }
  // 방이 절전에 들어가면 메모리는 지워지므로, 받은 파일 기록은 연결에 붙여 둠
  has(w, id) { const a = w.deserializeAttachment(); return a.dev === ownerOf(id) || Boolean(a.have?.includes(id)); }
  // 화면이 꺼져 멈춘 휴대폰처럼 오래 응답이 없는 연결은 기다리지 않음
  alive(w) { const at = Math.max(w.deserializeAttachment()?.at || 0, Number(this.ctx.getWebSocketAutoResponseTimestamp?.(w) || 0)); return !at || Date.now() - at < QUIET; }
  ready(id, except) { return this.sockets().every((w) => w === except || !this.alive(w) || this.has(w, id)); }
  tell(w, m) { try { w.send(typeof m === 'string' || m instanceof ArrayBuffer ? m : JSON.stringify(m)); } catch { /* 끊긴 연결 */ } }
  // 타이머가 사라져도 알람이 풀어 줌
  hold(id, ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this.release(id), ms); return this.ctx.storage.setAlarm(Date.now() + ms + 3000); }
  async release(id) {
    clearTimeout(this.timer);
    if (!this.r || this.r.wait !== id) return;
    this.r.wait = null; Object.assign(this.r, { playing: true, pos: 0, at: Date.now() }); this.r.seq += 1;
    await this.save(); this.broadcast();
  }
  // 새로 시작한 곡이 누군가의 파일이면 모두 받을 때까지 멈춰 두고, 주인이 없으면 다음 곡으로
  // 곡이 끝나 저절로 넘어갈 때(auto)는 기다리지 않음. 소리가 끊기면 화면이 꺼진 휴대폰이 재생을 멈추기 때문
  settle(cur, seq, except, auto = false) {
    const r = this.r;
    if (r.seq === seq) return;
    r.wait = null; clearTimeout(this.timer);
    for (let i = 0; i <= r.queue.length; i += 1) {
      const t = r.queue.find((q) => q.key === r.cur)?.track;
      if (!t || t.source !== 'shared' || !r.playing || r.cur === cur || this.ready(t.id, except)) return;
      const w = this.owner(t.id);
      const able = this.sockets().some((s) => s !== except && this.alive(s) && this.has(s, t.id));
      if (able && auto) return;
      if (w && w !== except) { r.playing = false; r.wait = t.id; this.hold(t.id, HOLD); return; }
      for (const s of this.sockets()) if (s !== except) this.tell(s, { t: 'event', kind: 'skip', name: t.title });
      if (i === r.queue.length) { r.playing = false; r.seq += 1; return; }
      apply(r, { t: 'step', d: 1, key: r.cur }, {}, Date.now());
    }
  }
  async fileMessage(ws, m) {
    const me = ws.deserializeAttachment(), id = String(m.id), t = me && this.sharedTrack(id);
    if (!t) return;
    if (m.t === 'have') {
      ws.serializeAttachment({ ...me, have: [...(me.have || []).filter((x) => x !== id), id].slice(-8) });
      if (this.r.wait === id && this.ready(id)) await this.release(id);
    } else if (m.t === 'gone') { // 주인 기기에 파일이 없음
      if (me.dev !== ownerOf(id)) return;
      const { cur, seq } = this.r;
      for (const q of this.r.queue.filter((x) => x.track.id === id)) apply(this.r, { t: 'remove', key: q.key }, {}, Date.now());
      this.settle(cur, seq); await this.save(); this.broadcast();
    } else {
      const n = Math.trunc(m.n), key = `${id}:${n}`;
      if (!(n >= 0 && n < chunks(t.size))) return;
      const hit = this.cache.get(key);
      if (hit) { this.cache.delete(key); this.cache.set(key, hit); return this.tell(ws, hit); }
      const w = this.owner(id);
      if (!w) return this.tell(ws, { t: 'nofile', id });
      const a = this.asking.get(key), now = Date.now();
      if (a && now - a.at < 6000) { a.to.add(ws); return; } // 여러 명이 요청해도 주인은 한 번만 보냄
      this.asking.set(key, { to: new Set([...(a?.to || []), ws]), at: now });
      this.tell(w, { t: 'get', id, n });
    }
  }
  chunk(ws, buf) {
    const c = unpack(buf), key = c && `${c.id}:${c.n}`, a = this.asking.get(key), t = c && this.sharedTrack(c.id);
    if (!a || !t || ws.deserializeAttachment()?.dev !== ownerOf(c.id) || c.size !== chunkSize(t.size, c.n)) return;
    this.asking.delete(key);
    for (const w of a.to) this.tell(w, buf);
    this.cache.set(key, buf); this.cached += buf.byteLength;
    for (const [k, v] of this.cache) { if (this.cached <= CACHE) break; this.cache.delete(k); this.cached -= v.byteLength; }
  }

  async webSocketMessage(ws, raw) {
    if (this.r && (raw instanceof ArrayBuffer || /^\{"t":"(?:get|have|gone)"/.test(raw))) {
      let f = this.fileBuckets.get(ws);
      if (!f) this.fileBuckets.set(ws, f = { tokens: 80, at: Date.now(), over: 0 });
      if (takeToken(f, Date.now(), 80, 24) !== 'ok') return;
      if (typeof raw !== 'string') return this.chunk(ws, raw);
      if (raw.length > 200) return;
      let m; try { m = JSON.parse(raw); } catch { return; }
      return this.fileMessage(ws, m);
    }
    if (typeof raw !== 'string' || raw.length > 100000 || !this.r) return;
    let b = this.buckets.get(ws);
    if (!b) this.buckets.set(ws, b = { tokens: 20, at: Date.now(), over: 0 });
    const verdict = takeToken(b, Date.now());
    if (verdict === 'kick') { try { ws.close(1008, 'too many messages'); } catch { /* 이미 닫힘 */ } return; }
    if (verdict === 'drop') return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m?.t === 'hello') {
      const old = ws.deserializeAttachment(), secret = str(m.key, 64), dev = secret.length >= 32 ? await deviceId(secret) : '';
      ws.serializeAttachment({ id: old?.id || crypto.randomUUID(), name: str(m.name, 12).trim() || '손님', color: Math.abs(Math.trunc(m.color) || 0) % 8, dev, at: Date.now() });
      this.broadcast();
      if (!old) this.event('join', ws);
      return;
    }
    const me = ws.deserializeAttachment();
    const { cur, seq } = this.r;
    if (!me || !m || !apply(this.r, m, { name: me.name, color: me.color, dev: me.dev }, Date.now())) return;
    this.settle(cur, seq, undefined, m.t === 'step' && m.ended === true);
    if (!this.r.queue.some((q) => q.track.source === 'shared')) { this.cache.clear(); this.cached = 0; }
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
    const wait = this.r.wait;
    if (wait && this.sockets().some((w) => w !== ws)) { // 기다리던 사람이 나감
      if (this.ready(wait, ws)) { Object.assign(this.r, { wait: null, playing: true, pos: 0, at: Date.now() }); clearTimeout(this.timer); this.r.seq += 1; }
      else if (ws.deserializeAttachment()?.dev === ownerOf(wait)) { this.r.playing = true; const { seq } = this.r; this.r.seq += 1; this.settle(null, seq, ws); }
      await this.save();
    }
    if (this.broadcast(ws)) return;
    this.r.wait = null; clearTimeout(this.timer); this.cache.clear(); this.cached = 0; this.asking.clear();
    const now = Date.now(); // 모두 나가면 멈추고 일주일(고정 방은 1년) 뒤 정리
    const pos = livePos(this.r, now);
    Object.assign(this.r, { pos: ended(this.r.queue.find((q) => q.key === this.r.cur)?.track, pos) ? 0 : pos, playing: false, at: now, idle: now });
    await this.save();
    await this.ctx.storage.setAlarm(now + this.keep());
  }
  async alarm() {
    if (this.r?.wait) await this.release(this.r.wait);
    if (this.ctx.getWebSockets().length) return this.ctx.storage.setAlarm(Date.now() + DAY);
    // 기다림을 풀던 알람일 수 있으므로, 비어 있던 기간이 다 찼을 때만 지움
    if (this.r && !(this.r.idle && Date.now() >= this.r.idle + this.keep() - 60000)) { this.r.idle ||= Date.now(); await this.save(); return this.ctx.storage.setAlarm(this.r.idle + this.keep()); }
    await this.ctx.storage.deleteAll();
    this.r = undefined; this.castFile = undefined;
  }
}
