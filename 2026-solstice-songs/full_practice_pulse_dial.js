/* One turn per bar, on the document clock when idle and the audible timeline during playback. */
(function(root){'use strict';
const units={whole:1,half:1/2,'dotted half':3/4,quarter:1/4,'dotted quarter':3/8,eighth:1/8,'dotted eighth':3/16};
const fraction=x=>x-Math.floor(x);
const uniform=n=>Array.from({length:n+1},(_,i)=>i/n);
const barMs=({meter:[n,d],unit},bpm)=>60000/bpm*n/d/units[unit];
const parseMeter=s=>typeof s==='string'&&/^\d+\/\d+$/.test(s)?s.split('/').map(Number):null;

function recordingBars(map,seconds,opening){
 if(!opening||!map?.downbeats?.length||!(seconds>0))return [];
 const starts=map.downbeats.filter((t,i,a)=>Number.isFinite(t)&&t>=0&&t<seconds&&(!i||t>a[i-1]));
 if(starts.length<2)return [];
 const times=map.times||[],review=new Map((map.meterReview?.bars||[]).map(b=>[Math.round(b.start*1000),parseMeter(b.meter)]));
 let j=0;
 return starts.map((start,i)=>{
  const marked=review.get(Math.round(start*1000));
  const end=starts[i+1]??Math.min(seconds,start+(start-starts[i-1]));
  while(j<times.length&&times[j]<start-.0002)j++;
  const first=j;while(j<times.length&&times[j]<end-.0002)j++;
  const pulses=j-first;
  const labels=map.beatLabels?.slice(first,j);
  const counted=!marked&&i+1<starts.length&&opening[1]===4&&pulses>=2&&pulses<=16
    &&Math.abs(times[first]-start)<.0002&&labels?.every((b,k)=>b===k+1);
  const meter=marked||(counted?[pulses,4]:opening),[n]=meter;
  // A compound bar may have only its dotted beats marked. Keep those attacks
  // exact; subdivide the space between adjacent attacks, not the whole song.
  let offsets=uniform(n);
  if(pulses&&n%pulses===0&&Math.abs(times[first]-start)<.0002){
   const t=[start,...times.slice(first+1,j),end],stride=n/pulses;
   offsets=offsets.map((_,k)=>{
    if(k===n)return 1;
    const a=Math.floor(k/stride),f=k%stride/stride;
    return (t[a]+(t[a+1]-t[a])*f-start)/(end-start);
   });
  }
  return {start,end,meter,offsets};
 });
}
function barAt(rows,t){
 let lo=0,hi=rows.length;
 while(lo<hi){const m=(lo+hi)>>>1;if(rows[m].start<=t)lo=m+1;else hi=m;}
 return rows[Math.max(0,lo-1)];
}
function flashFrames(offsets,ms,downbeat){
 const frames=[],n=offsets.length-1;
 for(let i=0;i<n;i++){
  const a=offsets[i],b=offsets[i+1],lit=(i===0)===downbeat;
  // The duplicate offsets switch the light on at the tick, not on the way to it.
  if(i)frames.push({offset:a,opacity:0});
  frames.push({offset:a,opacity:lit?1:0});
  if(lit)frames.push({offset:a+Math.min((b-a)*.45,(downbeat?120:85)/ms),opacity:0});
 }
 frames.push({offset:1,opacity:0});return frames;
}
class Dial{
 constructor(el){
  this.enabled=false;
  this.el=el;this.ink=el.querySelector('svg');this.hand=el.querySelector('.pulse-hand');
  this.white=el.querySelector('.pulse-white');this.red=el.querySelector('.pulse-red');
  this.motion=matchMedia('(prefers-reduced-motion: reduce)');
  this.motion.addEventListener('change',()=>{if(this.frame)this.animate(this.frame,true);});
 }
 setEnabled(on){
  if(this.enabled===on)return;
  this.enabled=on;this.el.hidden=!on||!this.spec;
  if(!on){
   this.cancelAnimations();
   if(this.bar)this.open();
  }else if(this.frame)this.animate(this.frame,true);
 }
 cancelAnimations(){this.animations?.forEach(a=>a.cancel());this.animations=null;}
 face(meter,grouping,stride){
  const key=meter.join('/')+':'+(grouping||[]).join()+':'+stride;
  if(key===this.faceKey)return;this.faceKey=key;this.ink.replaceChildren();
  const n=meter[0],groups=new Set([0]);let end=0;
  for(const count of grouping||[]){end+=count;groups.add(end);}
  for(let i=0;i<n;i+=stride){
   const mark=document.createElementNS('http://www.w3.org/2000/svg','line');
   mark.setAttribute('x1',20);mark.setAttribute('x2',20);mark.setAttribute('y1',2);
   mark.setAttribute('y2',groups.has(i)?7:5);
   mark.setAttribute('transform','rotate('+i*360/n+' 20 20)');
   if(!i)mark.setAttribute('class','noon');this.ink.append(mark);
  }
 }
 animate(f,force=false){
  // The live audio click can use the opening epoch without a single visual animation.
  this.frame=f;if(!this.enabled)return;
  const ticks=this.spec.ticksPerBar,numerator=f.meter[0];
  const stride=ticks>0&&numerator%ticks===0&&f.meter.join('/')===this.spec.meter.join('/')?numerator/ticks:1;
  const reduced=this.motion.matches,offsets=stride===1?f.offsets:f.offsets.filter((_,i)=>i%stride===0);
  const n=offsets.length-1;
  this.face(f.meter,f.grouping,stride);
  const definitions=[
   [this.hand,offsets.map((at,i)=>({offset:at,transform:'rotate('+360*i/n+'deg)',easing:reduced?'steps(1, end)':'linear'}))],
   [this.white,flashFrames(offsets,f.ms,false)],[this.red,flashFrames(offsets,f.ms,true)]
  ];
  this.animations??=[];
  const now=performance.now(),origin=f.epoch>now?f.epoch-Math.ceil((f.epoch-now)/f.ms)*f.ms:f.epoch;
  definitions.forEach(([node,frames],i)=>{
   let a=this.animations[i];
   if(!a)a=this.animations[i]=node.animate(frames,{duration:f.ms,iterations:Infinity});
   else{a.effect.setKeyframes(frames);a.effect.updateTiming({duration:f.ms});}
   a.startTime=origin;
  });
  if(force||this.el.dataset.meter!==f.meter.join('/'))this.el.dataset.meter=f.meter.join('/');
 }
 select(id,spec,bpm){
  const keep=id===this.id&&this.bpm===bpm&&this.el.dataset.pulse==='opening';
  this.id=id;this.spec=spec;this.bpm=bpm;this.map=null;this.rows=null;this.bar=null;
  this.el.hidden=!this.enabled||!spec;
  if(!spec){this.cancelAnimations();this.frame=null;delete this.el.dataset.pulse;return;}
  this.open(keep?this.frame.epoch:performance.now());
 }
 open(epoch=performance.now()){
  if(!this.spec)return;
  this.bar=null;const {meter,unit,grouping,source}=this.spec;
  this.el.dataset.pulse='opening';
  const label='Opening pulse: '+meter.join('/')+', '+unit+' note = '+this.bpm+' BPM.';
  const custom=this.bpm!==this.spec.bpm?' Custom tempo; default '+this.spec.bpm+' BPM.':'';
  this.el.setAttribute('aria-label',label);this.el.title=label+custom+(source?' '+source:'');
  this.animate({meter,grouping,ms:barMs(this.spec,this.bpm),offsets:uniform(meter[0]),epoch});
 }
 tempo(bpm){
  const now=performance.now(),phase=this.frame?fraction((now-this.frame.epoch)/this.frame.ms):0;
  this.bpm=bpm;
  if(this.el.dataset.pulse==='opening')this.open(now-phase*barMs(this.spec,bpm));
 }
 nextClick(after){
  const step=60000/this.bpm,epoch=this.frame.epoch;
  return epoch+Math.ceil((after-epoch)/step)*step;
 }
 setRecording(map,seconds){this.map=map;this.seconds=seconds;this.rows=null;this.bar=null;}
 playback(t,rate){
  if(!this.enabled||!this.map||!Number.isFinite(t)||!(rate>0))return;
  this.rows??=recordingBars(this.map,this.seconds,this.spec?.meter);
  if(!this.rows.length)return;
  const b=this.bar&&t>=this.bar.start&&t<this.bar.end?this.bar:barAt(this.rows,t);
  if(!b||b.end<=b.start)return;
  const ms=(b.end-b.start)*1000/rate,now=performance.now(),epoch=now-(t-b.start)*1000/rate;
  // Seek, loop and output-device stalls can change phase even in the same bar.
  if(b===this.bar&&this.frame.ms===ms&&Math.abs(epoch-this.frame.epoch)<45)return;
  this.bar=b;this.el.dataset.pulse='recording';
  const meter=b.meter.join('/'),label='Recording pulse: '+meter;
  if(this.el.title!==label){this.el.title=label;this.el.setAttribute('aria-label',label);}
  this.animate({meter:b.meter,grouping:meter===this.spec.meter.join('/')?this.spec.grouping:null,offsets:b.offsets,ms,epoch});
 }
 stopped(){if(this.el.dataset.pulse==='recording')this.open();}
}
const api={Dial,barMs,recordingBars,barAt,flashFrames};
root.MeletePulseDial=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
