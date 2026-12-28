/* Buildless reader. No third-party requests, telemetry, accounts or idle animation loop. */
'use strict';
const $ = id => document.getElementById(id);
const audio = $('audio');
const recording=document.documentElement.dataset.recording||'';
const embedded=$('book-manifest');
const bookId=document.documentElement.dataset.book||'unsong';
const lawful=bookId==='lawful';
const storageKey=bookId==='unsong'?'tachylexics-unsong-ten-v1':bookId+'-web-reader-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}'); } catch {}
saved.weeks ||= {};
let catalog, week, activeWord = null, wordNodes = new Map();
let rolling;
const packet = {referenceOccurrences:[]}, cueByWord = new Map(), mounting = new Map();
let attached = true, programmaticUntil = 0, showRemaining = false;
let readingBlock = null, scrollTimer, toastTimer, userScrollIntent = 0, mediaToken = 0, pendingTime = null;
let codec = saved.codec === 'mp3' || !audio.canPlayType('audio/webm; codecs="opus"') ? 'mp3' : 'opus';
let rate = Number(saved.rate) || 1, fontSize = Number(saved.fontSize) || 19, follow = saved.follow !== false;
const packetCache = new Map();
// Reuse the Sequences player's glyphs; the legacy storage key preserves saved progress.
const playIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5v14l11-7z"/></svg>';
const pauseIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 5h4v14H7zm6 0h4v14h-4z"/></svg>';
// Canonical Lucide sun/moon artwork, inlined for offline use.
const themeIcons = {
  light:'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2M20 12h2m-15.66 5.66-1.41 1.41m14.14-14.14-1.41 1.41"/></svg>',
  dark:'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/></svg>'
};
const deviceTheme = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const preference = ['light','dark'].includes(saved.theme) ? saved.theme : 'system';
  const theme = preference === 'system' ? (deviceTheme.matches ? 'dark' : 'light') : preference;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#181c1b' : '#f7f5ef';
  const target = theme === 'dark' ? 'light' : 'dark';
  $('theme-toggle').innerHTML = themeIcons[target];
  $('theme-toggle').setAttribute('aria-label','Switch to '+target+' theme');
  $('theme-toggle').title = 'Switch to '+target+' theme';
  $('theme-mode').value = preference;
}
function chooseTheme(theme) { saved.theme = theme; applyTheme(); persist(); }
$('theme-toggle').addEventListener('click',()=>chooseTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
$('theme-mode').addEventListener('change',()=>chooseTheme($('theme-mode').value));
deviceTheme.addEventListener('change',applyTheme);
applyTheme();
function persist() { try { if(recording&&(JSON.parse(localStorage.getItem(storageKey)||'{}').narration?.through||0)>(saved.narration?.through||0))return; localStorage.setItem(storageKey, JSON.stringify(saved)); } catch { toast('Device storage unavailable; progress cannot be saved.'); } }
function toast(text) { $('toast').textContent = text; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 3500); }
function resource(path) { return path; }
function duration(s) { s = Math.max(0, Math.round(s || 0)); return s >= 3600 ? Math.floor(s/3600)+':'+String(Math.floor(s%3600/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0') : Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); }
function syncPill(id, value, attr) { const parent = $(id), buttons = [...parent.querySelectorAll('button')]; for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset[attr] === value)); const selected=buttons.find(b=>b.dataset[attr]===value); if(!selected) return; const thumb=parent.querySelector('.thumb'); thumb.style.width=selected.offsetWidth+'px'; thumb.style.height=selected.offsetHeight+'px'; thumb.style.transform='translateX('+(selected.offsetLeft-3)+'px)'; }
function safeFetch(path,options) { return fetch(path,options).then(r=>{if(!r.ok) throw Error('Could not load '+path.split('?')[0]+' ('+r.status+').'); return readWordPacket(r);}); }
function progress() { return saved.weeks[week.id] ||= {}; }
// One interval in narration time, independent of UI frames and playback speed.
function createResumeClock() {
  const interval = 60;
  let checkpoint = 0;
  return {
    reset(seconds) {
      const next = Number(seconds);
      checkpoint = Number.isFinite(next) && next >= 0 ? next : 0;
    },
    due(seconds) {
      return Number.isFinite(seconds) && seconds >= checkpoint + interval;
    }
  };
}
const resumeClock = createResumeClock();
function savePosition(reason, target) {
  if (!week) return;
  const p=progress();
  if (reason==='text') {
    if (!readingBlock || p.block===readingBlock) return;
    p.block=readingBlock;
  } else {
    const explicit=reason==='seek';
    if (!explicit && (audio.error || audio.seeking || audio.readyState<1 || pendingTime!==null)) return;
    const t=explicit ? target : bookTime();
    if (!Number.isFinite(t) || t<0 || (!explicit && reason!=='end' && !resumeClock.due(t))) return;
    resumeClock.reset(t);
    p.time=t;
    // Do not restore the paragraph from before a seek or a background chapter change.
    if (attached || explicit) delete p.block;
    else if (readingBlock) p.block=readingBlock;
  }
  saved.lastWeek=week.id;
  persist();
}
function displayError(error) { $('status').textContent = error.message || String(error); }
// Pausing, scrubbing or switching files may cancel a queued play request normally.
function displayPlaybackError(error) { if(error?.name !== 'AbortError') displayError(error); }
function currentChapter(t) { if(!week) return null; return week.chapters.findLast(c=>c.start<=t) || week.chapters[0]; }
function updateStats() {
  if(!week)return;
  const m=week.audio[codec];$('codec-detail').textContent=(codec==='opus'?'Compact Opus':'Original-quality MP3')+' · '+Math.round(m.bytes/1e6)+' MB';
  $('download').href=m.path;$('download').download=week.label+'.'+(codec==='opus'?'webm':'mp3');$('download').hidden=false;
}
function setRate(value) { rate=Number(Math.max(.5,Math.min(3,value)).toFixed(2)); audio.playbackRate=rate; saved.rate=rate; const el=$('speed'); el.textContent=rate+'×';el.dataset.value=rate;el.setAttribute('aria-valuenow',rate);persist();updateStats(); }
function setFont(value) { fontSize=Math.max(14,Math.min(28,Math.round(value))); saved.fontSize=fontSize; document.documentElement.style.setProperty('--reader-size',fontSize+'px'); $('font-size').textContent=fontSize;$('font-size').dataset.value=fontSize;$('font-size').setAttribute('aria-valuenow',fontSize);persist(); }
function bindDrag(id, get, set, step, pixels, min, max) {
  const el=$(id);let start=null;
  const commit=v=>{v=Math.min(max,Math.max(min,v));if(Math.abs(v-get())>.00001){set(v);el.dispatchEvent(new Event('input',{bubbles:true}));}};
  el.addEventListener('pointerdown',e=>{if(e.button!==0)return;start={y:e.clientY,v:get(),id:e.pointerId};el.setPointerCapture(e.pointerId);e.preventDefault();});
  el.addEventListener('pointermove',e=>{if(!start)return;commit(start.v+Math.round((start.y-e.clientY)/pixels)*step);});
  const stop=()=>{start=null;};el.addEventListener('pointerup',stop);el.addEventListener('pointercancel',stop);el.addEventListener('lostpointercapture',stop);window.addEventListener('blur',stop);
  el.addEventListener('keydown',e=>{const delta=({ArrowUp:step,ArrowRight:step,ArrowDown:-step,ArrowLeft:-step})[e.key];if(delta){e.preventDefault();commit(get()+delta);}else if(e.key==='Home'){e.preventDefault();commit(min);}else if(e.key==='End'){e.preventDefault();commit(max);}});
}
function sliceAt(t) {return catalog.weeks.findLast(s=>!s.textOnly&&s.offsetMs<=t*1000)||catalog.weeks[0];}
function correction(s){return (week.audio[codec].cueAdjustMs?.[s.groupIndex??catalog.weeks.indexOf(s)]||0)/1000;}
function mediaTime(book){return Math.max(0,book+(window.volumeClock?startOfVolume():correction(sliceAt(book))));}
function bookTime(){
  if(pendingTime!==null)return pendingTime;
  const t=audio.currentTime||0;
  if(window.volumeClock)return Math.max(0,Math.min(week.duration,t-startOfVolume()));
  const s=catalog.weeks.findLast(s=>!s.textOnly&&s.offsetMs/1000+correction(s)<=t)||catalog.weeks[0];
  return Math.max(0,t-correction(s));
}
function partForBlock(id) {
  const n=Number(id?.split('-')[1]);
  if(id?.startsWith('section-'))return catalog.weeks.find(s=>s.chapters.some(c=>c.id===id));
  if(id?.startsWith('block-'))return catalog.weeks.find(s=>s.firstBlock<=n && n<=s.lastBlock);
}
function readLink() {
  const old=location.hash.match(/^#(week-\d\d)(?:@([\d.]+))?$/);
  if(old){const s=(catalog.groups||catalog.weeks).find(x=>x.id===old[1]),p=saved.weeks[old[1]]||{};
    if(s?.textOnly)return {time:initialPosition().time,block:s.chapters[0].id,textOnly:true};
    if(s)return {time:s.offsetMs/1000+Math.min(s.duration,Number(old[2]??p.time)||0),block:old[2]?null:p.block};}
  const at=location.hash.match(/^#t=([\d.]+)$/);
  if(at&&Number.isFinite(+at[1]))return {time:+at[1]};
  const text=partForBlock(location.hash.slice(1));
  if(text?.textOnly)return {time:initialPosition().time,block:location.hash.slice(1),textOnly:true};
  const chapter=week.chapters.find(c=>'#'+c.id===location.hash);
  if(chapter)return {time:chapter.start,block:chapter.id};
  return null;
}
function initialPosition(){
  if(saved.weeks.book)return {...saved.weeks.book};
  const old=(catalog.groups||catalog.weeks).find(s=>s.id===saved.lastWeek),p=saved.weeks[saved.lastWeek];
  return old&&p?{time:old.offsetMs/1000+Math.min(old.duration,Number(p.time)||0),block:p.block}:{time:0};
}
async function loadPart(s,signal){
  const data=s.group?await chapterPacket(s.groupPath,s.id):await fetchWordPacket(resource(s.packet),{signal});
  if(s.textOnly)return {...data,timings:[]};
  return window.volumeClock?volumePacket(data,s):data;
}
async function readPacket(s,signal) {
  if(!packetCache.has(s.packet)){
    const load=loadPart(s,signal).catch(e=>{packetCache.delete(s.packet);throw e;});
    packetCache.set(s.packet,load);
  }
  return packetCache.get(s.packet);
}
function mount(s){
  if(mounting.has(s.id))return mounting.get(s.id);
  const el=s.region;
  const job=(async()=>{
    const data=await readPacket(s);
    if(data.id!==(s.group||s.id)||data.timings.length!==s.timed)throw Error('Wrong chapter data for '+s.chapters[0].label);
    const template=document.createElement('template');template.innerHTML=data.html;
    const offset=s.sourceOffset??s.offsetMs;
    for(const b of template.content.querySelectorAll('[data-start]'))if(s.textOnly)b.removeAttribute('data-start');else b.dataset.start=(offset/1000+Number(b.dataset.start)).toFixed(3);
    for(const a of template.content.querySelectorAll('a.source-link')){
      const h=a.previousElementSibling;if(!h?.matches('h2[id^="section-"]'))continue;
      a.className='chapter-source';a.title='Read the original chapter (opens in a new tab)';a.replaceChildren(...h.childNodes);h.append(a);
    }
    for(const w of template.content.querySelectorAll('[data-w]'))wordNodes.set(+w.dataset.w,w);
    s.rows=data.timings.map(([i,t])=>{const start=offset+t;cueByWord.set(i,start);wordNodes.get(i).classList.add('timed');return [i,start];});
    el.replaceChildren(template.content);el.classList.remove('unloaded');el.removeAttribute('aria-busy');
    s.refBase=packet.referenceOccurrences.length;
    for(const note of data.references)referenceNotes.set(note.id,note);
    packet.referenceOccurrences.push(...data.referenceOccurrences);
    mountReferences(data,s.refBase);updatePlayback();
  })().catch(e=>{
    mounting.delete(s.id);el.removeAttribute('aria-busy');const retry=document.createElement('button');
    retry.textContent='Retry loading '+s.chapters[0].label;retry.onclick=()=>mount(s).catch(displayError);
    el.replaceChildren(retry);throw e;
  });
  mounting.set(s.id,job);return job;
}
async function goToPosition(p,restore=false) {
  const t=Math.max(0,Math.min(week.duration,Number(p.time)||0));
  const part=partForBlock(p.block)||sliceAt(t);
  if(part.textOnly){attached=false;if(!restore)audio.pause();}
  else if(!restore)seek(t);
  await mount(part);
  const target=$(p.block)||findWord(t)||$(currentChapter(t).id)||part.region;
  if(p.block || t>0)scrollToNode(target,'instant');
  readingBlock=p.block||target?.closest('[id^="block-"],h2[id]')?.id||null;
}
function renderContents() {
  const list=$('chapter-list');list.replaceChildren();
  for(const c of catalog.weeks.flatMap(s=>s.chapters)){
    const li=document.createElement('li'),b=document.createElement('button'),time=document.createElement('small');
    b.type='button';b.textContent=c.label;time.textContent=c.start===null?'Text only':duration(c.start);b.append(time);
    b.onclick=()=>{$('schedule-dialog').close();goToPosition({time:c.start,block:c.id}).catch(displayError);};
    li.append(b);list.append(li);
  }
  const marks=saved.importedPlaces||[];const target=$('places-list');target.replaceChildren();
  $('saved-places').hidden=!marks.length;
  for(const mark of marks){const li=document.createElement('li'),b=document.createElement('button'),time=document.createElement('small');
    b.type='button';b.textContent=mark.label;time.textContent=duration(mark.time);b.append(time);
    b.onclick=()=>{$('schedule-dialog').close();goToPosition({time:mark.time}).catch(displayError);};li.append(b);target.append(li);}
}
$('places-file').addEventListener('change',async e=>{try{
  const file=e.target.files[0];if(!week||!file||file.size>2_000_000)throw Error('Choose a Readalong places file.');
  const data=JSON.parse(await file.text()),book=bookId;
  if(data.format!=='readalong-web-places-v1'||!Array.isArray(data.books?.[book]))throw Error('This file has no places for this book.');
  const items=data.books[book];if(items.length>3000||items.some(x=>!x||typeof x.id!=='string'||x.id.length>180||
    typeof x.label!=='string'||x.label.length>640||!Number.isFinite(x.time)||x.time<0||x.time>week.duration+.5))throw Error('Invalid place in file.');
  const merged=new Map((saved.importedPlaces||[]).map(x=>[x.id,x]));for(const x of items)merged.set(x.id,{id:x.id,label:x.label,time:x.time});
  saved.importedPlaces=[...merged.values()];persist();renderContents();toast(items.length+' places available in Contents.');
}catch(err){toast(err.message);}finally{e.target.value='';}});
// The media source and range index use collection seconds. Everything the
// listener sees (including Media Session, text cues and bookmarks) is local.
function startOfVolume(){return catalog.volumeStartMs/1000}
function volumeWindow(){
  return {...catalog,weeks:catalog.weeks.map(s=>({...s,offsetMs:s.offsetMs+catalog.volumeStartMs}))};
}
function volumePacket(data,s){
  const h=s.chapters[0],title=document.createElement('h2');
  title.id=h.id;title.textContent=h.label;
  if(!data.html.startsWith('<h2 id="section-'))throw Error('Unexpected volume heading');
  return {...data,html:data.html.replace(/^<h2[^>]*>[\s\S]*?<\/h2>/,()=>title.outerHTML)};
}

// A WebM range stream need not emit "ended" at an interior boundary. Recheck
// after stalls/rate changes and don't mistake a bogus collection EOF for it.
let volumeTimer;
function boundVolume(){
  clearTimeout(volumeTimer);
  if(!week||audio.paused||audio.error||audio.seeking||!audio.readyState||pendingTime!==null)return;
  const remaining=startOfVolume()+week.duration-audio.currentTime;
  if(remaining< -2)return;
  if(remaining<.008){
    audio.pause();
    savePosition('seek',week.duration);
    updatePlayback();
  }else if(remaining<4){
    volumeTimer=setTimeout(boundVolume,Math.max(10,remaining*1000/audio.playbackRate));
  }
}

// Group packets share a media file and cue origin, but mount chapter by chapter.
function splitGroups(index){
  catalog.groups=catalog.weeks;
  catalog.weeks=catalog.groups.flatMap((g,groupIndex)=>g.chapters.map((c,j)=>{
    const [words,timed,firstBlock,lastBlock]=index[c.id];
    return {...g,groupIndex,group:g.id,groupPath:g.packet,sourceOffset:g.offsetMs,
      id:c.id,offsetMs:Math.round(c.start*1000),duration:(g.chapters[j+1]?.start??g.offsetMs/1000+g.duration)-c.start,
      words,timed,firstBlock,lastBlock,packet:g.packet+'?chapter='+c.id.slice(8),chapters:[c]};
  }));
}
// Existing offline copies can still contain whole, validated reading packets.
function slicePacket(data,id){
  const start=data.html.indexOf('<h2 id="'+id+'"');
  if(start<0)throw Error('Wrong text for '+id);
  const next=data.html.indexOf('<h2 id="section-',start+1);
  if(!start&&next<0)return data;
  const html=data.html.slice(start,next<0?undefined:next);
  const words=new Set(Array.from(html.matchAll(/ data-w="(\d+)"/g),m=>Number(m[1])));
  return {...data,html,timings:data.timings.filter(([i])=>words.has(i)),
    referenceOccurrences:data.referenceOccurrences.filter(r=>r.sectionId===id)};
}
async function chapterPacket(path,id){
  const url=path+(path.includes('?')?'&':'?')+'chapter='+id.slice(8);
  try{return slicePacket(await fetchWordPacket(url),id);}
  catch(err){
    // Only try saved copies, never start a second, multi-megabyte download.
    if(window.caches)for(const key of [wordClockURL(path),wordClockURL(path).replace('wc=2','wc=1'),path]){
      const old=await caches.match(key);
      if(old?.ok)return slicePacket(expandWordClock(await readWordPacket(old)),id);
    }
    throw err;
  }
}

async function loadCatalog() {
  $('search-open').disabled=true;
  if(document.documentElement.hasAttribute('data-gemini-only')&&!recording)throw Error('Missing narration edition.');
  catalog=embedded?JSON.parse(embedded.textContent):await safeFetch(recording+'book.json');
  if(catalog.edition!==(bookId==='unsong'?'unsong-original-complete-v1':bookId+'-complete-v1'))throw Error('Complete book manifest unavailable.');
  if(recording&&!catalog.geminiOnly)throw Error('Incomplete narration manifest.');
  const chapterIndex=$('chapter-index');
  if(chapterIndex)splitGroups(JSON.parse(chapterIndex.textContent));
  if(bookId==='unsong'){
    delete catalog.audio.mp3;
    codec='opus';
    saved.codec='opus';
    $('codec-pill').closest('.setting').style.display='none';
  }
  if(Number.isSafeInteger(catalog.volumeStartMs)){
    window.volumeClock=true;
    for(const type of ['timeupdate','play','playing','ratechange','pause','seeked','waiting'])
      audio.addEventListener(type,boundVolume);
    window.addEventListener('pagehide',()=>clearTimeout(volumeTimer));
  }
  week={id:'book',label:catalog.title,chapters:catalog.weeks.filter(s=>!s.textOnly).flatMap(s=>s.chapters),
    audio:catalog.audio,duration:catalog.duration};
  if(recording||!week.audio[codec])codec='opus';
  const linked=readLink(),p=linked||initialPosition();
  if(recording){
    if((saved.narration?.through||0)<=catalog.voicedThrough){
      // Retain a text anchor for places that used to lie in the other voice.
      if(p.time>week.duration&&!p.block){
        const i=saved.narration?.timeline?.findLastIndex(([ms])=>ms!=null&&ms<=p.time*1000);
        p.block=catalog.weeks[i]?.chapters[0].id;
      }
      saved.narration={through:catalog.voicedThrough,duration:catalog.duration};
    }
    p.time=Math.max(0,Math.min(week.duration,p.time||0));
  }
  resumeClock.reset(p.time);
  if(linked&&!linked.textOnly)savePosition('seek',Math.max(0,Math.min(week.duration,p.time)));
  const observer=new IntersectionObserver(entries=>{
    for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);mount(catalog.weeks.find(s=>s.region===e.target)).catch(displayError);}
  },{rootMargin:'1600px 0px'});
  for(const s of catalog.weeks){
    const el=document.createElement('section');el.className='book-part unloaded';el.dataset.part=s.id;
    el.style.setProperty('--length',s.words);el.setAttribute('aria-label',s.chapters[0].label);el.setAttribute('aria-busy','true');
    s.region=el;$('reader').append(el);
  }
  renderContents();updateSearchScope();$('search-open').disabled=false;$('share').disabled=false;
  try{
    rolling=await window.BookWindow?.attach({
      root:document.documentElement,startingAt:p.time,audio,rate:()=>rate,tell:toast,
      catalog:window.volumeClock?volumeWindow():catalog,
      position:window.volumeClock?()=>mediaTime(bookTime()):bookTime,
      switchMedia:async(t,playing)=>{
        codec=!recording&&!rolling?.enabled()&&week.audio.mp3&&saved.codec==='mp3'?'mp3':'opus';
        setAudio(window.volumeClock?t-startOfVolume():t);
        if(playing)await audio.play().catch(displayPlaybackError);
      }
    });
  }catch(e){$('window-status').textContent='Offline storage unavailable: '+e.message;}
  if(rolling?.enabled())codec='opus';
  // A detached scroll bookmark can refer to an entirely different chapter.
  // The shelf waits for the audio chapter, then restores independent text-mode
  // anchors. Explicit chapter links still win, even at a rounded audio seam.
  const t=Math.max(0,Math.min(week.duration,Number(p.time)||0));
  const requested='section-'+window.frameElement?.dataset.shelfChapter;
  const start=!linked&&partForBlock(requested)?{time:t,block:requested}:
    linked||partForBlock(p.block)?.textOnly||partForBlock(p.block)===sliceAt(t)?p:{time:t};
  pendingTime=t;
  try{
    await goToPosition(start,true);
  }catch(error){
    $('status').classList.add('error');
    throw error;
  }
  setAudio(t);
  // An observer created at scrollY=0 otherwise races the saved position and
  // constructs a second chapter behind the picker. Seeking, playback, search
  // and Contents mount their own targets without waiting for a scroll.
  function followScroll(){
    if(performance.now()<programmaticUntil&&performance.now()>=userScrollIntent)return;
    window.removeEventListener('scroll',followScroll);
    for(const s of catalog.weeks)if(!s.rows)observer.observe(s.region);
  }
  window.addEventListener('scroll',followScroll,{passive:true});
  $('status').textContent='';
}
function setAudio(time=0) {
  const media=week.audio[codec], token=++mediaToken;
  pendingTime=Math.max(0,Math.min(Number(time)||0,media.duration));audio.pause();$('play').disabled=false;
  const once=()=>{audio.removeEventListener('loadedmetadata',once);if(token!==mediaToken)return;
    audio.currentTime=mediaTime(pendingTime??0);pendingTime=null;audio.playbackRate=rate;updatePlayback();};
  audio.addEventListener('loadedmetadata',once);
  if(rolling?.enabled()){rolling.open(mediaTime(pendingTime));rolling.refresh();}
  else{rolling?.close();audio.src=resource(media.path);audio.load();}
  audio.playbackRate=rate;
  $('seek').max=media.duration;$('chapter-ticks').replaceChildren();
  for(const c of week.chapters.slice(1)){const tick=document.createElement('i');tick.style.left=100*c.start/media.duration+'%';$('chapter-ticks').append(tick);}
  updateStats();updatePlayback();
  if('mediaSession'in navigator)navigator.mediaSession.metadata=new MediaMetadata({title:week.label,artist:catalog.narrator||'Matt Arnold',album:catalog.authors||'Scott Alexander'});
}
function seek(value) {
  if(!week)return;const t=Math.max(0,Math.min(Number(value)||0,week.audio[codec].duration));
  if(audio.readyState>0){pendingTime=null;audio.currentTime=mediaTime(t);}else pendingTime=t;
  rolling?.moved(mediaTime(t));
  mount(sliceAt(t)).catch(displayError);updatePlayback();savePosition('seek',t);
}
async function togglePlay() { if(!week||$('play').disabled)return;if(audio.paused){try{await audio.play();}catch(e){displayPlaybackError(e);}}else audio.pause(); }
function scrollToNode(node, behavior='smooth') { if(!node)return;programmaticUntil=performance.now()+900;node.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':behavior}); }
function findWord(t) {
  const times=sliceAt(t).rows||[];let lo=0,hi=times.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(times[mid][1]<=t*1000)lo=mid+1;else hi=mid;}
  const row=times[lo-1];return row&&t*1000-row[1]<1800?wordNodes.get(row[0]):null;
}
function readingBottom() { return document.querySelector('.transport').getBoundingClientRect().top-16; }
function returnControl() { if(!activeWord||!follow){$('return-audio').hidden=true;return;}const rect=activeWord.getBoundingClientRect();const outside=rect.top<65||rect.bottom>readingBottom();$('return-audio').hidden=!outside||attached;$('return-audio').setAttribute('aria-label',rect.top<65?'Return up to narration':'Return down to narration');$('return-audio').querySelector('svg').style.transform=rect.top<65?'':'rotate(180deg)'; }
function updatePlayback() {
  if(!week)return;const t=bookTime(),d=week.duration;
  if(!audio.paused&&!sliceAt(t).rows)mount(sliceAt(t)).catch(displayError);
  $('seek').value=t;$('elapsed').textContent=duration(t);
  $('time').textContent=showRemaining?'−'+duration((d-t)/rate):duration(d);
  $('time').setAttribute('aria-label',showRemaining?'Show total audio duration':'Show remaining listening time at '+rate+'×');
  $('time').title=showRemaining?'Remaining at '+rate+'× · tap for total duration':'Total duration · tap for remaining listening time';
  $('seek').setAttribute('aria-valuetext',duration(t)+' of '+duration(d));
  $('seek-progress').style.width=(d>0?100*Math.min(t,d)/d:0)+'%';
  const chapter=currentChapter(t);$('playing-chapter').textContent=chapter?.label||week.label;
  const current=findWord(t);if(current!==activeWord){activeWord?.classList.remove('active');activeWord=current;activeWord?.classList.add('active');if(activeWord&&!audio.paused&&follow&&attached&&!document.hidden){const rect=activeWord.getBoundingClientRect();if(rect.top<70||rect.bottom>readingBottom())scrollToNode(activeWord);}}
  returnControl();
  if('mediaSession'in navigator&&navigator.mediaSession.setPositionState&&d>0){try{navigator.mediaSession.setPositionState({duration:d,position:Math.min(t,d),playbackRate:rate});}catch{}}
}
function syncPlay(){const playing=!audio.paused;$('play').innerHTML=playing?pauseIcon:playIcon;$('play').setAttribute('aria-label',playing?'Pause':'Play');if('mediaSession'in navigator)navigator.mediaSession.playbackState=playing?'playing':'paused';}
async function copy(text){try{await navigator.clipboard.writeText(text);toast('Link copied.');}catch{window.prompt('Copy this link:',text);}}

/* Reviewed references travel with each released packet, never with a global spoiler index. */
let referenceNotes = new Map(), referenceFocusNodes = [], referenceOrigin = null;
let referenceSection = null, selectedLookup = '', selectionTimer;
// Retire only the old reference preferences, not the saved reading position.
for(const key of ['referenceDensity','referenceConfidence','referenceUsefulness','references','hiddenReferences'])delete saved[key];
function* chapterReferences(occurrences){
  const seen=new Set();
  for(const [index,occurrence] of occurrences.entries()){
    const key=occurrence.sectionId+'|'+occurrence.referenceId;
    if(seen.has(key))continue;
    seen.add(key);
    yield [index,occurrence]; // Search and markers must use the original packet index.
  }
}
const referenceKinds = {history:'History / real people',scripture:'Biblical text',tradition:'Religious tradition',literature:'Literature',science:'Science / mathematics',fiction:'Fictional worldbuilding'};
const referenceStatuses = {real:'Real-world source',adapted:'Adapted in Unsong',invented:'Unsong invention',allusion:'Source allusion',uncertain:'Connection uncertain'};
const referenceIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/></svg>';
function referenceElement(tag, className, text) {
  const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;
}
function sourceAnchor(source) {
  const url=source.locatorUrl || source.url;
  if(!url || new URL(url).protocol!=='https:')return null;
  const a=referenceElement('a','',source.title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';
  a.dataset.canonicalUrl=source.url;a.dataset.sourceTitle=source.title;a.dataset.passageLocator=source.locator;a.dataset.locatorUrl=url;
  return a;
}
function clearReferenceFocus() {
  referenceFocusNodes.forEach(n=>n.classList.remove('reference-focus'));referenceFocusNodes=[];
  $('reader').querySelector('[aria-current="true"].reference-mark')?.removeAttribute('aria-current');
}
function sectionAtReadingPosition() {
  const headings=[...$('reader').querySelectorAll('h2[id^="section-"]')];
  return (headings.findLast(h=>h.getBoundingClientRect().top<Math.min(innerHeight*.3,240)) || headings[0])?.id;
}
function renderNearby(sectionId) {
  referenceSection=sectionId;
  const chapter=week?.chapters.find(c=>c.id===sectionId);
  $('reference-nearby-label').textContent=chapter?'References · '+chapter.label:'References in this chapter';
  const list=$('reference-nearby-list');list.replaceChildren();
  for(const [,occurrence] of chapterReferences(packet.referenceOccurrences)){
    if(occurrence.sectionId!==sectionId)continue;
    const note=referenceNotes.get(occurrence.referenceId);if(!note)continue;
    const button=referenceElement('button','',note.title);button.type='button';button.dataset.referenceId=note.id;
    button.addEventListener('click',()=>showReference(note.id,occurrence));list.append(button);
  }
  if(!list.childElementCount)list.append(referenceElement('p','muted small','No references in this chapter.'));
}
function setReferencePanel(open, origin=null) {
  const wasOpen=!$('reference-panel').hidden;
  const anchor=origin?.closest('#reader [id]') || referenceOrigin?.closest('#reader [id]');
  const before=anchor?.isConnected?anchor.getBoundingClientRect().top:null;
  if(origin)referenceOrigin=origin;
  $('reference-panel').hidden=!open;document.body.classList.toggle('references-open',open);
  if(open){attached=false;$('lookup-selection').hidden=true;}
  if(open!==wasOpen && before!==null){
    programmaticUntil=performance.now()+400;
    requestAnimationFrame(()=>{if(anchor?.isConnected)window.scrollBy({top:anchor.getBoundingClientRect().top-before,behavior:'instant'});});
  }
  if(open){$('reference-heading').focus({preventScroll:true});}
  else{
    clearReferenceFocus();
    (referenceOrigin?.isConnected&&!referenceOrigin.hidden?referenceOrigin:$('search-open')).focus({preventScroll:true});
  }
}
function showReference(id, occurrence=null, trigger=null) {
  const note=referenceNotes.get(id);if(!note)return;
  occurrence ||= packet.referenceOccurrences.find(o=>o.referenceId===id && o.sectionId===referenceSection) || packet.referenceOccurrences.find(o=>o.referenceId===id);
  const marker=trigger || $('reader').querySelector('.reference-mark[data-occurrence="'+packet.referenceOccurrences.indexOf(occurrence)+'"]');
  clearReferenceFocus();marker?.setAttribute('aria-current','true');
  if(occurrence && occurrence.firstWord!==null){
    for(let i=occurrence.firstWord;i<=occurrence.lastWord;i++){const n=wordNodes.get(i);if(n){n.classList.add('reference-focus');referenceFocusNodes.push(n);}}
  }
  const detail=$('reference-detail');detail.replaceChildren();detail.dataset.referenceId=id;
  $('reference-heading').textContent=note.title;
  const badges=referenceElement('div','reference-badges');
  badges.append(referenceElement('span','reference-badge',referenceKinds[note.kind]));
  const status=referenceElement('span','reference-badge',referenceStatuses[note.status]);status.dataset.status=note.status;badges.append(status);
  detail.append(badges,referenceElement('p','reference-summary',note.summary));
  if(note.inStory){const here=referenceElement('p','reference-story');here.append(referenceElement('strong','','In this passage: '),document.createTextNode(note.inStory));detail.append(here);}
  const sources=referenceElement('ul','reference-source-list');
  for(const source of note.sources){
    const a=sourceAnchor(source);if(!a)continue;
    const url=new URL(a.href),pageLevel=!url.hash && !/biblehub\.com$/.test(url.hostname);
    const locator=(pageLevel?'Full-page link · ':'')+source.locator;
    const li=document.createElement('li');li.append(a,referenceElement('small','',locator));sources.append(li);
  }
  detail.append(sources);
  detail.append(referenceElement('p','reference-footnote','Editorial annotation, not Scott’s. '+(note.verifiedOn?'Source check '+note.verifiedOn:'Suggested reference; source check incomplete')+'. Links open separately; external pages may contain spoilers.'));
  renderNearby(occurrence?.sectionId || sectionAtReadingPosition());setReferencePanel(true,marker);$('reference-panel').scrollTop=0;
}
function mountReferences(data,base) {
  for(const [i,occurrence] of chapterReferences(data.referenceOccurrences)){const index=base+i;
    const note=referenceNotes.get(occurrence.referenceId);if(!note)continue;
    const target=occurrence.lastWord===null?$(occurrence.blockId):wordNodes.get(occurrence.lastWord);if(!target)continue;
    const marker=sourceAnchor(note.sources[0]);if(!marker)continue;
    marker.className='reference-mark';marker.innerHTML=referenceIcon;marker.dataset.referenceId=note.id;marker.dataset.occurrence=index;
    marker.setAttribute('aria-label','Reference: '+note.title);marker.title=note.title;
    marker.setAttribute('aria-controls','reference-panel');
    if(occurrence.lastWord===null)target.append(marker);else target.after(marker);
  }
  if(referenceSection)renderNearby(referenceSection);
  $('reference-provenance').textContent=JSON.stringify([...referenceNotes.values()]);
  selectedLookup='';$('lookup-selection').hidden=true;
}

/* Search indexes every chapter and reference only when the reader asks. */
let searchGeneration=0,searchRun=0,searchBuild=null,searchTimer=null;
let searchMatches=[],searchLimit=40,searchNeedle='';
const searchIndexes=new Map();
function searchFold(text) {
  return text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/ς/g,'σ').replace(/[‘’]/g,"'").replace(/[‐‑‒–—]/g,'-').replace(/\s+/g,' ');
}
// Keep original character offsets for highlighting smart quotes/diacritics
// without replacing the novel's text or altering any word-timing anchors.
function searchProjection(text) {
  let folded='',offset=0;const starts=[],ends=[];
  for(const character of text){
    const value=searchFold(character);
    for(let i=0;i<value.length;i++){
      if(value[i]===' '&&folded.endsWith(' '))continue;
      folded+=value[i];starts.push(offset);ends.push(offset+character.length);
    }
    offset+=character.length;
  }
  return {text:folded,starts,ends};
}
function searchTextSegments(block) {
  const segments=[],walker=document.createTreeWalker(block,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);let node;
  while((node=walker.nextNode())){
    if(node.nodeType===Node.TEXT_NODE)segments.push({node,text:node.textContent});
    else if(node.tagName==='BR')segments.push({node,text:'\n'});
  }
  return segments;
}
function updateSearchScope() { $('search-scope').textContent='All '+catalog.weeks.flatMap(s=>s.chapters).length+(lawful?' episodes':bookId==='unsong'?' chapters and interludes':' chapters'); }
function cancelSearchWork() {
  clearTimeout(searchTimer);searchRun++;searchBuild?.controller.abort();searchBuild=null;
  $('search-results').setAttribute('aria-busy','false');
}
function resetSearch() {
  cancelSearchWork();searchGeneration++;searchIndexes.clear();searchMatches=[];
  $('search-results').replaceChildren();$('search-more').hidden=true;$('search-retry').hidden=true;
  $('search-status').textContent='';$('search-status').dataset.state='idle';
}
function indexSearchPacket(reading,data) {
  const template=document.createElement('template');template.innerHTML=data.html;
  const entries=[],locations=new Map(),chapters=new Map(reading.chapters.map(c=>[c.id,c]));
  let chapter=null,order=0;
  for(const block of template.content.querySelectorAll('h2[id^="section-"],[id^="block-"]')){
    if(chapters.has(block.id))chapter=chapters.get(block.id);
    if(!chapter)continue;
    const text=searchTextSegments(block).map(part=>part.text).join(''),entry={kind:'text',weekId:reading.id,chapter:chapter.label,sectionId:chapter.id,blockId:block.id,text,order:order++};
    entry.folded=searchFold(text);entries.push(entry);locations.set(block.id,entry);
  }
  const notes=new Map((data.references||[]).map(note=>[note.id,note]));
  for(const [index,occurrence] of chapterReferences(data.referenceOccurrences||[])){
    const note=notes.get(occurrence.referenceId),place=locations.get(occurrence.blockId)||locations.get(occurrence.sectionId);
    if(!note||!place)continue;
    const fields=[note.summary,note.inStory,referenceKinds[note.kind],referenceStatuses[note.status],...(note.terms||[]),...(note.sources||[]).flatMap(source=>[source.title,source.locator])].filter(Boolean);
    const text=[note.title,...fields].join('\n');
    entries.push({...place,kind:'reference',referenceId:note.id,occurrence:index,title:note.title,fields,text,folded:searchFold(text)});
  }
  return entries.sort((a,b)=>a.order-b.order||Number(a.kind==='reference')-Number(b.kind==='reference'));
}
function getSearchIndex() {
  if(searchBuild)return searchBuild.promise;
  const readings=navigator.onLine&&catalog.groups?catalog.groups:catalog.weeks,generation=searchGeneration;
  const job={controller:new AbortController()};searchBuild=job;
  job.promise=(async()=>{
    if(bookId!=='unsong'&&navigator.onLine){
      const groups=await safeFetch(catalog.search||'search.json',{signal:job.controller.signal});
      if(groups.length!==readings.length)throw Error('Search index is from a different edition.');
      return groups.flatMap((g,i)=>{const s=readings[i],c=s.chapters[0];
        return g.map(([blockId,text],order)=>({kind:'text',weekId:s.id,chapter:c.label,sectionId:c.id,blockId,text,folded:searchFold(text),order}));});
    }
    for(const reading of readings){
      if(!searchIndexes.has(reading.id)){
        let data;try{data=await readPacket(reading);}catch(e){if(!navigator.onLine){$('search-scope').textContent='Offline · saved text only';continue;}throw e;}
        if(job.controller.signal.aborted||generation!==searchGeneration)throw new DOMException('Search cancelled','AbortError');
        const entries=indexSearchPacket(reading,data);
        if(catalog.groups)for(const entry of entries){
          entry.weekId=entry.sectionId;
          if(entry.kind==='reference')entry.occurrence=data.referenceOccurrences.slice(0,entry.occurrence).filter(o=>o.sectionId===entry.sectionId).length;
        }
        searchIndexes.set(reading.id,entries);
        // Yield between packets so typing/closing stays responsive on phones.
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(job.controller.signal.aborted||generation!==searchGeneration)throw new DOMException('Search cancelled','AbortError');
    }
    return readings.flatMap(reading=>searchIndexes.get(reading.id)||[]);
  })().finally(()=>{if(searchBuild===job)searchBuild=null;});
  return job.promise;
}
function searchSnippet(text,needle) {
  const projection=searchProjection(text),at=projection.text.indexOf(needle),fragment=document.createDocumentFragment();
  const first=at<0?0:projection.starts[at],last=at<0?0:projection.ends[at+needle.length-1];
  const start=Math.max(0,first-75),end=Math.min(text.length,Math.max(last+100,start+190));
  if(start)fragment.append(document.createTextNode('…'));
  let cursor=start,match=at;
  while(match>=0){
    const from=projection.starts[match],to=projection.ends[match+needle.length-1];
    if(from>=end)break;
    if(from>=cursor){fragment.append(document.createTextNode(text.slice(cursor,from)),referenceElement('mark','',text.slice(from,to)));cursor=to;}
    match=projection.text.indexOf(needle,match+needle.length);
  }
  fragment.append(document.createTextNode(text.slice(cursor,end)));
  if(end<text.length)fragment.append(document.createTextNode('…'));
  return fragment;
}
function renderSearchResults() {
  const list=$('search-results');list.replaceChildren();
  for(const entry of searchMatches.slice(0,searchLimit)){
    const reading=catalog.weeks.find(w=>w.id===entry.weekId&&w.available);if(!reading)continue;
    const li=document.createElement('li'),button=referenceElement('button','search-result');button.type='button';
    button.dataset.searchKind=entry.kind;button.dataset.searchWeek=entry.weekId;button.dataset.searchBlock=entry.blockId;
    if(entry.referenceId)button.dataset.searchReference=entry.referenceId;
    button.append(referenceElement('span','search-result-location',entry.chapter+(entry.kind==='reference'?' · Reference':'')));
    if(entry.title){const title=referenceElement('span','search-result-title');title.append(searchSnippet(entry.title,searchNeedle));button.append(title);}
    // A title/alias-only match still needs explanatory context, not a repeated
    // keyword. Prefer matching prose; otherwise show the annotation's summary.
    const context=entry.fields?.slice(0,2).find(field=>field.length>40&&searchFold(field).includes(searchNeedle))||entry.fields?.[0]||entry.text;
    const snippet=referenceElement('span','search-result-snippet');snippet.append(searchSnippet(context,searchNeedle));button.append(snippet);
    button.addEventListener('click',()=>openSearchResult(entry).catch(error=>toast(error.message)));
    li.append(button);list.append(li);
  }
  const remaining=searchMatches.length-searchLimit;
  $('search-more').hidden=remaining<=0;$('search-more').textContent='Show '+Math.min(40,remaining)+' more';
}
async function runSearch() {
  clearTimeout(searchTimer);const run=++searchRun,query=$('search-query').value.trim(),needle=searchFold(query).trim();
  $('search-external').hidden=!query;
  $('search-wikipedia').href='https://en.wikipedia.org/w/index.php?search='+encodeURIComponent(query);
  $('search-biblehub').href='https://biblehub.com/biblemenus/search.php?q='+encodeURIComponent(query);
  $('search-results').replaceChildren();$('search-more').hidden=true;$('search-retry').hidden=true;searchLimit=40;
  if(!needle){$('search-status').textContent='';$('search-status').dataset.state='idle';return;}
  $('search-results').setAttribute('aria-busy','true');$('search-status').textContent='Searching the book…';$('search-status').dataset.state='loading';
  try{
    const entries=await getSearchIndex();if(run!==searchRun||!$('search-dialog').open)return;
    searchNeedle=needle;searchMatches=entries.filter(entry=>entry.folded.includes(needle));
    const passages=searchMatches.filter(entry=>entry.kind==='text').length,references=searchMatches.length-passages;
    $('search-status').textContent=[[passages,'passage'],[references,'reference']].filter(([n])=>n)
      .map(([n,label])=>n+' '+label+(n===1?'':'s')).join(' · ')||'No matches in these readings.';
    $('search-status').dataset.state='ready';renderSearchResults();
  }catch(error){
    if(run!==searchRun||error.name==='AbortError')return;
    $('search-status').textContent='Couldn’t load every released reading. Retry to search the complete set.';
    $('search-status').dataset.state='error';$('search-retry').hidden=false;
  }finally{if(run===searchRun)$('search-results').setAttribute('aria-busy','false');}
}
function openSearch(query) {
  if(!catalog)return;
  if(!$('reference-panel').hidden)setReferencePanel(false);
  attached=false;$('lookup-selection').hidden=true;
  if(query!==undefined)$('search-query').value=query;
  updateSearchScope();$('search-dialog').showModal();$('search-open').setAttribute('aria-expanded','true');
  $('search-query').focus({preventScroll:true});runSearch();
}
function highlightSearchPassage(block,needle) {
  for(const node of $('reader').querySelectorAll('.search-hit'))node.classList.remove('search-hit');
  const segments=searchTextSegments(block),projection=searchProjection(segments.map(part=>part.text).join('')),index=projection.text.indexOf(needle);
  if(index<0)return block;
  const start=projection.starts[index],end=projection.ends[index+needle.length-1];
  let offset=0,target=null;
  for(const {node,text} of segments){
    const next=offset+text.length;
    if(node.nodeType===Node.TEXT_NODE&&offset<end&&next>start){const word=node.parentElement.closest('[data-w]');if(word){word.classList.add('search-hit');target ||= word;}}
    offset=next;
  }
  return target||block;
}
async function openSearchResult(entry) {
  const part=catalog.weeks.find(w=>w.id===entry.weekId);if(!part)return;
  const needle=searchNeedle;$('search-dialog').close();await mount(part);
  await new Promise(requestAnimationFrame);attached=false;
  const block=$(entry.blockId)||$(entry.sectionId);if(!block)return;
  const target=entry.kind==='text'?highlightSearchPassage(block,needle):block;
  scrollToNode(target,'instant');readingBlock=block.id;savePosition('text');
  if(entry.kind==='reference')showReference(entry.referenceId,packet.referenceOccurrences[part.refBase+entry.occurrence]);
  else{$('reader').focus({preventScroll:true});clearReferenceFocus();}
}
$('search-open').addEventListener('click',()=>openSearch());
$('search-from-reference').addEventListener('click',()=>openSearch());
$('search-dialog').addEventListener('close',()=>{cancelSearchWork();$('search-open').setAttribute('aria-expanded','false');});
$('search-query').addEventListener('input',()=>{
  clearTimeout(searchTimer);searchRun++;$('search-results').replaceChildren();$('search-more').hidden=true;
  $('search-status').textContent='';$('search-status').dataset.state='pending';searchTimer=setTimeout(runSearch,140);
});
$('search-form').addEventListener('submit',e=>{e.preventDefault();runSearch();});
$('search-query').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();$('search-dialog').close();}});
$('search-more').addEventListener('click',()=>{searchLimit+=40;renderSearchResults();});
$('search-retry').addEventListener('click',runSearch);
$('reader').addEventListener('click',e=>{
  const marker=e.target.closest('.reference-mark');if(!marker || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button!==0)return;
  e.preventDefault();if(window.getSelection()?.toString())return;
  showReference(marker.dataset.referenceId,packet.referenceOccurrences[Number(marker.dataset.occurrence)],marker);
});
$('references-close').addEventListener('click',()=>setReferencePanel(false));
$('lookup-selection').addEventListener('pointerdown',e=>e.preventDefault());
$('lookup-selection').addEventListener('click',()=>openSearch(selectedLookup));
document.addEventListener('selectionchange',()=>{
  clearTimeout(selectionTimer);selectionTimer=setTimeout(()=>{
    const selection=window.getSelection(),text=selection?.toString().trim() || '';
    const inReader=selection?.anchorNode&&selection?.focusNode&&$('reader').contains(selection.anchorNode)&&$('reader').contains(selection.focusNode);
    if(inReader&&text&&text.length<=180){selectedLookup=text;$('lookup-selection').hidden=false;}
    else $('lookup-selection').hidden=true;
  },120);
});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&!$('reference-panel').hidden){e.preventDefault();setReferencePanel(false);}});
for(const name of ['schedule','settings','subscribe'])$(name+'-open').addEventListener('click',()=>{$(name+'-dialog').showModal();if(name==='settings')syncPill('codec-pill',codec,'codec');});
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
function chooseCodec(value){if(codec===value||!week||!week.audio[value])return;if(rolling?.enabled()){toast('Offline listening uses compact Opus.');return;}const time=bookTime(),playing=!audio.paused;codec=value;saved.codec=codec;persist();syncPill('codec-pill',codec,'codec');setAudio(time);if(playing)audio.play().catch(displayPlaybackError);}
$('codec-pill').addEventListener('click',()=>chooseCodec(codec==='opus'?'mp3':'opus'));
$('codec-pill').addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();chooseCodec(e.key==='ArrowLeft'?'opus':'mp3');}});
$('follow').addEventListener('click',()=>{follow=!follow;saved.follow=follow;persist();$('follow').textContent=follow?'On':'Off';$('follow').setAttribute('aria-pressed',String(follow));attached=follow;returnControl();});
$('play').addEventListener('click',togglePlay);$('back').addEventListener('click',()=>seek(bookTime()-15));$('forward').addEventListener('click',()=>seek(bookTime()+15));$('time').addEventListener('click',()=>{showRemaining=!showRemaining;updatePlayback();});
let wasPlaying=false;$('seek').addEventListener('pointerdown',()=>{wasPlaying=!audio.paused;audio.pause();});$('seek').addEventListener('input',()=>seek(Number($('seek').value)));$('seek').addEventListener('change',()=>{if(wasPlaying)audio.play().catch(displayPlaybackError);wasPlaying=false;});$('seek').addEventListener('pointercancel',()=>{wasPlaying=false;});
$('return-audio').addEventListener('click',()=>{attached=true;scrollToNode(activeWord);$('return-audio').hidden=true;});
$('share').addEventListener('click',()=>{if(week)copy(new URL(location.pathname+'#t='+bookTime().toFixed(2),location.origin).href);});
$('copy-feed').addEventListener('click',()=>copy($('copy-feed').dataset.feed));
let textDown=null;
$('reader').addEventListener('pointerdown',e=>{textDown={x:e.clientX,y:e.clientY};});
$('reader').addEventListener('click',e=>{const word=e.target.closest('.timed');if(!word||e.target.closest('a')||!textDown||Math.hypot(e.clientX-textDown.x,e.clientY-textDown.y)>8||window.getSelection()?.toString())return;const t=cueByWord.get(+word.dataset.w);if(t!==undefined){attached=true;seek(t/1000);audio.play().catch(displayPlaybackError);}});
for(const event of ['wheel','touchmove'])window.addEventListener(event,()=>{userScrollIntent=performance.now()+600;if(follow)attached=false;},{passive:true});
window.addEventListener('scroll',()=>{if(performance.now()>programmaticUntil&&performance.now()<userScrollIntent)attached=false;returnControl();clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{const el=document.elementFromPoint(Math.min(innerWidth-20,Math.max(20,innerWidth/2)),Math.min(innerHeight/2,200));const block=el?.closest('#reader [id]');if(block){readingBlock=block.id;if(!attached||performance.now()<userScrollIntent)savePosition('text');}},300);},{passive:true});
window.addEventListener('keydown',e=>{const editing=e.target.closest('textarea,[contenteditable=true],input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button])');if(editing||document.querySelector('dialog[open]'))return;if(e.code==='Space'){e.preventDefault();e.stopPropagation();if(!e.repeat)togglePlay();}else if(e.target===document.body&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();seek(bookTime()+(e.key==='ArrowLeft'?-15:15));}},{capture:true});
document.addEventListener('pointerup',e=>{const b=e.target.closest('button');if(b)queueMicrotask(()=>b.blur());});
audio.addEventListener('timeupdate',()=>{if(!audio.paused)savePosition();if(!document.hidden)updatePlayback();});
audio.addEventListener('play',syncPlay);audio.addEventListener('pause',()=>{syncPlay();savePosition();});
audio.addEventListener('ended',()=>{syncPlay();savePosition('end');if(recording&&catalog.voicedThrough<catalog.weeks.length)toast('Narration ends at chapter '+catalog.voicedThrough+'. The rest is available as text.');});
audio.addEventListener('error',()=>{if(audio.getAttribute('src')){$('status').textContent='Audio could not load. Try the other format in Reader settings, or reload after encoding finishes.';syncPlay();}});
document.addEventListener('visibilitychange',()=>{savePosition();if(!document.hidden)updatePlayback();});window.addEventListener('pagehide',savePosition);
window.addEventListener('hashchange',()=>{if(week){const p=readLink();if(p)goToPosition(p).catch(displayError);}});
window.addEventListener('resize',()=>{if($('settings-dialog').open)syncPill('codec-pill',codec,'codec');});
if('mediaSession'in navigator){for(const[action,handler]of Object.entries({play:()=>audio.play().catch(displayPlaybackError),pause:()=>audio.pause(),seekbackward:d=>seek(bookTime()-(d.seekOffset||15)),seekforward:d=>seek(bookTime()+(d.seekOffset||15)),seekto:d=>seek(d.seekTime)})){try{navigator.mediaSession.setActionHandler(action,handler);}catch{}}}
bindDrag('speed',()=>rate,setRate,.05,6,.5,3);bindDrag('font-size',()=>fontSize,setFont,1,8,14,28);setRate(rate);setFont(fontSize);$('follow').textContent=follow?'On':'Off';$('follow').setAttribute('aria-pressed',String(follow));
new ResizeObserver(entries=>{document.documentElement.style.setProperty('--player-height',entries[0].target.getBoundingClientRect().height+'px');}).observe(document.querySelector('.transport'));
loadCatalog().catch(displayError);

