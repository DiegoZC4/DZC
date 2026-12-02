import {Capture} from './capture.mjs';
import {frequencyCents,clamp} from './core.mjs';
import {readings} from './double-stops/tracking.mjs';

export const countFrom=search=>{
  const raw=new URLSearchParams(search).get('polyphonic');
  return raw===null?1:/^[12]$/.test(raw)?Number(raw):null;
};
export const countURL=(href,n)=>{
  if(n!==1&&n!==2)throw RangeError('Choose single note or double stops.');
  const u=new URL(href);if(n===1)u.searchParams.delete('polyphonic');else u.searchParams.set('polyphonic',n);
  return u.href;
};
const distance=(a,b)=>Math.abs(1200*Math.log2(a/b));
export class VoiceTracker{
  constructor(){this.reset();}
  reset(){this.slots=[null,null];this.previous=[];}
  push(input,t){
    const s=this.slots;
    for(let i=0;i<s.length;i++)if(s[i]&&t-s[i].t>1)s[i]=null;
    const raw=input.filter(x=>Number.isFinite(x)&&x>=184&&x<=4200).sort((a,b)=>a-b).slice(0,2);
    const current=raw.filter(f=>this.previous.some(p=>distance(p,f)<70)||s.some(p=>p&&distance(p.hz,f)<70));
    this.previous=raw;
    // A treble note continuing after the bass releases stays on the right.
    // An isolated new note starts on the left; no absent pitch is held.
    const output=[null,null];
    current.forEach((f,k)=>{
      const upper=s[1]?distance(s[1].hz,f):Infinity,lower=s[0]?distance(s[0].hz,f):Infinity;
      const i=current.length===1&&upper<80&&upper<lower?1:k,prior=s[i];
      output[i]=prior&&distance(prior.hz,f)<55?Math.exp(.35*Math.log(prior.hz)+.65*Math.log(f)):f;
      s[i]={hz:output[i],t};
    });
    return output;
  }
}

export class TunerCapture extends Capture{
  configure(n){this.tracker=n===2?new VoiceTracker():null;}
  createWorker(){
    if(!this.tracker)return super.createWorker();
    return new Worker(new URL('./poly-worker.mjs',import.meta.url),{type:'module'});
  }
  accept(result,frame,cost){
    if(!this.tracker)return super.accept(result,frame,cost);
    if(!this.active)return;
    this.interval=clamp(cost*2,32,90);
    const voices=this.tracker.push(frame.voiced?result:[],frame.time).map(hz=>hz?frequencyCents(hz):null);
    this.sample({...frame,cents:voices[0],voices,signal:frame.voiced});
  }
  stop(){this.tracker?.reset();return super.stop();}
}

export function dialReadings(cents,prefs,labels){
  const frequencies=cents.map(v=>Number.isFinite(v)?440*2**((v/100-69)/12):null);
  return frequencies.map((hz,i)=>{
    if(!hz)return null;
    const note=readings([hz],prefs).lower;
    let value=note,relation='';
    if(i&&prefs.mode==='pure'){
      const base=frequencies[0];
      if(base){
        const r=readings([base,hz],prefs);
        value=r.upper;
        const k=r.lower.key,from=labels[(k%12+12)%12]+(Math.floor(k/12)-1);
        relation=r.ratio?r.ratio+' · '+from:r.relation;
      }else{value={...note,cents:null};relation='No bass';}
    }
    return {...value,label:labels[(value.key%12+12)%12]+(Math.floor(value.key/12)-1),relation};
  });
}
