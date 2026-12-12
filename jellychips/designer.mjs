import {SIDES,limits,layout,design,mesh,binarySTL,recipe} from './master.mjs';
import {orbit} from './orbit.mjs';
const $=id=>document.getElementById(id), STORE='jellychip-print-v1', CUSTOM='jellychip-print-outlines-v1';
const defaults={shape:'square',side:{...SIDES},mass:100,molds:1,view:'3d'},state=structuredClone(defaults),custom={};
const read=k=>{try{return JSON.parse(localStorage.getItem(k));}catch{return null;}};
const valid=(n,k)=>Number.isInteger(n)&&n>=limits[k][0]&&n<=limits[k][1];
const saved=read(STORE),old=read('jellychip-molds-v1')?.state;
if(saved){if(Object.hasOwn(SIDES,saved.shape))state.shape=saved.shape;if(['2d','3d'].includes(saved.view))state.view=saved.view;
 if(valid(saved.molds,'molds'))state.molds=saved.molds;
 if(valid(saved.mass,'mass'))state.mass=saved.mass;for(const s of Object.keys(SIDES))if(valid(saved.side?.[s],'side'))state.side[s]=saved.side[s];}
else if(old){if(['square','triangle'].includes(old.grid))state.shape=old.grid;if(valid(old.mass,'mass'))state.mass=old.mass;
 for(const s of ['square','triangle']){const n=Math.round(old[s]?.side);if(valid(n,'side'))state.side[s]=n;}}
const customData=read(CUSTOM);for(const s of ['square','triangle'])if(customData?.[s]?.length===100){try{custom[s]=layout(s,customData[s]);}catch{}}
const query=new URLSearchParams(location.search),from=query.get('outline');
if(['square','triangle'].includes(from)&&custom[from]){state.shape=from;if(valid(old?.mass,'mass'))state.mass=old.mass;
 const s=Math.round(old?.[from]?.side);if(valid(s,'side'))state.side[from]=s;}
if(Object.hasOwn(SIDES,query.get('shape'))){state.shape=query.get('shape');
 for(const [key,param] of [['side','side'],['mass','mg']]){const n=Number(query.get(param));if(valid(n,key)){if(key==='side')state.side[state.shape]=n;else state.mass=n;}}}
const persist=()=>{try{localStorage.setItem(STORE,JSON.stringify(state));}catch{}};
const fmt=(n,d=2)=>n.toLocaleString(undefined,{maximumFractionDigits:d,minimumFractionDigits:0});
const figure=orbit($('model'),$('home')),controls={},ns='http://www.w3.org/2000/svg';
let current=null,geometry=null,statusText='',scheduled=0,invalid=false;
if(!figure.available)state.view='2d';
function renderRecipe(){
 const r=recipe(state.mass,state.molds),grams=n=>fmt(n,4)+' g';
 $('yield').textContent=grams(r.totalG)+' total · '+fmt(r.chips)+' chips';
 $('water').textContent=grams(r.waterG);$('sugar').textContent=grams(r.sugarG);$('agar').textContent=grams(r.agarG);
 $('chip-sugar').textContent=fmt(r.sugarMg)+' mg sugar';
 $('chip-energy').textContent='≈'+r.kcal.toLocaleString(undefined,{maximumSignificantDigits:2})+' kcal';
 $('target-weight').textContent=grams(r.totalG);$('pour-weight').textContent=grams(r.perMoldG);
}
const pick=k=>k==='side'?state.side[state.shape]:state[k];
function set(k,n){if(!valid(n,k)||pick(k)===n)return;if(k==='side')state.side[state.shape]=n;else state[k]=n;
 controls[k].sync();controls[k].button.dispatchEvent(new Event('input',{bubbles:true}));
 if(k==='molds'){renderRecipe();persist();return;}
 statusText='';queue();}
