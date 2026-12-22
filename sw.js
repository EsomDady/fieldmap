// 현장조사 지도 - 오프라인용 저장 (앱 파일 + 최근 본 지도 타일)
const APP = 'fm-app-v1', TILES = 'fm-tiles-v1', MAX_TILES = 3000;
const SHELL = ['./', 'index.html', 'core.js', 'layers.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'https://cdn.jsdelivr.net/npm/ol@10.11.0/ol.css', 'https://cdn.jsdelivr.net/npm/ol@10.11.0/dist/ol.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // 배경지도·주제도 타일: 인터넷 먼저, 안 되면 저장본
  if (u.hostname === 'api.vworld.kr' && (u.pathname.startsWith('/req/wmts') || u.pathname.startsWith('/req/wms'))) {
    e.respondWith(fetch(e.request).then(r => {
      if (r && (r.ok || r.type === 'opaque')) { const cp = r.clone(); caches.open(TILES).then(c => c.put(e.request, cp).then(() => trim(c))); }
      return r;
    }).catch(() => caches.match(e.request)));
    return;
  }
  if (u.hostname === 'api.vworld.kr') return; // 검색·속성 조회는 그대로
  // 앱 파일: 인터넷 먼저(새 버전 반영), 안 되면 저장본
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(APP).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
let trimming = false;
async function trim(c) {
  if (trimming) return; trimming = true;
  try { const ks = await c.keys(); for (let i = 0; i < ks.length - MAX_TILES; i++) await c.delete(ks[i]); } finally { trimming = false; }
}
