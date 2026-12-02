import {DEFAULTS,GROUPS,BOUNDS,baseItem,bound,round,fresh,duplicate,pack,unpack} from './model.mjs';
import {createPlan} from './plan.mjs';
const $=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg',KEY='solstice.stage.layout.v1';
const make=(tag,cls)=>Object.assign(document.createElement(tag),{className:cls||''});
function icon(name){const svg=document.createElementNS(NS,'svg'),use=document.createElementNS(NS,'use');
 svg.setAttribute('class','sym');svg.setAttribute('aria-hidden','true');use.setAttribute('href','./icons.svg#'+name);svg.append(use);return svg;}
for(const i of document.querySelectorAll('i[data-icon]'))i.replaceWith(icon(i.dataset.icon));
let items=fresh(),mode='plan',selected='risers',scene=null,sceneRequest,sequence=0,gesture=null,shared=false,warning='',timer,raf,snap=true;
const past=[],future=[],groups=new Map(),fields=new Map();
function notify(s,linger=3000){$('notice').textContent=s;$('notice').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('notice').hidden=true,linger);}
function readInitial(){
 let value=location.hash;
 if(value)shared=true;
 else try{value=localStorage.getItem(KEY); }catch{}
 try{const saved=unpack(value);if(saved){items=saved.items;mode=saved.mode;}}
 catch{warning='This layout could not be read. Showing the working draft.';}
 try{snap=localStorage.getItem(KEY+'.snap')!=='off';}catch{}
}
readInitial();
const selectedItem=()=>items.find(i=>i.id===selected);
const snapshot=()=>pack(items);
function persist(){const value=pack(items,mode);
 try{localStorage.setItem(KEY,value);}catch{notify('Local storage unavailable. Copy a link to keep this layout.');}
 if(shared){const url=new URL(location.href);url.hash=value;history.replaceState(null,'',url);}
}
function commit(before){
 if(!before||before===snapshot()){refresh();return;}
 past.push(before);if(past.length>60)past.shift();future.length=0;persist();refresh();
}
function select(id){if(!items.some(i=>i.id===id)||id===selected)return;selected=id;refresh();}
function move(id,x,z,done){
 const i=items.find(o=>o.id===id);if(!i)return;
 gesture??=snapshot();const unit=snap?4:100;
 i.x=bound('x',Math.round(x*unit)/unit);i.z=bound('z',Math.round(z*unit)/unit);
 if(done){const before=gesture;gesture=null;commit(before);}else redraw();
}
function cancel(){if(!gesture)return;items=unpack(gesture).items;gesture=null;refresh();}
function nudge(id,dx,dz){const i=items.find(o=>o.id===id);if(i)move(id,i.x+dx,i.z+dz,true);}
const plane=createPlan($('plan'),{select,move,cancel,nudge});
function paint(){
 raf=0;if(mode==='plan')plane.update(items,selected);else scene?.update(items,selected);
 detailFields();
}
function redraw(){if(!raf)raf=requestAnimationFrame(paint);}
function restore(from,to){cancel();const next=from.pop();if(!next)return;to.push(snapshot());items=unpack(next).items;
 if(!selectedItem())selected='risers';persist();refresh();}