function queue(){persist();if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;render();});}
function number(k,label,unit,pixels,parent='numbers'){
 const [min,max]=limits[k],row=document.createElement('div');row.className='number-row';const edit=document.createElement('button');
 edit.type='button';edit.className='label';edit.title='Type an exact value';edit.setAttribute('aria-label','Edit '+label.toLowerCase());edit.innerHTML=label+' <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 10 7-7 3 3-7 7-4 1z"/></svg>';
 const box=document.createElement('div');box.className='numbox';const button=document.createElement('button');button.type='button';button.className='number';
 button.setAttribute('role','spinbutton');button.setAttribute('aria-label',label);button.setAttribute('aria-valuemin',min);button.setAttribute('aria-valuemax',max);
 button.title='Drag or scroll vertically. Tap +1; hold to reset. Type a number or click the label to edit.';
 const input=document.createElement('input');input.type='number';input.inputMode='numeric';input.step=1;input.min=min;input.max=max;input.hidden=true;input.setAttribute('aria-label',label+' input');
 const sync=()=>{const n=pick(k);button.innerHTML=n+(unit?'<small>'+unit+'</small>':'');button.dataset.value=n;button.setAttribute('aria-valuenow',n);button.setAttribute('aria-valuetext',n+' '+(unit||(n===1?'mold':'molds')));};
 const open=(initial=null)=>{input.hidden=false;input.value=initial??pick(k);input.focus();if(initial===null)input.select();};
 const close=()=>{input.hidden=true;},commit=()=>{const n=input.valueAsNumber;if(!valid(n,k)){input.reportValidity();return false;}set(k,n);close();return true;};
 edit.addEventListener('click',()=>open());input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(commit())button.focus();}if(e.key==='Escape'){e.preventDefault();close();button.focus();}});
 input.addEventListener('blur',()=>{if(!input.hidden){if(valid(input.valueAsNumber,k))set(k,input.valueAsNumber);close();}});
 const bound=n=>Math.min(max,Math.max(min,n));let p=null,acc=0,lastWheel=0,blockClick=false,timer;
 button.addEventListener('pointerdown',e=>{if(e.button!==0||p)return;button.focus({preventScroll:true});button.setPointerCapture(e.pointerId);
   p={x:e.clientX,y:e.clientY,id:e.pointerId,start:pick(k),moved:false,held:false};blockClick=false;
   timer=setTimeout(()=>{if(p&&!p.moved){p.held=true;set(k,k==='side'?SIDES[state.shape]:defaults[k]);}},650);});
 button.addEventListener('pointermove',e=>{if(!p||e.pointerId!==p.id||p.held)return;const dy=p.y-e.clientY;
   if(Math.abs(dy)>3||Math.abs(e.clientX-p.x)>4){p.moved=true;clearTimeout(timer);}if(p.moved)set(k,bound(p.start+Math.round(dy/pixels)));});
 button.addEventListener('pointerup',e=>{if(!p||e.pointerId!==p.id)return;clearTimeout(timer);if(!p.held&&!p.moved)set(k,bound(pick(k)+1));p=null;blockClick=true;});
 for(const evt of ['lostpointercapture','pointercancel'])button.addEventListener(evt,()=>{clearTimeout(timer);if(p){p=null;blockClick=true;}});
 button.addEventListener('click',e=>{if(e.detail===0||!blockClick)set(k,bound(pick(k)+1));blockClick=false;});
 button.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey||p||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;e.preventDefault();
   if(e.timeStamp-lastWheel>200)acc=0;lastWheel=e.timeStamp;acc-=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?120:1);const steps=Math.trunc(acc/45);if(steps){acc-=steps*45;set(k,bound(pick(k)+steps));}},{passive:false});
 button.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;
   if(/^\d$/.test(e.key)){e.preventDefault();open(e.key);return;}if(e.key==='F2'){e.preventDefault();open();return;}
   const delta=e.shiftKey?10:1;const n={ArrowUp:pick(k)+delta,ArrowDown:pick(k)-delta,Home:min,End:max}[e.key];if(n!==undefined){e.preventDefault();set(k,bound(n));}});
 box.append(button,input);row.append(edit,box);$(parent).append(row);controls[k]={sync,button};sync();
}
number('side','Side length','mm',9);number('mass','Mass / chip','mg',5);
number('molds','Molds','',10,'mold-count');
const path=pts=>pts.map(([x,y],i)=>(i?'L':'M')+x+','+-y).join(' ')+'Z';
function plan(d){
 const svg=$('plan'),r=d.radius;svg.replaceChildren();svg.setAttribute('viewBox',[-r*1.12,-r*1.12,2*r*1.12,2*r*1.12].join(' '));
 const add=(tag,attrs)=>{const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);svg.append(el);};
 const stroke={'vector-effect':'non-scaling-stroke','stroke-width':1};
 add('circle',{r,fill:'var(--well)',stroke:'var(--muted)',...stroke});
 add('circle',{r:d.opening,fill:'none',stroke:'var(--muted)',...stroke});
 const scale=p=>p.map(x=>x*d.side);
 add('path',{d:path(d.model.outline.map(scale)),fill:'var(--gel)',stroke:'var(--accent)',...stroke});
 add('path',{d:d.model.lines.map(([a,b])=>'M'+(a[0]*d.side)+','+(-a[1]*d.side)+'L'+(b[0]*d.side)+','+(-b[1]*d.side)).join(' '),
   fill:'none',stroke:'var(--accent)','stroke-opacity':.65,'vector-effect':'non-scaling-stroke','stroke-width':.8});
}
function view(){
 const is3=state.view==='3d'&&figure.available;$('view').setAttribute('aria-pressed',String(is3));$('view').disabled=!figure.available;
 $('view-title').textContent=is3?'Casting master':'Cutting plan';$('model').hidden=!is3;$('plan').toggleAttribute('hidden',is3);$('home').hidden=!is3;figure.show(is3);
 $('gesture').textContent=is3?'Drag to rotate · scroll or pinch to zoom':'Top view · lines mark the chip edges';
}
$('view').addEventListener('click',()=>{state.view=state.view==='3d'?'2d':'3d';view();persist();});
for(const b of document.querySelectorAll('button[data-shape]'))b.addEventListener('click',()=>{if(state.shape===b.dataset.shape)return;
 state.shape=b.dataset.shape;statusText='';render();persist();});
