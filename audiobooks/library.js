'use strict';
const books = new Map([
  ['antimemetics','There Is No Antimemetics Division','qntm'],
  ['ficciones','Ficciones','Jorge Luis Borges'],
  ['galapagos','Galápagos','Kurt Vonnegut'],
  ['metropolitan-man','The Metropolitan Man','Alexander Wales'],
  ['lawful','Project Lawful','Iarwain & lintamande'],
  ['luminosity','Luminosity','Alicorn'],
  ['radiance','Radiance','Alicorn'],
  ['slaughterhouse-five','Slaughterhouse-Five','Kurt Vonnegut'],
  ['three-worlds-collide','Three Worlds Collide','Eliezer Yudkowsky'],
  ['unsong','Unsong','Scott Alexander']
].map(([slug,title,author])=>[slug,{title,author}]));
const host=document.querySelector('#reader-host'), shelf=document.querySelector('#library'), titles=document.querySelector('#titles');
const fallback=document.querySelector('#fallback'), notice=document.querySelector('#notice');
const key='audiobooks:active-book:v1';
let active=null, pending=null, activeSlug='', epoch=0, opener=null;
// Fetch in the parent, never from another edition's offline shell. Missing
// artwork must not stop loading or switching the actual books.
const artwork=fetch('./covers.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
function jacket(doc,id){
  const img=doc.createElement('img');
  img.className='ab-cover';img.alt='';img.hidden=true;
  artwork.then(pack=>{
    const url=pack[id];
    if(!url?.startsWith('data:image/webp;base64,'))return;
    img.onload=()=>{img.hidden=false};
    img.src=url;
  });
  return img;
}
function menu(from){
  opener=from;
  for(const b of titles.children)b.setAttribute('aria-current',String(b.dataset.book===activeSlug));
  if(!shelf.open)shelf.showModal();
  (titles.querySelector('[aria-current=true]')||titles.firstChild).focus();
}
for(const [id,{title,author}] of books){
  const b=document.createElement('button');b.type='button';b.dataset.book=id;
  const art=document.createElement('span');art.className='jacket';art.append(jacket(document,id));
  const name=document.createElement('span');name.className='book-title';name.textContent=title;
  const by=document.createElement('small');by.textContent=author;
  b.append(art,name,by);
  if(id==='ficciones'){
    const lang=document.createElement('span');lang.lang='es';lang.textContent='Español';lang.className='language';
    by.append(lang);
  }
  b.onclick=()=>{shelf.close();if(id!==activeSlug||pending)switchBook(id)};
  titles.append(b);
}
document.querySelector('#shelf').onclick=e=>menu(e.currentTarget);
document.querySelector('#close').onclick=()=>shelf.close();
shelf.addEventListener('close',()=>{if(opener?.isConnected)opener.focus({preventScroll:true})});
shelf.addEventListener('click',e=>{if(e.target===shelf){const r=shelf.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)shelf.close()}});
function decorate(d,slug){
  const keys=d.querySelector('.playback-controls'), tools=d.querySelector('.topbar,.float-left');
  const controls=['#speed,#rate-drag','#back,.skip-button[data-direction="-1"]','#play,#play-toggle','#forward,.skip-button[data-direction="1"]'].map(s=>keys?.querySelector(s));
  if(!tools||!keys||controls.some(c=>!c)||!d.querySelector('audio'))throw Error('Reader controls not available');
  // Move the connected controls rather than proxy clicks: gestures, focus, media keys and book-specific state remain native.
  const row=d.createElement('div');row.className='ab-primary';keys.classList.add('ab-keys');keys.prepend(row);
  for(const c of controls)row.append(c);
  const button=d.createElement('button');button.type='button';button.className='ab-books';button.title='Switch audiobook';
  button.setAttribute('aria-label','Switch audiobook: '+books.get(slug).title);button.setAttribute('aria-haspopup','dialog');
  const label=d.createElement('span');label.className='ab-switch-label';label.textContent=books.get(slug).title;
  button.append(jacket(d,slug),label);
  button.insertAdjacentHTML('beforeend','<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg>');
  const bar=d.createElement('header');bar.className='ab-top';bar.setAttribute('aria-label','Audiobook tools');
  const contents=d.querySelector('#schedule-open,#menu-open'),search=d.querySelector('#search-open'),settings=d.querySelector('#settings-open');
  const toolsRow=d.createElement('nav');toolsRow.setAttribute('aria-label','Reading tools');
  const icons={Contents:'M4 6h16M4 12h16M4 18h16',Search:'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    Settings:'M4 4v5m0 5v6m8-16v10m0 4v2m8-16v2m0 5v9M1 10h6m2 5h6m2-7h6'};
  for(const [text,node] of [['Contents',contents],['Search',search],['Settings',settings]]){
    if(!node)continue;
    node.classList.add('ab-tool');node.setAttribute('aria-label',text);node.title=text;
    node.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[text]+'"/></svg>';
    toolsRow.append(node);
  }
  const oldBar=d.querySelector('.topbar'),extras=oldBar?[...oldBar.querySelectorAll('nav > button:not([hidden]),nav > a:not([hidden])')]:[];
  if(extras.length){
    const more=d.createElement('details'),summary=d.createElement('summary'),panel=d.createElement('div');
    more.className='ab-more';summary.title='More book tools';summary.setAttribute('aria-label','More book tools');summary.textContent='\u22ef';
    for(const n of extras){panel.append(n);n.addEventListener('click',()=>{more.open=false})}
    more.append(summary,panel);toolsRow.append(more);
  }
  bar.append(button,toolsRow);
  if(oldBar){oldBar.before(bar);oldBar.hidden=true}
  else{d.body.prepend(bar);d.body.classList.add('ab-legacy')}
  button.onclick=()=>menu(button);
  // Inline the already loaded shared stylesheet so each edition's offline shell and dependency list stay unchanged.
  const style=d.createElement('style');style.textContent=dockRules;d.head.append(style);
}
let dockRules='';
async function switchBook(slug){
  if(!books.has(slug))return;
  const seq=++epoch;if(pending){pending.remove();pending=null}
  if(activeSlug===slug){fallback.hidden=true;return}
  const title=books.get(slug).title;
  const f=document.createElement('iframe');pending=f;f.className='pending';f.title=title;f.allow='autoplay; fullscreen';
  const fail=()=>{if(seq!==epoch)return;clearTimeout(timer);f.remove();pending=null;
    fallback.hidden=false;notice.textContent='Could not open '+title+'. Choose a saved book or retry online.'};
  const timer=setTimeout(fail,25000);
  function mountWhenReady(){
    if(seq!==epoch||pending!==f)return;
    try{
      const d=f.contentDocument;
      if(d.location.pathname!=='/'+slug+'/'||!d.querySelector('audio'))throw Error('Wrong edition');
      if(!f.contentWindow.readerApi&&!d.querySelector('#play:not(:disabled)')){
        if(d.querySelector('#status')?.classList.contains('error'))throw Error('Book unavailable');
        setTimeout(mountWhenReady,70);return;
      }
      decorate(d,slug);
      if(active){const old=active.contentDocument;old.querySelector('audio')?.pause();active.remove()}
      clearTimeout(timer);active=f;activeSlug=slug;pending=null;f.className='';
      fallback.hidden=true;notice.textContent='';document.title=title+' | Audiobooks';
      try{localStorage.setItem(key,slug)}catch{}
    }catch{fail()}
  }
  f.onload=mountWhenReady;
  f.onerror=fail;
  if(!active){fallback.hidden=false;notice.textContent='Opening '+title+'…'}
  f.src='/'+slug+'/';host.append(f);
}
async function boot(){
  let slug;try{slug=localStorage.getItem(key)}catch{}
  try{
    const response=await fetch('./dock.css');if(!response.ok)throw Error();dockRules=await response.text();
    switchBook(books.has(slug)?slug:'antimemetics');
  }catch{notice.textContent='The player could not load. Reopen online to save it.'}
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
boot();
