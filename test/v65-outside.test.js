import test from 'node:test';
import assert from 'node:assert/strict';
import { outsideLinks } from '../public/outside.js';

test('외부 검색 링크: Pixabay만, 검색어를 인코딩하고 주소를 바꿀 수 없음', () => {
  for (const q of ['은혜', 'a&key=b/../?x#y', '  주 은혜임을  ']) {
    const urls = outsideLinks(q).map((x) => new URL(x.url));
    assert.deepEqual(urls.map((u) => u.hostname), ['pixabay.com']);
    assert.equal(urls[0].hash + urls[0].search, '');
    assert.equal(decodeURIComponent(urls[0].pathname), `/ko/music/search/${q.trim()}/`);
  }
});
