import {parseKey,keyCode,readSettings,shareURL,Session,nearestNote,errorColor,clamp,geometry,PitchCamera,METRICS,HISTORY,DEFAULT_KEY} from './core.mjs';
import {Metronome,microphoneMessage} from './capture.mjs';
import {pitchLabels,setupWheel,setupAxis,setupTips,setupFullscreen,guardNumberTouches} from './controls.mjs';
import {countFrom,countURL,TunerCapture,dialReadings} from './polyphonic.mjs';
import {mountDials,drawRoll} from './dials.mjs';
import {intervals} from './double-stops/tracking.mjs';

const $=id=>document.getElementById(id), STORAGE='melete:intonation:v1';
let saved={};
try{saved=JSON.parse(localStorage.getItem(STORAGE))||{};}catch{}
const params=new URLSearchParams(location.search),initialCount=countFrom(location.search);
let count=initialCount??1,legacy={};
try{legacy=JSON.parse(localStorage.getItem('melete.double-stops.1'))||{};}catch{}
const prefs=readSettings(location.search,saved),session=new Session(prefs.scale,count),camera=new PitchCamera();
const reference=Number(params.get('a4')??saved.a4??legacy.a4??440),lock=params.get('interval')??saved.interval??legacy.interval;
prefs.a4=Number.isInteger(reference)&&reference>=400&&reference<=480?reference:440;
prefs.mode=(params.get('tuning')??saved.mode??legacy.mode)==='notes'?'notes':'pure';
prefs.interval=intervals.some(i=>String(i.step)===lock)?lock:'auto';
const canvas=$('contour'),ctx=canvas.getContext('2d'),plot=$('plot');
let busy=false,action=0,refreshId=0,wakeLock,width=0,height=0;
let span=prefs.span,density=prefs.density,lastPaint=0,statsAt=0,frameId,dirty=true,colors={};
let failure='',retryKind='',blockedByDenial=false,paused=params.get('listen')==='0',reviewTime=0,paintDials=null,rollView=null;
let labels=pitchLabels(prefs.scale);
const noteName=m=>labels[(m%12+12)%12]+(Math.floor(m/12)-1);
const metro=new Metronome(),capture=new TunerCapture({sample:observe,level:meter,changed:captureChanged,failed:e=>failed(e),skipSilentWindows:true});
capture.configure(count);
const time=()=>paused?reviewTime:session.seconds;
const hideTips=setupTips($('app'),$('settingsTooltip'));
guardNumberTouches($('app'));
const range=(a,b,step=1)=>Array.from({length:Math.floor((b-a)/step)+1},(_,i)=>a+i*step);
const controls={};
function persist(){
  try{localStorage.setItem(STORAGE,JSON.stringify({...prefs,key:keyCode(prefs.scale),scale:undefined,error:undefined,deviceChosen:!!saved.deviceChosen}));}catch{}
}
function syncURL(){
  const url=new URL(countURL(shareURL(location.href,prefs.scale,prefs.speed),count));url.searchParams.delete('listen');
  for(const [k,v,needed] of [['a4',prefs.a4,prefs.a4!==440],['tuning',prefs.mode,prefs.mode!=='pure'],['interval',prefs.interval,prefs.interval!=='auto'&&prefs.mode==='pure']]){
    if(count>1&&needed)url.searchParams.set(k,v);else url.searchParams.delete(k);
  }
  history.replaceState(null,'',url);
}
function panel(open,focus=false){
  $('gear').setAttribute('aria-expanded',String(open));$('settings').hidden=!open;
  hideTips();if(open)axisUI();
  if(focus)(open?$('device'):$('gear')).focus({preventScroll:true});
}
$('gear').onclick=()=>panel($('settings').hidden);
document.addEventListener('pointerdown',e=>{
  if(!$('settings').hidden&&!$('settings').contains(e.target)&&!$('gear').contains(e.target))panel(false);
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('settings').hidden){e.preventDefault();panel(false,true);}});
function notice(text='',kind=''){
  retryKind=kind;$('error').textContent=text;$('notice').hidden=!text;
  $('retry').hidden=!kind;$('retry').textContent=kind==='resume'?'Enable audio':kind==='scale'?'Use default scale':'Retry';
}
function status(text){if($('status').textContent!==text)$('status').textContent=text;}
function meter(level){
  if($('settings').hidden)return;
  $('meter').firstElementChild.style.transform='scaleX('+level.percent/100+')';
  $('meter').setAttribute('aria-valuenow',level.db.toFixed(0));$('meter').classList.toggle('clipping',level.state==='clipping');
  if(!busy)status(level.state==='clipping'?'Clipping':level.state==='silent'?'No signal':level.state==='muted'?'Mic muted':'Listening');
}
function syncClick(){
  $('click').setAttribute('aria-pressed',String(prefs.click));
  invalidate();
  void metro.set(capture.active?capture.context:null,prefs.click?prefs.bpm:null).catch(()=>{
    prefs.click=false;persist();$('click').setAttribute('aria-pressed','false');notice('Click audio is unavailable in this browser.');
  });
}
function captureChanged(){
  if(capture.active){if(retryKind==='resume')notice();status('Listening');}
  else if(capture.track&&!document.hidden&&!failure){session.interrupt();capture.tracker?.reset();notice('Your browser needs a tap to start audio.','resume');status('Waiting for audio');}
  syncClick();invalidate();
}
function failed(e){
  stop();failure=e.name||'Error';blockedByDenial=e.name==='NotAllowedError';status('Input unavailable');
  notice(microphoneMessage(e),'retry');void devices();
}
async function devices(){
  const id=++refreshId;if(!navigator.mediaDevices?.enumerateDevices)return;
  try{
    const list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput');if(id!==refreshId)return;
    if(!saved.deviceChosen&&!prefs.device)prefs.device=list.find(d=>/samson|g[- ]track/i.test(d.label)&&!['default','communications'].includes(d.deviceId))?.deviceId||'';
    const choices=[new Option('System default','')];
    list.filter(d=>d.deviceId&&!['default','communications'].includes(d.deviceId)).forEach((d,i)=>choices.push(new Option(d.label||'Microphone '+(i+1),d.deviceId)));
    if(prefs.device&&!choices.some(o=>o.value===prefs.device))choices.push(new Option('Selected microphone (unavailable)',prefs.device));
    $('device').replaceChildren(...choices);$('device').value=prefs.device;
  }catch{status('Input list unavailable');}
}
async function start(){
  if(paused||prefs.error||document.hidden||busy||capture.track)return;
  const token=++action;busy=true;failure='';notice();status('Connecting');
  try{
    if(!await capture.start(prefs.device,0)||token!==action)return;
    await devices();if(token!==action)return;
    if(!saved.deviceChosen&&prefs.device&&capture.track.getSettings().deviceId!==prefs.device){
      session.interrupt();
      if(!await capture.start(prefs.device,0)||token!==action)return;
    }
    persist();blockedByDenial=false;captureChanged();
    try{const lock=await navigator.wakeLock?.request('screen');if(token===action)wakeLock=lock;else await lock?.release();}catch{}
  }catch(e){if(token===action)failed(e);}
  finally{if(token===action)busy=false;}
}
function stop(){
  action++;busy=false;metro.stop();capture.stop();void wakeLock?.release().catch(()=>{});wakeLock=null;
  session.interrupt();$('meter').firstElementChild.style.transform='scaleX(0)';$('meter').setAttribute('aria-valuenow','-60');invalidate();
}
$('retry').onclick=()=>{if(retryKind==='scale')setKey(DEFAULT_KEY);else if(retryKind==='resume')capture.resume();else{blockedByDenial=false;void start();}};
const unlock=()=>{if(capture.track&&!capture.active)capture.resume();};
document.addEventListener('pointerup',unlock);document.addEventListener('keydown',unlock);
function restore(){if(!document.hidden&&!blockedByDenial&&!failure)void start();invalidate();requestPaint();}
document.addEventListener('visibilitychange',()=>document.hidden?stop():restore());
window.addEventListener('pagehide',stop);window.addEventListener('pageshow',restore);
navigator.mediaDevices?.addEventListener('devicechange',async()=>{
  await devices();if(failure==='NotFoundError'&&!document.hidden&&!blockedByDenial)void start();
});
$('device').onchange=()=>{prefs.device=$('device').value;saved.deviceChosen=true;persist();stop();blockedByDenial=false;void start();};

