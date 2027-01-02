/* EduSync Hub Service Worker — Offline-First App Shell Cache */
const CACHE_NAME = 'edusync-hub-v5.4.6';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/icon.svg',
  './css/styles.css',
  './css/print.css',
  './js/config.js',
  './js/seed-meta.js',
  './js/seed-6-8.js',
  './js/seed-9-10.js',
  './js/seed-11-12.js',
  './questions.js',
  './js/storage.js',
  './js/sync.js',
  './js/export-import.js',
  './js/a11y.js',
  './js/illustrations.js',
  './js/lockdown.js',
  './js/auth.js',
  './js/quiz.js',
  './js/admin.js',
  './js/teacher.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
      .catch((err) => console.warn('[SW] Pre-cache partial error:', err))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Let external API sync calls pass through to network first without polluting shell cache
  if (url.origin !== self.location.origin) {
    event.respondWith(
      fetch(req).catch(() => new Response(JSON.stringify({ offline: true }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' }
      }))
    );
    return;
  }

  // Cache-first for app shell, update in background (stale-while-revalidate)
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const networkFetch = fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      }).catch(() => cached || (req.mode === 'navigate'
        ? caches.match('./index.html')
        : new Response('', { status: 404, statusText: 'Offline' })));

      return cached || networkFetch;
    })
  );
});
