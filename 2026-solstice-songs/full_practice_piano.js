/* Engraved rehearsal parts, transposed from their written pitch. */
(function(root){
'use strict';
const letters='CDEFGAB',natural=[0,2,4,5,7,9,11],mod=(n,m)=>(n%m+m)%m;
const keys=['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'],fifths=[0,-5,2,-3,4,-1,6,1,-4,3,-2,5];
const parts={
 'auld-lang-syne':{file:'auld-piano-intro',title:'Piano intro',label:'James Taylor piano intro',offset:{'james-taylor':2,playlist:-1},score:scoreFrom},
 'losing-it':{file:'losing-it-keys',title:'Concert keys',label:'Losing It full keyboard part',offset:{concert:-3,playlist:-3},
  kind:'staff-score',staves:['Guitar RH','Synth LH'],tonic:'F#',relativeMajor:9,minor:true,keyboardForm:true},
 'timber-hearth':{file:'timber-hearth-guitar',title:'Guitar · intro and outro',label:'Timber Hearth guitar notation',offset:{playlist:0},score:guitarScore,guitar:true}
};
const available=s=>!!parts[s?.id]&&Object.hasOwn(parts[s.id].offset,s.referenceId||'playlist');
function keysPart(s,concert){
 if(s?.id!=='losing-it'||!available(s))return null;
 const part=parts[s.id];
 if(!concert)return {...part,file:'losing-it-keys-studio',title:'Studio keys'};
 return {...part,file:'losing-it-performance-five-hits',native:true,tonic:'A',relativeMajor:0,
  offset:{concert:-6,playlist:-6},staves:['Electric Guitar','Tenor Saxophone']};
}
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
const keysCueNames=new WeakMap(),keysAccentBars=new WeakSet(),keysGreenChords=new WeakSet();
function finishKeysSystem(svg,cues,trebleGlyph){
 const texts=[...svg.querySelectorAll('text')],treble=texts.find(t=>t.textContent===trebleGlyph);
 if(!treble)return false;
 // Both hands are engraved. Keep the original cues above the treble, not their bass-staff copies.
 const split=treble.getCTM()?.f;
 if(split==null)return true;
 for(const t of texts){
  if(cues.has(t.textContent.trim())&&t.y.baseVal.length&&t.getCTM().f+t.y.baseVal.getItem(0).value>split)t.remove();
 }
 return true;
}
const focusScores=new WeakSet(),singerEngravers=new WeakSet();
// An invisible, rhythm-only voice spaces the other singers' words under Mark's
// actual rests. It has no pitches, never replaces a rest, and cannot be auditioned.
function addSingerCues(doc,focus){
 const parts=Array.from(doc.querySelectorAll('score-partwise > part')),divs=parts.map(()=>1);
 const values=[['whole',4],['half',2],['quarter',1],['eighth',.5],['16th',.25],['32nd',.125]]
  .flatMap(([type,len])=>[[1.5*len,type,true],[len,type,false]]).sort((a,b)=>b[0]-a[0]);
 const child=(el,name,value)=>{const c=doc.createElement(name);if(value!=null)c.textContent=value;el.append(c);return c;};
 for(const [i,m] of Array.from(parts[focus].children).entries()){
  const voices=parts.map((p,j)=>{
   const bar=p.children[i];divs[j]=Number(text(bar,'attributes > divisions'))||divs[j];let at=0;
   return Array.from(bar.querySelectorAll(':scope > note'),n=>{
    const start=at;at+=Number(text(n,'duration'))/divs[j];
    return {start,end:at,rest:!!n.querySelector('rest'),lyric:n.querySelector('lyric')};
   });
  });
  const own=voices[focus],cues=new Map();
  for(const [j,voice] of voices.entries())if(j!==focus)for(const {start,lyric} of voice)
   if(lyric&&!cues.has(start)&&own.some(b=>b.rest&&b.start<=start&&start<b.end))cues.set(start,lyric);
  if(!cues.size)continue;
  const end=own.at(-1).end,division=divs[focus],backup=child(m,'backup');
  child(backup,'duration',end*division);
  const points=[...new Set([0,...cues.keys(),end])].sort((a,b)=>a-b);
  for(let k=0;k<points.length-1;k++)for(let at=points[k];at<points[k+1];){
   const value=values.find(([q])=>q<=points[k+1]-at&&Number.isInteger(q*division));
   if(!value)throw Error('Unsupported lyric cue duration at measure '+(i+1));
   const [q,type,dot]=value,n=child(m,'note');child(n,'rest');child(n,'duration',q*division);
   child(n,'voice',2);child(n,'type',type);if(dot)child(n,'dot');
   if(cues.has(at))n.append(cues.get(at).cloneNode(true));
   at+=q;
  }
 }
}
function installSingerEngraving(A){
 const factories=A.Environment.defaultRenderers;
 if(singerEngravers.has(factories))return;
 singerEngravers.add(factories);
 const E=A.NotationElement,staff=factories.find(f=>f.staffId==='score');
 const above=staff.effectBands.find(b=>b.effect.notationElement===E.EffectFermata).mode;
 const belongs=b=>focusScores.has(b.voice.bar.staff.track.score);
 function tagged(g,cls){
  const paint=g.paint;
  g.paint=function(x,y,canvas){canvas.beginGroup(cls);try{paint.call(this,x,y,canvas);}finally{canvas.endGroup();}};
  return g;
 }
 for(const band of [...staff.effectBands]){
  const e=band.effect;if(![E.EffectDynamics,E.EffectCrescendo].includes(e.notationElement))continue;
  const test=e.shouldCreateGlyph.bind(e),create=e.createNewGlyph.bind(e);
  // Only the personal edition moves these bands; the full score and other songs keep their engravings.
  const upper=Object.create(e,{effectId:{value:'singer-above-'+e.effectId},
   shouldCreateGlyph:{value:(cfg,b)=>belongs(b)&&b.voice.index===0&&test(cfg,b)},
   createNewGlyph:{value:(renderer,b)=>tagged(create(renderer,b),'singer-expression m'+(b.voice.bar.index+1))}});
  e.shouldCreateGlyph=(cfg,b)=>!belongs(b)&&test(cfg,b);
  staff.effectBands.push({effect:upper,mode:above});
 }
 const lyrics=factories.flatMap(f=>f.effectBands).find(b=>b.effect.notationElement===E.EffectLyrics).effect;
 const create=lyrics.createNewGlyph.bind(lyrics);
 lyrics.createNewGlyph=(renderer,b)=>{
  const g=create(renderer,b);
  if(!belongs(b))return g;
  if(b.voice.index)g.font=A.model.Font.withFamilyList(g.font.families,g.font.size,A.model.FontStyle.Italic,g.font.weight);
  return tagged(g,(b.voice.index?'voice-cue':'voice-own')+' m'+(b.voice.bar.index+1)+' t'+b.displayStart);
 };
}
function alignSingerWords(svg){
 const words=[...svg.querySelectorAll(':is(.voice-own,.voice-cue) text')];
 if(!words.length)return;
 // AlphaTab allocates separate lyric lanes for the two rhythmic voices. These
 // never sing together, so both can use its nearest lyric row below the staff.
 const staffLines=[...svg.querySelectorAll(':scope > rect')].filter(r=>r.width.baseVal.value>35&&r.height.baseVal.value<2);
 const staffBottom=Math.max(0,...staffLines.map(r=>r.y.baseVal.value+r.height.baseVal.value));
 const y=Math.max(staffBottom+5,Math.min(...words.map(w=>w.y.baseVal.getItem(0).value)));
 for(const w of words)w.setAttribute('y',y);
}
function staffScore(A,source,delta,settings,part,focus=-1){
 const doc=new DOMParser().parseFromString(source,'application/xml');
 const staves=[...doc.querySelectorAll('part-list > score-part > part-name')].map(n=>n.textContent);
 if(doc.querySelector('parsererror')||doc.querySelectorAll('score-partwise > part').length!==part.staves.length||
    staves.some((s,i)=>s!==part.staves[i])||staves.length!==part.staves.length)throw Error('Score parts do not match the rehearsal edition');
 if(part.native){
  // The sax is the synth playback patch in the native concert-pitch score.
  [...doc.querySelectorAll('part-list > score-part')].forEach((el,i)=>{
   el.querySelector('part-name').textContent=['Guitar','Synth'][i];
   el.querySelector('part-abbreviation').textContent=['Gtr.','Syn.'][i];
  });
 }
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
 const measures=doc.querySelector('score-partwise > part').querySelectorAll(':scope > measure');
 // Keep the two 3+2 chord attacks distinct, even above a silent guitar staff.
 const keyboardMarks=part.keyboardForm?Array.from(measures,m=>{
  const names=[];let beat=0;
  for(const el of [...m.children]){
   if(el.tagName==='harmony'){names.push([beat,harmony(el,0,part.relativeMajor),el.getAttribute('color')]);el.remove();}
   if(el.tagName==='note'&&!el.querySelector('chord'))beat++;
  }
  return names;
 }):null;
 // alphaTab only imports the first bar of a MusicXML simile span, adding a phantom
 // quarter rest there. Apply the span per staff without changing any beat durations.
 const similes=part.keyboardForm?Array.from(doc.querySelectorAll('score-partwise > part'),staff=>{
  let active=false;
  return Array.from(staff.querySelectorAll(':scope > measure'),m=>{
   const mark=m.querySelector('measure-repeat');
   if(mark){active=mark.getAttribute('type')==='start';mark.remove();}
   if(active){
    // This is the display copy. Keep the sounding notes in the downloadable
    // score, but give the simile a clear bar instead of overprinting its notes.
    const notes=[...m.querySelectorAll(':scope > note')],duration=notes.reduce((sum,n)=>sum+(n.querySelector('chord')?0:Number(text(n,'duration'))),0);
    const empty=doc.createElement('note'),r=doc.createElement('rest');r.setAttribute('measure','yes');empty.append(r);
    for(const [name,value] of [['duration',duration],['voice',1]]){const el=doc.createElement(name);el.textContent=value;empty.append(el);}
    notes[0].before(empty);notes.forEach(n=>n.remove());
   }
   return active;
  });
 }):null;
 if(focus>=0)addSingerCues(doc,focus);
 const score=A.importer.ScoreLoader.loadScoreFromBytes(new TextEncoder().encode(new XMLSerializer().serializeToString(doc)),settings);
 if(part.native){
  const staff=score.tracks[0].staves[0],M=A.model,gray=M.Color.fromJson('#808080');
  measures.forEach((m,i)=>{
   const bar=staff.bars[i],beats=bar.voices[0].beats;
   // MuseScore writes editorial color on individual noteheads, not on the chord.
   // Match by written event and sounding pitch, including tied continuations.
   let index=-1;
   for(const note of m.querySelectorAll(':scope > note')){
    if(text(note,'voice')!=='1')continue;
    if(!note.querySelector('chord'))index++;
    if(note.querySelector('notehead')?.getAttribute('color')!=='#808080')continue;
    const p=note.querySelector('pitch'),value=12*(1+Number(text(p,'octave')))+natural[letters.indexOf(text(p,'step'))]+Number(text(p,'alter')||0);
    const beat=beats[index],n=beat?.notes.find(x=>x.realValue===value);
    if(!n)throw Error('Optional guitar note mismatch in bar '+(i+1));
    n.style??=new M.NoteStyle();
    for(const e of ['StandardNotationNoteHead','StandardNotationAccidentals','StandardNotationEffects'])n.style.colors.set(M.NoteSubElement[e],gray);
    if(note.querySelector('stem')?.getAttribute('color')==='#808080'){
     beat.style??=new M.BeatStyle();
     for(const e of ['StandardNotationStem','StandardNotationFlags'])beat.style.colors.set(M.BeatSubElement[e],gray);
    }
   }
   // A silent guitar bar may still carry the lyric cue between the staves.
   if(bar.isRestOnly&&bar.voices.some(v=>v.beats.some(b=>b.lyrics?.some(Boolean))))
    Object.defineProperties(bar,{isEmpty:{value:false},isRestOnly:{value:false}});
  });
 }
 if(focus>=0){
  installSingerEngraving(A);focusScores.add(score);
  const mark=score.tracks[focus].staves[0];
  for(const bar of mark.bars)for(const b of bar.voices[1]?.beats||[])b.isEmpty=true;
  score.stylesheet.perTrackMultiBarRest=new Set();
 }
 if(keyboardMarks){
  score.stylesheet.hideEmptyStaves=score.stylesheet.hideEmptyStavesInFirstSystem=true;
  similes.forEach((bars,t)=>bars.forEach((on,i)=>{
   const b=score.tracks[t].staves[0].bars[i];
   if(on){b.simileMark=A.model.SimileMark.Simple;b.voices[0].beats[0].isEmpty=true;}
   // alphaTab treats both similes and chord-only bars as rests when hiding staves.
   // A simile is played; the synth staff also carries the form when both hands rest.
   if((on||t===1)&&(b.isEmpty||b.isRestOnly))
    Object.defineProperties(b,{isEmpty:{value:false},isRestOnly:{value:false}});
  }));
  const [staff,bass]=score.tracks.map(t=>t.staves[0]),cues=new Set();
  keysCueNames.set(score,cues);
  const putChord=(s,b,name,color)=>{
   if(!s.hasChord(name)){const c=new A.model.Chord();c.name=name;c.showDiagram=false;s.addChord(name,c);}
   b.chordId=name;
   if(color==='#176B36')keysGreenChords.add(b);
  };
  keyboardMarks.forEach((marks,i)=>{
   const bar=staff.bars[i],beats=bar.voices[0].beats.filter(b=>!b.isEmpty);
   const lower=bass.bars[i].voices[0].beats,cutaway=bar.isEmpty||bar.isRestOnly;
   for(const [j,name,color] of marks){
    if(color==='#A62936')keysAccentBars.add(score.masterBars[i]);
    putChord(staff,beats[j],name,color);cues.add(name);
    if(cutaway)putChord(bass,lower.find(b=>b.playbackStart===beats[j].playbackStart),name,color);
   }
   const section=score.masterBars[i].section;
   if(cutaway&&section){
    const label=(section.marker?'['+section.marker+'] ':'')+section.text;
    lower[0].text=label.trim();cues.add(lower[0].text);
   }
  });
 }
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
function rehearsalInk(A,score,ink,green){
 const M=A.model,staves=score.tracks.flatMap(track=>track.staves);
 const paint=(item,Style,elements,color=ink)=>{
  item.style??=new Style();for(const e of elements)item.style.colors.set(e,color);
 };
 let last=null;
 for(const [i,master] of score.masterBars.entries()){
  const meter=master.timeSignatureNumerator+'/'+master.timeSignatureDenominator;
  if(last&&last!==meter)for(const staff of staves)
   paint(staff.bars[i],M.BarStyle,[M.BarSubElement.StandardNotationTimeSignature,M.BarSubElement.GuitarTabsTimeSignature]);
  last=meter;
  if(!keysAccentBars.has(master)&&!keysCueNames.has(score))continue;
  for(const staff of staves)for(const beat of staff.bars[i].voices[0].beats){
   if(keysGreenChords.has(beat))paint(beat,M.BeatStyle,[M.BeatSubElement.Effects],green);
   if(!keysAccentBars.has(master))continue;
   paint(beat,M.BeatStyle,[M.BeatSubElement.Effects,M.BeatSubElement.StandardNotationStem,M.BeatSubElement.StandardNotationFlags]);
   for(const note of beat.notes)paint(note,M.NoteStyle,[M.NoteSubElement.StandardNotationNoteHead,M.NoteSubElement.StandardNotationAccidentals]);
  }
 }
}
let lib;const sources=new Map();
function assets(file){
 lib??=root.alphaTab?Promise.resolve(root.alphaTab):SolsticeBook.loadScript('vendor/alphaTab.min.js').then(()=>root.alphaTab).catch(e=>{lib=null;throw e;});
 if(!sources.has(file))sources.set(file,SolsticeBook.read('scores/'+file+'.musicxml').then(r=>{if(!r.ok)throw Error('Instrument part unavailable');return r.text();}).catch(e=>{sources.delete(file);throw e;}));
 return Promise.all([lib,sources.get(file)]);
}
function bind(body,ink,key,status,preview,onLayout){
 let api,generation=0,last='',delta=null,part,tab=null,hit=null;
 const scope=body.querySelector('#singerScoreScope'),options=scope?[...scope.querySelectorAll('button')]:[];
 let full=false;
 try{full=localStorage.getItem('solstice-stay-trio-scope')==='full';}catch{}
 function showScope(){
  if(!scope)return;
  scope.hidden=!part?.focusStaff;
  if(scope.hidden)return;
  const n=Number(full);options[0].textContent=part.focusStaff;
  options.forEach((el,j)=>{el.setAttribute('aria-selected',String(j===n));el.tabIndex=j===n?0:-1;});
  const thumb=scope.querySelector('.pill-thumb');
  thumb.style.width=options[n].offsetWidth+'px';thumb.style.transform='translateX('+options[n].offsetLeft+'px)';
 }
 function choose(next,focus=false){
  full=next;try{localStorage.setItem('solstice-stay-trio-scope',full?'full':'part');}catch{}
  showScope();if(focus)options[Number(full)].focus({preventScroll:true});void draw();
 }
 scope?.addEventListener('click',()=>choose(!full));
 scope?.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();choose(e.key==='End'||e.key==='ArrowRight',true);
 });
 const notes=root.MeleteScorePreview;
 const cancelPreview=notes.bind(ink,{hit:(...args)=>hit?.(...args)||null,preview});
 function resetHits(){cancelPreview();hit=null;}
 function clear(){generation++;resetHits();api?.destroy();api=null;last='';delta=null;part=null;showScope();ink.replaceChildren();status.textContent='';body.removeAttribute('aria-busy');delete body.dataset.renderedKey;delete body.dataset.renderedTab;delete body.dataset.singerScope;}
 async function draw(){
  if(delta===null||body.hidden||!body.clientWidth)return;
  const width=body.clientWidth,p=part,instrument=p.kind==='staff-score';
  const normalColumns=instrument?(width<500?2:width<850?4:6):p.minor?(width<620?2:5):p.guitar?(width<500?2:width<820?3:4):(width<560?1:width<1220?2:4);
  const columns=p.minBarWidth?Math.min(normalColumns,Math.max(1,Math.floor(width/p.minBarWidth))):normalColumns;
  const style=getComputedStyle(body),color=style.color,cueInk=style.getPropertyValue('--lyric-harmony').trim();
  showScope();
  const focus=scope&&p.focusStaff&&!full?p.staves.indexOf(p.focusStaff):-1;
  const position=p.guitar?tab:null,stamp=[p.file,delta,color,cueInk,columns,position?.shift,position?.capo,focus].join(':');
  if(last===stamp)return;
  const run=++generation;resetHits();last=stamp;const d=delta;
  const tonic=instrument?spelled(pitch(p.tonic[0],p.tonic.endsWith('#')?1:p.tonic.endsWith('b')?-1:0,4,d,p.relativeMajor)):p.minor?spelled(pitch('D',1,3,d,6)):keys[mod(d,12)];
  const heading=body.querySelector('header strong');heading.textContent=p.heading||p.title;heading.hidden=!!(scope&&p.focusStaff);
  body.setAttribute('aria-label',focus<0?p.label:p.focusStaff+' with entrance cues');
  const xml=body.querySelector('.part-xml');xml.hidden=!p.guitar&&!instrument;
  xml.removeAttribute('href');
  const extension=p.native?'.mscz':'.musicxml';
  if(!xml.hidden){xml.download=p.file.split('/').pop()+extension;xml.title=p.native?'Download the edited A minor MuseScore part':instrument?'Download '+p.staves.join(' and ').toLowerCase()+' score for MuseScore':'Download capo-3 guitar score for MuseScore';xml.setAttribute('aria-label',xml.title);}
  key.textContent=tonic.replace('#','♯').replace('b','♭')+(p.minor?' minor':' major');body.setAttribute('aria-busy','true');delete body.dataset.renderedKey;delete body.dataset.renderedTab;
  if(!api)status.textContent='Loading notation…';
  const fail=()=>{if(run===generation){last='';body.removeAttribute('aria-busy');status.textContent='Could not load notation. ';const retry=document.createElement('button');retry.textContent='Retry';retry.onclick=draw;status.append(retry);}};
  try{
   const [[A,scoreText],href]=await Promise.all([assets(p.file),xml.hidden?null:SolsticeBook.assetUrl('scores/'+p.file+extension)]);if(run!==generation)return;
   if(href)xml.href=href;
   const cfg=new A.Settings();Object.assign(cfg.core,{useWorkers:false,enableLazyLoading:false,includeNoteBounds:true});
   cfg.core.smuflFontSources=new Map([[A.FontFileFormat.Woff2,SolsticeBook.url('vendor/Bravura.woff2')]]);
   cfg.player.enablePlayer=false;cfg.player.enableUserInteraction=false;cfg.player.scrollMode=A.ScrollMode.Off;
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
    if(p.staves.length>1){cfg.notation.elements.set(A.NotationElement.TrackNames,focus<0);Object.assign(cfg.display,{barsPerRow:-1,systemPaddingTop:27,firstSystemPaddingTop:17});}
    if(focus>=0){
     Object.assign(cfg.display,{padding:[5,3,5,3],systemPaddingTop:4,systemPaddingBottom:4,firstSystemPaddingTop:2,
      notationStaffPaddingTop:0,notationStaffPaddingBottom:0,effectBandPaddingBottom:1,justifyLastSystem:false});
     cfg.display.resources.elementFonts.set(A.NotationElement.EffectLyrics,new A.model.Font('Arial, sans-serif',14));
    }
   }
   if(p.guitar)Object.assign(cfg.display,{systemPaddingTop:22,firstSystemPaddingTop:22});
   const score=(instrument?staffScore:p.score)(A,scoreText,d,cfg,p,focus);
   const greenInk=dark?'#86df9c':'#176b36';
   rehearsalInk(A,score,C.fromJson(cueInk),C.fromJson(greenInk));
   const withTab=!!position&&engraveGuitarTab(A,score,d,position);
   if(withTab){
    cfg.display.staveProfile=A.StaveProfile.ScoreTab;
    for(const name of ['GuitarTuning','EffectCapo'])cfg.notation.elements.set(A.NotationElement[name],false);
   }
   const raisedMarks=p.guitar||instrument&&p.staves.length>1&&focus<0?new Set(score.masterBars.filter(b=>b.section).map(b=>'['+b.section.marker+']')):null;
   const labels=pickupBarLabels.get(score);
   const keysCues=keysCueNames.get(score);
   api?.destroy();ink.replaceChildren();api=new A.AlphaTabApi(ink,cfg);api.error.on(fail);
   api.renderStarted.on(resetHits);
   api.postRenderFinished.on(()=>{if(run===generation){hit=notes.alphaIndex(ink,api.boundsLookup,labels);onLayout?.();}});
   api.renderFinished.on(()=>{if(run!==generation)return;
    const cutawayRows=new Set();
    if(focus>=0)for(const svg of ink.querySelectorAll('svg'))alignSingerWords(svg);
    if(keysCues)for(const svg of ink.querySelectorAll('svg')){
     if(!finishKeysSystem(svg,keysCues,String.fromCodePoint(A.model.MusicFontSymbol.GClef)))cutawayRows.add(svg);
    }
    for(const t of ink.querySelectorAll('svg text')){
     const label=t.textContent.trim();if(label==='rendered by alphaTab'){t.remove();continue;}
     // alphaTab uses the chord's effect color for a rehearsal label on the same beat.
     if(keysCues&&label.startsWith('[')&&[cueInk.toLowerCase(),greenInk].includes(t.getAttribute('fill')?.toLowerCase()))t.setAttribute('fill',tones.mainGlyphColor.rgba);
     // alphaTab numbers from its array index even when the first bar is a pickup.
     if(labels&&/^\d+$/.test(label)&&t.getAttribute('fill')===tones.barNumberColor.rgba&&!t.hasAttribute('data-score-measure')){
      const authored=labels[Number(label)-1];if(authored!=null){t.dataset.scoreMeasure=authored;t.textContent=authored==='0'?'':authored+'  ';}
     }
     // alphaTab shares the row for a first-beat chord and a section at the same beat.
     else if(raisedMarks?.has(label)&&!cutawayRows.has(t.ownerSVGElement))t.setAttribute('dy','-17');
    }
    body.dataset.renderedKey=tonic+(p.minor?'m':'');body.dataset.renderedTab=String(withTab);body.removeAttribute('aria-busy');
    if(p.focusStaff)body.dataset.singerScope=focus<0?'full':'part';else delete body.dataset.singerScope;
    status.textContent=position&&!withTab?'This score extends outside the playable frets at this key and capo.':'';
   });
   api.renderScore(score,focus>=0?[focus]:instrument?score.tracks.map(t=>t.index):[0]);
  }catch(e){console.warn('Instrument notation:',e);fail();}
 }
 new ResizeObserver(draw).observe(body);matchMedia('(prefers-color-scheme: dark)').addEventListener('change',draw);
 return {clear,cancelPreview,refresh:draw,show(s,shift,entry,position=null){part=entry||parts[s.id];tab=position;delta=part.offset[s.referenceId||'playlist']+shift;void draw();}};
}
root.MeleteFullPracticePiano={available,keysPart,bind,scoreFrom,ostinatoScore,staffScore,engraveGuitarTab};
})(globalThis);
