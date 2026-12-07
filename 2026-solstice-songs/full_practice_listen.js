/* A phone listens to its current mix as ordinary stereo media. A locked
   browser doesn't have to keep scheduling stems or processing pitch shifts. */
(function(root){'use strict';
function limiter(ctx){
 const n=ctx.createDynamicsCompressor();n.threshold.value=-1;n.knee.value=0;n.ratio.value=20;n.attack.value=.003;n.release.value=.1;return n;
}
function wave(buffer,copies=1){
 const channels=buffer.numberOfChannels,rate=buffer.sampleRate,n=buffer.length,size=n*channels*2*copies;
 const header=new ArrayBuffer(44),v=new DataView(header);
 const tag=(i,s)=>[...s].forEach((c,j)=>v.setUint8(i+j,c.charCodeAt(0)));
 tag(0,'RIFF');v.setUint32(4,36+size,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);
 v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);
 v.setUint16(32,channels*2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,size,true);
 const parts=[],planes=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
 for(let from=0;from<n;from+=32768){
  const count=Math.min(32768,n-from),pcm=new Int16Array(count*channels);
  for(let i=0;i<count;i++)for(let c=0;c<channels;c++){
   const s=Math.max(-1,Math.min(1,planes[c][from+i]));pcm[i*channels+c]=Math.round(s*(s<0?32768:32767));
  }
  parts.push(pcm);
 }
 const audio=new Blob(parts);return new Blob([header,...Array(copies).fill(audio)],{type:'audio/wav'});
}
async function render(p,signal){
 if(p.stream&&!p.stream.complete)await p.stream.wait(p.end,signal);
 signal.throwIfAborted();
 const hz=p.buffers[0].sampleRate,frames=(p.end-p.from)/p.rate*hz;
 // A full source clock converted through seconds can land one ULP above its integer frame.
 const ctx=new OfflineAudioContext(2,Math.max(1,Math.ceil(frames-Number.EPSILON*frames)),hz);
 const out=limiter(ctx);out.connect(ctx.destination);
 const deck=new MeleteFullPracticeAudio.Deck(ctx,out),click=new MeleteFullPracticeClick.Click(ctx,out);
 const lanes=new MeleteFullPracticeTracks.Mixer(ctx,out,p.wav,e=>{throw e;});
 try{
  const use=p.mix.map((m,i)=>m.on&&m.level>0?i:-1).filter(i=>i>=0);
  deck.setBuffers(use.map(i=>p.buffers[i]),use.map(i=>p.ids[i]),p.concertIds);
  if(use.length)await deck.prepare(p.rate,p.shift,false,p.tuning,p.tuningUntil);
  if(p.click){click.grid=p.grid;click.times=p.times;await click.prepare();}
  await lanes.prepare(p.lanes,{version:p.version,rate:p.rate,shift:p.laneShift,end:p.end,loop:false,loopStart:0});
  signal.throwIfAborted();
  if(use.length)await deck.start(0,p.from,p.end,use.map(i=>p.mix[i]),false,0,p.edges);
  if(p.click){click.mix(true,p.click);click.start(0,p.from,p.end,p.rate,false);}
  await lanes.start(0,p.from,p.lanes);
  const result=await ctx.startRendering();signal.throwIfAborted();
  // Android treats short files like notification sounds, even when looped.
  return wave(result,p.loop?Math.max(1,Math.ceil(6/result.duration)):1);
 }finally{deck.clear();click.stop();lanes.clear();out.disconnect();}
}
class Output{
 constructor({pause,end,point,snapshot,handed}){
  Object.assign(this,{pause,end,point,snapshot,handed});this.audio=new Audio();this.serial=0;
  this.audio.setAttribute('playsinline','');this.audio.preload='auto';
  this.audio.onpause=()=>{if(this.active&&(this.file||this.routed)&&this.audio.paused&&!this.audio.ended&&!this.switching)this.pause();};
  this.audio.onended=()=>{if(this.active&&this.file&&!this.audio.loop)this.end();};
 }
 arm(ctx,master){
  if(this.active)return;
  this.active=true;this.ctx=ctx;this.master=master;
  try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
  // Unlock this very element on Play, with the actual mix. Never request a mic.
  try{
   this.sink??=ctx.createMediaStreamDestination();
   this.audio.srcObject=this.sink.stream;this.audio.muted=!document.hidden;
   master.connect(this.sink);
   const live=++this.serial;
   this.audio.play().then(()=>{
    if(!this.active||this.serial!==live||this.file||this.audio.srcObject!==this.sink.stream)return;
    this.liveReady=true;this.visibility();
   }).catch(()=>{}); // Unsupported live output retains the original direct route.
  }catch{}
 }
 visibility(){
  if(!document.hidden){clearTimeout(this.timer);this.pending=false;this.job?.abort();}
  if(!this.liveReady||this.file||this.switching)return;
  if(document.hidden&&!this.routed){this.master.disconnect(this.ctx.destination);this.routed=true;this.audio.muted=false;}
  if(!document.hidden){this.audio.muted=true;this.direct();}
 }
 direct(){if(this.routed){this.master.connect(this.ctx.destination);this.routed=false;}}
 position(){
  if(!this.file)return null;
  const {from,end,rate}=this.file,elapsed=this.audio.currentTime*rate;
  return this.audio.loop?from+elapsed%(end-from):Math.min(end,from+elapsed);
 }
 queue(immediate=false){
  // The unlocked element is for background continuity. A visible mixer already has a running clock.
  clearTimeout(this.timer);if(!document.hidden||!this.active||this.file||this.switching)return;
  if(this.job){this.pending=true;return;}
  if(immediate)void this.prepare();else this.timer=setTimeout(()=>void this.prepare(),900);
 }
 async prepare(){
  if(!document.hidden||!this.active||this.file)return;
  const p=this.snapshot();if(!p)return;
  if(this.cache?.key!==p.key){
   if(this.job)return;
   const ctl=this.job=new AbortController();
   try{
    const blob=await render(p,ctl.signal);ctl.signal.throwIfAborted();
    if(this.cache)URL.revokeObjectURL(this.cache.url);
    this.cache={key:p.key,from:p.from,end:p.end,rate:p.rate,url:URL.createObjectURL(blob)};
   }catch(e){if(e.name!=='AbortError')console.warn('Solstice: native listening mix unavailable:',e.message);return;}
   finally{this.job=null;if(this.active&&this.pending){this.pending=false;this.queue(true);}}
  }
  if(document.hidden&&this.active&&!this.file){
   const now=this.snapshot();if(!now)return;
   if(now.key!==this.cache.key){this.queue();return;}
   await this.useFile(this.cache,now.loop);
  }
 }
 async useFile(file,loop,pos=this.point()){
  if(!document.hidden||this.switching||pos==null||pos<file.from||pos>=file.end)return false;
  const seq=++this.serial;this.switching=true;
  try{
   this.audio.srcObject=null;this.audio.src=file.url;this.audio.loop=loop;this.audio.muted=false;
   this.audio.currentTime=(pos-file.from)/file.rate;
   await this.audio.play();
   if(!this.active||seq!==this.serial)return;
   // A fader or Solo can change while the media decoder is opening the file.
   // The live deck still owns transport until this handoff commits.
   if(!document.hidden||this.snapshot()?.key!==file.key){
    this.stop();this.arm(this.ctx,this.master);this.queue(true);return false;
   }
   this.file=file;this.handed();this.direct();return true;
  }catch{
   if(this.active&&seq===this.serial)this.direct();return false;
  }finally{if(seq===this.serial)this.switching=false;}
 }
 resume(file,loop,pos){this.active=true;return this.useFile(file,loop,pos);}
 stop(){
  if(!this.active)return;
  ++this.serial;this.active=false;this.switching=false;this.file=null;this.pending=false;clearTimeout(this.timer);this.job?.abort();
  this.audio.pause();this.audio.srcObject=null;this.audio.removeAttribute('src');this.audio.load();this.audio.loop=false;this.direct();
  if(this.sink&&this.master)try{this.master.disconnect(this.sink);}catch{}
  this.liveReady=false;
  try{if(navigator.audioSession?.type==='playback')navigator.audioSession.type='auto';}catch{}
 }
 invalidate(){if(this.cache)URL.revokeObjectURL(this.cache.url);this.cache=null;}
}
root.MeleteFullPracticeListen={Output,limiter,render,wave};
})(globalThis);
