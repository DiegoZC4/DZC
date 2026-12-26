/* Only the small bookshelf shell. Each edition owns its own audio and consent. */
'use strict';
const base=new URL('./',self.location.href), name='audiobooks:library-shell:v1';
const urls=['','index.html','library.css?v=9cf9b8649748','locations.js?v=7d2915d2585b','book-icons.js?v=3becf56f8e27','phonetic.js?v=dbfcea26ed0b','gloss.js?v=a73503ce6f41','library.js?v=7a77c68a7e6f','dock.css?v=7906b77ee91e','chapters.json?v=fa181e0a88ef'].map(p=>new URL(p,base).href);
const english=new URL('phonetic-english.js?v=544448c90d3a',base).href;
const covers=new URL('covers.json',base).href;
const catalogue=new URL('personal/published.json?v=096c130f808a',base).href;
const jacketVersion=new URL(catalogue).search;
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(name);
  await c.addAll(urls.map(u=>new Request(u,{cache:'reload'})));
  await c.add(new Request(catalogue,{credentials:'omit'})).catch(()=>{});
  // Jackets are optional. This worker is registered after the first chapter.
  await refreshCovers(c).catch(()=>{});
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
async function refreshCovers(c){
  const r=await fetch(covers,{cache:'reload',priority:'low',signal:AbortSignal.timeout(5000)});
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
  // Keep only requested shelf thumbnails available offline. Never use an
  // older jacket embedded in book.json, or intercept edition audio here.
  const jacket=u.search===jacketVersion&&u.pathname.startsWith(base.pathname)&&
    /^personal\/lib-[0-9a-f]{12}\/cover\.webp$/.test(u.pathname.slice(base.pathname.length));
  if(!jacket&&!urls.includes(u.href)&&u.href!==covers&&u.href!==english&&u.href!==catalogue)return;
  e.respondWith((async()=>{
    const c=await caches.open(name);
    if(jacket||u.href===catalogue){
      const type=jacket?'image/webp':'application/json';
      const hit=await c.match(u.href);
      if(hit)return hit;
      const r=await fetch(e.request);
      if(r.status===200&&!r.redirected&&r.headers.get('content-type')?.includes(type))
        await c.put(u.href,r.clone()).catch(()=>{});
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
    if(e.request.mode==='navigate'||u.searchParams.has('v')){
      const hit=await c.match(u.href);
      if(hit)return hit;
    }
    try{const r=await fetch(e.request,{cache:'no-cache',signal:AbortSignal.timeout(3500)});if(r.ok&&!r.redirected){await c.put(u.href,r.clone());return r}return await c.match(u.href)||r}
    catch(err){const r=await c.match(u.href);if(r)return r;throw err}
  })());
});
