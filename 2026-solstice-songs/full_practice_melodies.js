/* Both singer views consume the same beat positions and lyric offsets. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MeleteSingerMelodies=api;})(globalThis,function(){
'use strict';
const Q=24,NS='http://www.w3.org/2000/svg',mod=(a,b)=>(a%b+b)%b;
const pcs={C:0,D:2,E:4,F:5,G:7,A:9,B:11},keys=['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'],minor=['Cm','C#m','Dm','Ebm','Em','Fm','F#m','Gm','G#m','Am','Bbm','Bm'];
function shiftedKey(k,shift){if(!shift)return k;const pc=pcs[k[0]]+(k.includes('#')?1:k.includes('b')?-1:0);return (k.endsWith('m')?minor:keys)[mod(pc+shift,12)];}
function spelling(key){
 const sf={Cb:-7,Gb:-6,Db:-5,Ab:-4,Eb:-3,Bb:-2,F:-1,C:0,G:1,D:2,A:3,E:4,B:5,'F#':6,'C#':7,Abm:-7,Ebm:-6,Bbm:-5,Fm:-4,Cm:-3,Gm:-2,Dm:-1,Am:0,Em:1,Bm:2,'F#m':3,'C#m':4,'G#m':5,'D#m':6,'A#m':7}[key]||0;
 const defaults={};for(const s of (sf>0?'FCGDAEB':'BEADGCF').slice(0,Math.abs(sf)))defaults[s]=Math.sign(sf);
 const state=new Map();
 return {reset(){state.clear();},note(p){
  const pc=mod(p,12),candidates=[];
  for(const [name,n] of Object.entries(pcs))for(const alt of [-1,0,1])if(mod(n+alt,12)===pc){
   const octave=Math.floor((p-n-alt)/12)-1,base=defaults[name]||0;
   candidates.push({name,alt,octave,base,cost:alt===base?0:2+Math.abs(alt)+(alt*(sf<0?-1:1)<0?.1:0)});
  }
  const {name,alt,octave,base}=candidates.sort((a,b)=>a.cost-b.cost)[0],id=name+octave;
  const acc=(state.get(id)??base)===alt?'':alt>0?'^':alt<0?'_':'=';state.set(id,alt);
  return acc+(octave>=5?name.toLowerCase()+"'".repeat(octave-5):name+','.repeat(4-octave));
 }};
}
function rowsFor(p,book,entry){
 const seen=new Map(),out=[];
 for(const r of p.rows){
  const get=(s,l)=>book.edits?.[s+':'+l]??entry?.sections?.[s]?.lines?.[l];
  const text=r.text??(r.parts?r.parts.map(([s,l])=>get(s,l)??'').join(' '):get(r.s,r.l));
  if(text==null)throw Error('Lyrics do not match this edition.');
  const k=text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  if(seen.has(k)){seen.get(k).times.push(r.at);continue;}
  const chunks=new Map();
  for(const [t,a,b] of r.u){
   const word=text.slice(a,b);if(!word)continue;
   const prev=chunks.get(t);
   chunks.set(t,{s:prev?prev.s+(a>prev.end?' ':'')+word:word,end:b,hyphen:/[\p{L}\p{N}]/u.test(text[b]||' ')&&/[\p{L}\p{N}]/u.test(word.at(-1))});
  }
  const label=entry?.sections?.[r.s]?.label||'',num=label.match(/\d+/)?.[0]||String(out.length+1);
  const row={text,chunks,num,at:r.at,times:[r.at]};out.push(row);seen.set(k,row);
 }
 return out;
}
function atMeter(p,t){let result=p.bars[0]||[0,4,4,0];for(const b of p.bars){if(b[0]>t)break;result=b;}return result;}
function sliceNotes(ns,a,b){
 return ns.filter(([t,d])=>t<b&&t+d>a).map(([t,d,p])=>[Math.max(a,t),Math.min(t+d,b)-Math.max(a,t),p,t<a,t+d>b]);
}
function stops(p,h,rows,a,b){
 const ticks=new Set([a,b,...p.bars.map(x=>x[0])]);
 for(const [t,d] of [...p.n,...h]){ticks.add(t);ticks.add(t+d);}
 return [...ticks].filter(x=>x>=a&&x<=b).sort((x,y)=>x-y);
}
function layout(p,h,rows,a,b){
 const ticks=stops(p,h,rows,a,b),x=new Map([[a,12]]),last=rows.map(()=>null);
 for(const [i,t] of ticks.entries()){
  let v=i?x.get(ticks[i-1])+Math.max(4,Math.min(36,(t-ticks[i-1])*1.6)):12;
  for(let j=0;j<rows.length;j++){
   const s=rows[j].chunks.get(t)?.s;
   if(s&&last[j])v=Math.max(v,last[j][0]+last[j][1]+5);
  }
  for(let j=0;j<rows.length;j++){
   const s=rows[j].chunks.get(t)?.s;
   if(s)last[j]=[v,(Array.from(s).length+(t===0&&rows.length>1?3:0))*7.8];
  }
  x.set(t,v);
 }
 const width=Math.ceil(Math.max(x.get(b)+6,...last.filter(Boolean).map(([v,w])=>v+w+6)));
 return {width,x};
}
function systems(p,rows,h,width){
 const cuts=[...new Set([0,...p.n.map(n=>n[0]),...p.bars.map(b=>b[0]),p.len])].sort((a,b)=>a-b);
 const bars=new Set(p.bars.map(b=>b[0])),out=[];
 for(let a=0;a<p.len;){
  let best=cuts.find(x=>x>a)??p.len,bar=0;
  for(const b of cuts){if(b<=a)continue;
   const w=layout(p,h,rows,a,b).width+64;
   if(w>width&&b>best)break;
   best=b;if(bars.has(b)&&w>width*.46)bar=b;
  }
  const end=best===p.len?best:(bar||best);out.push([a,end]);a=end;
 }
 return out;
}
function abcDuration(d){
 // Unit eighth note. Durations are ordinarily binary; retain exact triplet subdivisions.
 if(d===12)return '';if(d%12===0)return String(d/12);
 const gcd=(a,b)=>b?gcd(b,a%b):a,g=gcd(d,12);return (d/g===1?'':String(d/g))+'/'+12/g;
}
function voice(p,ns,a,b,key,transpose,tenor,ghost=false){
 const events=sliceNotes(ns,a,b),spell=spelling(key),syll=[],tokens=[],pitches=[];
 const slurs=ghost?[]:(p.slurs||[]).filter(([s,e])=>s>=a&&e<b);
 let t=a,index=0,lastmeter=atMeter(p,a),prevBeam=false;
 const split=[...new Set([a,b,...p.bars.map(x=>x[0]).filter(x=>x>a&&x<b)])].sort((x,y)=>x-y);
 while(t<b){
  const bar=p.bars.find(x=>x[0]===t),m=atMeter(p,t);
  if(t>a&&bar){tokens.push('|');spell.reset();if(m[1]!==lastmeter[1]||m[2]!==lastmeter[2])tokens.push('[M:'+m[1]+'/'+m[2]+']');prevBeam=false;}
  lastmeter=m;
  while(index<events.length&&events[index][0]+events[index][1]<=t)index++;
  const e=events[index],sounds=e&&e[0]<=t,until=sounds?e[0]+e[1]:Math.min(b,e?.[0]??b);
  const limit=Math.min(until,split.find(x=>x>t)??b);
  const beat=(m[2]===8&&m[1]%3===0?3:1)*4*Q/m[2],phase=mod(t-m[0]+m[3],beat);
  let max=limit-t;
  if(phase&&max>beat-phase)max=beat-phase;
  const d=[144,96,72,48,36,24,18,12,9,6,3].find(x=>x<=max)??max;
  const tie=sounds&&(t+d<until||(t+d===b&&e[4]));
  if(!prevBeam||!phase||d>=Q)tokens.push(' ');
  const open=sounds&&e[0]===t?'('.repeat(slurs.filter(([s])=>s===t).length):'';
  const close=sounds&&t+d===until?')'.repeat(slurs.filter(([,z])=>z===e[0]).length):'';
  tokens.push(open+(sounds?spell.note(e[2]+transpose+(tenor?12:0)):(ghost?'x':'z'))+abcDuration(d)+close+(tie?'-':''));
  if(sounds){syll.push(e[0]===t&&!e[3]?t:null);pitches.push(e[2]+transpose);}
  t+=d;prevBeam=sounds&&d<Q;
 }
 return {line:tokens.join('')+' |',syll,pitches};
}
function abc(p,rows,h,a,b,key,shift,register){
 const tenor=register??(p.n.length&&p.n.reduce((s,v)=>s+v[2]*v[1],0)/p.n.reduce((s,v)=>s+v[1],0)+shift<59);
 const m=atMeter(p,a),clef=tenor?'treble-8':'treble',v=voice(p,p.n,a,b,key,shift,tenor),hdr=['X:1','M:'+m[1]+'/'+m[2],'L:1/8'];
 if(h.length)hdr.push('%%score (L H)');
 hdr.push('K:'+key+' clef='+clef,'V:L clef='+clef,v.line);
 for(const row of rows){
  const text=v.syll.map(t=>{
   const word=t===null?null:row.chunks.get(t);if(!word)return rows.length>1?'~':'*';
   return (rows.length>1&&t===0?row.num+'.~':'')+word.s.replace(/[-_|*~\\]/g,s=>'\\'+s).replace(/\s+/g,'~')+(word.hyphen?'-':'~');
  }).join(' ');
  hdr.push('w: '+text);
 }
 if(h.length)hdr.push('V:H clef='+clef,voice(p,h,a,b,key,shift,tenor,true).line);
 return hdr.join('\n');
}
function node(tag,text,cls){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
function svg(tag,attrs,text){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!=null)n.textContent=text;return n;}
function pitchbar(p,rows,h,a,b,w,shift){
 const {width,x}=layout(p,h,rows,a,b),lead=sliceNotes(p.n,a,b),optional=sliceNotes(h,a,b);
 const pitches=[...lead,...optional].map(n=>n[2]+shift),lo=pitches.length?Math.min(...pitches):60,hi=pitches.length?Math.max(...pitches):lo;
 const step=Math.min(8,Math.max(3.5,90/Math.max(1,hi-lo))),top=8,bottom=top+(hi-lo+1)*step;
 const W=Math.max(width+23,w),scale=(W-35)/Math.max(1,width-12),xx=t=>28+(x.get(t)-6)*scale;
 const out=svg('svg',{viewBox:'0 0 '+W+' '+(bottom+rows.length*18+12),role:'img','aria-label':'Pitchbar: '+rows.map(r=>r.text).join('; '),class:'singer-pitch-svg'});
 for(let pitch=lo;pitch<=hi;pitch++)if(mod(pitch,12)===0||pitch===lo||pitch===hi)out.append(svg('line',{x1:0,x2:W,y1:top+(hi-pitch+.5)*step,y2:top+(hi-pitch+.5)*step,class:'melody-rule'}));
 for(const pitch of (hi-lo>2?[hi,lo]:[lo]))out.append(svg('text',{x:1,y:top+(hi-pitch+.8)*step,class:'melody-pitch-name'},keys[mod(pitch,12)]+(Math.floor(pitch/12)-1)));
 for(const [t] of p.bars)if(t>=a&&t<b)out.append(svg('line',{x1:xx(t),x2:xx(t),y1:2,y2:bottom,class:'melody-rule'}));
 for(const [ns,cls] of [[optional,'singer-harmony'],[lead,'singer-lead']])for(const [t,d,pitch] of ns)out.append(svg('rect',{x:xx(t),y:top+(hi-pitch-shift)*step,width:Math.max(1,xx(t+d)-xx(t)-1),height:Math.max(2,step-1),class:cls,'data-midi':pitch+shift}));
 rows.forEach((r,j)=>{for(const [t,chunk] of r.chunks)if(t>=a&&t<b)out.append(svg('text',{x:xx(t),y:bottom+16+j*18,class:'melody-syllable','data-verse':j,...(r.at!=null?{'data-lyric-at':r.at}:{})},(rows.length>1&&t===0?r.num+'. ':'')+chunk.s+(chunk.hyphen?'-':'')));});
 return out;
}
let engraving;
function engraver(){
 if(globalThis.ABCJS)return Promise.resolve(globalThis.ABCJS);
 return engraving??=new Promise((ok,no)=>{const s=document.createElement('script');s.src='vendor/abcjs/abcjs-basic-min.js';s.onload=()=>ok(globalThis.ABCJS);s.onerror=()=>{engraving=null;s.remove();no(Error('Could not load the music engraver.'));};document.head.append(s);});
}
function bind({body,mode,harmony,part,prefs,save,lyrics,shift,jump,preview}){
 let book,entry,key,gen=0,epoch=0,lastWidth=-1,lastShift,active,raf,clockRows=[],latest,song;
 const books=new Map();
 let press,holdTimer,held=false,suppressUntil=0;
 function release(){
  clearTimeout(holdTimer);if(held){preview(null);suppressUntil=performance.now()+400;}
  press?.el.classList.remove('singer-probing');
  held=false;press=null;
 }
 body.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;const hit=e.target.closest('[data-midi]');if(!hit)return;
  release();press={x:e.clientX,y:e.clientY,el:hit};holdTimer=setTimeout(()=>{held=true;hit.classList.add('singer-probing');preview(+hit.dataset.midi);},250);
 });
 body.addEventListener('pointermove',e=>{if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)release();});
 for(const ev of ['pointerup','pointercancel','blur'])window.addEventListener(ev,release);
 body.addEventListener('click',e=>{if(performance.now()<suppressUntil){e.preventDefault();e.stopPropagation();}},true);
 function controls(){
  const keys=[...new Set(book?.sections.flatMap(s=>s.phrases.flatMap(p=>Object.keys(p.h)))||[])];
  const has=keys.length>0,on=has&&prefs.melodyHarmony===true;
  mode.setAttribute('aria-pressed',String(!!prefs.melodyPitchbar));harmony.hidden=!has;harmony.setAttribute('aria-pressed',String(on));
  const old=prefs.melodyParts?.[book?.id];
  part.replaceChildren(...keys.map(k=>new Option(k,k)));part.value=keys.includes(old)?old:keys.find(k=>/Band harmony|Recording harmony|Alto/.test(k))||keys[0]||'';
  part.hidden=!on||keys.length<=1;
 }
 mode.onclick=()=>{prefs.melodyPitchbar=!prefs.melodyPitchbar;save();draw();};
 harmony.onclick=()=>{prefs.melodyHarmony=!prefs.melodyHarmony;save();draw();};
 part.onchange=()=>{prefs.melodyParts={...prefs.melodyParts,[book.id]:part.value};save();draw();};
 function clear(){release();++gen;++epoch;book=entry=key=active=null;clockRows=[];latest=0;body.replaceChildren();delete body.dataset.ready;}
 async function show(s){
  song=s;const ref=s.pitchCue?'choir':s.referenceId||'playlist',id=s.id+'/'+ref;
  if(book&&key===id){if(lastShift!==shift()||lastWidth!==body.clientWidth||!body.dataset.ready)await draw();return;}
  const token=++gen;++epoch;book=entry=active=null;clockRows=[];key=id;delete body.dataset.ready;body.textContent='Loading melody…';body.setAttribute('aria-busy','true');
  try{
   if(!books.has(id))books.set(id,fetch('singer-melodies/'+id+'.json').then(r=>{if(!r.ok)throw Error('Melody edition unavailable.');return r.json();}).catch(e=>{books.delete(id);throw e;}));
   const [b,l]=await Promise.all([books.get(id),s.pitchCue?null:lyrics(s)]);
   if(gen!==token)return;
   if(b.version!==1||b.id!==s.id||b.ref!==ref||(!s.pitchCue&&(b.vocal!==s.tracks.find(t=>t.id==='vocals')?.playback?.sha256||l.timing.vocalSha256!==b.vocal)))throw Error('This edition does not match the recording.');
   book=b;entry=l;await draw();
  }catch(e){if(gen===token){body.textContent=e.message;body.removeAttribute('aria-busy');}}
 }
 async function draw(){
  if(!book||body.hidden||!body.clientWidth)return;
  const run=++epoch,b=book;delete body.dataset.ready;controls();const pitch=!!prefs.melodyPitchbar;
  const px=body.clientWidth,trans=shift(),k=shiftedKey(b.key,trans);lastWidth=px;lastShift=trans;
  let eng;
  try{if(!pitch)eng=await engraver();}catch(e){if(run===epoch){body.textContent=e.message;body.removeAttribute('aria-busy');}return;}
  if(run!==epoch||book!==b||body.hidden)return;
  const frag=document.createDocumentFragment(),timed=[],cells=[];active=null;
  const all=b.sections.flatMap(s=>s.phrases.flatMap(p=>p.n)),register=b.ref==='choir'?undefined:all.reduce((s,v)=>s+v[2]*v[1],0)/all.reduce((s,v)=>s+v[1],0)+trans<59;
  for(const sec of b.sections){
   const block=node('section',null,'melody-section'),heading=node('h3',sec.label);
   const numbered=sec.passes?.map(x=>x.match(/\d+$/)?.[0]).filter(Boolean);
   if(numbered?.length>1)heading.append(node('small',numbered.join(', ')));
   const allDraft=sec.phrases.every(p=>p.src.includes('draft'));
   if(allDraft)heading.append(node('small','Vocal-stem draft'));
   const grid=node('div',null,'melody-phrases');block.append(heading,grid);frag.append(block);
   for(const p of sec.phrases){
    const rows=rowsFor(p,b,entry),cell=node('div',null,'melody-phrase');
    cell.title=[p.src,p.check].filter(Boolean).join(' · ');cell.dataset.source=p.src;
    if(p.mark)cell.append(node('small',p.mark,'melody-mark'));
    if(p.check)cell.append(node('small',p.check,'melody-mark'));
    if(!allDraft&&p.src.includes('draft'))cell.append(node('small','Vocal-stem draft','melody-mark'));
    grid.append(cell);
    for(const r of p.rows)if(Number.isFinite(r.at))timed.push({t:r.at,end:r.to,el:cell,verse:rows.findIndex(x=>x.times.includes(r.at))});
    if(!p.n.length&&!Object.keys(p.h).length){cell.append(node('small',p.src,'melody-mark'),...rows.map(r=>node('p',r.text)));continue;}
    const primary=rows.find(r=>Number.isFinite(r.at));
    if(primary){cell.tabIndex=0;cell.setAttribute('role','button');cell.setAttribute('aria-label','Seek to '+primary.text);cell.onclick=e=>jump(Number(e.target.closest('[data-lyric-at]')?.dataset.lyricAt??primary.at));cell.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();jump(primary.at);}};}
    cells.push({cell,p,rows,h:prefs.melodyHarmony?p.h[part.value]||[]:[]});
   }
  }
  body.replaceChildren(frag);clockRows=timed.sort((x,y)=>x.t-y.t);
  for(const {cell,p,rows,h} of cells){
   const w=Math.max(120,cell.clientWidth-2);
   for(const [a,z] of systems(p,rows,h,w)){
    if(pitch)cell.append(pitchbar(p,rows,h,a,z,w,trans));
    else{
     const line=node('div',null,'singer-system');cell.append(line);
     eng.renderAbc(line,abc(p,rows,h,a,z,k,trans,register),{staffwidth:w-6,add_classes:true,paddingtop:1,paddingbottom:2,paddingleft:2,paddingright:2,
      responsive:'resize',foregroundColor:'currentColor',selectionColor:'currentColor',format:{vocalfont:'Arial 12',gchordfont:'Arial 12',musicspace:2,staffsep:20,stretchlast:.78}});
     for(const lyric of line.querySelectorAll('text.abcjs-lyric')){
      const spans=Array.from(lyric.querySelectorAll('tspan'));
      (spans.length?spans:[lyric]).forEach((s,j)=>{if(rows[j]){s.dataset.verse=j;if(rows[j].at!=null)s.dataset.lyricAt=rows[j].at;}});
     }
     for(const [i,notes] of [p.n,h].entries()){
      if(!notes.length)continue;
      const midi=voice(p,notes,a,z,k,trans,false,i===1).pitches;
      const glyphs=line.querySelectorAll('.abcjs-note.abcjs-v'+i);
      if(midi.length===glyphs.length)glyphs.forEach((n,j)=>{n.dataset.midi=midi[j];});
     }
    }
   }
  }
  body.dataset.ready=key;body.dataset.mode=pitch?'pitchbar':'staff';body.setAttribute('aria-label',song.title+' singalong melodies, '+k);
  body.removeAttribute('aria-busy');mark(latest||0,false);
 }
 function mark(t,playing){
  latest=t;if(!clockRows.length)return;
  let lo=0,hi=clockRows.length;while(lo<hi){const m=(lo+hi)>>1;if(clockRows[m].t<=t)lo=m+1;else hi=m;}
  const row=clockRows[lo-1],next=row&&(!row.end||t<row.end)?row:null;
  if(next===active)return;
  if(active){active.el.classList.remove('is-sounding');active.el.querySelectorAll('.sounding-verse').forEach(el=>el.classList.remove('sounding-verse'));}
  active=next;
  if(active){active.el.classList.add('is-sounding');active.el.querySelectorAll('[data-verse="'+active.verse+'"]').forEach(el=>el.classList.add('sounding-verse'));if(playing&&body.scrollHeight>body.clientHeight+10){
   const r=active.el.getBoundingClientRect(),v=body.getBoundingClientRect();
   if(r.bottom<=v.top||r.top>=v.bottom)body.scrollTop+=r.top-v.top;
  }}
 }
 new ResizeObserver(()=>{if(body.clientWidth&&lastWidth!==body.clientWidth&&!body.hidden){cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>void draw());}}).observe(body);
 return {show,clear,mark,transpose:()=>{if(shift()!==lastShift)void draw();}};
}
return {bind,rowsFor,abc,systems,layout,pitchbar,shiftedKey};
});
