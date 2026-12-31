/* Only the small bookshelf shell. Each edition owns its own audio and consent. */
'use strict';
// Keep the edition workers, media URLs, storage and content-addressed packs in place.
const home=new URL('/library/',self.location.href);
const legacy=self.registration.scope!==home.href;
const base=new URL('/audiobooks/',self.location.href), name='audiobooks:library-shell:v1';
const urls=[home.href,'library.css?v=345716716ada','locations.js?v=5c2ec5e900ac','book-icons.js?v=1b17682b552e','phonetic.js?v=bec0d4a05abe','gloss.js?v=4a8050afa266','library.js?v=a96d5e5002cd','dock.css?v=0760c790bd25','chapters.json?v=fa181e0a88ef'].map(p=>new URL(p,base).href);
const english=new URL('phonetic-english.js?v=41a4f9ce2f00',base).href;
const covers=new URL('covers.json',base).href;
const catalogue=new URL('personal/published.json?v=1ff251c5d9d4',base).href;
const jacketVersion=new URL(catalogue).search;
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(name);
  if(legacy)return self.skipWaiting();
  // The stable document is the commit point. Never replace it with an
  // error page, a mixed deployment, or a shell with missing dependencies.
  const get=url=>fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
  const page=await get(home.href);
  const html=await page.clone().text();
  const pin=html.match(/data-worker="([^"]+)"/)?.[1];
  const script=urls.find(u=>new URL(u).pathname.endsWith('/library.js'));
  if(page.status!==200||!pin||new URL(pin,home).href!==self.location.href||
     !script||!html.includes('src="'+script.slice(home.origin.length)+'"'))
    throw Error('Library release not ready');
  await Promise.all(urls.slice(1).map(async url=>{
    if(await c.match(url))return;
    const response=await get(url);
    const bytes=await response.clone().arrayBuffer();
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    const prefix=Array.from(hash.slice(0,6),n=>n.toString(16).padStart(2,'0')).join('');
    if(response.status!==200||prefix!==new URL(url).searchParams.get('v'))
      throw Error('Library file does not match its version');
    await c.put(url,response);
  }));
  if(!await c.match(catalogue))
    await c.add(new Request(catalogue,{credentials:'omit',signal:AbortSignal.timeout(8000)})).catch(()=>{});
  // The unversioned jacket manifest is optional, as before.
  await refreshCovers(c).catch(()=>{});
  await c.put(home.href,page);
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
  if(e.request.mode==='navigate'){
    if(legacy&&[base.pathname,base.pathname+'index.html'].includes(u.pathname)){
      // A saved legacy shortcut can still boot offline before the first online visit.
      e.respondWith((async()=>{
        const c=await caches.open(name);
        if(!await c.match(home.href)){
          try{return await fetch(e.request)}
          catch(err){const prior=await c.match(base.href);if(prior)return prior;throw err}
        }
        return Response.redirect(home.href+u.search+u.hash,302);
      })());
      return;
    }
    if(u.pathname===home.pathname){u.search='';u.hash=''}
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
