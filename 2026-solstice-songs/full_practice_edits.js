/* Transport uses performed time; waveforms always use the uncut recording's clock. */
(function(root){'use strict';
class Edit {
 constructor(row){
  this.rate=row.rate;this.full=row.frames/row.rate;this.frames=0;this.cuts=[];this.spans=[];
  let last=0;
  for(const [a,z] of row.keep){
   if(!Number.isSafeInteger(a)||!Number.isSafeInteger(z)||a<last||z<=a||z>row.frames)throw Error('Invalid concert edit');
   if(a>last)this.cuts.push([last/row.rate,a/row.rate]);
   this.spans.push({a,z,at:this.frames});this.frames+=z-a;last=z;
  }
  if(last<row.frames)this.cuts.push([last/row.rate,this.full]);
  if(!this.frames||!this.cuts.length)throw Error('Empty concert edit');
  this.seconds=this.frames/this.rate;this.id=row.keep.map(x=>x.join('-')).join('.');
  this.rendered=row.rendered;this.waves=row.waves;this.tail=row.tail;
  if(this.tail){
   const last=this.spans.at(-1);
   if(this.tail.end!==last.z||!Number.isSafeInteger(this.tail.start)||
      this.tail.start<last.a||this.tail.start>=last.z)throw Error('Invalid concert ending');
   this.id+=':'+this.tail.start+':'+[this.tail.tracks,...Object.values(this.tail.byShift||{})].flatMap(ts=>Object.values(ts).map(t=>t.sha256)).join('.');
  }
 }
 async prepareTail(ctx,load,shift=0){
  if(!this.tail||(this.guide&&this.guideShift===shift))return;
  const tracks=shift?this.tail.byShift?.[shift]:this.tail.tracks;
  if(!tracks)throw Error('Rehearsal ending unavailable in this recording key.');
  const channels=await Promise.all(Object.entries(tracks).map(async([id,t])=>{
   const b=await ctx.decodeAudioData(await load(t.file));
   if(b.sampleRate!==this.rate||b.length!==this.tail.end-this.tail.start)throw Error('Rehearsal ending does not match the recording clock.');
   return [id,Array.from({length:b.numberOfChannels},(_,i)=>b.getChannelData(i))];
  }));this.guide=Object.fromEntries(channels);this.guideShift=shift;
 }
 preview(peaks,tracks){
  if(!this.tail||!this.guide)return peaks;
  return peaks.map((p,i)=>{
   const out=p.slice(),step=this.full*this.rate/p.length,tail=this.tail,data=this.guide[tracks[i].id]||[];
   for(let k=Math.ceil(tail.start/step);k*step<tail.end;k++){
    let v=0;for(const ch of data)for(let j=Math.floor(k*step-tail.start);j<Math.min(ch.length,(k+1)*step-tail.start);j++)v=Math.max(v,Math.abs(ch[j]));
    out[k]=v;
   }return out;
  });
 }
 compactFrame(f){
  for(const {a,z,at} of this.spans)if(f<z)return at+Math.max(0,f-a);
  return this.frames;
 }
 toPlay(s){return this.compactFrame(s*this.rate)/this.rate;}
 toSource(s,left=false){
  const f=Math.max(0,s*this.rate);
  for(const {a,z,at} of this.spans)if(f<at+z-a||(left&&f<=at+z-a))return (a+f-at)/this.rate;
  return this.spans.at(-1).z/this.rate;
 }
 contains(s){const f=Math.round(s*this.rate);return this.spans.some(({a,z})=>f>=a&&f<z);}
 projectMap(map){
  if(!map)return null;
  const kept=map.times.flatMap((t,i)=>this.contains(t)?[i]:[]);
  return {...map,duration:this.seconds,times:kept.map(i=>this.toPlay(map.times[i])),
   beatLabels:kept.map(i=>map.beatLabels?.[i]),downbeats:(map.downbeats||[]).filter(t=>this.contains(t)).map(t=>this.toPlay(t)),
   meterReview:{...map.meterReview,bars:(map.meterReview?.bars||[]).filter(b=>this.contains(b.start)).map(b=>({...b,start:this.toPlay(b.start)}))}};
 }
 // Write only kept samples, even for a decoder block straddling a cut. A 3 ms
 // taper on either side of internal joins removes clicks without shifting a beat.
 copy(src,from,dst,track,channel=0){
  const fade=Math.round(this.rate*.003);
  for(const {a,z,at} of this.spans){
   const lo=Math.max(a,from),hi=Math.min(z,from+src.length);
   if(lo>=hi)continue;
   dst.set(src.subarray(lo-from,hi-from),at+lo-a);
   if(at)for(let f=lo;f<Math.min(hi,a+fade);f++)dst[at+f-a]*=(f-a)/fade;
   if(at+z-a<this.frames)for(let f=Math.max(lo,z-fade);f<hi;f++)dst[at+f-a]*=(z-1-f)/fade;
   if(this.tail){
    const start=this.tail.start,release=Math.round(this.rate*.04);
    for(let f=Math.max(lo,start-release);f<Math.min(hi,start);f++)dst[at+f-a]*=(start-f)/release;
    if(hi>start){
     if(!this.guide)throw Error('Rehearsal ending not loaded');
     const data=this.guide[track],p=Math.max(lo,start);
     if(data)dst.set((data[channel]||data[0]).subarray(p-start,hi-start),at+p-a);
     else dst.fill(0,at+p-a,at+hi-a);
    }
   }
  }
 }
 laneSpans(spans){
  return spans.flatMap(s=>this.spans.flatMap(({a,z,at})=>{
   const from=Math.max(s.from,at/this.rate),to=Math.min(s.to,(at+z-a)/this.rate),offset=(a-at)/this.rate;
   return to>from?[{...s,from:from+offset,to:to+offset,clip:{...s.clip,sourcePosition:s.clip.sourcePosition+offset}}]:[];
  }));
 }
}
const api={Edit};root.MeleteConcertEdits=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
