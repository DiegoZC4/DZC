/* The original 3WC reader owns playback and its word clock; BookWindow supplies only the reserve. */
(() => {
  'use strict';
  const api=window.readerApi, audio=api?.audio, status=document.getElementById('window-status');
  if(!audio||!status)return;
  const original=audio.getAttribute('src');let store;
  function source(t,playing,initial=false){
    const r=audio.playbackRate;
    audio.addEventListener('loadedmetadata',()=>{
      if(!initial||t>0)api.seekAudioTo(t,false,false);
      audio.playbackRate=r;
      if(playing)audio.play().catch(()=>{});
    },{once:true});
    if(store.enabled()){store.open(t);store.refresh()}
    else{store.close();audio.src=original;audio.load()}
  }
  (async()=>{
    const res=await fetch('./book.json');if(!res.ok)throw Error('Offline catalog unavailable');
    const catalog=await res.json();
    store=await window.BookWindow.attach({root:document.documentElement,catalog,audio,position:api.globalCurrentTime,
      rate:()=>audio.playbackRate,switchMedia:source,tell:m=>{status.textContent=m}});
    if(store?.enabled()){
      let t=api.globalCurrentTime();
      if(!t&&!audio.readyState){try{t=Number(localStorage.getItem('threeWorlds.audio.v1-position')||localStorage.getItem('threeWorlds.audio.position'))||0}catch{}}
      source(t,false,true);
    }
    audio.addEventListener('seeked',()=>{if(store?.enabled())store.moved(api.globalCurrentTime())});
  })().catch(()=>{status.textContent='Offline reserve unavailable. Streaming is still available.'});
})();
