/* Word-spaced rehearsal charts, using the same performed attacks as the beat grid. */
(function(root){
'use strict';
const labelFor=(sheet,entry,s)=>sheet.songbook?.labels?.[s]??entry.sections[s].label;
const atBeat=(bar,beat)=>bar.liveOnly?null:bar.start+beat/(bar.referenceBeats??bar.beats)*(bar.end-bar.start);
const sameLine=(a,b)=>a&&b&&a.s===b.s&&a.l===b.l;
const attacksOf=bar=>bar.bandChords??bar.chords;
function model(sheet,entry,wholeBars=false,keepLyric=()=>true){
 const result=[],book=sheet.songbook||{},inserts=new Map();
 for(const extra of book.inserts||[])inserts.set(extra.measure,[...(inserts.get(extra.measure)||[]),extra]);
 const words=sheet.bars.map(b=>(b.bandText??b.text??[]).map(([beat,s,l,lo,hi],i)=>{
  const id=s+':'+l,text=book.lines?.[id]??entry.sections[s].lines[l];
  const detail=entry.performance?.sections[s]?.lines[l];
  const times=b.bandLyricTimes??b.lyricSeekTimes;
  const time=b.liveOnly?null:times?times[i]:lo===0&&!book.beatSeek?.includes(id)?
   (sheet.lineTimes?.[id]??entry.timing.lines[s][l]??atBeat(b,beat)):atBeat(b,beat);
  return {beat,s,l,lo,hi,text,time,detail};
 }).filter(w=>w.text.slice(w.lo,w.hi).trim()&&(!Number.isFinite(w.time)||keepLyric(w.time))));
 const following=[];let next=null;
 for(let i=words.length-1;i>=0;i--){following[i]=next;next=words[i][0]||next;}
 let heading='Intro',section='intro',meter='4/4',pendingClose=null;
 for(const [i,bar] of sheet.bars.entries()){
  const firstSection=bar.sections?.[0];
  if(firstSection!=null){heading=labelFor(sheet,entry,firstSection);section='s'+firstSection;}
  else if(bar.label){heading=bar.label;section='b'+i;}
  meter=bar.meter||meter;
  const pulse=['6/8','9/8','12/8'].includes(meter)?3:1;
  const fragments=words[i],attacks=attacksOf(bar);
  const printed={section,label:heading};
  for(const w of fragments){
   let row=result.at(-1);
   if(!sameLine(row,w)||wholeBars&&row.barIndex!==i||w.lo<row.hi||w.text.slice(row.hi,w.lo).trim()){
    row={kind:'line',section:'s'+w.s,label:labelFor(sheet,entry,w.s),s:w.s,l:w.l,source:w.text,lo:w.lo,hi:w.hi,
     detail:w.detail,roles:book.spans?.[w.s+':'+w.l]??w.detail?.spans,time:w.time,measure:bar.number,chords:[]};
    if(wholeBars)Object.assign(row,printed,{barIndex:i});
    result.push(row);
   }else row.hi=w.hi;
   const hold=bar.lyricHold;
   if(hold?.section===w.s&&hold.line===w.l&&hold.start>=w.lo&&hold.end<=w.hi)row.lyricHold=hold;
   w.row=row;
  }
  let blank;
  if(!fragments.length){
   const prev=result.at(-1),follow=following[i];
   if(!wholeBars&&sameLine(prev,follow)&&follow.lo>=prev.hi&&!prev.source.slice(prev.hi,follow.lo).trim())blank=prev;
   else{
    blank={kind:'music',section,label:heading,measure:bar.number,rest:!!bar.bandRest,time:bar.liveOnly?null:bar.seekAt??bar.start,chords:[]};
    if(wholeBars)Object.assign(blank,printed,{barIndex:i});
    result.push(blank);
   }
  }
  for(const [j,[symbol,beat]] of attacks.entries()){
   const exact=fragments.find(w=>w.beat===beat),prior=exact||fragments.findLast(w=>w.beat<beat);
   const row=prior?.row??fragments[0]?.row??blank,stamp=atBeat(bar,beat);
   let at;
   if(exact)at=exact.lo;
   else if(!prior)at=fragments.length?(row.lo===fragments[0].lo?-1:fragments[0].lo):row.hi;
   else{
    // Some newer band changes fall between the source's sung anchors. Prefer an
    // explicitly timed word; otherwise use a real word boundary, not a guessed syllable.
    const hint=prior.detail?.chords?.find(c=>c.symbol===symbol&&c.at>=prior.lo&&c.at<prior.hi&&Number.isFinite(c.time)&&Math.abs(c.time-stamp)<.075);
    const end=fragments.find(w=>w.beat>beat)?.beat??bar.beats;
    const target=prior.lo+(prior.hi-prior.lo)*(beat-prior.beat)/(end-prior.beat);
    const starts=Array.from(prior.text.slice(prior.lo,prior.hi).matchAll(/\S+/g),m=>prior.lo+m.index);
    at=hint?.at??[...starts,prior.hi].reduce((a,b)=>Math.abs(b-target)<Math.abs(a-target)?b:a,prior.hi);
   }
   const last=attacks.length>1&&j===attacks.length-1,close=last&&beat>=bar.beats-pulse;
   const chord={symbol,at,time:stamp,measure:bar.number,beat,open:attacks.length>1&&!j,close};
   if(bar.singleHits?.includes(beat))chord.singleHit=true;
   if(bar.fermata?.includes(beat))chord.fermata=true;
   if(bar.lyricHold?.beat===beat)chord.heldChange=true;
   if(pendingClose!=null){chord.closesMeasure=pendingClose;pendingClose=null;}
   row.chords.push(chord);
   if(last&&!close){
    // A held chord closes at the next attack, or at this bar's edge before silence/end.
    const nextBar=sheet.bars[i+1];
    if(nextBar&&attacksOf(nextBar).length)pendingClose=bar.number;
    else (fragments.at(-1)?.row??row).pipeAtEnd=true;
   }
  }
  for(const extra of inserts.get(bar.number)||[])result.push({kind:'insert',section:'insert'+i,label:extra.label,lines:extra.lines});
 }
 for(const row of result.filter(r=>r.kind==='line')){
  let start=row.lo,end=row.hi;while(start<end&&/\s/.test(row.source[start]))start++;
  while(end>start&&/\s/.test(row.source[end-1]))end--;
  row.text=row.source.slice(start,end);
  if(row.lyricHold){const h=row.lyricHold;row.lyricHold={from:h.start-start,to:h.end-start,extra:h.extra};}
  row.spans=(row.roles||[]).filter(r=>r.to>start&&r.from<end).map(r=>({...r,from:Math.max(0,r.from-start),to:Math.min(end,r.to)-start}));
  for(const c of row.chords){
   if(c.at===-1)continue;
   let offset=Math.max(start,Math.min(end,c.at));while(offset<end&&/\s/.test(row.source[offset]))offset++;
   c.at=offset-start;
  }
 }
 return result;
}
// The Survives chart has hand-aligned chord/word offsets. Print the pickups
// with their phrases, but keep every chord and tap target on its recorded bar.
function phraseChart(sheet,entry,keepLyric=()=>true){
 const bars=sheet.bars,measures=[],attacks=[],starts=new Map();
 let label='Intro',section='intro',sectionStart=0;
 for(const [i,b] of bars.entries()){
  if(b.sections?.length||b.label){
   label=b.sections?.length?labelFor(sheet,entry,b.sections[0]):b.label;
   section='b'+i;sectionStart=i;
  }
  const bridge=label==='Bridge'||label==='Violin solo';
  const row={kind:'music',section,label:label==='Violin solo'?'Bridge (violin solo)':label,barIndex:i,measure:b.number,
   time:b.start,chords:[],instrumentalGroup:bridge,systemId:section+':'+Math.floor((i-sectionStart)/4)};
  measures.push(row);
  for(const [symbol,beat] of attacksOf(b)){
   for(const [t,s,l,lo] of b.bandText??b.text??[])if(t===beat)starts.set([s,l,lo].join(':'),attacks.length);
   const chord={symbol,beat,measure:b.number,time:atBeat(b,beat),open:false,close:false};
   attacks.push({row,chord});row.chords.push(chord);
  }
 }
 for(const [s,verse] of entry.sections.entries())for(const [l,text] of verse.lines.entries()){
  const cue=entry.performance?.sections[s]?.lines[l],notes=cue?.chords,time=entry.timing.lines[s][l];
  if(!notes?.length)return null;
  const k=starts.get([s,l,notes[0].at].join(':'));
  if(k==null||!keepLyric(time))return null;
  const groups=[];
  for(const [j,n] of notes.entries()){
   const target=attacks[k+j];
   if(!target||target.chord.symbol!==n.symbol||target.chord.at!=null)return null;
   if(target.row!==groups.at(-1)?.row)groups.push({row:target.row,offsets:[]});
   groups.at(-1).offsets.push(n.at);target.chord.at=n.at;
  }
  let lo=0;
  for(const [j,{row,offsets}] of groups.entries()){
   const next=groups[j+1];
   // Each downbeat finishes a clause. Break after that word, never inside it.
   const hi=!next||next.offsets[0]>=text.length?text.length:
    offsets.at(-1)+(text.slice(offsets.at(-1)).match(/^\S*\s*/)?.[0].length||0);
   if(!row.instrumentalGroup)row.systemId=s+':'+l;
   if(hi>lo){
    Object.assign(row,{kind:'line',s,l,lo,hi,source:text,text:text.slice(lo,hi).trimEnd(),detail:cue,
     spans:(cue.spans||[]).filter(r=>r.to>lo&&r.from<hi).map(r=>({...r,from:Math.max(0,r.from-lo),to:Math.min(hi,r.to)-lo})),
     time:j?row.time:time});
    for(const c of row.chords)c.at=Math.min(row.text.length,Math.max(0,c.at-lo));
   }
   lo=hi;
  }
 }
 for(const [i,row] of measures.entries()){
  if(row.chords.length<2)continue;
  const last=row.chords.at(-1),next=measures[i+1];
  row.chords[0].open=true;
  if(last.beat>=bars[i].beats-1)last.close=true;
  else if(next?.chords.length&&next.systemId===row.systemId)next.chords[0].closesMeasure=row.measure;
  else row.pipeAtEnd=true;
 }
 return measures;
}
// Find contiguous groups of whole systems that fit side by side. An unusually wide bar
// need only set the minimum for its own column, never for its neighbors.
function packSystems(parts,count,budget,loadLimit){
 let prev=new Map([[0,{width:0,groups:[]}]]);
 for(let c=0;c<count;c++){
  const next=new Map();
  for(const [start,plan] of prev){
   let width=0,load=0;
   for(let end=start;end<parts.length-(count-c-1);end++){
    width=Math.max(width,parts[end].width);load+=parts[end].load;
    const total=plan.width+width;
    if(total>budget||load>loadLimit)break;
    if(c+1===count&&end+1!==parts.length)continue;
    if(total<(next.get(end+1)?.width??Infinity))next.set(end+1,{width:total,groups:[...plan.groups,{start,end:end+1,width}]});
   }
  }
  prev=next;
 }
 return prev.get(parts.length)?.groups;
}
const sectionsFor=new WeakMap();
function fit(body){fitFlow(body.querySelector('.prose-flow'));}
function fitFlow(flow){
 if(!flow||!flow.clientWidth)return;
 const css=getComputedStyle(flow),em=parseFloat(css.fontSize),floor=10*em,gap=parseFloat(css.columnGap);
 if(!sectionsFor.has(flow))sectionsFor.set(flow,[...flow.children].map(section=>({section,systems:[...section.children]})));
 const sections=sectionsFor.get(flow),authored=sections[0]?.section.hasAttribute('data-phrases');
 const parts=sections.flatMap(({section,systems})=>systems.map(el=>{
  const bars=[...el.querySelectorAll('.prose-measure')].map(b=>({width:b.scrollWidth+1,height:b.offsetHeight,join:b.hasAttribute('data-join-left')}));
  const system=authored&&(el.matches('.prose-system')?el:el.querySelector('.prose-system'));
  const phraseWidth=system?Math.min(flow.clientWidth,bars.reduce((n,b)=>n+b.width,0)+Math.max(0,bars.length-1)*parseFloat(getComputedStyle(system).columnGap)):0;
  return {section,el,bars,width:Math.ceil(Math.max(floor,phraseWidth,...bars.map(b=>b.width)))};
 }));
 if(!parts.length)return;
 const widest=Math.max(...parts.map(p=>p.width)),space=flow.clientWidth;
 flow.style.setProperty('--prose-bar-width',widest+'px');
 if(authored)return;
 const equal=Math.max(1,Math.floor((space+gap)/(widest+gap))),want=equal+1;
 let groups;
 if(parts.length>=want&&space>=want*floor+(want-1)*gap){
  const budget=space-(want-1)*gap;
  for(const part of parts){
   const target=Math.max(part.width,budget/want);let load=part.el.querySelector('h3')?em*1.4:0,used=0,height=0;
   for(const b of part.bars){
    let advance=b.width+(used&&!b.join?em*.25:0);
    if(used&&used+advance>target){load+=height;used=height=0;advance=b.width;}
    used+=advance;height=Math.max(height,b.height);
   }
   part.load=load+Math.max(height,em);
  }
  const average=parts.reduce((sum,p)=>sum+p.load,0)/want;
  for(const slack of [1.04,1.10,1.18]){
   groups=packSystems(parts,want,budget,Math.ceil(average*slack));if(groups)break;
  }
 }
 const signature=groups?.map(g=>g.end).join(',');
 if(groups){
  if(flow.dataset.packed!==signature){
   const cols=groups.map(({start,end})=>{
    const col=flow.ownerDocument.createElement('div');col.className='prose-column';
    let last,block;
    for(const p of parts.slice(start,end)){
     if(last!==p.section){last=p.section;block=last.cloneNode(false);col.append(block);}
     block.append(p.el);
    }
    return col;
   });
   flow.replaceChildren(...cols);flow.dataset.packed=signature;
  }
  flow.style.gridTemplateColumns=groups.map(g=>'minmax('+g.width+'px,1fr)').join(' ');
 }else if(flow.hasAttribute('data-packed')){
  for(const {section,systems} of sections)section.replaceChildren(...systems);
  flow.replaceChildren(...sections.map(s=>s.section));delete flow.dataset.packed;flow.style.removeProperty('grid-template-columns');
 }
}
// Reuse the measured column fitter for each screen. A bar wider than an equal
// column can keep its width without reducing the column count on every page.
function spreads(flow,paper,height){
 const sections=sectionsFor.get(flow);
 if(!sections?.length)return null;
 const parts=sections.flatMap(({section,systems})=>systems.map(el=>({section,el})));
 const reset=()=>{
  for(const {section,systems} of sections)section.replaceChildren(...systems);
  flow.replaceChildren(...sections.map(s=>s.section));delete flow.dataset.packed;
  flow.style.removeProperty('grid-template-columns');delete paper.dataset.spreads;
 };
 paper.dataset.spreads='';flow.replaceChildren();let start=0,count=0;
 while(start<parts.length){
  let spread,used;
  const tryEnd=end=>{
   if(end!==used){
    const page=flow.ownerDocument.createElement('div');page.className='reader-prose-spread';
    let last,group;
    for(let i=start;i<end;i++){
     const p=parts[i];
     if(last!==p.section){last=p.section;group=last.cloneNode(false);page.append(group);}
     group.append(p.el);
    }
    if(spread)spread.replaceWith(page);else flow.append(page);
    spread=page;used=end;fitFlow(page);
   }
   return spread.offsetHeight<=height&&spread.scrollWidth<=spread.clientWidth+1;
  };
  let lo=start,hi=parts.length;
  while(lo<hi){
   const end=Math.ceil((lo+hi)/2);
   if(tryEnd(end))lo=end;else hi=end-1;
  }
  if(lo===start){reset();return null;} // An oversized system needs native fragmentation.
  tryEnd(lo);count++;start=lo;
 }
 return {count,reset};
}
function render(body,sheet,entry,seek,keepLyric,counted){
 const doc=body.ownerDocument,C=root.MeleteFullPracticeChart,frag=doc.createDocumentFragment(),rows=[];
 const make=(tag,cls,text)=>{const n=doc.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;return n;};
 const jump=(node,time)=>{
  node.type='button';node.disabled=!Number.isFinite(time);
  if(!node.disabled){node.dataset.time=time;node.onclick=e=>{const chord=e.target.closest('[data-chord-time]');seek(chord?Number(chord.dataset.chordTime):time);};rows.push({at:time,el:node});}
 };
 const prelude=root.MeleteFullPracticeEntrances?.prelude(doc,sheet.band?.prelude);
 if(prelude)frag.append(prelude);
 const flow=make('div','prose-flow');frag.append(flow);
 let section=null,stanza=null,opening=null,system=null,measure=null,previous=null,breakAfter=false,meter=null;
 const phrases=body.dataset.for?.startsWith('no-one-survives/')&&phraseChart(sheet,entry,keepLyric);
 for(const row of phrases||model(sheet,entry,true,keepLyric)){
  const bar=sheet.bars[row.barIndex],nextMeter=bar?.meter||meter||'4/4',changed=meter!=null&&meter!==nextMeter;
  const newSection=row.section!==section;
  if(newSection){
   stanza=make('section','prose-stanza');opening=make('div','prose-opening');
   stanza.dataset.section=row.label;
   if(phrases)stanza.dataset.phrases='';
   opening.append(C.leadHeading(doc,row.label,counted&&bar?nextMeter:null,changed));stanza.append(opening);flow.append(stanza);
   section=row.section;system=measure=previous=null;
  }
  if(row.kind==='insert'){for(const text of row.lines){(opening||stanza).append(make('div','prose-insert',text));opening=null;}continue;}
  if(previous?.barIndex!==row.barIndex){
   if(!system||(phrases?previous?.systemId!==row.systemId:breakAfter||previous?.kind!==row.kind)){
    system=make('div','prose-system');(opening||stanza).append(system);opening=null;
    if(phrases)system.dataset.phrase='';
   }
   measure=make('div','prose-measure');measure.dataset.bar=row.measure;system.append(measure);
   if(changed&&!(counted&&newSection))measure.append(C.leadMeter(doc,nextMeter,true,counted));
   meter=nextMeter;
   if(bar.accentHits)measure.dataset.accentHits='';
   const joined=previous?.kind==='line'&&row.kind==='line'&&sameLine(previous,row)&&row.lo>0&&
    previous.hi===row.lo&&!/\s/.test(row.source[row.lo-1])&&!/\s/.test(row.source[row.lo]);
   if(joined)measure.dataset.joinLeft='';
   breakAfter=false;
  }
  previous=row;
  if(row.pipeAtEnd)measure.dataset.pipeAtEnd='';
  if(row.kind==='music'){
   const b=make('button','prose-bar');b.dataset.measure=row.measure;b.title='Measure '+row.measure;
   jump(b,row.time);measure.append(b);
   for(const c of row.chords){
    const note=make('span','lyric-chord',c.symbol);note.dataset.chord=c.symbol;note.dataset.measure=c.measure;note.dataset.beat=c.beat;
    if(Number.isFinite(c.time))note.dataset.chordTime=c.time;
    note.toggleAttribute('data-bar-open',c.open);note.toggleAttribute('data-bar-close',c.close);
    if(c.closesMeasure!=null)note.dataset.closesMeasure=c.closesMeasure;
    b.append(C.markedChord(note,c));
   }
   if(!row.chords.length)b.textContent=row.rest?'Rest':'\u2013';
   continue;
  }
  const b=make('button','prose-line');
  b.dataset.measure=row.measure;jump(b,Number.isFinite(row.time)?Math.max(0,row.time-.15):null);
  C.line(b,row.text,{role:row.detail?.role,spans:row.spans,lyricHold:row.lyricHold,chords:row.chords,barPipes:{
   before:row.chords.flatMap((c,i)=>c.open?[i]:[]),after:row.chords.flatMap((c,i)=>c.close?[i]:[])}});
  measure.append(b);
  if(!row.source.slice(row.hi).trim())breakAfter=true;
 }
 const exit=root.MeleteFullPracticeEntrances?.postlude(doc,sheet.band?.postlude);
 if(exit){const stanza=make('section','prose-stanza');stanza.append(exit);flow.append(stanza);}
 body.dataset.key=sheet.key;body.dataset.quality=sheet.status;body.removeAttribute('data-roadmap');body.removeAttribute('data-measure-chart');
 body.replaceChildren(frag);body.scrollTop=body.scrollLeft=0;
 return rows.sort((a,b)=>a.at-b.at);
}
const api={model,phraseChart,render,fit,spreads};root.MeleteChordLyrics=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
