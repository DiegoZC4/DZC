/* One paragraph per slide; the same markup is used for the reader and rich copy. */
(function(root){
'use strict';
const audience={mixed:'Sing along on bold lines',all:'Sing along throughout',solo:'Solo throughout',choir:'Choir only',reference:'Section cues'};
const escape=text=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const md=text=>text.replace(/[\\*_`<>\[\]]/g,'\\$&');
function visualLines(slide){
 const lines=[];
 for(const row of slide){
  if(!row[4]?.inline||row[4].beat===1.5||!lines.length)lines.push([]);
  lines.at(-1).push(row);
 }
 return lines;
}
// Written breaks and audience emphasis, independent of screen wrapping and rehearsal overlays.
function slideLines(slide){
 return visualLines(slide).flatMap(group=>{
  const lines=[[]];
  for(const [text,,join] of group){
   text.split('\n').forEach((piece,i)=>{
    if(i)lines.push([]);
    const runs=lines.at(-1);
    if(runs.length&&runs.at(-1)[1]===!!join)runs.at(-1)[0]+=' '+piece;
    else runs.push([piece,!!join]);
   });
  }
  return lines;
 });
}
function slideText(slide,format){
 const br=format==='html'?'<br>':format==='md'?'  \n':'\n';
 return slideLines(slide).map(runs=>runs.map(([text,join])=>{
  if(format==='html')return join?'<strong>'+escape(text)+'</strong>':escape(text);
  if(format==='md')return join?'**'+md(text)+'**':md(text);
  return text;
 }).join(' ')).join(br);
}
function songText(edition,format){
 if(edition.externalLyrics)return format==='md'?'[Official lyrics]('+edition.externalLyrics+')':edition.externalLyrics;
 return edition.slides.map(s=>format==='html'?'<p>'+slideText(s,format)+'</p>':slideText(s,format)).join('\n\n');
}
function editionFor(song,ref){
 if(!song)return null;
 const master=song.editions[song.default],clock=song.editions[ref];
 if(!master||!clock)return null;
 if(!clock.times)return clock;
 let i=0;
 const slides=master.slides.map(slide=>slide.map(([text,,...flags])=>[text,clock.times[i++],...flags]));
 if(i!==clock.times.length)throw Error('Lyric clock does not match the concert script');
 return {...master,...clock,slides};
}
function hasRoles(edition){return !!edition?.slides.some(slide=>slide.some(row=>row[3]?.length));}
const beatHint=beat=>beat==='1.5'?'Anticipate: enter on the & of 1':beat==='2'?'Enter on beat 2':'';
function displayHarmony(body,on){
 body.dataset.harmony=String(on);
 for(const line of body.querySelectorAll('.singer-line[data-singing],.singer-line[data-entry-beat],.singer-rhythm')){
  const rhythm=beatHint(line.dataset.entryBeat),description=[rhythm,on&&line.dataset.singing,line.dataset.clapCounts].filter(Boolean).join('; ');
  if(description)line.setAttribute('aria-description',description);else line.removeAttribute('aria-description');
  for(const span of line.querySelectorAll('.singer-voice')){
   const title=[rhythm,on&&root.MeleteFullPracticeChart.roles[span.dataset.role]].filter(Boolean).join('; ');
   if(title)span.title=title;else span.removeAttribute('title');
  }
 }
}
function setMarkdown(book){
 return book.songs.map(s=>{
  const e=s.editions[s.default];
  return '# '+s.title+'\n<!-- '+audience[e.mode]+'. -->\n\n'+songText(e,'md');
 }).join('\n\n')+'\n';
}
function render(body,edition,seek,clockMatches,guideAt){
 const doc=body.ownerDocument,fragment=doc.createDocumentFragment(),rows=[];
 function recordingCues(lyricsVisible){
  const parent=lyricsVisible?doc.createElement('details'):fragment;
  if(lyricsVisible){const summary=doc.createElement('summary');summary.textContent='Recording sections';
   parent.className='singer-sections';parent.append(summary);}
  const link=doc.createElement('a');link.href=edition.sourceLyrics||edition.externalLyrics;link.textContent='Official lyrics';
  link.target='_blank';link.rel='noopener noreferrer';parent.append(link);
  if(edition.vocalEntrances?.length&&clockMatches){
   const details=doc.createElement('details'),summary=doc.createElement('summary'),list=doc.createElement('ol');
   details.className='singer-entrances';summary.textContent='Vocal entrances';details.append(summary,list);
   for(const c of edition.vocalEntrances){
    const li=doc.createElement('li'),b=doc.createElement('button');b.type='button';b.dataset.time=c.time;
    b.textContent=Math.floor(c.time/60)+':'+(c.time%60).toFixed(2).padStart(5,'0')+' · m'+c.measure+' beat '+Number(c.beat.toFixed(2))+' · '+c.meter;
    b.title='Recording chord: '+c.chord;b.onclick=()=>seek(c.time,true);li.append(b);list.append(li);
   }
   fragment.append(details);
  }
  for(const [title,t] of edition.sections){
   const p=doc.createElement('p'),b=doc.createElement('button');b.type='button';b.className='singer-line';
   b.textContent=Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'  '+title;
   b.disabled=!clockMatches;
   if(clockMatches){b.dataset.time=t;b.onclick=()=>seek(t);if(!lyricsVisible)rows.push({at:t,el:b});}
   p.append(b);parent.append(p);
  }
  if(lyricsVisible)fragment.append(parent);
 }
 if(edition.externalLyrics){
  recordingCues(false);
  body.replaceChildren(fragment);body.scrollTop=0;return rows;
 }
 if(clockMatches)for(const at of [0,...edition.gaps])rows.push({at,el:null});
 const columns=doc.createElement('div');columns.className='singer-columns';
 function rhythmTrack(rhythm,words){
  const track=doc.createElement('span');track.className='singer-rhythm-track';
  const starts=rhythm.words||[],ends=[...starts.slice(1),rhythm.voiceEnd];
  let start=0;
  for(const [j,[length,hits]] of rhythm.bars.entries()){
   if(!words.length&&j===1)track.append(doc.createElement('br'));
   const bar=doc.createElement('span'),marks=doc.createElement('span');
   bar.className='singer-rhythm-bar';bar.style.setProperty('--eighths',length);
   marks.className='singer-rhythm-marks';marks.setAttribute('aria-hidden','true');bar.append(marks);
   const pos=t=>100*t/length+'%';
   const under=doc.createElement('span');under.className='singer-rhythm-words';
   for(const [i,word] of words.entries()){
    const t=starts[i]-start,from=Math.max(0,t),to=Math.min(length,ends[i]-start);
    if(to>from){
     const hold=doc.createElement('span');hold.className='singer-sustain';
     hold.style.left=pos(from);hold.style.width=pos(to-from);marks.append(hold);
    }
    if(t<0||t>=length)continue;
    const slot=doc.createElement('span');slot.className='singer-rhythm-slot';slot.style.left=pos(t);
    slot.dataset.eighth=starts[i];
    if(hits.includes(t))slot.dataset.onClap='';
    slot.append(word);under.append(slot,' ');
   }
   for(const t of hits){
    const x=doc.createElement('i');x.className='singer-clap';x.style.left=pos(t);marks.append(x);
   }
   if(under.childElementCount)bar.append(under);
   track.append(bar);start+=length;
  }
  return track;
 }
 for(const slide of edition.slides){
  const p=doc.createElement('p');p.className='singer-slide';p.dataset.slideBreak='before';
  function segment([text,at,join,ranges=[],entry],instrumental=false){
   if(text===edition.endingLine&&Number.isFinite(guideAt))at=guideAt;
   const line=doc.createElement('span');line.className='singer-line';
   if(entry?.beat){line.dataset.entryBeat=entry.beat;line.title=beatHint(line.dataset.entryBeat);}
   let mark=entry?.beat===1.5;
   const append=(target,piece)=>piece.split('\n').forEach((t,j)=>{
    if(j)target.append(doc.createElement('br'));
    const first=mark&&t.match(/^\S+/);
    if(first){
     const word=doc.createElement('span');word.className='singer-early-word';word.textContent=first[0];
     target.append(word);t=t.slice(first[0].length);mark=false;
    }
    if(t)target.append(t);
   });
   function ink(target,a,b){
    function write(parent,lo,hi){
     const hold=entry?.hold;
     if(!hold||hold[0]<lo||hold[1]>hi){append(parent,text.slice(lo,hi));return;}
     append(parent,text.slice(lo,hold[0]));
     const held=doc.createElement('span');append(held,text.slice(hold[0],hold[1]));
     root.MeleteFullPracticeChart.markLyricHold(held,hold[2]);parent.append(held);
     append(parent,text.slice(hold[1],hi));
    }
    let pos=a;
    for(const [from,to,role] of ranges){
     const lo=Math.max(a,from),hi=Math.min(b,to);if(lo>=hi)continue;
     write(target,pos,lo);
     const span=doc.createElement('span');span.className='singer-voice';span.dataset.role=role;
     write(span,lo,hi);target.append(span);pos=hi;
    }
    write(target,pos,b);
   }
   const cues=ranges.map(([from,to,role])=>{
    const name=root.MeleteFullPracticeChart.roles[role];
    return from===0&&to===text.length?name:name+': '+text.slice(from,to).trim().replace(/\s+/g,' ');
   });
   if(entry?.claps){
    line.classList.add('singer-rhythm');if(instrumental)line.dataset.clapExit='';
    line.setAttribute('aria-label',instrumental?'Turnaround handclaps':text);
    const clap=entry.claps;
    const counts=clap.bars.map(([,hits])=>hits.map(t=>t+1).join(', ')).join('; ');
    line.dataset.clapCounts='Claps by bar, counting eighths from one: '+counts+'.';
    const words=Array.from(text.matchAll(/\S+/g),m=>{
     const w=doc.createElement(join?'strong':'span');ink(w,m.index,m.index+m[0].length);return w;
    });
    if(clap.voiceEnd!=null){
     const spans=clap.words.map((t,i)=>words[i].textContent+' '+((clap.words[i+1]??clap.voiceEnd)-t)).join('; ');
     line.dataset.clapCounts+=' Sung lengths in eighths: '+spans+'.';
    }
    line.style.setProperty('--system-eighths',clap.bars.reduce((sum,[n])=>sum+n,0));
    line.append(rhythmTrack(clap,words));
   }else{
    const target=join?doc.createElement('strong'):line;ink(target,0,text.length);if(join)line.append(target);
   }
   if(cues.length)line.dataset.singing=cues.join('; ');
   if(clockMatches&&Number.isFinite(at)){
    line.tabIndex=0;line.setAttribute('role','button');line.dataset.time=at;
    line.title=[line.title,'Jump to this line'].filter(Boolean).join('. ');
    line.onclick=()=>{if(doc.getSelection()?.isCollapsed!==false)seek(at,instrumental);};
    line.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();seek(at,instrumental);}};
    rows.push({at,el:line});
   }
   return line;
  }
  visualLines(slide).forEach((group,i)=>{
   if(i)p.append(doc.createElement('br'));
   if(group[0][4]?.before){
    const cue=doc.createElement('span');cue.className='singer-stage-cue';cue.setAttribute('role','note');
    cue.textContent=group[0][4].before;p.append(cue,doc.createElement('br'));
   }
   if(group.length===1){
    const sung=segment(group[0]),exit=group[0][4]?.clapExit;
    if(!exit){p.append(sung);return;}
    // The first turnaround bar completes the last sung system. Keep the turnaround a separate seek target.
    const ending=doc.createElement('span');ending.className='singer-rhythm-ending';
    ending.style.setProperty('--system-eighths',Math.max(
     Number(sung.style.getPropertyValue('--system-eighths'))+exit.bars[0][0],exit.bars.slice(1).reduce((sum,[n])=>sum+n,0)));
    ending.append(sung,segment(['',exit.start,0,[],{claps:exit}],true));p.append(ending);
    return;
   }
   const phrase=doc.createElement('span');phrase.className='singer-phrase';
   group.forEach((row,j)=>{if(j)phrase.append(' ');phrase.append(segment(row));});
   p.append(phrase);
  });
  columns.append(p);
 }
 if(edition.endingNote&&columns.lastElementChild){
  const note=doc.createElement('small');note.className='singer-ending-note';
  note.setAttribute('role','note');note.textContent=edition.endingNote;columns.lastElementChild.append(note);
 }
 fragment.append(columns);
 if(edition.sourceLyrics)recordingCues(true);
 body.replaceChildren(fragment);body.scrollTop=0;
 return rows.sort((a,b)=>a.at-b.at);
}
async function copyLyrics(edition,doc){
 const html=songText(edition,'html'),plain=songText(edition,'plain'),win=doc.defaultView;
 if(win.ClipboardItem&&win.navigator.clipboard?.write){
  try{
   await win.navigator.clipboard.write([new win.ClipboardItem({
    'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})
   })]);return true;
  }catch{/* Sandboxed or older browsers may only support the synchronous copy event. */}
 }
 let wrote=false;
 const handler=e=>{if(e.clipboardData){e.preventDefault();e.clipboardData.setData('text/html',html);e.clipboardData.setData('text/plain',plain);wrote=true;}};
 doc.addEventListener('copy',handler);
 try{return doc.execCommand('copy')&&wrote;}finally{doc.removeEventListener('copy',handler);}
}
const api={audience,songText,slideLines,editionFor,hasRoles,displayHarmony,setMarkdown,render,copyLyrics};
root.MeleteFullPracticeSinger=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
