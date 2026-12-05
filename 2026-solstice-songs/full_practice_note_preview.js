/* One held note at a time, independent of the backing transport. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();else root.MeleteScorePreview=factory();
})(globalThis,function(){
'use strict';
function closest(items,cost){
 let pick=null,best=Infinity;
 for(const item of items){const d=cost(item);if(d<best){pick=item;best=d;}}
 return pick;
}
function bind(body,{hit,preview,tap,midi=el=>Number(el.dataset.scoreMidi),selector='[data-score-midi]'}){
 const doc=body.ownerDocument,win=doc.defaultView;
 let press=null,playing=null,hover=null,key=null,block=false;
 function light(el){if(el!==hover){hover?.classList.remove('singer-nearest');hover=el;el?.classList.add('singer-nearest');}}
 function sound(el,tail=0){
  if(el===playing)return;
  const old=playing&&midi(playing);playing?.classList.remove('singer-probing');playing=el;el?.classList.add('singer-probing');
  const pitch=el&&midi(el);if(old!==pitch)preview(pitch,tail);
 }
 function cancel(tail=0){
  const id=press?.id;press=key=null;
  if(id!=null){block=true;if(body.hasPointerCapture(id))body.releasePointerCapture(id);}
  body.classList.remove('score-sweeping');sound(null,tail);light(null);
 }
 win.addEventListener('pointerdown',e=>{if(press&&e.pointerType==='touch'&&e.pointerId!==press.id)cancel();},true);
 body.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary)return;
  cancel();block=false;const el=hit(e.target,e.clientX,e.clientY,false);if(!el)return;
  press={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,el,drag:false};
  body.setPointerCapture(e.pointerId);light(el);sound(el);
 });
 body.addEventListener('pointermove',e=>{
  if(!press){if(!key&&e.pointerType!=='touch')light(hit(e.target,e.clientX,e.clientY,false));return;}
  if(e.pointerId!==press.id)return;
  const dx=Math.abs(e.clientX-press.x),dy=Math.abs(e.clientY-press.y);
  const el=hit(doc.elementFromPoint(e.clientX,e.clientY),e.clientX,e.clientY,true);
  if(!press.drag&&(Math.hypot(dx,dy)>8||e.pointerType!=='touch'&&el&&el!==press.el)){
   if(e.pointerType==='touch'&&dy>=dx){cancel();return;}
   press.drag=true;body.classList.add('score-sweeping');
  }
  if(press.drag){light(el);sound(el);}
 });
 body.addEventListener('pointerleave',()=>{if(!press&&!key)light(null);});
 win.addEventListener('pointerup',e=>{
  if(press?.id!==e.pointerId)return;
  const el=press.el,short=!press.drag&&e.timeStamp-press.t<250&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<=8;
  cancel(short ? .10 : 0);if(short)tap?.(el);if(e.pointerType!=='touch')light(hit(doc.elementFromPoint(e.clientX,e.clientY),e.clientX,e.clientY,false));
 });
 body.addEventListener('lostpointercapture',e=>{if(press?.id===e.pointerId&&!body.hasPointerCapture(e.pointerId))cancel();});
 win.addEventListener('pointercancel',e=>{if(press?.id===e.pointerId)cancel();});
 body.addEventListener('keydown',e=>{
  if(![' ','Enter'].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey)return;
  const el=e.target.closest(selector)||e.target.querySelector(selector);if(!el)return;
  e.preventDefault();e.stopPropagation();if(e.repeat||key)return;
  cancel();key={code:e.key,el,t:e.timeStamp};light(el);sound(el);
 },true);
 win.addEventListener('keyup',e=>{if(e.key===key?.code){const {el,t}=key;e.preventDefault();cancel();if(e.timeStamp-t<250)tap?.(el);}},true);
 body.addEventListener('focusout',()=>{if(key)cancel();});
 body.addEventListener('click',e=>{if(e.detail&&block){e.preventDefault();e.stopImmediatePropagation();}block=false;},true);
 body.addEventListener('selectstart',e=>{if(press)e.preventDefault();});
 // A pointer no longer identifies the same note after scrolling. A keyboard
 // press still belongs to its focused note, even when focus scrolls it into view.
 doc.addEventListener('scroll',e=>{if(press&&(e.target.contains?.(body)||body.contains(e.target)))cancel();},{capture:true,passive:true});
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)cancel();});win.addEventListener('blur',()=>cancel());
 return ()=>cancel();
}
function label(el,pitch,measure){
 el.dataset.scoreMidi=pitch;
 el.setAttribute('aria-label',(String(measure)==='0'?'Pickup':'Measure '+measure)+', '+['C','C sharp','D','E flat','E','F','F sharp','G','A flat','A','B flat','B'][pitch%12]+(Math.floor(pitch/12)-1));
 el.setAttribute('role','button');
}
// alphaTab's printed boxes identify separate heads in a chord. A SMuFL text
// element's full font box also covers neighbouring pitches, so don't hit-test that box.
function alphaIndex(ink,lookup,labels){
 const systems=[],groups=new Map();
 for(const group of ink.querySelectorAll('g[class^="b"]'))if(/^b\d+$/.test(group.getAttribute('class')))
  groups.set(Number(group.getAttribute('class').slice(1)),group);
 for(const system of lookup?.staffSystems||[]){
  let focus=false;const bars=[];
  for(const master of system.bars){
   const staves=[];
   for(const staff of master.bars){
    const attacks=[];
    for(const beat of staff.beats){
     const b=beat.beat,group=groups.get(b.id);
     if(group)group.dataset.notationBar=labels?.[master.index]??master.index+1;
     if(b.isEmpty||b.voice.bar.simileMark)continue;
     const heads=(beat.notes||[]).filter(n=>n.noteHeadBounds&&!n.note.isPercussion).sort((a,z)=>a.noteHeadBounds.y-z.noteHeadBounds.y);
     const glyphs=[...(groups.get(b.id)?.querySelectorAll('text')||[])].filter(t=>{
      const v=t.textContent.codePointAt(0);return v>=0xe0a0&&v<=0xe0ff;
     });
     if(glyphs.length>1)glyphs.sort((a,z)=>a.getStartPositionOfChar(0).matrixTransform(a.getCTM()).y-z.getStartPositionOfChar(0).matrixTransform(z.getCTM()).y);
     const targets=[];
     for(const [j,n] of heads.entries()){
      const el=glyphs[j],p=n.note.realValue;if(!el||!Number.isInteger(p)||p<0||p>127)continue;
      label(el,p,labels?.[master.index]??master.index+1);el.setAttribute('tabindex',focus?'-1':'0');focus=true;
      const box=n.noteHeadBounds;targets.push({el,box,x:box.x+box.w/2,y:box.y+box.h/2});
     }
     if(targets.length||b.isRest)attacks.push({x:targets.length?targets[0].x:beat.onNotesX,targets});
    }
    if(staff.visualBounds)staves.push({box:staff.visualBounds,attacks});
   }
   bars.push({box:master.realBounds,staves});
  }
  systems.push({box:system.realBounds,bars});
 }
 const inside=(v,x,w)=>v>=x&&v<=x+w;
 return (target,cx,cy)=>{
  if(!target||!ink.contains(target)||!target.closest('svg'))return null;
  const rect=ink.getBoundingClientRect(),x=cx-rect.left,y=cy-rect.top;
  const sys=systems.find(s=>inside(y,s.box.y,s.box.h));
  const bar=sys?.bars.find(m=>inside(x,m.box.x,m.box.w));if(!bar)return null;
  const distance=n=>(n.x-x)**2+(n.y-y)**2;
  const direct=bar.staves.flatMap(s=>s.attacks.flatMap(a=>a.targets)).filter(n=>inside(x,n.box.x-1,n.box.w+2)&&inside(y,n.box.y-1,n.box.h+2));
  if(direct.length)return closest(direct,distance).el;
  const t=target.closest('text');
  if(t&&!t.hasAttribute('data-score-midi'))return null;
  const s=closest(bar.staves,({box})=>Math.max(box.y-y,0,y-box.y-box.h)*1000+Math.abs(y-box.y-box.h/2));
  const a=s&&closest(s.attacks,a=>Math.abs(a.x-x));
  return a&&closest(a.targets,distance)?.el||null;
 };
}
return {bind,closest,label,alphaIndex};
});
