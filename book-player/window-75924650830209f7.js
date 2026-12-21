/* A verified independent WebM-cluster window. The ordinary audio element remains
   the player: its seekbar, word cues, media keys and saved positions use book time. */
'use strict';
window.BookWindow=(()=>{
  const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
  const mime='audio/webm; codecs="opus"';
  const key='policy';
  function at(rows,t){let l=0,h=rows.length;while(l<h){const m=(l+h)>>>1;if(rows[m][0]<=t*1000)l=m+1;else h=m;}return Math.max(0,l-1);}
  function bounds(m,t,r,trip,start){
    const extended=t>=start-900*r&&t<trip?Math.min(trip,t+10800*r):0;
    const from=Math.max(0,t-900*r),to=Math.min(m.duration,Math.max(t+2700*r,extended));
    return [Math.max(0,at(m.segments,from)-1),at(m.segments,to),from,to];
  }
  const message=e=>e?.message||String(e);
  const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
  async function attach({root,startingAt,upgradeSignal,previousTime,catalog,audio,position,rate,switchMedia,tell}){
    const base=new URL('./',location.href),id=base.pathname,cacheName='book-window-shell-v1:'+id;
    const ctl=document.getElementById('window-enable'),tripButton=document.getElementById('window-trip'),label=document.getElementById('window-status');
    if(!ctl||!('indexedDB' in window)||!navigator.serviceWorker||!window.MediaSource?.isTypeSupported(mime)){
      if(ctl){ctl.disabled=true;label.textContent='Offline Opus playback is unavailable in this browser.';}return null;
    }
    const o=indexedDB.open('book-window-audio-v1:'+id,1);
    o.onupgradeneeded=()=>{o.result.createObjectStore('state');o.result.createObjectStore('pieces');};
    const db=await req(o);
    async function tx(mode,fn){
      const x=db.transaction(['state','pieces'],mode),s=x.objectStore('state'),d=x.objectStore('pieces');
      const done=new Promise((ok,no)=>{x.oncomplete=ok;x.onabort=x.onerror=()=>no(x.error||Error('Saving offline audio failed'));});done.catch(()=>{});
      try{const v=await fn(s,d);await done;return v;}catch(e){try{x.abort();}catch{}throw e;}
    }
    let policy=await tx('readonly',async s=>await req(s.get(key))||{}),index=null,stored=new Set(),shellOK=false;
    let gen=0,work=null,again=false,clip=null,error='',lastUpdate=0,nextRetry=0,retries=0,fillTimer;
    let textReady=new Set(),pending=new Map(), channel=typeof BroadcastChannel==='function'?new BroadcastChannel('book-window:'+id):null;
    const hash=catalog.audio.opus.sha256;
    const recording=root.dataset.recording;
    const abs=x=>new URL(wordClockURL(x),base).href;
    const docRoot=base.href;
    const dependencies=doc=>Array.from(doc.querySelectorAll('script[src],link[rel="stylesheet"]'),
      el=>abs(el.getAttribute('src')||el.getAttribute('href')));
    const bootFiles=dependencies(document);
    let shellCheck=null,shellCurrent=false,shellRetryAt=0;
    async function migrateSavedShell(){
      if(shellCurrent||shellCheck||!enabled()||!shellOK||Date.now()<shellRetryAt)return;
      const epoch=policy.epoch,valid=()=>enabled()&&policy.epoch===epoch;
      const matches=html=>{
        const doc=new DOMParser().parseFromString(html,'text/html');
        return doc.documentElement.dataset.recording===recording&&doc.querySelector('article#reader')&&JSON.stringify(dependencies(doc))===JSON.stringify(bootFiles);
      };
      shellCheck=(async()=>{
        const cache=await caches.open(cacheName),old=await cache.match(docRoot);
        if(!old||!valid())return;
        if(matches(await old.text())){shellCurrent=true;return;}
        // A previous service worker will serve the old shell for an ordinary GET.
        // Fetch a fresh canonical copy, then promote it only after its dependencies.
        const u=new URL(docRoot);u.searchParams.set('reader-shell',new URL(bootFiles[0]).pathname.split('/').pop());
        const get=url=>fetch(url,{cache:'no-store',signal:AbortSignal.timeout(12000)});
        const fresh=await get(u);
        if(!fresh.ok||fresh.redirected||!matches(await fresh.clone().text()))throw Error('Edition not ready');
        for(const url of bootFiles){
          if(!valid()||new URL(url).origin!==location.origin)return;
          if(await cache.match(url))continue;
          const res=await get(url);
          if(!res.ok||res.redirected)throw Error('Offline player dependency unavailable');
          const digest=new URL(url).pathname.match(/-([0-9a-f]{16})\.js$/)?.[1];
          if(digest){
            const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await res.clone().arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
            if(!hash.startsWith(digest))throw Error('Offline player version mismatch');
          }
          if(valid())await cache.put(url,res);
        }
        if(valid()){await cache.put(docRoot,fresh);shellCurrent=true;}
      })().catch(()=>{shellRetryAt=Date.now()+60000;}).finally(()=>{shellCheck=null;});
    }
    const piecesNow=()=>tx('readonly',(_,d)=>req(d.getAllKeys())).then(a=>new Set(a));
    const locked=(name,fn)=>navigator.locks?navigator.locks.request('book-window:'+id+name,fn):fn();
    const current=()=>Math.max(0,Number(position())||0),speed=()=>Math.max(.5,Math.min(3,Number(rate())||1));
    const enabled=()=>policy.on===true&&policy.hash===hash;
    async function ensureIndex(signal=AbortSignal.timeout(12000)){
      if(index)return index;
      const url=abs(recording+'ranges.json');
      const res=await caches.match(url,{cacheName}).catch(()=>null)||await fetch(url,{signal});if(!res.ok)throw Error('Audio time index unavailable');
      const m=await res.json();
      if(m.v!==1||m.hash!==hash||m.path!==catalog.audio.opus.path||m.bytes!==catalog.audio.opus.bytes||!m.segments?.length)
        throw Error('The audio and its offline index are different editions. Reload online.');
      return index=m;
    }
    function protectedPackets(t){
      if(!index)return [];
      const [,,a,b]=bounds(index,t,speed(),policy.trip,policy.tripStart);
      return catalog.weeks.filter(p=>p.offsetMs/1000<=b+65&&p.offsetMs/1000+p.duration>=a-65).map(p=>abs(p.packet));
    }
    function ahead(t){
      if(!enabled()||!index||!shellOK)return 0;
      const rows=index.segments;let i=at(rows,t),end=t;
      while(i<rows.length&&stored.has(i)){end=i+1<rows.length?rows[i+1][0]/1000:index.duration;i++;}
      for(const p of catalog.weeks){const a=p.offsetMs/1000;if(a>=end)break;
        if(a+p.duration>t&&!textReady.has(abs(p.packet))){end=Math.min(end,Math.max(t,a));break;}}
      return Math.max(0,end-t)/speed();
    }
    const autoKey='audiobooks:offline:v1:'+root.dataset.book;
    function armed(){
      if(policy.on!==undefined)return false;
      try{return localStorage.getItem(autoKey)!=='off'}catch{return false}
    }
    function render(){
      const on=enabled();ctl.setAttribute('aria-pressed',String(on||armed()));tripButton.hidden=!on;
      const t=current(),r=speed(),trip=t>=policy.tripStart-900*r&&policy.trip>t+2700*r;
      const minutes=Math.floor(ahead(t)/60);
      label.textContent=on?(minutes+' min available offline at '+r+'×'+(trip?' · Archery window':'')+(error?' · '+error:'')):armed()?'Saves when you play':'Streaming only';
      tripButton.disabled=!on||trip;
      if(root)root.dataset.offlineMinutes=String(minutes);
    }
    async function saveShellAndText(t,version,onlyHere=false){
      const cache=await caches.open(cacheName);
      const still=()=>version===gen&&enabled();
      async function keep(path,kind){
        const url=abs(path);
        if(!still())return;
        if(await cache.match(url))return;
        const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(25000)});
        if(!res.ok||res.redirected)throw Error('Could not save '+new URL(url).pathname.split('/').pop());
        const blob=await res.blob();
        if(kind==='html'&&!/<article[^>]+id="reader"/.test(await blob.text()))throw Error('The reader page was not returned');
        if(kind==='json'){const data=await readWordPacket(blob);if(path.endsWith('ranges.json')&&data.hash!==hash)throw Error('Offline edition changed');}
        if(!still())return;
        await cache.put(url,new Response(blob,{headers:{'Content-Type':res.headers.get('Content-Type')||blob.type}}));
      }
      if(!shellOK){
        const urls=[docRoot,abs(recording+'book.json'),abs(recording+'ranges.json'),...Array.from(document.querySelectorAll('script[src],link[rel="stylesheet"]'),e=>e.src||e.href)];
        for(const url of new Set(urls))await keep(url,url===docRoot?'html':url.endsWith('.json')?'json':'static');
        if(still())shellOK=true;
      }
      const wanted=protectedPackets(t);
      const here=abs((catalog.weeks.findLast(p=>p.offsetMs<=t*1000)||catalog.weeks[0]).packet);
      for(const url of new Set(onlyHere?[here]:[here,...wanted])){
        await keep(url,'json');if(still())textReady.add(url);
      }
      if(still()&&!onlyHere){
        for(const url of [...textReady])if(!wanted.includes(url)&&url!==here){await cache.delete(url);textReady.delete(url);}
      }
    }
    async function persistPiece(i,data,epoch){
      return tx('readwrite',async(s,d)=>{
        const state=await req(s.get(key));
        if(!state?.on||state.hash!==hash||state.epoch!==epoch||i<state.lo||i>state.hi)return false;
        d.put(data,i);return true;
      });
    }
    async function piece(i,signal=AbortSignal.timeout(25000)){
      const epoch=policy.epoch,k=epoch+':'+i;
      if(pending.has(k))return pending.get(k);
      const task=(async()=>{
        const hit=await tx('readonly',async(s,d)=>{const p=await req(s.get(key));return p?.on&&p.hash===hash?await req(d.get(i)):null;});
        if(hit)return hit;
        const m=await ensureIndex(),[,start,bytes,digest]=m.segments[i];
        const res=await fetch(abs(m.path),{cache:'no-store',headers:{Range:'bytes='+start+'-'+(start+bytes-1)},signal});
        if(res.status!==206||res.headers.get('Content-Range')!=='bytes '+start+'-'+(start+bytes-1)+'/'+m.bytes){await res.body?.cancel();throw Error('Audio range unavailable');}
        const data=await res.arrayBuffer();
        if(data.byteLength!==bytes||Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('')!==digest)
          throw Error('Incomplete audio range');
        if(await persistPiece(i,data,epoch))stored.add(i);
        return data;
      })().finally(()=>pending.delete(k));
      pending.set(k,task);return task;
    }
    let refill=false;
    audio.addEventListener('play',()=>{if(!refill){refill=true;update(true)}});
    async function fill(version){
      if(!refill)return;
      if(!enabled())return;
      const m=await ensureIndex(),t=current(),r=speed(),[lo,hi]=bounds(m,t,r,policy.trip,policy.tripStart),center=at(m.segments,t);
      const valid=await tx('readwrite',async(s,d)=>{
        const p=await req(s.get(key));if(!p?.on||p.hash!==hash||p.epoch!==policy.epoch)return false;
        if(lo!==p.lo||hi!==p.hi){p.lo=lo;p.hi=hi;s.put(p,key);
          if(lo>0)d.delete(IDBKeyRange.upperBound(lo,true));d.delete(IDBKeyRange.lowerBound(hi,true));}
        return true;
      });
      if(!valid||version!==gen)return;
      stored=await piecesNow();
      await saveShellAndText(t,version,true);
      if(version!==gen)return;
      await piece(center);
      await saveShellAndText(t,version);
      render();
      const order=[];for(let i=center;i<=hi;i++)order.push(i);for(let i=center-1;i>=lo;i--)order.push(i);
      for(let j=0;j<order.length&&gen===version;j+=3){
        if(document.hidden&&audio.paused)return;
        await Promise.all(order.slice(j,j+3).filter(i=>!stored.has(i)).map(i=>piece(i)));render();
      }
    }
    function update(force=false){
      if(!enabled())return;render();void migrateSavedShell();
      const now=Date.now();if(!force&&(now-lastUpdate<9000||now<nextRetry))return;
      lastUpdate=now;
      if(work){again=true;return;}
      clearTimeout(fillTimer);
      work=fill(gen).then(()=>{error='';retries=0;nextRetry=0;}).catch(e=>{
        console.warn('Reserve:',e.name,e.message);
        error=e.name==='QuotaExceededError'?'Device storage is full':'Waiting for connection';
        nextRetry=Date.now()+Math.min(60000,3000*2**Math.min(5,retries++));
        if(e.name!=='QuotaExceededError'&&enabled())fillTimer=setTimeout(()=>{
          if(enabled()&&(!document.hidden||!audio.paused))update(true);
        },nextRetry-Date.now()+25);
      }).finally(()=>{work=null;render();if(again){again=false;if(Date.now()>=nextRetry)update(true);}});
    }
    // Warm the replacement away from the live store. Until all the bytes and
    // matching text are verified, the previous recording owns the saved clock.
    async function upgrade(t){
      if(!policy.on||policy.hash===hash||!catalog.voicedThrough)return;
      if(policy.through>=catalog.voicedThrough)throw Error('A newer edition is active');
      const previous=policy,cache=await caches.open(cacheName);
      const signal=upgradeSignal||AbortSignal.timeout(4500);
      const get=async url=>{
        const r=await fetch(url,{cache:'no-store',signal});
        if(!r.ok||r.redirected)throw Error('New recording unavailable');
        return r;
      };
      const m=await ensureIndex(signal),center=at(m.segments,t),keys=await piecesNow();
      const old=await (await cache.match(abs((previous.recording||'')+'ranges.json')))?.json();
      const oldTime=Number.isFinite(previousTime)?previousTime:t;
      let ahead=0,behind=0;
      const retain=new Set();
      if(old?.hash===previous.hash){
        let i=at(old.segments,oldTime);
        for(let j=i;keys.has(j);j++)ahead=(old.segments[j+1]?.[0]/1000||old.duration)-oldTime;
        for(let j=i;keys.has(j);j--)behind=oldTime-old.segments[j][0]/1000;
        for(const j of keys)if(m.segments[j]&&old.segments[j]?.[3]===m.segments[j][3])retain.add(j);
      }
      const start=Math.max(0,t-behind),end=Math.min(m.duration,t+ahead);
      const first=at(m.segments,start),last=Math.min(m.segments.length-1,Math.max(center+1,at(m.segments,end)));
      const page=await get(docRoot+'?narration='+hash.slice(0,16));
      const doc=new DOMParser().parseFromString(await page.clone().text(),'text/html');
      if(doc.documentElement.dataset.recording!==recording||
          JSON.stringify(dependencies(doc))!==JSON.stringify(bootFiles))throw Error('Edition changed');
      const parts=new Map(catalog.weeks.filter(p=>p.offsetMs/1000<=end+65&&p.offsetMs/1000+p.duration>=start-65)
        .map(p=>[abs(p.packet),p]));
      await Promise.all([...new Set([...bootFiles,abs(recording+'book.json'),abs(recording+'ranges.json'),...parts.keys()])].map(async url=>{
        const hit=await cache.match(url),res=hit||await get(url);
        if(parts.has(url)){
          const part=parts.get(url),data=expandWordClock(await readWordPacket(res.clone()));
          if(data.id!==part.id||data.timings.length!==part.timed)throw Error('Incomplete chapter');
        }else if(url.endsWith('/book.json')||url.endsWith('/ranges.json')){
          const data=await res.clone().json();
          if((data.audio?.opus?.sha256||data.hash)!==hash)throw Error('Wrong audio index');
        }
        if(!hit)await cache.put(url,res);
      }));
      const warm=new Map();
      let next=first;
      await Promise.all(Array.from({length:3},async()=>{
        while(next<=last){
          const i=next++;
          if(!retain.has(i))warm.set(i,await piece(i,signal));
        }
      }));
      signal.throwIfAborted();
      policy=await tx('readwrite',async(s,d)=>{
        const state=await req(s.get(key));
        if(!state?.on||state.epoch!==previous.epoch||state.hash!==previous.hash)throw Error('Offline choice changed');
        const all=await req(d.getAllKeys());
        if(all.length!==keys.size||!all.every(i=>keys.has(i)))throw Error('Save still in progress');
        for(const i of all)if(!retain.has(i))d.delete(i);
        for(const [i,buf] of warm)d.put(buf,i);
        const trip=state.trip>0&&state.trip>state.tripStart,delta=t-oldTime;
        const p={...state,hash,recording,through:catalog.voicedThrough,epoch:state.epoch+1,lo:first,hi:last,
          trip:trip?state.trip+delta:0,tripStart:trip?state.tripStart+delta:0};
        s.put(p,key);return p;
      });
      // The durable state now determines the active edition even if the browser
      // closes between the IDB commit and the shell cache update.
      await cache.put(docRoot,page).then(()=>{shellCurrent=true}).catch(()=>{});
      channel?.postMessage({epoch:policy.epoch});
    }
    try{await locked('choice',()=>upgrade(startingAt));}
    catch(e){db.close();channel?.close();throw e;}

    async function policyAction(on,trip=false,automatic=false){
      gen++;again=false;
      policy=await tx('readwrite',async(s,d)=>{
        const old=await req(s.get(key))||{},same=old.hash===hash;
        if(automatic&&old.on!==undefined)return old;
        if(old.through>catalog.voicedThrough)throw Error('Reopen the current edition');
        const t=current();
        if(trip&&(!old.on||!same))throw Error('Enable offline listening first.');
        if(!on||!same)d.clear();
        const p={on,hash,recording,through:catalog.voicedThrough,epoch:(old.epoch||0)+1,lo:0,hi:-1,trip:trip?t+10800*speed():0,tripStart:trip?t:0};
        s.put(p,key);return p;
      });
      if(automatic&&!enabled())return;
      if(!trip&&!automatic)try{localStorage.setItem(autoKey,on?'on':'off')}catch{}
      if(!on){clearTimeout(fillTimer);await caches.delete(cacheName);stored.clear();textReady.clear();shellOK=false;shellCurrent=false;}
      channel?.postMessage({epoch:policy.epoch});error='';nextRetry=0;render();
      if(on){
        refill=true;
        await navigator.serviceWorker.register(abs('sw.js'),{scope:base.pathname,updateViaCache:'none'});
        await navigator.serviceWorker.ready;await ensureIndex();stored=await piecesNow();update(true);
        navigator.storage?.persist?.().catch(()=>{});
      }
      // An install may take seconds. Use the most recent seek and play intent.
      if(!trip)await switchMedia(current(),!audio.paused);
    }
    async function click(on,trip,automatic=false){ctl.disabled=true;tripButton.disabled=true;try{
      await locked('choice',()=>policyAction(on,trip,automatic));
    }catch(e){error=message(e);tell(error);}finally{ctl.disabled=false;render();}}
    audio.addEventListener('playing',()=>{
      if(armed()&&!ctl.disabled)void click(true,false,true);
    });
    ctl.onclick=()=>click(!(enabled()||armed()),false);tripButton.onclick=()=>click(true,true);
    channel?.addEventListener('message',async()=>{
      const was=enabled(),t=current(),playing=!audio.paused;gen++;
      policy=await tx('readonly',s=>req(s.get(key)))||{};stored=await piecesNow();
      if(was!==enabled())await switchMedia(t,playing);render();
    });
    function close(){if(clip){clip.dead=true;clearTimeout(clip.retry);for(const [key,fn] of clip.events)audio.removeEventListener(key,fn);URL.revokeObjectURL(clip.url);clip=null;}}
    function open(time){
      close();const ms=new MediaSource(),ctx=clip={ms,url:URL.createObjectURL(ms),dead:false,events:[],wanted:time,busy:false};
      audio.src=ctx.url;audio.load();
      const append=(sb,data)=>new Promise((ok,no)=>{
        const end=()=>{clean();ok();},fail=()=>{clean();no(Error('Could not decode offline audio'));};
        const clean=()=>{sb.removeEventListener('updateend',end);sb.removeEventListener('error',fail);sb.removeEventListener('abort',fail);};
        sb.addEventListener('updateend',end);sb.addEventListener('error',fail);sb.addEventListener('abort',fail);sb.appendBuffer(data);
      });
      async function pump(){
        if(ctx.dead||ctx.busy||!ctx.sb||ms.readyState==='closed')return;
        ctx.busy=true;
        try{
          const m=index, t=ctx.wanted??audio.currentTime,mid=at(m.segments,t);
          if(ctx.sb.buffered.length&&audio.currentTime>300&&!ctx.sb.updating&&ctx.sb.buffered.start(0)<audio.currentTime-240){
            await new Promise(ok=>{ctx.sb.addEventListener('updateend',ok,{once:true});ctx.sb.remove(0,Math.max(0,audio.currentTime-180));});
          }
          // Saving prioritizes the drive ahead. On a cold start with a partial
          // window a missing *earlier* cluster must never block playable audio.
          const first=mid>0&&stored.has(mid-1)?mid-1:mid;
          for(let i=first;i<=Math.min(m.segments.length-1,mid+1);i++){
            const inside=m.segments[i][0]/1000+.10;
            if(Array.from({length:ctx.sb.buffered.length},(_,j)=>ctx.sb.buffered.start(j)<=inside&&inside<ctx.sb.buffered.end(j)).some(Boolean))continue;
            // timeupdate can keep firing while already parked at the cache edge.
            // One retry owns this missing cluster; a seek to another stays immediate.
            if(ctx.waitPiece===i&&Date.now()<ctx.retryAt)return;
            ctx.requested=i;
            const data=await piece(i);if(ctx.dead)return;
            await append(ctx.sb,data);
            if(ctx.waitPiece===i){ctx.waitPiece=null;ctx.failures=0;}
            if(ctx.wanted!==null&&ctx.wanted!==t){queueMicrotask(()=>ctx.pump());return;}
          }
          if(ctx.wanted===t)ctx.wanted=null;
          ctx.failures=0;clearTimeout(ctx.retry);
          if(mid===m.segments.length-1&&ms.readyState==='open'&&!ctx.sb.updating)ms.endOfStream();
        }catch(e){if(!ctx.dead){error='Waiting for playable audio';render();
          clearTimeout(ctx.retry);ctx.failures=ctx.waitPiece===ctx.requested?(ctx.failures||0)+1:1;
          ctx.waitPiece=ctx.requested;
          const delay=Math.min(15000,750*2**Math.min(5,ctx.failures));ctx.retryAt=Date.now()+delay;
          // Firefox can regain cell service without an offline/online event.
          // Retry the missing range, never reload the page or force play().
          ctx.retry=setTimeout(()=>{ctx.retryAt=0;if(!ctx.dead&&(!audio.paused||ctx.wanted!=null))pump();},delay);}}
        finally{ctx.busy=false;}
      }
      ctx.pump=pump;
      ms.addEventListener('sourceopen',async()=>{try{
        if(ctx.dead||ctx.sb)return;const m=await ensureIndex();if(ctx.dead)return;
        ctx.sb=ms.addSourceBuffer(mime);ms.duration=m.duration;
        await append(ctx.sb,Uint8Array.from(atob(m.init),c=>c.charCodeAt(0)));
        if(ctx.dead)return;await pump();
      }catch(e){if(!ctx.dead)tell(message(e));}},{once:true});
      for(const evt of ['timeupdate','seeking','waiting','play','playing','seeked','canplay']){
        const fn=()=>{if(evt==='seeking')ctx.wanted=audio.currentTime;pump();};
        ctx.events.push([evt,fn]);audio.addEventListener(evt,fn);
      }
    }
    function moved(t){if(clip){clip.wanted=t;clip.pump?.();}gen++;update(true);}
    window.addEventListener('online',()=>{nextRetry=0;shellRetryAt=0;if(clip){clip.retryAt=0;clip.pump?.();}update(true);});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)update(true);});
    for(const ev of ['timeupdate','ratechange','pause','playing'])audio.addEventListener(ev,()=>update(ev==='ratechange'));
    if(enabled()){
      await ensureIndex();stored=await piecesNow();const cache=await caches.open(cacheName);
      textReady=new Set((await cache.keys()).map(r=>r.url).filter(u=>catalog.weeks.some(s=>abs(s.packet)===u)));
      shellOK=!!(await cache.match(docRoot));
    }
    render();return {enabled,open,close,moved,refresh:()=>update(true),ahead:()=>ahead(current())};
  }
  return {attach,bounds};
})();