function edit(fn){const before=snapshot();fn();commit(before);}
function setMode(wanted,save=true){
 mode=wanted;const ticket=++sequence,three=mode==='3d';
 $('view').setAttribute('aria-pressed',String(three));$('sheetTitle').textContent=three?'3D stage':'Stage plan';
 $('plan').hidden=three;$('world').hidden=!three;redraw();if(save)persist();
 if(!three)return;
 if(scene){scene.resize();scene.update(items,selected);return;}
 sceneRequest??=import('./three-view.mjs').then(m=>m.createThreeView($('world'),{select,move,cancel,onCamera:()=>{}})).catch(e=>{sceneRequest=null;throw e;});
 sceneRequest.then(s=>{scene=s;if(ticket===sequence&&mode==='3d'){s.resize();s.update(items,selected);}})
  .catch(()=>{if(ticket===sequence){setMode('plan',save);notify('3D is unavailable in this browser. The stage plan still works.',5500);}});
}
const fieldRows=[['x','Left / right','ft'],['z','From back','ft'],['rot','Rotation','°'],['w','Width','ft'],['d','Depth','ft'],['h','Height','ft']];
for(const [k,label,u] of fieldRows){
 const wrap=make('label'),button=make('button');button.type='button';button.id='field-'+k;button.setAttribute('aria-label',label);
 button.title=label+' in '+(k==='rot'?'degrees':'feet')+'. Drag or scroll to adjust. Click +'+(k==='rot'?'5°':'¼ ft')+'; right-click to reset.';
 wrap.append(document.createTextNode(label),button);$('fields').append(wrap);
 const [lo,hi]=BOUNDS[k],factor=k==='rot'?1:100,step=k==='rot'?5:.25;
 const values=new Set(Array.from({length:Math.round((hi-lo)*factor)+1},(_,j)=>round(lo+j/factor)));
 DEFAULTS.forEach(i=>values.add(i[k]));const grid=Array.from({length:Math.floor((hi-lo)/step)+1},(_,j)=>round(lo+j*step));
 const val=()=>baseItem(selected)[k],format=v=>Number(v.toFixed(2))+(u==='°'?'°':'′');
 const ctl=window.MeleteDragNumber(button,{values:[...values].sort((a,b)=>a-b),stepValues:()=>grid,defaultValue:val,clickStep:step,pixelsPerStep:7,format,aria:v=>v+' '+u});
 fields.set(k,{button,ctl});
 button.addEventListener('pointerdown',e=>{if(e.button===0)gesture=snapshot();},true);
 button.addEventListener('input',()=>{const i=selectedItem();if(!i)return;const before=gesture??snapshot();i[k]=ctl.value();
  if(gesture)redraw();else commit(before);});
 button.addEventListener('pointerup',()=>{if(gesture){const before=gesture;gesture=null;commit(before);}});
 button.addEventListener('pointercancel',cancel);
 button.addEventListener('contextmenu',e=>{e.preventDefault();edit(()=>{selectedItem()[k]=val();});});
}
function detailFields(){
 const i=selectedItem();if(!i)return;
 for(const [k,{ctl,button}] of fields){if(ctl.value()!==i[k])ctl.setValue(i[k],false);button.disabled=k==='h'&&i.kind==='row';}
}
for(const group of GROUPS){
 const d=make('details','group');d.open=true;const title=make('summary');title.textContent=group;const list=make('div');
 d.append(title,list);$('inventory').append(d);groups.set(group,list);
}
const entries=new Map();
function inventory(){
 const ids=new Set(items.map(i=>i.id));
 for(const [id,d] of entries)if(!ids.has(id)){d.row.remove();entries.delete(id);}
 for(const item of items){
  let d=entries.get(item.id);
  if(!d){
   const row=make('div','item'),pick=make('button','select-item'),eye=make('button','icon eye'),badge=make('span','swatch-icon');
   pick.type=eye.type='button';pick.dataset.select=item.id;eye.dataset.eye=item.id;badge.style.color=item.color;badge.append(icon(item.icon));
   pick.append(badge,document.createTextNode(item.label));row.append(pick,eye);groups.get(item.group).append(row);
   pick.onclick=()=>select(item.id);eye.onclick=()=>edit(()=>{const i=items.find(v=>v.id===item.id);i.visible=!i.visible;});
   d={row,pick,eye};entries.set(item.id,d);
  }
  d.row.classList.toggle('selected',item.id===selected);d.row.classList.toggle('off',!item.visible);d.pick.setAttribute('aria-pressed',String(item.id===selected));
  d.eye.title=(item.visible?'Hide ':'Show ')+item.label;d.eye.setAttribute('aria-label',d.eye.title);
  if(d.eye.dataset.on!==String(item.visible)){d.eye.dataset.on=String(item.visible);d.eye.replaceChildren(icon(item.visible?'eye':'eye-off'));}
 }
}
function refresh(){
 const i=selectedItem();$('selectedName').textContent=i.label;$('selectedIcon').replaceChildren(icon(i.icon));$('selectedIcon').style.color=i.color;
 $('detailNote').textContent=i.note;$('remove').hidden=!i.id.includes('~');$('duplicate').disabled=items.length>=DEFAULTS.length+24;
 $('count').textContent=items.filter(t=>t.visible).length+' visible';$('undo').disabled=!past.length;$('redo').disabled=!future.length;
 $('snap').setAttribute('aria-pressed',String(snap));inventory();redraw();
}
$('view').onclick=()=>setMode(mode==='plan'?'3d':'plan');
$('reset').onclick=()=>{edit(()=>{items=fresh();selected='risers';});(mode==='plan'?plane:scene)?.fit();notify('Working layout restored.');};
$('undo').onclick=()=>restore(past,future);$('redo').onclick=()=>restore(future,past);
$('duplicate').onclick=()=>edit(()=>{const copy=duplicate(items,selected);if(copy){items.push(copy);selected=copy.id;}});
$('remove').onclick=()=>edit(()=>{if(!selected.includes('~'))return;const old=selected;selected=baseItem(old).id;items=items.filter(i=>i.id!==old);});
$('snap').onclick=()=>{snap=!snap;try{localStorage.setItem(KEY+'.snap',snap?'on':'off');}catch{}refresh();};
for(const [id,n] of [['plus',1.25],['minus',.8]])$(id).onclick=()=>(mode==='plan'?plane:scene)?.zoomBy(n);
$('fit').onclick=()=>(mode==='plan'?plane:scene)?.fit();
function objectPanel(open){document.body.classList.toggle('objects-open',open);$('openObjects').setAttribute('aria-expanded',String(open));
 if(open)$('closeObjects').focus();else $('openObjects').focus();}
$('openObjects').onclick=()=>objectPanel(true);$('closeObjects').onclick=()=>objectPanel(false);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&document.body.classList.contains('objects-open')){objectPanel(false);return;}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.altKey&&!$('linkDialog').open){e.preventDefault();if(e.shiftKey)restore(future,past);else restore(past,future);}
});
$('share').onclick=async()=>{
 const url=new URL(location.href);url.search='';url.hash=pack(items,mode);
 try{await navigator.clipboard.writeText(url.href);notify('Layout link copied.');}
 catch{$('linkText').value=url.href;$('linkDialog').showModal();$('linkText').select();}
};
addEventListener('hashchange',()=>{if(!location.hash)return;
 try{const s=unpack(location.hash);items=s.items;shared=true;past.length=future.length=0;gesture=null;if(!selectedItem())selected='risers';setMode(s.mode,false);refresh();}
 catch{notify('This link does not contain a readable layout.');}
});
refresh();setMode(mode,false);if(warning)notify(warning,5500);
