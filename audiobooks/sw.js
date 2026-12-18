/* Only the small bookshelf shell. Each edition owns its own audio and consent. */
'use strict';
const base=new URL('./',self.location.href), name='audiobooks:library-shell:v1';
const urls=['','index.html','library.css?v=24f468e1ac52','locations.js?v=80d3e672c903','book-icons.js?v=3becf56f8e27','phonetic.js?v=52637f44a56a','gloss.js?v=41c9dcd536df','text-reader.js?v=d553cba1acb3','library.js?v=bb47f2a6ed67','dock.css?v=49ab502bac16','chapters.json?v=9523320d3edc'].map(p=>new URL(p,base).href);
const english=new URL('phonetic-english.js?v=bd9e1e198b99',base).href;
const covers=new URL('covers.json',base).href;
const catalogue=new URL('personal/published.json?v=ef947ec7ba32',base).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(name);
  await c.addAll(urls.map(u=>new Request(u,{cache:'reload'})));
  // Don't pin a temporary host error page as the cache-first artwork.
  await refreshCovers(c).catch(()=>{});
  await c.add(new Request(catalogue,{credentials:'omit'})).catch(()=>{});
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
async function refreshCovers(c){
  const r=await fetch(covers,{cache:'reload',signal:AbortSignal.timeout(5000)});
  if(r.ok&&!r.redirected&&r.headers.get('content-type')?.includes('application/json'))await c.put(covers,r.clone());
  return r;
}
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==base.origin)return;
  // All book/quote links share one shell, never an offline copy per location.
  if(e.request.mode==='navigate'&&(u.pathname===base.pathname||u.pathname===base.pathname+'index.html')){
    u.search='';u.hash='';
  }
  if(!urls.includes(u.href)&&u.href!==covers&&u.href!==english&&u.href!==catalogue)return;
  e.respondWith((async()=>{
    const c=await caches.open(name);
    if(u.href===catalogue){
      // A versioned, public title/chapters index only. No audio or account state.
      const hit=await c.match(u.href);
      if(hit)return hit;
      const r=await fetch(e.request);
      if(r.ok&&!r.redirected&&r.headers.get('content-type')?.includes('application/json'))await c.put(u.href,r.clone());
      return r;
    }
    if(u.href===english){
      // Optional (about 1 MB). Cache on first use only, not on shelf install.
      const hit=await c.match(english);
      if(hit)return hit;
      const r=await fetch(e.request);
      if(r.ok&&!r.redirected&&r.headers.get('content-type')?.includes('javascript'))await c.put(english,r.clone());
      return r;
    }
    if(u.href===covers)return await c.match(covers)||refreshCovers(c);
    try{const r=await fetch(e.request,{cache:'no-cache',signal:AbortSignal.timeout(3500)});if(r.ok&&!r.redirected){await c.put(u.href,r.clone());return r}return await c.match(u.href)||r}
    catch(err){const r=await c.match(u.href);if(r)return r;throw err}
  })());
});