function updateScale(){
  session.setScale(prefs.scale);invalidate();syncHistory();paintStats();
}
function setKey(code){
  try{
    const scale=parseKey(code),changed=keyCode(scale)!==keyCode(prefs.scale),invalid=!!prefs.error;
    prefs.scale=scale;prefs.key=keyCode(scale);prefs.error='';labels=pitchLabels(scale);
    if(!failure&&retryKind!=='resume')notice();
    syncNotes();if(changed||invalid)updateScale();
    syncURL();persist();invalidate();if(invalid&&!blockedByDenial&&!failure)void start();
  }catch(e){prefs.error=e.message;stop();notice('The practice link has an invalid scale.','scale');}
}
const syncNotes=setupWheel($('wheel'),()=>prefs.scale,scale=>setKey(keyCode(scale)),feedback);
const syncAxis=setupAxis($('axisMode'),id=>{
  if(id===prefs.axis)return;
  // Both controls use the shared discrete number scale. Preserve current zoom
  // to its nearest representable value when changing which unit is held fixed.
  prefs[id]=controls[id].value();prefs.axis=id;axisUI();persist();
});
function axisUI(){
  ({span,density}=geometry(Math.max(1,height-37),prefs));
  for(const [id,v] of [['density',density],['span',span]]){
    if(!controls[id])continue;
    controls[id].setValue(v,false);$(id).hidden=prefs.axis!==id;
  }
  syncAxis(prefs.axis);invalidate();
}
function number(id,field,values,def,increment,suffix,pixels,onChange){
  const b=$(id);b.dataset.value=prefs[field];
  const c=controls[field]=MeleteDragNumber(b,{values,defaultValue:def,clickStep:increment,pixelsPerStep:pixels,format:v=>v+suffix,aria:v=>v+suffix,onHold:()=>c.setValue(def)});
  b.oninput=()=>{prefs[field]=c.value();onChange();persist();invalidate();};
}
number('speed','speed',range(25,300,25),100,25,' px/s',9,syncURL);
number('density','density',range(4,192),24,1,'',5,axisUI);
number('span','span',range(2,96),24,1,'',6,axisUI);
number('windowSize','window',range(1,HISTORY),10,1,' s',5,()=>paintStats());
number('bpm','bpm',range(30,240),90,5,' BPM',4,syncClick);
number('reference','a4',range(400,480),440,1,' Hz',6,()=>{syncURL();voiceUI(false);});
const syncTuning=setupAxis($('tuningMode'),mode=>{
  prefs.mode=mode;voiceUI(false);syncURL();persist();
},prefs.mode);
for(const {step,name} of intervals)$('interval').add(new Option(name,String(step)));
$('interval').value=prefs.interval;
$('interval').onchange=()=>{prefs.interval=$('interval').value;syncURL();persist();invalidate();};
const syncVoiceMode=setupAxis($('voiceCount'),value=>setCount(Number(value)),String(count));
function voiceUI(remount){
  const poly=count>1;$('app').dataset.poly=String(poly);
  for(const id of ['polyStage','rollHeading','chordSettings'])$(id).hidden=!poly;
  $('statsSettings').hidden=poly;$('scaleLabel').textContent=poly?'Roll highlights':'Scale';
  $('lockSetting').hidden=count!==2;$('interval').disabled=prefs.mode!=='pure';
  $('rollRef').textContent='A4 = '+prefs.a4+' Hz';
  syncVoiceMode(String(count));
  if(remount)paintDials=poly?mountDials($('dialBank')):null;
  if(!poly)$('dialBank').replaceChildren();
  syncTuning(prefs.mode);statsUI();
  canvas.setAttribute('aria-label',poly?'Piano roll of measured pitches, one color per tuning dial':'Pitch contour against the allowed A440 notes');
  invalidate();
}
function setCount(n){
  if((n!==1&&n!==2)||n===count)return;
  stop();count=n;session.reserveVoices(n);capture.configure(n);camera.reset();rollView=null;
  voiceUI(true);syncURL();syncHistory();
  if(!paused&&!failure&&!blockedByDenial)void start();
}
function statsUI(){
  for(const id of METRICS){const on=prefs.metrics.includes(id);document.querySelector('[data-stat="'+id+'"]').setAttribute('aria-pressed',String(on));
    document.querySelector('[data-metric="'+id+'"]').hidden=!on;}
  $('readouts').hidden=count>1||!prefs.metrics.length;
}
for(const b of document.querySelectorAll('[data-stat]'))b.onclick=()=>{const k=b.dataset.stat;
  prefs.metrics=prefs.metrics.includes(k)?prefs.metrics.filter(s=>s!==k):[...prefs.metrics,k];statsUI();paintStats();persist();};
