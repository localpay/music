import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('공유 미리보기: 대표 이미지가 https 절대 주소이고 실제 파일의 형식, 크기와 같음', () => {
  const html = readFileSync('public/index.html', 'utf8'), og = (k) => html.match(new RegExp(`<meta property="${k}" content="([^"]+)"`))?.[1];
  const url = new URL(og('og:image')), jpg = readFileSync(`public${url.pathname}`);
  assert.equal(url.protocol, 'https:'); assert.equal(url.origin, new URL(og('og:url')).origin);
  assert.deepEqual([...jpg.subarray(0, 3)], [0xff, 0xd8, 0xff]); assert.equal(og('og:image:type'), 'image/jpeg'); assert.ok(jpg.length < 300000);
  let i = 2; while (![0xc0, 0xc2].includes(jpg[i + 1])) i += 2 + jpg.readUInt16BE(i + 2);
  assert.deepEqual([jpg.readUInt16BE(i + 7), jpg.readUInt16BE(i + 5)], [Number(og('og:image:width')), Number(og('og:image:height'))]);
  assert.equal(og('og:title'), '웨이브룸'); assert.ok(og('og:description'));
});
