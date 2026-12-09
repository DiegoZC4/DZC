/* A phone listens to its current mix as ordinary stereo media. A locked
   browser doesn't have to keep scheduling stems or processing pitch shifts. */
(function(root){'use strict';
function limiter(ctx){
 const n=ctx.createDynamicsCompressor();n.threshold.value=-1;n.knee.value=0;n.ratio.value=20;n.attack.value=.003;n.release.value=.1;return n;
}
function header(rate,channels,size){
 const header=new ArrayBuffer(44),v=new DataView(header);
 const tag=(i,s)=>[...s].forEach((c,j)=>v.setUint8(i+j,c.charCodeAt(0)));
 tag(0,'RIFF');v.setUint32(4,36+size,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);
 v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);
 v.setUint16(32,channels*2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,size,true);
 return header;
}
function wave(buffer,copies=1){
 const channels=buffer.numberOfChannels,rate=buffer.sampleRate,n=buffer.length,size=n*channels*2*copies;
 const parts=[],planes=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
 for(let from=0;from<n;from+=32768){
  const count=Math.min(32768,n-from),pcm=new Int16Array(count*channels);
  for(let i=0;i<count;i++)for(let c=0;c<channels;c++){
   const s=Math.max(-1,Math.min(1,planes[c][from+i]));pcm[i*channels+c]=Math.round(s*(s<0?32768:32767));
  }
  parts.push(pcm);
 }
 const audio=new Blob(parts);return new Blob([header(rate,channels,size),...Array(copies).fill(audio)],{type:'audio/wav'});
}
// A count-in is part of the first media file, not a timer that must fire on a locked phone.
function countTones(ctx,out,plan,level){
 for(const {seconds:at,label} of plan.beats){
  const o=ctx.createOscillator(),g=ctx.createGain();o.type='triangle';o.frequency.value=label===1?1320:880;
  g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(.16,at+.003);
  g.gain.exponentialRampToValueAtTime(.0001,at+.045);
  const gain=ctx.createGain();gain.gain.value=2*level;o.connect(g).connect(gain).connect(out);o.start(at);o.stop(at+.05);
 }
}
async function render(p,signal){
 const start=Math.max(0,p.from),at=(start-p.from)/p.rate,music=p.end>start;
 if(music&&!p.premix&&p.stream&&!p.stream.complete)await p.stream.wait(p.end,signal);
 signal.throwIfAborted();
 const hz=p.buffers[0]?.sampleRate??24000,frames=(p.end-p.from)/p.rate*hz;
 // A full source clock converted through seconds can land one ULP above its integer frame.
 const ctx=new OfflineAudioContext(2,Math.max(1,Math.ceil(frames-Number.EPSILON*frames)),hz);
 const out=limiter(ctx);out.connect(ctx.destination);
 const deck=new MeleteFullPracticeAudio.Deck(ctx,out),click=new MeleteFullPracticeClick.Click(ctx,out);
 const lanes=new MeleteFullPracticeTracks.Mixer(ctx,out,p.wav,e=>{throw e;});
 try{
  const use=music&&!p.premix?p.mix.map((m,i)=>m.on&&m.level>0?i:-1).filter(i=>i>=0):[];
  deck.setBuffers(use.map(i=>p.buffers[i]),use.map(i=>p.ids[i]),p.concertIds);
  if(use.length)await deck.prepare(p.rate,p.shift,false,p.tuning,p.tuningUntil);
  if(music&&p.click){click.grid=p.grid;click.times=p.times;await click.prepare();}
  if(music&&p.lanes.length)await lanes.prepare(p.lanes,{version:p.version,rate:p.rate,shift:p.laneShift,end:p.end,loop:false,loopStart:0});
  signal.throwIfAborted();
  if(music&&p.premix){const n=ctx.createBufferSource();n.buffer=p.premix;n.connect(out);n.start(at,start/p.rate);}
  if(use.length)await deck.start(at,start,p.end,use.map(i=>p.mix[i]),false,0,p.edges);
  if(music&&p.click){click.mix(true,p.click);click.start(at,start,p.end,p.rate,false);}
  if(music&&p.lanes.length)await lanes.start(at,start,p.lanes);
  if(p.count)countTones(ctx,out,p.count,p.countLevel);
  const result=await ctx.startRendering();signal.throwIfAborted();
  // Android treats short files like notification sounds, even when looped.
  return wave(result,p.loop?Math.max(1,Math.ceil(6/result.duration)):1);
 }finally{deck.clear();click.stop();lanes.clear();out.disconnect();}
}
function presetUrl(row,p){
 if(!row||row.arrangement||!p.band||row.id!==p.band.id||row.ref!==p.band.ref||row.shift!==p.band.shift||row.tempo!==p.rate||
    Math.abs(row.frames/row.rate*p.rate-p.band.end)>.002||!Number.isSafeInteger(row.frames)||row.frames<1||row.rate!==24000||
    !/^[a-f0-9]{64}$/.test(row.sha256)||row.file!==row.id+'-'+row.sha256.slice(0,16)+'.mp3')return null;
 return 'band-set/'+row.file;
}
// Identifies the actual beat positions and accents, not just a tempo estimate.
function pulseStamp(grid,rate){
 let h=2166136261;
 grid.times.forEach((t,i)=>{h=Math.imul(h^(2*Math.round(t*rate)+(grid.accents[i]?1:0)),16777619);});
 return grid.times.length+':'+(h>>>0).toString(16);
}
function openingFile(row,p,pos,plan,level){
 const lead=!!plan?.beats.length,b=p.band;
 if(!b||row?.version!==1||row.id!==b.id||row.ref!==b.ref||row.source!==p.version||
    row.shift!==b.shift||p.rate!==1||row.rate!==24000||!Number.isSafeInteger(row.frames)||
    Math.abs(row.frames/row.rate-p.end)>.002||p.end!==b.end||p.from!==0||p.loop||
    !Number.isFinite(row.from)||row.from>=0||row.from< -16)return null;
 if(lead&&(pos!==0||Math.abs(plan.from-row.from)>.001||level!==row.level||!Array.isArray(row.beats)||
    plan.beats.length!==row.beats.length||!plan.beats.every((b,i)=>Math.abs(b.seconds-row.beats[i])<.001)))return null;
 if(p.click&&(p.click!==row.level||!p.grid?.aligned||pulseStamp(p.grid,row.rate)!==row.pulse))return null;
 const variant=p.click?'click':'plain',name=row.files?.[variant];
 if(!/^(click|plain)-[a-f0-9]{16}\.mp3$/.test(name)||!name.startsWith(variant+'-'))return null;
 return {url:'listen-mixes/'+b.id+'/'+name,key:p.key,from:row.from,end:p.end,rate:1,intro:lead,plan,target:pos,nativeStream:true};
}
class Output{
 constructor({pause,end}){
  Object.assign(this,{pause,end});this.audio=new Audio();this.serial=0;
  this.audio.setAttribute('playsinline','');this.audio.preload='auto';
  this.audio.onpause=()=>{if(this.file&&this.audio.paused&&!this.audio.ended&&!this.switching)this.pause();};
  this.audio.onended=()=>{
   if(!this.active||!this.file||!this.audio.ended||this.audio.loop)return;
   const next=this.file.repeat;
   if(next){void this.playFile(next,true,next.from).catch(()=>this.end());}else this.end();
  };
 }
 async buffered(p,pos,plan,countLevel,signal,preferProgressive=()=>false){
  const lead=!!plan?.beats.length;
  if(p.band?.id==='the-circle'&&!p.loop&&(!lead||pos===0)){
   this.openingIndex??=fetch('listen-mixes/the-circle/index.json',{signal:AbortSignal.timeout(2500)}).then(r=>r.ok?r.json():null)
    .catch(()=>{this.openingIndex=null;return null;});
   const ready=openingFile(await this.openingIndex,p,pos,plan,countLevel);signal.throwIfAborted();
   if(ready&&!this.failedStreams?.has(ready.url))return ready;
  }
  let base=this.cache?.key===p.key?this.cache:null;
  if(!base||lead&&(!base.blob||!p.buffers.length&&plan.from>0)){
   let url=null;
   if(p.band){
    this.index??=fetch('band-set/index.json',{signal:AbortSignal.timeout(5000)}).then(async r=>{
    if(!r.ok)throw Error('No listening set');const set=await r.json();
    if(set.version!==1||!Array.isArray(set.songs))throw Error('Invalid listening set');return set.songs;
    }).catch(()=>{this.index=null;return [];});
    url=presetUrl((await this.index).find(r=>r.id===p.band.id),p);signal.throwIfAborted();
   }
   const whole=url&&!p.click&&p.from===0&&Math.abs(p.end-p.band.end)<.002;
   if(whole&&!lead){base={url};}
   else{
    // Foreground practice can play the first decoded blocks, including local takes and click.
    // Keep the native, self-contained render for a locked screen where JS may be suspended.
    if(preferProgressive())throw Object.assign(Error('Use progressive mixer'),{code:'STREAM_STEMS'});
    if(url){
     try{
      const r=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
      if(!r.ok)throw Error('No stereo mix');
      const b=await this.ctx.decodeAudioData(await r.arrayBuffer());
      if(Math.abs(b.duration*p.rate-p.band.end)<.15)p={...p,premix:b};
     }catch{signal.throwIfAborted();} // The individual stems are an independent source.
    }
    signal.throwIfAborted();
    if(!p.buffers.length&&!p.premix)throw Object.assign(Error('This mix needs individual stems'),{code:'NEED_STEMS'});
    const blob=await render(p,signal);signal.throwIfAborted();
    base={url:URL.createObjectURL(blob),blob};
   }
   if(this.cache?.blob)URL.revokeObjectURL(this.cache.url);
   this.cache=Object.assign(base,{key:p.key,from:p.from,end:p.end,rate:p.rate});
  }
  if(!lead)return base;
  const hz=p.buffers[0]?.sampleRate??24000;
  const cue=await render({...p,from:plan.from,end:pos,loop:false,click:0,count:plan,countLevel},signal);
  signal.throwIfAborted();
  const byte=t=>44+4*Math.round((t-base.from)*hz/p.rate);
  const body=base.blob.slice(byte(pos),byte(p.end)),prefix=cue.slice(44);
  const first=new Blob([header(hz,2,prefix.size+body.size),prefix,body],{type:'audio/wav'});
  const file={...base,from:plan.from,url:URL.createObjectURL(first),intro:true,repeat:p.loop?base:null,target:pos,plan};
  return file;
 }
 async playFile(file,loop,pos){
  const seq=++this.serial;this.switching=true;this.active=true;
  const old=this.file;this.file=file;
  try{
   this.audio.srcObject=null;this.audio.src=file.url;this.audio.loop=loop&&!file.intro;this.audio.muted=false;
   this.audio.currentTime=Math.max(0,(pos-file.from)/file.rate);
   await this.audio.play();
   return seq===this.serial;
  }catch(e){
   if(file.nativeStream&&seq===this.serial&&e.name!=='NotAllowedError'&&e.name!=='AbortError'){
    (this.failedStreams??=new Set()).add(file.url);
    throw Object.assign(Error('Use the individual stems'),{code:'RETRY_LISTEN'});
   }
   throw e;
  }finally{if(old?.intro&&!old.nativeStream)URL.revokeObjectURL(old.url);if(seq===this.serial)this.switching=false;}
 }
 arm(ctx){
  if(this.active)return;
  this.active=true;this.ctx=ctx;
  try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
  // Unlock the same native element during the tap, even if decoding a custom mix takes longer.
  this.primer??=URL.createObjectURL(new Blob([header(24000,1,2400),new Uint8Array(2400)],{type:'audio/wav'}));
  this.audio.src=this.primer;void this.audio.play().catch(()=>{});
 }
 position(){
  if(!this.file)return null;
  const {from,end,rate}=this.file,elapsed=this.audio.currentTime*rate;
  return Math.max(0,this.audio.loop?from+elapsed%(end-from):Math.min(end,from+elapsed));
 }
 stop(){
  if(!this.active)return;
  ++this.serial;this.active=false;this.switching=false;if(this.file?.intro&&!this.file.nativeStream)URL.revokeObjectURL(this.file.url);this.file=null;
  this.audio.pause();this.audio.removeAttribute('src');this.audio.load();this.audio.loop=false;
  try{if(navigator.audioSession?.type==='playback')navigator.audioSession.type='auto';}catch{}
 }
 invalidate(){if(this.cache?.url.startsWith('blob:'))URL.revokeObjectURL(this.cache.url);this.cache=null;}
}
root.MeleteFullPracticeListen={Output,limiter,render,wave,presetUrl,openingFile,pulseStamp};
})(globalThis);
