import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand as c, parseYouTubeLink as l } from '../public/commands.js';
import { parseDuration } from '../src/worker.js';

test('재생 조작 명령', () => {
  for (const [t, type] of [['다음 곡', 'next'], ['다음 노래 틀어줘', 'next'], ['이전 곡', 'prev'], ['멈춰 줘', 'pause'],
    ['일시정지', 'pause'], ['노래 꺼 줘', 'pause'], ['재생해 줘', 'resume'], ['노래 틀어 줘', 'resume'], ['볼륨 올려줘', 'volumeUp'],
    ['소리 줄여 줘', 'volumeDown'], ['셔플', 'shuffle'], ['한 곡 반복', 'repeat'], ['좋아요', 'like']]) {
    assert.equal(c(t).type, type, t);
  }
  assert.deepEqual(c('볼륨 50으로 해줘'), { type: 'volume', value: 50 });
});
test('검색 명령', () => {
  assert.deepEqual(c('아이유 노래 틀어줘'), { type: 'search', query: '아이유', play: true });
  assert.deepEqual(c('비 오는 날 재즈 좀 들려줘.'), { type: 'search', query: '비 오는 날 재즈', play: true });
  assert.deepEqual(c('뉴진스 검색해 줘'), { type: 'search', query: '뉴진스', play: false });
  assert.deepEqual(c('다음에 만나요'), { type: 'search', query: '다음에 만나요', play: true });
  assert.deepEqual(c('좋아요 아이유'), { type: 'search', query: '좋아요 아이유', play: true });
});
test('유튜브 링크', () => {
  assert.deepEqual(l('https://www.youtube.com/watch?v=M69rpIqHoIo&list=RDX6zHavkXpP4&index=3'), { v: 'M69rpIqHoIo', list: null });
  assert.deepEqual(l('https://youtu.be/M69rpIqHoIo?si=x'), { v: 'M69rpIqHoIo', list: null });
  assert.equal(l('아이유 밤편지'), null);
  assert.equal(l('https://example.com/watch?v=M69rpIqHoIo'), null);
});
test('재생 시간', () => {
  assert.equal(parseDuration('PT3M25S'), 205);
  assert.equal(parseDuration('PT1H2S'), 3602);
  assert.equal(parseDuration('P0D'), 0);
});
