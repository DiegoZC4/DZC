import {detectTwoPitches} from './double-stops/vendor/stand-partner/dual-pitch.js';
import {yin} from './double-stops/vendor/stand-partner/yin.js';
import {pairFrom} from './double-stops/tracking.mjs';

export class DoubleStopDetector{
  constructor(size){
    this.window=Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size));
    this.frame=new Float32Array(size);
  }
  detect(input,rate){
    const pitches=pairFrom(detectTwoPitches(input,rate));if(!pitches.length)return [];
    let energy=0;
    for(let i=0;i<input.length;i++){const x=this.frame[i]=input[i]*this.window[i];energy+=x*x;}
    const bin=rate/input.length;
    // Check only the frequencies proposed by YIN. A common period without
    // energy at its fundamental is not another violin string.
    const power=f=>{
      const k=2*Math.cos(2*Math.PI*f/rate);let a=0,b=0;
      for(let i=0;i<this.frame.length;i++){const c=this.frame[i]+k*a-b;b=a;a=c;}
      return a*a+b*b-k*a*b;
    };
    const present=f=>{
      const gap=Math.max(bin*2.75,f*.025),p=power(f);
      return p>energy*input.length*.0007&&p>2*Math.min(power(f-gap),power(f+gap));
    };
    const supported=pitches.filter(present);
    if(supported.length===2){
      const [low,high]=supported;
      for(let h=2;h<=6&&low/h>=185;h++){
        const base=low/h,partial=Math.round(high/base);
        if(partial>16||Math.abs(1200*Math.log2(high/(base*partial)))>45||!present(base))continue;
        // A bowed solo can light two strong overtones. Require both actual
        // sub-fundamental energy and an independent, confident YIN period.
        const solo=yin(input,rate);
        if(solo.confidence>=.92&&Math.abs(1200*Math.log2(solo.frequency/base))<25)return [solo.frequency];
      }
    }
    if(pitches.length===2&&supported.length<2){
      const solo=pairFrom({primary:yin(input,rate)});
      if(solo.length&&present(solo[0]))return solo;
    }
    return supported;
  }
}
