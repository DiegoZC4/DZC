'use strict';
// Share chapter-relative positions, never the selected prose, annotations,
// device preferences or an unrelated background playback checkpoint.
const bookSpots=(()=>{
  // Edition labels may change; the shelf, cache and progress keys stay stable.
  const linkId=id=>id==='read-1984-partial'?'read-1984':id;
  const shelfId=id=>id==='read-1984'?'read-1984-partial':id;
  const modeKey=slug=>'audiobooks:text-only:v1:'+slug;
  const placeKey=slug=>'audiobooks:reading-place:v1:'+slug;
  function textMode(slug){
    try{return localStorage.getItem(modeKey(slug))==='1'}catch{return false}
  }
  function setTextMode(slug,on){
    try{localStorage.setItem(modeKey(slug),on?'1':'0')}catch{}
  }
  function stamp(seconds){
    const s=Math.floor(seconds+1e-6),m=Math.floor(s/60),pad=n=>String(n).padStart(2,'0');
    return (m>=60?Math.floor(m/60)+':'+pad(m%60):m)+':'+pad(s%60);
  }
  function timestamp(offset){
    const tenths=Math.floor(offset*10+1e-5);
    return stamp(tenths/10)+(tenths%10?'.'+tenths%10:'');
  }
  function read(rows){
    const hash=new URLSearchParams(location.hash.slice(1));
    const ch=Number(hash.get('ch')),quote=hash.get('q');
    if(!Number.isInteger(ch)||ch<1||ch>rows.length)return null;
    // A copied URL starts at its chapter. A reload of our own moving chapter
    // indicator must let the edition restore its more precise checkpoint.
    if(!quote&&history.state?.resumeHere===location.href)return null;
    const t=hash.get('t');
    if(!quote&&/^(?:\d{1,4}:)?[0-5]?\d:[0-5]\d(?:\.\d{1,3})?$/.test(t)&&Number.isFinite(rows[ch-1][1]))
      return {ch,offset:t.split(':').reduce((v,n)=>v*60+Number(n),0)};
    return {ch,quote};
  }
  function fragment(ch,quote,offset){
    return ch?'ch='+ch+(quote?'&q='+quote:offset!=null?'&t='+timestamp(offset):''):'';
  }
  function write(slug,ch,quote,resume,offset){
    const url=new URL(location.href);
    url.searchParams.set('book',linkId(slug));
    url.hash=fragment(ch,quote,offset);
    const resumeHere=resume&&!quote?url.href:null;
    if(url.href!==location.href||history.state?.resumeHere!==resumeHere)
      history.replaceState({...history.state,resumeHere},'',url);
  }
  function frameHash(slug,rows,spot){
    if(!spot)return '';
    const [,start,packet]=rows[spot.ch-1];
    if(packet)return '#'+packet+(spot.quote?'':'@'+start);
    return spot.quote||textMode(slug)||['antimemetics','three-worlds-collide'].includes(slug)?'':'#section-'+spot.ch;
  }
  function digest(s){
    let h=2166136261;
    for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
    return (h>>>0).toString(36);
  }
  function encode(d,heading,sel){
    const before=d.createRange();
    before.setStartBefore(heading);before.setEnd(sel.startContainer,sel.startOffset);
    const text=sel.toString();
    if(!text.trim())return null;
    return [before.toString().length.toString(36),text.length.toString(36),digest(text)].join('.');
  }
  function decode(d,reader,heading,key){
    if(!/^[0-9a-z]{1,6}\.[0-9a-z]{1,6}\.[0-9a-z]{1,7}$/.test(key))return;
    const [start,length]=key.split('.').map(x=>parseInt(x,36));
    if(!length)return;
    const walker=d.createTreeWalker(reader,NodeFilter.SHOW_TEXT);
    walker.currentNode=heading;
    let pos=0,node;
    const range=d.createRange();
    while((node=walker.nextNode())){
      const next=pos+node.length;
      if(pos<=start&&start<next)range.setStart(node,start-pos);
      if(next>=start+length){
        range.setEnd(node,start+length-pos);
        return digest(range.toString())===key.split('.')[2]?range:null;
      }
      pos=next;
    }
  }
  // Keep the gesture inside the book's document. The share and clipboard
  // APIs belong to the shelf, never to an edition's standalone URL.
  function bindShare(d,book,selection,destination){
    const w=d.defaultView,button=d.getElementById('ab-share');
    const native=type=>!!navigator.share&&(type==='touch'||w.matchMedia('(pointer:coarse)').matches);
    let hold,pressed,preview,ignoreClick=false,frame,noticeTimer;
    function bubble(role){
      const el=d.createElement('div');
      el.className='ab-share-hint';
      el.setAttribute('role',role);
      const r=button.getBoundingClientRect();
      const top=button.closest('.transport,.player-dock')?.getBoundingClientRect().top??r.top;
      el.style.bottom=w.innerHeight-Math.min(top,r.top)+12+'px';
      el.style.right=Math.max(12,w.innerWidth-r.right)+'px';
      d.body.append(el);
      return el;
    }
    function hint(event){
      const {kind,label}=destination(pressed||selection());
      const sheet=native(hold?.pointerType||event?.pointerType);
      const action=(sheet?'Share':'Copy')+' link to '+label;
      const title=action+(!sheet&&kind==='Quote'?'\nShift-click to copy Markdown':'');
      if(button.title!==title){
        button.title=title;
        button.setAttribute('aria-label',action);
      }
      if(preview&&preview.textContent!==action)preview.textContent=action;
    }
    function refresh(){
      if(frame||d.hidden||(!preview&&!button.matches(':hover,:focus')))return;
      frame=w.requestAnimationFrame(()=>{frame=0;hint()});
    }
    button.addEventListener('pointerenter',hint);
    button.addEventListener('focus',hint);
    d.addEventListener('selectionchange',refresh);
    d.addEventListener('timeupdate',refresh,true);
    w.addEventListener('scroll',refresh,{passive:true});
    w.addEventListener('pageshow',hint);
    function showPreview(){
      if(!hold||preview)return;
      preview=bubble('tooltip');
      preview.id='ab-share-preview';
      button.setAttribute('aria-describedby',preview.id);
      hint();
    }
    function stop(e){
      if(!hold)return;
      w.clearTimeout(hold.timer);
      hold.abort.abort();
      // Some touch browsers synthesize a click after pointerup, others don't.
      // Only a new press (or an independent keyboard action) can share now.
      ignoreClick=e.type!=='pointerup'||!!preview||e.timeStamp-hold.start>=600;
      if(ignoreClick)pressed=null;
      hold=null;
      preview?.remove();preview=null;
      button.removeAttribute('aria-describedby');
    }
    button.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      ignoreClick=false;
      pressed=selection();
      if(pressed)e.preventDefault();
      if(!['touch','pen'].includes(e.pointerType))return;
      const abort=new w.AbortController(),options={capture:true,signal:abort.signal};
      const {pointerId,pointerType,clientX,clientY}=e;
      hold={pointerType,abort,start:e.timeStamp,timer:w.setTimeout(showPreview,600)};
      w.addEventListener('pointermove',ev=>{
        if(ev.pointerId===pointerId&&Math.hypot(ev.clientX-clientX,ev.clientY-clientY)>8)stop(ev);
      },options);
      for(const type of ['pointerup','pointercancel','lostpointercapture'])
        w.addEventListener(type,ev=>{if(ev.pointerId===pointerId)stop(ev)},options);
      w.addEventListener('pointerdown',stop,options);
      for(const type of ['blur','resize','pagehide'])w.addEventListener(type,stop,{signal:abort.signal});
      d.addEventListener('visibilitychange',stop,options);
    });
    button.addEventListener('contextmenu',e=>{
      if(hold){e.preventDefault();showPreview()}
    });
    button.addEventListener('keydown',e=>{
      if(e.key==='Enter'||e.key===' ')e.stopPropagation();
    });
    button.addEventListener('click',async e=>{
      if(ignoreClick&&(e.detail||e.pointerType)){e.preventDefault();return}
      const selected=e.detail&&pressed||selection();
      pressed=null;
      const {href,kind}=destination(selected);
      if(e.detail)button.blur();
      const markdown=e.shiftKey&&selected;
      if(!markdown&&native(e.pointerType)){
        try{await navigator.share({url:href});return}
        catch(error){if(error.name==='AbortError')return}
      }
      const escape=s=>s.replace(/[\\\[\]\x60*_<>~|]/g,'\\$&');
      const text=markdown?escape(selected.text).replace(/^/gm,'> ')+'\n\n['+
        escape(book.title)+']('+href+') by '+escape(book.author||''):href;
      try{await navigator.clipboard.writeText(text)}
      catch{w.prompt(markdown?'Copy Markdown':'Copy link',text);return}
      w.clearTimeout(noticeTimer);
      d.querySelector('.ab-share-hint[role=status]')?.remove();
      const notice=bubble('status');
      notice.textContent=markdown?'Markdown copied':kind+' link copied';
      noticeTimer=w.setTimeout(()=>notice.remove(),2000);
    });
    w.requestAnimationFrame(hint);
  }
  // Continuous readers reserve estimated heights for unloaded chapters.
  // Correct the initial jump as neighboring sections replace their estimates,
  // but never pull someone back after they start reading or listening.
  function land(win,reader,target,range,top=60){
    const abort=new win.AbortController();
    let pending,loading,deadline,arrived=false;
    function align(){
      if(abort.signal.aborted)return;
      const point=range||target();
      if(!point)return;
      if(!arrived){
        arrived=true;
        loading?.disconnect();
        win.clearTimeout(deadline);
        deadline=win.setTimeout(done,4000);
        const previous=target().closest('.book-part')?.previousElementSibling;
        if(previous)watch.observe(previous);
      }
      const y=point.getBoundingClientRect().top;
      const dy=y-(range?win.innerHeight*.3:top);
      if(Math.abs(dy)>1)win.scrollBy({top:dy,behavior:'instant'});
    }
    function schedule(){
      win.cancelAnimationFrame(pending);pending=win.requestAnimationFrame(align);
    }
    const watch=new win.ResizeObserver(schedule);
    function done(event){
      if(event?.target?.closest?.('#settings-open,#settings-dialog,#settings-panel'))return;
      abort.abort();watch.disconnect();loading?.disconnect();
      win.clearTimeout(deadline);win.cancelAnimationFrame(pending);
    }
    for(const type of ['pointerdown','wheel','touchstart','keydown','play','pagehide'])
      win.addEventListener(type,done,{capture:true,passive:true,signal:abort.signal});
    if(!target()){
      // A remote chapter request can outlast the short layout settling
      // window. Do not start that window until its heading actually exists.
      loading=new win.MutationObserver(()=>{if(target())schedule()});
      for(const region of reader.querySelectorAll('.book-part.unloaded'))loading.observe(region,{childList:true});
      deadline=win.setTimeout(done,30000);
    }
    watch.observe(reader);
    align();
  }
  // A linked chapter can replace the adapter's saved clock during boot.
  // Snapshot first, and keep this detour in the current history entry only.
  function remember(slug,spot,text,active){
    if(history.state?.returnTo?.slug===slug)return history.state.returnTo;
    if(!spot)return null;
    if(text){
      const pos=oldPlace('audiobooks:text:v1:'+slug);
      return pos?.word>0?{slug,word:pos.word,y:pos.y}:null;
    }
    const metro=slug==='metropolitan-man';
    const saved=oldPlace(metro?'readalong-metropolitan-man-seven-v1':
      slug==='unsong'?'tachylexics-unsong-ten-v1':slug+'-web-reader-v1');
    const packet=metro?(active?.document.querySelector('audio')?.dataset.week||saved?.lastWeek):null;
    if(textMode(slug)){
      const place=oldPlace(placeKey(slug));
      if(place?.block)return {slug,packet,place};
      return null;
    }
    let time=active?.readerApi?.globalCurrentTime()??active?.bookTime?.()??
      active?.playbackPosition?.()??saved?.weeks?.[packet||'book']?.time;
    if(time==null&&['antimemetics','three-worlds-collide'].includes(slug)){
      const key=(slug==='antimemetics'?'antimemetics.w01.v1':'threeWorlds.audio.v1')+'-position';
      const writer=oldPlace(key+'-writer');
      time=(writer?.id?oldPlace(key+'-writer.'+writer.id)??writer.t:null)??oldPlace(key);
    }
    return Number.isFinite(time)&&time>0?{slug,packet,time}:null;
  }
  function mount(d,slug,rows,spot,book,failQuote,prior){
    const win=d.defaultView,api=win.readerApi,reader=d.getElementById('reader'),audio=d.querySelector('audio');
    const here=()=>win.frameElement?.isConnected;
    const reading=()=>d.documentElement.hasAttribute('data-ab-reading');
    const heading=i=>d.getElementById((api?'c':'section-')+i);
    // The continuous reader also swaps estimated heights after a Contents
    // jump. Its native handler owns the actual seek and chapter load.
    if(reader.querySelector('.book-part')){
      const list=d.getElementById('chapter-list');
      list?.addEventListener('click',e=>{
        const index=Array.from(list.querySelectorAll('button')).indexOf(e.target.closest('button'));
        if(index<0||!rows[index])return;
        if(reading()){
          e.stopImmediatePropagation();
          d.getElementById('schedule-dialog').close();
          win.mount(win.partForBlock('section-'+(index+1))).catch(win.displayError);
          show(index+1);
        }
        win.requestAnimationFrame(()=>land(win,reader,()=>heading(index+1)));
      },true);
    }
    const time=()=>api?api.globalCurrentTime():win.bookTime?.()??win.playbackPosition?.()??audio?.currentTime;
    function atAudio(){
      if(!audio)return 0;
      const t=time();
      // A seek can finish before its chapter HTML arrives. The active
      // recording and clock, not which headings have mounted, identify it.
      const n=rows.findLastIndex(([,at,packet])=>at<=t+.01&&(!packet||packet===audio.dataset.week));
      return n+1;
    }
    if(win.showSection&&rows.some(row=>row[2])){
      // A delayed section load lands after the timeline click. Give that
      // heading the same top alignment as an already mounted chapter.
      const scroll=win.scrollToNode;
      win.scrollToNode=(node,behavior)=>{
        if(behavior==='instant'&&node&&node===heading(atAudio())&&!reading())
          return node.scrollIntoView({block:'start',behavior:'instant'});
        return scroll(node,behavior);
      };
    }
    function atNode(node){
      for(let i=rows.length;i>0;i--){
        const h=heading(i);
        if(h&&(h===node||h.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING))return i;
      }
      return 0;
    }
    function visible(){
      const line=win.innerHeight*.27;
      let first=0;
      for(let i=rows.length;i>0;i--){
        const h=heading(i);if(!h)continue;
        if(h.getBoundingClientRect().top<=line)return i;
        first=i;
      }
      return first;
    }
    let ch=spot?.ch||atAudio()||visible(),quote=spot?.quote,scrollTimer,selectionFrame,lastIntent=-Infinity;
    const paint=win.CSS?.highlights;
    const show=(n,q=null,resume=true,offset=null)=>{
      if(!here())return;
      ch=n;quote=q;
      if(n)d.dispatchEvent(new win.CustomEvent('ab:chapter',{detail:n}));
      if(!quote)paint?.delete('shared-quote');
      write(slug,ch,quote,resume,offset);
    };
    function follow(){
      if(reading())return;
      const n=atAudio();
      if(n&&!quote)show(n);
    }
    // Navigation initiated by the reader, including its existing chapter menu.
    audio?.addEventListener('timeupdate',()=>{if(!audio.paused&&!quote&&ch!==atAudio())follow()});
    audio?.addEventListener('play',()=>{if(quote)show(atAudio()||ch);else follow()});
    audio?.addEventListener('seeked',()=>{if(!quote&&ch!==atAudio())follow()});
    d.querySelector('.ab-timeline')?.addEventListener('change',()=>show(atAudio()||ch));
    reader.addEventListener('reading-jump',e=>{const n=atNode(e.detail);if(n)show(n)});
    // A reading checkpoint is a visible word and its offset in the viewport,
    // not an audio seek. Its parent block locates an unloaded book part.
    let placeTimer,restoring=false;
    function storePlace(){
      win.clearTimeout(placeTimer);
      if(!here()||!reading()||restoring||d.querySelector('dialog:modal,#drawer.open'))return;
      const x=Math.round(win.innerWidth/2);
      let block,word;
      for(let y=80;y<win.innerHeight*.6;y+=12){
        const node=d.elementFromPoint(x,y);
        if(!node||!reader.contains(node))continue;
        block=node.closest('[id^="block-"],[id^="section-"],.reader-paragraph[id],.source-block[id],.reader-heading[id]');
        if(!block?.id)continue;
        word=node.closest('[data-w],[data-word],.reader-word')||
          Array.from(block.querySelectorAll('[data-w],[data-word],.reader-word')).find(el=>el.getBoundingClientRect().bottom>=y);
        break;
      }
      if(!block?.id&&win.scrollY>1)return;
      const pos=win.scrollY<2?{start:true}:{
        block:block.id,word:word?.dataset.w??word?.dataset.word,wordId:word?.id||undefined,
        top:Math.round((word||block).getBoundingClientRect().top),ch:visible()
      };
      try{localStorage.setItem(placeKey(slug),JSON.stringify(pos))}catch{}
    }
    async function restorePlace(pos=oldPlace(placeKey(slug))){
      if(!pos)return;
      restoring=true;
      const stop=()=>{restoring=false};
      const scope=new win.AbortController();
      for(const kind of ['wheel','touchstart','pointerdown','keydown','play'])
        win.addEventListener(kind,stop,{capture:true,passive:true,signal:scope.signal});
      try{
        const part=pos.block&&win.partForBlock?.(pos.block);
        if(part)await win.mount(part);
        await new Promise(resolve=>win.requestAnimationFrame(()=>win.requestAnimationFrame(resolve)));
        if(!restoring||!here()||!reading())return;
        if(pos.start){win.scrollTo({top:0,behavior:'instant'});show(visible()||1);return}
        const block=d.getElementById(pos.block);
        if(!block||!reader.contains(block))return;
        const word=pos.wordId?d.getElementById(pos.wordId):pos.word!==undefined?
          block.querySelector('[data-w="'+CSS.escape(pos.word)+'"],[data-word="'+CSS.escape(pos.word)+'"]'):null;
        const node=word&&block.contains(word)?word:block;
        const top=Math.min(win.innerHeight*.45,Math.max(-node.offsetHeight+1,pos.top||0));
        land(win,reader,()=>node,null,top);
        show(atNode(node)||visible()||ch);
        return true;
      }catch{/* Keep the last good checkpoint if its packet is offline. */}
      finally{scope.abort();restoring=false}
    }
    if(audio){
      win.addEventListener('scroll',()=>{
        if(!reading()||restoring)return;
        win.clearTimeout(placeTimer);
        placeTimer=win.setTimeout(storePlace,280);
      },{passive:true});
      for(const ev of ['ab:before-mode','ab:unmount'])d.addEventListener(ev,storePlace);
      d.addEventListener('visibilitychange',()=>{if(d.hidden)storePlace()});
      win.addEventListener('pagehide',storePlace);
    }
    for(const type of ['pointerdown','wheel','touchmove','keydown'])
      win.addEventListener(type,()=>{lastIntent=win.performance.now()},{passive:true});
    win.addEventListener('scroll',()=>{
      if(win.performance.now()-lastIntent>1200)return;
      win.clearTimeout(scrollTimer);
      scrollTimer=win.setTimeout(()=>{
        if(!here()||quote||(audio&&!audio.paused))return;
        const n=visible();
        if(n&&n!==ch)show(n);
      },180);
    },{passive:true});
    function selection(){
      const s=win.getSelection();
      if(!s?.rangeCount||s.isCollapsed)return;
      const range=s.getRangeAt(0);
      if(!reader.contains(range.commonAncestorContainer))return;
      // A selection at a word boundary can start on its parent paragraph,
      // which may also contain an earlier inline chapter marker.
      const first=range.startContainer.childNodes[range.startOffset]||range.startContainer;
      const n=atNode(first);if(!n)return;
      const key=encode(d,heading(n),range);
      if(key)return {n,key,text:s.toString().trim()};
    }
    d.addEventListener('selectionchange',()=>{
      win.cancelAnimationFrame(selectionFrame);
      selectionFrame=win.requestAnimationFrame(()=>{
        if(!here())return;
        const selected=selection();
        d.getElementById('ab-share').classList.toggle('has-quote',!!selected);
        if(selected){paint?.delete('shared-quote');show(selected.n,selected.key)}
      });
    });
    // Focusing the address bar to copy the link must not clear the selection.
    d.addEventListener('click',e=>{
      if(!quote)return;
      if(e.target.closest('.ab-primary,#seek,.ab-timeline,#chapter-list,#schedule-dialog,#return-audio:not([data-reattach]),#narration-return'))show(atAudio()||ch);
      else if(win.getSelection()?.isCollapsed&&e.target.closest('#reader'))show(visible()||ch);
    });
    function spokenAt(t){
      if(!api)return win.findWord?.(t);
      // The legacy API's initial timedEntries array can predate lazy chapter
      // loading. Use the mounted chapter, even in independent text mode.
      return Array.from(heading(spot.ch).querySelectorAll('.synced-word[data-t]'))
        .findLast(word=>Number(word.dataset.t)<=t);
    }
    function destination(selected){
      const url=new URL(location.pathname,location.origin);
      url.searchParams.set('book',linkId(slug));
      const target=(kind,label,n,key,offset)=>{
        url.hash=fragment(n,key,offset);
        return {kind,label,href:url.href};
      };
      if(selected){
        const chars=Array.from(selected.text.replace(/\s+/g,' '));
        const sample=chars.slice(0,52).join('').trimEnd()+(chars.length>52?'\u2026':'');
        return target('Quote','\u201c'+sample+'\u201d',selected.n,selected.key);
      }
      const n=atAudio(),row=rows[n-1],t=time();
      if(audio&&!reading()&&row&&Number.isFinite(t)&&!audio.ended){
        const offset=Math.max(0,t-row[1]);
        const word=api?api.currentNarrationWord():win.findWord?.(t);
        const r=word?.getBoundingClientRect();
        const bottom=d.querySelector('.transport,.player-dock')?.getBoundingClientRect().top??win.innerHeight;
        const y=r&&(r.top+r.bottom)/2;
        // A chapter landing isn't a listening position. If the narration is
        // off screen, share the passage being browsed rather than the playhead.
        if((offset>=.1||!audio.paused)&&r?.height&&y>=0&&y<bottom&&atNode(word)===n){
          const elapsed=d.querySelector('.ab-elapsed')?.textContent||stamp(offset);
          return target('Timestamp',elapsed+' in '+row[0],n,null,offset);
        }
      }
      const chapter=visible();
      if(chapter&&(chapter!==1||win.scrollY>2||spot?.ch===1))
        return target('Chapter',rows[chapter-1][0],chapter);
      return target('Book',book.title);
    }
    bindShare(d,book,selection,destination);
    function installReturn(){
      if(history.state?.returnTo!==prior&&(prior||history.state?.returnTo))
        history.replaceState({...history.state,returnTo:prior},'',location.href);
      if(!prior)return;
      const bar=d.createElement('div'),back=d.createElement('button'),close=d.createElement('button');
      bar.className='ab-return-place';
      toolButton(back,'Back to my place','M9 14 4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11');
      toolButton(close,'Dismiss return to my place','M18 6 6 18 M6 6l12 12');
      bar.append(back,close);d.body.append(bar);
      const dock=d.querySelector('.transport,.player-dock');
      const size=()=>bar.style.setProperty('--ab-dock-height',(dock?.offsetHeight||0)+'px');
      const observer=new win.ResizeObserver(size);
      if(dock)observer.observe(dock);
      size();
      function remove(){observer.disconnect();bar.remove()}
      function dismiss(){
        if(!here())return;
        history.replaceState({...history.state,returnTo:null},'',location.href);
        remove();
      }
      d.addEventListener('ab:unmount',remove,{once:true});
      close.onclick=dismiss;
      back.onclick=async()=>{
        back.disabled=close.disabled=true;
        try{
          if(prior.word!=null){
            reader.dispatchEvent(new win.CustomEvent('reading-restore',{detail:prior.word}));
            const word=reader.querySelector('[data-w="'+CSS.escape(String(prior.word))+'"]');
            if(!word)throw Error('Word not found');
            show(atNode(word)||1);
            land(win,reader,()=>word,null,prior.y||0);
          }else{
            if(reading()!==!!prior.place)d.querySelector('.ab-reading-mode')?.click();
            if(prior.packet&&prior.packet!==audio.dataset.week){
              await win.loadWeek(prior.packet,prior.time||0,{autoplay:false});
              if(!here())return;
            }
            if(prior.place){
              if(!await restorePlace(prior.place))throw Error('Reading position not available');
              storePlace();
            }else{
              const part=win.sliceAt?.(prior.time);
              if(part&&!part.rows)await win.mount(part);
              if(prior.packet&&win.showSection)await win.showSection(win.currentChapter(prior.time));
              if(!here())return;
              if(api)api.seekAudioTo(prior.time,false,false);
              else win.seek(prior.time);
              show(atAudio()||ch);
              d.dispatchEvent(new win.Event('ab:return'));
              if(!(api?api.currentNarrationWord():win.findWord(prior.time)))
                heading(ch)?.scrollIntoView({behavior:'instant'});
            }
          }
          dismiss();
        }catch{
          back.disabled=close.disabled=false;
          toolButton(back,'Retry return to my place','M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5');
        }
      };
    }
    installReturn();
    if(!spot){show(ch);if(reading())restorePlace();return}
    const target=heading(ch);
    const [,start,packet,span]=rows[ch-1],next=rows[ch];
    const end=next&&next[2]===packet?next[1]:span||Number(d.getElementById('seek')?.max);
    const moment=start+spot.offset;
    const timed=audio&&!quote&&Number.isFinite(moment)&&moment<end;
    if(api&&!quote&&!reading())api.seekAudioTo(timed?moment:start,false,false);
    else if(timed&&!reading())win.seek(moment);
    show(ch,quote,false,timed?spot.offset:null);
    // Defer to the next paint after the native reader restores its scroll.
    win.requestAnimationFrame(()=>win.requestAnimationFrame(()=>{
      if(!here()||ch!==spot.ch)return;
      const range=quote&&decode(d,reader,target,quote);
      if(quote&&!range){show(ch,null,false);failQuote()}
      if(range){
        if(paint&&win.Highlight)paint.set('shared-quote',new win.Highlight(range));
        else{
          const selection=win.getSelection();selection.removeAllRanges();selection.addRange(range);
        }
        api?.setUserDetached(true);
      }
      const word=timed&&spokenAt(moment);
      land(win,reader,()=>word||target,range);
    }));
  }
  return {read,frameHash,mount,textMode,setTextMode,remember,linkId,shelfId,bindShare};
})();
