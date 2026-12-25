const cacheName = 'dialog-swipe-shell-15';
const files = ['./', './app.mjs?v=15', './style.css?v=15', './game.mjs?v=10', './mission-cards.json', './mission-scores-v3.json'];
const shell = new URL('./', self.registration.scope);
const assets = new Set(files.slice(1).map(file => new URL(file, shell).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(file =>
    new Request(new URL(file, shell), { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('dialog-swipe-shell-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== shell.origin) return;
  if (event.request.mode === 'navigate' && [shell.pathname, `${shell.pathname}index.html`].includes(url.pathname)) {
    event.respondWith(fetch(event.request).catch(async () => (await caches.open(cacheName)).match(shell.href)));
  } else if (assets.has(url.href)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
  }
});
