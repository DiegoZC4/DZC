'use strict';
// Share chapter-relative text positions, never the selected prose, playback
// checkpoint, annotation, or a device's offline preferences.
const bookSpots=(()=>{
  function read(rows){
    const hash=new URLSearchParams(location.hash.slice(1));
    const ch=Number(hash.get('ch')),quote=hash.get('q');
    if(!Number.isInteger(ch)||ch<1||ch>rows.length)return null;
    // A copied URL starts at its chapter. A reload of our own moving chapter
    // indicator must let the edition restore its more precise checkpoint.
    if(!quote&&history.state?.resumeHere===location.href)return null;
    return {ch,quote};
  }
  function write(slug,ch,quote,resume){
    const url=new URL(location.href);
    url.searchParams.set('book',slug);
    url.hash=ch?'ch='+ch+(quote?'&q='+quote:''):'';
    const resumeHere=resume&&!quote?url.href:null;
    if(url.href!==location.href||history.state?.resumeHere!==resumeHere)
      history.replaceState({...history.state,resumeHere},'',url);
  }
  function frameHash(slug,rows,spot){
    if(!spot)return '';
    const [,start,packet]=rows[spot.ch-1];
    if(packet)return '#'+packet+(spot.quote?'':'@'+start);
    return spot.quote||['antimemetics','three-worlds-collide'].includes(slug)?'':'#section-'+spot.ch;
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
  // Continuous readers reserve estimated heights for unloaded chapters.
  // Correct the initial jump as neighboring sections replace their estimates,
  // but never pull someone back after they start reading or listening.
  function land(win,reader,target,range){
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
      const dy=y-(range?win.innerHeight*.3:60);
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
  function mount(d,slug,rows,spot,failQuote){
    const win=d.defaultView,api=win.readerApi,reader=d.getElementById('reader'),audio=d.querySelector('audio');
    const here=()=>win.frameElement?.isConnected;
    const heading=i=>d.getElementById((api?'c':'section-')+i);
    // The continuous reader also swaps estimated heights after a Contents
    // jump. Its native handler owns the actual seek and chapter load.
    if(reader.querySelector('.book-part')){
      const list=d.getElementById('chapter-list');
      list?.addEventListener('click',e=>{
        const index=Array.from(list.querySelectorAll('button')).indexOf(e.target.closest('button'));
        if(index>=0&&rows[index])win.requestAnimationFrame(()=>land(win,reader,()=>heading(index+1)));
      });
    }
    const time=()=>api?api.globalCurrentTime():win.bookTime?.()??win.playbackPosition?.()??audio?.currentTime;
    function atAudio(){
      if(!audio)return 0;
      const t=time();
      const n=rows.findLastIndex(([,at,packet],i)=>at<=t+.01&&(!packet||heading(i+1)));
      return n+1;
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
    const show=(n,q=null,resume=true)=>{
      if(!here())return;
      ch=n;quote=q;
      if(!quote)paint?.delete('shared-quote');
      write(slug,ch,quote,resume);
    };
    function follow(){
      const n=atAudio();
      if(n&&!quote)show(n);
    }
    // Navigation initiated by the reader, including its existing chapter menu.
    audio?.addEventListener('timeupdate',()=>{if(!audio.paused&&!quote&&ch!==atAudio())follow()});
    audio?.addEventListener('play',()=>{if(quote)show(atAudio()||ch);else follow()});
    audio?.addEventListener('seeked',()=>{if(!quote&&ch!==atAudio())follow()});
    d.querySelector('.ab-timeline')?.addEventListener('change',()=>show(atAudio()||ch));
    reader.addEventListener('reading-jump',e=>{const n=atNode(e.detail);if(n)show(n)});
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
    d.addEventListener('selectionchange',()=>{
      win.cancelAnimationFrame(selectionFrame);
      selectionFrame=win.requestAnimationFrame(()=>{
        const s=win.getSelection();
        if(!here()||!s?.rangeCount||s.isCollapsed)return;
        const range=s.getRangeAt(0);
        if(!reader.contains(range.commonAncestorContainer))return;
        const n=atNode(range.startContainer);if(!n)return;
        const key=encode(d,heading(n),range);
        if(key){paint?.delete('shared-quote');show(n,key)}
      });
    });
    // Focusing the address bar to copy the link must not clear the selection.
    d.addEventListener('click',e=>{
      if(!quote)return;
      if(e.target.closest('.ab-primary,#seek,.ab-timeline,#chapter-list,#schedule-dialog,#return-audio,#narration-return'))show(atAudio()||ch);
      else if(win.getSelection()?.isCollapsed&&e.target.closest('#reader'))show(visible()||ch);
    });
    if(!spot){show(ch);return}
    const target=heading(ch);
    if(api&&!quote)api.seekAudioTo(rows[ch-1][1],false,false);
    show(ch,quote,false);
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
      land(win,reader,()=>target,range);
    }));
  }
  return {read,frameHash,mount};
})();
