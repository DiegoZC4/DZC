// This worker controls only Stretch. Never clear another app's offline files.
const prefix = 'stretch-shell-';
const shell = prefix+'4';
const media = 'stretch-video-1';
const files = ['./','style.css','app.js','routine.js','mini.js','manifest.webmanifest',
  'icon.svg','icons.svg','icon-192.png','icon-512.png','grip.png','care.js','widgets.js'];
const clip = new URL('clock.mp4',self.location).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache = await caches.open(shell);
  await cache.addAll(files.map(file => new Request(file,{cache:'reload'})));
  const videos = await caches.open(media);
  if (!await videos.match(clip)) await videos.add(clip);
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for (const name of await caches.keys()) {
    if (name.startsWith(prefix) && name!==shell) await caches.delete(name);
  }
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const r = event.request;
  if (r.method!=='GET' || !r.url.startsWith(self.registration.scope) || r.headers.has('range')) return;
  const url = new URL(r.url);
  if (r.mode==='navigate' && [self.registration.scope,self.registration.scope+'index.html'].includes(url.origin+url.pathname)) {
    url.href = self.registration.scope;
  }
  event.respondWith((async()=>{
    const cache = await caches.open(r.url===clip ? media : shell);
    return await cache.match(url.href) || fetch(r);
  })());
});
