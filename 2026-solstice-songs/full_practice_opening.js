/* A private three-second cue. No mixer, microphone, band sync or chart transport. */
(() => {
 'use strict';
 const path=id=>'band-set/openings/'+id+'.json';
 function attach(button,read,embedded={}){
  const audio=new Audio(),saved=new Map(Object.entries(embedded));
  audio.preload='auto';audio.setAttribute('playsinline','');
  let id=null,generation=0,blocked=false,state='',title='';
  const paint=()=>{
   button.hidden=!id;button.disabled=blocked||state==='loading';
   const label=state==='playing'?'Stop cue':state==='error'?'Retry cue':state==='loading'?'Loading cue':'Hear 3s';
   button.querySelector('span').textContent=label;
   button.setAttribute('aria-label',label+' · '+title);
   button.title=state==='error'?'Cue unavailable. Tap to retry.':label+' · '+title+' · rehearsal key and tempo';
   button.dataset.playing=String(state==='playing');
  };
  async function get(song){
   if(saved.has(song))return saved.get(song);
   if(!/^[a-z0-9-]+$/.test(song)||!read)throw Error('Cue unavailable');
   const pending=(async()=>{
    const res=await read(path(song),{cache:'no-cache',signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error('Cue unavailable');
    const cue=await res.json();
    if(cue.seconds!==3||typeof cue.audio!=='string'||cue.audio.length<1000||cue.audio.length>54000)
     throw Error('Invalid cue');
    return cue.audio;
   })();
   saved.set(song,pending);
   try{return await pending;}catch(e){saved.delete(song);throw e;}
  }
  function stop(){audio.pause();if(state==='playing'){state='ready';paint();}}
  async function select(song,name){
   if(song===id&&state!=='error'){paint();return;}
   const seq=++generation;stop();id=song;title=name||'';
   audio.removeAttribute('src');audio.load();state='loading';paint();
   if(!id)return;
   try{
    const clip=await get(id);if(seq!==generation)return;
    audio.src='data:audio/mpeg;base64,'+clip;audio.load();state='ready';
   }catch{if(seq!==generation)return;state='error';}
   paint();
  }
  audio.addEventListener('ended',()=>{if(state==='playing'){state='ready';paint();}});
  audio.addEventListener('error',()=>{if(audio.error&&audio.hasAttribute('src')&&id){state='error';saved.delete(id);paint();}});
  button.onclick=async()=>{
   if(blocked||!id)return;
   if(state==='error'){await select(id,title);if(state!=='ready')return;}
   if(state==='playing'){stop();return;}
   if(state!=='ready')return;
   const seq=generation;audio.currentTime=0;state='playing';paint();
   try{await audio.play();}catch(e){if(seq===generation&&state==='playing'){state=e.name==='AbortError'?'ready':'error';paint();}}
  };
  window.addEventListener('pagehide',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  return {select,stop,get,block(on){if(on===blocked)return;blocked=on;if(on)stop();paint();}};
 }
 globalThis.SolsticeOpening={attach};
})();
