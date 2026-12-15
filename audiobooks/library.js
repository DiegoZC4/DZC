'use strict';
const books = new Map([
  ['antimemetics','There Is No Antimemetics Division','qntm'],
  ['cave','The Allegory of the Cave','Plato','./cave.json?v=0834d41235f3'],
  ['ficciones','Ficciones','Jorge Luis Borges'],
  ['galapagos','Galápagos','Kurt Vonnegut'],
  ['metropolitan-man','The Metropolitan Man','Alexander Wales'],
  ['lawful','Project Lawful','Iarwain & lintamande'],
  ['luminosity','Luminosity','Alicorn'],
  ['radiance','Radiance','Alicorn'],
  ['slaughterhouse-five','Slaughterhouse-Five','Kurt Vonnegut'],
  ['three-worlds-collide','Three Worlds Collide','Eliezer Yudkowsky'],
  ['unsong','Unsong','Scott Alexander']
].map(([slug,title,author,text])=>[slug,{title,author,text}]));
const host=document.querySelector('#reader-host'), shelf=document.querySelector('#library'), titles=document.querySelector('#titles');
const fallback=document.querySelector('#fallback'), notice=document.querySelector('#notice');
const filter=document.querySelector('#filter'), matches=document.querySelector('#matches'), count=document.querySelector('#match-count');
const privateLogin=document.querySelector('#private-login');
const personalId=/^lib-[0-9a-f]{12}$/;
const privateBase='/audiobooks/personal/';
const publicIds=[...books.keys()];
const chapterList=fetch('./chapters.json?v=9523320d3edc').then(r=>r.json()).then(data=>{
  if(!publicIds.every(id=>Array.isArray(data[id])&&data[id].length))throw Error('Incomplete catalogue');
  return data;
}).catch(()=>null);
let chapters=null;
const key='audiobooks:active-book:v1';
let active=null, pending=null, activeSlug='', epoch=0, opener=null;
// Fetch in the parent, never from another edition's offline shell. Missing
// artwork must not stop loading or switching the actual books.
const artwork=fetch('./covers.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
function jacket(doc,id){
  const img=doc.createElement('img');
  img.className='ab-cover';img.alt='';img.hidden=true;
  artwork.then(pack=>{
    const url=books.get(id)?.cover||pack[id];
    if(!url?.startsWith('data:image/webp;base64,'))return;
    img.onload=()=>{img.hidden=false};
    img.src=url;
  });
  return img;
}
function menu(from){
  opener=from;
  loadPersonal();
  filter.value='';search();
  for(const b of titles.children)b.setAttribute('aria-current',String(b.dataset.book===activeSlug));
  if(!shelf.open)shelf.showModal();
  const selected=titles.querySelector('[aria-current=true]')||titles.firstChild;
  (matchMedia('(pointer:fine)').matches?filter:selected).focus();
  selected.scrollIntoView({block:'nearest'});
}
const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const libraryIndex=[];
function indexChapters(){
  libraryIndex.length=0;
  for(const [slug,{title,author}] of books){
    const book=fold(title+' '+author);
    libraryIndex.push({slug,title,by:author,book});
    chapters?.[slug]?.forEach(([label],i)=>{
      libraryIndex.push({slug,title:label,by:title,book,chapter:fold(label),ch:i+1});
    });
  }
}
function search(){
  const q=fold(filter.value),tokens=q.split(' ');
  titles.hidden=!!q;matches.hidden=!q;
  matches.replaceChildren();count.textContent='';shelf.scrollTop=0;
  if(!q)return;
  const has=(text,token)=>/^\d+$/.test(token)?(' '+text+' ').includes(' '+token+' '):text.includes(token);
  const result=libraryIndex.filter(row=>{
    const rest=tokens.filter(w=>!has(row.book,w));
    return row.ch?rest.length>0&&rest.every(t=>has(row.chapter,t)):!rest.length;
  });
  const score=r=>!r.ch?0:r.chapter===q?1:r.chapter.startsWith(q+' ')?2:3;
  result.sort((a,b)=>score(a)-score(b));
  const list=document.createDocumentFragment();
  for(const r of result){
    const button=document.createElement('button'),by=document.createElement('small');
    button.type='button';button.dataset.book=r.slug;
    if(r.ch)button.dataset.chapter=r.ch;
    by.textContent=r.by;button.append(r.title,by);
    button.onclick=()=>{
      shelf.close();
      if(r.ch||r.slug!==activeSlug||pending)switchBook(r.slug,r.ch?{ch:r.ch}:null);
    };
    list.append(button);
  }
  matches.append(list);
  if(!result.length)count.textContent=chapters?'No matches':'Chapter index unavailable';
}
filter.addEventListener('input',search);
shelf.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'&&filter.value){
    e.preventDefault();filter.value='';search();filter.focus();return;
  }
  const button=matches.contains(e.target)?e.target:null;
  if(e.key==='Enter'&&e.target===filter&&matches.firstChild){e.preventDefault();matches.firstChild.click()}
  if(e.key==='ArrowDown'&&(button||e.target===filter)){
    e.preventDefault();(button?button.nextElementSibling:matches.firstChild)?.focus();
  }else if(e.key==='ArrowUp'&&button){e.preventDefault();(button.previousElementSibling||filter).focus()}
});
function addTile(id,{title,author,transcript,coverage}){
  const b=document.createElement('button');b.type='button';b.dataset.book=id;
  const art=document.createElement('span');art.className='jacket';art.append(jacket(document,id));
  const name=document.createElement('span');name.className='book-title';name.textContent=title;
  const by=document.createElement('small');by.textContent=author;
  b.append(art,name,by);
  if(personalId.test(id)&& (transcript||coverage<90)){
    const note=document.createElement('span');note.className='edition';
    note.textContent=transcript?'Timed transcript':Math.floor(coverage)+'% word sync';
    by.append(note);
  }
  if(id==='ficciones'){
    const lang=document.createElement('span');lang.lang='es';lang.textContent='Español';lang.className='language';
    by.append(lang);
  }
  if(books.get(id).text){
    const note=document.createElement('span');note.className='edition';
    note.textContent=id==='cave'?'Greek · Text only':'Text only';by.append(note);
  }
  b.onclick=()=>{shelf.close();if(id!==activeSlug||pending)switchBook(id)};
  titles.append(b);
}
for(const [id,metadata] of books)addTile(id,metadata);
const accessKey='audiobooks:personal-offline:v1';
async function savedEditions(){
  if(!('caches'in window)||localStorage.getItem(accessKey)!=='yes')return [];
  const rows=[];
  for(const name of await caches.keys()){
    const prefix='book-window-shell-v1:'+privateBase;
    if(!name.startsWith(prefix)||!name.endsWith('/'))continue;
    const id=name.slice(prefix.length,-1);
    if(!personalId.test(id))continue;
    const response=await caches.match(privateBase+id+'/book.json',{cacheName:name});
    if(!response)continue;
    const b=await response.json();
    if(b.edition!==id+'-complete-v1')continue;
    rows.push({id,title:b.title,author:b.authors,cover:b.cover,transcript:b.transcript,coverage:b.coverage,
      chapters:b.weeks.flatMap(w=>w.chapters.map(c=>[c.label,c.start]))});
  }
  return rows;
}
async function personalCatalogue(){
  try{
    const res=await fetch(privateBase+'shelf.json',{cache:'no-store',signal:AbortSignal.timeout(4000)});
    if(res.status===401||res.status===403){
      try{localStorage.removeItem(accessKey)}catch{}
      privateLogin.hidden=res.status!==401;
      return [];
    }
    if(res.status>=500)throw Error('Temporarily offline');
    if(!res.ok||!res.headers.get('content-type')?.includes('application/json'))return [];
    const rows=await res.json();
    if(!Array.isArray(rows))return [];
    try{localStorage.setItem(accessKey,'yes')}catch{}
    privateLogin.hidden=true;
    return rows;
  }catch{return savedEditions().catch(()=>[])}
}
let personalLoad=null;
function loadPersonal(){
  if(!privateBase)return;
  if(personalLoad)return personalLoad;
  personalLoad=personalCatalogue().then(rows=>{
    if(!rows.length&&books.size===publicIds.length)return;
    for(const id of books.keys())if(personalId.test(id)){
      books.delete(id);delete chapters[id];
      titles.querySelector('[data-book="'+id+'"]')?.remove();
    }
    for(const row of rows){
      if(!personalId.test(row.id)||books.has(row.id)||!Array.isArray(row.chapters)||!row.chapters.length)continue;
      books.set(row.id,row);
      chapters??={};chapters[row.id]=row.chapters;addTile(row.id,row);
    }
    indexChapters();
    if(shelf.open){
      const scroll=shelf.scrollTop;
      search();
      for(const b of titles.children)b.setAttribute('aria-current',String(b.dataset.book===activeSlug));
      shelf.scrollTop=scroll;
    }
  }).finally(()=>{personalLoad=null});
  return personalLoad;
}
document.querySelector('#shelf').onclick=e=>menu(e.currentTarget);
document.querySelector('#close').onclick=()=>shelf.close();
shelf.addEventListener('close',()=>{if(opener?.isConnected)opener.focus({preventScroll:true})});
shelf.addEventListener('click',e=>{if(e.target===shelf){const r=shelf.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)shelf.close()}});
function addBookSwitch(d,slug,panel,opener,settings){
  const button=d.createElement('button'), label=d.createElement('span'), action=d.createElement('span');
  const title=books.get(slug).title;
  button.type='button';button.className=settings?'ab-books':'ab-library';
  button.setAttribute('aria-label','Switch audiobook: '+title);button.setAttribute('aria-haspopup','dialog');
  label.className='ab-switch-label';label.textContent=title;
  action.textContent='Switch book';
  if(settings){
    const art=jacket(d,slug);
    // Even a stale or missing stylesheet must never expose the full-size cover.
    art.width=28;art.height=40;art.style.objectFit='contain';
    button.append(art);
  }
  button.append(label,action);
  const heading=panel.querySelector('.dialog-heading');
  if(heading)heading.after(button);else panel.prepend(button);
  button.onclick=()=>{
    if(panel.open)panel.close();else d.querySelector('#menu-close').click();
    // The older drawer restores focus in a MutationObserver. Let it finish
    // before giving the parent dialog keyboard focus.
    queueMicrotask(()=>menu(opener));
  };
  return button;
}
function floatTools(d,bar){
  const win=d.defaultView, audio=d.querySelector('audio');
  let last=win.scrollY, lastInput=-Infinity;
  const quiet=hidden=>bar.classList.toggle('ab-quiet',hidden);
  const userScroll=()=>{lastInput=win.performance.now()};
  for(const type of ['touchmove','wheel','keydown'])win.addEventListener(type,userScroll,{passive:true});
  // Only tuck away tools where they compete with the reading column. Ignore
  // tiny direction changes and keep keyboard navigation available.
  win.addEventListener('scroll',()=>{
    const y=Math.max(0,win.scrollY);
    if(y>0&&Math.abs(y-last)<10)return;
    // Chapter jumps, resume and automatic narration scrolling aren't swipes.
    if(win.performance.now()-lastInput<800)quiet(y>last);
    last=y;
  },{passive:true});
  audio?.addEventListener('play',()=>{lastInput=-Infinity;quiet(true)});
  audio?.addEventListener('pause',()=>quiet(false));
  bar.addEventListener('focusin',()=>quiet(false));
  d.addEventListener('click',e=>{
    if(!e.target.closest('main')||e.target.closest('a,button,.timed,.synced-word,input,summary,#reader:not([data-gloss-mode=hidden]) [data-gloss]')||!win.getSelection()?.isCollapsed)return;
    quiet(!bar.classList.contains('ab-quiet'));
  });
}
function decorate(d,slug){
  const keys=d.querySelector('.playback-controls'), tools=d.querySelector('.topbar,.float-left');
  const controls=['#speed,#rate-drag','#back,.skip-button[data-direction="-1"]','#play,#play-toggle','#forward,.skip-button[data-direction="1"]'].map(s=>keys?.querySelector(s));
  if(!tools)throw Error('Reader tools not available');
  if(!books.get(slug).text){
    if(!keys||controls.some(c=>!c)||!d.querySelector('audio'))throw Error('Reader controls not available');
    // Move the connected controls rather than proxy clicks: gestures, focus, media keys and book-specific state remain native.
    const row=d.createElement('div');row.className='ab-primary';keys.classList.add('ab-keys');keys.prepend(row);
    for(const c of controls)row.append(c);
  }
  const bar=d.createElement('div');bar.className='ab-top';
  const contents=d.querySelector('#schedule-open,#menu-open'),search=d.querySelector('#search-open'),settings=d.querySelector('#settings-open');
  const panel=d.querySelector('#settings-dialog,#settings-panel');
  const bookSwitch=addBookSwitch(d,slug,panel,settings,true);
  addBookSwitch(d,slug,d.querySelector('#schedule-dialog,#chapter-panel'),contents,false);
  const toolsRow=d.createElement('nav');toolsRow.setAttribute('aria-label','Reading tools');
  const icons={Contents:'M4 6h16M4 12h16M4 18h16',Search:'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    Settings:'M4 4v5m0 5v6m8-16v10m0 4v2m8-16v2m0 5v9M1 10h6m2 5h6m2-7h6'};
  for(const [text,node] of [['Contents',contents],['Search',search],['Settings',settings]]){
    if(!node)continue;
    const oldSetting=node.closest('.setting');
    node.classList.add('ab-tool');node.setAttribute('aria-label',text);node.title=text;
    node.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="'+icons[text]+'"/></svg>';
    toolsRow.append(node);
    if(node===search&&oldSetting&&!oldSetting.querySelector('button,input,select'))oldSetting.remove();
  }
  bar.append(toolsRow);
  const oldBar=d.querySelector('.topbar');
  if(oldBar){
    // The theme selector is already in Settings. Retain each edition's own
    // RSS and account actions without a second floating menu.
    const extras=d.createElement('div');extras.className='ab-extras';
    for(const el of oldBar.querySelectorAll('nav > :is(button,a):not([hidden],#theme-toggle)')){
      el.addEventListener('click',()=>panel.close(),{capture:true});
      extras.append(el);
    }
    if(extras.childElementCount)bookSwitch.after(extras);
    oldBar.before(bar);oldBar.hidden=true;
  }else{
    d.body.classList.add('ab-legacy');
    d.querySelector('.float-right').append(bar);
    const edition=d.querySelector('#edition-controls');
    if(edition)bookSwitch.after(edition);
  }
  floatTools(d,bar);
  // Inline the already loaded shared stylesheet so each edition's offline shell and dependency list stay unchanged.
  const style=d.createElement('style');style.textContent=dockRules;d.head.append(style);
  if(!books.get(slug).text){
    bookSpelling.mount(d,slug,panel);
    bookGloss.mount(d,slug,panel);
  }
}
let dockRules='';
async function switchBook(slug,spot=null){
  if(!books.has(slug))return;
  const seq=++epoch;if(pending){pending.remove();pending=null}
  if(activeSlug===slug&&!spot){fallback.hidden=true;return}
  const rows=chapters?.[slug]||[];
  const {title,text}=books.get(slug);
  let edition;
  const route=(personalId.test(slug)?privateBase:'/')+slug+'/';
  const f=document.createElement('iframe');pending=f;f.className='pending';f.title=title;f.allow='autoplay; fullscreen';
  const fail=()=>{if(seq!==epoch)return;clearTimeout(timer);f.remove();pending=null;
    fallback.hidden=false;notice.textContent='Could not open '+title+'. Choose a saved book or retry online.'};
  const timer=setTimeout(fail,25000);
  async function mountWhenReady(){
    if(seq!==epoch||pending!==f)return;
    try{
      const d=f.contentDocument;
      if(!text&&(d.location.pathname!==route||!d.querySelector('audio')))throw Error('Wrong edition');
      if(!text&&!f.contentWindow.readerApi&&!d.querySelector('#play:not(:disabled)')){
        if(d.querySelector('#status')?.classList.contains('error'))throw Error('Book unavailable');
        setTimeout(mountWhenReady,70);return;
      }
      if(!text&&spot?.quote&&!f.contentWindow.readerApi&&!rows[spot.ch-1][2]){
        // A native #section link is an explicit seek and writes the resume
        // clock. A shared quote needs just its packet, not a media seek.
        const win=f.contentWindow;
        await win.mount(win.partForBlock('section-'+spot.ch));
        if(seq!==epoch||pending!==f)return;
      }
      if(!text&&spot&&!d.getElementById((f.contentWindow.readerApi?'c':'section-')+spot.ch)){
        if(d.querySelector('#status')?.classList.contains('error'))throw Error('Chapter unavailable');
        setTimeout(mountWhenReady,70);return;
      }
      decorate(d,slug);
      if(text)bookText.prepare(d,slug,edition,spot);
      bookSpots.mount(d,slug,rows,spot,()=>{
        fallback.hidden=false;notice.textContent='The selected text changed. Opened the chapter instead.';
        setTimeout(()=>{if(epoch===seq)fallback.hidden=true},5000);
      });
      if(active){const old=active.contentDocument;old.querySelector('audio')?.pause();active.remove()}
      clearTimeout(timer);active=f;activeSlug=slug;pending=null;f.className='';
      fallback.hidden=true;notice.textContent='';document.title=title+' | Audiobooks';
      bookIcon(slug,books.get(slug));
      try{localStorage.setItem(key,slug)}catch{}
    }catch{fail()}
  }
  f.onload=mountWhenReady;
  f.onerror=fail;
  if(!active){fallback.hidden=false;notice.textContent='Opening '+title+'…'}
  if(text){
    try{
      edition=await bookGloss.resource(text);
      if(seq!==epoch||pending!==f)return;
      if(edition.format!=='reading-gloss/1'||edition.title!==title||!edition.sections?.length)return fail();
      f.srcdoc=bookText.template;
    }catch{return fail()}
  }else f.src=route+bookSpots.frameHash(slug,rows,spot);
  host.append(f);
}
async function navigate(){
  let slug=new URL(location.href).searchParams.get('book');
  if(!books.has(slug)&&!(privateBase&&personalId.test(slug)))try{slug=localStorage.getItem(key)}catch{}
  if(privateBase&&personalId.test(slug)){
    const before=epoch;
    await loadPersonal();
    if(epoch!==before)return;
    if(!books.has(slug)){
      fallback.hidden=false;notice.textContent='Open Books to sign in or choose a saved audiobook.';
      privateLogin.href='/account/login.php?return='+encodeURIComponent(location.pathname+location.search+location.hash);
      return;
    }
  }
  if(!books.has(slug))slug='antimemetics';
  switchBook(slug,bookSpots.read(chapters?.[slug]||[]));
}
async function boot(){
  try{
    const response=await fetch('./dock.css?v=48b0b6aaae4b');
    if(!response.ok)throw Error();dockRules=await response.text();
    chapters=await chapterList;indexChapters();
    navigate();window.addEventListener('hashchange',navigate);
  }catch{notice.textContent='The player could not load. Reopen online to save it.'}
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
boot();
