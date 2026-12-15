/* Only the small bookshelf shell. Each edition owns its own audio and consent. */
'use strict';
const base=new URL('./',self.location.href), name='audiobooks:library-shell:v1';
const urls=['','index.html','library.css?v=d68d8f7248e0','library.js?v=5cd5f83bca56','dock.css?v=946d52011302'].map(p=>new URL(p,base).href);
const covers=new URL('covers.json',base).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(name);
  await c.addAll(urls.map(u=>new Request(u,{cache:'reload'})));
  // Don't pin a temporary host error page as the cache-first artwork.
  await refreshCovers(c).catch(()=>{});
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
async function refreshCovers(c){
  const r=await fetch(covers,{cache:'reload',signal:AbortSignal.timeout(5000)});
  if(r.ok&&!r.redirected&&r.headers.get('content-type')?.includes('application/json'))await c.put(covers,r.clone());
  return r;
}
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==base.origin||(!urls.includes(u.href)&&u.href!==covers))return;
  e.respondWith((async()=>{
    const c=await caches.open(name);
    if(u.href===covers)return await c.match(covers)||refreshCovers(c);
    try{const r=await fetch(e.request,{cache:'no-cache',signal:AbortSignal.timeout(3500)});if(r.ok&&!r.redirected){await c.put(e.request,r.clone());return r}return await c.match(e.request)||r}
    catch(err){const r=await c.match(e.request);if(r)return r;throw err}
  })());
});
