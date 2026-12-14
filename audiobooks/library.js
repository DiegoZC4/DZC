'use strict';
const books = new Map([
  ['antimemetics','There Is No Antimemetics Division'], ['ficciones','Ficciones'],
  ['galapagos','Galápagos'], ['metropolitan-man','The Metropolitan Man'], ['lawful','Project Lawful'],
  ['luminosity','Luminosity'], ['radiance','Radiance'],
  ['slaughterhouse-five','Slaughterhouse-Five'], ['three-worlds-collide','Three Worlds Collide'], ['unsong','Unsong']
]);
const host=document.querySelector('#reader-host'), shelf=document.querySelector('#library'), titles=document.querySelector('#titles');
const fallback=document.querySelector('#fallback'), notice=document.querySelector('#notice');
const key='audiobooks:active-book:v1';
let active=null, pending=null, activeSlug='', epoch=0, opener=null;
function menu(from){
  opener=from;
  for(const b of titles.children)b.setAttribute('aria-current',String(b.dataset.book===activeSlug));
  if(!shelf.open)shelf.showModal();
  (titles.querySelector('[aria-current=true]')||titles.firstChild).focus();
}
for(const [id,title] of books){
  const b=document.createElement('button');b.type='button';b.dataset.book=id;b.textContent=title;
  if(id==='ficciones'){const lang=document.createElement('small');lang.textContent='Español';b.append(lang)}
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
  button.setAttribute('aria-label','Switch audiobook: '+books.get(slug));button.setAttribute('aria-haspopup','dialog');
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 4h4v15H3zM9 4h4v15H9zM15 6l3-1 4 13-3 1z"/></svg>';
  const label=d.createElement('span');label.className='ab-switch-label';label.textContent=books.get(slug);button.append(label);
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
  const f=document.createElement('iframe');pending=f;f.className='pending';f.title=books.get(slug);f.allow='autoplay; fullscreen';
  const fail=()=>{if(seq!==epoch)return;clearTimeout(timer);f.remove();pending=null;
    fallback.hidden=false;notice.textContent='Could not open '+books.get(slug)+'. Choose a saved book or retry online.'};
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
      fallback.hidden=true;notice.textContent='';document.title=books.get(slug)+' | Audiobooks';
      try{localStorage.setItem(key,slug)}catch{}
    }catch{fail()}
  }
  f.onload=mountWhenReady;
  f.onerror=fail;
  if(!active){fallback.hidden=false;notice.textContent='Opening '+books.get(slug)+'…'}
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
