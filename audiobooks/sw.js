/* Only the small bookshelf shell. Each edition owns its own audio and consent. */
'use strict';
const base=new URL('./',self.location.href), name='audiobooks:library-shell:v1';
const urls=['','index.html','library.css','library.js','dock.css'].map(p=>new URL(p,base).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(name);await c.addAll(urls.map(u=>new Request(u,{cache:'reload'})));await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==base.origin||!urls.includes(u.href))return;
  e.respondWith((async()=>{
    const c=await caches.open(name);
    try{const r=await fetch(e.request,{cache:'no-cache',signal:AbortSignal.timeout(3500)});if(r.ok&&!r.redirected){await c.put(e.request,r.clone());return r}return await c.match(e.request)||r}
    catch(err){const r=await c.match(e.request);if(r)return r;throw err}
  })());
});
