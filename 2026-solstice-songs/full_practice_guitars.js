/* Left: the performed picking line. Right: measured pitch collections, not simultaneous grips. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./full_practice_melodies.js'),require('./full_practice_guitar_frets.js'));
 else root.MeleteGuitarParts=factory(root.MeleteSingerMelodies,root.MeleteGuitarFrets);
})(globalThis,function(notation,frets){
'use strict';
const {shiftedKey,spelling}=notation;
const ns='http://www.w3.org/2000/svg',label=s=>s==='left'?'Guitar 1':'Guitar 2';
const pitch=n=>['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][n%12]+(Math.floor(n/12)-1);
const printedEvents=b=>b.repeatOf?[{pitches:[],t:b.at}]:b.events||[{pitches:b.pitches,d:12,t:b.at,tie:b.tie,held:b.held}];
function part(rows,side,shift,picking){
 const sections=[],key=shiftedKey('Eb',shift);
 for(const row of rows){
  if(sections.at(-1)?.label!==row.section)sections.push({label:row.section,bars:[]});
  if(side==='right'&&(row.section==='Guitar intro'||row.section==='Outro')){
   const bars=sections.at(-1).bars;
   if(!bars.length)bars.push({number:row.number,at:row.start,restCount:0,pitches:[],meter:picking.bars[row.number-1].meter});
   bars[0].restCount++;continue;
  }
  if(picking&&side==='left'){
   const bar=picking.bars[row.number-1];
   if(bar?.number!==row.number||bar.start!==row.start||bar.end!==row.end)throw Error('Left guitar and recording barlines do not match.');
   const events=bar.notes.map(e=>({...e,pitches:e.p.map(n=>n+shift+12),chord:e.shapeChord&&shiftedKey(e.shapeChord,3+shift)}));
   sections.at(-1).bars.push({number:row.number,at:row.start,meter:bar.meter,tempo:bar.tempo,events,review:bar.review,held:events.length===1&&events[0].held,repeatOf:bar.repeatOf});
   continue;
  }
  const possible=row[side+'Possible'],tentative=!row[side].length&&possible.length>0;
  const pitches=(tentative?possible:row[side]).map(p=>p+shift+12);
  sections.at(-1).bars.push({number:row.number,at:row.start,section:row.section,pitches,tentative,possible:possible.map(p=>p+shift+12)});
 }
 return {key,sections};
}
function score(section,key,width){
 const bars=section.bars,capacity=Math.max(1,Math.floor((width-48)/(bars[0].events?125:65)));
 const perLine=Math.ceil(bars.length/Math.ceil(bars.length/capacity));
 const spell=spelling(key),lines=['X:1','M:'+(bars[0].meter||'6/8'),'L:1/16','%%barnumbers 1','%%setbarnb '+bars[0].number,'K:'+key+' clef=treble-8'];
 const chunks=[];
 for(const [i,b] of bars.entries()){
  spell.reset();let used=0,bar='';
  if(b.restCount)bar='Z'+b.restCount;
  else if(b.repeatOf)bar='Z'; // A centered full-bar rest reserves one engraver slot for the simile.
  else for(const event of printedEvents(b)){
   const notes=event.pitches.map(spell.note),head=notes.length>1?'['+notes.join('')+']':notes[0]||'z';
   if(used&&used%(b.meter==='4/4'?4:6)===0)bar+=' ';
   bar+=(event.chord?'"'+event.chord+'"':'')+(event.estimate?'"^?"':'')+head+(event.d===1?'':event.d)+(event.tie?'-':'');used+=event.d;
  }
  if(b.tempo)bar='[Q:'+(b.meter==='6/8'?'3/8':'1/4')+'='+b.tempo+']'+bar;
  const last=b.number+(b.restCount||1)-1===105;
  chunks.push((b.tentative?'"^?"':'')+(b.number===105?'!fermata!':'')+bar+(last?' |]':' |'));
  if(chunks.length===perLine||i===bars.length-1){lines.push(chunks.join(' '));chunks.length=0;}
 }
 return lines.join('\n');
}
function marks(host,bars,side,seek){
 const heads=[...host.querySelectorAll('g.abcjs-note,g.abcjs-rest')],ends=[...host.querySelectorAll('g.abcjs-bar')].map(g=>(g.querySelector('path')||g).getBBox());
 if(heads.length!==bars.reduce((l,b)=>l+printedEvents(b).length,0)||ends.length!==bars.length)throw Error('Engraved guitar attacks do not match the recording.');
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
    g.replaceChildren(simile(center,bar.y+bar.height/2));g.dataset.repeatOf=b.repeatOf;
   }
   g.prepend(svg('rect',{x,y,width:Math.max(1,right-x),height:Math.max(r.y+r.height,bar.y+bar.height)-y+3,fill:'transparent','pointer-events':'all'}));
   const name=label(side)+', measure '+b.number+(b.restCount?', rest '+b.restCount+' bars':b.repeatOf?', repeat measure '+b.repeatOf:j?', note '+(j+1):'')+(e.held?', tied continuation':b.tentative||e.estimate?', uncertain transcription':'');
   const title=svg('title',{});title.textContent=name+(b.review?' · '+b.review:'')+(!b.held&&!b.tentative&&b.possible?.length?'. Possible additional notes: '+b.possible.map(pitch).join(', '):'');g.prepend(title);
   if(!j)g.dataset.measure=b.number;
   if(b.restCount)g.dataset.restCount=b.restCount;
   if(b.events){g.dataset.pick=j;g.dataset.pickBar=b.number;g.dataset.pickTime=e.t;}
   g.dataset.writtenPitches=e.pitches.join(' ');if(e.held)g.dataset.held='';if(b.tentative)g.dataset.tentative='';
   g.setAttribute('role','button');g.setAttribute('aria-label',name);g.setAttribute('tabindex',j?'-1':'0');
   const jump=()=>seek(!j?b.at:e.t);g.onclick=jump;g.onkeydown=key=>{if(key.key==='Enter'||key.key===' '){key.preventDefault();key.stopPropagation();jump();}};
  });
  return row;
 });
}
function svg(tag,attrs){
 const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;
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
  const g=put(lane,'g',{'data-tab-measure':b.number});
  if(b.held)g.dataset.held='';if(b.tentative)g.dataset.tentative='';
  put(g,'rect',{x:start,y:1,width:Math.max(1,right-start),height:76,fill:'transparent'});
  put(g,'line',{x1:right,x2:right,y1:y0,y2:y0+5*step});
  if(b.repeatOf){
   g.dataset.repeatOf=b.repeatOf;g.append(simile((start+right)/2,y0+2.5*step));put(g,'title',{},head.getAttribute('aria-label'));
   g.onclick=()=>seek(b.at);return g;
  }
  if(b.events){
   for(const [j,event] of b.events.entries()){
    const midis=event.pitches.map(p=>p-12-shift+tab.shift),grip=frets.grip(midis,tab.capo);
    const x=anchors[i][j],left=j?(anchors[i][j-1]+x)/2:start,last=j+1<anchors[i].length?(x+anchors[i][j+1])/2:right;
    const note=put(g,'g',{'data-tab-pick':j,'data-pick-time':event.t});
    put(note,'rect',{x:left,y:1,width:Math.max(1,last-left),height:76,fill:'transparent'});
    if(grip)for(const {line,fret} of grip)put(note,'text',{x,y:y0+line*step+3.5,'text-anchor':'middle',class:'tab-frets','data-string':line+1,'data-frets':fret},event.held?'('+fret+')':String(fret));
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
   put(g,'text',{x,y:y0+line*step+3.5,class:'tab-frets','text-anchor':'middle','data-string':strings[line],'data-frets':values.join(' ')},shown);
   desc.push('string '+strings[line]+': '+text);
  }
  if(outside.length)put(g,'text',{x:right-4,y:8,'text-anchor':'end',class:'tab-frets','data-outside':outside.join(' ')},'!');
  head.setAttribute('aria-description',[...desc,tip].join('; '));
  g.onclick=()=>seek(b.at);
  return g;
 });
 return cells;
}
function render(body,book,side,engine,shift,width,seek,tab=null){
 if(!book.picking||book.picking.source!==book.source||book.picking.bars.length!==book.bars.length)throw Error('Left guitar transcription does not match this recording.');
 const targets=new Map(),steps=new Map(),jobs=[];
 const {key,sections}=part(book.bars,side,shift,book.picking),group=document.createElement('section');
 group.dataset.guitar=side;group.setAttribute('aria-label',label(side));
 for(const sec of sections){
   const heading=document.createElement('h3'),last=sec.bars.at(-1);
   heading.textContent=side==='left'&&sec.label==='Guitar intro'?'Guitar intro · freely':side==='left'&&sec.label==='Outro'?'Outro · tenths':sec.label;
   const range=document.createElement('small');
   range.textContent=sec.bars[0].number+'–'+(last.number+(last.restCount||1)-1);heading.append(range);
   group.append(heading);
   const count=sec.bars.length,capacity=Math.max(1,Math.floor((width-62)/(side==='left'?135:85)));
   const size=tab?Math.ceil(count/Math.ceil(count/capacity)):count;
   for(let i=0;i<count;i+=size){
    const music=document.createElement('div');music.className='guitar-system';group.append(music);
    jobs.push({music,sec:{...sec,bars:sec.bars.slice(i,i+size)}});
   }
  }
 body.replaceChildren(group);
 for(const {music,sec} of jobs){
  const showFrets=tab&&!sec.bars[0].restCount;
  const staff=showFrets?document.createElement('div'):music;if(showFrets)music.append(staff);
  engine.renderAbc(staff,score(sec,key,width),{staffwidth:width-8,add_classes:true,responsive:'resize',
   paddingleft:3,paddingright:5,paddingtop:2,paddingbottom:2,foregroundColor:'currentColor',
   format:{measurefont:'Arial 10',musicspace:2,staffsep:16,stretchlast:1}});
  const heads=marks(music,sec.bars,side,seek);
  const cells=showFrets?tabLane(music,sec.bars,heads,shift,tab,seek):[];
  for(const [i,row] of heads.entries()){
   const g=row[0];
   const n=Number(g.dataset.measure);
   for(let j=0;j<(sec.bars[i].restCount||1);j++)targets.set(n+j,showFrets?[g,cells[i]]:[g]);
   if(side==='left'){
    const positions=tab?[...cells[i].querySelectorAll('[data-tab-pick]')]:[];
    steps.set(n,row.map((g,j)=>({at:Number(g.dataset.pickTime),nodes:positions[j]?[g,positions[j]]:[g]})));
   }
  }
 }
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
 };
}
return {part,score,render};
});
