/* Readers save only known public resources on opt-in. Never intercept native media,
   other applications, Google accounts, or private reader state. */
'use strict';
const scope=new URL(self.registration.scope);
const cacheName='book-window-shell-v1:'+scope.pathname;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==scope.origin||req.headers.has('Range')||
     !(url.pathname.startsWith(scope.pathname)||url.pathname.startsWith('/book-player/')||
       /^\/unsong\/(?:styles\.css|player\.css|app\.js)$/.test(url.pathname)))return;
  const nav=req.mode==='navigate';
  if(nav&&url.pathname!==scope.pathname&&url.pathname!==scope.pathname+'index.html')return;
  const key=nav?scope.href:req.url;
  event.respondWith((async()=>{
    const old=await caches.match(key,{cacheName}).catch(()=>null);
    if(old&&!nav)return old;
    try{
      const res=await fetch(req,nav&&old?{signal:AbortSignal.timeout(3500)}:{});
      if(old&&(res.status>=500||res.status===403))return old;
      return res;
    }catch(e){if(old)return old;throw e;}
  })());
});
