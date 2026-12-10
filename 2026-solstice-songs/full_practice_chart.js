/* Performance cues are separate from lyric text, seek timing, and the audio mix. */
(function(root){
'use strict';
const roles={harmony:'Harmony',unison:'Unison',solo:'Soloist only','backing-harmony':'Backing harmony'};
const sharp=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const flat=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const pc={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
function transposeChord(symbol,shift,key='A'){
 if(shift%12===0)return symbol;
 const rootPc=(pc[key[0]]+(key[1]==='#'?1:key[1]==='b'?-1:0)+shift+120)%12;
 const flatKeys=key.endsWith('m')?[0,2,3,5,7,10]:[0,1,3,5,8,10];
 const names=flatKeys.includes(rootPc)?flat:sharp;
 return symbol.replace(/(^|\/)([A-G])([#b]?)/g,(_,prefix,n,acc)=>
  prefix+names[(pc[n]+(acc==='#'?1:acc==='b'?-1:0)+shift+120)%12]);
}
function keyNumber(key){return pc[key[0]]+(key[1]==='#'?1:key[1]==='b'?-1:0);}
const fretClass=n=>((n%12)+12)%12;
const nearestShift=(native,key)=>fretClass(keyNumber(key)-keyNumber(native)+6)-6;
const validFret=n=>Number.isInteger(n)&&n>=0&&n<=11;
const validCapo=p=>p&&validFret(p.fret)&&Number.isInteger(p.atShift)&&Math.abs(p.atShift)<=12&&typeof p.keepShapes==='boolean';
const signatureShapes={'the-circle':'D','old-devil-time':'G','here-comes-the-sun':'D','bold-orion':'Dm','who-by-fire':'Am','auld-lang-syne/james-taylor':'C','ballad-of-smallpox-gone/bay-2024':'Am','losing-it':'Am','timber-hearth':'C'};
const openShapes={'auld-lang-syne/playlist':'G','ballad-of-smallpox-gone/playlist':'Am','ballad-of-smallpox-gone/ohio-valley':'Am','a-toast-for-unknown-heroes/playlist':'Em'};
function signatureKey(song,ref){return signatureShapes[song+'/'+(ref||'playlist')]||signatureShapes[song];}
function pitchDisplay(song,key,shift,concert,saved,ref,band){
 const signature=signatureKey(song,ref),initial=signature||openShapes[song+'/'+(ref||'playlist')]||key;
 const plan=validCapo(saved)?saved:{keepShapes:!!signature,fret:band?.capo??fretClass(keyNumber(key)-keyNumber(initial)),atShift:band?.shift??0};
 const requested=plan.fret+(plan.keepShapes?shift-plan.atShift:0);
 // Beyond the physical range, revoice the remainder instead of jumping across the neck.
 const fret=Math.max(0,Math.min(11,requested)),shapeShift=shift-fret,shapeKey=transposeChord(key,shapeShift,key);
 // With no explicit display choice, a capo means the player wants the shapes below it.
 concert??=fret===0;
 return {concert,shift:concert?shift:shapeShift,shapeKey,fret,keepShapes:plan.keepShapes,atLimit:fret!==requested,
  label:concert?'Concert '+transposeChord(key,shift,key):shapeKey+' shapes · '+(fret?'Capo '+fret:'No capo')};
}
function tabPitch(key,shapes,shift,concert){
 const required=fretClass(keyNumber(key)-keyNumber(shapes))+shift,fret=fretClass(required);
 const octave=(fret-required)/12;
 return {shift:concert?required:0,fret,label:'Standard tuning · '+shapes+' shapes · '+(fret?'Capo '+fret:'No capo')+
  (octave?' · Tab sounds an octave '+(octave>0?'higher':'lower'):'')};
}
function migrateCapo(cfg,rec){
 const url=recordingKey(rec),offset=cfg.shapeCapos?.[url];
 if(!validFret(offset)||validCapo(cfg.guitarCapos?.[url]))return cfg;
 // The old field was an offset modulo 12; preserve the fret visible at the last saved audio key.
 const atShift=recordingShift(cfg,rec),{[url]:used,...other}=cfg.shapeCapos;
 const next={...cfg,guitarCapos:{...cfg.guitarCapos,[url]:{fret:fretClass(offset+atShift),atShift,keepShapes:!!signatureKey(rec.id,rec.referenceId)}}};
 if(Object.keys(other).length)next.shapeCapos=other;else delete next.shapeCapos;
 return next;
}
function migrateShift(cfg,base,alternatives){
 if(!Object.hasOwn(cfg,'shift'))return cfg;
 const {shift,...updated}=cfg,old=alternatives?.[cfg.referenceId]||base;
 const k=old!==base&&old?.url===base.url?base.id+'/'+cfg.referenceId:old?.url;
 // Zero was also written by ordinary speed edits; do not shadow a new recording default with it.
 if(k&&Number.isInteger(shift)&&shift!==0&&Math.abs(shift)<=12&&!Object.hasOwn(cfg.shifts||{},k))
  updated.shifts={...cfg.shifts,[k]:shift};
 return updated;
}
function recordingKey(rec){return rec.preferenceKey||rec.url;}
const bandShift=rec=>rec.bandPitch?.shift??rec.defaultShift??0;
const bandTonic=rec=>fretClass(keyNumber(rec.bandPitch?.native||rec.nativeKey||'C')+bandShift(rec));
const validSongKey=k=>k&&Number.isInteger(k.base)&&k.base>=0&&k.base<12&&Number.isInteger(k.offset)&&Math.abs(k.offset)<=24;
function recordingShift(cfg,rec){
 if(validSongKey(cfg.songKey)&&cfg.songKey.base===bandTonic(rec)){
  let n=bandShift(rec)+cfg.songKey.offset;
  // A different source may require an octave outside the pager. Keep the tonic, not the clamped note.
  while(n>12)n-=12;while(n< -12)n+=12;return n;
 }
 const value=cfg.shifts?.[recordingKey(rec)]??bandShift(rec);
 return Number.isInteger(value)&&Math.abs(value)<=12?value:0;
}
function setSongShift(cfg,rec,shift){
 const {songKey,...next}=cfg,offset=shift-bandShift(rec);
 return offset?{...next,songKey:{base:bandTonic(rec),offset}}:next;
}
function pitchRecordings(book,base){
 const id=base.id,alts=book.references?.[id]?.alternatives||{};
 return Object.entries({playlist:base,...alts}).map(([ref,r])=>{
  const path=id+'/'+ref,nativeKey=book.recordingKeys?.[path],band=book.bandPitchDefaults?.[path];
  return {id,referenceId:ref,url:r.url,label:r.label,defaultShift:r.defaultShift,nativeKey,
   preferenceKey:ref!=='playlist'&&r.url===base.url?path:r.url,bandPitch:band?.native===nativeKey?band:undefined};
 });
}
function migrateSongKey(cfg,base,book,records=pitchRecordings(book,base),allowUnstamped=false){
 if(!records.length||(!Object.hasOwn(cfg,'shift')&&!cfg.shifts&&!cfg.shapeCapos&&!Object.hasOwn(cfg,'songKey')))return cfg;
 const canonical=book.showRecordings?.[base.id]??book.references?.[base.id]?.preferredReference??'playlist';
 const ordered=[...new Set([cfg.referenceId,canonical,...records.map(r=>r.referenceId)])]
  .map(ref=>records.find(r=>r.referenceId===ref)).filter(Boolean);
 let next=migrateShift(cfg,base,book.references?.[base.id]?.alternatives);
 for(const r of records)next=migrateCapo(next,r);
 if(Object.hasOwn(next,'songKey')){
  if(!validSongKey(next.songKey)||next.songKey.base!==bandTonic(ordered[0])){next={...next};delete next.songKey;}
 }else{
  // Form toggles used to write the default too. Prefer a real override, last-used version first.
  for(const r of ordered){
   const k=recordingKey(r),value=next.shifts?.[k],stamp=next.bandPitchApplied?.[k];
   if(!Number.isInteger(value)||Math.abs(value)>12||value===bandShift(r))continue;
   if(r.bandPitch&&!(typeof stamp==='string'?stamp.startsWith(r.bandPitch.native+':'+r.bandPitch.shift+':'):allowUnstamped))continue;
   next=setSongShift(next,r,value);break;
  }
 }
 if(records.some(r=>Object.hasOwn(next.shifts||{},recordingKey(r)))){
  next={...next,shifts:{...next.shifts}};
  for(const r of records)delete next.shifts[recordingKey(r)];
  if(!Object.keys(next.shifts).length)delete next.shifts;
 }
 return next;
}
function adoptBandPitch(cfg,rec){
 const p=rec.bandPitch;if(!p)return cfg;
 const key=recordingKey(rec),stamp=[p.native,p.shift,p.capo].join(':');
 if(cfg.bandPitchApplied?.[key]===stamp)return cfg;
 // Discard an older device's pitch override once, not every time the song opens.
 const next={...cfg,bandPitchApplied:{...cfg.bandPitchApplied,[key]:stamp}};
 const previous=String(cfg.bandPitchApplied?.[key]??'').split(':');
 const old=cfg.guitarCapos?.[key];
 if(previous.length===3&&previous[0]===p.native&&previous[1]===String(p.shift)&&/^([0-9]|1[01])$/.test(previous[2])){
  // Only the band's fret changed. Move followers of the old fret, not a musician's own key or fingering.
  const oldDefault=Number(previous[2]);
  if(validCapo(old)&&old.fret===Math.max(0,Math.min(11,oldDefault+(old.keepShapes?old.atShift-p.shift:0))))
   next.guitarCapos={...cfg.guitarCapos,[key]:{...old,fret:p.capo,atShift:p.shift}};
  return next;
 }
 if(Object.hasOwn(cfg.shifts||{},key)){next.shifts={...cfg.shifts};delete next.shifts[key];}
 if(validCapo(old))next.guitarCapos={...cfg.guitarCapos,[key]:{fret:p.capo,atShift:p.shift,keepShapes:old.keepShapes}};
 return next;
}
function words(text,cue){
 const anchors=new Map();
 for(const [i,c] of (cue.chords||[]).entries()){
  const list=anchors.get(c.at)||[];
  list.push({chord:c.symbol,time:c.time,open:cue.barPipes?.before?.includes(i),close:cue.barPipes?.after?.includes(i),
   ...(c.measure!=null?{measure:c.measure,beat:c.beat}:{}),...(c.closesMeasure!=null?{closesMeasure:c.closesMeasure}:{}),
   ...(c.singleHit?{singleHit:true}:{}),...(c.fermata?{fermata:true}:{}),...(c.heldChange?{heldChange:true}:{})});
  anchors.set(c.at,list);
 }
 const groups=[...text.matchAll(/\S+\s*/g)].map(match=>{
  const a=match.index,b=a+match[0].length,cuts=new Set([a,b]);
  for(const chord of cue.chords||[])if(chord.at>a&&chord.at<b)cuts.add(chord.at);
  for(const span of cue.spans||[])for(const i of [span.from,span.to])if(i>a&&i<b)cuts.add(i);
  const points=[...cuts].sort((x,y)=>x-y);
  return points.slice(0,-1).flatMap((from,i)=>(anchors.get(from)||[{chord:''}]).map((c,j)=>({...c,
   ...(j===0&&cue.lyricHold?.from===from&&cue.lyricHold.to===points[i+1]?{holdExtra:cue.lyricHold.extra}:{}),
   text:j?'':text.slice(from,points[i+1]),role:cue.spans?.find(s=>from>=s.from&&from<s.to)?.role||cue.role})));
 });
 if(anchors.has(-1))groups.unshift(anchors.get(-1).map(c=>({text:'',...c})));
 for(const c of anchors.get(text.length)||[])groups.push([{text:'',...c}]);
 return groups;
}
function hasRoles(chart){return !!chart?.sections?.some(s=>s.lines.some(l=>l.role||l.spans?.length));}
function leadMeter(doc,meter,changed,countEighths){
 const mark=doc.createElement(countEighths?'abbr':'span');mark.className='lead-meter';mark.dataset.meter=meter;
 if(changed)mark.classList.add('meter-change');
 if(countEighths){
  const [beats,unit]=meter.split('/').map(Number),count=beats*8/unit;
  mark.classList.add('lead-eighth-count');mark.textContent=count;
  mark.title=count+' eighth notes per bar ('+meter+')';mark.setAttribute('aria-label',mark.title);
 }else{mark.textContent=meter;if(changed)mark.title='Meter change to '+meter;}
 return mark;
}
function leadHeading(doc,label,meter,changed){
 const h=doc.createElement('h3');h.className='lead-section';
 if(meter){
  h.append(leadMeter(doc,meter,changed,true),'\u00a0');
  const suffix=' in '+meter;if(label.endsWith(suffix))label=label.slice(0,-suffix.length);
 }
 h.append(label||'');return h;
}
function chordNode(doc,symbol,time){const el=doc.createElement('span');el.className='lyric-chord';el.dataset.chord=symbol;el.textContent=symbol;
 if(Number.isFinite(time))el.dataset.chordTime=time;return el;}
function singleHit(chord){
 const doc=chord.ownerDocument,mark=doc.createElement('span'),label=doc.createElement('small');
 chord.dataset.singleHit='';mark.className='single-hit';mark.title='Single hit, then break';label.textContent='hit';mark.append(chord,label);
 return mark;
}
function markLyricHold(el,extra){
 el.dataset.extraBeats=extra;
 const cue='Hold '+extra+' extra beats';
 el.title=[el.title,cue].filter(Boolean).join('; ');
 el.setAttribute('aria-label',el.textContent.trim()+': '+cue);
}
function markedChord(chord,{singleHit:hit,fermata,beat,heldChange}){
 if(heldChange)chord.dataset.heldChange='';
 const glyph=hit?singleHit(chord):chord;if(!fermata)return glyph;
 const doc=chord.ownerDocument,held=doc.createElement('span'),mark=doc.createElement('span');
 chord.dataset.fermata='';held.className='lead-held-chord';mark.className='lead-hold';
 mark.title='Fermata on beat '+(beat+1);mark.setAttribute('role','img');mark.setAttribute('aria-label',mark.title);
 mark.append(icon(doc,'fermata'));held.append(glyph,mark);return held;
}
function chordClock(body){
 const rows=[...body.querySelectorAll('[data-chord-time]')].map(el=>({at:Number(el.dataset.chordTime),el})).sort((a,b)=>a.at-b.at);
 let previous=null;
 return time=>{
  let lo=0,hi=rows.length;while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].at<=time)lo=mid+1;else hi=mid;}
  const next=rows[lo-1]?.el||null;if(next===previous)return;
  previous?.classList.remove('is-playing-chord');next?.classList.add('is-playing-chord');previous=next;
 };
}
function line(el,text,cue){
 el.dataset.lyric=text;
 if(!cue){el.textContent=text;return;}
 el.classList.add('charted-line');el.replaceChildren();const doc=el.ownerDocument;
 for(const bits of words(text,cue)){
  const word=doc.createElement('span');word.className='lyric-wordbox';
  for(const bit of bits){
   const cell=doc.createElement('span');cell.className='lyric-bit';
   const chord=chordNode(doc,bit.chord,bit.time);chord.setAttribute('aria-hidden','true');
   if(bit.measure!=null){chord.dataset.measure=bit.measure;chord.dataset.beat=bit.beat;}
   if(bit.open)chord.dataset.barOpen='';if(bit.close)chord.dataset.barClose='';
   if(bit.closesMeasure!=null)chord.dataset.closesMeasure=bit.closesMeasure;
   const lyric=doc.createElement('span');lyric.className='lyric-word';
   if(roles[bit.role]){lyric.dataset.role=bit.role;lyric.title=roles[bit.role];}lyric.textContent=bit.text;
   if(bit.holdExtra)markLyricHold(lyric,bit.holdExtra);
   cell.append(markedChord(chord,bit),lyric);word.append(cell);
  }
  el.append(word);
 }
 const description=[...new Set(words(text,cue).flat().map(b=>roles[b.role]).filter(Boolean))].join(' / ');
 el.dataset.singing=description;
 el.dataset.baseLabel=el.getAttribute('aria-label')||text;
}
function bars(parent,groups,makeSeek){
 const doc=parent.ownerDocument;
 for(const group of groups||[]){
  const row=doc.createElement('div');row.className='lyric-bars';if(group.note)row.title=group.note;
  if(group.label){row.dataset.barGroup=group.label;const label=doc.createElement('span');label.className='lyric-bar-label';label.textContent=group.label;row.append(label);}
  for(const value of group.bars){
   const bar=typeof value==='string'?{chords:value}:value,t=bar.times?.[0];
   const box=Number.isFinite(t)&&makeSeek?makeSeek(bar.chords,t,group.label):doc.createElement('span');
   box.replaceChildren();box.classList.add('lyric-bar');
   if(bar.meter){const meter=doc.createElement('span');meter.className='lyric-meter';meter.textContent=bar.meter;box.append(meter);}
   for(const [i,symbol] of bar.chords.split(' ').entries())box.append(chordNode(doc,symbol,bar.times?.[i]));
   if(bar.note){const note=doc.createElement('span');note.className='lyric-bar-note';note.textContent=bar.note;box.append(note);}
   row.append(box);
  }
  parent.append(row);
 }
}
function legend(el,chart){
 el.replaceChildren();el.hidden=!chart;if(!chart)return;
 const doc=el.ownerDocument;
 const used=new Set(chart.sections?.flatMap(s=>s.lines.flatMap(l=>[l.role,...(l.spans||[]).map(p=>p.role)])));
 for(const [role,label] of Object.entries(roles).filter(([role])=>used.has(role))){
  const span=doc.createElement('span');span.dataset.role=role;span.textContent=label;el.append(span);
 }
 if(chart.status){const status=doc.createElement('span');status.className='lyric-chart-status';status.textContent=chart.status;status.title=chart.note||chart.source||'';el.append(status);}
 const key=doc.createElement('span');key.className='lyric-concert-key';key.dataset.chartKey=chart.key;el.append(key);
}
const unchanged=s=>s;
function addWrittenGrip(el,name,grips){
 if(!grips||!Object.hasOwn(grips,name))return;
 const hint=el.ownerDocument.createElement('small');hint.className='written-grip';
 hint.textContent=' '+grips[name];hint.title='Guitar fingering, lowest string first';el.append(hint);
}
function transpose(el,shift,key,keyLabel,shapeName=unchanged,grips){
 for(const chord of el.querySelectorAll('[data-chord]')){
  if(!chord.dataset.chord)continue;
  const name=shapeName(transposeChord(chord.dataset.chord,shift,key),chord);chord.textContent=name;chord.dataset.displayChord=name;
  addWrittenGrip(chord,name,grips);
 }
 for(const label of el.querySelectorAll('[data-chart-key]'))label.textContent=keyLabel||'Concert '+transposeChord(label.dataset.chartKey,shift,key);
 describe(el);
}
function describe(el){
 for(const line of el.querySelectorAll('.charted-line')){
  const chords=[...line.querySelectorAll('[data-chord]')].filter(c=>c.textContent).map(c=>
   (c.dataset&&'barOpen' in c.dataset?'| ':'')+c.textContent+(c.dataset?.singleHit!=null?' (single hit, then break)':'')+
   (c.dataset?.fermata!=null?' (fermata)':'')+(c.dataset&&'barClose' in c.dataset?' |':''));
  const labels=[line.dataset.baseLabel];
  if(el.dataset.harmony!=='false'&&line.dataset.singing)labels.push(line.dataset.singing);
  if(el.dataset.chords!=='false'&&chords.length)labels.push('chords '+chords.join(', '));
  line.setAttribute('aria-label',labels.join('; '));
 }
}
function display(el,{harmony=true,chords=true}={}){
 el.dataset.harmony=String(harmony);el.dataset.chords=String(chords);
 for(const word of el.querySelectorAll('.lyric-word')){
  if(harmony&&roles[word.dataset.role])word.title=roles[word.dataset.role];else word.removeAttribute('title');
 }
 describe(el);
}
/* Chord chart view: written bars, barlines and repeats from full-practice-charts.json.
   Bars come only from a source chart; they are never inferred from lyric timing.
   iReal-sourced bars carry their width in source cells (16 per line) and the source's line breaks. */
const accidental={'#':'♯',b:'♭'},markNames={In:'intro',V:'verse'},barOf=new WeakMap();
function chordParts(symbol){
 const m=/^([A-G])([#b]?)(.*?)(?:\/([A-G])([#b]?))?$/.exec(symbol||'');
 if(!m)return{root:symbol||'',quality:'',bass:''};
 return{root:m[1]+(accidental[m[2]]||''),quality:m[3].replace(/([#b])(?=\d)/g,(_,a)=>accidental[a]),
  bass:m[4]?m[4]+(accidental[m[5]]||''):''};
}
function sheetFor(data,song,reference='playlist'){
 const id=data?.recordings?.[song+'/'+reference];
 if(id&&data.charts?.[id])return{chart:data.charts[id]};
 const others=Object.keys(data?.recordings||{}).filter(k=>k.startsWith(song+'/')&&k!==song+'/'+reference)
  .map(k=>k.slice(song.length+1));
 return{chart:null,reason:data?.unavailable?.[song]||'',others};
}
function sheetRows(bars){
 const rows=[],layout=bars.some(b=>b.cells);let row=null,ending=0;
 bars.forEach((bar,i)=>{
  if(!row||bar.label||(layout?bar.row:(row.bars.length===4||bar.mark))){row={label:bar.label||'',bars:[],cells:0};rows.push(row);}
  if(bar.ending)ending=bar.ending;
  row.bars.push({bar,number:i+1,cells:bar.cells||4,ending:bar.ending||(ending?-ending:0)});
  row.cells+=bar.cells||4;
  // An ending runs to its closing barline, or up to the next ending or section.
  const next=bars[i+1];
  if(ending&&(bar.end||!next||next.ending||next.mark||next.label||next.start==='repeat'))ending=0;
 });
 for(const r of rows)r.columns=Math.max(16,r.cells);
 return rows;
}
function timesOf(text){return /^(\d+)x$/.exec(text)?.[1]||'';}
function amount(n){
 const whole=Math.floor(n),part={0.25:'¼',0.5:'½',0.75:'¾'}[n-whole]||'';
 return (whole||!part?String(whole):'')+part;
}
function pickupText(beats){return beats?'Pickup: '+amount(beats)+' '+(beats>1?'beats':'beat')+' before bar 1':'';}
function barLabel({bar,number,ending=0},symbols=bar.chords.map(([s])=>s)){
 const chords=bar.chords.map(([,at],i)=>{
  const length=(bar.chords[i+1]?.[1]??bar.beats)-at;
  return symbols[i]+(length===bar.beats?' for the whole bar':
   ' on beat '+amount(at+1)+' for '+amount(length)+(length===1?' beat':' beats'));
 });
 const before=[],after=[];
 if(bar.mark)before.push('section '+(markNames[bar.mark]||bar.mark));
 if(ending>0)before.push('ending '+ending);
 if(bar.start==='repeat')before.push('repeat starts');
 if(bar.segno)before.push('segno');
 if(bar.coda)before.push('coda');
 if(bar.fermata?.length)after.push('fermata');
 if(bar.end==='repeat')after.push('repeat ends');
 const times=(bar.texts||[]).map(timesOf).find(Boolean);
 if(times)after.push('played '+times+' times');
 if(bar.end==='final')after.push('end');
 return ['Bar '+number+(bar.meter?', '+bar.meter+' time':''),...before].join(', ')+': '+chords.join(', ')+
  (after.length?'; '+after.join(', '):'')+'.';
}
function paintChord(el,symbol){
 el.dataset.displayChord=symbol;
 const doc=el.ownerDocument,{root,quality,bass}=chordParts(symbol),add=(cls,text)=>{
  const span=doc.createElement('span');span.className=cls;span.textContent=text;el.append(span);};
 el.replaceChildren();add('sheet-root',root);if(quality)add('sheet-quality',quality);if(bass)add('sheet-bass','/'+bass);
}
const icons={
 segno:'<path d="M11 4.6c-.9-1.5-4.6-1.7-5 .5s5.6 3.6 5 6.1-4.6 2.4-5.4.6"/><path d="M4 13.5 12 2.5"/><circle class="dot" cx="4.4" cy="7.4" r="1.1"/><circle class="dot" cx="11.6" cy="8.6" r="1.1"/>',
 coda:'<circle cx="8" cy="8" r="4.6"/><path d="M8 1v14M1 8h14"/>',
 fermata:'<path d="M2.5 9.5a5.5 5.5 0 0 1 11 0"/><circle class="dot" cx="8" cy="8.4" r="1.1"/>'};
function icon(doc,name){
 const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 16 16');
 svg.setAttribute('class','sheet-icon sheet-'+name);svg.setAttribute('aria-hidden','true');svg.innerHTML=icons[name];return svg;
}
function sheetBar(doc,cell,previous){
 const {bar,number}=cell,el=doc.createElement('div'),say=doc.createElement('span'),head=doc.createElement('div'),beats=doc.createElement('div');
 el.className='sheet-bar';el.dataset.bar=String(number);el.dataset.cells=String(cell.cells);el.style.setProperty('--cells',String(cell.cells));
 if(bar.start)el.dataset.start=bar.start;if(bar.end)el.dataset.end=bar.end;if(previous?.end)el.classList.add('joined');
 say.className='sr-only sheet-say';say.textContent=barLabel(cell);el.append(say);
 head.className='sheet-head';beats.className='sheet-beats';beats.setAttribute('aria-hidden','true');
 if(bar.mark){const mark=doc.createElement('span');mark.className='sheet-mark';mark.textContent=bar.mark;mark.setAttribute('aria-hidden','true');head.append(mark);}
 if(bar.segno)head.append(icon(doc,'segno'));if(bar.coda)head.append(icon(doc,'coda'));
 for(const text of bar.texts||[]){
  const times=timesOf(text),note=doc.createElement('span');
  note.className=times?'sheet-times':'sheet-text';note.textContent=times?times+'×':text;
  (times?beats:head).append(note);  // a repeat count sits by its closing barline
 }
 if(head.childNodes.length)el.append(head);
 if(cell.ending){
  const ending=doc.createElement('span');ending.className='sheet-ending'+(cell.ending>0?' first':'');ending.setAttribute('aria-hidden','true');
  if(cell.ending>0)ending.textContent=cell.ending+'.';el.append(ending);
 }
 for(const side of ['start','end'])if(bar[side]){const edge=doc.createElement('span');edge.className=`sheet-edge ${side} ${bar[side]}`;beats.append(edge);}
 if(bar.meter){
  const meter=doc.createElement('span');meter.className='sheet-meter';
  for(const n of bar.meter.split('/')){const b=doc.createElement('b');b.textContent=n;meter.append(b);}beats.append(meter);
 }
 // Each chord's share of the bar follows its beats; a name too long for its share takes the room it needs,
 // and that minimum widens the bar rather than spilling into the next one.
 const grid=doc.createElement('div'),first=bar.chords[0]?.[1]||0;
 grid.className='sheet-grid';
 if(first>0){const rest=doc.createElement('span');rest.className='sheet-rest';rest.style.flexGrow=String(first);grid.append(rest);}
 bar.chords.forEach(([symbol,at],i)=>{
  const chord=doc.createElement('span'),end=bar.chords[i+1]?.[1]??bar.beats,name=doc.createElement('span');
  chord.className='sheet-chord';chord.dataset.sheetChord=symbol;chord.style.flexGrow=String(Math.max(end-at,0.25));
  if(bar.fermata?.includes(at))chord.append(icon(doc,'fermata'));
  name.className='sheet-name';paintChord(name,symbol);chord.append(name);grid.append(chord);
 });
 beats.append(grid);el.append(beats);
 barOf.set(el,cell);return el;
}
function sheet(body,found,{recordings={},choose,disabled=false}={}){
 const doc=body.ownerDocument,chart=found?.chart;
 body.replaceChildren();delete body.dataset.key;
 if(!chart){
  const box=doc.createElement('div'),title=doc.createElement('p'),why=doc.createElement('p'),others=found?.others||[];
  box.className='sheet-empty';title.className='sheet-empty-title';
  title.textContent=others.length?'No chord chart for this recording':'No chord chart for this song';
  why.textContent=found?.reason||(others.length?'Charts are matched to the recording they were checked against.':
   'No source chart with its bars is set up, so this view won’t guess them.');
  box.append(title,why);
  for(const ref of others){
   const p=doc.createElement('p'),button=doc.createElement('button');
   button.type='button';button.className='sheet-switch';button.dataset.reference=ref;button.disabled=disabled;
   button.textContent=recordings[ref]||ref;button.onclick=()=>choose?.(ref);
   p.append('Chart available for ',button);box.append(p);
  }
  body.append(box);return;
 }
 body.dataset.key=chart.key;
 const meta=doc.createElement('div'),add=(cls,text,title)=>{
  const s=doc.createElement('span');s.className=cls;s.textContent=text;if(title)s.title=title;meta.append(s);return s;};
 meta.className='sheet-meta';
 add('sheet-status',chart.status,chart.source?.file?'Source: '+chart.source.file:'');
 add('sheet-key','Concert '+chart.key).dataset.sheetKey=chart.key;
 add('sheet-count',chart.played!==chart.written?chart.written+' bars · '+chart.played+' with repeats':chart.written+' bars');
 if(chart.pickup)add('sheet-pickup',pickupText(chart.pickup));
 const note=doc.createElement('p');note.className='sheet-note';note.textContent=chart.note;
 const list=doc.createElement('div');list.className='sheet-rows';
 for(const row of sheetRows(chart.bars)){
  if(row.label){const h=doc.createElement('h3');h.className='sheet-label';h.textContent=row.label;list.append(h);}
  const line=doc.createElement('div'),num=doc.createElement('span'),cells=doc.createElement('div');
  line.className='sheet-row';num.className='sheet-number';num.textContent=row.bars[0].number;num.setAttribute('aria-hidden','true');
  // Widths follow the source cells, but no bar gets narrower than its chords; a short line keeps blank space.
  cells.className='sheet-line';cells.style.gridTemplateColumns=row.bars.map(c=>`minmax(min-content,${c.cells}fr)`)
   .concat(row.cells<16?[`${16-row.cells}fr`]:[]).join(' ');
  let previous=null;
  for(const cell of row.bars){cells.append(sheetBar(doc,cell,previous));previous=cell.bar;}
  line.append(num,cells);list.append(line);
 }
 body.append(meta,note,list);
}
function sheetTranspose(el,shift,key,keyLabel,shapeName=unchanged,grips){
 const name=(s,at)=>shapeName(transposeChord(s,shift,key),at);
 for(const chord of el.querySelectorAll('[data-sheet-chord]')){
  const ink=chord.querySelector('.sheet-name'),symbol=name(chord.dataset.sheetChord,chord);
  paintChord(ink,symbol);addWrittenGrip(ink,symbol,grips);
 }
 for(const label of el.querySelectorAll('[data-sheet-key]'))label.textContent=keyLabel||'Concert '+transposeChord(label.dataset.sheetKey,shift,key);
 for(const bar of el.querySelectorAll('.sheet-bar')){
  const cell=barOf.get(bar),say=bar.querySelector('.sheet-say');
  if(cell&&say)say.textContent=barLabel(cell,cell.bar.chords.map(([s])=>name(s,bar)));
 }
 sheetFit(el);
}
/* Shrink the type of a line only when its bars can't fit the pane (narrow phones, busy lines);
   as a last resort the line's bars wrap onto a second row instead of running off the pane.
   Lines are measured together at each step, so a refit costs a few layouts, not a few per line. */
function sheetFit(el){
 const lines=[...el.querySelectorAll('.sheet-line')],over=l=>l.clientWidth>0&&l.scrollWidth>l.clientWidth+1;
 for(const l of lines)l.classList.remove('tight','tighter','wrap');
 let todo=lines.filter(over);
 for(const step of ['tight','tighter','wrap']){
  if(!todo.length)break;
  for(const l of todo){if(step==='tighter')l.classList.remove('tight');l.classList.add(step);}
  todo=todo.filter(over);
 }
 if(el.parentElement?.id==='readerContent'&&el.clientWidth<=650){
  for(const l of lines){
   const left=l.getBoundingClientRect().left;
   for(const bar of l.children)bar.toggleAttribute('data-reader-line-start',Math.abs(bar.getBoundingClientRect().left-left)<1);
  }
 }
}
root.MeleteFullPracticeChart={roles,words,hasRoles,transposeChord,pitchDisplay,tabPitch,migrateCapo,migrateShift,adoptBandPitch,recordingKey,recordingShift,line,bars,legend,transpose,display,chordClock,
 pitchRecordings,migrateSongKey,setSongShift,validSongKey,nearestShift,chordParts,sheetFor,sheetRows,pickupText,barLabel,sheet,sheetTranspose,sheetFit,singleHit,markedChord,markLyricHold,leadMeter,leadHeading,fermataIcon:doc=>icon(doc,'fermata')};
if(typeof module!=='undefined')module.exports=root.MeleteFullPracticeChart;
})(globalThis);
