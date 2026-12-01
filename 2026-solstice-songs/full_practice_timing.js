/* Round-trip calibration for the band player's playback and capture clocks. */
(function(root,factory){const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('../template/microphone_check.js'):root.MeleteMicrophoneCheck);
 if(common)module.exports=api;else root.MeleteFullPracticeTiming=api;
})(globalThis,function(mic){
'use strict';
const prefix='solstice:overdub:timing:v1:';
const trackMinMs=-500,trackMaxMs=1000;
function validTrackMs(ms){return Number.isFinite(ms)&&ms>=trackMinMs&&ms<=trackMaxMs;}
class Routes{
 constructor(storage){this.storage=storage;this.epoch=0;this.memory=new Map();}
 changed(){this.epoch++;this.memory.clear();}
 describe(devices,settings,input,output,deviceId,label){
  const key=mic.timingRouteKey(devices,{...settings,deviceId:settings.deviceId||deviceId},
   output.sinkId,[input.sampleRate,output.sampleRate],this.epoch,label||'default input');
  return {key,sessionOnly:!key||key.startsWith('session:'),profile:mic.timingProfile(settings,input,output)};
 }
 read(route,verify=true){
  if(!route?.key)return null;
  const now=Date.now(),fresh=v=>mic.freshCalibration(v,now,verify?route.profile:null);
  const cached=fresh(this.memory.get(route.key));
  if(!route.sessionOnly){try{
   const saved=fresh(JSON.parse(this.storage?.getItem(prefix+route.key)));
   if(saved&&(!cached||saved.measuredAt>=cached.measuredAt))return saved;
  }catch{}}
  return cached;
 }
 save(route,result){
  const value={...result,profile:route.profile};
  if(!route.key||!mic.freshCalibration(value))throw Error('Audio timing could not be verified.');
  this.memory.set(route.key,value);
  if(!route.sessionOnly&&this.storage){try{this.storage.setItem(prefix+route.key,JSON.stringify(value));return true;}catch{}}
  return false;
 }
}
function abortable(promise,signal){
 if(!signal)return promise;
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(new DOMException('Timing check canceled','AbortError'));
  if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
  Promise.resolve(promise).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
 });
}
async function measure({input,output,master,createCapture,signal}){
 const offsets=[.35,1.12,1.95,2.74],dirs=[false,true,false,true],sr=input.context.sampleRate;
 const samples=new Float32Array(Math.ceil(3.54*sr)),nodes=[];
 let first=null,last=null,capture,timeout,error,done;
 const ended=()=>fail(Error('Microphone disconnected during measurement.'));
 const arrived=new Promise(resolve=>{done=resolve;});
 function fail(e){error=e;done();}
 input.track.addEventListener?.('ended',ended,{once:true});
 try{
  capture=await createCapture(input.context,input.source,(frame,block)=>{
   if(first===null||error)return;
   const a=Math.max(first,frame),b=Math.min(first+samples.length,frame+block.length);
   if(b<=a)return;
   if(a>(last??first)+Math.round(.03*sr)){fail(Error('Microphone audio was interrupted. Try measuring again.'));return;}
   samples.set(block.subarray(a-frame,b-frame),a-first);last=b;
   if(b===first+samples.length)done();
  },fail);
  signal?.throwIfAborted();
  const buffers=[false,true].map(d=>{
   const data=mic.timingChirp(output.sampleRate,d),b=output.createBuffer(1,data.length,output.sampleRate);
   b.copyToChannel(data,0);return b;
  });
  // Sample the two audio clocks together. Callback arrival times are not recording timestamps.
  const anchor=output.currentTime;first=Math.round(input.context.currentTime*sr);
  for(const [i,delta] of offsets.entries()){
   const n=output.createBufferSource();nodes.push(n);n.buffer=buffers[Number(dirs[i])];n.connect(master);n.start(anchor+delta);
  }
  timeout=setTimeout(()=>fail(Error('Microphone audio stopped during measurement. Try again.')),6000);
  await abortable(arrived,signal);
  if(error)throw error;
  if(input.track.readyState!=='live'||output.state!=='running'||input.context.state!=='running')throw Error('Audio was interrupted. Try measuring again.');
  const readings=mic.chirpReadings(samples,sr,offsets,dirs),result=mic.fitChirps(readings);
  if(!result){const heard=readings.filter(r=>r.accepted).length;
   throw Error(heard===4?'Chirp timings disagreed. Keep the earpiece still and retry.':
    'Heard '+heard+' of 4 chirps. Move an earpiece closer to the selected microphone and retry.');}
  return result;
 }finally{
  clearTimeout(timeout);input.track.removeEventListener?.('ended',ended);
  for(const n of nodes){try{n.stop();n.disconnect();}catch{}}
  await capture?.stop();
 }
}
return {Routes,abortable,measure,trackMinMs,trackMaxMs,validTrackMs};
});
