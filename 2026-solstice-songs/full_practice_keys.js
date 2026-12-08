/* One split-patch bank for the browser keyboard and Logic's DLSMusicDevice. */
(function(root){'use strict';
const asset='vendor/solstice-keys/',logicName='Logic Pro Virtual In',focusBridge='Solstice Keys to Logic';
const controlName='Solstice Keyboard Focus',sessionPrefix='Solstice Keyboard Session ';
function bind({route,patch,preview,connect,input,message,level=100,saved,save}){
 let book,bookTask,slug,program=0,mode='off',epoch=0,ctx,synth,synthTask,midi,accessTask,source,dest,portEpoch=0;
 let timers=[],cueNotes=null,previewRequest=0,keysGain,bridgePort=null,playedPort=null,bent=false;
 const held=new Set(),pedals=new Set();
 const cueHolds=new Set(),cueVoices=new Map();
 function cancelCues(){for(const c of cueHolds)c.abort();}
 const foreground=()=>!document.hidden&&document.hasFocus();
 let tab=0,control=null,session=null,coordinated=false,claimTimer=0;
 const ownsKeys=()=>coordinated?session?.state==='connected':foreground();
 function signal(op){control?.send([op|(tab>>14),(tab>>7)&127,tab&127]);}
 function cancelClaim(){clearTimeout(claimTimer);claimTimer=0;}
 function claim(){
  if(!control||session||!foreground()||mode==='off'||claimTimer)return;
  signal(0xa0);
  // App activation and DOM focus arrive independently. Retry once only on a real focus claim.
  claimTimer=setTimeout(()=>{claimTimer=0;if(control&&!session&&foreground()&&mode!=='off')signal(0xa0);},160);
 }
 const pref='melete:solstice:keyboard:';
 function read(key){try{return localStorage.getItem(pref+key);}catch{return null;}}
 function remember(key,value){try{localStorage.setItem(pref+key,value);}catch{}}
 let lastInput=read('input')||'',manualRoute=false;
 const info=s=>{message.textContent=s;message.hidden=!s;};
 const noteName=n=>['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'][n%12]+(Math.floor(n/12)-1);
 function describe(p){
  if(!p?.zones.length)return 'No keyboard in this arrangement';
  if(p.description)return p.description;
  if(p.zones.length===2)return 'Upper sound begins at '+noteName(p.zones[1].lo)+' (MIDI '+p.zones[1].lo+')';
  const z=p.zones[0];return z.lo!=null&&z.hi!=null?noteName(z.lo)+' to '+noteName(z.hi):p.label;
 }
 function send(bytes){
  if(mode==='browser')synth?.sendMessage(bytes);
  else if(mode==='logic'&&dest?.state==='connected'&&(!coordinated||ownsKeys()))dest.send(bytes);
 }
 function logicVolume(){
  // CC7 has no above-unity range: use the usual channel volume at 100% and its remaining headroom to 200%.
  send([0xb0,7,Math.round(level<=100?level:100+(level-100)*.27)]);
 }
 function keyboardGain(){
  if(keysGain){
   const g=keysGain.gain,now=ctx.currentTime,from=g.value;
   g.cancelScheduledValues(now);
   if(!ownsKeys()){g.setValueAtTime(0,now);return;}
   g.setValueAtTime(from,now);g.linearRampToValueAtTime(level/50,now+.012);
  }
 }
 function setLevel(value){
  level=value;if(mode==='logic')logicVolume();keyboardGain();
 }
 function liftExternal(){
  if(playedPort?.state==='connected'){
   for(const n of held)playedPort.send([128,n,0]);
   for(const cc of pedals)playedPort.send([176,cc,0]);
   if(bent)playedPort.send([224,0,64]);
  }
  held.clear();pedals.clear();bent=false;playedPort=null;
 }
 function play(bytes){
  if(!ownsKeys())return;
  if(mode==='browser'){synth?.sendMessage(bytes);return;}
  if(mode!=='logic'||dest?.state!=='connected')return;
  const port=bridgePort||dest,[k,a,b]=bytes;
  if(playedPort!==port){liftExternal();playedPort=port;}
  port.send(bytes);
  if(k===144&&b)held.add(a);else if(k===128||k===144)held.delete(a);
  if(k===176&&[64,66,69].includes(a)){if(b>=64)pedals.add(a);else pedals.delete(a);}
  if(k===176&&(a===120||a===123))held.clear();
  if(k===176&&a===121){pedals.clear();bent=false;}
  if(k===224)bent=a!==0||b!==64;
 }
 function release(){
  timers.forEach(clearTimeout);timers=[];
  if(mode==='browser'){
   for(const cc of [64,66,69,120])send([176,cc,0]);
   send([224,0,64]);
  }
  liftExternal();
 }
 function apply(){
  release();
  for(const b of [[0xb0,0,0],[0xb0,32,0],[0xc0,program]])send(b);
  if(mode==='logic')logicVolume();
  const p=book?.patches[program];
  patch.title=describe(p);preview.title='Audition '+(p?.label||'keyboard patch');
  preview.disabled=!p?.zones.length; // A tacit patch must actually be silent.
 }
 function choices(){
  const ids=book?.songs[slug]||[];
  program=ids.includes(saved(slug))?saved(slug):ids[0]??0;
  patch.replaceChildren(...ids.map(id=>new Option(book.patches[id].label,id)));
  patch.value=String(program);patch.disabled=ids.length<2;apply();
 }
 function choose(id,notes=null){
  cancelCues();++previewRequest;slug=id;cueNotes=notes;
  if(book){choices();return;}
  if(mode!=='off')void readPatches();
  else void SolsticeBook.afterPaint().then(readPatches);
 }
 function readPatches(){
  return bookTask??=SolsticeBook.read('full-practice-keys.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Keyboard patch list unavailable');return r.json();})
   .then(b=>{book=b;choices();return b;}).catch(e=>{bookTask=null;info(e.message);});
 }
 async function browserSound(){
  if(!ctx||ctx.state==='closed')ctx=new AudioContext({latencyHint:'interactive'});
  const resumed=ctx.resume();
  if(!synthTask)synthTask=(async()=>{
   const [mod,,sf]=await Promise.all([import('./vendor/solstice-keys/synth.js'),ctx.audioWorklet.addModule(asset+'processor.js'),
    fetch(asset+'solstice-keys.sf2',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Keyboard sound bank unavailable');return r.arrayBuffer();})]);
   const engine=new mod.WorkletSynthesizer(ctx);
   try{
    await engine.soundBankManager.addSoundBank(sf,'solstice');await engine.isReady;
    const gain=ctx.createGain(),guard=ctx.createDynamicsCompressor();
    // Quiet solo patches need makeup gain. Keep velocity layers and pedal expression intact.
    gain.gain.value=ownsKeys()?level/50:0;guard.threshold.value=-3;guard.knee.value=1;
    guard.ratio.value=20;guard.attack.value=.00025;guard.release.value=.09;
    engine.connect(gain);gain.connect(guard);guard.connect(ctx.destination);keysGain=gain;synth=engine;
   }
   catch(e){engine.destroy();throw e;}
  })().catch(e=>{synthTask=null;throw e;});
  await Promise.all([resumed,synthTask]);
 }
 function detach(){
  if(source){source.onmidimessage=null;void source.close().catch(()=>{});source=null;}
 }
 function attach(port){
  if(source===port)return;if(source)release();detach();source=port;if(!source)return;
  source.onmidimessage=e=>{
   if(!ownsKeys()||source!==port)return;
   const [s,a]=e.data,k=s&240;
   if(![128,144,160,208,224].includes(k)&&!(k===176&&[1,7,11,64,66,67,69,120,121,123].includes(a)))return;
   const bytes=[k,...e.data.slice(1)];
   if(mode==='browser'||(mode==='logic'&&bridgePort?.state==='connected'))play(bytes);
  };
 }
 async function ports(wantClaim=false){
  if(!midi)return;
  const outputs=[...midi.outputs.values()];
  const named=name=>outputs.find(p=>p.name===name&&p.state==='connected')||null;
  const nextControl=named(controlName),changed=nextControl!==control,oldSession=session,hadCoordinator=coordinated;
  if(changed){cancelClaim();control=nextControl;}
  if(control&&!tab){
   do{tab=1+(crypto.getRandomValues(new Uint32Array(1))[0]%262143);}while(named(sessionPrefix+tab));
  }
  if(control)coordinated=true;
  session=control&&named(sessionPrefix+tab);
  if(oldSession!==session||coordinated!==hadCoordinator){
   if(oldSession||!session){cancelCues();++previewRequest;release();detach();}
   if(session)cancelClaim();
   if(mode==='browser')keyboardGain();
  }
  if(wantClaim||changed)claim();
  bridgePort=coordinated?session:named(focusBridge);
  if(mode==='logic'){
   const logic=named(logicName),port=coordinated?session:logic;
   if(!port||!logic){cancelCues();++portEpoch;release();dest=null;detach();if(!logic)info('Logic MIDI input is offline');return;}
   if(dest!==port){
    if(dest)cancelCues();
    const token=++portEpoch;await port.open();if(token!==portEpoch||mode!=='logic')return;
    dest=port;info('');apply();
   }
   // A Mac without the focus helper already delivers physical keys to Logic.
   if(!bridgePort){if(source)release();detach();return;}
  }
  if(mode!=='browser'&&mode!=='logic')return;
  const available=[...midi.inputs.values()].filter(p=>p.state==='connected'&&!/^(Logic Pro Virtual Out|IAC Driver)/i.test(p.name));
  const selected=available.find(p=>p.id===lastInput)||(available.length===1?available[0]:null);
  input.replaceChildren(new Option('Choose MIDI input',''),...available.map(p=>new Option(p.name,p.id)));
  input.value=selected?.id||'';input.hidden=!available.length;connect.hidden=!!available.length;
  attach(ownsKeys()?selected:null);
  if(selected){lastInput=selected.id;remember('input',lastInput);info('');}else if(!available.length)info('No MIDI keyboard connected');
 }
 async function access(){
  if(!navigator.requestMIDIAccess)throw Error('Web MIDI is unavailable in this browser');
  if(!midi){accessTask??=navigator.requestMIDIAccess({sysex:false}).catch(e=>{accessTask=null;throw e;});
   midi=await accessTask;midi.onstatechange=()=>{void ports().catch(e=>info(e.message));};}
  await ports(true);
 }
 async function activate(next,withKeys=false){
  const token=++epoch;++portEpoch;release();detach();const old=dest;dest=null;if(old)void old.close().catch(()=>{});
  if(next==='off'){cancelClaim();if(tab&&control&&mode!=='off')signal(0x80);}
  mode=route.value=next;info('');connect.hidden=mode!=='browser';input.hidden=true;
  if(mode!=='browser'&&ctx?.state==='running')void ctx.suspend().catch(()=>{});
  try{
   if(mode==='browser'){
    info('Loading keyboard...');
    const listening=withKeys?access().then(()=>{if(token===epoch)remember('browser','on');}).catch(e=>e):null;
    const [,failure]=await Promise.all([browserSound(),listening]);if(token!==epoch)return;
    info('');apply();if(midi)await ports();if(failure)info(failure.message);
   }
   else if(mode==='logic')await access();
  }catch(e){if(token===epoch){info(e.message);if(mode==='logic'){mode=route.value='off';}}}
 }
 route.onchange=()=>{
  cancelCues();manualRoute=true;
  if(route.value!=='browser')remember('browser','off');
  void activate(route.value,route.value==='browser');
 };
 patch.onchange=()=>{cancelCues();++previewRequest;program=Number(patch.value);save(slug,program);apply();};
 connect.onclick=()=>{void access().then(()=>{if(mode==='browser')remember('browser','on');}).catch(e=>info(e.message));};
 input.onchange=()=>{lastInput=input.value;remember('input',lastInput);attach(ownsKeys()?midi?.inputs.get(lastInput)||null:null);};
 async function regain(){
  if(globalThis.SolsticeBook?.portable)return;
  if(!foreground())return;
  if(mode!=='off'){
   if(mode==='browser'){keyboardGain();if(ctx?.state==='suspended')void ctx.resume().catch(()=>{});}
   if(midi)await ports(true);return;
  }
  if(manualRoute||read('browser')==='off'||!navigator.requestMIDIAccess)return;
  let permission;
  try{permission=await navigator.permissions.query({name:'midi',sysex:false});}catch{return;}
  if(permission.state==='granted'&&foreground()&&!manualRoute&&mode==='off')await activate('browser',true);
 }
 function handoff(){
  if(foreground()){void regain().catch(e=>info(e.message));return;}
  cancelCues();cancelClaim();
  if(coordinated)return; // A neutral window or tab leaves the last instrument playing.
  ++previewRequest;
  release();if(mode==='browser')keyboardGain();
  detach();
 }
 window.addEventListener('blur',handoff);
 window.addEventListener('focus',handoff);
 document.addEventListener('visibilitychange',handoff);
 // Browsers may defer an already-authorized instrument's audio until a gesture.
 const resume=()=>{if(coordinated)claim();if(mode==='browser'&&ctx?.state==='suspended')void ctx.resume().catch(()=>{});};
 window.addEventListener('pointerdown',resume,{capture:true});
 window.addEventListener('keydown',resume,{capture:true});
 void SolsticeBook.afterPaint().then(regain).catch(e=>info(e.message));
 async function holdCue(single,controller){
  if(controller.signal.aborted||!cueNotes?.length||single!==null&&!cueNotes.includes(single)){controller.abort();return;}
  const notes=single===null?cueNotes:[single],voices=[];
  cueHolds.add(controller);
  controller.signal.addEventListener('abort',()=>{
   cueHolds.delete(controller);
   for(const [n,v] of voices)if(--v.users===0){cueVoices.delete(n);v.send([0x80,n,0]);}
  },{once:true});
  try{
   if(globalThis.SolsticeBook?.portable){
    ctx??=new AudioContext();await ctx.resume();if(controller.signal.aborted)return;
    const tones=notes.map(n=>MeleteFullPracticeRange.tone(ctx,ctx.destination,n));
    controller.signal.addEventListener('abort',()=>tones.forEach(v=>v.stop()),{once:true});return;
   }
   if(mode==='off')await activate('browser');
   else if(mode==='browser'&&(!synth||ctx.state!=='running'))await browserSound();
   if(!book)await readPatches();
   if(controller.signal.aborted)return; // A cold sound bank may finish loading after release.
   const port=bridgePort||dest;
   const wire=mode==='browser'&&synth?b=>synth.sendMessage(b):
    mode==='logic'&&port?.state==='connected'?b=>{if(port.state==='connected')port.send(b);}:null;
   if(!wire||!ownsKeys()||!book?.patches[program]?.zones.length){controller.abort();return;}
   for(const n of notes){
    let v=cueVoices.get(n);
    if(!v){wire([0x90,n,64]);v={users:0,send:wire};cueVoices.set(n,v);}
    v.users++;voices.push([n,v]);
   }
  }catch(e){info(e.message);controller.abort();}
 }
 async function audition(){
  if(cueNotes)return; // Choir controls use holdCue; only patch demonstrations are timed.
  const request=++previewRequest,n=book?program:null;
  try{await Promise.all([mode==='off'?activate('browser'):mode==='browser'?browserSound():null,readPatches()]);}
  catch(e){info(e.message);return;}
  if(request!==previewRequest||(n!==null&&program!==n)||!book?.patches[program]?.zones.length||
     (mode==='browser'&&!synth)||mode==='off'||(mode==='logic'&&!dest))return;
  release();
  const selected=book.patches[program],notes=selected.previewChord;
  if(notes){
   notes.forEach(key=>play([0x90,key,90]));
   timers.push(setTimeout(()=>notes.forEach(key=>play([0x80,key,0])),1500));return;
  }
  const phrase=book.previews?.[slug];
  if(phrase){
   let at=0;
   for(const [beats,...keys] of phrase.chords){
    const down=()=>keys.forEach(key=>play([0x90,key,90]));
    if(at)timers.push(setTimeout(down,at));else down();
    at+=beats*phrase.beatMs;
    timers.push(setTimeout(()=>keys.forEach(key=>play([0x80,key,0])),at-40));
   }
   return;
  }
  const splitNotes=selected.zones.map((z,i)=>Math.max(z.lo??0,Math.min(z.hi??127,selected.previewNote??(i?76:60))));
  splitNotes.forEach((key,i)=>{timers.push(setTimeout(()=>play([0x90,key,90]),i*420),setTimeout(()=>play([0x80,key,0]),i*420+340));});
 }
 preview.onclick=()=>audition();
 window.addEventListener('pagehide',()=>{cancelCues();void activate('off');});
 return {choose,holdCue,cancelCues,setLevel,get catalog(){return book||readPatches();}};
}
root.MeleteFullPracticeKeys={bind};
})(globalThis);
