/* Service worker: precache versionado y modo sin conexión. tools/build.js rellena VERSION y PRECACHE. */
const VERSION = "83780ba52e";
const PRECACHE = ["./","./css/styles.css","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./icons/icon-maskable.svg","./icons/icon.svg","./index.html","./js/app.js","./js/engine.js","./js/frame-ui.js","./js/frame.js","./js/library.js","./js/stress.js","./manifest.webmanifest"];
const DEV = VERSION.startsWith('__'), CACHE = `resmat-${VERSION}`;
self.addEventListener('install', (e) => { if (!DEV) e.waitUntil(caches.open(CACHE).then((c) => Promise.all(PRECACHE.map((u) => c.add(new Request(u, { cache: 'reload' })))))); });
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('resmat-') && k !== CACHE) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', (e) => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const r = e.request; if (DEV || r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith((async () => { const c = await caches.open(CACHE), hit = (await c.match(r)) || (await c.match(r, { ignoreSearch: true })); if (hit) return hit;
    try { return await fetch(r); } catch (err) { if (r.mode === 'navigate') { const s = await c.match('./index.html'); if (s) return s; } return new Response('Sin conexión', { status: 503 }); } })());
});
