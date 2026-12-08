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
   const lyric=(b.bandText??b.text??[]).map(([,s,l,a,z])=>(sheet.songbook?.lines?.[s+':'+l]??entry.sections[s].lines[l]).slice(a,z)).join('').trim();
   if(b.beats!==4||written(b).some(([,at])=>!Number.isInteger(at)||at<0||at>=4))throw Error('The Circle beat grid has changed.');
   return {n:b.number,v,lyric,slots:written(b).map(([raw,at])=>({id:b.number+':'+at,at,original:toC(raw)}))};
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
function project(sheet,p,edits){
 if(!Object.keys(edits).length)return sheet;
 const offsets=new Set();
 p.groups.forEach(rows=>rows.forEach((row,i)=>{if(row.slots.some(s=>Object.hasOwn(edits,s.id)))offsets.add(i+1);}));
 // Keep the typed spelling in C; the normal capo/key controls transpose this symbol layer.
 // All measure metadata, beat offsets, lyrics, and the recording clock remain the originals.
 return {...sheet,chordKey:key,bars:sheet.bars.map(b=>({...b,
  bandChords:written(b).map(([raw,at])=>[edits[b.number+':'+at]??p.toC(raw),at])})),
  printRoadmap:sheet.printRoadmap.map(r=>r.starts.includes(p.groups[0][0].n)?
   {...r,chordVariants:[...new Set([...(r.chordVariants||[]),...offsets])]}:r)};
}
function bind({sheet,entry,chart,dialog,store,onApply}){
 const doc=dialog.ownerDocument,win=doc.defaultView,$=id=>doc.getElementById(id);
 const p=plan(sheet,entry,chart),draft={},status=$('circleChordStatus'),rows=$('circleChordRows');
 let applied={},v=4,storageOK=true;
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
 const value=s=>draft[s.id]??s.original,group=()=>p.groups[v-4];
 function controls(){
  const {edits,bad}=checked(p,draft),dirty=JSON.stringify(edits)!==JSON.stringify(applied);
  $('circleChordApply').disabled=!!bad.length||!dirty;
  $('circleChordReset').disabled=!group().some(b=>b.slots.some(s=>Object.hasOwn(draft,s.id)));
  const first=bad.length&&p.groups.flat().find(b=>b.slots.some(s=>s.id===bad[0]));
  const message=first?'Check verse '+first.v+', m'+first.n+', beat '+(+bad[0].split(':')[1]+1)+'.':
   dirty?'Unapplied changes':Object.keys(applied).length?'Applied on this device':'Original chords';
  status.textContent=message+(storageOK?'':' · Device storage unavailable; this session only.');
 }
 function draw(){
  rows.replaceChildren();
  for(const button of dialog.querySelectorAll('[data-verse]'))button.setAttribute('aria-pressed',String(+button.dataset.verse===v));
  for(const b of group()){
   const line=doc.createElement('div'),label=doc.createElement('div'),number=doc.createElement('b');
   line.className='circle-chord-row';label.className='circle-chord-lyric';number.textContent='m'+b.n;
   label.append(number,doc.createTextNode(b.lyric));line.append(label);
   for(let at=0;at<4;at++){
    const s=b.slots.find(slot=>slot.at===at);
    if(!s){const hold=doc.createElement('span');hold.className='circle-chord-hold';hold.setAttribute('aria-hidden','true');line.append(hold);continue;}
    const box=doc.createElement('input');
    box.type='text';box.value=value(s);box.maxLength=32;box.spellcheck=false;box.autocomplete='off';box.dataset.slot=s.id;
    box.setAttribute('aria-label','Verse '+v+', measure '+b.n+', beat '+(at+1));
    box.title='Original: '+s.original;box.setAttribute('aria-invalid',String(!symbol(box.value)));
    box.onfocus=()=>box.select();
    box.oninput=()=>{
     if(box.value===s.original)delete draft[s.id];else draft[s.id]=box.value;
     persist();box.setAttribute('aria-invalid',String(!symbol(box.value)));controls();
    };
    line.append(box);
   }
   rows.append(line);
  }
  rows.parentElement.scrollTop=0;controls();
 }
 for(const button of dialog.querySelectorAll('[data-verse]'))button.onclick=()=>{v=+button.dataset.verse;draw();};
 $('circleChordClose').onclick=()=>dialog.close();
 $('circleChordReset').onclick=()=>{
  if(!win.confirm('Restore the original chords in the verse '+v+' draft?'))return;
  for(const b of group())for(const s of b.slots)delete draft[s.id];
  persist();draw();
 };
 $('circleChordCopy').onclick=async()=>{
  const text=['The Circle · concert C · 4/4 (– = hold)',...p.groups.map((g,i)=>'Verse '+verses[i]+': | '+
   g.map(b=>[0,1,2,3].map(at=>{const s=b.slots.find(slot=>slot.at===at);return s?value(s):'–';}).join(' ')).join(' | ')+' |')].join('\n');
  try{await win.navigator.clipboard.writeText(text);status.textContent='Copied verses 4–6.';}
  catch{win.prompt('Copy the verse chords:',text);}
 };
 $('circleChordApply').onclick=()=>{
  const {edits,bad}=checked(p,draft);if(bad.length)return;
  applied=edits;persist();if(storageOK)dialog.close();onApply();controls();
 };
 return {project:view=>project(view,p,applied),open(verse){
  if(verses.includes(verse))v=verse;
  const parent=doc.fullscreenElement||doc.querySelector('#chartReader[open]')||doc.body;
  if(dialog.parentElement!==parent)parent.append(dialog);
  draw();if(!dialog.open)dialog.showModal();
 }};
}
const api={symbol,plan,checked,project,bind};
root.MeleteCircleChords=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
