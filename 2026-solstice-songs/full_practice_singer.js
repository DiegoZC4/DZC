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
function slideText(slide,format){
 const br=format==='html'?'<br>':format==='md'?'  \n':'\n';
 return visualLines(slide).map(group=>{
  const runs=[];
  for(const [text,,join] of group){
   if(runs.length&&runs.at(-1)[1]===!!join)runs.at(-1)[0]+=' '+text;
   else runs.push([text,!!join]);
  }
  return runs.map(([text,join])=>text.split('\n').map(line=>{
   if(format==='html')return join?'<strong>'+escape(line)+'</strong>':escape(line);
   if(format==='md')return join?'**'+md(line)+'**':md(line);
   return line;
  }).join(br)).join(' ');
 }).join(br);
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
 for(const line of body.querySelectorAll('.singer-line[data-singing],.singer-line[data-entry-beat]')){
  const rhythm=beatHint(line.dataset.entryBeat),description=[rhythm,on&&line.dataset.singing].filter(Boolean).join('; ');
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
 for(const slide of edition.slides){
  const p=doc.createElement('p');p.className='singer-slide';
  function segment([text,at,join,ranges=[],entry]){
   if(text===edition.endingLine&&Number.isFinite(guideAt))at=guideAt;
   const line=doc.createElement('span');line.className='singer-line';
   if(entry?.beat){line.dataset.entryBeat=entry.beat;line.title=beatHint(line.dataset.entryBeat);}
   const ink=join?doc.createElement('strong'):line;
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
   let pos=0;const cues=[];
   for(const [from,to,role] of ranges){
    append(ink,text.slice(pos,from));
    const span=doc.createElement('span'),part=text.slice(from,to);
    span.className='singer-voice';span.dataset.role=role;append(span,part);ink.append(span);
    const name=root.MeleteFullPracticeChart.roles[role];
    cues.push(from===0&&to===text.length?name:name+': '+part.trim().replace(/\s+/g,' '));
    pos=to;
   }
   append(ink,text.slice(pos));
   if(cues.length)line.dataset.singing=cues.join('; ');
   if(join)line.append(ink);
   if(clockMatches&&Number.isFinite(at)){
    line.tabIndex=0;line.setAttribute('role','button');line.dataset.time=at;
    line.title=[line.title,'Jump to this line'].filter(Boolean).join('. ');
    line.onclick=()=>{if(doc.getSelection()?.isCollapsed!==false)seek(at);};
    line.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();seek(at);}};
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
   if(group.length===1){p.append(segment(group[0]));return;}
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
const api={audience,songText,editionFor,hasRoles,displayHarmony,setMarkdown,render,copyLyrics};
root.MeleteFullPracticeSinger=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
