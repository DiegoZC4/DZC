// A chapter list, not a transcript. The continuous reader owns the entire
// transport, including seeking, restoration and its verified offline window.
'use strict';
(() => {
  const {attach}=window.BookWindow;
  window.BookWindow.attach=options=>{
    const {catalog,audio}=options, tracks=catalog.weeks;
    window.sliceAt=t=>tracks.findLast(s=>s.offsetMs/1000<=t)||tracks[0];
    window.readPacket=async s=>{
      const h=document.createElement('h2'),play=document.createElement('button');
      const time=document.createElement('small'),link=document.createElement('a');
      h.id=s.chapters[0].id;
      play.type='button';play.dataset.track=s.id;
      play.textContent=s.chapters[0].label;
      play.setAttribute('aria-label','Play '+play.textContent);
      time.textContent=duration(s.duration);
      link.href=s.source;link.rel='noopener noreferrer';link.target='_blank';
      link.textContent='Read';link.setAttribute('aria-label','Read '+play.textContent+' on Daystar Eld’s site');
      h.append(play,time,link);
      return {id:s.id,html:h.outerHTML,timings:[],references:[],referenceOccurrences:[]};
    };
    let current;
    function mark(force=false){
      const s=sliceAt(bookTime());
      if(!force&&current===s)return;
      current?.region.removeAttribute('aria-current');
      current=s;
      s.region.setAttribute('aria-current','true');
      if(navigator.mediaSession?.metadata){
        navigator.mediaSession.metadata.title=s.chapters[0].label;
        navigator.mediaSession.metadata.album=catalog.title;
      }
      if(document.hidden||!attached)return;
      const box=s.region.getBoundingClientRect();
      if(box.top<52||box.bottom>readingBottom())scrollToNode(s.region,'instant');
    }
    for(const event of ['loadedmetadata','seeking','timeupdate','playing'])
      audio.addEventListener(event,()=>mark(event==='playing'||event==='loadedmetadata'));
    document.addEventListener('visibilitychange',()=>{if(!audio.paused)mark(true)});
    $('reader').addEventListener('click',event=>{
      const btn=event.target.closest('[data-track]');
      if(!btn)return;
      const s=tracks.find(x=>x.id===btn.dataset.track);
      attached=true;
      if(s===current&&!audio.paused)audio.pause();
      else{
        if(s!==current||audio.ended)seek(s.offsetMs/1000);
        audio.play().catch(displayPlaybackError);
      }
    });
    return attach(options);
  };
})();
