// 앱 화면과 정적 파일만 저장합니다. /api와 다른 사이트의 음원·이미지는 절대 캐시하지 않습니다.
const CACHE = 'sorichang-shell-v18';
const SHELL = ['/', '/style.css', '/app.js', '/ui.js', '/player.js', '/views.js', '/data.js', '/engine.js', '/background.js', '/playback-diagnostic.js', '/youtube-music.js', '/cast-policy.js', '/cast-sender.js', '/cast-ui.js', '/cast-handoff.js', '/sources.js', '/storage.js', '/track.js',
  '/recommend.js', '/taste.js', '/license.js', '/terms.js', '/search-state.js', '/alternatives.js', '/suggestions.js', '/search-suggest-view.js', '/local-files.js', '/file-store.js', '/outside.js', '/radio.js', '/books.js', '/share-files.js', '/rooms.js', '/cast-files.js', '/remote-play.js', '/mixes.js', '/podcast.js', '/commands.js', '/voice.js', '/room-client.js', '/icon.svg', '/icon-32.png', '/icon-180.png', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const page = e.request.mode === 'navigate';
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || !(page || SHELL.includes(url.pathname))) return;
  const key = page ? '/' : url.pathname;
  // 새 버전이 먼저, 인터넷이 없을 때만 저장본
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy))); } return r; }).catch(() => caches.match(key)));
});
