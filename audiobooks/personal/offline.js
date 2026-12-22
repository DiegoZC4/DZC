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
  const hit=caches.match(nav?base.href:u.href,{cacheName}).catch(()=>null);
  if(nav)e.waitUntil(hit.then(old=>old&&refresh(old.clone())).catch(()=>{}));
  e.respondWith(hit.then(saved=>saved||fetch(req,{cache:'no-store'})));
});

async function refresh(old){
  const cache=await caches.open(cacheName),options={cache:'no-store',signal:AbortSignal.timeout(12000)};
  const page=await fetch(base.href,options);
  if(!page.ok||page.redirected)return;
  const html=await page.clone().text(),before=await old.text();
  if(html===before||!/<article[^>]+id="reader"/.test(html))return;
  for(const [,path] of html.matchAll(/<(?:script [^>]*src|link rel="stylesheet" href)="([^"]+)"/g)){
    const url=new URL(path,base);
    if(url.origin!==base.origin||!url.pathname.startsWith('/book-player/'))return;
    if(await cache.match(url))continue;
    const pin=url.pathname.match(/-([a-f0-9]{16})\.(?:js|css)$/);
    if(!pin)return;
    const r=await fetch(url,options);
    if(!r.ok||r.redirected)return;
    const digest=await crypto.subtle.digest('SHA-256',await r.clone().arrayBuffer());
    if(!Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('').startsWith(pin[1]))return;
    await cache.put(url,r);
  }
  const current=await cache.match(base.href);
  if(current&&await current.text()===before)await cache.put(base.href,page);
}
