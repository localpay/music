import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { motionOf } from '../public/ui.js';

test('움직이는 표지: 종류에 맞는 모양, 같은 곡은 늘 같은 모양', () => {
  assert.equal(motionOf({ source: 'station', id: 'a' }), 'rings'); assert.equal(motionOf({ source: 'book', id: 'a' }), 'voice'); assert.equal(motionOf({ source: 'podcast', id: 'a' }), 'voice');
  const kinds = Array.from({ length: 40 }, (_, i) => motionOf({ source: 'local', id: `file${i}x` }));
  assert.equal(new Set(kinds).size, 3); assert.equal(motionOf({ source: 'local', id: 'file3x' }), kinds[3]);
});
test('움직이는 표지: 멈추면 정지하고, 움직임 줄이기 설정을 따르며, 막힌 인라인 스타일을 쓰지 않음', () => {
  const css = readFileSync('public/style.css', 'utf8'), ui = readFileSync('public/ui.js', 'utf8');
  assert.match(css, /\.viz:not\(\.go\) \*\{animation-play-state:paused!important\}/); assert.match(css, /prefers-reduced-motion:reduce\)\{\*\{[^}]*animation:none!important/);
  assert.doesNotMatch(ui.slice(ui.indexOf('const MOTION'), ui.indexOf('export const motionOf')), /style=/);
});
