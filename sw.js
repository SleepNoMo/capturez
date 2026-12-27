// Keeps a saved copy of the app, so it opens without waiting for the network.
// Change VERSION together with every ?v= number: a new version is saved whole,
// so a page is never paired with a script from another version.
const VERSION = 10;
const CACHE = `capturez-${VERSION}`;
const FILES = [
  './',
  'manifest.webmanifest',
  'icon-180.png',
  ...['style.css', 'theme.js', 'app.js', 'links.js', 'parse-event.js', 'asana.js', 'recent.js'].map((f) => `${f}?v=${VERSION}`),
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) =>
    cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k.startsWith('capturez-') && k !== CACHE).map((k) => caches.delete(k)))));
});

// Refresh sends this to switch versions without closing the app.
self.addEventListener('message', (event) => {
  if (event.data === 'take over') self.skipWaiting();
});

// Asana calls are on another site, so they always go to the network.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const key = request.mode === 'navigate' ? './' : request;
  event.respondWith(caches.open(CACHE).then(async (cache) => await cache.match(key) ?? fetch(request)));
});