// Zero means unmatched, not a simultaneous start. Avoid bitwise truncation of
// decoded JavaScript numbers (and reject a partial or overlong final integer).
function clockDeltas(bytes,count) {
  if(!Number.isSafeInteger(count)||count<0||count>bytes.length)throw Error('Invalid word count');
  const out=[];
  let n=0,factor=1;
  for(const b of bytes){
    n+=(b&127)*factor;
    if(b>=128){
      factor*=128;
      if(factor>2**49)throw Error('Oversized word delta');
      continue;
    }
    if((factor!==1&&!b)||!Number.isSafeInteger(n))throw Error('Invalid word delta');
    out.push(n===0?null:n-1);
    n=0;factor=1;
  }
  if(factor!==1||out.length!==count)throw Error('Word clock length mismatch');
  return out;
}

function inlineDeltas(s) {
  const colon=s.indexOf(':');
  if(colon<1)throw Error('Invalid inline clock');
  return clockDeltas(Uint8Array.from(atob(s.slice(colon+1)),c=>c.charCodeAt(0)),Number(s.slice(0,colon)));
}

async function readWordPacket(response) {
  const type=response.type==='application/octet-stream'||response.headers?.get('Content-Type')?.split(';')[0]==='application/octet-stream';
  if(!type)return response.json?response.json():JSON.parse(await response.text());
  const data=await response.arrayBuffer(),view=new DataView(data);
  if(view.byteLength<8||view.getUint32(0)!==0x57434232)throw Error('Invalid binary chapter');
  const length=view.getUint32(4,true);
  const p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(data,8,length)));
  p.wordClock[3]=clockDeltas(new Uint8Array(data,8+length),p.wordClock[3]);
  return p;
}