function render(){
 renderRecipe();
 invalid=false;for(const b of document.querySelectorAll('button[data-shape]'))b.setAttribute('aria-pressed',String(b.dataset.shape===state.shape));
 for(const c of Object.values(controls))c.sync();
 try{const d=design(state.shape,pick('side'),state.mass,custom[state.shape]||layout(state.shape)),m=mesh(d);current=d;geometry=m;plan(d);figure.set(d,m);view();
 const h=n=>n<.01?n.toPrecision(2):fmt(n);$('thickness').textContent=h(d.low)+'–'+h(d.high)+' mm';$('depth').textContent=d.depth+' mm';$('batch').textContent=fmt(d.batch,1)+' g';
 $('extent').textContent='Ø '+fmt(d.dia,1)+' × '+fmt(d.height)+' mm';$('extent').title='Printed tool: outside diameter × total height';
 $('materials').textContent='For this master: '+fmt(d.silicone,1)+' mL of silicone to the rim. Mix about '+fmt(d.mix)+' mL total (A + B, including allowance). The silicone has at least 6 mm of side material and a 4 mm back. The PETG floor is 2 mm; the rim is at least 2.4 mm thick.';
 $('calculation').textContent='For this chip: '+fmt(d.mass)+' mg ÷ ('+fmt(d.area,3)+' mm² × density in mg/mm³)'+(d.groove?' + '+fmt(d.relief,3)+' mm for the volume displaced by the score ridges':'')+'. Deepest fill '+h(d.high)+' mm → add 2 mm → '+d.depth+' mm cavity. The printed box is '+d.height+' mm tall, including its floor and the space for the silicone back.';
 $('cut-note').textContent=d.shape==='hex'?(d.groove?'Hexagons · The master has a shallow honeycomb groove. The silicone leaves a 0.4 mm score on the underside of one continuous slab. Flip it onto a cutting board and finish the short edges.':'Hexagons · At this size or thickness the score would be too fine. This master makes a flat slab: use a matching food-contact hex cutter on a board.')+' Each chip is '+fmt(2*d.side)+' mm tip to tip.':
   d.shape==='square'?'Squares · Demold the slab onto a board. Align the knife with the stepped corners and score both directions before separating the chips.':'Triangles · Demold the slab onto a board. Score all three directions through the stepped corners before separating the chips.';
 $('save').disabled=false;$('status').dataset.kind=statusText?'ok':'warning';$('status').textContent=statusText||(d.dia>230||d.height>230?'Check the outside dimensions against your printer’s build volume.':d.low<.4?'Very thin slab: try a smaller side length or a higher chip mass.':'');}
 catch(e){invalid=true;geometry=null;current=null;$('save').disabled=true;$('home').hidden=true;$('model').hidden=true;$('plan').toggleAttribute('hidden',true);
   for(const k of ['thickness','depth','batch','extent'])$(k).textContent='—';$('cut-note').textContent='';$('status').dataset.kind='warning';$('status').textContent='No printable model: '+e.message;}
}
$('save').addEventListener('click',async()=>{
 // Capture a snapshot before displaying the picker. Later edits must not change the saved file.
 if(scheduled){cancelAnimationFrame(scheduled);scheduled=0;render();}if(invalid||!geometry)return;
 const d=current,m=geometry,name='jellychips-'+d.shape+'-'+d.side+'mm-'+d.mass+'mg-cavity-'+d.depth+'mm.stl';let handle;
 try{if(isSecureContext&&typeof window.showSaveFilePicker==='function')try{handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:'Binary STL (millimetres)',accept:{'application/octet-stream':['.stl']}}]});}
   catch(e){if(e.name==='AbortError')return;if(!['SecurityError','NotAllowedError','NotSupportedError','TypeError'].includes(e.name))throw e;}
   const blob=new Blob([binarySTL(m,d)],{type:'model/stl'});
   if(handle){const stream=await handle.createWritable();await stream.write(blob);await stream.close();}
   else{const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
   if(current===d){statusText='STL ready · import in millimetres at 100% scale.';$('status').dataset.kind='ok';$('status').textContent=statusText;}
 }catch(e){$('status').dataset.kind='warning';$('status').textContent='Could not save the STL: '+e.message;}
});
render();