function followUI(){$('follow').setAttribute('aria-pressed',String(prefs.follow));}
$('follow').onclick=()=>{prefs.follow=!prefs.follow;camera.bin=[];camera.trail=[];followUI();persist();invalidate();};
$('click').onclick=()=>{prefs.click=!prefs.click;capture.resume();syncClick();persist();};
$('share').onclick=async()=>{
  syncURL();
  try{await navigator.clipboard.writeText(location.href);feedback('Practice link copied.');}
  catch{feedback('Copy the practice link from the address bar.');}
};
let feedbackTimer;
function feedback(message){
  clearTimeout(feedbackTimer);$('feedback').hidden=false;$('feedback').textContent=message;
  feedbackTimer=setTimeout(()=>{$('feedback').hidden=true;},2600);
}
setupFullscreen($('fullscreen'),()=>{panel(false);$('fullscreenFallback').hidden=true;},()=>{
  panel(false);$('fullscreenFallback').hidden=false;$('openTab').href=location.href;
});
$('openTab').onclick=()=>{if(!paused)setPaused(true);};
$('dismissFullscreen').onclick=()=>{$('fullscreenFallback').hidden=true;};
function pauseUI(){
  const b=$('pause'),action=paused?'Resume listening':'Pause listening';
  b.setAttribute('aria-pressed',String(paused));b.setAttribute('aria-label',action);b.dataset.help=action;
  const i=document.createElement('i');i.dataset.lucide=paused?'play':'pause';b.replaceChildren(i);lucide.createIcons();
  $('historyBar').hidden=!paused;canvas.tabIndex=paused?0:-1;
}
function setPaused(next){
  if(next===paused)return;
  paused=next;
  if(paused){
    reviewTime=session.seconds;stop();
    if(retryKind==='resume')notice();
    status('Paused');
  }else{
    reviewTime=session.seconds;blockedByDenial=false;camera.bin=[];camera.trail=[];camera.first=true;
    void start();
  }
  pauseUI();syncHistory();paintStats();invalidate();
}
const stamp=s=>{
  const n=Math.max(0,Math.round(s));
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
};
function syncHistory(){
  if(!paused)return;
  const bar=$('history'),lo=session.length?session.earliest:0,hi=session.seconds;
  reviewTime=clamp(reviewTime,lo,hi);bar.min=lo;bar.max=hi;bar.value=reviewTime;bar.disabled=hi<=lo;
  const age=Math.max(0,hi-reviewTime);const label=age<.05?'Latest':'\u2212'+stamp(age);
  $('position').textContent=label;bar.setAttribute('aria-valuetext',age<.05?'Latest pitch':stamp(age)+' before latest');
}
function seek(next){
  if(!paused||!session.length)return;
  reviewTime=clamp(next,session.earliest,session.seconds);
  if(prefs.follow){
    for(let i=session.lowerBound(reviewTime+.000001)-1;i>=0;i--){
      const f=session.at(i);if(f.time<reviewTime-Math.max(.2,(width-72)/prefs.speed))break;
      if(f.cents!==null){const p=f.cents/100;
        if(Math.abs(p-camera.center)>span*.38)camera.center=camera.target=p;break;}
    }
  }
  syncHistory();paintStats();invalidate();
}
$('pause').onclick=()=>setPaused(!paused);
$('history').oninput=()=>seek(Number($('history').value));
lucide.createIcons();pauseUI();voiceUI(true);followUI();syncClick();
function observe(frame){
  if(paused)return;
  const stored=session.append(frame,{metronome:prefs.click});
  if(!stored)return;
  if(prefs.click&&metro.node)session.recordBeats(stored.time,frame.audioTime,metro.firstBeat,60/metro.bpm,metro.epoch);
  invalidate();
  if(count===1&&prefs.follow)camera.observe(stored.cents===null?null:stored.cents/100,stored.time,span,Math.max(.2,(width-72)/prefs.speed));
}
function paintStats(){
  if(count>1)return;
  const now=time();
  if(prefs.metrics.length){const stats=session.statistics(now,prefs.window);
    for(const id of prefs.metrics)$(id).textContent=stats[id]===null?'--':stats[id].toFixed(1)+(id==='within'?'%':' \u00a2');}
  const i=paused?Math.max(0,session.lowerBound(now+.000001)-1):session.lowerBound(now+.000001)-1;
  const f=i>=0&&(paused||capture.active)?session.at(i):null;
  const current=f&&now-f.time<.3?nearestNote(f.cents,prefs.scale):null;
  $('note').textContent=current?noteName(current.midi):'--';
  $('cents').textContent=current?(current.error>0?'+':'')+current.error.toFixed(1)+' \u00a2':'-- \u00a2';
  $('cents').style.color=current?errorColor(current.error):'var(--muted)';
}
function palette() {
  const style = getComputedStyle(document.documentElement);
  colors = Object.fromEntries(['bg','text','muted','band','line','grid','halo','focus','keyDark','keyLight'].map(k => [k, style.getPropertyValue('--' + k).trim()]));
  colors.voices=[0,1].map(i=>style.getPropertyValue('--voice'+i).trim());
  invalidate();
}
function resize() {
  const bounds = plot.getBoundingClientRect(); width = Math.max(1, bounds.width); height = Math.max(1, bounds.height);
  const ratio = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.ceil(width * ratio); canvas.height = Math.ceil(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  axisUI();
}
new ResizeObserver(resize).observe(plot);
new ResizeObserver(()=>{$('app').style.setProperty('--toolbar-h',$('toolbar').offsetHeight+'px');}).observe($('toolbar'));
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', palette);
palette(); resize();
let drag;
canvas.addEventListener('pointerdown', e => {
  if (drag || e.button !== 0) return;
  drag = {id:e.pointerId,x:e.clientX,y:e.clientY,center:rollView?.center??camera.center,step:rollView?.step??density,time:reviewTime,axis:''};canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.axis){
    if(Math.max(Math.abs(dx),Math.abs(dy))<4)return;
    drag.axis=paused&&Math.abs(dx)>Math.abs(dy)?'time':'pitch';
  }
  if(drag.axis==='time'){seek(drag.time-dx/prefs.speed);return;}
  prefs.follow = false; camera.first=false;camera.center=camera.target=clamp(drag.center+(e.clientY-drag.y)/drag.step,24,112);
  followUI();invalidate();
});
const endDrag = () => { if (drag?.axis==='pitch') persist(); drag = null; };
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('lostpointercapture', endDrag);
canvas.addEventListener('wheel',e=>{
  if(!paused||e.ctrlKey||e.metaKey)return;
  const delta=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
  if(!delta)return;e.preventDefault();
  seek(reviewTime+delta*(e.deltaMode===1?16:e.deltaMode===2?width:1)/prefs.speed);
},{passive:false});
canvas.addEventListener('keydown',e=>{
  if(!paused||!['Home','End','ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();seek(e.key==='Home'?session.earliest:e.key==='End'?session.seconds:
    reviewTime+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?5:.5));
});

