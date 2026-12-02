import {DECK,riserPanels} from './model.mjs';
const NS='http://www.w3.org/2000/svg';
function el(tag,attrs={},text){
 const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
 if(text!=null)n.textContent=text;return n;
}
const line=(x1,y1,x2,y2,attrs={})=>el('line',{x1,y1,x2,y2,...attrs});
const text=(x,y,str,attrs={})=>el('text',{x,y,'text-anchor':'middle',fill:'#455c51','font-size':.53,...attrs},str);
const poly=points=>points.map(([x,z])=>x+','+z).join(' ');
const rect=(x,y,width,height,attrs={})=>el('rect',{x,y,width,height,...attrs});
const icon=(id,x,y,size)=>el('use',{href:'./icons.svg#'+id,x:x-size/2,y:y-size/2,width:size,height:size});
function drafting(svg){
 const defs=el('defs'),grid=el('pattern',{id:'feet',width:1,height:1,patternUnits:'userSpaceOnUse'}),
  hatch=el('pattern',{id:'apron',width:.48,height:.48,patternUnits:'userSpaceOnUse'});
 grid.append(el('path',{d:'M1 0H0V1',fill:'none',stroke:'#b6cabb','stroke-width':.026}));
 hatch.append(el('path',{d:'M-.1 .1L.1 -.1M0 .48L.48 0M.38 .58L.58 .38',stroke:'#d9d5c7','stroke-width':.024}));
 defs.append(grid,hatch);svg.append(defs);
 const back=el('g',{'aria-hidden':'true'}),shape={points:poly(DECK)};
 back.append(rect(-15,12,30,9,{fill:'#f1f0e8'}),rect(-15,12,30,9,{fill:'url(#apron)'}),
  el('path',{d:'M-15 12v9h30v-9',fill:'none',stroke:'#aca491','stroke-width':.055,'stroke-dasharray':'.25 .23'}),
  el('polygon',{...shape,fill:'#eaf1e9'}),el('polygon',{...shape,fill:'url(#feet)',stroke:'#486a58','stroke-width':.095}),
  line(0,0,0,12,{stroke:'#8ba090','stroke-width':.035,'stroke-dasharray':'.3 .2'}));
 const dl={stroke:'#899a8c','stroke-width':.04};
 for(const [x1,y1,x2,y2] of [[-15,-1.1,15,-1.1],[-15,-1.39,-15,-.80],[15,-1.39,15,-.8],[16,0,16,12],[15.7,0,16.3,0],[15.7,12,16.3,12],[-9,12.36,9,12.36],[-9,12.17,-9,12.56],[9,12.17,9,12.56]])back.append(line(x1,y1,x2,y2,dl));
 back.append(rect(-1.12,-1.55,2.24,.81,{fill:'#f8faf6'}),text(0,-.93,'30 ft',{class:'dimension','font-weight':650}),
  text(16.63,6.18,'12 ft',{class:'dimension',transform:'rotate(-90 16.63 6.18)','font-weight':650}),
  rect(-1,12.02,2,.73,{fill:'#f1f0e8'}),text(0,12.53,'18 ft',{class:'dimension','font-size':.46,'font-weight':620}),
  text(0,-2.06,'UPSTAGE',{class:'orientation','font-size':.49,'font-weight':680}),
  text(0,21.95,'AUDIENCE',{class:'orientation','font-size':.52,'font-weight':680}),
  text(-14.5,20.65,'LOWER APRON · SCHEMATIC',{'text-anchor':'start','font-size':.43,fill:'#796e59'}));
 svg.append(back);
}
function itemNode(i,selected){
 const g=el('g',{'data-item':i.id,'aria-label':i.label,transform:'translate('+i.x+' '+i.z+')',color:i.color});
 const body=el('g',{transform:'rotate('+i.rot+')'}),w=i.w,d=i.d;
 g.append(el('title',{},i.label),body);
 if(i.kind==='risers'){
  for(const panel of riserPanels(w,d)){
   const shade=panel.connector?'#d9bc80':panel.h>1?'#88af9d':'#b1cfbb';
   body.append(el('polygon',{points:poly(panel.points),fill:shade,stroke:'#3e6857','stroke-width':.065}));
  }
  body.append(text(0,-d/2+d*.17,Math.round(i.h*12)+' in',{class:'tier-height','font-size':.48,'font-weight':650,fill:'#1d4436'}),
   text(0,-d/2+d*.55,Math.round(i.h*6)+' in',{class:'tier-height','font-size':.48,'font-weight':650,fill:'#1d4436'}));
 }else if(i.kind==='row'){
  body.append(rect(-w/2,-d/2,w,d,{rx:.13,stroke:'#728f78',fill:'#e2ebdb','stroke-dasharray':'.25 .12','stroke-width':.055}));
  for(let k=0;k<8;k++)body.append(el('circle',{cx:(k-3.5)*w/8.8,cy:-.18,r:Math.min(w/24,d*.19),fill:'#95b09b'}));
 }else if(i.kind==='keys'){
  body.append(rect(-w/2,-d/2,w,d,{rx:.10,fill:i.color,stroke:'#385266','stroke-width':.06}));
  const kw=w*.88/20,kd=d*.53;
  for(let k=0;k<20;k++)body.append(rect(-.44*w+k*kw,-.04*d,kw-.018,kd,{fill:'#f0f4ef'}));
  for(let k=0;k<19;k++)if(![2,6].includes(k%7))body.append(rect(-.44*w+(k+.74)*kw,-.04*d,kw*.50,kd*.63,{fill:'#284339'}));
 }else if(i.kind==='drums'){
  body.append(rect(-w/2,-d/2,w,d,{rx:.22,fill:'#eee3d4',stroke:'#bea98a','stroke-width':.055}));
  for(const [x,y,r,c] of [[0,.10,.29,'#b97d5a'],[-.29,.03,.13,'#dfc175'],[.29,.11,.16,'#d8b46e'],[-.2,-.22,.13,'#cab3a0'],[.16,-.18,.12,'#d4bdab']]){
   body.append(el('circle',{cx:x*w,cy:y*d,r:r*Math.min(w,d),fill:c,stroke:'#806952','stroke-width':.055}));
  }
 }else if(i.kind==='mic'||i.kind==='vocal'){
  body.append(el('circle',{r:w*.42,fill:'#e8efed',stroke:i.color,'stroke-width':.075}),
   line(-w*.28,d*.21,w*.25,-d*.23,{stroke:i.color,'stroke-width':.07}),
   el('circle',{cx:w*.26,cy:-d*.25,r:w*.095,fill:i.color}));
 }else{
  body.append(rect(-w/2,-d/2,w,d,{rx:.12,fill:i.color,'fill-opacity':.19,stroke:i.color,'stroke-width':.07}));
  body.append(icon(i.icon,0,0,Math.min(1.55,w*.78,d*.77)));
 }
 if(selected)body.append(rect(-w/2-.14,-d/2-.14,w+.28,d+.28,{rx:.12,fill:'none',stroke:'#126c70','stroke-width':.085,'stroke-dasharray':'.25 .13','pointer-events':'none'}));
 const label=i.kind==='mic'?'Mic '+i.short:i.short;
 if(i.kind!=='risers')g.append(text(0,i.kind==='row'?d*.37:d/2+.52,label,{class:'station-label','font-size':i.kind==='mic'?.48:.55,'font-weight':620,fill:'#293e34',stroke:'#f6f8f1','stroke-width':.11,'paint-order':'stroke','stroke-linejoin':'round'}));
 // Include negative space within the footprint in its hit target.
 body.prepend(rect(-w/2,-d/2,w,d,{fill:'transparent'}));
 return g;
}
export function createPlan(svg,{select,move,cancel,nudge}){
 drafting(svg);const layer=el('g');svg.append(layer);
 const defaultCam={x:.15,z:9.8,w:37.8,h:25.8};let cam={...defaultCam},drag=null,lastItems=[],sel=null;
 const points=new Map();let pinch=null;
 function view(){svg.setAttribute('viewBox',[cam.x-cam.w/2,cam.z-cam.h/2,cam.w,cam.h].join(' '));}
 function fit(){cam={...defaultCam};view();}
 function zoomBy(factor,at={x:cam.x,y:cam.z}){
  const w=Math.max(9,Math.min(55,cam.w/factor)),ratio=w/cam.w;cam.x=at.x+(cam.x-at.x)*ratio;cam.z=at.y+(cam.z-at.y)*ratio;cam.w=w;cam.h*=ratio;view();
 }
 const pt=(e,inv=svg.getScreenCTM().inverse())=>new DOMPoint(e.clientX,e.clientY).matrixTransform(inv);
 function update(items,selectedId){lastItems=items;sel=selectedId;layer.replaceChildren(...items.filter(i=>i.visible).map(i=>itemNode(i,i.id===sel)));}
 const distance=()=>{const [a,b]=points.values();return Math.hypot(a[0]-b[0],a[1]-b[1]);};
 svg.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;svg.focus({preventScroll:true});svg.setPointerCapture(e.pointerId);points.set(e.pointerId,[e.clientX,e.clientY]);
  if(points.size===2){if(drag?.did&&drag.id)cancel();drag=null;pinch=distance();return;}
  if(points.size!==1)return;
  const id=e.target.closest('[data-item]')?.dataset.item,i=lastItems.find(v=>v.id===id);
  if(i)select(id);
  const inv=svg.getScreenCTM().inverse();
  drag={id,start:pt(e,inv),inv,x:i?.x??cam.x,z:i?.z??cam.z,pointer:e.pointerId,cx:e.clientX,cy:e.clientY,did:false};svg.classList.add('is-dragging');
 });
 function apply(e,done){
  const p=pt(e,drag.inv),dx=p.x-drag.start.x,dz=p.y-drag.start.y;
  if(drag.id)move(drag.id,drag.x+dx,drag.z+dz,done);
  else{cam.x=drag.x-dx;cam.z=drag.z-dz;view();}
 }
 svg.addEventListener('pointermove',e=>{
  if(!points.has(e.pointerId))return;points.set(e.pointerId,[e.clientX,e.clientY]);
  if(pinch!==null&&points.size===2){const d=distance();if(d>1&&pinch>1)zoomBy(d/pinch);pinch=d;return;}
  if(!drag||drag.pointer!==e.pointerId)return;
  drag.did||=Math.hypot(e.clientX-drag.cx,e.clientY-drag.cy)>3;if(drag.did)apply(e,false);
 });
 function end(e,aborted){
  points.delete(e.pointerId);if(points.size<2)pinch=null;
  if(drag?.pointer===e.pointerId){if(drag.did){if(aborted){if(drag.id)cancel();}else apply(e,true);}drag=null;}
  if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);svg.classList.remove('is-dragging');
 }
 svg.addEventListener('pointerup',e=>end(e,false));svg.addEventListener('pointercancel',e=>end(e,true));
 svg.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey)return;e.preventDefault();zoomBy(Math.exp(-Math.sign(e.deltaY)*.10),pt(e));},{passive:false});
 svg.addEventListener('keydown',e=>{const step=e.shiftKey?1:.25,delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];
  if(delta&&sel){e.preventDefault();nudge(sel,...delta);}
 });
 fit();return {update,fit,zoomBy};
}
