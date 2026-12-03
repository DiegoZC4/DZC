/* Word-spaced rehearsal charts, using the same performed attacks as the beat grid. */
(function(root){
'use strict';
const labelFor=(sheet,entry,s)=>sheet.songbook?.labels?.[s]??entry.sections[s].label;
const atBeat=(bar,beat)=>bar.liveOnly?null:bar.start+beat/(bar.referenceBeats??bar.beats)*(bar.end-bar.start);
const sameLine=(a,b)=>a&&b&&a.s===b.s&&a.l===b.l;
function model(sheet,entry){
 const result=[],book=sheet.songbook||{},inserts=new Map();
 for(const extra of book.inserts||[])inserts.set(extra.measure,[...(inserts.get(extra.measure)||[]),extra]);
 const words=sheet.bars.map(b=>(b.bandText??b.text??[]).map(([beat,s,l,lo,hi],i)=>{
  const id=s+':'+l,text=book.lines?.[id]??entry.sections[s].lines[l];
  const detail=entry.performance?.sections[s]?.lines[l];
  const times=b.bandLyricTimes??b.lyricSeekTimes;
  const time=b.liveOnly?null:times?times[i]:lo===0&&!book.beatSeek?.includes(id)?
   (sheet.lineTimes?.[id]??entry.timing.lines[s][l]??atBeat(b,beat)):atBeat(b,beat);
  return {beat,s,l,lo,hi,text,time,detail};
 }).filter(w=>w.text.slice(w.lo,w.hi).trim()));
 const following=[];let next=null;
 for(let i=words.length-1;i>=0;i--){following[i]=next;next=words[i][0]||next;}
 let heading='Intro',section='intro';
 for(const [i,bar] of sheet.bars.entries()){
  const firstSection=bar.sections?.[0];
  if(firstSection!=null){heading=labelFor(sheet,entry,firstSection);section='s'+firstSection;}
  else if(bar.label){heading=bar.label;section='b'+i;}
  const fragments=words[i],attacks=bar.bandChords??bar.chords;
  for(const w of fragments){
   let row=result.at(-1);
   if(!sameLine(row,w)||w.lo<row.hi||w.text.slice(row.hi,w.lo).trim()){
    row={kind:'line',section:'s'+w.s,label:labelFor(sheet,entry,w.s),s:w.s,l:w.l,source:w.text,lo:w.lo,hi:w.hi,
     detail:w.detail,roles:book.spans?.[w.s+':'+w.l]??w.detail?.spans,time:w.time,measure:bar.number,chords:[]};
    result.push(row);
   }else row.hi=w.hi;
   w.row=row;
  }
  let blank;
  if(!fragments.length){
   const prev=result.at(-1),follow=following[i];
   if(sameLine(prev,follow)&&follow.lo>=prev.hi&&!prev.source.slice(prev.hi,follow.lo).trim())blank=prev;
   else{
    blank={kind:'music',section,label:heading,measure:bar.number,rest:!!bar.bandRest,time:bar.liveOnly?null:bar.seekAt??bar.start,chords:[]};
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
   row.chords.push({symbol,at,time:stamp,measure:bar.number,beat,open:attacks.length>1&&!j,close:attacks.length>1&&j===attacks.length-1});
  }
  for(const extra of inserts.get(bar.number)||[])result.push({kind:'insert',section:'insert'+i,label:extra.label,lines:extra.lines});
 }
 for(const row of result.filter(r=>r.kind==='line')){
  let start=row.lo,end=row.hi;while(start<end&&/\s/.test(row.source[start]))start++;
  while(end>start&&/\s/.test(row.source[end-1]))end--;
  row.text=row.source.slice(start,end);
  row.spans=(row.roles||[]).filter(r=>r.to>start&&r.from<end).map(r=>({...r,from:Math.max(0,r.from-start),to:Math.min(end,r.to)-start}));
  for(const c of row.chords){
   if(c.at===-1)continue;
   let offset=Math.max(start,Math.min(end,c.at));while(offset<end&&/\s/.test(row.source[offset]))offset++;
   c.at=offset-start;
  }
  row.chords.forEach((c,i)=>{const prev=row.chords[i-1];if(c.open&&prev?.close&&c.measure===prev.measure+1)prev.close=false;});
 }
 return result;
}
function render(body,sheet,entry,seek){
 const doc=body.ownerDocument,C=root.MeleteFullPracticeChart,frag=doc.createDocumentFragment(),rows=[];
 const make=(tag,cls,text)=>{const n=doc.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;return n;};
 const jump=(node,time)=>{
  node.type='button';node.disabled=!Number.isFinite(time);
  if(!node.disabled){node.dataset.time=time;node.onclick=e=>{const chord=e.target.closest('[data-chord-time]');seek(chord?Number(chord.dataset.chordTime):time);};rows.push({at:time,el:node});}
 };
 const prelude=root.MeleteFullPracticeEntrances?.prelude(doc,sheet.band?.prelude);
 if(prelude)frag.append(prelude);
 const flow=make('div','prose-flow');frag.append(flow);
 let section=null,stanza=null,music=null;
 for(const row of model(sheet,entry)){
  if(row.section!==section){
   stanza=make('section','prose-stanza');stanza.append(make('h3','lead-section',row.label));flow.append(stanza);
   section=row.section;music=null;
  }
  if(row.kind==='insert'){for(const text of row.lines)stanza.append(make('div','prose-insert',text));continue;}
  if(row.kind==='music'){
   if(!music){music=make('div','prose-bars');stanza.append(music);}
   if(row.chords[0]?.open)music.lastElementChild?.lastElementChild?.removeAttribute('data-bar-close');
   const b=make('button','prose-bar');b.dataset.measure=row.measure;b.title='Measure '+row.measure;
   jump(b,row.time);music.append(b);
   for(const c of row.chords){
    const note=make('span','lyric-chord',c.symbol);note.dataset.chord=c.symbol;note.dataset.measure=c.measure;note.dataset.beat=c.beat;
    if(Number.isFinite(c.time))note.dataset.chordTime=c.time;
    note.toggleAttribute('data-bar-open',c.open);note.toggleAttribute('data-bar-close',c.close);b.append(note);
   }
   if(!row.chords.length)b.textContent=row.rest?'Rest':'\u2013';
   continue;
  }
  music=null;const b=make('button','prose-line');
  b.dataset.measure=row.measure;jump(b,Number.isFinite(row.time)?Math.max(0,row.time-.15):null);
  C.line(b,row.text,{role:row.detail?.role,spans:row.spans,chords:row.chords,barPipes:{
   before:row.chords.flatMap((c,i)=>c.open?[i]:[]),after:row.chords.flatMap((c,i)=>c.close?[i]:[])}});
  stanza.append(b);
 }
 body.dataset.key=sheet.key;body.dataset.quality=sheet.status;body.removeAttribute('data-roadmap');body.removeAttribute('data-measure-chart');
 body.replaceChildren(frag);body.scrollTop=body.scrollLeft=0;
 return rows.sort((a,b)=>a.at-b.at);
}
const api={model,render};root.MeleteChordLyrics=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
