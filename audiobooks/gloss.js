'use strict';
// Gloss and California phonetics share [short gloss, optional detail]. Occurrence
// glosses are addressed by their source position, never by normalized spelling.
const bookGloss=(()=>{
  const dictionaries={ficciones:'/audiobooks/ficciones-gloss.json?v=07c4d8d39c78'};
  async function resource(url){
    const key=new URL(url,location.href).href;
    const cache=await window.caches?.open('audiobooks:reading-data:v1').catch(()=>null);
    const saved=await cache?.match(key);
    if(saved)return saved.json();
    const response=await fetch(key);
    if(!response.ok||response.redirected)throw Error('Cannot load reading data');
    const data=await response.clone().json();
    if(cache)await cache.put(key,response).catch(()=>{});
    return data;
  }
  function mount(d,slug,panel,edition){
    const file=dictionaries[slug];
    if(!edition&&!file)return;
    const reader=d.getElementById('reader'),win=d.defaultView;
    const setting=d.createElement('div');
    setting.className='ab-spelling ab-gloss-setting';
    const language=reader.lang;
    const insert=panel.querySelector('#gloss-slot,:scope > .offline-settings,:scope > details');
    panel.insertBefore(setting,insert);
    const tip=d.createElement('aside');tip.className='ab-gloss-tip';tip.id='ab-gloss-tip';
    tip.setAttribute('role','tooltip');tip.lang='en';tip.hidden=true;d.body.append(tip);
    let mode=0,active,lit=[],lexicon,focusable,spell,lookupOn=false;
    const nodes=()=>reader.querySelectorAll('[data-w]');
    const canonical=t=>t.normalize('NFC').toLowerCase().replace(/^([^\p{L}]+)|([^\p{L}]+)$/gu,'');
    function lookup(word){
      if(!edition){
        const key=canonical(word.textContent),row=lexicon?.context?.[word.dataset.w];
        return row&&row[0]===key?row.slice(1):lexicon?.entries[key];
      }
      if(word.dataset.kana)return [word.dataset.gloss,word.dataset.kana];
      const i=word.dataset.syntax;
      return [word.dataset.gloss,i==null?'':edition.notes[i][1]];
    }
    function dismiss(){
      if(!active)return;
      for(const node of lit)node.classList.remove('gloss-related');
      active.classList.remove('gloss-current');active.removeAttribute('aria-describedby');
      tip.hidden=true;active=null;lit=[];
    }
    function show(word){
      if(!lookupOn||word===active)return;
      dismiss();
      if(!word?.dataset.gloss||!win.getSelection()?.isCollapsed)return;
      const [brief,detail]=lookup(word);
      active=word;word.classList.add('gloss-current');
      if(word.hasAttribute('data-syntax')){
        lit=reader.querySelectorAll('[data-syntax="'+word.dataset.syntax+'"]');
        for(const node of lit)node.classList.add('gloss-related');
      }
      if(mode===2&&!detail)return;
      const head=d.createElement('b');head.textContent=brief;
      tip.replaceChildren(head);
      if(detail){const note=d.createElement('div');note.textContent=detail;tip.append(note)}
      word.setAttribute('aria-describedby',tip.id);
      tip.hidden=false;
      const r=word.getBoundingClientRect(),box=tip.getBoundingClientRect();
      const floor=Math.min(win.innerHeight,d.querySelector('.transport')?.getBoundingClientRect().top||Infinity);
      const above=r.top-box.height-9;
      tip.style.left=Math.max(8,Math.min(win.innerWidth-box.width-8,r.left+(r.width-box.width)/2))+'px';
      tip.style.top=Math.max(6,above>=8?above:Math.min(floor-box.height-6,r.bottom+9))+'px';
    }
    function rove(word){
      if(!word)return;
      if(focusable&&focusable!==word)focusable.removeAttribute('tabindex');
      focusable=word;word.tabIndex=0;
    }
    const target=e=>e.target.closest?.('[data-gloss]');
    reader.addEventListener('pointerover',e=>{if(e.pointerType==='mouse')show(target(e))});
    reader.addEventListener('pointerout',e=>{
      if(e.pointerType==='mouse'&&active&&!active.contains(e.relatedTarget))dismiss();
    });
    reader.addEventListener('focusin',e=>{if(target(e))show(target(e))});
    reader.addEventListener('focusout',dismiss);
    reader.addEventListener('keydown',e=>{
      if(!lookupOn||!target(e))return;
      if(['Enter',' '].includes(e.key)){e.preventDefault();show(target(e));return}
      if(!['ArrowRight','ArrowLeft'].includes(e.key))return;
      e.preventDefault();
      const list=Array.from(reader.querySelectorAll('[data-gloss]'));
      const word=list[list.indexOf(target(e))+(e.key==='ArrowLeft'?-1:1)];
      if(word){rove(word);word.focus({preventScroll:true});
        const r=word.getBoundingClientRect();if(r.top<50||r.bottom>win.innerHeight-90)word.scrollIntoView({block:'center'})}
    });
    let pressed,prior;
    reader.addEventListener('pointerdown',e=>{
      pressed=e.pointerType;prior=active;
    },{capture:true});
    d.addEventListener('click',e=>{
      const word=target(e);
      if(!lookupOn||!word||e.target.closest('a,button')||!win.getSelection()?.isCollapsed){dismiss();return}
      if(pressed==='mouse'&&word.classList.contains('timed'))return;
      if(!edition&&word.classList.contains('timed')&&prior===word){dismiss();return}
      if(!edition&&mode===2&&word.classList.contains('timed'))return;
      // A touch in lookup mode is a lookup, not an accidental seek.
      e.stopPropagation();rove(word);
      if(prior===word&&pressed!=='mouse')dismiss();else show(word);
    },true);
    d.addEventListener('keydown',e=>{if(e.key==='Escape')dismiss()});
    win.addEventListener('resize',dismiss);
    win.addEventListener('scroll',dismiss,{passive:true});
    function annotate(root){
      const list=root.matches('[data-w]')?[root]:root.querySelectorAll('[data-w]');
      for(const w of list){
        if(w.closest('a,button,code,pre'))continue;
        if(!w.dataset.gloss){
          const entry=lookup(w);
          if(Array.isArray(entry)&&entry[0])w.dataset.gloss=entry[0];
        }
        if(!w.dataset.gloss)continue;
        if(spell&&!w.dataset.glossSound)w.dataset.glossSound=spell(w.dataset.gloss);
        if(reader.hasAttribute('data-ab-hide-source')&&!w.querySelector('.ab-surface')){
          const source=d.createElement('span');source.className='ab-surface';
          source.append(...w.childNodes);w.append(source);
        }
      }
      if(lookupOn&&!focusable?.isConnected)rove(reader.querySelector('[data-gloss]'));
    }
    const observer=new win.MutationObserver(records=>{
      for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1)annotate(n);
    });
    // Keep a visible word still even when the settings dialog covers it.
    function anchor(){
      if(win.scrollY<4)return null;
      const list=nodes(),line=win.innerHeight*.26;
      let lo=0,hi=list.length;
      while(lo<hi){const m=(lo+hi)>>1;if(list[m].getBoundingClientRect().bottom<line)lo=m+1;else hi=m}
      const el=list[lo],y=el?.getBoundingClientRect().top;
      return y>=0&&y<win.innerHeight?{el,y}:null;
    }
    function reflow(fn){
      const at=anchor();fn();
      if(at)win.scrollBy({top:at.el.getBoundingClientRect().top-at.y,behavior:'instant'});
    }
    function paint(status){
      status.replaceChildren();
      if(!edition&&mode){
        const link=d.createElement('a');link.href=lexicon.source;link.target='_blank';link.rel='noopener';
        link.textContent='Wiktionary';
        const license=link.cloneNode();license.href=lexicon.license;license.textContent='CC BY-SA';
        status.append(lexicon.context?'Context & dictionary hints · ':'Dictionary hints · ',link,' · ',license);
        if(mode===1&&win.matchMedia('(pointer:coarse)').matches&&reader.querySelector('.timed[data-gloss]'))
          status.append(d.createElement('br'),'Tap once to look up, twice to play.');
      }
    }
    let legacy;
    try{legacy=localStorage.getItem('audiobooks:gloss:v1:'+slug)}catch{}
    const defaults=[language];
    if(!legacy&&edition?.layout==='dialogue')defaults.push('lookup');
    else if(legacy==='Interlinear'||(!legacy&&edition))defaults.push('en','lookup');
    else if(legacy==='On demand')defaults.push('lookup');
    bookSpelling.layers(d,reader,slug,setting,[language,'en','phonetic','lookup'],defaults,async(set,status)=>{
      const next=set.has('en')||set.has('phonetic')?2:set.has('lookup')?1:0;
      if(next&&!edition&&!lexicon){
        status.textContent='Loading dictionary…';
        const data=await resource(file);
        if(data.format!=='reading-lexicon/1'||data.slug!==slug||data.language!==language)throw Error('Wrong dictionary');
        lexicon=data;
      }
      const sound=set.has('phonetic')?await bookSpelling.load():null;
      return ()=>{
        dismiss();
        reflow(()=>{
          observer.disconnect();
          lookupOn=set.has('lookup');spell=sound;
          mode=next;reader.dataset.glossMode=['hidden','lookup','interlinear'][mode];
          reader.toggleAttribute('data-ab-hide-source',!set.has(language));
          reader.toggleAttribute('data-ab-gloss-sound',!!sound);
          reader.toggleAttribute('data-ab-gloss-english',set.has('en'));
          reader.toggleAttribute('data-ab-lookup',lookupOn);
          if(set.has(language)){
            for(const span of reader.querySelectorAll('.ab-surface'))span.replaceWith(...span.childNodes);
          }
          if(!lookupOn){focusable?.removeAttribute('tabindex');focusable=null}
          if(mode){
            annotate(reader);
            if(!edition)observer.observe(reader,{childList:true,subtree:true});
          }
        });
        paint(status);
        win.dispatchEvent(new win.Event('resize'));
      };
    });
    win.addEventListener('pagehide',e=>{if(!e.persisted)observer.disconnect()});
    return {anchor,reflow,refresh(){dismiss();if(mode)annotate(reader)}};
  }
  return {resource,mount};
})();
