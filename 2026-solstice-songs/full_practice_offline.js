/* The portable edition reads the same score assets as the web player, without a server. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id),files=$('offline-files')&&JSON.parse($('offline-files').textContent);
 const portable=!!files, original=portable?'<!doctype html>\n'+document.documentElement.outerHTML:null;
 const prefKey='melete-full-song-mix-v1-controls',filename='solstice-songbook.html';
 const localPath=p=>String(p).split(/[?#]/,1)[0],data=p=>files?.[localPath(p)];
 const features=JSON.parse($('practiceFeatures')?.textContent||'{}'),scripts=new Map(),urls=new Map();
 function url(p){const a=data(p);if(a?.[2])throw Error('Expected a synchronous songbook asset: '+p);return a?'data:'+a[0]+';base64,'+a[1]:p;}
 async function read(p,opts){
  if(!files)return fetch(p,opts);
  opts?.signal?.throwIfAborted();
  const a=data(p);if(!a)return new Response(null,{status:404});
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(a[1]):Uint8Array.from(atob(a[1]),c=>c.charCodeAt(0));
  const body=a[2]==='gz'?new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')):bytes;
  return new Response(body,{headers:{'Content-Type':a[0]}});
 }
 function assetUrl(p){
  if(portable&&!data(p))return Promise.reject(Error('Not in the offline songbook: '+localPath(p)));
  if(!data(p)?.[2])return Promise.resolve(url(p));
  if(!urls.has(p))urls.set(p,read(p).then(r=>r.blob()).then(b=>URL.createObjectURL(b)).catch(e=>{urls.delete(p);throw e;}));
  return urls.get(p);
 }
 function loadScript(p){
  if(!scripts.has(p))scripts.set(p,assetUrl(p).then(src=>new Promise((ok,no)=>{
   const s=document.createElement('script');s.onload=()=>ok();s.onerror=()=>{s.remove();no(Error('Could not load '+localPath(p)));};
   s.src=src;document.head.append(s);
  })).catch(e=>{scripts.delete(p);throw e;}));
  return scripts.get(p);
 }
 async function feature(name){for(const p of features[name])await loadScript(p);}
 let firstChart;
 function afterChart(){
  return firstChart??=new Promise(ok=>{
   let frame=0;
   const finish=()=>{clearTimeout(timer);observer.disconnect();cancelAnimationFrame(frame);ok();};
   const scan=()=>{frame=0;
    const marks=document.querySelectorAll('.singer-line,.lead-bar,.choir-cue,.tab-systems,.guitar-system,#melodyBody svg,#pianoNotation svg,#clapsBody img,#harmonyScore,#kronosBody:not([hidden])');
    if(Array.from(marks).some(e=>e.getClientRects().length&&e.clientHeight))finish();
   };
   const queue=()=>{if(!frame)frame=requestAnimationFrame(scan);};
   const observer=new MutationObserver(queue);observer.observe(document.body,{childList:true,subtree:true});
   // A missing score or a hidden tab must not strand playback or an installed tablet's update.
   const timer=setTimeout(finish,4500);queue();
  });
 }
 const afterPaint=()=>afterChart().then(()=>new Promise(ok=>{
  if(document.hidden)ok();else requestAnimationFrame(()=>requestAnimationFrame(ok));
 }));
 function writeHistory(method,state,unused,target){
  // file: and Android content: documents cannot rewrite their path or query.
  if(portable&&!/^https?:$/.test(location.protocol)){const u=new URL(location.href);u.hash=new URL(target,location.href).hash;target=u.href;}
  return history[method](state,unused,target);
 }
 function settings(src,meta){
  const ids=Object.keys(meta.records),layouts=MeleteReaderLayouts.capture(src,ids);
  const value=MeleteReaderLayouts.plan({},layouts,ids).prefs;
  for(const k of ['concertPitch','showRuntimes','melodyPitchbar','melodyHarmony'])if(typeof src[k]==='boolean')value[k]=src[k];
  for(const id of ids){
   const s=src.songs?.[id]||{},out=value.songs[id]||={};
   if(MeleteFullPracticeChart.validSongKey(s.songKey))out.songKey={base:s.songKey.base,offset:s.songKey.offset};
   for(const key of meta.records[id]){
    for(const [prop,valid] of [['shifts',x=>Number.isInteger(x)&&Math.abs(x)<=12],
     ['bandPitchApplied',x=>typeof x==='string'&&/^[A-G][b#]?m?:-?\d{1,2}:\d{1,2}$/.test(x)],
     ['guitarCapos',x=>x&&Number.isInteger(x.fret)&&x.fret>=0&&x.fret<=12&&Number.isInteger(x.atShift)&&Math.abs(x.atShift)<=12&&typeof x.keepShapes==='boolean']]){
     const v=s[prop]?.[key];if(valid(v))(out[prop]??={})[key]=prop==='guitarCapos'?{fret:v.fret,atShift:v.atShift,keepShapes:v.keepShapes}:v;
    }
   }
   if(typeof s.interlinearTab==='boolean')out.interlinearTab=s.interlinearTab;
   if(typeof s.concertPitch==='boolean'||s.concertPitch===null)out.concertPitch=s.concertPitch;
  }
  return value;
 }
 const cueKey=k=>'melete.band.entrances.v1:'+k;
 function copyCues(value,k,meta){
  const tag=meta.cues[k];if(!tag||value?.version!==1||value.recording!==k||value.sourceVersion!==tag||!Array.isArray(value.cues))return null;
  const cues=value.cues.filter(c=>Number.isInteger(c?.measure)&&Number.isFinite(c.beat)&&Array.isArray(c.parts)).map(c=>({
   measure:c.measure,beat:c.beat,parts:c.parts.filter(p=>['guitar','guitar-diego','guitar-mark','violin','piano','bass','drums'].includes(p))})).filter(c=>c.parts.length);
  return {version:1,recording:k,sourceVersion:tag,cues};
 }
 function snapshot(meta){
  const result={version:1,edition:meta.edition,cues:{}};
  try{
   result.prefs=settings(JSON.parse(localStorage.getItem(prefKey)||'{}'),meta);
   for(const [k,tag] of Object.entries(meta.cues)){
    const value=copyCues(JSON.parse(localStorage.getItem(cueKey(k+':'+tag))||'null'),k,meta);if(value)result.cues[k]=value;
   }
  }catch{}
  return result;
 }
 function seed(){
  if(!portable)return;
  try{
   const meta=JSON.parse($('offline-meta').textContent),state=JSON.parse($('offline-state').textContent);
   if(state?.version!==1||state.edition!==meta.edition)return;
   if(state.prefs&&localStorage.getItem(prefKey)===null)localStorage.setItem(prefKey,JSON.stringify(settings(state.prefs,meta)));
   for(const [k,tag] of Object.entries(meta.cues)){
    const key=cueKey(k+':'+tag),v=copyCues(state.cues?.[k],k,meta);
    if(v&&localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(v));
   }
  }catch{}
 }
 globalThis.SolsticeBook={portable,read,url,assetUrl,loadScript,feature,afterPaint,writeHistory,seed};
 if(portable&&$('nordButtonGuide')){
  const link=$('nordButtonGuide'),path=link.getAttribute('href');
  $('losingKeysPatch').addEventListener('toggle',async function(){
   if(this.open&&link.getAttribute('href')===path)link.href=await assetUrl(path);
  });
 }
 if($('offline-startup'))(async()=>{
  const css=document.querySelector('style[data-songbook-font]');
  if(css)css.textContent=css.textContent.replaceAll('local("songbook-Bravura")',()=>'url("'+url(css.dataset.songbookFont)+'")');
  for(const p of JSON.parse($('offline-startup').textContent))await loadScript(p);
 })().catch(e=>{const out=$('status');if(out)out.textContent='Could not open the offline songbook: '+e.message;});
 const manifest=document.querySelector('link[rel=manifest][data-songbook]');
 if(!portable&&!manifest)return;
 const tools=$('offlineTools'),status=$('offlineState'),save=$('saveBook'),install=$('installBook'),retry=$('retryOffline');
 tools.hidden=false;
 const marker=(id,text)=>'<script type="application/json" id="'+id+'">'+text+'<'+ '/script>';
 function contents(source,id){
  const open=marker(id,'').split('<'+'/script>')[0],i=source.indexOf(open),j=source.indexOf('<'+'/script>',i+open.length);
  if(i<0||j<0)throw Error('Incomplete songbook');return source.slice(i+open.length,j);
 }
 async function download(){
  let handle;
  if(globalThis.showSaveFilePicker)try{handle=await showSaveFilePicker({suggestedName:filename,types:[{description:'HTML songbook',accept:{'text/html':['.html']}}]});}
  catch(e){if(e.name==='AbortError')return;}
  save.disabled=true;
  try{
   const source=original||await fetch(filename).then(r=>{if(!r.ok)throw Error();return r.text();});
   const meta=JSON.parse(contents(source,'offline-meta')),prev=contents(source,'offline-state');
   const json=JSON.stringify(snapshot(meta)).replace(/[<\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
   const blob=new Blob([source.replace(marker('offline-state',prev),()=>marker('offline-state',json))],{type:'text/html;charset=utf-8'});
   if(handle){const writer=await handle.createWritable();await writer.write(blob);await writer.close();}
   else{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);}
  }catch{status.textContent='Download failed. Try again online.';}finally{save.disabled=false;}
 }
 save.onclick=download;
 if(portable){
  status.textContent='Offline songbook · no recordings';
  const live=document.createElement('a');live.textContent='Live player';live.className='play-set-link';
  const update=()=>{live.href='https://diegozc.com/2026-solstice-songs/'+location.search+location.hash;};
  update();live.onclick=update;tools.append(live);return;
 }
 let prompt=null;
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;install.hidden=false;});
 install.onclick=async()=>{const p=prompt;if(!p)return;install.hidden=true;prompt=null;await p.prompt();if((await p.userChoice).outcome==='accepted')void prepare(true);};
 window.addEventListener('appinstalled',()=>{install.hidden=true;prompt=null;void prepare(true);});
 const offlinePref='solstice-keep-songbook-offline';
 function offer(){retry.hidden=false;retry.textContent='Keep offline';status.textContent='';}
 let registering;
 async function prepare(explicit=false){
  if(explicit){try{localStorage.setItem(offlinePref,'1');}catch{}retry.hidden=true;}
  if(!navigator.serviceWorker){status.textContent='Download HTML for offline use';return;}
  const failed=()=>{status.textContent='Offline update incomplete';retry.textContent='Retry';retry.hidden=false;};
  try{
   registering??=navigator.serviceWorker.register('./solstice-sw.js',{scope:'./',updateViaCache:'none'}).catch(e=>{registering=null;throw e;});
   await registering;const r=await navigator.serviceWorker.ready;
   let enrolled=explicit||matchMedia('(display-mode: standalone)').matches;
   try{enrolled||=localStorage.getItem(offlinePref)==='1';}catch{}
   if(!enrolled&&globalThis.caches)enrolled=(await caches.keys()).some(k=>k.startsWith('solstice-charts:'+r.scope+':'));
   if(!enrolled)return;
   try{localStorage.setItem(offlinePref,'1');}catch{}
   status.textContent='Saving songbook for offline use…';retry.hidden=true;
   const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();failed();},90000);
   channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();if(!e.data)return failed();status.textContent='Ready offline · charts and parts';retry.hidden=true;};
   r.active.postMessage('ensure-songbook',[channel.port2]);
  }catch{if(explicit)failed();}
 }
 offer();retry.onclick=()=>void prepare(true);
 void afterPaint().then(()=>{if(window.requestIdleCallback)requestIdleCallback(()=>prepare(),{timeout:2200});else setTimeout(()=>prepare(),100);});
})();
