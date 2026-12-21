const version = 'fusideo-002-ea261e0b4be7';
const cacheName = version + '-' + self.registration.scope;
const files = [
  "./",
  "index.html",
  "vendor/inter.woff2",
  "icon-512.png",
  "mark.svg",
  "icon-192.png",
  "manifest.webmanifest",
  "app.css",
  "timeline.css",
  "effects.css",
  "audio.css",
  "poster.css",
  "rules.css",
  "workflows.css",
  "export.css",
  "story.css",
  "picture.css",
  "toolsdesk.css",
  "dock.css",
  "Fusideo-Cover.png",
  "vendor/icons.js",
  "vendor/media.js",
  "sample.js",
  "core.js",
  "audio.js",
  "effects.js",
  "timeline.js",
  "rules.js",
  "poster.js",
  "export.js",
  "workflows.js",
  "projects.js",
  "playback.js",
  "workspace.js",
  "inspector.js",
  "library.js",
  "proxy.js",
  "story.js",
  "picture.js",
  "toolsdesk.js",
  "offline.js",
  "catalog.js",
  "views.js",
  "dock.js",
  "windows.js",
  "editor.js"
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
self.addEventListener('message',event=>{
 event.waitUntil((async()=>{
   const cache=await caches.open(cacheName);
   if(event.data?.action==='repair')await cache.addAll(files).catch(()=>{});
   const keys=new Set((await cache.keys()).map(r=>r.url));
   event.ports[0]?.postMessage({ready:[...urls].every(url=>keys.has(url)),count:urls.size,version});
 })());
});
