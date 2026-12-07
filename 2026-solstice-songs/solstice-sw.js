/* One verified copy, including the resources needed by an already-open live tab. */
const digest='e8318f547ad2ce3c4da456ceb1fe5aa1daa93650052fa4cc62b7cffac1b45074',members=new Set(["2026-solstice-lyrics.md","THIRD_PARTY_NOTICES.md","bold-orion-fingerstyle-tab.pdf","full-practice-beats.json","full-practice-charts.json","full-practice-edits.json","full-practice-harmonies.json","full-practice-keys.json","full-practice-lead-sheets.json","full-practice-lyrics.json","full-practice-range-cues.json","full-practice-reference-cues.json","full-practice-slide-lyrics.json","full-practice-stay-bass.json","full-practice.json","full_practice_guitars.js","full_practice_range_art.js","guides/bold-orion-leo/fingerstyle.mid","guides/losing-it-nord.html","scores/a-toast-for-unknown-heroes-f0-playlist.json","scores/a-toast-for-unknown-heroes-f0-solar-sailors.json","scores/auld-lang-syne-f0-james-taylor.json","scores/auld-lang-syne-f0-playlist.json","scores/auld-piano-intro.musicxml","scores/ballad-of-smallpox-gone-f0-bay-2024.json","scores/ballad-of-smallpox-gone-f0-ohio-valley.json","scores/ballad-of-smallpox-gone-f0-playlist.json","scores/bold-orion-f0-leo-kretzner.json","scores/bold-orion-f0-playlist.json","scores/brighter-than-today-f0-bay-2024.json","scores/brighter-than-today-f0-bay-2025.json","scores/brighter-than-today-f0-playlist.json","scores/here-comes-the-sun-f0-playlist.json","scores/hymn-to-breaking-strain-f0-fish-ecklar.json","scores/hymn-to-breaking-strain-f0-playlist.json","scores/local-parts/stay-trio.musicxml","scores/local-parts/strain-cello-violin.musicxml","scores/local-parts/who-by-fire-violin-outro.musicxml","scores/losing-it-f0-concert.json","scores/losing-it-f0-playlist.json","scores/losing-it-keys-studio.musicxml","scores/losing-it-keys.musicxml","scores/losing-it-piano-intro.musicxml","scores/no-one-survives-f0-concert.json","scores/no-one-survives-f0-playlist.json","scores/old-devil-time-f0-concert.json","scores/old-devil-time-f0-playlist.json","scores/songs-stay-sung-f0-playlist.json","scores/sun-claps/handclaps.musicxml","scores/sun-claps/line-3.svg","scores/sun-claps/line-4.svg","scores/sun-claps/line-5.svg","scores/sun-claps/transition.svg","scores/the-circle-f0-playlist.json","scores/timber-hearth-guitar.musicxml","scores/timber-hearth-guitars.json","scores/timber-hearth-left.json","scores/timber-hearth-left.musicxml","scores/who-by-fire-f0-playlist.json","shared/intonation-core.js","singer-melodies/a-toast-for-unknown-heroes/playlist.json","singer-melodies/a-toast-for-unknown-heroes/solar-sailors.json","singer-melodies/auld-lang-syne/james-taylor.json","singer-melodies/auld-lang-syne/playlist.json","singer-melodies/autumn/choir.json","singer-melodies/ballad-of-smallpox-gone/bay-2024.json","singer-melodies/ballad-of-smallpox-gone/ohio-valley.json","singer-melodies/ballad-of-smallpox-gone/playlist.json","singer-melodies/bold-orion/leo-kretzner.json","singer-melodies/bold-orion/playlist.json","singer-melodies/brighter-than-today/bay-2024.json","singer-melodies/brighter-than-today/bay-2025.json","singer-melodies/brighter-than-today/playlist.json","singer-melodies/here-comes-the-sun/playlist.json","singer-melodies/hymn-to-breaking-strain/fish-ecklar.json","singer-melodies/hymn-to-breaking-strain/playlist.json","singer-melodies/losing-it/concert.json","singer-melodies/losing-it/playlist.json","singer-melodies/no-one-survives/concert.json","singer-melodies/no-one-survives/playlist.json","singer-melodies/old-devil-time/concert.json","singer-melodies/old-devil-time/playlist.json","singer-melodies/songs-stay-sung/playlist.json","singer-melodies/the-circle/playlist.json","singer-melodies/the-seed/choir.json","singer-melodies/who-by-fire/playlist.json","solstice-192.png","solstice-512.png","solstice-reader.js","solstice.webmanifest","vendor/Bravura-OFL.txt","vendor/Bravura.woff2","vendor/LICENSE-alphaTab","vendor/LICENSE-fft","vendor/LICENSE-lucide","vendor/LICENSE-pitchy","vendor/LICENSE-signalsmith-stretch.txt","vendor/LICENSE-stream-GPLv3.txt","vendor/LICENSE-stream-codec-parser-LICENSE.txt","vendor/LICENSE-stream-decoders.md","vendor/LICENSE-stream-flac.txt","vendor/LICENSE-stream-mpg123.txt","vendor/LICENSE-stream-puff.h","vendor/abcjs/LICENSE.md","vendor/abcjs/abcjs-basic-min.js","vendor/abcjs/abcjs-basic-min.js.LICENSE","vendor/alphaTab.min.js","vendor/entrance-icons/LICENSE-Apache-2.0.txt","vendor/entrance-icons/LICENSE-Lucide","vendor/entrance-icons/bass.svg","vendor/entrance-icons/drums.svg","vendor/entrance-icons/guitar.svg","vendor/entrance-icons/piano.svg","vendor/entrance-icons/violin.svg","vendor/solstice-keys/GeneralUser-LICENSE.txt","vendor/solstice-keys/SpessaSynth-LICENSE.txt"]),home=new URL(self.registration.scope);
const prefix='solstice-charts:'+home.href+':',store=prefix+digest,book=new URL('solstice-songbook.html',home).href;
let preparing,directory;
async function prepare(){
 const cache=await caches.open(store);
 if(await cache.match(book))return;
 const r=await fetch(book+'?v='+digest.slice(0,12),{cache:'reload',credentials:'same-origin'});
 if(!r.ok)throw Error('Songbook download failed');
 const bytes=await r.arrayBuffer(),hash=await crypto.subtle.digest('SHA-256',bytes);
 if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==digest)throw Error('Incomplete songbook');
 await cache.put(book,new Response(bytes,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'}}));
}
const ensure=()=>preparing??=prepare().finally(()=>{preparing=null;});
async function fallback(path){
 const cache=await caches.open(store),r=await cache.match(book);
 if(!r||!members.has(path))return r;
 if(!directory){
  directory=r.text().then(text=>{
   const mark='<script type="application/json" id="offline-files">',a=text.indexOf(mark),b=text.indexOf('</script>',a);
   if(a<0||b<0)throw Error('Incomplete directory');
   return JSON.parse(text.slice(a+mark.length,b));
  }).catch(e=>{directory=null;throw e;});
 }
 const [type,b64,codec]=(await directory)[path];
 const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(b64):Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
 const body=codec==='gz'?new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')):bytes;
 return new Response(body,{headers:{'Content-Type':type}});
}
self.addEventListener('install',e=>e.waitUntil(ensure().then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==store)await caches.delete(k);
 await self.clients.claim();
})()));
self.addEventListener('message',e=>{
 if(e.data==='ensure-songbook'&&e.ports[0])e.waitUntil(ensure().then(()=>e.ports[0].postMessage(true),()=>e.ports[0].postMessage(false)));
});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET'||r.headers.has('range')||u.origin!==home.origin||!u.pathname.startsWith(home.pathname))return;
 const path=u.pathname.slice(home.pathname.length),entry=r.mode==='navigate'&&(path===''||path==='index.html');
 if(!entry&&path!=='solstice-songbook.html'&&!members.has(path))return;
 e.respondWith((async()=>{
  if(path==='solstice-songbook.html'&&!u.search){const saved=await fallback(path);if(saved)return saved;}
  try{
   const live=await fetch(r,entry?{signal:AbortSignal.timeout(4500)}:undefined);
   return live.status<500?live:await fallback(path)||live;
  }catch{return await fallback(path)||Response.error();}
 })());
});