function draw(time) {
  ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, width, height);
  const left = 48, right = width - 24, top = 12, bottom = height - 25;
  const cursor=time;
  if(paused)time=Math.max(time,Math.min(session.seconds,session.earliest+(right-left)/prefs.speed));
  const center=camera.center,step=density,y=midi=>top+(center+span/2-midi)*step;
  const startTime = time - (right - left) / prefs.speed;
  ctx.font = '12px system-ui'; ctx.textBaseline = 'middle';
  if(count>1){
    rollView=drawRoll(ctx,{session,time,start:startTime,left,right,top,bottom,speed:prefs.speed,
      ref:prefs.a4,center,span,follow:prefs.follow,scale:prefs.scale,labels,colors});
    const j=session.lowerBound(cursor+.000001)-1,i=paused?Math.max(0,j):j,f=session.at(i);
    const raw=(paused||capture.active)&&f&&cursor-f.time<.18?session.voicesAt(i):[null,null];
    paintDials(dialReadings(raw,prefs,labels),prefs.mode==='pure');
    const heard=raw.filter(Number.isFinite).length+' / '+count+' notes';
    if($('heard').textContent!==heard)$('heard').textContent=heard;
  }
  else for (let pitch = Math.ceil(center - span / 2); pitch <= center + span / 2; pitch++) {
    const cy = y(pitch), allowed = prefs.scale.includes(((pitch % 12) + 12) % 12);
    if (allowed) {
      ctx.fillStyle = colors.band; ctx.fillRect(left, cy - step * .26, right - left, step * .52);
      ctx.strokeStyle = colors.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(left, cy); ctx.lineTo(right, cy); ctx.stroke();
    } else {
      ctx.strokeStyle = colors.grid; ctx.lineWidth = .5; ctx.beginPath(); ctx.moveTo(left, cy); ctx.lineTo(right, cy); ctx.stroke();
    }
    ctx.fillStyle = allowed ? colors.text : colors.muted; ctx.globalAlpha = allowed ? 1 : .4;
    ctx.textAlign = 'right'; if(pitch%Math.max(1,Math.ceil(14/step))===0)ctx.fillText(noteName(pitch), left - 9, cy); ctx.globalAlpha = 1;
  }
  ctx.save(); ctx.beginPath(); ctx.rect(left, top, right - left, bottom - top); ctx.clip();
  const tickStep = prefs.speed < 60 ? 2 : 1;
  if(prefs.click){
    ctx.strokeStyle=colors.grid;ctx.lineWidth=1;
    for(const beat of session.beatsBetween(startTime,time)){
      const x=right-(time-beat)*prefs.speed;ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.stroke();
    }
  }
  const halo = new Path2D(), paths = new Map(); let previous = null;
  for (let i=count===1?session.lowerBound(startTime-.1):session.length; i<session.length; i++) {
    const frame=session.at(i);if(frame.time>time)break;
    const x=right-(time-frame.time)*prefs.speed;
    if (frame.cents === null) { previous = null; continue; }
    const cy = y(frame.cents / 100);
    const color = errorColor(Math.round(Math.abs(frame.error) / 2) * 2);
    let path = paths.get(color); if (!path) { path = new Path2D(); paths.set(color, path); }
    if (previous && !frame.breakBefore && frame.time - previous.time <= .08 && Math.abs(frame.cents - previous.cents) < 1000) {
      const px = right - (time - previous.time) * prefs.speed, py = y(previous.cents / 100);
      halo.moveTo(px, py); halo.lineTo(x, cy); path.moveTo(px, py); path.lineTo(x, cy);
    } else { path.moveTo(x - .5, cy); path.lineTo(x + .5, cy); }
    previous = frame;
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = colors.halo; ctx.lineWidth = 5; ctx.stroke(halo);
  ctx.lineWidth = 2.2;
  for (const [color, path] of paths) { ctx.strokeStyle = color; ctx.stroke(path); }
  ctx.restore();
  ctx.fillStyle = colors.muted; ctx.font = '10px system-ui'; ctx.textAlign = 'center';
  for (let age = 0; age <= (right - left) / prefs.speed; age += tickStep) ctx.fillText(age ? `-${age}s` : '0s', right - age * prefs.speed, height - 9);
  if(paused && session.length){
    const x=right-(time-cursor)*prefs.speed;ctx.beginPath();ctx.moveTo(x,bottom);
    ctx.lineTo(x-3,bottom+4);ctx.lineTo(x+3,bottom+4);ctx.closePath();ctx.fill();
  }
  if(count===1){ctx.textAlign = 'left';ctx.fillText('A440', 7, height - 9);}
}
function requestPaint() { if (!frameId) frameId = requestAnimationFrame(paint); }
function invalidate(){dirty=true;requestPaint();}
function paint(now) {
  frameId = null;
  if (document.hidden) return;
  const dt = Math.min(.1, (now - lastPaint) / 1000 || .016); lastPaint = now;
  const moving = !paused&&camera.advance(dt,span), t=time();
  if (dirty || moving) {
    draw(t); dirty = false;
  }
  if (now - statsAt > 200) { paintStats(); statsAt = now; }
  if(moving)requestPaint();
}
requestPaint();
if(paused){status('Paused');syncHistory();}
if(initialCount===null){syncURL();feedback('Use one note or double stops. Showing one note.');}
if(prefs.error){notice('The practice link has an invalid scale.','scale');}
else if(!document.hidden)void start();
void devices();

export const app = {prefs,session,capture,metro,setKey,setCount,seek,
  get state() { return {count,busy,paused,reviewTime,center:camera.center,span,density,width,height,active:capture.active}; }};
