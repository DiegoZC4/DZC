// A visual layer over the reader's words, never a second transcript or cue map.
'use strict';
const bookSpelling=(()=>{
  const modes=['Original','Phonetic','Interlinear'];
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
  function mount(d,slug,panel,example){
    const reader=d.getElementById('reader'),win=d.defaultView;
    if(!reader||!/^en(?:-|$)/i.test(reader.closest('[lang]')?.lang||'en'))return;
    const key='audiobooks:spelling:v1:'+slug;
    const settings=d.createElement('div');
    settings.className='ab-spelling';
    settings.innerHTML='<span>Spelling</span><div role="group" aria-label="English spelling" class="ab-choices"></div>'+
      '<small class="ab-spelling-status" role="status"></small>';
    const choices=settings.querySelector('.ab-choices'),status=settings.lastElementChild;
    const originalTitle=example.textContent;
    const buttons=modes.map((mode,i)=>{
      const b=d.createElement('button');
      b.type='button';b.textContent=mode;b.setAttribute('aria-pressed',String(!i));
      b.onclick=()=>select(i);
      choices.append(b);
      return b;
    });
    const footer=panel.querySelector(':scope > details,:scope > p:last-child');
    panel.insertBefore(settings,footer);

    let current=0,request=0,spell;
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
        el.closest('[data-ab-sound],code,pre,kbd,math,svg,button,[contenteditable=true]'))return;
      const lang=el.closest('[lang]')?.lang;
      if(lang&&!/^en(?:-|$)/i.test(lang))return;
      const text=el.textContent;
      if(!/\p{L}/u.test(text))return;
      const variant=choice==null?text:text+'\0'+choice;
      if(!memo.has(variant))memo.set(variant,spell(text,choice));
      const original=d.createElement('span');
      original.className='ab-original';
      original.append(el.firstChild);
      el.dataset.abSound=memo.get(variant);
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
          list.forEach((word,i)=>decorate(word,spell.choose(tokens,i,slug,Number(word.dataset.w))));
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
      if(current)observer.observe(reader,{childList:true,subtree:true});
      if(at)win.scrollBy({top:at.el.getBoundingClientRect().top-at.top,behavior:'instant'});
    }
    function render(next){
      reflow(()=>{
        current=next;
        if(!next){
          nearby?.disconnect();nearby=null;
          for(const el of reader.querySelectorAll('[data-ab-sound]')){
            const original=el.querySelector(':scope > .ab-original');
            if(original)original.replaceWith(...original.childNodes);
            delete el.dataset.abSound;
          }
          for(const join of reader.querySelectorAll('.ab-join'))join.replaceWith(...join.childNodes);
          delete reader.dataset.abSpelling;
          memo.clear();
        }else{
          reader.dataset.abSpelling=modes[next].toLowerCase();
          if(!nearby){
            nearby=new win.IntersectionObserver(paint,{rootMargin:Math.max(1200,2*win.innerHeight)+'px 0px'});
            watch(reader);
          }
        }
      });
      win.dispatchEvent(new win.Event('resize'));
    }
    async function select(next){
      const id=++request;
      if(next&&!spell){
        status.textContent='Loading pronunciations…';
        try{spell=await load()}
        catch{
          if(id===request)status.textContent='English spelling unavailable. Reconnect and try again.';
          return;
        }
      }
      if(id!==request||!d.defaultView)return;
      if(next!==current)render(next);
      status.textContent='';
      choices.style.setProperty('--choice',next);
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===next)));
      example.textContent=next?spell(originalTitle):originalTitle;
      if(next===2){
        const source=d.createElement('small');
        source.textContent=originalTitle;example.append(source);
      }
      try{if(next)localStorage.setItem(key,modes[next]);else localStorage.removeItem(key)}catch{}
    }
    let saved;
    try{saved=modes.indexOf(localStorage.getItem(key))}catch{}
    if(saved>0)select(saved);
    win.addEventListener('pagehide',e=>{if(!e.persisted){request++;observer.disconnect();nearby?.disconnect()}});
  }
  return {mount};
})();
