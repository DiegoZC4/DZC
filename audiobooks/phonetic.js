// Independent visible layers share the original transcript, cue map and quote offsets.
'use strict';
const bookSpelling=(()=>{
  const words='[data-w],.reader-word';
  const blocks='p,li,figcaption,td,h1,h2,h3,h4,h5,h6,[id^="block-"],.reader-paragraph,.reader-heading,.reader-epigraph';
  let english;
  async function converter(){
    const worker=navigator.serviceWorker;
    if(worker&&!worker.controller){
      // During the first visit the shell may not have claimed this tab yet.
      // Give it a chance to retain the dictionary for offline reading.
      const timeout=AbortSignal.timeout(3500);
      await new Promise(resolve=>{
        worker.addEventListener('controllerchange',resolve,{once:true,signal:timeout});
        timeout.addEventListener('abort',resolve,{once:true});
      });
    }
    const module=await import('./phonetic-english.js?v=544448c90d3a');
    return module.default();
  }
  function load(){
    if(!english)english=converter().catch(error=>{english=null;throw error});
    return english;
  }
  // The edition defines the visual order. Selection order is never display
  // order, and a lookup preference is not a substitute for a text layer.
  function layers(d,reader,slug,settings,ids,defaults,prepare){
    const key='audiobooks:text-layers:v1:'+slug;
    const names={en:'English',phonetic:'CA phonetic',lookup:'Lookup',grc:'Greek',es:'Spanish',fr:'French'};
    const group=d.createElement('div'),status=d.createElement('small');
    group.className='ab-layers';
    group.setAttribute('role','group');group.setAttribute('aria-label','Text layers');
    status.className='ab-layer-status';status.setAttribute('role','status');
    settings.append(group,status);
    const source=reader.lang?.split('-')[0];
    let version=0,applied=new Set([ids.includes(source)?source:'en']),selected=applied;
    const readable=set=>ids.some(id=>id!=='lookup'&&set.has(id));
    const buttons=ids.map(id=>{
      const b=d.createElement('button');
      b.type='button';b.dataset.layer=id;
      b.textContent=names[id]||new Intl.DisplayNames(['en'],{type:'language'}).of(id);
      b.onclick=()=>{
        const next=new Set(selected);
        if(next.has(id))next.delete(id);else next.add(id);
        if(readable(next))select(next,true);
      };
      group.append(b);return b;
    });
    function paint(){
      for(const button of buttons){
        const id=button.dataset.layer,pressed=selected.has(id);
        const last=pressed&&id!=='lookup'&&!ids.some(k=>k!=='lookup'&&k!==id&&selected.has(k));
        button.setAttribute('aria-pressed',String(pressed));
        button.setAttribute('aria-disabled',String(last));
        button.title=last?'Keep at least one text layer visible':id==='phonetic'?'California phonetic spelling':
          id==='lookup'?'Show word hints on hover or tap':
          id==='en'&&ids.includes('lookup')?'English word glosses':button.textContent;
      }
    }
    async function select(next,save){
      const ticket=++version;
      selected=next;paint();
      status.textContent='';
      try{
        const commit=await prepare(next,status);
        if(version!==ticket||!d.defaultView)return;
        const ordered=ids.filter(id=>next.has(id));
        status.textContent='';
        commit();
        applied=next;
        reader.dataset.abLayers=ordered.join(' ');
        if(save)try{localStorage.setItem(key,JSON.stringify(ordered))}catch{}
      }catch(error){
        if(version!==ticket)return;
        selected=applied;paint();
        if(!reader.hasAttribute('data-ab-layers')){
          const fallback=await prepare(applied,status);
          if(version!==ticket||!d.defaultView)return;
          fallback();
          reader.dataset.abLayers=Array.from(applied).join(' ');
        }
        status.textContent='Could not load that layer. Reconnect and try again.';
        console.warn('Text layer unavailable',error);
      }
    }
    let saved;
    try{saved=JSON.parse(localStorage.getItem(key))}catch{}
    const initial=new Set(ids.filter(id=>Array.isArray(saved)&&saved.includes(id)));
    select(readable(initial)?initial:new Set(defaults),false);
    d.defaultView.addEventListener('pagehide',e=>{if(!e.persisted)version++});
  }
  function mount(d,slug,panel,example){
    const reader=d.getElementById('reader'),win=d.defaultView;
    if(!reader||!/^en(?:-|$)/i.test(reader.closest('[lang]')?.lang||'en'))return;
    const settings=d.createElement('div');
    settings.className='ab-spelling';
    // e.g. a French original aligned to narrated English via data-ab-parallel
    // on its canonical words. Never infer a translation from the book title.
    const lang=reader.dataset.abParallelLang;
    const parallel=/^[a-z]{2,3}$/.test(lang||'')&&lang!=='en'?lang:null;
    const originalTitle=example.textContent;
    const footer=panel.querySelector(':scope > details,:scope > p:last-child');
    panel.insertBefore(settings,footer);

    let current={sound:false,english:true,parallel:false},spell;
    const memo=new Map();
    // Some readers keep the entire novel in the DOM, others replace individual
    // chapters. Watch paragraphs, not tens of thousands of separate words.
    let nearby;
    function watch(root){
      if(root.matches(blocks))nearby.observe(root);
      else for(const block of root.querySelectorAll(blocks))nearby.observe(block);
    }
    const observer=new win.MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes){
        if(node.nodeType!==1||!reader.contains(node))continue;
        watch(node.closest(blocks)||node);
      }
    });
    function decorate(word,choice){
      // Legacy editions nest emphasis or links inside the timed span. Keep
      // those elements and the original text node, so search and anchors agree.
      let el=word;
      while(el.childNodes.length===1&&el.firstElementChild)el=el.firstElementChild;
      if(el.childNodes.length!==1||el.firstChild.nodeType!==3||
        el.closest('.ab-original,code,pre,kbd,math,svg,button,[contenteditable=true]'))return;
      const lang=el.closest('[lang]')?.lang;
      if(lang&&!/^en(?:-|$)/i.test(lang))return;
      const text=el.textContent;
      if(!/\p{L}/u.test(text))return;
      if(current.sound){
        const variant=choice==null?text:text+'\0'+choice;
        if(!memo.has(variant))memo.set(variant,spell(text,choice));
        el.dataset.abSound=memo.get(variant);
      }
      if(current.parallel&&word.dataset.abParallel)el.dataset.abAbove=word.dataset.abParallel;
      if(!el.dataset.abSound&&!el.dataset.abAbove)return;
      const original=d.createElement('span');
      original.className='ab-original';
      original.append(el.firstChild);
      el.append(original);
      // Inline grids permit a break even before a period. Keep punctuation
      // next to its word, without adding it to the timed/clickable span.
      const left=word.previousSibling,right=word.nextSibling;
      const prefix=left?.nodeType===3&&left.data.match(/["\u2018\u201c(\[]+$/);
      const suffix=right?.nodeType===3&&right.data.match(/^[,.;:!?"\u2026\u2019\u201d)\]]+/);
      if(!prefix&&!suffix)return;
      const wrap=d.createElement('span');wrap.className='ab-join';
      if(suffix&&suffix[0].length<right.length)right.splitText(suffix[0].length);
      const opening=prefix&&(prefix.index?left.splitText(prefix.index):left);
      word.before(wrap);
      if(opening)wrap.append(opening);
      wrap.append(word);
      if(suffix)wrap.append(right);
    }
    function paint(entries,watcher){
      if(watcher!==nearby)return;
      const roots=[];
      for(const e of entries){
        if(!e.isIntersecting&&reader.contains(e.target))continue;
        watcher.unobserve(e.target);
        if(e.isIntersecting&&reader.contains(e.target))roots.push(e.target);
      }
      if(!roots.length)return;
      reflow(()=>{
        for(const root of roots){
          const list=[...root.querySelectorAll(words)];
          const tokens=list.map(word=>word.textContent.toLowerCase().replaceAll('’',"'")
            .replace(/^[^a-z]+|[^a-z]+$/g,''));
          list.forEach((word,i)=>decorate(word,current.sound?spell.choose(tokens,i,slug,Number(word.dataset.w)):null));
        }
      });
    }
    // Find a visible word even behind a modal. One reflow after the change
    // keeps that line in place without seeking, pausing or changing follow mode.
    function anchor(){
      if(win.scrollY<2)return;
      const list=reader.querySelectorAll(blocks);
      let lo=0,hi=list.length;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(list[mid].getBoundingClientRect().bottom<win.innerHeight*.25)lo=mid+1;
        else hi=mid;
      }
      const block=list[lo];
      const el=block&&Array.from(block.querySelectorAll(words)).find(w=>w.getBoundingClientRect().bottom>=win.innerHeight*.25);
      const top=el?.getBoundingClientRect().top;
      if(top>=0&&top<win.innerHeight)return {el,top};
    }
    function reflow(change){
      const at=anchor();
      const marks=Array.from(win.CSS.highlights?.get('shared-quote')||[],range=>
        [range,range.startContainer,range.startOffset,range.endContainer,range.endOffset]);
      observer.disconnect();
      change();
      for(const [range,a,i,b,j] of marks)if(a.isConnected&&b.isConnected){
        range.setStart(a,i);range.setEnd(b,j);
      }
      if(nearby)observer.observe(reader,{childList:true,subtree:true});
      if(at)win.scrollBy({top:at.el.getBoundingClientRect().top-at.top,behavior:'instant'});
    }
    function render(next){
      reflow(()=>{
        if(current.sound!==next.sound||current.parallel!==next.parallel){
          nearby?.disconnect();nearby=null;
          for(const el of reader.querySelectorAll('[data-ab-sound],[data-ab-above]')){
            const original=el.querySelector(':scope > .ab-original');
            if(original)original.replaceWith(...original.childNodes);
            delete el.dataset.abSound;delete el.dataset.abAbove;
          }
          for(const join of reader.querySelectorAll('.ab-join'))join.replaceWith(...join.childNodes);
          memo.clear();
        }
        current=next;
        if(next.sound)reader.dataset.abSpelling=next.english?'interlinear':'phonetic';
        else delete reader.dataset.abSpelling;
        reader.toggleAttribute('data-ab-hide-english',!next.english);
        if(!nearby&&(next.sound||next.parallel)){
          nearby=new win.IntersectionObserver(paint,{rootMargin:Math.max(1200,2*win.innerHeight)+'px 0px'});
          watch(reader);
        }
      });
      win.dispatchEvent(new win.Event('resize'));
    }
    let prior;
    try{prior=localStorage.getItem('audiobooks:spelling:v1:'+slug)}catch{}
    const defaults=prior==='Interlinear'?['en','phonetic']:prior==='Phonetic'?['phonetic']:['en'];
    layers(d,reader,slug,settings,[...(parallel?[parallel]:[]),'en','phonetic'],defaults,async(set,status)=>{
      const next={sound:set.has('phonetic'),english:set.has('en'),parallel:set.has(parallel)};
      if(next.sound&&!spell){
        status.textContent='Loading pronunciations…';
        spell=await load();
      }
      return ()=>{
        if(current.sound||current.parallel||next.sound||next.parallel)render(next);
        example.textContent=next.sound&&!next.english?spell(originalTitle):originalTitle;
        if(next.sound&&next.english){
          const hint=d.createElement('small');
          hint.textContent=spell(originalTitle);example.append(hint);
        }
      };
    });
    win.addEventListener('pagehide',e=>{if(!e.persisted){observer.disconnect();nearby?.disconnect()}});
  }
  return {mount,layers,load};
})();
