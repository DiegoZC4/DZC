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
function rowsFor(p,book,entry,keepLyric=()=>true){
 const seen=new Map(),out=[];
 for(const r of p.rows){
  if(Number.isFinite(r.at)&&!keepLyric(r.at))continue;
  const get=(s,l)=>book.edits?.[s+':'+l]??entry?.sections?.[s]?.lines?.[l];
  const text=r.text??(r.parts?r.parts.map(([s,l])=>get(s,l)??'').join(' '):get(r.s,r.l));
  if(text==null)throw Error('Lyrics do not match this edition.');
  if(!text.trim())continue;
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
// Written extracts are clipped to the sung words. Reassemble consecutive lines
// of the same stanza on the original bar phases, keeping each line's own clock.
function writtenPhrases(section,book,entry,keepLyric=()=>true){
 const parts=[];
 let part;
 for(const p of section.phrases){
  if(p.unscored){parts.push(p);part=null;continue;}
  const lines=p.rows.filter(r=>!Number.isFinite(r.at)||keepLyric(r.at));
  if(!lines.length)continue;
  const group=JSON.stringify([p.key,lines.map(r=>r.s)]);
  if(!part||part.group!==group||p.mark||p.check){
   const [,num,den,phase]=p.bars[0],pickup=96*num/den-phase<=Q?phase:0;
   part={...p,group,pickup,len:0,bars:[],lineStarts:[0],n:[],h:{},slurs:[],eighthTriplets:[],glyphs:[],
    stanzas:lines.map(r=>({...r,text:'',u:[]})),rows:[]};
   parts.push(part);
  }
  const [,n,d,phase]=p.bars[0],last=part.bars.at(-1);
  const sameBar=last&&last[1]===n&&last[2]===d&&last[0]+phase>=part.len;
  const start=last?last[0]+(sameBar?0:96*last[1]/last[2]):0,offset=start+phase;
  if(last)part.lineStarts.push(offset);
  if(!sameBar)part.bars.push([start,n,d,0]);
  for(const [t,num,den] of p.bars.slice(1))part.bars.push([offset+t,num,den,0]);
  part.len=offset+p.len;
  const move=events=>events.map(([t,...rest])=>[t+offset,...rest]);
  part.n.push(...move(p.n));part.glyphs.push(...move(p.glyphs||[]));
  for(const [voice,notes] of Object.entries(p.h))(part.h[voice]??=[]).push(...move(notes));
  for(const [a,z] of p.slurs||[])part.slurs.push([a+offset,z+offset]);
  for(const t of p.eighthTriplets||[])part.eighthTriplets.push(t+offset);
  lines.forEach((r,j)=>{
   const row=part.stanzas[j],text=rowsFor({rows:[r]},book,entry)[0]?.text||'';
   if(row.text&&text)row.text+=' ';
   const i=row.text.length;
   for(const [t,a,z] of r.u)row.u.push([offset+t,i+a,i+z]);
   row.text+=text;
   if(Number.isFinite(r.at))part.rows.push({...r,pass:row.at,
    clock:move(r.clock||[[0,r.at],[p.len,r.to]])});
  });
 }
 for(const p of parts){
  if(p.unscored)continue;
  const [t,n,d]=p.bars.at(-1);
  p.len=t+96*n/d;
  p.under=rowsFor({rows:p.stanzas},book,entry);
  for(const row of p.under){
   const visits=p.rows.filter(r=>r.pass===row.at);
   for(const [tick,chunk] of row.chunks){
    const visit=visits.find(r=>r.clock[0][0]<=tick&&r.clock.at(-1)[0]>tick);
    if(visit)chunk.seek=visit.at;
   }
  }
 }
 return parts;
}
// Assemble the solo part on the recording's bar grid before making ANY screen-width decisions.
// A lyric break is only an underlay reference. It does not create a pickup, barline or system.
function soloSections(book,entry,pulse,keepLyric=()=>true,keepBar=()=>true){
 let total=0;
 const beats=new Map(pulse.times.map((v,i)=>[v,i]));
 const bars=[],bySource=new Map(),joins=[];
 pulse.meterReview.bars.forEach(({meter},i)=>{
  if(!keepBar(pulse.downbeats[i]))return;
  const [n,d]=meter.split('/').map(Number),t=total,beat=4*Q/d;total+=n*beat;
  if(bars.length&&bars.at(-1).source+1!==i)joins.push(bars.length);
  bySource.set(i,bars.length);bars.push({t,z:total,n,d,beat,bi:beats.get(pulse.downbeats[i]),source:i});
 });
 const notes=[],glyphs=[],slurs=[],eighthTriplets=[],chunks=new Map(),clock=new Map(),sections=new Map();
 let previousEnd=-1,lastLabel,lastKey;
 for(const sec of book.sections)for(const p of sec.phrases){
  const i=bySource.get(p.firstBar-1);
  if(i==null)throw Error('Instrumental cut overlaps a sung phrase.');
  const bar=bars[i],offset=bar.t+p.bars[0][3],end=offset+p.len;
  if(offset<previousEnd)throw Error('Overlapping solo melody');
  if(sec.label!==lastLabel||p.key!==lastKey){
   // The studio bridge and its refrain share a pickup measure. Print that bar only once.
   sections.set(i+(previousEnd>bar.t?1:0),{label:sec.label,key:p.key});lastLabel=sec.label;lastKey=p.key;
  }
  for(const [t,d,midi] of p.n)notes.push([offset+t,d,midi]);
  for(const [t,d,b] of p.glyphs)glyphs.push([offset+t,d,b]);
  for(const [a,b] of p.slurs)slurs.push([offset+a,offset+b]);
  for(const t of p.eighthTriplets||[])eighthTriplets.push(offset+t);
  const row=rowsFor(p,book,entry)[0],times=p.rows[0].clock;
  for(const [t,s] of row?.chunks||[]){
   const seek=mapped(times,t);
   if(keepLyric(seek))chunks.set(offset+t,{...s,seek});
  }
  for(const [tick,sec] of times)clock.set(offset+tick,sec);
  previousEnd=end;
 }
 // Section boundaries partition the recording, including bars in which the singer only counts.
 if(!sections.has(0))sections.set(0,{label:'Intro',key:book.key});
 // Break the notation clock at the splice instead of interpolating through omitted measures.
 for(const j of joins)if(!sections.has(j))sections.set(j,sections.get(Math.max(...[...sections.keys()].filter(k=>k<j))));
 const starts=[...sections.keys()].sort((a,b)=>a-b),out=[];
 for(const [i,first] of starts.entries()){
  const last=(starts[i+1]??bars.length)-1,{label,key}=sections.get(first);
  const firstBar=first+1,a=bars[first].t,z=bars[last].z,local=bars.slice(first,last+1),c=new Map();
  for(const b of local){
   const down=pulse.downbeats[b.source],end=pulse.downbeats[b.source+1]??pulse.duration;
   c.set(b.t-a,down);
   for(let k=1;k<b.n;k++){const sec=pulse.times[b.bi+k];if(sec>down&&sec<end)c.set(b.t-a+k*b.beat,sec);}
  }
  c.set(z-a,pulse.downbeats[bars[last].source+1]??pulse.duration);
  for(const [t,sec] of clock)if(a<=t&&t<=z)c.set(t-a,sec);
  const grid=[...c].sort((u,v)=>u[0]-v[0]);
  if(grid.some((v,i)=>i&&grid[i-1][1]>=v[1]))throw Error('Unordered solo recording clock');
  const n=notes.filter(([t,d])=>t<z&&t+d>a).map(([t,d,v])=>[t-a,d,v]);
  const under=new Map([...chunks].filter(([t])=>a<=t&&t<z).map(([t,s])=>[t-a,s]));
  const at=grid[0][1],to=grid.at(-1)[1],text=label+', measures '+firstBar+' to '+(last+1);
  let section=out.at(-1);if(!section||section.label!==label){section={label,phrases:[]};out.push(section);}
  section.phrases.push({firstBar,key,src:'MuseScore vocal melody',solo:true,len:z-a,n,h:{},
   bars:local.map(b=>[b.t-a,b.n,b.d,0]),glyphs:glyphs.filter(([t])=>a<=t&&t<z).map(([t,d,v])=>[t-a,d,v]),
   slurs:slurs.filter(([t,e])=>a<=t&&e<z).map(([t,e])=>[t-a,e-a]),
   eighthTriplets:eighthTriplets.filter(t=>a<=t&&t+Q<=z).map(t=>t-a),
   rows:[{at,to,clock:grid}],under:[{text,chunks:under,at,times:[at]}]});
 }
 return out;
}
function atMeter(p,t){let result=p.bars[0]||[0,4,4,0];for(const b of p.bars){if(b[0]>t)break;result=b;}return result;}
function systemSignatures(p,a,z,key,previous){
 const meters=[],keyChange=previous?.key!==key;
 let meter=previous?.meter;
 for(const [t,n,d] of [[a,...atMeter(p,a).slice(1,3)],...p.bars.filter(([t])=>t>a&&t<z)]){
  const next=n+'/'+d;
  if(next!==meter)meters.push({t,value:next,changed:meter!=null,
   ...(p.solo?{bar:p.firstBar+p.bars.indexOf(atMeter(p,t))}:{})});
  meter=next;
 }
 return {key,keyChange,meters,meter};
}
function sliceNotes(ns,a,b){
 return ns.filter(([t,d])=>t<b&&t+d>a).map(([t,d,p])=>[Math.max(a,t),Math.min(t+d,b)-Math.max(a,t),p,t<a,t+d>b,t]);
}
// Interpolate either way between notation ticks, the recording clock, or engraved x coordinates.
function mapped(points,v,axis=0){
 let lo=0,hi=points.length;
 while(lo<hi){const m=(lo+hi)>>1;if(points[m][axis]<=v)lo=m+1;else hi=m;}
 const a=points[Math.max(0,lo-1)],b=points[Math.min(points.length-1,lo)],out=1-axis;
 return a===b?a[out]:a[out]+(b[out]-a[out])*(v-a[axis])/(b[axis]-a[axis]);
}
function stops(p,h,rows,a,b){
 const ticks=new Set([a,b,...p.bars.map(x=>x[0])]);
 for(const [t,d] of [...p.n,...h]){ticks.add(t);ticks.add(t+d);}
 return [...ticks].filter(x=>x>=a&&x<=b).sort((x,y)=>x-y);
}
let pitchText;
function syllableWidth(text){
 if(typeof document==='undefined')return [...text].length*7.8;
 if(!pitchText){
  pitchText=document.createElement('canvas').getContext('2d');
  pitchText.font='13px system-ui,sans-serif';
 }
 return pitchText.measureText(text).width;
}
function layout(p,h,rows,a,b,tight=false){
 const ticks=stops(p,h,rows,a,b),x=new Map([[a,12]]),last=rows.map(()=>null);
 for(const [i,t] of ticks.entries()){
  let v=i?x.get(ticks[i-1])+Math.max(6,Math.min(tight?13:28,(t-ticks[i-1])*1.25)):5;
  for(let j=0;t<b&&j<rows.length;j++){
   if(rows[j].chunks.has(t)&&last[j])v=Math.max(v,last[j]+4);
  }
  for(let j=0;t<b&&j<rows.length;j++){
   const chunk=rows[j].chunks.get(t);
   if(chunk){
    chunk.inkWidth??=syllableWidth(chunk.s+(chunk.hyphen?'-':''));
    last[j]=v+chunk.inkWidth;
   }
  }
  x.set(t,v);
 }
 const width=Math.ceil(Math.max(x.get(b),...last)+6);
 return {width,x};
}
// Some score phrases contain two printed lines, others start on the pickup
// before the printed line. Match the words, never a guessed character count.
function lyricCuts(p,rows,lines){
 if(!lines||!p.lineStarts)return p.lineStarts;
 const norm=t=>t.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 const cuts=rows.map(row=>{
  const words=norm(row.text),offset=lines.text.indexOf(words);
  const starts=new Set();
  let pos=0;
  for(const [tick,chunk] of row.chunks){
   if(pos>0&&pos<words.length){
    const match=offset>=0?lines.breaks.has(offset+pos):
     lines.phrases.some(line=>line.length>=8&&words.startsWith(line,pos));
    if(match)starts.add(tick);
   }
   pos+=norm(chunk.s).length;
  }
  return {starts,matched:offset>=0};
 });
 // Only take a new break shared by the stacked verses. Keep the original
 // phrase boundaries where a variant has different wording or rhythm.
 const common=[...cuts[0].starts].filter(t=>cuts.every(c=>c.starts.has(t)));
 if(rows.length===1&&cuts[0].matched)return [0,...common];
 return [...new Set([...p.lineStarts,...common])].sort((a,b)=>a-b);
}
function systems(p,rows,h,width,lines){
 // A lyric pickup belongs to the line it introduces. The through-written solo
 // still uses the bar grid so instrumental counts remain intact.
 const cuts=[...(lyricCuts(p,rows,lines)||p.bars.map(b=>b[0])),p.len],out=[];
 for(let i=0;i<cuts.length-1;){
  let end=i+1;
  while(end+1<cuts.length&&layout(p,h,rows,cuts[i],cuts[end+1]).width+30<=width)end++;
  out.push([cuts[i],cuts[end]]);i=end;
 }
 return out;
}
function abcDuration(d){
 // Unit eighth note. Durations are ordinarily binary; retain exact triplet subdivisions.
 if(d===12)return '';if(d%12===0)return String(d/12);
 const gcd=(a,b)=>b?gcd(b,a%b):a,g=gcd(d,12);return (d/g===1?'':String(d/g))+'/'+12/g;
}
function voice(p,ns,a,b,key,transpose,tenor,ghost=false){
 const events=sliceNotes(ns,a,b),spell=spelling(key),syll=[],tokens=[],attacks=[],rests=[];
 const slurs=ghost?[]:(p.slurs||[]).filter(([s,e])=>s>=a&&e<b),glyphs=ghost?null:p.glyphs;
 let t=a||p.pickup||0,index=0,lastmeter=atMeter(p,t),prevBeam=false;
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
  const glyph=glyphs?.find(([s,d])=>s<=t&&t<s+d);
  if(!glyph&&phase&&max>beat-phase)max=beat-phase;
  const fullRest=!sounds&&t===m[0]&&max===m[1]*4*Q/m[2];
  const d=fullRest?max:glyph?Math.min(max,glyph[0]+glyph[1]-t):([144,96,72,48,36,24,18,12,9,6,3].find(x=>x<=max)??max);
  const tie=sounds&&(t+d<until||(t+d===b&&e[4]));
  const group=m[1]===5&&m[2]===8?mod(t-m[0]+m[3],60)!==36&&mod(t-m[0]+m[3],60)!==0:!!phase;
  if(!(glyph?.[2]??(prevBeam&&group&&d<Q)))tokens.push(' ');
  const open=sounds&&e[0]===t?'('.repeat(slurs.filter(([s])=>s===t).length):'';
  const close=sounds&&t+d===until?')'.repeat(slurs.filter(([,z])=>z===e[0]).length):'';
  const triplet=!ghost&&(p.eighthTriplets||[]).find(s=>s<=t&&t<s+Q);
  const inTriplet=typeof triplet==='number';
  tokens.push(fullRest?'Z':(inTriplet&&t===triplet?'(3:2:3':'')+open+(sounds?spell.note(e[2]+transpose+(tenor?12:0)):(ghost?'x':'z'))+
    abcDuration(inTriplet?d*3/2:d)+close+(tie?'-':''));
  if(sounds){syll.push(e[0]===t&&!e[3]?t:null);attacks.push({t,d,midi:e[2]+transpose,on:e[5]});}
  else rests.push({t,d,full:fullRest});
  t+=d;prevBeam=sounds&&d<Q;
 }
 return {line:tokens.join('')+' |',syll,attacks,rests};
}
function abc(p,rows,h,a,b,key,shift,register){
 const tenor=register??(p.n.length&&p.n.reduce((s,v)=>s+v[2]*v[1],0)/p.n.reduce((s,v)=>s+v[1],0)+shift<59);
 const m=atMeter(p,a),clef=tenor?'treble-8':'treble',v=voice(p,p.n,a,b,key,shift,tenor),hdr=['X:1','M:'+m[1]+'/'+m[2],'L:1/8'];
 if(h.length)hdr.push('%%score (L H)');
 hdr.push('K:'+key+' clef='+clef,'V:L clef='+clef,v.line);
 for(const row of v.attacks.length?rows:[]){
  const text=v.syll.map(t=>{
   const word=t===null?null:row.chunks.get(t);if(!word)return rows.length>1?'~':'*';
   return (rows.length>1&&t===row.chunks.keys().next().value?row.num+'.~':'')+word.s.replace(/[-_|*~\\]/g,s=>'\\'+s).replace(/\s+/g,'~')+(word.hyphen?'-':'');
  }).join(' ');
  hdr.push('w: '+text);
 }
 if(h.length)hdr.push('V:H clef='+clef,voice(p,h,a,b,key,shift,tenor,true).line);
 return hdr.join('\n');
}
function node(tag,text,cls){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
function svg(tag,attrs,text){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!=null)n.textContent=text;return n;}
function wholeRestBars(p,ns,a,b){
 return p.bars.filter(([t,n,d,phase])=>t>=a&&!phase&&t+n*4*Q/d<=b&&!ns.some(([x,len])=>x<t+n*4*Q/d&&x+len>t));
}
function pitchGrid(key,pitches){
 const root=pcs[key[0]]+(key.includes('#')?1:key.includes('b')?-1:0);
 const degrees=[0,7,key.endsWith('m')?3:4];
 const lo=Math.min(...pitches),hi=Math.max(...pitches),mid=(lo+hi)/2;
 const anchors=degrees.map((degree,i)=>{
  const pc=root+degree,n=pc+12*Math.round((mid-pc)/12);
  const letter='CDEFGAB'[('CDEFGAB'.indexOf(key[0])+[0,4,2][i])%7];
  const accidental=mod(n-pcs[letter]+6,12)-6;
  const name=letter+(accidental<0?'♭':accidental>0?'♯':'')+(Math.floor((n-accidental)/12)-1);
  return {n,name,distance:Math.max(lo-n,n-hi,0)};
 });
 const label=anchors.reduce((best,c)=>c.distance<best.distance?c:best);
 return {lo:Math.min(lo,label.n),hi:Math.max(hi,label.n),label,degree:n=>degrees.indexOf(mod(n-root,12))};
}
function pitchSystem(p,rows,h,a,b,w,shift,sigs){
 const normal=layout(p,h,rows,a,b);
 const {width,x}=normal.width+27>w?layout(p,h,rows,a,b,true):normal;
 const lead=sliceNotes(p.n,a,b),optional=sliceNotes(h,a,b);
 const pitches=[...lead,...optional].map(n=>n[2]+shift);
 const {lo,hi,label,degree}=pitchGrid(sigs?.key||shiftedKey(p.key||'C',shift),pitches.length?pitches:[60]);
 const step=Math.min(8,Math.max(3.5,90/Math.max(1,hi-lo))),top=sigs&&(sigs.keyChange||sigs.meters.length)?22:8,bottom=top+(hi-lo+1)*step;
 const W=width+27,xx=t=>27+x.get(t);
 const out=svg('svg',{width:W,viewBox:'0 0 '+W+' '+(bottom+(pitches.length?rows.length*18:0)+12),role:'img','aria-label':'Pitchbar: '+rows.map(r=>r.text).join('; '),class:'singer-pitch-svg'});
 if(pitches.length){
  for(let pitch=lo;pitch<=hi;pitch++){
   const guide=degree(pitch),y=top+(hi-pitch+.5)*step;
   if(guide!==-1)out.append(svg('line',{x1:26,x2:W,y1:y,y2:y,class:'melody-rule','data-degree':[1,5,3][guide]}));
  }
  out.append(svg('text',{x:1,y:top+(hi-label.n+.5)*step+3.5,class:'melody-pitch-name'},label.name));
 }
 for(const [t] of p.bars)if(t>=a&&t<b)out.append(svg('line',{x1:xx(t),x2:xx(t),y1:top-6,y2:bottom,class:'melody-rule'}));
 if(p.solo)out.append(svg('line',{x1:xx(b),x2:xx(b),y1:top-6,y2:bottom,class:'melody-rule'}));
 if(sigs){
  const labels=new Map(sigs.meters.map(m=>[m.t,m]));if(sigs.keyChange&&!labels.has(a))labels.set(a,null);
  for(const [t,m] of labels){
   const label=svg('text',{x:xx(t)+2,y:12,class:'melody-signature'});
   const hasKey=t===a&&sigs.keyChange;
   if(hasKey)label.append(svg('tspan',{'data-key':sigs.key},sigs.key.replace('#','♯').replace('b','♭')));
   if(m)label.append(svg('tspan',{'data-meter':m.value,...(m.bar?{'data-bar':m.bar}:{}),dx:hasKey?4:0,class:m.changed?'melody-meter-change':''},m.value));
   out.append(label);
  }
 }
 if(p.solo)for(const [t,n,d] of wholeRestBars(p,p.n,a,b)){
  const left=xx(t),right=xx(t+n*4*Q/d),g=svg('g',{'data-rest-at':mapped(p.rows[0].clock,t),'data-tick':t,'aria-label':'Measure rest'});
  g.append(svg('rect',{x:left,y:top-5,width:right-left,height:bottom-top+10,fill:'transparent'}),
   svg('text',{x:(left+right)/2,y:(top+bottom)/2+2,'text-anchor':'middle',class:'melody-pitch-rest'},'\uE4E3'));
  out.append(g);
 }
 for(const [ns,cls] of [[optional,'singer-harmony'],[lead,'singer-lead']])for(const [t,d,pitch,,,on] of ns)out.append(svg('rect',{x:xx(t),y:top+(hi-pitch-shift)*step,width:Math.max(1,xx(t+d)-xx(t)-1),height:Math.max(2,step-1),class:cls,'data-midi':pitch+shift,'data-tick':t,'data-onset':on}));
 rows.forEach((r,j)=>{
  const y=bottom+16+j*18;
  if(rows.length>1&&a===0)out.append(svg('text',{x:22,y,'text-anchor':'end',class:'melody-verse-number'},r.num+'.'));
  for(const [t,chunk] of r.chunks)if(t>=a&&t<b)out.append(svg('text',{x:xx(t),y,class:'melody-syllable','data-verse':j,...(r.at!=null?{'data-lyric-at':chunk.seek??r.at}:{})},chunk.s+(chunk.hyphen?'-':'')));
 });
 return {svg:out,points:[...x.keys()].map(t=>[t,xx(t)]),bottom};
}
let engraving;
function engraver(){
 if(globalThis.ABCJS)return Promise.resolve(globalThis.ABCJS);
 return engraving??=SolsticeBook.loadScript('vendor/abcjs/abcjs-basic-min.js').then(()=>globalThis.ABCJS).catch(e=>{engraving=null;throw e;});
}
let notation;
async function staffEngraver(){
 if(!globalThis.alphaTab)await (notation??=SolsticeBook.loadScript('vendor/alphaTab.min.js').catch(e=>{notation=null;throw e;}));
 await document.fonts.load('36px SolsticeSigns','\uE050');
 return globalThis.alphaTab;
}
function head(el){return el.querySelector('.melody-head')||el;}
function staffSettings(A){
 const cfg=new A.Settings();
 Object.assign(cfg.core,{engine:'svg',useWorkers:false,includeNoteBounds:true,enableLazyLoading:false});
 Object.assign(cfg.display,{layoutMode:A.LayoutMode.Page,staveProfile:A.StaveProfile.Score,justifyLastSystem:false,stretchForce:.87,
  padding:[0,0,0,0],firstSystemPaddingTop:0,systemPaddingTop:0,systemPaddingBottom:0,firstNotationStaffPaddingTop:0,
  lastNotationStaffPaddingBottom:0,notationStaffPaddingTop:0,notationStaffPaddingBottom:0,lyricLinesPaddingBetween:7});
 for(const name of ['ScoreTitle','ScoreSubTitle','ScoreArtist','ScoreAlbum','ScoreMusic','ScoreWords','ScoreWordsAndMusic',
  'ScoreCopyright','TrackNames','ChordDiagrams','EffectTempo','EffectDynamics','BarNumber'])cfg.notation.elements.set(A.NotationElement[name],false);
 const r=cfg.display.resources;r.elementFonts.set(A.NotationElement.EffectLyrics,new A.model.Font('Arial',16));
 r.mainGlyphColor=r.secondaryGlyphColor=r.staffLineColor=r.barSeparatorColor=new A.model.Color(0,0,0);
 return cfg;
}
const durations=new Map([[144,[1,1]],[96,[1]],[72,[2,1]],[48,[2]],[36,[4,1]],[24,[4]],[18,[8,1]],[12,[8]],[9,[16,1]],[6,[16]],[3,[32]]]);
function staffScore(A,cells,base,shift,tenor,cfg){
 const M=A.model,score=new M.Score(),track=new M.Track();
 score.addTrack(track);track.ensureStaveCount(1);
 const stave=track.staves[0],events=new Map(),harmony=cells.some(c=>c.h.length);
 for(const c of cells){
  const {p,rows,h}=c,key=shiftedKey(p.key||base,shift);
  c.index=score.masterBars.length;
  const bars=p.bars.map(([t,n,d],i)=>{
   const master=new M.MasterBar(),bar=new M.Bar();
   master.timeSignatureNumerator=n;master.timeSignatureDenominator=d;
   master.isAnacrusis=!i&&!!p.pickup;
   score.addMasterBar(master);stave.addBar(bar);
   if(tenor)bar.clefOttava=M.Ottavia.M;
   const minor=key.endsWith('m');
   bar.keySignatureType=Number(minor);
   bar.keySignature=(minor?['Abm','Ebm','Bbm','Fm','Cm','Gm','Dm','Am','Em','Bm','F#m','C#m','G#m','D#m','A#m']:
    ['Cb','Gb','Db','Ab','Eb','Bb','F','C','G','D','A','E','B','F#','C#']).indexOf(key)-7;
   return bar;
  });
  for(const [v,pitches] of [p.n,h].entries()){
   // alphaTab links each voice across bars, even where the harmony drops out.
   if(v&&!harmony)continue;
   const {attacks,rests}=voice(p,pitches,0,p.len,key,shift,tenor,!!v);
   const voices=bars.map(b=>{const voice=new M.Voice();b.addVoice(voice);return voice;});
   let index=0,prior=null;
   const heads=new Map();
   for(const e of [...attacks,...rests].sort((l,r)=>l.t-r.t)){
    while(index+1<bars.length&&p.bars[index+1][0]<=e.t)index++;
    const beat=new M.Beat();
    if(v&&!h.length)beat.isEmpty=true;
    voices[index].addBeat(beat);
    const triplet=!v&&p.eighthTriplets.some(t=>e.t>=t&&e.t<t+Q);
    const [duration,dots=0]=e.full?[1]:durations.get(triplet?e.d*1.5:e.d)||[16];
    beat.duration=duration;beat.dots=dots;
    if(triplet){beat.tupletNumerator=3;beat.tupletDenominator=2;}
    if(e.midi!=null){
     const n=new M.Note();beat.addNote(n);
     n.octave=Math.floor(e.midi/12);n.tone=mod(e.midi,12);
     if(prior&&prior.on===e.on){
      prior.n.tieDestination=n;n.tieOrigin=prior.n;n.isTieDestination=true;
     }
     if(e.t===e.on){
      heads.set(e.on,n);
      if(!v){
       const labels=rows.map(r=>{
        const word=r.chunks.get(e.t);
        return word?(rows.length>1&&e.t===r.chunks.keys().next().value?r.num+'. ':'')+word.s+(word.hyphen?'-':''):'';
       });
       if(labels.some(Boolean))beat.lyrics=labels;
      }
     }
     const authored=!v&&p.glyphs.find(([t])=>e.t===t);
     if(prior&&authored&&prior.index===index)prior.n.beat.beamingMode=authored[2]?M.BeatBeamingMode.ForceMergeWithNext:M.BeatBeamingMode.ForceSplitToNext;
     prior={on:e.on,n,index};
    }else prior=null;
    events.set(beat,e);
   }
   if(!v)for(const [a,z] of p.slurs){
    const l=heads.get(a),r=heads.get(z);
    if(l&&r){l.slurDestination=r;r.slurOrigin=l;r.isSlurDestination=true;}
   }
  }
 }
 score.finish(cfg);
 return {score,bars:stave.bars,events};
}
// alphaTab 1.8 puts lyrics in an effect band. Reserve their measured widths
// in its beat spacing and suppress courtesy glyphs before it lays out a line.
function renderStaff(A,renderer,score){
 const factories=A.Environment.defaultRenderers,at=factories.findIndex(f=>f.staffId==='score'),factory=factories[at];
 const ctx=document.createElement('canvas').getContext('2d');ctx.font='16px Arial';
 const custom=Object.create(factory);
 custom.create=function(...args){
  const bar=factory.create(...args);
  const apply=bar.applyLayoutingInfo;
  bar.applyLayoutingInfo=function(){
   const changed=apply.call(this);if(!changed)return false;
   const lines=[];
   for(const beat of this.bar.voices[0].beats){
    beat.lyrics?.forEach((word,j)=>{
     if(word)(lines[j]??=[]).push({x:this.getBeatX(beat),w:ctx.measureText(word).width});
    });
   }
   // Ask alphaTab to expand only a crowded bar. A long word must not make
   // every short rest in that bar as wide as the word itself.
   let factor=1;
   lines.forEach(words=>{
    for(let i=0;i<words.length;i++){
     let span=0;
     for(let j=i+1;j<words.length;j++){
      span+=(words[j-1].w+words[j].w)/2+5;
      factor=Math.max(factor,(span-22)/(words[j].x-words[i].x));
     }
    }
   });
   if(factor>1)this.computedWidth=this.width=Math.ceil(this.fixedOverhead+(this.width-this.fixedOverhead)*Math.min(2,factor));
   return true;
  };
  const header=bar.createLinePreBeatGlyphs;
  bar.createLinePreBeatGlyphs=function(){
   const first=!this.bar.index,change=first||this.bar.keySignature!==this.bar.previousBar.keySignature;
   const add=this.addPreBeatGlyph;
   this.addPreBeatGlyph=function(g){
    let cls;
    if(g.symbol!=null)cls='melody-clef';
    else if(g.barSubElement===A.model.BarSubElement.StandardNotationTimeSignature)cls='melody-meter';
    else if(g.glyphs)cls='melody-key';
    if(cls==='melody-clef'&&!first||cls==='melody-key'&&!change)return;
    if(cls){
     const paint=g.paint;
     g.paint=function(x,y,canvas){canvas.beginGroup(cls);try{paint.call(this,x,y,canvas);}finally{canvas.endGroup();}};
    }
    add.call(this,g);
   };
   try{header.call(this);}finally{this.addPreBeatGlyph=add;}
  };
  return bar;
 };
 // ScoreRenderer is synchronous (no worker); keep other instrument renderers untouched.
 factories[at]=custom;
 try{renderer.renderScore(score,[0]);}finally{factories[at]=factory;}
}
function staffRows(A,cells,width,base,shift,tenor){
 const cfg=staffSettings(A),{score,bars,events}=staffScore(A,cells,base,shift,tenor,cfg);
 const track=score.tracks[0],required=cells.slice(1).map(c=>c.index);
 track.lineBreaks=new Set(required);
 function render(){
  const renderer=new A.rendering.ScoreRenderer(cfg),parts=[];
  renderer.width=100000;
  // Page layout normally justifies rows with a forced break. Keep the
  // calculated widths instead. A full-score pass retains ties between rows.
  const create=renderer.layout.createEmptyStaffSystem.bind(renderer.layout);
  renderer.layout.createEmptyStaffSystem=i=>{
   const system=create(i);
   Object.defineProperty(system,'isFull',{get:()=>false,set:()=>{}});
   return system;
  };
  let error;
  renderer.error.on(e=>error=e);
  renderer.partialRenderFinished.on(e=>{if(e.firstMasterBarIndex>=0)parts.push(e);});
  renderStaff(A,renderer,score);
  if(error)throw error;
  return {renderer,parts,bounds:renderer.boundsLookup};
 }
 let result=render();
 for(const c of cells){
  let used=0;
  for(let j=0;j<c.p.bars.length;j++){
   const bar=c.index+j,b=result.bounds.findMasterBarByIndex(bar).realBounds;
   if(j&&used+b.w+10>width&&!(c.p.pickup&&j===1)){
    track.lineBreaks.add(bar);used=0;
   }
   used+=b.w;
  }
 }
 if(track.lineBreaks.size>required.length){result.renderer.destroy();result=render();}
 const {renderer,parts,bounds}=result;
 const font=document.createElement('canvas').getContext('2d');font.font='36px SolsticeSigns';
 let cellIndex=0;
 for(const part of parts){
  const first=part.firstMasterBarIndex,last=part.lastMasterBarIndex;
  while(cellIndex+1<cells.length&&cells[cellIndex+1].index<=first)cellIndex++;
  const c=cells[cellIndex],{p,cell,rows,index}=c,a=p.bars[first-index][0],z=p.bars[last+1-index]?.[0]??p.len;
  const staff=node('div',null,'singer-system');
  staff.innerHTML=part.renderResult;
  staff.dataset.start=a;staff.dataset.end=z;staff.dataset.bars=last-first+1;
  const root=staff.querySelector('svg'),right=bounds.findMasterBarByIndex(last).realBounds;
  const w=Math.ceil(right.x+right.w)+8,height=Math.ceil(part.height)+14;
  root.setAttribute('viewBox','-4 -6 '+w+' '+height);
  root.setAttribute('width',w);root.setAttribute('height',height);
  root.setAttribute('role','img');root.setAttribute('aria-label','Vocal score');
  const start=Array.from(root.children).find(g=>g.tagName==='rect'&&+g.getAttribute('height')>35&&+g.getAttribute('x')<3);
  if(start)start.classList.add('melody-left');
  const words=Array.from(root.querySelectorAll(':scope > text')),points=[],lyrics=[];
  let wi=0;
  for(const bar of bars.slice(first,last+1)){
   for(const [v,voice] of bar.voices.entries())for(const beat of voice.beats){
    const el=root.querySelector('.b'+beat.id),e=events.get(beat),box=bounds.findBeat(beat);
    if(!box||!el)continue;
    let x=box.onNotesX;
    if(e.full){
     const b=bounds.findMasterBarByIndex(bar.index).realBounds;
     const center=(x-10+b.x+b.w-2)/2;
     el.setAttribute('transform','translate('+(center-x)+' 0)');x=center;
    }
    if(v)el.classList.add('melody-harmony');
    else points.push([e.t,x]);
    el.dataset.tick=e.t;
    if(e.midi!=null){
     Object.assign(el.dataset,{midi:e.midi,onset:e.on});
     el.classList.add('melody-note');
     if(beat.tupletNumerator===3&&beat.tupletGroup?.beats?.[0]===beat)el.dataset.triplet='';
     const b=box.notes[0]?.noteHeadBounds;
     if(b)el.append(svg('rect',{x:b.x,y:b.y-part.y,width:b.w,height:b.h,fill:'transparent',class:'melody-head'}));
    }else{
     el.classList.add('melody-rest');
     if(p.solo&&!v){el.dataset.restAt=mapped(p.rows[0].clock,e.t);if(e.full)el.dataset.wholeRest='';}
    }
    beat.lyrics?.forEach((word,j)=>{
     if(!word)return;
     const text=words[wi++];if(!text)return;
     const row=rows[j];text.classList.add('melody-lyric');text.dataset.verse=j;
     if(row.at!=null)text.dataset.lyricAt=row.chunks.get(e.t)?.seek??row.at;
      (lyrics[j]??=[]).push({x,text});
    });
   }
  }
  points.push([z,w-5]);
  cell.append(staff);
  // Font boxes for SMuFL cover the entire character set, not the actual
  // note / rest. Use the ink of the glyph and the extent of stems and ties.
  let top=Infinity,bottom=-Infinity;
  for(const g of root.querySelectorAll('path,rect,.at text')){
   const box=g.getBBox();let t=box.y,b=box.y+box.height;
   if(g.tagName==='text'){
    const ink=font.measureText(g.textContent),origin=g.parentNode.transform.baseVal.getItem(0).matrix.f;
    t=origin-ink.actualBoundingBoxAscent;b=origin+ink.actualBoundingBoxDescent;
   }
   top=Math.min(top,t);bottom=Math.max(bottom,b);
  }
  const y=Math.ceil(bottom)+8;
  lyrics.forEach((words,j)=>placeSyllables(words,w,y+j*19));
  const min=Math.floor(top)-3,h=y+lyrics.length*19-min;
  root.setAttribute('viewBox','-4 '+min+' '+w+' '+h);root.setAttribute('height',h);
  (c.engraved??=[]).push({a,z,surface:{svg:root,points,top,bottom}});
 }
 renderer.destroy();
}
// Center on the engraved attacks, moving touching syllables together by the
// least distance needed for a gap. Each verse has its own baseline.
function placeSyllables(words,width,y){
 const lengths=words.map(v=>v.text.getComputedTextLength());
 const ratio=Math.min(1,(width-8-4*(words.length-1))/lengths.reduce((a,b)=>a+b,0));
 const groups=[];let offset=0;
 words.forEach(({text,x},i)=>{
  const w=lengths[i]*ratio;
  if(ratio<1){text.setAttribute('textLength',w);text.setAttribute('lengthAdjust','spacingAndGlyphs');}
  offset+=w/2;
  text.setAttribute('y',y);
  groups.push({start:x-offset,items:[{text,offset}]});
  while(groups.length>1&&groups.at(-2).start>groups.at(-1).start){
   const b=groups.pop(),a=groups.at(-1);
   a.start=(a.start*a.items.length+b.start*b.items.length)/(a.items.length+b.items.length);
   a.items.push(...b.items);
  }
  offset+=w/2+4;
 });
 for(const group of groups)for(const el of group.items)el.text.setAttribute('x',el.offset+Math.max(0,Math.min(group.start,width-4-offset)));
}
function signatures(root,sigs){
 root.querySelectorAll('.melody-key').forEach(el=>{el.dataset.key=sigs.key;});
 root.querySelectorAll('.melody-meter').forEach((g,j)=>{
  const m=sigs.meters[j];if(!m)return;
  g.dataset.meter=m.value;if(m.bar)g.dataset.bar=m.bar;
  g.classList.toggle('melody-meter-change',m.changed);
  g.setAttribute('aria-label',(m.changed?'Meter change to ':'Meter ')+m.value);
 });
}
function cursorSystem(surface,a,z){
 if(!surface)return null;
 const {svg:root,points,top=2,bottom}=surface;
 const line=svg('line',{class:'melody-playhead',visibility:'hidden',x1:0,x2:0,y1:top,y2:bottom,'aria-hidden':'true','vector-effect':'non-scaling-stroke'});
 root.append(line);return {a,z,points,line};
}
function bind({body,mode,harmony,part,prefs,save,lyrics,printedLyrics,pulseFor,keepLyric,keepBar,shift,jump,preview,onMode}){
 let book,entry,pulse,key,gen=0,epoch=0,lastWidth=-1,lastShift,active,raf,clockRows=[],latest,song;
 const books=new Map(),occurrences=new WeakMap();
 let cursor;
 function pointAt(target,x,y){
  if(!target||!body.contains(target)||target.closest('[data-rest-at],[data-lyric-at],.melody-rest,.melody-lyric,.melody-syllable,.melody-clef,.melody-key,.melody-meter'))return null;
  const explicit=target.closest('[data-midi]');if(explicit)return explicit;
  const surface=target.closest('.singer-system,.singer-pitch-svg');if(!surface)return null;
  let nearest=null,distance=Infinity;
  for(const n of surface.querySelectorAll('[data-midi]')){
   const r=head(n).getBoundingClientRect(),dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom);
   const d=dx*dx+dy*dy;if(d<distance){distance=d;nearest=n;}
  }
  return nearest;
 }
 function startAt(el){
  const cell=el.closest('.melody-phrase'),t=+el.dataset.onset;
  const matches=occurrences.get(cell)?.filter(r=>r.clock[0][0]<=t&&t<r.clock.at(-1)[0])||[];
  const r=matches.find(r=>r.verse===active?.verse)||matches[0];
  if(r)jump(mapped(r.clock,t));
 }
 const release=globalThis.MeleteScorePreview.bind(body,{hit:pointAt,preview,tap:startAt,selector:'[data-midi]',midi:el=>Number(el.dataset.midi)});
 function controls(){
  const keys=[...new Set(book?.sections.flatMap(s=>s.phrases.flatMap(p=>Object.keys(p.h)))||[])];
  const has=keys.length>0,on=has&&prefs.melodyHarmony===true;
  mode.setAttribute('aria-pressed',String(!!prefs.melodyPitchbar));harmony.hidden=!has;harmony.setAttribute('aria-pressed',String(on));
  const old=prefs.melodyParts?.[book?.id];
  part.replaceChildren(...keys.map(k=>new Option(k,k)));part.value=keys.includes(old)?old:keys.find(k=>/Band harmony|Recording harmony|Alto/.test(k))||keys[0]||'';
  part.hidden=!on||keys.length<=1;
 }
 mode.onclick=()=>{prefs.melodyPitchbar=!prefs.melodyPitchbar;onMode?.(prefs.melodyPitchbar);save();draw();};
 harmony.onclick=()=>{prefs.melodyHarmony=!prefs.melodyHarmony;save();draw();};
 part.onchange=()=>{prefs.melodyParts={...prefs.melodyParts,[book.id]:part.value};save();draw();};
 function clear(){release();++gen;++epoch;book=entry=key=active=cursor=null;clockRows=[];latest=0;body.replaceChildren();delete body.dataset.ready;}
 async function show(s){
  song=s;const ref=s.pitchCue?'choir':s.referenceId||'playlist',id=s.id+'/'+ref;
  if(book&&key===id){if(lastShift!==shift()||lastWidth!==body.clientWidth||!body.dataset.ready)await draw();return;}
  release();const token=++gen;++epoch;book=entry=active=cursor=null;clockRows=[];key=id;delete body.dataset.ready;body.textContent='Loading melody…';body.setAttribute('aria-busy','true');
  try{
   if(!books.has(id))books.set(id,SolsticeBook.read('singer-melodies/'+id+'.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Melody edition unavailable.');return r.json();}).catch(e=>{books.delete(id);throw e;}));
   const [b,l]=await Promise.all([books.get(id),s.pitchCue?null:lyrics(s)]);
   if(gen!==token)return;
   if(b.version!==1||b.id!==s.id||b.ref!==ref||(!s.pitchCue&&(b.vocal!==s.tracks.find(t=>t.id==='vocals')?.playback?.sha256||l.timing.vocalSha256!==b.vocal)))throw Error('This edition does not match the recording.');
   const grid=b.layout==='solo'?await pulseFor(s):null;
   if(gen!==token)return;
   if(b.layout==='solo'&&(!grid?.meterReview?.bars?.length||grid.sourceVersion!==s.tracks.map(t=>t.sha256).join(':')))throw Error('Could not load the beat map for this solo score.');
   book=b;entry=l;pulse=grid;await draw();
  }catch(e){if(gen===token){body.textContent=e.message;body.removeAttribute('aria-busy');}}
 }
 async function draw(){
  if(!book||body.hidden||!body.clientWidth)return;
  release();const run=++epoch,b=book;delete body.dataset.ready;controls();const pitch=!!prefs.melodyPitchbar;
  const px=body.clientWidth,trans=shift(),k=shiftedKey(b.key,trans);lastWidth=px;lastShift=trans;
  const missing=b.sections.every(s=>s.phrases.every(p=>p.unscored));
  let eng,printed;
  if(pitch&&printedLyrics&&!missing&&b.layout!=='solo'){
   const text=await printedLyrics(song).catch(()=>'');
   if(text){
    const phrases=text.toLowerCase().split('\n').map(t=>t.replace(/[^\p{L}\p{N}]/gu,'')).filter(Boolean);
    let pos=0;
    printed={text:phrases.join(''),phrases,breaks:new Set(phrases.map(t=>pos+=t.length))};
   }
  }
  try{if(!pitch&&!missing)eng=await staffEngraver();}catch(e){if(run===epoch){body.textContent=e.message;body.removeAttribute('aria-busy');}return;}
  if(run!==epoch||book!==b||body.hidden)return;
  const frag=document.createDocumentFragment(),timed=[],cells=[];active=cursor=null;
  const all=b.sections.flatMap(s=>s.phrases.flatMap(p=>p.n)),register=!!all.length&&all.reduce((s,v)=>s+v[2]*v[1],0)/all.reduce((s,v)=>s+v[1],0)+trans<59;
  const solo=b.layout==='solo';body.classList.toggle('solo-edition',solo);
  if(missing){
   frag.append(node('p','No verified vocal score yet.','melody-mark'));
   if(b.openingDegrees?.length)frag.append(node('p','Confirmed opening: scale degrees '+b.openingDegrees.join(', ')+'.','melody-mark'));
  }
  for(const sec of missing?[]:solo?soloSections(b,entry,pulse,keepLyric,keepBar):b.sections){
   const block=node('section',null,'melody-section'),heading=node('h3',sec.label);
   const numbered=sec.passes?.map(x=>x.match(/\d+$/)?.[0]).filter(Boolean);
   if(numbered?.length>1)heading.append(node('small',numbered.join(', ')));
   const allDraft=sec.phrases.every(p=>p.src.includes('draft'));
   if(allDraft)heading.append(node('small','Vocal-stem draft'));
   const grid=node('div',null,'melody-phrases');block.append(heading,grid);
   if(sec.phrases.every(p=>p.unscored)){
    if(sec.phrases.some(p=>rowsFor(p,b,entry,keepLyric).length)){
     grid.append(node('p','No verified notation for this section.','melody-mark'));frag.append(block);
    }
    continue;
   }
   const sourceUrl=sec.phrases.find(p=>p.sourceUrl)?.sourceUrl;
   if(sourceUrl){
    const link=node('a','Printed score');link.href=sourceUrl;link.target='_blank';link.rel='noopener noreferrer';
    heading.append(link);
   }
   for(const p of solo?sec.phrases:writtenPhrases(sec,b,entry,keepLyric)){
    const rows=p.under||rowsFor(p,b,entry,keepLyric),cell=node('div',null,'melody-phrase');
    if(!rows.length)continue;
    cell.title=[p.src,p.check].filter(Boolean).join(' · ');cell.dataset.source=p.src;
    if(p.mark)cell.append(node('small',p.mark,'melody-mark'));
    if(p.check)cell.append(node('small',p.check,'melody-mark'));
    if(!allDraft&&p.src.includes('draft'))cell.append(node('small','Vocal-stem draft','melody-mark'));
    grid.append(cell);
    if(p.unscored){cell.append(node('small',p.src,'melody-mark'),...rows.map(r=>node('p',r.text)));continue;}
    const systemsForCell=[],visits=p.rows.filter(r=>Number.isFinite(r.at)).map(r=>({t:r.at,end:r.to,el:cell,systems:systemsForCell,
     clock:r.clock||[[0,r.at],[p.len,r.to]],verse:rows.findIndex(x=>x.times.includes(r.pass??r.at))}));
    occurrences.set(cell,visits);timed.push(...visits);
    if(!p.solo&&!p.n.length&&!Object.keys(p.h).length){cell.append(node('small',p.src,'melody-mark'),...rows.map(r=>node('p',r.text)));continue;}
    const primary=rows.find(r=>Number.isFinite(r.at));
    if(primary){
     cell.tabIndex=0;cell.setAttribute('role','button');cell.setAttribute('aria-label','Seek to '+primary.text);
     cell.onclick=e=>{
      const hit=e.target.closest('[data-rest-at],[data-verse],[data-lyric-at]');
      if(hit?.hasAttribute('data-verse')&&!hit.hasAttribute('data-lyric-at'))return;
      jump(Number(hit?.dataset.restAt??hit?.dataset.lyricAt??primary.at));
     };
     cell.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();jump(primary.at);}};
    }
    cells.push({cell,p,rows,systemsForCell,h:prefs.melodyHarmony?p.h[part.value]||[]:[]});
   }
   if(grid.childElementCount)frag.append(block);
  }
  body.replaceChildren(frag);clockRows=timed.sort((x,y)=>x.t-y.t);
  if(eng&&cells.length)staffRows(eng,cells,Math.max(120,cells[0].cell.clientWidth-2),b.key,trans,register);
  let previousSigs;
  for(const c of cells){
   const {cell,p,rows,h,systemsForCell}=c;
   const w=Math.max(120,cell.clientWidth-2),key=shiftedKey(p.key||b.key,trans);
   const lines=pitch?systems(p,rows,h,w,printed).map(([a,z])=>({a,z})):c.engraved;
   for(const {a,z,surface:engraved,sigs=systemSignatures(p,a,z,key,previousSigs)} of lines){
    let surface=engraved;
    let line;
    if(p.solo){
     line=node('div',null,'solo-system');
     const first=p.firstBar+p.bars.findIndex(v=>v[0]===a),last=p.firstBar+p.bars.filter(v=>v[0]<z).length-1;
     line.dataset.firstBar=first;line.dataset.lastBar=last;line.setAttribute('aria-label','Measures '+first+' to '+last);
     line.append(node('small',String(first),'solo-bar-number'));cell.append(line);
    }
    if(pitch){surface=pitchSystem(p,rows,h,a,z,w,trans,sigs);(line||cell).append(surface.svg);}
    else{signatures(surface.svg,sigs);if(line)line.append(surface.svg.parentNode);}
    const system=cursorSystem(surface,a,z);if(system)systemsForCell.push(system);
    previousSigs=sigs;
   }
  }
  body.dataset.ready=key;body.dataset.mode=pitch?'pitchbar':'staff';body.setAttribute('aria-label',song.title+(solo?' solo vocal, ':' singalong melodies, ')+k);
  body.removeAttribute('aria-busy');mark(latest||0,false);
 }
 function mark(t,playing){
  latest=t;if(!clockRows.length)return;
  let lo=0,hi=clockRows.length;while(lo<hi){const m=(lo+hi)>>1;if(clockRows[m].t<=t)lo=m+1;else hi=m;}
  const row=clockRows[lo-1],next=row&&(!row.end||t<row.end)?row:null;
  if(next!==active){
   if(active){active.el.classList.remove('is-sounding');active.el.querySelectorAll('.sounding-verse').forEach(el=>el.classList.remove('sounding-verse'));}
   active=next;
   if(active){active.el.classList.add('is-sounding');if(book?.layout!=='solo')active.el.querySelectorAll('[data-verse="'+active.verse+'"]').forEach(el=>el.classList.add('sounding-verse'));}
  }
  const tick=active?mapped(active.clock,t,1):0,system=active?.systems.find(s=>tick>=s.a&&tick<s.z)||null;
  if(system!==cursor){
   cursor?.line.setAttribute('visibility','hidden');cursor=system;
   if(cursor)cursor.line.setAttribute('visibility','visible');
   if(cursor&&playing&&body.scrollHeight>body.clientHeight+10){
   const r=cursor.line.ownerSVGElement.getBoundingClientRect(),v=body.getBoundingClientRect();
   if(r.bottom<=v.top||r.top>=v.bottom)body.scrollTop+=r.top-v.top;
   }
  }
  if(cursor)cursor.line.setAttribute('transform','translate('+mapped(cursor.points,tick)+' 0)');
  return cursor?.line||active?.el;
 }
 new ResizeObserver(()=>{if(body.clientWidth&&lastWidth!==body.clientWidth&&!body.hidden){cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>void draw());}}).observe(body);
 return {show,clear,mark,cancelPreview:release,transpose:()=>{if(shift()!==lastShift)void draw();}};
}
return {bind,rowsFor,writtenPhrases,abc,systems,soloSections,layout,pitchGrid,pitchbar:(...args)=>pitchSystem(...args).svg,shiftedKey,spelling,engraver};
});
