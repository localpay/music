import test from 'node:test';
import assert from 'node:assert/strict';
import { chromeIntent } from '../public/cast-ui.js';

test('Chrome으로 여는 주소는 설치 안내와 이어 듣기만 허용', () => {
  assert.match(chromeIntent('https://w.test', '#/install'), /^intent:\/\/w\.test\/#\/install#Intent;scheme=https;package=com\.android\.chrome;/);
  for (const x of ['#/install/x', '#/home', '#/install#Intent;package=evil']) assert.equal(chromeIntent('https://w.test', x), null, x);
});
