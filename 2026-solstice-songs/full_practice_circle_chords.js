/* Local chord substitutions on the performed Circle chart, authored in concert C. */
(function(root){
'use strict';
const key='C',verses=[4,5,6],written=b=>b.bandChords??b.chords;
const quality=/^(?:maj|min|dim|aug|sus|add|omit|no|alt|dom|[MmΔø°o0-9#+b(),−-]|\/(?=\d))*$/;
function symbol(text){
 if(typeof text!=='string'||text.length>32)return null;
 const s=text.trim().replaceAll('♯','#').replaceAll('♭','b');
 const m=/^([A-Ga-g])([#b]?)(.*?)(?:\/([A-Ga-g])([#b]?))?$/.exec(s);
 if(!m||!quality.test(m[3]))return null;
 return m[1].toUpperCase()+m[2]+m[3]+(m[4]?'/'+m[4].toUpperCase()+m[5]:'');
}
function plan(sheet,entry,chart){
 const offset=chart.nearestShift(sheet.key,key),toC=s=>chart.transposeChord(s,offset,sheet.key);
 const groups=verses.map(v=>{
  const section=entry.sections.findIndex(s=>s.label==='Verse '+v);
  const first=sheet.bars.findIndex(b=>b.sections?.includes(section));
  const spec=sheet.printRoadmap?.find(r=>r.starts.includes(sheet.bars[first]?.number));
  if(first<0||!spec||sheet.bars[first+spec.length]?.label!=='Break')throw Error('The Circle verse grid has changed.');
  return sheet.bars.slice(first,first+spec.length).map(b=>{
   if(b.beats!==4||written(b).some(([,at])=>!Number.isInteger(at)||at<0||at>=4))throw Error('The Circle beat grid has changed.');
   return {n:b.number,v,slots:written(b).map(([raw,at])=>({id:b.number+':'+at,at,original:toC(raw)}))};
  });
 });
 const slots=groups.flat().flatMap(b=>b.slots);
 return {groups,slots,toC,signature:slots.map(s=>s.id+'='+s.original).join(';')};
}
function checked(p,draft){
 const edits={},bad=[];
 for(const s of p.slots){
  const value=symbol(draft[s.id]??s.original);
  if(!value)bad.push(s.id);else if(value!==s.original)edits[s.id]=value;
 }
 return {edits,bad};
}
function project(sheet,p,edits,editing=false){
 if(!editing&&!Object.keys(edits).length)return sheet;
 const offsets=new Set();
 p.groups.forEach(rows=>rows.forEach((row,i)=>{if(row.slots.some(s=>Object.hasOwn(edits,s.id)))offsets.add(i+1);}));
 // Keep the typed spelling in C; the normal capo/key controls transpose this symbol layer.
 // All measure metadata, beat offsets, lyrics, and the recording clock remain the originals.
 return {...sheet,chordKey:key,bars:sheet.bars.map(b=>({...b,
  bandChords:written(b).map(([raw,at])=>[edits[b.number+':'+at]??p.toC(raw),at])})),
  printRoadmap:sheet.printRoadmap.map(r=>r.starts.includes(p.groups[0][0].n)?
   {...r,chordVariants:[...new Set([...(r.chordVariants||[]),...offsets])]}:r)};
}
function bind({sheet,entry,chart,body,store,display,onMode,onChord}){
 const doc=body.ownerDocument,win=doc.defaultView,$=id=>doc.getElementById(id);
 const p=plan(sheet,entry,chart),draft={},tools=$('circleChordTools'),status=$('circleChordStatus');
 const fields=new Map(),events=new AbortController(),opts={signal:events.signal};
 const position=new Map(p.groups.flat().flatMap(b=>b.slots.map(s=>[s.id,{b,s}])));
 let applied={},v=4,active=false,storageOK=true;
 try{
  const saved=JSON.parse(win.localStorage.getItem(store)||'null');
  if(saved?.signature===p.signature){
   for(const s of p.slots)if(typeof saved.draft?.[s.id]==='string'&&saved.draft[s.id].length<=32)draft[s.id]=saved.draft[s.id];
   applied=checked(p,saved.applied??{}).edits;
  }
 }catch{storageOK=false;}
 function persist(){
  try{
   if(Object.keys(draft).length||Object.keys(applied).length)win.localStorage.setItem(store,JSON.stringify({signature:p.signature,draft,applied}));
   else win.localStorage.removeItem(store);
   storageOK=true;
  }catch{storageOK=false;}
 }
 const saved=s=>applied[s.id]??s.original,value=s=>draft[s.id]??s.original;
 const frame=()=>display().shift-chart.nearestShift(sheet.key,key);
 const shown=(raw,n)=>symbol(raw)?chart.transposeChord(raw,n,key):raw;
 function put(map,s,raw){if(raw===s.original)delete map[s.id];else map[s.id]=raw;}
 function controls(message=''){
  for(const b of tools.querySelectorAll('[data-verse]'))b.setAttribute('aria-current',String(+b.dataset.verse===v));
  $('circleChordReset').disabled=!p.groups[v-4].some(b=>b.slots.some(s=>s.id in draft||s.id in applied));
  const bad=p.slots.find(s=>!symbol(value(s)));
  status.textContent=message||(bad?'Check m'+position.get(bad.id).b.n+', beat '+(bad.at+1)+'.':'')||
   (!storageOK?'Device storage unavailable; session only.':'');
 }
 function sync(){
  if(!active)return;
  const n=frame();
  for(const [id,{box,s}] of fields){
   if(doc.activeElement!==box||+box.dataset.frame!==n)box.value=shown(value(s),n);
   box.dataset.frame=n;box.title='Original: '+shown(s.original,n);
   box.setAttribute('aria-invalid',String(!symbol(value(s))));box.toggleAttribute('data-pending',value(s)!==saved(s));
  }
 }
 function commit({s,mark},paint=true){
  const chord=symbol(value(s));
  if(!chord||chord===saved(s))return;
  put(applied,s,chord);put(draft,s,chord);mark.dataset.sheetChord=chord;persist();
  if(paint)onChord();
 }
 win.addEventListener('pagehide',()=>{
  const field=fields.get(doc.activeElement?.dataset.slot);if(field)commit(field,false);
 },opts);
 function mount(){
  fields.clear();if(!active)return;
  for(const mark of body.querySelectorAll('.lead-slot [data-sheet-chord]')){
   const id=mark.closest('.lead-bar').dataset.measure+':'+mark.closest('.lead-slot').dataset.beat;
   const pair=position.get(id);if(!pair)continue;
   const {s,b}=pair,box=doc.createElement('input');
   box.type='text';box.className='circle-inline-chord';box.dataset.slot=id;box.maxLength=32;
   box.spellcheck=false;box.autocomplete='off';box.setAttribute('autocapitalize','off');
   box.setAttribute('aria-label','Verse '+b.v+', measure '+b.n+', beat '+(s.at+1));
   fields.set(id,{box,s,mark});mark.after(box);
   box.onfocus=()=>{v=b.v;controls();box.select();};
   box.oninput=()=>{
    const raw=symbol(box.value),n=Number(box.dataset.frame);
    // An unchanged enharmonic spelling in a transposed view must round-trip unchanged.
    const canonical=!raw?box.value:raw===shown(saved(s),n)?saved(s):raw===shown(s.original,n)?s.original:
     chart.transposeChord(raw,-n,chart.transposeChord(key,n,key));
    put(draft,s,canonical);persist();sync();controls();
   };
   box.onblur=()=>{
    commit({s,mark});sync();controls();
   };
   box.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();put(draft,s,saved(s));persist();box.blur();return;}
    if(!['Tab','Enter'].includes(e.key))return;
    if(!symbol(value(s))&&e.key==='Enter'){e.preventDefault();controls();return;}
    const next=p.slots[p.slots.indexOf(s)+(e.shiftKey?-1:1)];
    if(next||e.key==='Enter'){e.preventDefault();if(next)fields.get(next.id)?.box.focus();else box.blur();}
   };
  }
  sync();controls();
 }
 function jump(verse){
  if(verses.includes(verse))v=verse;
  controls();const first=fields.get(p.groups[v-4][0].slots[0].id)?.box.closest('.lead-bar');
  const heading=first?.closest('.lead-bars')?.previousElementSibling;
  (heading?.matches('.lead-section')?heading:first)?.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
 }
 function mode(on){
  if(active===on)return;
  if(doc.activeElement?.matches('.circle-inline-chord'))doc.activeElement.blur();
  active=on;tools.hidden=!on;
  const toggle=$('editCircleChords');toggle.setAttribute('aria-pressed',String(on));
  toggle.querySelector('span').textContent=on?'Done editing':'Edit chords';
  $('leadDisplay').toggleAttribute('data-editing-chords',on);
  fields.clear();
 }
 for(const b of tools.querySelectorAll('[data-verse]'))b.addEventListener('click',()=>jump(+b.dataset.verse),opts);
 $('circleChordReset').addEventListener('click',()=>{
  if(!win.confirm('Restore the original chords in verse '+v+' on this device?'))return;
  for(const b of p.groups[v-4])for(const s of b.slots){
   delete draft[s.id];delete applied[s.id];fields.get(s.id).mark.dataset.sheetChord=s.original;
  }
  persist();onChord();sync();controls();
 },opts);
 $('circleChordCopy').addEventListener('click',async()=>{
  const bad=p.slots.find(s=>!symbol(value(s)));
  if(bad){fields.get(bad.id)?.box.focus();controls();return;}
  const text=['The Circle · concert C · 4/4 (– = hold)',...p.groups.map((g,i)=>'Verse '+verses[i]+': | '+
   g.map(b=>[0,1,2,3].map(at=>{const s=b.slots.find(slot=>slot.at===at);return s?value(s):'–';}).join(' ')).join(' | ')+' |')].join('\n');
  try{await win.navigator.clipboard.writeText(text);controls('Copied verses 4–6.');}
  catch{win.prompt('Copy the verse chords:',text);}
 },opts);
 return {get active(){return active;},project:view=>project(view,p,applied,active),sync,mount,
  open(verse=v){mode(true);onMode();jump(verse);},close(){mode(false);onMode();},
  dispose(){mode(false);events.abort();fields.clear();}};
}
const api={symbol,plan,checked,project,bind};
root.MeleteCircleChords=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
