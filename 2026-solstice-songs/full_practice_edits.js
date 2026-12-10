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
  this.overdubs=row.overdubs;
  for(const lane of Object.values(this.overdubs||{})){
   let end=0;
   for(const [a,z] of lane.spans){
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(z)||a<end||a>=z||!this.spans.some(s=>s.a<=a&&z<=s.z))
     throw Error('Invalid rehearsal overdub');
    end=z;
   }
   this.id+=':'+Object.values(lane.keys).map(t=>t.sha256).join('.');
  }
  if(this.tail){
   const last=this.spans.at(-1);
   if(this.tail.end!==last.z||!Number.isSafeInteger(this.tail.start)||
      this.tail.start<last.a||this.tail.start>=last.z)throw Error('Invalid concert ending');
   if(this.tail.pulseSource){
    const [a,z]=this.tail.pulseSource;
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(z)||a<0||z>row.frames||z-a!==this.tail.end-this.tail.start)
     throw Error('Invalid concert ending pulse');
   }
   this.id+=':'+this.tail.start+':'+[this.tail.tracks,...Object.values(this.tail.byShift||{})].flatMap(ts=>Object.values(ts).map(t=>t.sha256)).join('.');
  }
 }
 async prepareTail(ctx,load,shift=0){
  if((!this.tail&&!this.overdubs)||(this.guide&&this.guideShift===shift))return;
  const tracks=this.tail?(shift?this.tail.byShift?.[shift]:this.tail.tracks):{};
  if(!tracks)throw Error('Rehearsal ending unavailable in this recording key.');
  const decode=async(t,length)=>{
   if(!t)throw Error('Rehearsal guide unavailable in this recording key.');
   const b=await ctx.decodeAudioData(await load(t.file));
   if(b.sampleRate!==this.rate||b.length!==length)throw Error('Rehearsal guide does not match the recording clock.');
   return Array.from({length:b.numberOfChannels},(_,i)=>b.getChannelData(i));
  };
  const [channels,overdubs]=await Promise.all([
   Promise.all(Object.entries(tracks).map(async([id,t])=>[id,await decode(t,this.tail.end-this.tail.start)])),
   Promise.all(Object.entries(this.overdubs||{}).map(async([id,lane])=>{
    const data=await decode(lane.keys[shift],lane.spans.reduce((n,[a,z])=>n+z-a,0));let offset=0;
    return [id,lane.spans.map(([a,z])=>{const start=offset;offset+=z-a;return {a,z,start,data};})];
   })),
  ]);
  this.guide=Object.fromEntries(channels);this.dubs=Object.fromEntries(overdubs);this.guideShift=shift;
 }
 preview(peaks,tracks){
  if(!this.guide)return peaks;
  return peaks.map((p,i)=>{
   const out=p.slice(),step=this.full*this.rate/p.length,id=tracks[i].id;
   const fill=(a,z,offset,data)=>{
    for(let k=Math.ceil(a/step);k*step<z;k++){
     let v=0;for(const ch of data)for(let j=offset+Math.floor(k*step-a);j<Math.min(offset+z-a,offset+(k+1)*step-a);j++)v=Math.max(v,Math.abs(ch[j]));
     out[k]=v;
    }
   };
   for(const d of this.dubs?.[id]||[])fill(d.a,d.z,d.start,d.data);
   if(this.tail)fill(this.tail.start,this.tail.end,0,this.guide[id]||[]);
   return out;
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
  const donor=this.tail?.pulseSource;
  const project=(items,time)=>{
   const original=[],ending=[];
   items.forEach((x,i)=>{
    const t=time(x),f=Math.round(t*this.rate);
    if(this.contains(t)&&(!donor||f<this.tail.start))original.push([i,this.toPlay(t)]);
    if(donor&&f>=donor[0]&&f<donor[1])ending.push([i,this.compactFrame(this.tail.start+f-donor[0])/this.rate]);
   });
   return original.concat(ending);
  };
  const beats=project(map.times,t=>t),bars=map.meterReview?.bars||[];
  return {...map,duration:this.seconds,times:beats.map(p=>p[1]),beatLabels:beats.map(([i])=>map.beatLabels?.[i]),
   downbeats:project(map.downbeats||[],t=>t).map(p=>p[1]),
   meterReview:{...map.meterReview,bars:project(bars,b=>b.start).map(([i,start])=>({...bars[i],start}))}};
 }
 // Write only kept samples, even for a decoder block straddling a cut. A 3 ms
 // taper on either side of internal joins removes clicks without shifting a beat.
 copy(src,from,dst,track,channel=0){
  const fade=Math.round(this.rate*.003);
  for(const {a,z,at} of this.spans){
   const lo=Math.max(a,from),hi=Math.min(z,from+src.length);
   if(lo>=hi)continue;
   dst.set(src.subarray(lo-from,hi-from),at+lo-a);
   if(this.overdubs?.[track]&&!this.dubs?.[track])throw Error('Rehearsal overdub not loaded');
   for(const d of this.dubs?.[track]||[]){
    const first=Math.max(d.a,lo),last=Math.min(d.z,hi),data=d.data[channel]||d.data[0];
    if(first>=last)continue;
    const edge=Math.round(this.rate*.008);
    for(let f=first;f<last;f++){
     const gain=Math.min(1,(f-d.a)/edge,(d.z-1-f)/edge),i=at+f-a;
     dst[i]+=gain*(data[d.start+f-d.a]-dst[i]);
    }
   }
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
