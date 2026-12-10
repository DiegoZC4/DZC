/* Follow the source clock, never infer lyric timing from scroll distance. */
(function(root){
'use strict';
function activeRow(rows,time){return rows.findLast(row=>row.at<=time)||rows[0]||null;}
function notationMeasure(part,plan,index){
 const n=plan.bars[index]?.n;if(!Number.isInteger(n))return null;
 if(part?.readingBars){
  const range=part.readingBars.find(([first,last])=>first<=n&&n<=last);
  return range?range[2]+n-range[0]:null;
 }
 if(part?.repeatAtVerse){
  const i=plan.verses.findLast(i=>i<=index);if(i==null)return null;
  const offset=n-plan.bars[i].n;
  return offset<part.sections.reduce((sum,s)=>sum+s.bars.length,0)?(part.firstBar||1)+offset:null;
 }
 return n;
}
function scrollDelta(rect,top,bottom,center=false){
 const height=bottom-top;
 if(height<=0)return 0;
 if(!center&&rect.top>=top+8&&rect.bottom<=bottom-Math.min(48,height*.15))return 0;
 return rect.top-(top+Math.max(0,height-rect.height)*(center ? .5 : .28));
}
function revealInPane(pane,target,pages){
 if(!target||pane.hidden||!pane.contains(target)||!target.getClientRects().length)return false;
 if(pages){pages.fit();if(pages.show(target))return true;}
 const win=pane.ownerDocument.defaultView;
 let port=pane;
 while(port&&!(port.scrollHeight>port.clientHeight+1&&/auto|scroll/.test(win.getComputedStyle(port).overflowY)))port=port.parentElement;
 if(!port)return true;
 const box=port.getBoundingClientRect(),header=pane.querySelector(':scope > header');
 const inset=header&&win.getComputedStyle(header).position==='sticky'?header.offsetHeight:0;
 const top=Math.max(0,box.top)+inset,bottom=Math.min(win.innerHeight,box.bottom);
 if(bottom<=top)return false;
 const delta=scrollDelta(target.getBoundingClientRect(),top,bottom);
 if(Math.abs(delta)>1)port.scrollBy({top:delta,behavior:'instant'});
 return true;
}
function scrollPort(pane){
 if(!pane||!pane.getClientRects().length)return null;
 for(let p=pane;p;p=p.parentElement){
  if(p.scrollHeight>p.clientHeight+1&&/auto|scroll/.test(getComputedStyle(p).overflowY))return p;
 }
 const root=pane.ownerDocument.scrollingElement;
 return root?.scrollHeight>root?.clientHeight+1?root:null;
}
let pedalGlide=null;
function clearPedalGlide(){pedalGlide?.events.abort();pedalGlide=null;}
function pedalPage(pane,pages,direction){
 if(pages?.count>1)return pages.step(direction);
 const port=scrollPort(pane);if(!port)return false;
 const doc=pane.ownerDocument,win=doc.defaultView;
 const reduced=win.matchMedia('(prefers-reduced-motion: reduce)').matches;
 // Count quick taps from the intended landing, not a frame halfway through a turn.
 const pending=pedalGlide?.pane===pane&&pedalGlide.port===port?pedalGlide:null;
 const step=Math.max(1,Math.round(win.innerHeight*.35));
 const top=Math.max(0,Math.min(port.scrollHeight-port.clientHeight,(pending?.top??port.scrollTop)+direction*step));
 if(!reduced&&pending?.top===top)return true;
 clearPedalGlide();
 if(!reduced&&Math.abs(top-port.scrollTop)>1){
  const events=new AbortController(),options={signal:events.signal,passive:true,capture:true};
  pedalGlide={pane,port,top,events};
  for(const type of ['wheel','pointerdown','visibilitychange'])doc.addEventListener(type,clearPedalGlide,options);
  const source=port===doc.scrollingElement?doc:port;
  source.addEventListener('scroll',()=>{if(Math.abs(port.scrollTop-top)<=1)clearPedalGlide();},options);
 }
 port.scrollTo({top,behavior:reduced?'instant':'smooth'});
 return true;
}
// Geometry is sampled once per layout, never per animation frame. A printed repeat
// starts another run: jump back at the musical boundary, not gradually during the tag.
function readingPlan(rows,top,height,limit,paged=false){
 const runs=[];
 for(const row of rows){
  let run=runs.at(-1),prev=run?.at(-1);
  if(!Number.isFinite(row.at)||!Number.isFinite(row.pos))continue;
  if(prev&&Math.abs(row.pos-prev.pos)<(paged ? .5 : 3))continue;
  if(!run||row.pos<prev.pos){run=[];runs.push(run);}
  run.push(row);
 }
 if(!runs.length)return null;
 const clamp=y=>Math.min(limit,Math.max(0,y));
 const initial=rows.find(r=>r.pos>=top-(paged?0:1))?.at??0;
 const from=(paged?top>0:top>1)?initial:0;
 const segments=runs.map((run,i)=>{
  const a=i?clamp(run[0].pos):clamp(top),z=i===runs.length-1?limit:clamp(run.at(-1).pos-height*.4);
  const gate=run.find(r=>r.pos>=a+height*.60)?.at??run.at(-1).at;
  // Aim to have the last page settled with ten lines left, but never
  // scroll a line out of sight before it is due on a short screen.
  const arrive=run.find((r,j)=>j>=run.length-10&&r.pos>=z)?.at??run.at(-1).at;
  return {run,a,z:Math.max(a,z),gate,arrive:Math.max(gate,arrive)};
 });
 return {from,position(time){
  const seg=segments.findLast(s=>s.run[0].at<=time)||segments[0];
  if(paged)return (seg.run.findLast(r=>r.at<=time)||seg.run[0]).pos;
  if(time<=seg.gate)return seg.a;
  const f=Math.min(1,(time-seg.gate)/Math.max(.01,seg.arrive-seg.gate));
  return clamp(seg.a+(seg.z-seg.a)*f);
 }};
}
class Follower{
 constructor(body,button){
  this.body=body;this.button=button;this.win=body.ownerDocument.defaultView;
  this.main=body.closest?.('main');
  this.rows=[];this.active=false;this.detached=false;this.target=null;this.automaticUntil=0;this.manualUntil=0;this.lastCheck=0;
  const now=()=>this.win.performance.now();
  this.intent=()=>{
   if(!this.active)return;
   this.detached=true;this.automaticUntil=0;this.manualUntil=now()+180;
   // A real gesture interrupts an in-flight programmatic scroll immediately.
   body.scrollTo({top:body.scrollTop,behavior:'instant'});
   const outer=this.outer();outer.scrollTo({top:outer===this.win?outer.scrollY:outer.scrollTop,behavior:'instant'});
  };
  const scroll=()=>{
   if(!this.active||now()<this.automaticUntil)return;
   this.manualUntil=now()+180;this.detached=!!this.direction();this.updateReturn();
  };
  body.addEventListener('scroll',scroll,{passive:true});
  this.main?.addEventListener('scroll',()=>{if(this.outer()===this.main)scroll();},{passive:true});
  this.win.addEventListener('scroll',scroll,{passive:true});
  this.win.addEventListener('wheel',e=>{
   if(e.deltaY&&!e.defaultPrevented&&!e.ctrlKey)this.intent();
  },{passive:true});
  let pointer=null;
  this.win.addEventListener('pointerdown',e=>{
   pointer=body.contains(e.target)||!e.target.closest('button,input,select,a,[role=spinbutton]')?{x:e.clientX,y:e.clientY}:null;
   if(e.target===body&&e.clientX>body.getBoundingClientRect().right-16)this.intent();
  },{passive:true});
  this.win.addEventListener('pointermove',e=>{
   if(pointer&&Math.abs(e.clientY-pointer.y)>8){this.intent();pointer={x:e.clientX,y:e.clientY};}
  },{passive:true});
  for(const name of ['pointerup','pointercancel'])this.win.addEventListener(name,()=>{pointer=null;},{passive:true});
  button.onclick=()=>{if(this.active&&this.target){this.detached=false;this.manualUntil=0;this.pan(true,true);this.hideReturn();}};
 }
 nested(){return /auto|scroll/.test(this.win.getComputedStyle(this.body).overflowY)&&this.body.scrollHeight>this.body.clientHeight+1;}
 outer(){return this.main?.contains(this.body)&&/auto|scroll/.test(this.win.getComputedStyle(this.main).overflowY)?this.main:this.win;}
 bounds(){
  const owner=this.nested()?this.body:this.outer(),box=owner===this.win?null:owner.getBoundingClientRect();
  return {top:Math.max(12,box?.top??0),bottom:Math.min(this.win.innerHeight-12,box?.bottom??this.win.innerHeight)};
 }
 direction(){
  if(!this.target)return null;
  if(this.pages?.paper?.contains(this.target)){
   const delta=this.pages.pageOf(this.target)-this.pages.index;return delta<0?'up':delta>0?'down':null;
  }
  const rect=this.target.getBoundingClientRect(),{top,bottom}=this.bounds();
  if(rect.top<top)return 'up';if(rect.bottom>bottom)return 'down';return null;
 }
 hideReturn(){this.button.hidden=true;this.button.tabIndex=-1;this.button.setAttribute('aria-hidden','true');}
 updateReturn(){
  const direction=this.active&&this.detached&&this.direction();
  if(!direction){this.hideReturn();return;}
  const where=this.pages?.count>1?'on page '+(this.pages.pageOf(this.target)+1):direction==='up'?'above':'below',box=this.body.getBoundingClientRect();
  this.button.hidden=false;this.button.tabIndex=0;this.button.setAttribute('aria-hidden','false');
  this.button.dataset.direction=direction;
  this.button.title='Return to current lyrics '+where;this.button.setAttribute('aria-label',this.button.title);
  this.button.style.left=Math.max(24,Math.min(this.win.innerWidth-24,(box.left+box.right)/2))+'px';
 }
 pan(center=false,explicit=false){
  if(!this.target)return;
  if(this.pages?.show(this.target))return;
  const rect=this.target.getBoundingClientRect();let {top,bottom}=this.bounds();
  const nested=this.nested(),box=this.body.getBoundingClientRect();
  // Listening should follow inside the lyric pane without pulling the mixer offscreen.
  if(!rect.height||this.paneOnly&&!explicit&&(!nested||bottom-top<80))return;
  const behavior=this.win.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
  if(nested&&bottom-top<80){
   this.automaticUntil=this.win.performance.now()+800;
   this.outer().scrollBy({top:box.top-24,behavior});top=box.top;bottom=box.bottom;
  }
  const amount=scrollDelta(rect,top,bottom,center);
  if(Math.abs(amount)>1){
   this.automaticUntil=this.win.performance.now()+800;
   (nested?this.body:this.outer()).scrollBy({top:amount,behavior});
  }
 }
 reset(rows=[]){
  this.target?.classList.remove('is-recording-line');this.target=null;this.rows=rows;
  this.active=false;this.detached=false;this.automaticUntil=0;this.manualUntil=0;this.lastCheck=0;this.hideReturn();
 }
 update(time,running,paneOnly=false){
  this.paneOnly=paneOnly;
  if(!running||!this.rows.length){
   this.target?.classList.remove('is-recording-line');this.target=null;this.active=false;this.hideReturn();return;
  }
  const start=!this.active;this.active=true;
  if(start){this.detached=false;this.manualUntil=0;}
  const target=activeRow(this.rows,time)?.el;
  const changed=target!==this.target;
  if(changed){this.target?.classList.remove('is-recording-line');this.target=target;target?.classList.add('is-recording-line');}
  const now=this.win.performance.now();
  if(!start&&!changed&&now-this.lastCheck<100)return;
  this.lastCheck=now;
  if(this.detached||now<this.manualUntil){this.updateReturn();return;}
  this.hideReturn();
  if(start||now>=this.automaticUntil)this.pan(start);
 }
}
root.MeleteFullPracticeLyricFollow={Follower,activeRow,scrollDelta,revealInPane,notationMeasure,scrollPort,pedalPage,readingPlan};
if(typeof module!=='undefined')module.exports=root.MeleteFullPracticeLyricFollow;
})(globalThis);
