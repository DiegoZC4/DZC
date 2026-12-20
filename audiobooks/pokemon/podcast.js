// Source adapter for the shared continuous reader. Keep the reader's book
// clock and checkpoints absolute; only the native media element is file-local.
'use strict';
window.BookWindow={
  attach({catalog,audio}){
    codec='mp3';
    const tracks=catalog.weeks;
    // Compare in seconds on both sides, so a millisecond boundary can't
    // round down to the previous track when the chapter bar jumps to it.
    window.sliceAt=t=>tracks.findLast(s=>s.offsetMs/1000<=t)||tracks[0];
    const open=window.setAudio, jump=window.seek;
    let current=null;
    const offset=()=>current?.offsetMs/1000||0;
    window.podcastStream={
      end(){
        if(!current)return NaN;
        // Browser gapless trims can differ slightly from the MP3 frame count.
        const expected=current.duration;
        return offset()+(Math.abs(audio.duration-expected)<1.5?audio.duration:expected);
      }
    };
    window.mediaTime=t=>Math.max(0,t-offset());
    window.bookTime=()=>{
      if(pendingTime!==null)return pendingTime;
      if(!current)return 0;
      const max=current.duration-(current===tracks.at(-1)?0:.02);
      return offset()+Math.min(max,audio.currentTime||0);
    };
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
    function reveal(s){
      if(document.hidden||!attached||s!==current)return;
      const el=s.region,box=el.getBoundingClientRect();
      if(box.top<52||box.bottom>readingBottom())scrollToNode(el,'instant');
    }
    window.setAudio=(t=0)=>{
      const s=sliceAt(t);
      current?.region.removeAttribute('aria-current');
      current=s;
      s.region.setAttribute('aria-current','true');
      week.audio[codec].path=s.audio;
      open(t);
      if('mediaSession'in navigator&&navigator.mediaSession.metadata){
        navigator.mediaSession.metadata.title=s.chapters[0].label;
        navigator.mediaSession.metadata.album=catalog.title;
      }
      if(t>0)reveal(s);
    };
    window.seek=value=>{
      const t=Math.min(Math.max(0,Number(value)||0),catalog.duration);
      const changing=sliceAt(t)!==current;
      const playing=!audio.paused;
      if(changing)setAudio(t);
      jump(t);
      if(changing&&playing)audio.play().catch(displayPlaybackError);
    };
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
    // The shared transport captures spurious ended events before this
    // listener. Advance only after a real end, not on pause or disconnect.
    audio.addEventListener('ended',()=>{
      const next=tracks[tracks.indexOf(current)+1];
      if(!next||!audio.ended||Math.abs(bookTime()-window.podcastStream.end())>1.5)return;
      seek(next.offsetMs/1000);
      audio.play().catch(displayPlaybackError);
    });
    audio.addEventListener('playing',()=>{ $('status').textContent='';reveal(current); });
    document.addEventListener('visibilitychange',()=>{if(!audio.paused)reveal(current)});
    audio.addEventListener('error',()=>{
      $('status').textContent='Audio unavailable. Reconnect and press Play to retry.';
    });
    for(const [id,delta] of [['back',-15],['forward',15]]){
      $(id).addEventListener('click',e=>{
        e.stopImmediatePropagation();seek(bookTime()+delta);
      },true);
    }
    if('mediaSession'in navigator){
      for(const [name,sign] of [['seekbackward',-1],['seekforward',1]]){
        try{navigator.mediaSession.setActionHandler(name,e=>seek(bookTime()+sign*(e.seekOffset||15)))}catch{}
      }
    }
  }
};
window.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.target!==document.body||document.querySelector('dialog[open]')||
      !window.podcastStream||!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();e.stopImmediatePropagation();seek(bookTime()+(e.key==='ArrowLeft'?-15:15));
},true);
