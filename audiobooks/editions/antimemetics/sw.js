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
  const hit=caches.match(key,{cacheName}).catch(()=>null);
  if(nav)event.waitUntil(hit.then(old=>old&&refresh(old.clone())).catch(()=>{}));
  event.respondWith(hit.then(old=>old||fetch(req)));
});

// Refresh metadata for the next visit. Never block this open or switch an
// active recording. Commit the HTML last so a failed refresh is harmless.
async function refresh(previous){
  const cache=await caches.open(cacheName);
  const signal=AbortSignal.timeout(12000);
  async function get(url){
    const r=await fetch(url,{cache:'no-store',signal,priority:'low'});
    if(r.status!==200||r.redirected)throw Error('Unavailable offline resource');
    return r;
  }
  const html=await get(scope.href),next=await html.clone().text(),before=await previous.text();
  if(next===before||!/<(?:article|main)[^>]+id="reader"/.test(next))return;
  const recording=s=>s.match(/data-recording="([^"]+)"/)?.[1];
  const folder=recording(next);
  if(scope.pathname==='/luminosity/'){
    if(!next.includes('data-gemini-only')||!/^zali\/[0-9a-f]{16}\/$/.test(folder))return;
    if(folder!==recording(before)){
      const book=new URL(folder+'book.json',scope),ranges=new URL(folder+'ranges.json',scope);
      const [b,r]=await Promise.all([get(book),get(ranges)]);
      const data=await b.clone().json(),idx=await r.clone().json();
      if(!data.geminiOnly||folder!=='zali/'+idx.hash.slice(0,16)+'/'||
         data.audio.opus.sha256!==idx.hash||data.duration!==idx.duration||data.weeks.length!==29)return;
      const prior=recording(before)&&await cache.match(new URL(recording(before)+'book.json',scope));
      if(prior){
        const m=await prior.json();
        if(m.voicedThrough>data.voicedThrough||m.weeks.slice(0,m.voicedThrough).some((w,i)=>
          w.packet!==data.weeks[i].packet||w.offsetMs!==data.weeks[i].offsetMs))return;
      }
      await cache.put(book,b);await cache.put(ranges,r);
    }
  }
  for(const match of next.matchAll(/<(?:script [^>]*src|link rel="stylesheet" href)="([^"]+)"/g)){
    const url=new URL(match[1],scope);
    if(url.origin!==scope.origin)return;
    if(await cache.match(url))continue;
    const pin=url.pathname.match(/^\/book-player\/[\w.-]+-([a-f0-9]{16})\.(?:css|js)$/);
    if(!pin)return;
    const response=await get(url);
    const digest=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer());
    if(!Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('').startsWith(pin[1]))return;
    await cache.put(url,response);
  }
  const current=await cache.match(scope.href);
  if(current&&await current.text()===before)await cache.put(scope.href,html);
}
