/* Left: the performed picking line. Right: measured pitch collections, not simultaneous grips. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./full_practice_melodies.js'),require('./full_practice_guitar_frets.js'),require('./full_practice_chart.js').transposeChord,require('./full_practice_note_preview.js'));
 else root.MeleteGuitarParts=factory(root.MeleteSingerMelodies,root.MeleteGuitarFrets,(...args)=>root.MeleteFullPracticeChart.transposeChord(...args),root.MeleteScorePreview);
})(globalThis,function(notation,frets,transposeChord,notes){
'use strict';
const {shiftedKey,spelling}=notation;
const ns='http://www.w3.org/2000/svg',label=s=>s==='left'?'Guitar 1':'Guitar 2';
const pitch=n=>['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][n%12]+(Math.floor(n/12)-1);
const printedEvents=b=>b.repeatOf?[{pitches:[],t:b.at}]:b.events||[{pitches:b.pitches,d:12,t:b.at,tie:b.tie,held:b.held}];
// m9 in C shapes: F3 F4 C4 G4 F4 C4, reading the four stacked heads from the bottom.
const pickingOrder=[0,2,1,3,2,1];
function compactBars(bars){
 return bars.map(b=>{
  const ev=b.events;
  // Only abbreviate if expanding the stack recovers every written attack in order.
  if(b.meter==='6/8'&&ev?.length===6&&ev.every(e=>e.d===2&&e.p.length===1&&!e.tie&&!e.held&&!e.tiePitches&&!e.slideIn&&!e.slideOut&&!e.chord&&!e.technique&&!e.estimate)){
   const pitches=[...new Set(ev.map(e=>e.p[0]))].sort((a,b)=>a-b);
   if(pitches.length!==4||!pickingOrder.every((rank,i)=>pitches[rank]===ev[i].p[0]))return b;
   const offset=ev[0].pitches[0]-ev[0].p[0];
   return {...b,stacked:true,events:[{p:pitches,pitches:pitches.map(n=>n+offset),d:12,t:b.at}]};
  }
  return b;
 });
}
function part(rows,side,shift,picking,compact=false){
 const sections=[],key=shiftedKey('Eb',shift);
 for(const row of rows){
  if(sections.at(-1)?.label!==row.section)sections.push({label:row.section,bars:[]});
  if(side==='right'&&(row.section==='Guitar intro'||row.section==='Outro')){
   const bars=sections.at(-1).bars;
   if(!bars.length)bars.push({number:row.number,at:row.start,restCount:0,pitches:[],meter:picking.bars[row.number-1].meter});
   bars[0].restCount++;continue;
  }
  const bar=picking?.bars[row.number-1],chord=bar?.concertChord&&transposeChord(bar.concertChord,shift,'Eb');
  if(bar&&(side==='left'||bar.rightPicking)){
   if(bar?.number!==row.number||bar.start!==row.start||bar.end!==row.end)throw Error('Left guitar and recording barlines do not match.');
   const left=side==='left';
   const notes=left?bar.notes:bar.rightPicking.map((p,j)=>({p:[p],d:2,t:bar.start+j*(bar.end-bar.start)/6}));
   const events=notes.map(e=>({...e,pitches:e.p.map(n=>n+shift+12),chord:e.shapeChord&&transposeChord(e.shapeChord,3+shift,'C')}));
   sections.at(-1).bars.push({number:row.number,at:row.start,meter:bar.meter,tempo:left?bar.tempo:null,events,chord,review:left?bar.review:null,trialStart:left&&bar.trialStart,held:events.length===1&&events[0].held,repeatOf:left?bar.repeatOf:bar.rightRepeatOf});
   continue;
  }
  const possible=row[side+'Possible'],tentative=!row[side].length&&possible.length>0;
  const pitches=(tentative?possible:row[side]).map(p=>p+shift+12);
  sections.at(-1).bars.push({number:row.number,at:row.start,section:row.section,pitches,chord,tentative,possible:possible.map(p=>p+shift+12)});
 }
 if(compact)for(const section of sections)section.bars=compactBars(section.bars);
 return {key,sections};
}
function score(section,key){
 const bars=section.bars;
 const spell=spelling(key),lines=['X:1','M:'+(bars[0].meter||'6/8'),'L:1/16','%%barnumbers 1','%%setbarnb '+bars[0].number,'K:'+key+' clef=treble-8'];
 const chunks=[];
 for(const b of bars){
  spell.reset();let used=0,bar='';
  if(b.restCount)bar='Z'+b.restCount;
  // A single-bar rest reserves one centered slot for the simile; ABC's Z is a much wider multirest.
  else if(b.repeatOf)bar=b.meter==='4/4'?'z16':'z12';
  else for(const event of printedEvents(b)){
   const notes=event.pitches.map((p,i)=>spell.note(p)+(event.tiePitches?.includes(event.p[i])?'-':''));
   const head=notes.length>1?'['+notes.join('')+']':notes[0]||'z';
   if(used&&used%(b.meter==='4/4'?4:6)===0)bar+=' ';
   bar+=(event.chord?'"'+event.chord+'"':'')+(event.technique?'"^'+event.technique+'"':'')+(event.estimate?'"^?"':'')+head+(event.d===1?'':event.d)+(event.tie?'-':'');used+=event.d;
  }
  const tempo=b.tempo?'[Q:'+(b.meter==='6/8'?'3/8':'1/4')+'='+b.tempo+']':'';
  const last=b.number+(b.restCount||1)-1===105;
  chunks.push(tempo+(b.chord?'"'+b.chord+'"':'')+(b.tentative||b.trialStart?'"^?"':'')+(b.number===105?'!fermata!':'')+bar+(last?' |]':' |'));
 }
 lines.push(chunks.join(' '));
 return lines.join('\n');
}
function engraveSystem(host,bars,key,engine,compact){
 // Give ABCJS room to use its natural note spacing. The actual barlines, not
 // this measuring width or the viewport width, determine the displayed extent.
 const staffwidth=compact?48+bars.reduce((n,b)=>n+(b.repeatOf?30:Math.max(42,14+18*printedEvents(b).length)),0):
  128+96*bars.reduce((n,b)=>n+printedEvents(b).length,0);
 engine.renderAbc(host,score({bars},key),{
  staffwidth,minPadding:compact?4:0,add_classes:true,
  afterParsing:tune=>{
   const staff=tune.lines[0].staff[0];
   if(![1,9].includes(bars[0].number))delete staff.meter;
   if(printedEvents(bars[0])[0].held){
    const first=staff.voices[0].find(e=>e.el_type==='note');
    for(const p of first?.pitches||[])p.endTie=true;
   }
  },
  paddingleft:3,paddingright:5,paddingtop:2,paddingbottom:2,foregroundColor:'currentColor',
  format:{measurefont:'Arial 10',musicspace:2,staffsep:16,stretchlast:0}});
 return [...host.querySelectorAll('g.abcjs-bar')].map(g=>{
  const b=(g.querySelector('path')||g).getBBox();return Math.ceil(b.x+b.width+5);
 });
}
function marks(host,bars,side,seek,soundOffset){
 const heads=[...host.querySelectorAll('g.abcjs-note,g.abcjs-rest')],ends=[...host.querySelectorAll('g.abcjs-bar')].map(g=>(g.querySelector('path')||g).getBBox());
 if(heads.length!==bars.reduce((l,b)=>l+printedEvents(b).length,0)||ends.length!==bars.length)throw Error('Engraved guitar attacks do not match the recording at m'+bars[0].number+'.');
 let offset=0;
 return bars.map((b,i)=>{
  const events=printedEvents(b),row=heads.slice(offset,offset+events.length);
  offset+=events.length;
  const boxes=row.map(g=>g.getBBox()),centers=row.map(g=>{const box=(g.querySelector('.abcjs-notehead')||g).getBBox();return box.x+box.width/2;});
  const bar=ends[i],prev=ends[i-1],x0=!prev||prev.x>=bar.x?Math.max(0,boxes[0].x-9):prev.x+prev.width;
  row.forEach((g,j)=>{
   const e=events[j],r=boxes[j],y=Math.min(r.y,bar.y)-3,x=j?(centers[j-1]+centers[j])/2:x0;
   const right=j+1<centers.length?(centers[j]+centers[j+1])/2:bar.x;
   if(b.repeatOf){
    const center=prev&&prev.x<bar.x?(prev.x+prev.width+bar.x)/2:centers[j];
    g.replaceChildren(simile(center,bar.y+bar.height/2),...g.querySelectorAll('.abcjs-chord,.abcjs-annotation'));g.dataset.repeatOf=b.repeatOf;
   }
   g.prepend(svg('rect',{x,y,width:Math.max(1,right-x),height:Math.max(r.y+r.height,bar.y+bar.height)-y+3,fill:'transparent','pointer-events':'all'}));
   const name=label(side)+', measure '+b.number+(b.restCount?', rest '+b.restCount+' bars':b.repeatOf?', repeat measure '+b.repeatOf:b.stacked?', arpeggio voicing':j?', note '+(j+1):'')+(e.held?', tied continuation':b.tentative||e.estimate?', uncertain transcription':'');
   const title=svg('title',{});title.textContent=name+(b.review?' · '+b.review:'')+(!b.held&&!b.tentative&&b.possible?.length?'. Possible additional notes: '+b.possible.map(pitch).join(', '):'');g.prepend(title);
   if(!j)g.dataset.measure=b.number;
   if(b.restCount)g.dataset.restCount=b.restCount;
   g.dataset.pickTime=j?e.t:b.at;
   if(b.events){g.dataset.pick=j;g.dataset.pickBar=b.number;}
   g.dataset.writtenPitches=e.pitches.join(' ');if(e.held)g.dataset.held='';if(b.tentative)g.dataset.tentative='';
   const noteheads=[...g.querySelectorAll('.abcjs-notehead')].sort((a,b)=>b.getBBox().y-a.getBBox().y);
   const sounding=e.pitches.map(p=>p+soundOffset).sort((a,b)=>a-b);
   if(noteheads.length!==sounding.length)throw Error('Guitar noteheads do not match the sounding pitches in m'+b.number);
   noteheads.forEach((h,k)=>{h.dataset.guitarMidi=sounding[k];tagSlide(h,e,e.p?.[k]);});
   g.setAttribute('role','button');g.setAttribute('aria-label',name);g.setAttribute('tabindex',j?'-1':'0');
   const jump=()=>seek(!j?b.at:e.t);g.onclick=jump;g.onkeydown=key=>{if(key.key==='Enter'||key.key===' '){key.preventDefault();key.stopPropagation();jump();}};
  });
  return row;
 });
}
function svg(tag,attrs){
 const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;
}
function tagSlide(el,e,concert){
 if(e.slideOut&&e.slideOut[0]===concert)el.dataset.slideOut=e.slideOut.join(':');
 if(e.slideIn&&e.slideIn[1]===concert)el.dataset.slideIn=e.slideIn.join(':');
}
// Parts are engraved a system or section at a time. Keep the slide legible
// across those breaks and land on the middle C, not the bass of the outro chord.
function drawSlides(group){
 const pending=new Map();
 const point=el=>{
  const svg=el.ownerSVGElement,r=el.getBoundingClientRect(),inv=svg.getScreenCTM().inverse();
  const xy=(x,y)=>new DOMPoint(x,y).matrixTransform(inv);
  return {svg,l:xy(r.left,(r.top+r.bottom)/2),r:xy(r.right,(r.top+r.bottom)/2),
   line:el.closest('[data-pick-bar]')?.getAttribute('class').match(/\babcjs-l\d+/)?.[0]};
 };
 function line(s,x1,y1,x2,y2){
  s.append(svg('path',{d:`M${x1} ${y1} L${x2} ${y2}`,fill:'none',stroke:'currentColor','stroke-width':1.2,
   class:'guitar-gliss','pointer-events':'none','aria-hidden':'true'}));
 }
 for(const el of group.querySelectorAll('[data-slide-out],[data-slide-in]')){
  const tab=el.ownerSVGElement.classList.contains('guitar-tab-lane'),key=(tab?'tab:':'staff:')+(el.dataset.slideIn||el.dataset.slideOut);
  if(el.dataset.slideOut){pending.set(key,point(el));continue;}
  const a=pending.get(key),b=point(el);if(!a)continue;
  const [from,to]=el.dataset.slideIn.split(':').map(Number),dy=to<from?3:-3;
  if(a.svg===b.svg&&a.line===b.line){
   line(a.svg,a.r.x+2,a.r.y+(tab?-dy:0),b.l.x-2,b.l.y+(tab?dy:0));
  }else{
   line(a.svg,a.r.x+2,a.r.y,a.r.x+15,a.r.y+dy);
   line(b.svg,b.l.x-15,b.l.y-dy,b.l.x-2,b.l.y);
  }
  pending.delete(key);
 }
}
function simile(x,y){
 const sign=svg('text',{class:'guitar-simile',x,y,'text-anchor':'middle','aria-hidden':'true'});
 sign.textContent='\uE500';return sign;
}
function tabLane(host,bars,heads,shift,tab,seek){
 // ABCJS positions the notes and barlines. Use that same viewBox, including the clef inset.
 const staff=host.querySelector('svg'),box=staff.viewBox.baseVal;
 const lane=svg('svg',{class:'guitar-tab-lane',viewBox:[box.x,0,box.width,80].join(' '),'aria-hidden':'true'});
 host.append(lane);
 const bounds=lane.getBoundingClientRect(),toTabX=px=>box.x+(px-bounds.left)*box.width/bounds.width;
 const ends=[...host.querySelectorAll('g.abcjs-bar')].map(e=>toTabX((e.querySelector('path')||e).getBoundingClientRect().left));
 const anchors=heads.map(row=>row.map(head=>{const r=(head.querySelector('.abcjs-notehead')||head).getBoundingClientRect();return toTabX(r.left+r.width/2);}));
 const x0=box.x+3,end=ends.at(-1),y0=10,step=12;
 const put=(parent,tag,attrs,content)=>{const e=svg(tag,attrs);if(content!==undefined)e.textContent=content;parent.append(e);return e;};
 for(const [i,name] of ['e','B','G','D','A','E'].entries()){
  const y=y0+i*step;put(lane,'line',{x1:x0+13,x2:end,y1:y,y2:y});
  put(lane,'text',{x:x0+2,y:y+3,class:'string-name'},name);
 }
 const cells=bars.map((b,i)=>{
  const start=i?ends[i-1]:x0+13,right=ends[i],head=heads[i][0];
  const g=put(lane,'g',{'data-tab-measure':b.number,'data-pick-time':b.at});
  if(b.held)g.dataset.held='';if(b.tentative)g.dataset.tentative='';
  put(g,'rect',{x:start,y:1,width:Math.max(1,right-start),height:76,fill:'transparent'});
  put(g,'line',{x1:right,x2:right,y1:y0,y2:y0+5*step});
  if(b.repeatOf){
   g.dataset.repeatOf=b.repeatOf;g.append(simile((start+right)/2,y0+2.5*step));put(g,'title',{},head.getAttribute('aria-label'));
   g.onclick=()=>seek(b.at);return g;
  }
  if(b.events){
   for(const [j,event] of b.events.entries()){
    const midis=event.pitches.map(p=>p-12-shift+tab.shift),slide=event.slideOut||event.slideIn?.slice().reverse();
    const grip=frets.grip(midis,tab.capo,slide?.map(p=>p+tab.shift));
    const x=anchors[i][j],left=j?(anchors[i][j-1]+x)/2:start,last=j+1<anchors[i].length?(x+anchors[i][j+1])/2:right;
    const note=put(g,'g',{'data-tab-pick':j,'data-pick-time':event.t});
    put(note,'rect',{x:left,y:1,width:Math.max(1,last-left),height:76,fill:'transparent'});
    if(grip)for(const [k,{line,fret}] of grip.entries()){
     const el=put(note,'text',{x,y:y0+line*step+3.5,'text-anchor':'middle',class:'tab-frets','data-string':line+1,'data-frets':fret,'data-guitar-midi':frets.open[line]+fret+tab.capo},event.held?'('+fret+')':String(fret));
     tagSlide(el,event,event.p[k]);
    }
    else put(note,'text',{x,y:y0+3,'text-anchor':'middle',class:'tab-frets','data-outside':midis.join(' ')},'!');
    put(note,'title',{},head.getAttribute('aria-label')+' · '+(grip?grip.map(p=>'string '+(p.line+1)+', fret '+p.fret).join('; ')||'rest':'Outside the range at this capo')+(b.review?' · '+b.review:''));
    note.onclick=e=>{e.stopPropagation();seek(j?event.t:b.at);};
   }
   g.onclick=()=>seek(b.at);return g;
  }
  const pitchset=b.pitches.map(p=>p-12-shift+tab.shift),{lines,outside}=frets.pool(pitchset,tab.capo);
  const tip=[label(head.closest('[data-guitar]').dataset.guitar)+', measure '+b.number,
   'Frets used in this bar (not a picking order or a simultaneous grip).',
   b.held?'Hold from the previous bar.':b.tentative?'Uncertain transcription.':'',
   outside.length?'Outside the guitar range at this capo: '+outside.map(p=>pitch(p+tab.capo)).join(', ')+'.':''].filter(Boolean).join(' ');
  put(g,'title',{},tip);
  const strings=['1','2','3','4','5','6'],desc=[];
  const anchor=anchors[i][0];
  for(const [line,values] of lines.entries())if(values.length){
   const text=values.join(','),shown=b.held?'('+text+')':text,w=shown.length*7.8;
   const x=Math.max(start+2+w/2,Math.min(right-2-w/2,anchor));
   const txt=put(g,'text',{x,y:y0+line*step+3.5,class:'tab-frets','text-anchor':'middle','data-string':strings[line],'data-frets':values.join(' ')});
   if(b.held)txt.append('(');
   values.forEach((v,j)=>{if(j)txt.append(',');put(txt,'tspan',{'data-guitar-midi':frets.open[line]+v+tab.capo},String(v));});
   if(b.held)txt.append(')');
   desc.push('string '+strings[line]+': '+text);
  }
  if(outside.length)put(g,'text',{x:right-4,y:8,'text-anchor':'end',class:'tab-frets','data-outside':outside.join(' ')},'!');
  head.setAttribute('aria-description',[...desc,tip].join('; '));
  g.onclick=()=>seek(b.at);
  return g;
 });
 return cells;
}
// Horizontal position chooses the attack; within a chord, the nearest head or fret wins.
function previewRows(surface,box){
 const rows=new Map(),attacks=new Map();
 const line=g=>g?.getAttribute('class')?.match(/\babcjs-l\d+\b/)?.[0]||'tab';
 const center=el=>{const r=el.getBoundingClientRect();return {x:r.left+r.width/2-box.left,y:r.top+r.height/2-box.top};};
 for(const bar of surface.querySelectorAll('g.abcjs-bar')){
  const k=line(bar);
  if(!rows.has(k))rows.set(k,{y:center(bar.querySelector('path')||bar).y,attacks:[]});
 }
 for(const el of surface.querySelectorAll('[data-guitar-midi]')){
  const group=el.closest('[data-pick-time]'),k=line(group),p={...center(el),el};
  if(!rows.has(k))rows.set(k,{y:surface.classList.contains('guitar-tab-lane')?box.height/2:p.y,attacks:[]});
  if(!attacks.has(group)){
   const attack={notes:[]};attacks.set(group,attack);rows.get(k).attacks.push(attack);
  }
  attacks.get(group).notes.push(p);
 }
 for(const a of attacks.values()){
  const xs=a.notes.map(n=>n.x);a.x=(Math.min(...xs)+Math.max(...xs))/2;
 }
 return {width:box.width,height:box.height,rows:[...rows.values()]};
}
function bindPreview(body,preview,seek){
 const geometry=new WeakMap(),closestBy=notes.closest;
 function nearest(target,x,y,sweeping=false){
  if(!target||!body.contains(target))return null;
  const exact=target.closest('[data-guitar-midi]');if(exact)return exact;
  if(!sweeping&&target.closest('.abcjs-rest,[data-repeat-of],[data-rest-count],[data-outside]'))return null;
  const s=target.closest('.guitar-system svg');if(!s)return null;
  const r=s.getBoundingClientRect();let index=geometry.get(s);
  if(!index||index.width!==r.width||index.height!==r.height){index=previewRows(s,r);geometry.set(s,index);}
  x-=r.left;y-=r.top;
  const row=closestBy(index.rows,a=>Math.abs(a.y-y));
  const a=row&&closestBy(row.attacks,a=>Math.abs(a.x-x));
  return a&&closestBy(a.notes,n=>(n.x-x)**2+(n.y-y)**2).el;
 }
 return notes.bind(body,{hit:nearest,preview,selector:'[data-guitar-midi]',midi:el=>Number(el.dataset.guitarMidi),
  tap:el=>seek(Number(el.closest('[data-pick-time]').dataset.pickTime))});
}
function render(body,book,side,engine,shift,width,seek,tab=null,audioShift=0,compact=true){
 if(!book.picking||book.picking.source!==book.source||book.picking.bars.length!==book.bars.length)throw Error('Left guitar transcription does not match this recording.');
 const targets=new Map(),steps=new Map();
 const {key,sections}=part(book.bars,side,shift,book.picking,compact),group=document.createElement('section');
 group.dataset.guitar=side;group.setAttribute('aria-label',label(side));
 body.replaceChildren(group);
 for(const sec of sections){
   const heading=document.createElement('h3'),last=sec.bars.at(-1);
   heading.textContent=side==='left'?({'Guitar intro':'Guitar intro · freely',Return:'Return · electric guitar',Outro:'Outro · tenths'}[sec.label]||sec.label):sec.label;
   const range=document.createElement('small');
   range.textContent=sec.bars[0].number+'–'+(last.number+(last.restCount||1)-1);heading.append(range);
   group.append(heading);
   for(let i=0;i<sec.bars.length;){
    const music=document.createElement('div');music.className='guitar-system';group.append(music);
    let bars=sec.bars.slice(i),edges=engraveSystem(music,bars,key,engine,compact);
    const overflow=edges.findIndex(x=>x>width),count=overflow<0?bars.length:Math.max(1,overflow);
    if(count<bars.length){bars=bars.slice(0,count);edges=engraveSystem(music,bars,key,engine,compact);}
    while(bars.length>1&&edges.at(-1)>width){bars=bars.slice(0,-1);edges=engraveSystem(music,bars,key,engine,compact);}
    const paper=music.querySelector('svg'),w=edges.at(-1),h=paper.height.baseVal.value;
    paper.setAttribute('viewBox','0 0 '+w+' '+h);paper.setAttribute('width',w);music.style.width=w+'px';
    const heads=marks(music,bars,side,seek,audioShift-shift-12);
    const cells=tab&&!bars[0].restCount?tabLane(music,bars,heads,shift,tab,seek):[];
    for(const [k,row] of heads.entries()){
     const b=bars[k],g=row[0];
     for(let j=0;j<(b.restCount||1);j++)targets.set(b.number+j,cells[k]?[g,cells[k]]:[g]);
     if(b.events){
      const positions=cells[k]?[...cells[k].querySelectorAll('[data-tab-pick]')]:[];
      steps.set(b.number,row.map((g,j)=>({at:Number(g.dataset.pickTime),nodes:positions[j]?[g,positions[j]]:[g]})));
     }
    }
    i+=bars.length;
   }
 }
 drawSlides(group);
 let current=null,pick=null;
 return time=>{
  const next=book.bars.findLast(b=>b.start<=time)?.number;
  if(next!==current){
   for(const g of targets.get(current)||[])delete g.dataset.current;
   for(const g of targets.get(next)||[])g.dataset.current='';
   current=next;
  }
  const events=steps.get(next),active=events?.findLast(e=>e.at<=time)||events?.[0];
  if(pick!==active){for(const g of pick?.nodes||[])delete g.dataset.activePick;for(const g of active?.nodes||[])g.dataset.activePick='';pick=active;}
  return active?.nodes[0]||targets.get(next)?.[0];
 };
}
return {part,score,render,bindPreview};
});
