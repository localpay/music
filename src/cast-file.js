// 내 파일을 Cast 스피커가 열 수 있도록 잠시 두는 곳. Durable Object 하나가 파일 하나를 맡고,
// 연결을 끊거나 3시간이 지나면 지웁니다. 주소는 추측할 수 없는 번호이고, 지우기와 올리기는 올린 기기만 할 수 있습니다.
export const PART = 1024 * 1024, MAX_CAST = 40 * 1024 * 1024, LIFE = 3 * 3600e3, TOTAL = 2e9;
export const CAST_TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav' };
const TOKEN = /^[0-9a-f]{32}$/;
const err = (error, status) => Response.json({ error }, { status });
const hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
export const partSize = (size, n) => Math.min(PART, size - n * PART);

// "bytes=0-", "bytes=5-9", "bytes=-100" → [시작, 끝]. 잘못된 범위는 null
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return from <= to && from < size ? [from, to] : null;
}

export class CastFile {
  constructor(storage) { this.s = storage; }
  // 전체 보관량을 세는 전용 객체에서만 사용
  async reserve({ token, size, drop }) {
    const now = Date.now(), list = ((await this.s.get('castIndex')) || []).filter((f) => f.until > now && f.token !== (drop || token));
    if (!drop) {
      if (list.reduce((a, f) => a + f.size, 0) + size > TOTAL) return err('지금은 스피커로 보내는 파일이 많아요. 잠시 후 다시 시도해 주세요.', 507);
      list.push({ token, size, until: now + LIFE });
    }
    await this.s.put('castIndex', list);
    return Response.json({ ok: true });
  }
  async handle(request) {
    const url = new URL(request.url), op = url.pathname;
    if (op === '/cast-index') return this.reserve(await request.json());
    if (op === '/cast-create') {
      const { size, ext, key } = await request.json();
      this.f = { size, ext, key, got: [], until: Date.now() + LIFE };
      await this.s.put('cast', this.f); await this.s.setAlarm(this.f.until);
      return Response.json({ ok: true });
    }
    this.f ||= await this.s.get('cast');
    if (!this.f || Date.now() > this.f.until) return err('기간이 지났거나 없는 파일이에요.', 404);
    const f = this.f, parts = Math.ceil(f.size / PART);
    if (op === '/cast-get') return this.read(request, parts);
    if (request.headers.get('x-key') !== f.key) return err('허용되지 않은 요청이에요.', 403);
    if (op === '/cast-delete') { this.f = undefined; await this.s.deleteAll(); return Response.json({ ok: true }); }
    const n = Number(url.searchParams.get('n'));
    if (!(Number.isInteger(n) && n >= 0 && n < parts)) return err('올바르지 않은 조각이에요.', 400);
    const body = await request.arrayBuffer();
    if (body.byteLength !== partSize(f.size, n)) return err('조각의 크기가 달라요.', 400);
    await this.s.put(`part${n}`, body);
    if (!f.got.includes(n)) f.got.push(n);
    await this.s.put('cast', f);
    return Response.json({ ok: true, done: f.got.length === parts });
  }
  read(request, parts) {
    const { size, ext, got } = this.f, range = request.headers.get('range');
    if (got.length < parts) return err('아직 다 올라가지 않았어요.', 404);
    const headers = { 'content-type': CAST_TYPES[ext], 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Length, Content-Range, Accept-Ranges', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'", 'x-robots-tag': 'noindex' };
    const part = range ? parseRange(range, size) : [0, size - 1];
    if (!part) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
    const [from, to] = part;
    headers['content-length'] = String(to - from + 1);
    if (range) headers['content-range'] = `bytes ${from}-${to}/${size}`;
    if (request.method === 'HEAD') return new Response(null, { status: range ? 206 : 200, headers });
    let n = Math.floor(from / PART); const last = Math.floor(to / PART), s = this.s;
    const body = new ReadableStream({
      async pull(c) { // 필요한 만큼만 1MB씩 읽어 보냄
        const buf = await s.get(`part${n}`);
        if (!buf) { c.error(new Error('지워진 파일')); return; }
        c.enqueue(new Uint8Array(buf).slice(n * PART < from ? from - n * PART : 0, Math.min(PART, to - n * PART + 1)));
        n += 1; if (n > last) c.close();
      },
    });
    return new Response(body, { status: range ? 206 : 200, headers });
  }
}

const object = (env, name) => env.ROOMS.get(env.ROOMS.idFromName(name));
export async function castRoute(request, url, env) {
  if (!env.ROOMS) return err('스피커로 파일 보내기가 아직 설정되지 않았어요.', 503);
  if (url.pathname === '/api/cast-file' && request.method === 'POST') {
    const { size, ext } = await request.json().catch(() => ({}));
    if (!Number.isInteger(size) || size <= 0 || size > MAX_CAST || !Object.hasOwn(CAST_TYPES, ext)) return err('40MB 이하의 mp3, m4a, ogg, wav 파일만 보낼 수 있어요.', 400);
    const token = hex(), key = hex(), post = (name, path, body) => object(env, name).fetch(`https://room${path}`, { method: 'POST', body: JSON.stringify(body) });
    const ok = await post('cast-index', '/cast-index', { token, size });
    if (!ok.ok) return ok;
    await post(`cast:${token}`, '/cast-create', { size, ext, key });
    return Response.json({ token, key, part: PART, life: LIFE });
  }
  const m = url.pathname.match(/^\/api\/cast-file\/([0-9a-f]{32})(?:\.(mp3|m4a|ogg|wav)|\/(\d{1,2}))?$/);
  if (!m || !TOKEN.test(m[1])) return err('없는 주소예요.', 404);
  const file = object(env, `cast:${m[1]}`);
  if (m[2] && ['GET', 'HEAD'].includes(request.method)) return file.fetch(new Request('https://room/cast-get', { method: request.method, headers: request.headers.has('range') ? { range: request.headers.get('range') } : {} }));
  const headers = { 'x-key': request.headers.get('x-key') || '' };
  if (m[3] && request.method === 'PUT') {
    if (Number(request.headers.get('content-length') || 0) > PART) return err('조각의 크기가 달라요.', 413);
    return file.fetch(new Request(`https://room/cast-put?n=${m[3]}`, { method: 'PUT', headers, body: await request.arrayBuffer() }));
  }
  if (!m[2] && !m[3] && request.method === 'DELETE') {
    const res = await file.fetch(new Request('https://room/cast-delete', { method: 'DELETE', headers }));
    if (res.ok) await object(env, 'cast-index').fetch('https://room/cast-index', { method: 'POST', body: JSON.stringify({ drop: m[1] }) });
    return res;
  }
  return err('지원하지 않는 요청이에요.', 405);
}
