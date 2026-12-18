const version = 'fusideo-001-r2';
const cacheName = version + '-' + self.registration.scope;
const files = [
  './',
  'index.html',
  'app.css',
  'Fusideo-Cover.png',
  'mark.svg',
  'manifest.webmanifest',
  'vendor/inter.woff2',
  'vendor/media.js',
  'vendor/icons.js',
  'sample.js',
  'core.js',
  'proxy.js',
  'projects.js',
  'editor.js',
  'workspace.js',
  'inspector.js',
  'library.js',
  'playback.js',
  ...['audio', 'timeline', 'effects', 'rules', 'poster', 'workflows', 'export'].flatMap((name) => [
    name + '.js',
    name + '.css',
  ]),
];
const urls = new Set(files.map((name) => new URL(name, self.registration.scope).href));
self.addEventListener('install', (event) =>
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(files)))
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('fusideo-') && key.endsWith('-' + self.registration.scope) && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })()
  )
);
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req.url.startsWith('http')) return;
  const url = new URL(req.url);
  url.search = '';
  if (req.method !== 'GET' || !urls.has(url.href)) {
    event.respondWith(Response.error());
    return;
  }
  event.respondWith(
    caches.open(cacheName).then(async (cache) => (await cache.match(url.href)) || fetch(url.href))
  );
});
