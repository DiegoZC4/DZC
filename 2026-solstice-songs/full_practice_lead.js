/* A performed lead sheet. All systems of a recording share one quarter-note ruler. */
(function(root){
'use strict';
function textId(entry){
 let h=2166136261;
 for(const b of new TextEncoder().encode(JSON.stringify(entry.sections.map(s=>s.lines))))h=Math.imul(h^b,16777619)>>>0;
 return h.toString(16).padStart(8,'0');
}
function matches(sheet,recording,entry){
 return !!(sheet&&entry?.sections&&entry?.timing?.vocalSha256===sheet.vocalSha256&&
  sheet.vocalSha256===recording.tracks.find(t=>t.id==='vocals')?.playback?.sha256&&
  sheet.sourceVersion===recording.tracks.map(t=>t.sha256).join(':')&&sheet.lyricTextId===textId(entry));
}
function spans(text,detail,from,to){
 const roles=detail?.spans||[],bounds=[...new Set([from,to,...roles.flatMap(s=>[s.from,s.to]).filter(n=>n>from&&n<to)])].sort((a,b)=>a-b);
 return bounds.slice(0,-1).map((n,i)=>[text.slice(n,bounds[i+1]),roles.find(s=>s.from<=n&&n<s.to)?.role||detail?.role]);
}
function lyricDetail(songbook,entry,s,l){
 const recorded=entry.performance?.sections[s]?.lines[l],overrides=songbook?.spans?.[s+':'+l];
 return overrides?{...recorded,spans:overrides}:recorded;
}
const measurements=new WeakMap();
const songForms=new WeakMap();
const writtenChords=bar=>bar.bandChords||bar.chords;
function displaySheet(source,compact){
 const edition=(compact&&source.compactEdition)||source.bandEdition;
 if(!edition)return source;
 const view={...source,...edition};
 if(edition.firstBar!=null){
  const band=source.bandEdition;
  view.bars=(edition.bars??band?.bars??source.bars).filter(b=>b.number>=edition.firstBar);
  if(!edition.songbook&&band?.songbook)view.songbook=band.songbook;
 }
 if(edition.sourceRanges){
  // A cut can remove the printed time signature or the first bar of a section.
  // Carry that context to the next sounding bar, never notes, words or cues.
  view.bars=[];let skippedMeter,heading;
  for(const b of source.bars){
   if(!edition.sourceRanges.some(([a,z])=>a<=b.number&&b.number<=z)){
    if(b.meter)skippedMeter=b.meter;
    if(b.sections?.length||b.label)heading={...(b.sections?.length?{sections:b.sections}:{}),...(b.label?{label:b.label}:{})};
    continue;
   }
   view.bars.push({...(skippedMeter?{meter:skippedMeter}:{}),...(!b.sections?.length&&!b.label?heading:null),
    ...b,...(edition.chordsBySourceBar?.[b.number]?{bandChords:edition.chordsBySourceBar[b.number]}:{}),
    referenceMeasure:b.number,number:view.bars.length+1});
   skippedMeter=heading=null;
  }
  if(edition.endingBars)view.bars.push(...edition.endingBars);
  else if(edition.finalChord)view.bars.at(-1).bandChords=[[edition.finalChord,0]];
 }
 return view;
}
const barSeek=b=>b.liveOnly?null:b.seekAt??b.start+(b.pickupAt??0)/b.beats*(b.end-b.start);
function numberList(ns){
 return ns.length>2&&ns.every((n,i)=>n===ns[0]+i)?ns[0]+'–'+ns.at(-1):ns.join(', ');
}
function printedCues(bars,indices,endingStart=false){
 const cues=new Map();
 indices.forEach((i,k)=>{for(const cue of bars[i].cues||[]){
  if(endingStart&&/^\d+\.$/.test(cue))continue;
  if(!cues.has(cue))cues.set(cue,[]);cues.get(cue).push(k+1);
 }});
 return [...cues].map(([cue,ns])=>(ns.length===indices.length?'':numberList(ns)+': ')+cue).join(' · ');
}
function repeatedTitle(passes){
 const titles=passes.map(p=>p.display||p.label),first=titles[0]||'';
 const numbered=titles.map(t=>t.match(/^(.*) (\d+)$/));
 if(titles.length>1&&numbered.every(m=>m&&m[1]===numbered[0][1])){
  const name=numbered[0][1],ns=numbered.map(m=>+m[2]);
  return (name==='Chorus'?'Choruses':name+'s')+' '+numberList(ns);
 }
 return [...new Set(titles)].join(' / ')+(titles.length>1&&titles.every(t=>t===first)?' ×'+titles.length:'');
}
// Corresponding phrases can change meter halfway through a strophic song.
// Print only the different paths through that phrase, then rejoin the common music.
function phraseForm(sections,sigs,slots){
 const blocks=[];
 for(const [family,rows] of Object.entries(slots)){
  const passes=sections.filter(s=>s.family===family),heads=passes.map((s,i)=>{s.verseLane=i;return 0;});
  for(const row of rows){
   if(row.length!==passes.length)throw Error('Invalid phrase passes');
   const variants=new Map();
   row.forEach((length,i)=>{
    const pass=passes[i],ids=pass.indices.slice(heads[i],heads[i]+length);heads[i]+=length;
    if(ids.length!==length)throw Error('Incomplete printed phrase');
    if(!length)return;
    const key=JSON.stringify(ids.map(id=>sigs[id]));
    if(!variants.has(key))variants.set(key,[]);
    variants.get(key).push({pass,ids,ordinal:i+1});
   });
   for(const v of variants.values()){
    const tag=v.length===passes.length?'':(family==='verse'?'V':'C')+numberList(v.map(x=>x.ordinal));
    blocks.push({label:repeatedTitle(passes),inline:family,tag,passes:v.map(x=>x.pass),
     columns:v[0].ids.map((_,i)=>v.map(x=>x.ids[i]))});
   }
  }
  if(heads.some((n,i)=>n!==passes[i].indices.length))throw Error('Missing bars in printed phrase');
 }
 if(blocks.flatMap(b=>b.columns.flat()).length!==sigs.length)throw Error('Unprinted section');
 return {sections,blocks};
}
// Align chord attacks by written beat, not by array index: an extra passing
// chord on one pass must not turn into a chord change on the other passes.
function chordChoices(bars,indices){
 const beats=new Map();
 indices.forEach((i,k)=>{
  for(const [raw,beat] of writtenChords(bars[i])){
   if(!beats.has(beat))beats.set(beat,[]);
   const choices=beats.get(beat),hit=!!bars[i].singleHits?.includes(beat);
   let choice=choices.find(c=>c.raw===raw&&!!c.singleHit===hit);
   if(!choice){choice={raw,passes:[]};if(hit)choice.singleHit=true;choices.push(choice);}
   choice.passes.push(k+1);
  }
 });
 return [...beats].sort(([a],[b])=>a-b).map(([beat,choices])=>({beat,choices}));
}
function roadmapForm(sheet,sections,sigs,rulers){
 const blocks=[],stops=[],used=new Set(),byNumber=new Map(sheet.bars.map((b,i)=>[b.number,i]));
 let parent;
 for(const spec of sheet.printRoadmap){
  const passes=spec.starts.map((number,k)=>{
   const i=byNumber.get(number),start=byNumber.get(spec.fromBars?.[k]??number);
   if(i==null||start==null||start>i||spec.length<1||i+spec.length>sheet.bars.length)throw Error('Invalid printed range: '+number);
   const section=sections.findLast(s=>s.indices[0]<=i);
   const label=spec.names?.[k]||(section.display||section.label)+(spec.wholeSectionGrid?' '+(k+1):'');
   const indices=Array.from({length:spec.length},(_,j)=>i+j);
   if(!spec.ending&&!spec.resume&&(!spec.wholeSectionGrid||k===0))stops.push({label:spec.wholeSectionGrid?section.label:label,indices,kind:spec.formKind});
   return {label,indices,at:sheet.bars[start].start,verseLane:spec.verseLanes?.[k],entryLabel:spec.entryLabels?.[k],short:spec.shorts?.[k]??(spec.starts.length>1?String(k+1):null)};
  });
  const columns=passes[0].indices.map((_,j)=>passes.map(p=>p.indices[j]));
  for(const [j,col] of columns.entries())for(const i of col){
   const exact=spec.chordVariants?.includes(j+1)?rulers:sigs;
   if(used.has(i)||exact[i]!==exact[col[0]])throw Error('Duplicate or musically different bar in printed repeat: '+sheet.bars[i].number);
   used.add(i);
  }
  if(spec.ending||spec.resume){
   for(const p of passes){
    const owner=parent?.find(v=>v.gridIndices.at(-1)+1===p.indices[0]);
    if(!owner)throw Error('No contiguous parent pass for ending: '+spec.ending);
    p.lyricOwner=owner;
    owner.gridIndices.push(...p.indices);
   }
  }else{
   parent=passes;for(const p of passes)p.gridIndices=[...p.indices];
  }
  const gridSection=spec.wholeSectionGrid?sections.find(s=>s.indices[0]===passes[0].indices[0]):null;
  const gridPasses=spec.gridStarts?.map(n=>{
   const section=sections.find(s=>s.indices[0]===byNumber.get(n));
   if(!section)throw Error('No instrument section starts at '+n);
   return section;
  });
  if(spec.endCues&&spec.endCues.length!==passes.length)throw Error('Expected one exit cue per pass: '+spec.label);
  const exits=spec.endCues?.map((label,k)=>{
   const next=passes[k].indices.at(-1)+1;return {label,to:next<sheet.bars.length?next:null};
  });
  blocks.push({label:spec.label||spec.ending,kind:spec.formKind,passes,columns,gridSection,gridPasses,phraseAt:spec.phraseAt,inheritPlayers:spec.inheritPlayers,volta:!!spec.ending,attached:!!(spec.ending||spec.resume),newLine:!!spec.newLine,firstCue:spec.firstCue,direction:spec.direction,exits});
  if(spec.lastTimeCoda){
   const body=blocks.at(-2),coda=blocks.at(-1);
   if(!body||body.attached||body.passes.length<2||passes.length!==1||body.passes.at(-1).indices.at(-1)+1!==passes[0].indices[0])
    throw Error('Coda must follow the last complete repeat');
   body.repeat=body.jump=coda.coda={from:body.columns[0][0],to:columns[0][0]};
  }
 }
 if(used.size!==sheet.bars.length)throw Error('Unprinted bars in roadmap');
 if(blocks.some(b=>b.exits)){
  const landings=new Map(blocks.flatMap(b=>b.passes.map(p=>[p.indices[0],b.kind])));
  for(const b of blocks)for(const exit of b.exits||[])if(exit.to!==null){
   exit.kind=landings.get(exit.to);if(!exit.kind)throw Error('Missing section destination: '+sheet.bars[exit.to].number);
  }
 }
 // Only fold an ordinary turnaround and a last-time exit. Three distinct
 // endings, an optional insert, or a tag that grows each pass is not this route.
 for(let i=0;i+2<blocks.length;i++){
  const [body,again,exit]=blocks.slice(i,i+3),owners=body.passes;
  if(body.attached||owners.length<2||!again.volta||!exit.volta||blocks[i+3]?.attached||
     again.passes.length!==owners.length-1||exit.passes.length!==1||
     !again.passes.every((p,k)=>p.lyricOwner===owners[k])||exit.passes[0].lyricOwner!==owners.at(-1))continue;
  const route={from:body.columns[0][0],to:exit.columns[0][0]};
  body.jump=again.repeat=exit.coda=route;
 }
 // In reference editions with three different tails, keep named brackets so
 // musicians can see which bars belong to each destination.
 for(const [i,b] of blocks.entries())if(b.direction&&(blocks[i-1]?.volta||blocks[i+1]?.volta))b.bracket=b.direction;
 return {sections,blocks,stops:sheet.sectionStops?sections.map(s=>({label:s.display||s.label,indices:s.indices})):stops.sort((a,b)=>a.indices[0]-b.indices[0])};
}
function printedForm(sheet,entry,compact=false){
 const sections=[],sigs=[],rulers=[];let meter='4/4',held=null;
 const voltas=compact&&sheet.bars.some(b=>b.cues?.includes('1.'));
 const names=new Map();
 if(!compact)for(const spec of sheet.printRoadmap||[]){
  const headings=spec.expandedNames||(!spec.ending&&!spec.resume?spec.names:null);
  headings?.forEach((name,k)=>{if(name)names.set(spec.starts[k],name);});
 }
 for(const [i,b] of sheet.bars.entries()){
  meter=b.meter||meter;
  const label=names.get(b.number)||b.sections?.map(s=>sheet.songbook?.labels?.[s]??entry.sections[s].label).join(' / ')||b.label||'';
  if(!i||label){
   const name=label||(!i&&b.pickupAt==null?'Intro':'');
   const family=voltas&&/^(Verse \d+|Bridge)$/.test(name)?'volta body':
    name.toLowerCase().replace(/^final /,'').replace(/ \d+$/,'');
   sections.push({label:name,family,indices:[],at:b.start});
  }
  sections.at(-1).indices.push(i);
  if(!compact)continue;
  const chords=writtenChords(b);
  // An authored repeat may print pass-specific cues explicitly; automatic folds require identical cues.
  const ruler=JSON.stringify([meter,b.beats,b.pickupAt??null,chords[0]?.[1]===0?null:held]);
  rulers.push(ruler);sigs.push(JSON.stringify([ruler,chords,b.fermata||[],sheet.printRoadmap?null:b.cues||[]]));
  held=chords.at(-1)?.[0]??held;
 }
 const groups=[];
 const totals=new Map(),ordinals=new Map();
 for(const s of sections)totals.set(s.label,1+(totals.get(s.label)||0));
 for(const s of sections){
  const ord=(ordinals.get(s.label)||0)+1;ordinals.set(s.label,ord);
  if(totals.get(s.label)>1)s.display=s.label+' '+ord;
 }
 if(!compact)return {sections,stops:sections.map(s=>({label:s.display||s.label,indices:s.indices})),
  blocks:sections.map(s=>({label:s.display||s.label||'Pickup',passes:[s],columns:s.indices.map(i=>[i])}))};
 if(sheet.printRoadmap)return roadmapForm(sheet,sections,sigs,rulers);
 if(sheet.foldSlots)return phraseForm(sections,sigs,sheet.foldSlots);
 for(const s of sections){
  // Don't fragment a whole verse just to save two bars. Short matching forms
  // may still collapse in full; authored voltas keep their exact boundaries.
  const group=s.family&&groups.find(g=>g[0].family===s.family&&g.every(p=>{
   const n=Math.min(s.indices.length,p.indices.length);
   for(let i=0;i<Math.min(4,n);i++)if(sigs[s.indices[i]]!==sigs[p.indices[i]])return false;
   return n>=4||n===s.indices.length&&n===p.indices.length;
  }));
  if(group)group.push(s);else groups.push([s]);
 }
 const blocks=[];
 function block(label,passes,offset,count,volta=false){
  blocks.push({label,passes,volta,tail:offset>0,columns:Array.from({length:count},(_,k)=>passes.map(p=>p.indices[offset+k]))});
 }
 for(const passes of groups){
  let n=0;
  while(passes.every(p=>p.indices[n]!=null&&sigs[p.indices[n]]===sigs[passes[0].indices[n]]))n++;
  const breaks=passes.every(s=>s.family==='break')?passes.map(s=>sections[sections.indexOf(s)-1]):[];
  const title=breaks.length>1&&breaks.every(s=>s?.family==='verse')?'Break after '+repeatedTitle(breaks).toLowerCase():
   passes[0].family==='volta body'&&passes.some(s=>s.label==='Bridge')?repeatedTitle(passes).replace('Bridge','instrumental bridge'):repeatedTitle(passes);
  block(title,passes,0,n);
  const tails=new Map();
  for(const p of passes){
   const rest=p.indices.slice(n);if(!rest.length)continue;
   const key=JSON.stringify(rest.map(i=>sigs[i]));if(!tails.has(key))tails.set(key,[]);tails.get(key).push(p);
  }
  for(const ps of tails.values()){
   const ending=sheet.bars[ps[0].indices[n]].cues?.find(t=>/^\d+\.$/.test(t));
   const ordinal=ending&&(['1st','2nd','3rd'][parseInt(ending)-1]||parseInt(ending)+'th');
   block(ending?ordinal+' ending':repeatedTitle(ps)+' · continuation',ps,n,ps[0].indices.length-n,!!ending);
  }
 }
 return {sections,blocks};
}
function markForm(body,time){
 const form=songForms.get(body);if(!form)return;
 if(form.chords){form.chords(time);return;}
 const active=form.items.findLast(item=>item.at<=time),pass=form.starts.findLast(t=>t<=time);
 if(active===form.active&&pass===form.pass&&form.initialized)return;
 form.initialized=true;form.pass=pass;
 form.active?.button.removeAttribute('aria-current');
 active?.button.setAttribute('aria-current','location');form.active=active;
 for(const update of form.bindings||[])update(time);
}
function compactDirections(sheet,stops){
 if(!stops?.some(s=>s.kind))return null;
 const sections=new Map(),words=new Map(),atBar=new Map();
 for(const [i,b] of sheet.bars.entries())for(const [j,[,s,,lo,hi]] of (b.bandText??b.text??[]).entries()){
  if(hi<=lo)continue;
  const anchor={i,key:i+':'+j},section=sections.get(s);
  if(section)section.last=anchor;else sections.set(s,{first:anchor,last:anchor});
 }
 for(const [k,stop] of stops.entries()){
  const start=stop.indices[0],end=stop.indices.at(-1),next=stops[k+1];
  if(!next){atBar.set(end,{label:'Last time: Fine'});break;}
  if(!next.kind)continue;
  const dest=next.indices[0],call={kind:next.kind,to:sheet.bars[dest].number,label:next.label};
  const own=sections.get(sheet.bars[start].sections?.at(-1));
  if(own){words.set(own.last.key,call);continue;}
  // An instrumental passage often ends with the following verse's sung pickup.
  const pickup=sections.get(sheet.bars[dest].sections?.[0])?.first;
  if(pickup&&pickup.i>=start&&pickup.i<=end)words.set(pickup.key,{...call,before:true});
  else atBar.set(end,call);
 }
 return {words,atBar};
}
const partial=(text,at)=>at>0&&at<text.length&&/[\p{L}\p{N}]/u.test(text[at-1])&&/[\p{L}\p{N}]/u.test(text[at]);
function pack(words,width,left,right,fill=false){
 // Leave the remaining words enough room before moving any fragment toward its beat.
 let end=width-right;
 for(let i=words.length-1;i>=0;i--){const w=words[i];w.latest=end-w.ink;end=w.latest-w.gap;}
 let cursor=left;
 return words.map((w,i)=>{
  const ideal=i===0&&left===0?0:i===words.length-1&&(right===0||fill)?width-right-w.ink:i===0&&fill?left:w.fraction*width+left;
  const x=Math.max(cursor+w.gap,Math.min(ideal,w.latest));cursor=x+w.ink;return x;
 });
}
function wrap(layout,quarter,available){
 let used=0,fill=Infinity,lines=0,parent=null;
 for(const b of layout){
  if(b.bar.parentNode!==parent){used=0;parent=b.bar.parentNode;}
  if(used&&(used+b.quarters)*quarter>available)used=0;
  if(!used)lines++;
  used+=b.quarters;fill=Math.min(fill,available/used);
 }
 return {fill:fill>=quarter&&Number.isFinite(fill)?fill:0,lines};
}
function wrapPhrases(layout,quarter,available){
 const groups=new Map();
 for(const b of layout){
  const grid=b.bar.parentNode;if(!grid.dataset.phraseAt)continue;
  if(!groups.has(grid))groups.set(grid,[]);groups.get(grid).push(b);
 }
 for(const [grid,bars] of groups){
  const split=+grid.dataset.phraseAt,tail=bars[split-1].bar;
  const flow=bs=>{
   let lines=1,used=0;
   for(const b of bs){const w=b.quarters*quarter;
    if(used&&used+w>available){lines++;used=0;}used+=w;
   }
   return {lines,used};
  };
  const first=flow(bars.slice(0,split)),second=flow(bars.slice(split));
  // Keep the phrase boundary even on a narrow screen when it costs no additional lines.
  tail.style.marginInlineEnd=first.lines+second.lines===flow(bars).lines?Math.max(0,available-first.used-.1)+'px':'';
 }
}
function verticalLanes(layout){
 // Read the browser's actual flex lines before changing any row heights.
 const lines=[];let line,previous=null,y;
 for(const b of layout){
  const top=b.bar.offsetTop;
  if(!previous||b.bar.parentNode!==previous.bar.parentNode||top!==y){
   line={bars:[],stanzaRows:[],cueHeight:0,chordRows:1,ending:false};lines.push(line);
  }
  line.bars.push(b);
  if(b.exits)line.exitHeight=Math.max(line.exitHeight||0,b.exits.offsetHeight);
  line.chordRows=Math.max(line.chordRows,b.chordRows);
  if(b.ending)line.ending=true;
  if(b.fermata)line.fermata=true;
  for(const lane of b.lanes)line.stanzaRows[lane.rank]=Math.max(line.stanzaRows[lane.rank]||1,lane.rows||1);
  if(b.cueItems?.childElementCount){
   const width=b.cueItems.clientWidth,ends=[],heights=[],placed=[];
   for(const cue of b.cueItems.children){
    const left=Math.max(0,Math.min(width-cue.offsetWidth-2,2+Number(cue.dataset.fraction)*width));
    let lane=ends.findIndex(end=>end+3<=left);if(lane<0)lane=ends.length;
    ends[lane]=left+cue.offsetWidth;heights[lane]=Math.max(heights[lane]||0,cue.offsetHeight+1);
    cue.style.left=left+'px';placed.push([cue,lane]);
   }
   const tops=[0];for(const h of heights)tops.push(tops[tops.length-1]+h);
   for(const [cue,lane] of placed)cue.style.top=tops[lane]+'px';
   line.cueHeight=Math.max(line.cueHeight,tops[tops.length-1]);
  }
  previous=b;y=top;
 }
 for(const row of lines)for(const b of row.bars){
  const bar=b.bar;
  bar.toggleAttribute('data-ending-space',row.ending&&!b.ending);
  bar.toggleAttribute('data-fermata-space',!!row.fermata);
  bar.toggleAttribute('data-instrumental-row',!row.stanzaRows.length);
  bar.style.setProperty('--lead-chord-rows',row.chordRows);
  b.under.style.gridTemplateRows=Array.from(row.stanzaRows,n=>'calc(var(--lead-verse-line) * '+(n||1)+')').join(' ');
  if(row.cueHeight)bar.style.setProperty('--lead-entrance-height',row.cueHeight+'px');
  else bar.style.removeProperty('--lead-entrance-height');
  if(row.exitHeight)bar.style.setProperty('--lead-exit-height',row.exitHeight+'px');
  else bar.style.removeProperty('--lead-exit-height');
 }
}
function fit(body,spacingPercent=100){
 if(body.dataset.format==='chords'){root.MeleteChordLyrics.fit(body);return;}
 const layout=measurements.get(body);
 if(!layout?.length||!body.contains(layout[0].bar)||!body.clientWidth)return;
 const css=getComputedStyle(body),pane=layout[0].bar.parentNode.getBoundingClientRect().width;
 const lyrics=body.dataset.lyrics!=='false',chords=body.dataset.chords!=='false';
 const font=parseFloat(css.getPropertyValue('--lead-lyric-size'))||13,edge=Math.max(2.5,font*.17);
 // A whole bar like “vives, no one sur” must join a word at both edges.
 // Measure it at natural width before asking the browser to justify its spaces.
 const lanes=layout.flatMap(b=>b.lanes),gap=font*.26;
 for(const b of lanes){
  b.line.removeAttribute('data-wrap-lyrics');b.rows=1;
  for(const w of b.words){w.el.style.width='';w.el.style.top='';w.el.style.transform='';}
 }
 let tightMinimum=body.hasAttribute('data-measure-chart')?8:12;
 let limit={layer:'grid'};
 const constrain=(width,layer,measure,printed=measure)=>{
  if(width<=tightMinimum)return;
  tightMinimum=width;limit={layer,measure,printed};
 };
 const scoreScaleFloor=.8,longest=Math.max(...layout.map(b=>b.quarters)),available=pane-.06;
 for(const b of lanes){
  b.left=b.scoreTimed?3:b.joinLeft?0:edge;b.right=b.joinRight?0:edge;
  if(lyrics&&b.words.length){
   let ink=b.left+b.right;
   for(const [i,w] of b.words.entries()){
    w.ink=w.el.getBoundingClientRect().width;w.gap=i&&!w.continuation?gap:0;
    ink+=w.ink+w.gap;
   }
   b.density=ink/b.quarters;
   if(b.scoreTimed)for(const [i,w] of b.words.entries()){
    const next=b.words[i+1],span=((next?.fraction??1)-w.fraction)*b.quarters;
    w.after=next?next.gap:b.left+b.right;w.span=span;
    b.density=Math.max(b.density,(w.ink+w.after)/span);
   }
  }
 }
 // Measure unbreakable ink using the actual lyric styling, including any inline performance cues.
 if(lyrics){
  body.dataset.measureWords='';
  for(const b of lanes){
   let run=0;
   for(const w of b.words){
    w.minInk=Math.min(w.ink,w.el.getBoundingClientRect().width);
    run=(w.continuation?run:0)+w.minInk;
    constrain((run+b.left+b.right)/b.quarters,'lyrics',b.measure,b.printed);
    if(b.scoreTimed)constrain((w.minInk*scoreScaleFloor+w.after)/w.span,'lyrics',b.measure,b.printed);
   }
  }
  delete body.dataset.measureWords;
 }
 if(chords)for(const b of layout)for(const [i,c] of b.chords.entries()){
   const span=(b.chords[i+1]?.fraction??1)-c.fraction;
   for(const symbol of c.symbols){
    const needed=(symbol.el.getBoundingClientRect().width+1)/(span*b.quarters);
    constrain(needed,'chords',symbol.measure,b.measure);
   }
 }
 // Each printed sung bar gets one vote, however many verses it carries. Empty bars don't dilute it.
 const densities=lyrics?layout.filter(b=>b.lanes.length).map(b=>Math.max(...b.lanes.map(l=>l.density))).sort((a,b)=>a-b):[];
 const typical=densities[Math.ceil(densities.length*.8)-1]||0,barCap=available/longest;
 const rounded=n=>Math.ceil((n+.05)*64)/64,floor=rounded(tightMinimum);
 const meters=new Map();for(const b of layout)if(b.bar.dataset.pickup!=='true')meters.set(b.quarters,(meters.get(b.quarters)||0)+1);
 const common=[...meters.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||longest;
 const phoneTarget=densities.length&&pane<=600?(available-.1)/(2*common):Infinity;
 const base=Math.max(floor,Math.min(rounded(typical),phoneTarget)),natural=wrap(layout,base,available);
 const snapped=natural.fill||base;
 const fillWidth=!body.hasAttribute('data-measure-chart')&&css.getPropertyValue('--lead-fill-lines').trim()==='1'&&base*longest<=available;
 const auto=snapped>=base&&(fillWidth||(snapped-base)*longest<=4)?snapped:base;
 const min=Math.min(100,Math.ceil(100*floor/auto-1e-8)),max=Math.max(100,Math.min(300,Math.floor(100*barCap/auto+1e-8)));
 const percent=Math.max(min,Math.min(max,spacingPercent)),ppq=auto*(percent/100);
 body.style.setProperty('--lead-quarter',ppq+'px');
 wrapPhrases(layout,ppq,available);
 const wrapped=[];
 if(lyrics)for(const b of lanes){
  const width=ppq*b.quarters;
  if(b.density>ppq){
   b.line.dataset.wrapLyrics='';wrapped.push(b);
   // Put adjacent syllables in one group. Start a new baseline only between words.
   const rows=[[]];let used=0;
   for(let i=0;i<b.words.length;){
    let j=i+1;while(j<b.words.length&&b.words[j].continuation)j++;
    const group=b.words.slice(i,j),need=group.reduce((s,w)=>s+w.minInk,0);
    if(!b.scoreTimed&&used&&used+group[0].gap+need>width-b.left-b.right){rows.push([]);used=0;}
    used+=need+(used?group[0].gap:0);rows.at(-1).push(...group);i=j;
   }
   for(const row of rows){
    const xs=b.scoreTimed?row.map(w=>b.left+w.fraction*width):
     pack(row.map((w,i)=>({...w,ink:w.minInk,gap:i?w.gap:0})),width,b.left,b.right);
    row.forEach((w,i)=>{
     const room=(i+1<row.length?xs[i+1]-row[i+1].gap:width-b.right)-xs[i];
     const ink=Math.max(w.minInk,Math.min(w.ink,room));
     w.el.style.left=xs[i]+'px';w.el.style.width=ink+'px';w.newRow=i===0;
     if(b.scoreTimed&&ink>room)w.el.style.transform='scaleX('+Math.max(scoreScaleFloor,room/ink)+')';
     w.el.removeAttribute('data-syllable-gap');
    });
   }
   continue;
  }
  const xs=b.scoreTimed?b.words.map(w=>b.left+w.fraction*width):pack(b.words,width,b.left,b.right);
  b.words.forEach((w,i)=>{
   w.el.style.left=xs[i]+'px';
  });
  for(let i=1;i<b.words.length;i++){
   const w=b.words[i],prev=b.words[i-1];
   prev.el.toggleAttribute('data-syllable-gap',w.continuation&&xs[i]-xs[i-1]-prev.ink>=font*.45);
  }
  if(!b.scoreTimed&&b.words.length===1&&b.joinLeft&&b.joinRight){
   const el=b.words[0].el;el.style.left=b.left+'px';el.style.width=(width-b.left-b.right)+'px';
  }
 }
 for(const b of wrapped){
  let row=0,height=0;
  for(const w of b.words){
   // Chord-aligned columns share a baseline; only a genuinely new row advances it.
   if(w.newRow){row+=height;height=0;}
   w.row=row;height=Math.max(height,1,Math.round(w.el.offsetHeight/(font*1.38)));
  }
  b.rows=row+height;
 }
 for(const b of wrapped)for(const w of b.words)if(w.row)w.el.style.top='calc(1px + var(--lead-verse-line) * '+w.row+')';
 verticalLanes(layout);
 return {min,max,percent,auto,ppq,limit};
}
function render(body,sheet,entry,seek,seekSection=seek,compact=false,prose=false,keepLyric=()=>true){
 body.dataset.format=prose?'chords':'grid';
 const counted=body.dataset.for?.startsWith('losing-it/'),C=root.MeleteFullPracticeChart;
 if(prose){
  measurements.delete(body);body.dataset.compact='false';
  const rows=root.MeleteChordLyrics.render(body,sheet,entry,seek,keepLyric,counted);
  songForms.set(body,{chords:root.MeleteFullPracticeChart.chordClock(body)});return rows;
 }
 const doc=body.ownerDocument,frag=doc.createDocumentFragment(),rows=[],layout=[],bindings=[];
 const songbook=sheet.songbook,beatSeek=new Set(songbook?.beatSeek),extraByMeasure=new Map();
 for(const note of songbook?.inserts||[]){
  if(!extraByMeasure.has(note.measure))extraByMeasure.set(note.measure,[]);
  extraByMeasure.get(note.measure).push(note);
 }
 const el=(name,cls,text)=>{const n=doc.createElement(name);n.className=cls;if(text!=null)n.textContent=text;return n;};
 const bindSeek=(b,t)=>{
  b.disabled=!Number.isFinite(t);
  if(b.disabled){delete b.dataset.time;b.onclick=null;}else{b.dataset.time=t;b.onclick=()=>seek(t);}
 };
 const button=(text,cls,t,label)=>{
  const b=el('button',cls,text);b.type='button';b.title=label;b.setAttribute('aria-label',label);bindSeek(b,t);return b;
 };
 function addMusic(box,indices,repeat,printedPasses){
  const bar=sheet.bars[indices[0]],first=bar.pickupAt??0,duration=bar.beats-first;
  const music=el('div','lead-music'),events=new Map(chordChoices(sheet.bars,indices).map(e=>[e.beat,e.choices]));
  const columns=[...new Set([first,bar.beats,...events.keys()])].sort((a,b)=>a-b);
  const lengths=columns.slice(1).map((end,k)=>end-columns[k]),unit=Math.min(...lengths);
  music.style.gridTemplateColumns=lengths.map(n=>'minmax(0,'+(n/unit)+'fr)').join(' ');
  box.chordRows=1;
  const ruler=el('span','lead-beat-ruler');ruler.setAttribute('aria-hidden','true');
  for(let tick=Math.ceil(first);!sheet.measureChart&&tick<bar.beats;tick++){
   const mark=el('i','lead-tick');mark.style.insetInlineStart=(tick-first)/duration*100+'%';ruler.append(mark);
  }
  box.bar.querySelector('.lead-meta').append(ruler);
  for(const k of lengths.keys()){
   const beat=columns[k],slot=el('div','lead-slot');slot.dataset.beat=beat;
   const choices=events.get(beat);
   if(choices){
    const group=el('div','lead-harmony'),symbols=[];box.chordRows=Math.max(box.chordRows,choices.length);
    for(const {raw,passes,singleHit} of choices){
     const chord=el('span','lead-chord');chord.dataset.sheetChord=raw;
     if(passes.length!==indices.length){
      const labels=passes.map(n=>printedPasses[n-1].short??n);
      const badge=el('small','lead-chord-pass',labels.join(',')+':');
      badge.title=(passes.length===1?'Pass ':'Passes ')+labels.join(', ');chord.append(badge);
     }
     const name=el('span','sheet-name',raw);
     if(repeat){
      name.classList.add('sr-only');
      const simile=el('span','lead-simile','\uE500');simile.setAttribute('aria-hidden','true');
      chord.append(el('span','sr-only','Repeat previous measure: '),simile);chord.title='Repeat previous measure';
     }
     const fermata=passes.some(k=>sheet.bars[indices[k-1]].fermata?.includes(beat));
     const heldChange=passes.some(k=>sheet.bars[indices[k-1]].lyricHold?.beat===beat);
     chord.append(root.MeleteFullPracticeChart.markedChord(name,{singleHit,fermata,beat,heldChange}));
     if(fermata)box.fermata=true;
     const source=sheet.bars[indices[passes[0]-1]];
     symbols.push({el:chord,measure:source.printNumber??source.number});group.append(chord);
    }
    slot.append(group);box.chords.push({symbols,fraction:(beat-first)/duration});
   }else if(sheet.measureChart&&!events.size){
    const hold=el('span','lead-sustain','\u2013');hold.title='Let the previous chord ring';slot.append(hold);
   }
   music.append(slot);
  }
  box.bar.append(music);
 }
 let meter=null,den=4,previous=null;
 const overview=el('div','lead-overview'),key=el('span','',sheet.key);key.dataset.sheetKey=sheet.key;key.hidden=true;
 const nav=el('nav','lead-form'),list=el('ol',''),items=[];nav.setAttribute('aria-label','Song form');nav.append(list);
 overview.append(nav,key);frag.append(overview);
 const form=printedForm(sheet,entry,compact),boxes=[],headings=new Map(),entryWords=new Map();
 const directions=compact&&!form.blocks.some(b=>b.exits)?compactDirections(sheet,form.stops):null;
 function showExits(box,exits){
  const lane=el('div','lead-exits');
  for(const {label,to,kind} of exits){
   if(to===null){lane.append(el('strong','lead-finish',label));continue;}
   const cue=el('button','lead-route',label);cue.type='button';cue.dataset.route='section';cue.dataset.formKind=kind;
   cue.dataset.toMeasure=sheet.bars[to].number;
   cue.title=label+'; show measure '+cue.dataset.toMeasure+' without moving playback';
   cue.onclick=()=>{
    const heading=headings.get(to),word=entryWords.get(to);
    (word&&!word.disabled&&word.getClientRects().length?word:heading).focus({preventScroll:true});
    heading.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
   };
   lane.append(cue);
  }
  box.bar.append(lane);box.exits=lane;
 }
 function routeMark(box,index,isJump,signOnly=false){
  const n=sheet.bars[index].printNumber??sheet.bars[index].number;
  const label=(isJump?'Last time: go to coda at measure ':'Repeat from measure ')+n;
  const link=el('button','lead-route',signOnly?'':isJump?'Last time: To':'Repeat');link.type='button';
  link.dataset.route=isJump?'jump':'repeat';link.title=label;link.setAttribute('aria-label',label);
  const glyph=el('span','lead-sign',isJump?'\uE048':'\uE041');glyph.setAttribute('aria-hidden','true');link.append(glyph);
  link.onclick=()=>{const target=boxes[index].bar;target.tabIndex=-1;target.focus({preventScroll:true});
   (headings.get(index)||target).scrollIntoView({block:'start',inline:'nearest'});};
  box.bar.querySelector('.lead-meta').append(link);
 }
 const stage=root.MeleteFullPracticeEntrances,playing=stage?.playingChart(sheet);
 if(playing?.throughout){
  const note=el('p','lead-band-throughout',playing.throughout);note.setAttribute('role','note');frag.append(note);
 }
 for(const [i,bar] of sheet.bars.entries()){
  const first=bar.pickupAt??0,duration=bar.beats-first;
  if(bar.meter)den=Number(bar.meter.split('/')[1]);
  const quarters=duration*4/den;
  const label=bar.pickupAt!=null?'Pickup':String(bar.printNumber??bar.number),m=el('div','lead-bar'),head=el('div','lead-meta');
  const title=bar.liveOnly?'Measure '+label+' (live only; not in the recording)':'Jump to '+(bar.pickupAt!=null?'pickup':'measure '+label);
  const num=button(bar.pickupAt!=null?'PU':label,'lead-number',barSeek(bar),title);
  m.dataset.pickup=String(bar.pickupAt!=null);m.style.setProperty('--bar-quarters',quarters);
  const box={bar:m,measure:bar.printNumber??bar.number,quarters,meter:bar.meter||meter||'4/4',words:[],chords:[],num,title,scoreTimed:Array.isArray(bar.bandLyricTimes)};boxes.push(box);
  m.dataset.measure=bar.number;m.setAttribute('role','group');m.setAttribute('aria-label',bar.pickupAt!=null?'Pickup':'Measure '+label);head.append(num);
  box.meterChanged=i>0&&box.meter!==meter;
  meter=box.meter;
  if(bar.accentHits)m.dataset.accentHits='';
  const cueLane=el('div','lead-entrance-lane');box.cueItems=el('div','lead-entrance-items');
  cueLane.append(box.cueItems);m.append(head,cueLane);
  const lyricLine=el('div','lead-lyrics');box.line=lyricLine;
  if(box.scoreTimed)lyricLine.dataset.scoreTimed='';
  for(const [j,[beat,s,l,from,to]] of (bar.bandText??bar.text??[]).entries()){
   const id=s+':'+l,text=songbook?.lines?.[id]??entry.sections[s].lines[l];
   const detail=lyricDetail(songbook,entry,s,l);
   if(!text.slice(from,to).trim())continue;
   const lineTime=sheet.lineTimes?.[id]??entry.timing.lines[s][l];
   const times=bar.bandLyricTimes??bar.lyricSeekTimes;
   // An explicit null marks a live-only word, even inside a partly recorded bar.
   const t=times?times[j]:from===0&&!beatSeek.has(id)&&Number.isFinite(lineTime)?lineTime:
    bar.start+beat/(bar.referenceBeats??bar.beats)*(bar.end-bar.start);
   const recordedWord=Number.isFinite(t);
   if(recordedWord&&!keepLyric(t))continue;
   const b=button(null,'lead-words',recordedWord?Math.max(0,t-.15):null,
    text+(recordedWord?'; jump to this phrase':'; not sung on this recording'));
   const call=directions?.words.get(i+':'+j);
   if(call){
    b.dataset.nextSection=call.kind;b.dataset.nextMeasure=call.to;b.toggleAttribute('data-cue-before',!!call.before);
    b.title+='; next: '+call.label+' (m'+call.to+')';b.setAttribute('aria-label',b.title);
   }
   b.dataset.beat=beat;
   const continuation=previous?.s===s&&previous.l===l&&previous.to===from&&partial(text,from);
   if(continuation&&previous.box!==box&&previous.index===i-1){
    previous.box.joinRight=box.joinLeft=true;previous.el.dataset.joinRight='';b.dataset.joinLeft='';
   }
   for(const [slice,role] of spans(text,detail,from,to)){
    const part=el('span','lead-word',slice);
    if(root.MeleteFullPracticeChart.roles[role])part.dataset.role=role;
    const hold=bar.lyricHold;
    if(hold?.section===s&&hold.line===l&&hold.start===from&&hold.end===to&&slice===text.slice(from,to))
     root.MeleteFullPracticeChart.markLyricHold(part,hold.extra);
    b.append(part);
   }
   const spaces=(b.textContent.trim().match(/\s+/g)||[]).length;
   lyricLine.append(b);box.words.push({el:b,fraction:(beat-first)/duration,continuation,spaces});
   previous={s,l,to,box,index:i,el:b};
  }
  rows.push({at:bar.bandRest?barSeek(bar):bar.start,number:bar.number,el:m});
 }
 function select(choices,fn){
  const update=time=>fn(choices.findLast(c=>c.pass.at<=time)||choices[0]);
  update(-Infinity);if(choices.length>1)bindings.push(update);
 }
 let endingRow=null,inlineRow=null,previousRow=null,printedMeter=null;
 const verseRanks=new Map();
 for(const block of form.blocks){
  const reuse=!block.coda&&!block.newLine&&((block.attached&&previousRow)||(block.volta&&endingRow)||(block.inline&&inlineRow?.family===block.inline&&inlineRow));
  const opening=boxes[block.columns[0][0]],headingMeter=counted&&!reuse&&block.label?opening.meter:null;
  const grid=reuse?reuse.grid:el('div','lead-bars'),heading=reuse?reuse.heading:C.leadHeading(doc,block.volta?'Endings':block.label,headingMeter,
   opening.meterChanged||printedMeter!=null&&printedMeter!==opening.meter);
  if(block.coda){
   const detail=block.label.replace(/^[\d.,\s\u2013-]+/,'');
   const glyph=el('span','lead-sign','\uE048');glyph.setAttribute('aria-hidden','true');
   heading.classList.add('lead-coda');heading.lastChild.replaceWith(glyph,detail&&detail!=='Coda'?'Coda: '+detail:'Coda');
  }
  if(!reuse){
   grid.dataset.section=block.label||'';
   if(block.label){heading.tabIndex=-1;frag.append(heading);}
   if(compact&&block.kind)heading.dataset.formKind=block.kind;
   const entryLabels=block.passes.map(p=>p.entryLabel).filter(Boolean);
   if(entryLabels.length)heading.append(el('small','lead-entry-key',' · '+entryLabels.join(' / ')));
   frag.append(grid);
  }
  if(block.phraseAt)grid.dataset.phraseAt=block.phraseAt;
  else if(sheet.measureChart&&block.columns.length===16)grid.dataset.phraseAt='8';
  endingRow=block.volta?{grid,heading}:null;
  previousRow={grid,heading};
  inlineRow=block.inline?{grid,heading,family:block.inline}:null;
  if(block.passes.length===1&&block.passes[0].indices.every(i=>sheet.bars[i].bandRest)){
   const indices=block.passes[0].indices,first=sheet.bars[indices[0]],last=sheet.bars[indices.at(-1)];
   const description='Band rest: '+indices.length+' bars, measures '+first.number+' to '+last.number;
   const rest=button(null,'lead-counted-rest',barSeek(first),description);
   rest.dataset.measures=indices.map(i=>sheet.bars[i].number).join(' ');
   const count=el('span','lead-rest-count',indices.length),sign=el('span','lead-rest-sign','\uE4EE');
   count.setAttribute('aria-hidden','true');sign.setAttribute('aria-hidden','true');
   rest.append(count,sign);grid.append(rest);
   for(const i of indices){rows[i].el=rest;headings.set(i,heading);}
   continue;
  }
  const matrixPasses=block.gridPasses??(block.gridSection?[block.gridSection]:block.inline?form.sections.filter(s=>s.family===block.inline):block.passes);
  const endingOnly=matrixPasses.length===1&&/^(?:(?:closing |ending )?tag|outro|ending)\b/i.test(block.label)&&
   !playing?.directions(matrixPasses[0].indices).length;
  const ids=matrixPasses[0]?.indices||[],first=ids[0];
  const showGrid=matrixPasses.length&&playing?.parts.length&&!playing.throughout&&(compact
   ?block.label&&!block.attached&&!block.volta&&!block.tail&&!endingOnly&&(!block.inline||!reuse)&&
     (!block.inheritPlayers||matrixPasses.some(p=>playing.directions(p.indices).length))
   :!first||playing.directions(ids).length||playing.isSkipped(first)!==playing.isSkipped(first-1));
  const passRows=showGrid&&matrixPasses.map((p,k)=>{
   const label=p.display||p.label||block.label,short=p.short||label.match(/ (\d+)$/)?.[1]||({Bridge:'Br',Intro:'In',Outro:'Out'}[label])||(matrixPasses.length===1?'·':String(k+1));
   return {label,short,indices:p.gridIndices||p.indices};
  });
  if(showGrid)grid.before(stage.passGrid(doc,playing,passRows,block.label));
  // A violin solo between two verses is a performance pass, not a lyric row.
  const vocalPasses=block.passes.filter(p=>verseRanks.has(p)||verseRanks.has(p.lyricOwner)||
   /^verse\b/i.test(p.label)||p.indices.some(i=>boxes[i].words.length));
  const inherited=vocalPasses.map((p,k)=>verseRanks.get(p)??p.verseLane??verseRanks.get(p.lyricOwner)??k);
  // A growing tag can visit the same parent chorus twice. Those iterations
  // need separate slots of their own if their lyrics or attacks differ.
  const distinct=new Set(inherited).size===inherited.length;
  vocalPasses.forEach((p,k)=>verseRanks.set(p,distinct?inherited[k]:k));
  block.columns.forEach((indices,col)=>{
   const b=boxes[indices[0]],m=b.bar,under=el('div','lead-underlay'),choices=indices.map((i,k)=>({i,pass:block.passes[k]}));
   const aliases=indices.map(i=>sheet.bars[i].number);
   if(directions)for(const i of indices){
    const call=directions.atBar.get(i);if(!call)continue;
    const note=el('small','lead-section-call',call.kind||call.label);
    if(call.kind){note.dataset.formKind=call.kind;note.title='Next: '+call.label+' (m'+call.to+')';}
    m.querySelector('.lead-meta').append(note);
   }
   const repeat=sheet.measureChart&&col>0&&indices.every(i=>i>0&&writtenChords(sheet.bars[i]).length===1&&
    writtenChords(sheet.bars[i])[0][1]===0&&JSON.stringify(writtenChords(sheet.bars[i]))===JSON.stringify(writtenChords(sheet.bars[i-1])));
   addMusic(b,indices,repeat,block.passes);
   if((col||!headingMeter)&&(b.meterChanged||printedMeter!==b.meter)){
    b.num.after(C.leadMeter(doc,b.meter,b.meterChanged||printedMeter!=null&&printedMeter!==b.meter,counted));
   }
   printedMeter=b.meter;
   if(playing)m.querySelector('.lead-meta').append(stage.barEntrances(doc,playing,choices,!!block.gridPasses?.length));
   const cues=printedCues(sheet.bars,indices,!compact||!col&&block.volta);
   const cueText=[!col&&!block.bracket&&block.direction,!col&&block.firstCue,cues].filter(Boolean).join(' · ');
   if(cueText){
    const cue=el('span','lead-cue',cueText);cue.title=cueText;
    if(!col&&block.direction)cue.dataset.direction='';
    if(sheet.printRoadmap&&indices.length>1&&cues!==printedCues(sheet.bars,indices.slice(0,1)))cue.dataset.byPass='';
    m.querySelector('.lead-meta').append(cue);
   }
   if(block.tag){
    const pass=el('small','lead-variant',block.tag);
    pass.title=block.passes.map(s=>s.display||s.label).join(', ');
    m.querySelector('.lead-meta').append(pass);
   }
   if(col===block.columns.length-1){
    if(block.repeat)routeMark(b,block.repeat.from,false,!!block.jump);
    if(block.jump)routeMark(b,block.jump.to,true);
   }
   if(block.volta&&!block.repeat&&!block.coda&&(!block.direction||block.bracket)){
    b.ending=true;
    const rule=el('div','lead-ending-rule');
    if(!col)rule.append(el('span','lead-volta',block.bracket||block.tag||block.label));
    m.prepend(rule);
   }
   m.dataset.measures=aliases.join(' ');
   if(aliases.length>1)m.dataset.passes=JSON.stringify(choices.map(c=>(c.pass.display||c.pass.label).replace(/^Verse /,'V')));
   b.under=under;b.lanes=[];layout.push(b);
   for(const i of indices){rows[i].el=m;headings.set(i,heading);}
   select(choices,({i})=>{
    const bar=sheet.bars[i];m.dataset.currentMeasure=bar.number;m.toggleAttribute('data-live-only',!!bar.liveOnly);
    b.num.textContent=bar.pickupAt!=null?'PU':String(bar.printNumber??bar.number);b.num.title=boxes[i].title;
    b.num.setAttribute('aria-label',b.num.title);bindSeek(b.num,barSeek(bar));
   });
   const vocal=choices.filter(c=>vocalPasses.includes(c.pass));
   if(!col)for(const {i,pass} of vocal){
    const word=boxes[i].words[0]?.el;if(!pass.entryLabel||!word)continue;
    const mark=el('b','lead-entry-label',pass.entryLabel);mark.dataset.formKind=block.kind;
    word.prepend(mark);word.setAttribute('aria-label',pass.entryLabel+': '+word.title);entryWords.set(i,word);
   }
   // An identical lead-in to the next verse may be silent on the final pass.
   const sounding=vocal.filter(({i})=>boxes[i].words.length);
   const pickupOnly=sounding.length>1&&sounding.length<vocal.length&&sounding.every(({i})=>{
    const b=sheet.bars[i],text=b.bandText??b.text??[];
    return text.length===1&&text[0][0]>0&&text[0][3]===0&&sheet.bars[i+1]?.sections?.includes(text[0][1]);
   });
   const singers=pickupOnly?sounding:vocal;
   const signatures=singers.map(({i})=>boxes[i].words.map(w=>JSON.stringify([
    w.fraction,w.continuation||false,w.el.hasAttribute('data-join-left'),w.el.hasAttribute('data-join-right'),
    w.el.dataset.nextMeasure,
    ...Array.from(w.el.children,s=>[s.textContent,s.dataset.role||''])
   ])));
   // Share an entire response (possibly followed by verse-specific pickups),
   // not incidental opening words in otherwise different lines.
   const shortest=singers.length?Math.min(...signatures.map(s=>s.length)):0;
   const shared=signatures.every(s=>s.slice(0,shortest).every((v,j)=>v===signatures[0][j]))?shortest:0;
   for(const [k,choice] of singers.entries()){
    const source=boxes[choice.i],start=k?shared:0;
    if(start===source.words.length)continue;
    // A separately wrapped, single-pass ending has no sibling verses to align with.
    const lane={...source,printed:b.measure,line:source.line.cloneNode(false),words:source.words.slice(start),
     rank:block.volta&&(block.coda||block.newLine)&&block.passes.length===1?0:verseRanks.get(choice.pass)};
    const passes=!k&&shared?singers:[choice];
    lane.line.style.gridRow=String(1+lane.rank);
    lane.line.title=passes.map(c=>c.pass.display||c.pass.label).join(' / ');
    lane.line.dataset.passes=passes.map(c=>sheet.bars[c.i].number).join(' ');
    lane.words.forEach((w,j)=>{
     const idx=start+j,owners=idx<shared?singers:[choice];
     const targets=owners.map(c=>({...c,t:boxes[c.i].words[idx].el.dataset.time})); // Capture before rebinding shared buttons.
     w.el.dataset.lyricPasses=owners.map(c=>sheet.bars[c.i].number).join(' ');
     const bound=pickupOnly&&idx<shared?vocal.map(c=>targets.find(t=>t.i===c.i)??{...c,silent:true}):targets;
     select(bound,c=>{
      if(c.silent)delete w.el.dataset.performanceMeasure;else w.el.dataset.performanceMeasure=sheet.bars[c.i].number;
      bindSeek(w.el,c.t==null?null:Number(c.t));
     });
     lane.line.append(w.el);
    });
    lane.joinLeft=lane.words[0].el.hasAttribute('data-join-left');lane.joinRight=lane.words.at(-1).el.hasAttribute('data-join-right');
    under.append(lane.line);b.lanes.push(lane);
   }
   if(b.lanes.length>1)select(choices,c=>{
    const n=String(sheet.bars[c.i].number);
    for(const lane of b.lanes)lane.line.classList.toggle('current-stanza',lane.line.dataset.passes.split(' ').includes(n));
   });
   if(!b.lanes.length)under.append(el('div','lead-lyrics'));
   m.append(under);
   if(block.exits&&col===block.columns.length-1)showExits(b,block.exits);
   grid.append(m);
  });
  for(const i of block.columns.flat())for(const note of extraByMeasure.get(sheet.bars[i].number)||[]){
   const insert=el('div','lead-unsynced');insert.setAttribute('role','note');
   insert.append(el('strong','',note.label),...note.lines.map(line=>el('div','',line)));
   frag.append(insert);
  }
 }
 const exit=root.MeleteFullPracticeEntrances?.postlude(doc,sheet.band?.postlude);
 if(exit)frag.append(exit);
 for(const section of form.stops||form.sections){
  if(!section.label)continue;
  const i=section.indices[0],bar=sheet.bars[i],heading=headings.get(i),at=barSeek(bar);
  if(at==null)continue;
  const item=el('li',''),b=button(section.label,'lead-form-step',at,section.label+', measure '+bar.number);
  b.dataset.bandMeasure=bar.number;
  if(compact&&section.kind)b.dataset.formKind=section.kind;
  b.onclick=()=>{
   heading.focus({preventScroll:true});heading.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
   seekSection(at);
  };
  item.append(b);list.append(item);items.push({at,button:b});
 }
 if(sheet.introCue){
  const {label,start}=sheet.introCue,step=button(label,'lead-form-step',start,label);
  step.onclick=()=>seekSection(start);
  const item=el('li','');item.append(step);list.prepend(item);
  items.unshift({at:start,button:step});rows.unshift({at:start,number:null,el:step});
 }
 body.dataset.key=sheet.key;body.dataset.quality=sheet.status;body.dataset.compact=String(compact);
 body.toggleAttribute('data-measure-chart',!!sheet.measureChart);
 body.toggleAttribute('data-roadmap',compact&&!!sheet.printRoadmap);
 const starts=[...new Set(form.blocks.flatMap(b=>b.passes.length>1?b.passes.map(p=>p.at):[]))].sort((a,b)=>a-b);
 nav.hidden=items.length===0;songForms.set(body,{items,bindings,starts});
 body.replaceChildren(frag);body.scrollTop=0;body.scrollLeft=0;
 if(rows.length)measurements.set(body,layout);else measurements.delete(body);
 return rows.filter(row=>Number.isFinite(row.at));
}
const api={matches,textId,spans,lyricDetail,render,fit,pack,markForm,printedForm,printedCues,chordChoices,displaySheet,compactDirections};
root.MeleteFullPracticeLead=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
