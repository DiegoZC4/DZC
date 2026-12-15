// The shared rolling player writes this book's opt-in reserve. This worker
// only reads it. Neither a login denial nor a media range is an offline hit.
'use strict';
const base=new URL(self.registration.scope), cacheName='book-window-shell-v1:'+base.pathname;
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const req=e.request,u=new URL(req.url);
  if(req.method!=='GET'||req.headers.has('Range')||u.origin!==base.origin||
      !/^\/audiobooks\/personal\/lib-[0-9a-f]{12}\/$/.test(base.pathname))return;
  const nav=u.pathname===base.pathname&&req.mode==='navigate';
  const local=u.pathname.startsWith(base.pathname)&&/^(book|ranges|part-\d+)\.json$/.test(u.pathname.slice(base.pathname.length));
  if(!nav&&!local&&!u.pathname.startsWith('/book-player/'))return;
  e.respondWith((async()=>{
    const saved=await caches.match(nav?base.href:u.href,{cacheName}).catch(()=>null);
    if(!nav&&saved)return saved;
    try{
      const r=await fetch(req,{cache:'no-store',signal:saved?AbortSignal.timeout(3500):undefined});
      return saved&&r.status>=500?saved:r;
    }catch(err){
      if(saved)return saved;
      throw err;
    }
  })());
});
