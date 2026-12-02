import {DoubleStopDetector} from './poly-detector.mjs';

let detector;
self.onmessage=({data:{input,sampleRate}})=>{
  try{
    const start=performance.now();
    detector??=new DoubleStopDetector(input.length);
    const result=detector.detect(input,sampleRate);
    self.postMessage({result,cost:performance.now()-start});
  }catch(e){self.postMessage({error:e.message});}
};
