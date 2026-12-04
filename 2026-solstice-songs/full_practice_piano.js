/* Engraved rehearsal parts, transposed from their written pitch. */
(function(root){
'use strict';
const letters='CDEFGAB',natural=[0,2,4,5,7,9,11],mod=(n,m)=>(n%m+m)%m;
const keys=['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'],fifths=[0,-5,2,-3,4,-1,6,1,-4,3,-2,5];
const parts={
 'auld-lang-syne':{file:'auld-piano-intro',title:'Piano intro',label:'James Taylor piano intro',offset:{'james-taylor':2,playlist:-1},score:scoreFrom},
 'losing-it':{file:'losing-it-piano-intro',title:'Synth intro · RH',label:'Losing It right-hand synth intro',offset:{concert:0,playlist:0},score:ostinatoScore,minor:true},
 'timber-hearth':{file:'timber-hearth-guitar',title:'Guitar · intro and outro',label:'Timber Hearth guitar notation',offset:{playlist:0},score:guitarScore,guitar:true}
};
const available=s=>!!parts[s?.id]&&Object.hasOwn(parts[s.id].offset,s.referenceId||'playlist');
const text=(n,tag)=>n.querySelector(tag)?.textContent;
const keyLine=k=>7*Math.floor(k/12)+letters.indexOf(keys[mod(k,12)][0]);
function pitch(step,alter,octave,delta,relativeMajor=0){
 const i=letters.indexOf(step),midi=12*(octave+1)+natural[i]+alter+delta;
 const diatonic=7*octave+i+keyLine(relativeMajor+delta)-keyLine(relativeMajor);
 const j=mod(diatonic,7),o=Math.floor(diatonic/7);
 return {step:letters[j],alter:midi-12*(o+1)-natural[j],octave:o,line:diatonic};
}
function spelled(p){return p.step+(p.alter<0?'b':'#').repeat(Math.abs(p.alter));}
function harmony(h,delta,relativeMajor=0){
 const name=tag=>spelled(pitch(text(h,tag+'-step'),Number(text(h,tag+'-alter')||0),4,delta,relativeMajor));
 const kind=text(h,'kind'),adds=[...h.querySelectorAll('degree')].map(d=>text(d,'degree-value'));
 const suffix=kind==='suspended-fourth'&&adds.includes('7')?'7sus4':kind==='major'?(adds.length?'add'+adds.join('add'):''):h.querySelector('kind').getAttribute('text');
 return name('root')+suffix+(h.querySelector('bass')?'/'+name('bass'):'');
}
function shiftNote(n,delta,relativeMajor=0){
 const p=n.querySelector('pitch'),s=p.querySelector('step'),o=p.querySelector('octave'),a=p.querySelector('alter');
 const next=pitch(s.textContent,Number(a?.textContent||0),Number(o.textContent),delta,relativeMajor);
 s.textContent=next.step;o.textContent=next.octave;
 if(next.alter){const node=a||p.ownerDocument.createElement('alter');node.textContent=next.alter;p.insertBefore(node,o);}else a?.remove();
 n.querySelector('accidental')?.remove();
 return next.line;
}
const ledgerCost=(lines,bottom,top)=>lines.reduce((v,n)=>v+Math.floor(Math.max(bottom-n,n-top,0)/2)**2,0);
function allocate(groups){
 // alphaTab beams within a staff. Keep each written beam intact and put it
 // on the clef needing fewer ledger lines, retaining the original hand stem.
 let run=[];
 function flush(){
  const lines=run.flatMap(e=>e.lines);
  const bass=run[0].down||ledgerCost(lines,18,26)<ledgerCost(lines,30,38); // G2..A3, E4..F5
  for(const e of run)e.staff=bass?2:1;
  run=[];
 }
 for(const e of groups){
  const beam=text(e.notes[0],'beam[number="1"]');
  const continues=e.notes.some(n=>n.querySelector('tie[type="stop"]')),holds=e.notes.some(n=>n.querySelector('tie[type="start"]'));
  if((!beam||beam==='begin')&&run.length&&!continues)flush();
  run.push(e);if((!beam||beam==='end')&&!holds)flush();
 }
 if(run.length)flush();
}
function scoreFrom(A,source,delta,settings){
 const doc=new DOMParser().parseFromString(source,'application/xml');
 if(doc.querySelector('parsererror')||doc.querySelectorAll('part > measure').length!==4)throw Error('Invalid piano intro');
 doc.querySelector('key > fifths').textContent=fifths[mod(delta,12)];
 const plan=[];
 for(const m of doc.querySelectorAll('part > measure')){
  const events=[],original=[...m.children],backup=m.querySelector('backup'),lower=[];let chord;
  for(const n of original){
   if(n.tagName==='harmony'){chord=harmony(n,delta);n.remove();continue;}
   if(n.tagName!=='note')continue;
   const line=n.querySelector('pitch')?shiftNote(n,delta):null;
   // alphaTab 1.8 uses voice index 2 for lower-side rest collisions (as in Melete).
   if(text(n,'voice')!=='1'){n.querySelector('voice').textContent='3';continue;}
   if(!n.querySelector('chord')){events.push({notes:[],lines:[],chord,down:text(n,'stem')==='down'});chord=null;}
   events.at(-1).notes.push(n);events.at(-1).lines.push(line);
  }
  allocate(events);
  for(const e of events){
   const placeholder=e.notes[0].cloneNode(true);
   placeholder.querySelector('pitch').replaceWith(doc.createElement('rest'));
   for(const tag of placeholder.querySelectorAll('tie,notations,beam,stem'))tag.remove();
   for(const dest of [1,2]){
    const notes=dest===e.staff?e.notes.map(n=>n.cloneNode(true)):[placeholder.cloneNode(true)];
    for(const n of notes){n.querySelector('staff').textContent=dest;if(dest===1)backup.before(n);else lower.push(n);}
   }
   for(const n of e.notes)n.remove();
  }
  backup.after(...lower,backup.cloneNode(true));plan.push(events);
 }
 const data=new TextEncoder().encode(new XMLSerializer().serializeToString(doc));
 const score=A.importer.ScoreLoader.loadScoreFromBytes(data,settings),[top,bottom]=score.tracks[0].staves;
 for(const [m,events] of plan.entries())for(const [i,e] of events.entries()){
  const a=top.bars[m].voices[0].beats[i],b=bottom.bars[m].voices[0].beats[i];
  (e.staff===1?b:a).isEmpty=true;
  if(e.chord){const c=new A.model.Chord();c.name=e.chord;c.showDiagram=false;top.addChord(e.chord,c);a.chordId=e.chord;}
 }
 return score;
}
function ostinatoScore(A,source,delta,settings){
 const doc=new DOMParser().parseFromString(source,'application/xml'),bars=[...doc.querySelectorAll('part > measure')];
 if(bars.length!==10||bars.some(b=>b.querySelectorAll('note').length!==5))throw Error('Invalid Losing It keyboard part');
 const relativeMajor=6; // Native D-sharp minor shares F-sharp major's spelling.
 doc.querySelector('key > fifths').textContent=fifths[mod(relativeMajor+delta,12)];
 const lines=[],chords=[];
 for(const bar of bars){
  const h=bar.querySelector('harmony');chords.push(h?harmony(h,delta,relativeMajor):null);h?.remove();
  for(const n of bar.querySelectorAll('note'))lines.push(shiftNote(n,delta,relativeMajor));
 }
 const bass=ledgerCost(lines,18,26)<=ledgerCost(lines,30,38);
 doc.querySelector('clef > sign').textContent=bass?'F':'G';doc.querySelector('clef > line').textContent=bass?'4':'2';
 const score=A.importer.ScoreLoader.loadScoreFromBytes(new TextEncoder().encode(new XMLSerializer().serializeToString(doc)),settings);
 const staff=score.tracks[0].staves[0];
 for(const [i,bar] of staff.bars.entries()){
  const beats=bar.voices[0].beats;
  if(chords[i]){const c=new A.model.Chord();c.name=chords[i];c.showDiagram=false;staff.addChord(c.name,c);beats[0].chordId=c.name;}
 }
 return score;
}
function guitarScore(A,source,delta,settings){
 const doc=new DOMParser().parseFromString(source,'application/xml'),bars=[...doc.querySelectorAll('part > measure')];
 if(doc.querySelector('parsererror')||bars.length!==25||!bars[8].querySelector('time'))throw Error('Invalid Timber Hearth score');
 doc.querySelector('key > fifths').textContent=fifths[mod(delta,12)];
 const marks=bars.map(bar=>{
  let beat=0;const chords=[];
  for(const e of [...bar.children]){
   if(e.tagName==='harmony'){chords.push([beat,harmony(e,delta)]);e.remove();}
   if(e.tagName==='note'){shiftNote(e,delta);if(!e.querySelector('chord'))beat++;}
  }
  return chords;
 });
 const score=A.importer.ScoreLoader.loadScoreFromBytes(new TextEncoder().encode(new XMLSerializer().serializeToString(doc)),settings);
 const staff=score.tracks[0].staves[0];
 for(const [i,chords] of marks.entries())for(const [j,name] of chords){
  const c=new A.model.Chord();c.name=name;c.showDiagram=false;staff.addChord(name,c);staff.bars[i].voices[0].beats[j].chordId=name;
 }
 return score;
}
function engraveGuitarTab(A,score,displayShift,position){
 const staff=score.tracks[0].staves[0],plan=[];
 // The written score was authored in capo-3 shapes; concert-pitch display
 // changes the staff, never the string/fret used for the sounding note.
 const shapeMinusWritten=3+position.shift-displayShift;
 for(const bar of staff.bars)for(const beat of bar.voices[0].beats){
  const spots=root.MeleteGuitarFrets.grip(beat.notes.map(n=>n.realValue+shapeMinusWritten),position.capo);
  if(!spots)return false;
  plan.push([beat,spots]);
 }
 staff.stringTuning=A.model.Tuning.getDefaultTuningFor(6);staff.capo=position.capo;
 staff.displayTranspositionPitch+=position.capo+shapeMinusWritten;
 staff.showStandardNotation=staff.showTablature=true;
 for(const [beat,spots] of plan){
  for(const [i,n] of beat.notes.entries()){
   n.string=6-spots[i].line;n.fret=spots[i].fret;beat.noteStringLookup.set(n.string,n);
  }
  beat.minStringNote=beat.notes.reduce((best,n)=>!best||n.string<best.string?n:best,null);
  beat.maxStringNote=beat.notes.reduce((best,n)=>!best||n.string>best.string?n:best,null);
 }
 return true;
}
const pickupBarLabels=new WeakMap();
function staffScore(A,source,delta,settings,part){
 const doc=new DOMParser().parseFromString(source,'application/xml');
 const staves=[...doc.querySelectorAll('part-list > score-part > part-name')].map(n=>n.textContent);
 if(doc.querySelector('parsererror')||doc.querySelectorAll('score-partwise > part').length!==part.staves.length||
    staves.some((s,i)=>s!==part.staves[i])||staves.length!==part.staves.length)throw Error('Score parts do not match the rehearsal edition');
 // Reflow for the available width, keeping authored section breaks as layout hints.
 for(const m of doc.querySelectorAll('part > measure')){
  m.removeAttribute('width');m.querySelector('print')?.remove();
  if(m.querySelector('rehearsal')&&m.querySelector('note > pitch')){
   const start=doc.createElement('print');start.setAttribute('new-system','yes');m.prepend(start);
  }
 }
 // alphaTab reads lyric text but drops MusicXML's syllabic continuations.
 for(const lyric of doc.querySelectorAll('note > lyric')){
  const syllable=lyric.querySelector('text:last-of-type');
  if(syllable&&['begin','middle'].includes(text(lyric,'syllabic'))&&!syllable.textContent.endsWith('-'))syllable.textContent+='-';
 }
 if(delta){
  for(const k of doc.querySelectorAll('key > fifths'))k.textContent=fifths[mod(7*Number(k.textContent)+delta,12)];
  for(const p of doc.querySelectorAll('part > measure > note > pitch'))shiftNote(p.parentElement,delta,part.relativeMajor);
  for(const el of doc.querySelectorAll('harmony > root, harmony > bass')){
   const prefix=el.tagName,step=el.querySelector(prefix+'-step'),alter=el.querySelector(prefix+'-alter');
   const next=pitch(step.textContent,Number(alter?.textContent||0),4,delta,part.relativeMajor);
   step.textContent=next.step;
   if(next.alter){const a=alter||doc.createElement(prefix+'-alter');a.textContent=next.alter;step.after(a);}else alter?.remove();
  }
 }
 const score=A.importer.ScoreLoader.loadScoreFromBytes(new TextEncoder().encode(new XMLSerializer().serializeToString(doc)),settings);
 const measures=doc.querySelector('score-partwise > part').querySelectorAll(':scope > measure');
 if(measures[0]?.getAttribute('implicit')==='yes'&&measures[0].getAttribute('number')==='0')
  pickupBarLabels.set(score,Array.from(measures,m=>m.getAttribute('number')));
 // Restore known missing syllables for display only when this edition still has the original gaps.
 for(const fix of part.lyricRepairs||[]){
  const staff=score.tracks.find(t=>t.name===fix.staff)?.staves[0];
  const notes=staff?.bars[fix.measure-1]?.voices[0].beats.filter(b=>b.notes.length);
  if(!notes||notes.length!==fix.before.length||notes.length!==fix.after.length||
     !notes.every((b,i)=>(b.lyrics?.[0]||'')===fix.before[i]))continue;
  notes.forEach((b,i)=>{b.lyrics=[fix.after[i],...(b.lyrics||[]).slice(1)];});
 }
 if(staves.length===1)score.stylesheet.perTrackMultiBarRest=new Set([0]);
 return score;
}
let lib;const sources=new Map();
function assets(file){
 lib??=root.alphaTab?Promise.resolve(root.alphaTab):new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src=SolsticeBook.url('vendor/alphaTab.min.js');
  s.onload=()=>resolve(root.alphaTab);s.onerror=()=>{s.remove();reject(Error('alphaTab unavailable'));};document.head.append(s);
 }).catch(e=>{lib=null;throw e;});
 if(!sources.has(file))sources.set(file,SolsticeBook.read('scores/'+file+'.musicxml').then(r=>{if(!r.ok)throw Error('Instrument part unavailable');return r.text();}).catch(e=>{sources.delete(file);throw e;}));
 return Promise.all([lib,sources.get(file)]);
}
function bind(body,ink,key,status){
 let api,generation=0,last='',delta=null,part,tab=null;
 function clear(){generation++;api?.destroy();api=null;last='';delta=null;part=null;ink.replaceChildren();status.textContent='';body.removeAttribute('aria-busy');delete body.dataset.renderedKey;delete body.dataset.renderedTab;}
 async function draw(){
  if(delta===null||body.hidden||!body.clientWidth)return;
  const width=body.clientWidth,p=part,instrument=p.kind==='staff-score';
  const normalColumns=instrument?(width<500?2:width<850?4:6):p.minor?(width<620?2:5):p.guitar?(width<500?2:width<820?3:4):(width<560?1:width<1220?2:4);
  const columns=p.minBarWidth?Math.min(normalColumns,Math.max(1,Math.floor(width/p.minBarWidth))):normalColumns;
  const color=getComputedStyle(body).color,position=p.guitar?tab:null,stamp=[p.file,delta,color,columns,position?.shift,position?.capo].join(':');
  if(last===stamp)return;
  const run=++generation;last=stamp;const d=delta;
  const tonic=instrument?spelled(pitch(p.tonic[0],p.tonic.endsWith('#')?1:p.tonic.endsWith('b')?-1:0,4,d,p.relativeMajor)):p.minor?spelled(pitch('D',1,3,d,6)):keys[mod(d,12)];
  body.querySelector('header strong').textContent=p.heading||p.title;body.setAttribute('aria-label',p.label);
  const xml=body.querySelector('.part-xml');xml.hidden=!p.guitar&&!instrument;
  if(!xml.hidden){xml.href=SolsticeBook.url('scores/'+p.file+'.musicxml');xml.download=p.file.split('/').pop()+'.musicxml';xml.title=instrument?'Download '+p.staves.join(' and ').toLowerCase()+' score for MuseScore':'Download capo-3 guitar score for MuseScore';xml.setAttribute('aria-label',xml.title);}
  else xml.removeAttribute('href');
  key.textContent=tonic.replace('#','♯').replace('b','♭')+(p.minor?' minor':' major');body.setAttribute('aria-busy','true');delete body.dataset.renderedKey;delete body.dataset.renderedTab;
  if(!api)status.textContent='Loading notation…';
  const fail=()=>{if(run===generation){last='';body.removeAttribute('aria-busy');status.textContent='Could not load notation. ';const retry=document.createElement('button');retry.textContent='Retry';retry.onclick=draw;status.append(retry);}};
  try{
   const [A,xml]=await assets(p.file);if(run!==generation)return;
   const cfg=new A.Settings();Object.assign(cfg.core,{useWorkers:false,enableLazyLoading:false});
   cfg.core.smuflFontSources=new Map([[A.FontFileFormat.Woff2,SolsticeBook.url('vendor/Bravura.woff2')]]);
   cfg.player.enablePlayer=false;cfg.player.scrollMode=A.ScrollMode.Off;
   Object.assign(cfg.display,{layoutMode:A.LayoutMode.Page,staveProfile:A.StaveProfile.Score,scale:columns===1?.88:1,barsPerRow:columns,
    justifyLastSystem:true,padding:[14,6,10,8],firstSystemPaddingTop:0,notationStaffPaddingTop:2,notationStaffPaddingBottom:2});
   for(const n of ['ScoreTitle','ScoreSubTitle','ScoreArtist','ScoreAlbum','ScoreMusic','ScoreWords','ScoreWordsAndMusic','ScoreCopyright','TrackNames','ChordDiagrams','EffectTempo','EffectDynamics'])
    cfg.notation.elements.set(A.NotationElement[n],false);
   const rgb=color.match(/\d+/g).slice(0,3).map(Number),dark=rgb[0]>150,C=A.model.Color;
   const tones=cfg.display.resources;tones.mainGlyphColor=tones.scoreInfoColor=tones.secondaryGlyphColor=new C(...rgb);
   tones.staffLineColor=tones.barSeparatorColor=dark?new C(147,161,152):new C(113,125,119);
   tones.barNumberColor=dark?new C(201,215,205):new C(76,89,82);
   if(instrument){
    cfg.notation.elements.set(A.NotationElement.EffectDynamics,true);
    if(p.barsPerRow)cfg.display.barsPerRow=Math.min(columns,p.barsPerRow);
    if(p.staves.length>1){cfg.notation.elements.set(A.NotationElement.TrackNames,true);Object.assign(cfg.display,{barsPerRow:-1,systemPaddingTop:27,firstSystemPaddingTop:17});}
   }
   if(p.guitar)Object.assign(cfg.display,{systemPaddingTop:22,firstSystemPaddingTop:22});
   const score=(instrument?staffScore:p.score)(A,xml,d,cfg,p);
   const withTab=!!position&&engraveGuitarTab(A,score,d,position);
   if(withTab){
    cfg.display.staveProfile=A.StaveProfile.ScoreTab;
    for(const name of ['GuitarTuning','EffectCapo'])cfg.notation.elements.set(A.NotationElement[name],false);
   }
   const raisedMarks=p.guitar||instrument&&p.staves.length>1?new Set(score.masterBars.filter(b=>b.section).map(b=>'['+b.section.marker+']')):null;
   const labels=pickupBarLabels.get(score);
   api?.destroy();ink.replaceChildren();api=new A.AlphaTabApi(ink,cfg);api.error.on(fail);
   api.renderFinished.on(()=>{if(run!==generation)return;
    for(const t of ink.querySelectorAll('svg text')){
     const label=t.textContent.trim();if(label==='rendered by alphaTab')t.remove();
     // alphaTab numbers from its array index even when the first bar is a pickup.
     else if(labels&&/^\d+$/.test(label)&&t.getAttribute('fill')===tones.barNumberColor.rgba&&!t.hasAttribute('data-score-measure')){
      const authored=labels[Number(label)-1];if(authored!=null){t.dataset.scoreMeasure=authored;t.textContent=authored==='0'?'':authored+'  ';}
     }
     // alphaTab shares the row for a first-beat chord and a section at the same beat.
     else if(raisedMarks?.has(label))t.setAttribute('dy','-17');
    }
    body.dataset.renderedKey=tonic+(p.minor?'m':'');body.dataset.renderedTab=String(withTab);body.removeAttribute('aria-busy');
    status.textContent=position&&!withTab?'This score extends outside the playable frets at this key and capo.':'';
   });
   api.renderScore(score,instrument?score.tracks.map(t=>t.index):[0]);
  }catch(e){console.warn('Instrument notation:',e);fail();}
 }
 new ResizeObserver(draw).observe(body);matchMedia('(prefers-color-scheme: dark)').addEventListener('change',draw);
 return {clear,refresh:draw,show(s,shift,entry,position=null){part=entry||parts[s.id];tab=position;delta=part.offset[s.referenceId||'playlist']+shift;void draw();}};
}
root.MeleteFullPracticePiano={available,bind,scoreFrom,ostinatoScore,staffScore,engraveGuitarTab};
})(globalThis);
