/* Recording-bound, unsnapped pitch. Zero is unvoiced, never a pitch or tie. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MeleteRecordingF0=api;
})(globalThis,function(){
 'use strict';
 const mod=n=>(n%12+12)%12;
 const scale=(data,shift)=>data.scale.map(d=>mod(data.tonic+shift+d));
 function decode(data,hash){
  if(!data||data.vocalSha256!==hash||data.kind!=='reference-f0'||data.version!==1||
     data.encoding!=='u16le-cents-zero-unvoiced'||!(data.hop>0&&data.seconds>0)||
     !Array.isArray(data.range)||data.range.length!==2||data.range[0]>=data.range[1])throw Error('Vocal contour does not match this recording.');
  const str=atob(data.frames),n=Math.ceil(data.seconds/data.hop);
  if(str.length!==2*n)throw Error('Incomplete vocal contour.');
  const frames=new Uint16Array(n);
  for(let i=0;i<n;i++)frames[i]=str.charCodeAt(i*2)|(str.charCodeAt(i*2+1)<<8);
  return frames;
 }
 function path(frames,hop,x,y,shift){
  let d='',prev=0;
  for(let i=0;i<frames.length;i++){
   const c=frames[i];if(c)d+=(prev&&Math.abs(prev-c)<450?'L':'M')+
    x(i*hop).toFixed(1)+' '+y(c/100+shift).toFixed(2);
   prev=c;
  }
  return d;
 }
 // Raw F0 is measured on unshifted stems. Use this same corrected contour for
 // drawing, the full-song baseline, and time-matched comparisons.
 function tunedReference(raw,hop,{correctionCents,untilSeconds}){
  if(!Number.isFinite(correctionCents)||Math.abs(correctionCents)>50||
     !(untilSeconds==null||Number.isFinite(untilSeconds)&&untilSeconds>0))throw Error('Invalid recording tuning.');
  return Float64Array.from(raw,(c,i)=>c&&(untilSeconds==null||i*hop<untilSeconds)?c+correctionCents:c);
 }
 const keys=['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
 const minorKeys=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','B♭','B'];
 const keyName=(tonic,mode='major')=>(mode==='minor'?minorKeys:keys)[mod(tonic)]+' '+mode;
 function project(data,full,edit){
  if(!edit||edit.rendered)return {data,reference:full};
  const hop=data.hop,n=Math.ceil(edit.seconds/hop),reference=new Float64Array(n);
  for(const {a,z,at} of edit.spans){
   const step=edit.rate*hop,lo=Math.ceil(a/step),hi=Math.min(full.length,Math.ceil(z/step))-1;
   if(lo>hi)continue;
   for(let i=Math.ceil(at/step);i<Math.min(n,Math.ceil((at+z-a)/step));i++)
    reference[i]=full[Math.max(lo,Math.min(hi,Math.round(i+(a-at)/step)))];
  }
  const phrases=data.phrases.filter(p=>edit.contains(p.times[0])).map(p=>({...p,times:p.times.map(t=>edit.toPlay(t))}));
  const syllables=(data.syllables||[]).filter(s=>edit.contains(s[0])).map(([a,b,...rest])=>[edit.toPlay(a),edit.toPlay(b),...rest]);
  return {data:{...data,seconds:edit.seconds,compClock:edit.id,phrases,syllables},reference};
 }
 function noteName(p,tonic,mode){
  const signature=mod(tonic+(mode==='minor'?3:0)),flats=[1,3,5,8,10].includes(signature);
  const names=flats?['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B']:['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
  return (signature===6&&mod(p)===5?'E♯':names[mod(p)])+(Math.floor(p/12)-1);
 }
 // One source-time bin per 10 ms, in fifths of a cent at the recording's
 // original key. Transposing the player moves the reference and the comp together.
 const HOP=.01,CHUNK=250,FACTOR=5;
 function coverageLabel(shared,voiced){
  const value=(voiced?100*shared/voiced:0).toFixed(1);
  if(shared>0&&value==='0.0')return '<0.1%';
  if(shared<voiced&&value==='100.0')return '<100%';
  return value+'%';
 }
 function scaleSummary(bins,seconds,errorAt,against=null){
  const hist=new Map(),step=Math.round(HOP*1e6),end=Math.round(seconds*1e6);
  let time=0,sum=0,within=0,median=null,shared=0,difference=0;
  for(let i=0;i<bins.length;i++){
   if(!bins[i])continue;
   const e=errorAt(bins[i],i),w=Math.min(step,end-i*step);
   time+=w;sum+=w*e;if(e<=50)within+=w;hist.set(e,(hist.get(e)||0)+w);
   if(against&&Number.isFinite(against[i])){shared+=w;difference+=w*(e-against[i]);}
  }
  // Integer time weights preserve an exact half split, even for a clipped last bin.
  if(time){let n=0,lower=null;for(const e of [...hist.keys()].sort((a,b)=>a-b)){
   n+=hist.get(e);if(lower===null&&2*n>=time)lower=e;
   if(2*n>time){median=(lower+e)/2;break;}
  }}
  return {mean:time?sum/time:null,median,within:time?100*within/time:null,voicedSeconds:time/1e6,
   matchedSeconds:shared/1e6,matchedDelta:shared?difference/shared:null};
 }
 class Comp{
  constructor(data,nearest,storage,reference=null){
   this.seconds=data.seconds;this.nearest=nearest;this.pcs=scale(data,0);
   this.bins=new Uint16Array(Math.ceil(this.seconds/HOP));this.dirty=new Set();
   this.errorByOctave=new Int16Array(1200*FACTOR).fill(-1);
   if(reference){
    if(data.hop!==HOP||reference.length!==this.bins.length)throw Error('Different vocal comparison clocks.');
    this.referenceErrors=Float64Array.from(reference,c=>c?Math.abs(nearest(c,this.pcs).error):NaN);
    this.referenceStats=scaleSummary(reference,this.seconds,(_,i)=>this.referenceErrors[i]);
   }
   this.prefix='solstice.f0-comp.v1:'+data.vocalSha256+(data.compClock?':edit:'+data.compClock:'')+':';this.storage=storage;
   this.saved=!!storage;this.cached=null;this.begin(0);
   if(storage)try{
    for(let i=0;i<this.bins.length;i+=CHUNK){
     const value=storage.getItem(this.prefix+(i/CHUNK));if(!value)continue;
     const chunk=this.bins.subarray(i,i+CHUNK),s=atob(value);
     if(s.length!==chunk.length*2)continue;
     for(let j=0;j<chunk.length;j++)chunk[j]=s.charCodeAt(2*j)|(s.charCodeAt(2*j+1)<<8);
    }
   }catch{this.saved=false;}
  }
  begin(from){this.floor=Math.max(0,from);this.lastEnd=null;}
  write(frame,shift){
   let a=Math.max(this.floor,frame.start),b=Math.min(this.seconds,frame.end);
   if(!(b>a)||this.lastEnd!==null&&b<=this.lastEnd)return false;
   if(this.lastEnd!==null&&!frame.discontinuous&&Math.abs(a-this.lastEnd)<.08)a=this.lastEnd;
   this.lastEnd=b;
   const q=Number.isFinite(frame.cents)?Math.min(65535,Math.max(1,Math.round((frame.cents-100*shift)*FACTOR))):0;
   const from=Math.max(0,Math.ceil(a/HOP-.5)),to=Math.min(this.bins.length,Math.ceil(b/HOP-.5));
   let changed=false;
   for(let i=from;i<to;i++)if(this.bins[i]!==q){this.bins[i]=q;this.dirty.add(Math.floor(i/CHUNK));changed=true;}
   if(changed)this.cached=null;return changed;
  }
  clear(from){
   this.begin(from);for(let i=0;i<this.bins.length;i++)if(this.bins[i])this.dirty.add(Math.floor(i/CHUNK));
   this.bins.fill(0);this.cached=null;this.flush();
  }
  flush(){
   if(!this.storage||!this.dirty.size)return this.saved;
   try{for(const id of this.dirty){
    const key=this.prefix+id,chunk=this.bins.subarray(id*CHUNK,(id+1)*CHUNK);
    if(chunk.some(Boolean)){
     let bytes='';for(const q of chunk)bytes+=String.fromCharCode(q&255,q>>8);
     this.storage.setItem(key,btoa(bytes));
    }else this.storage.removeItem(key);
    this.dirty.delete(id);
   }this.saved=true;}catch{this.saved=false;}
   return this.saved;
  }
  *frames(from,to,shift){
   const n=Math.min(this.bins.length,Math.ceil(to/HOP));
   for(let i=Math.max(0,Math.floor(from/HOP));i<n;i++)
    yield {start:i*HOP,end:Math.min(this.seconds,(i+1)*HOP),cents:this.bins[i]?this.bins[i]/FACTOR+shift*100:null};
  }
  stats(){
   if(this.cached)return this.cached;
   return this.cached=scaleSummary(this.bins,this.seconds,q=>{
    const pc=q%this.errorByOctave.length;let e=this.errorByOctave[pc];
    if(e<0)this.errorByOctave[pc]=e=Math.round(Math.abs(this.nearest(q/FACTOR,this.pcs).error)*FACTOR);
    return e/FACTOR;
   },this.referenceErrors);
  }
 }
 function syllableAt(cues,t){
  let lo=0,hi=cues.length;while(lo<hi){const m=(lo+hi)>>>1;if(cues[m][0]<=t)lo=m+1;else hi=m;}
  return lo&&t<cues[lo-1][1]?lo-1:-1;
 }
 function karaoke(cues,base,stretch,measure){
  const text=cues.map(([t,,label,w],i)=>{
   const m=measure(label),inset=Math.max(0,m.actualBoundingBoxLeft||0);
   return {t,inset,width:inset+Math.max(m.width,m.actualBoundingBoxRight||0),gap:i&&cues[i-1][3]===w?2:6};
  });
  // The onset may sit anywhere inside its syllable. Lending a few pixels of
  // empty space on either side avoids stretching an entire verse for "gon-na".
  function fit(pps){
   let end=-Infinity;const left=[];
   for(const {t,width,gap} of text){
    const at=t*pps,pad=Math.min(2,width/4),x=Math.max(end+gap,at-width+pad);
    if(x>at-pad)return null;left.push(x);end=x+width;
   }
   for(let i=text.length-1;i>=0;i--){
    const {t,width}=text[i],next=i+1<text.length?left[i+1]-text[i+1].gap-width:Infinity;
    left[i]=Math.max(left[i],Math.min(t*pps-width/2,next));
   }
   return left;
  }
  let lo=base,hi=base;
  if(!fit(base)){
   while(hi<4*base&&!fit(hi))hi*=2;
   if(fit(hi)){for(let i=0;i<10;i++){const mid=(lo+hi)/2;if(fit(mid))hi=mid;else lo=mid;}}
   else hi=base;
  }
  const pps=hi*stretch/100,left=fit(pps),ends=[];
  const labels=text.map(({t,width,inset,gap},i)=>{
   const x=left?left[i]:t*pps-width/2;let row=0;
   if(!left){row=ends.findIndex(e=>e+gap<=x);if(row<0)row=ends.length;ends[row]=x+width;}
   return {x:x+inset,row};
  });
  return {pps,labels,rows:left?1:ends.length};
 }
 return {decode,scale,path,tunedReference,project,coverageLabel,keyName,noteName,Comp,syllableAt,karaoke};
});