// Chapter packets without a clock are existing editions with explicit [word, ms] pairs.
function expandWordClock(packet) {
  if (!packet.wordClock) return packet;
  const [first,base,unit,raw,jumps]=packet.wordClock;
  const deltas=typeof raw==='string'?inlineDeltas(raw):raw;
  if (packet.timings || ![first,base,unit].every(Number.isSafeInteger) ||
      first<0 || unit<1 || !Array.isArray(deltas)) throw Error('Invalid word clock');
  let ms=base,offset=first;
  const cues=[];
  deltas.forEach((dt,index)=>{
    if (jumps && Object.hasOwn(jumps,index)) {
      if (!Number.isSafeInteger(jumps[index]) || jumps[index]<0) throw Error('Invalid word ID');
      offset=jumps[index]-index;
    }
    if (dt===null) return;
    ms+=dt*unit;
    if (!Number.isSafeInteger(dt) || dt<0 || !Number.isSafeInteger(ms)) throw Error('Invalid word delta');
    cues.push([offset+index,ms]);
  });
  delete packet.wordClock;
  packet.timings=cues;
  return packet;
}

function wordClockURL(path){
  if(embedded)return path;
  if(/[?&]wc=[12](?:&|$)/.test(path))return path;
  if(!/(?:^|\/)(?:week-\d+|part-\d+|(?:ep|ch|story)-\d+-[a-f0-9]+)\.json(?:\?|$)/.test(path))return path;
  return path+(path.includes('?')?'&':'?')+'wc=2';
}

async function fetchWordPacket(path,options){
  // A saved offline chapter can predate both the decoder and the active shell.
  const url=wordClockURL(path);
  const keys=new Set([url,url.replace(/([?&])wc=2(?=&|$)/,'$1wc=1'),path]);
  let failure;
  for(const key of keys){
    try{return expandWordClock(await safeFetch(key,options))}
    catch(e){if(options?.signal?.aborted)throw e;failure=e}
  }
  throw failure;
}
