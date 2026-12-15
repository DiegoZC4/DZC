// Text-only adapter for the same shelf, navigation, location and gloss layers.
// Only fixed interface markup goes in srcdoc. Books are plain data.
'use strict';
const bookText=(()=>{
  const template='<!doctype html><html lang="en"><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'+
    '<body class="ab-text"><header class="topbar"><nav><button id="schedule-open"></button>'+
    '<button id="search-open"></button><button id="settings-open"></button></nav></header>'+
    '<main><header class="ab-front"><div></div><h1></h1></header><article id="reader"></article><footer></footer></main>'+
    '<dialog id="settings-dialog" aria-label="Reader settings"><div class="dialog-heading"><h2>Reader</h2><button data-close>Close</button></div>'+
    '<div id="gloss-slot"></div><label>Text size<input type="range" min="16" max="34" id="font-size"></label>'+
    '<label>Theme<select id="theme-mode"><option value="system">Device</option><option value="light">Light</option><option value="dark">Dark</option></select></label></dialog>'+
    '<dialog id="schedule-dialog" aria-label="Contents"><div class="dialog-heading"><h2>Contents</h2><button data-close>Close</button></div><nav id="chapter-list"></nav></dialog>'+
    '<dialog id="search-dialog" aria-label="Find"><div class="dialog-heading"><input id="search-query" aria-label="Find in text or glosses" placeholder="Text or English gloss" type="search" autocomplete="off"><button data-close>Close</button></div>'+
    '<small role="status" id="search-status"></small><div id="search-results"></div></dialog>';
  const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('ς','σ')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function prepare(d,slug,edition,spot){
    const win=d.defaultView,$=id=>d.getElementById(id),reader=$('reader');
    const key='audiobooks:text:v1:'+slug;
    let saved={};
    try{saved=JSON.parse(localStorage.getItem(key))||{}}catch{}
    const store=()=>{try{localStorage.setItem(key,JSON.stringify(saved))}catch{}};
    const fresh=!!spot;
    const tokens=[],breaks=new Set(edition.paragraphs),passages=[];
    const node=(tag,text,root)=>{const el=d.createElement(tag);el.textContent=text;root.append(el);return el};
    d.title=edition.title;
    d.querySelector('h1').textContent=edition.title;
    d.querySelector('.ab-front div').textContent=[edition.author,edition.work,edition.range].filter(Boolean).join(' · ');
    reader.lang=edition.language;
    if(reader.lang==='grc')$('search-query').placeholder='Greek or English';
    let p;
    for(const [idx,part] of edition.sections.entries()){
      const label=part.id+' · '+part.label;
      const b=node('button','',$('chapter-list'));
      node('small',part.id,b);b.append(part.label);
      const marker=d.createElement('span');marker.className='ab-loc';marker.id='section-'+(idx+1);
      marker.dataset.ref=part.id;marker.setAttribute('aria-label',label);
      b.onclick=()=>{$('schedule-dialog').close();go(marker)};
      const start=tokens.length;
      for(const [i,[surface,gloss,syntax]] of part.tokens.entries()){
        if(!surface||!gloss)throw Error('Unpaired text in '+part.id);
        if(!p||breaks.has(tokens.length))p=node('p','',reader);
        else if(!p.textContent.endsWith('—'))p.append(' ');
        if(!i)p.append(marker);
        const w=node('span',surface,p);
        w.dataset.w=tokens.length;w.dataset.gloss=gloss;
        if(syntax!=null)w.dataset.syntax=syntax;
        tokens.push(w);
      }
      passages.push({label,start,count:part.tokens.length});
    }
    const footer=d.querySelector('footer');
    node('p',edition.attribution,footer);
    for(const [text,href] of edition.links){
      const a=node('a',text,footer);a.href=href;a.target='_blank';a.rel='noopener noreferrer';
    }
    const size=$('font-size'),theme=$('theme-mode');
    size.value=Number(saved.size)||23;theme.value=saved.theme||'system';
    function style(){d.documentElement.dataset.theme=theme.value;reader.style.fontSize=size.value+'px'}
    style();
    const panel=$('settings-dialog'),gloss=bookGloss.mount(d,slug,panel,edition);
    for(const input of [size,theme])input.oninput=()=>{
      gloss.reflow(style);saved.size=Number(size.value);saved.theme=theme.value;store();
    };
    const search=$('search-dialog'),query=$('search-query'),results=$('search-results');
    const desktop=win.matchMedia('(min-width: 1121px)');
    let hits=[];
    function clear(){for(const w of hits)w.classList.remove('ab-found');hits=[]}
    function go(el){
      // Firefox scrolls the whole line box for inline anchors, not the glyph.
      win.scrollBy({top:el.getBoundingClientRect().top-parseFloat(win.getComputedStyle(el).scrollMarginTop),behavior:'instant'});
      reader.dispatchEvent(new win.CustomEvent('reading-jump',{detail:el}));
      save();
    }
    // Normalization is for matching only; links and clipboard use the Greek.
    const index=passages.map(part=>{
      const list=tokens.slice(part.start,part.start+part.count);
      return {...part,list,original:list.map(w=>fold(w.textContent)),english:list.map(w=>fold(w.dataset.gloss))};
    });
    function find(){
      clear();results.replaceChildren();
      const term=fold(query.value);
      let n=0;
      if(term)for(const part of index){
        const arr=/\p{Script=Greek}/u.test(term)?part.original:part.english;
        const phrase=arr.join(' ');
        let offset=0;
        for(let i=0;i<arr.length;i++){
          const pos=phrase.indexOf(term,offset);
          if(pos<0)break;
          const end=offset+arr[i].length;offset=end+1;
          if(pos>=end)continue;
          let j=i,last=end;
          while(last<pos+term.length&&j+1<arr.length)last+=1+arr[++j].length;
          const b=node('button','',results);node('small',part.label,b);
          const clip=node('span','',b);clip.lang=reader.lang;
          for(let k=Math.max(0,i-3);k<Math.min(part.count,j+5);k++){
            if(k>=i&&k<=j)node('mark',part.list[k].textContent,clip);
            else clip.append(part.list[k].textContent);
            clip.append(' ');
          }
          b.onclick=()=>{
            if(!desktop.matches)search.close();
            clear();hits=part.list.slice(i,j+1);
            for(const w of hits)w.classList.add('ab-found');
            go(hits[0]);
          };
          n++;
        }
      }
      $('search-status').textContent=term?n+' match'+(n===1?'':'es'):'';
    }
    query.oninput=find;
    query.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing)results.firstChild?.click();
      if(e.key==='ArrowDown'&&results.firstChild){e.preventDefault();results.firstChild.focus()}
    };
    function openFind(){
      if(search.open)return query.focus();
      if(desktop.matches){gloss.reflow(()=>{d.body.classList.add('ab-find');search.show()})}
      else search.showModal();
      query.focus();query.select();
    }
    search.onclose=()=>{if(d.body.classList.contains('ab-find'))gloss.reflow(()=>d.body.classList.remove('ab-find'))};
    desktop.onchange=()=>{if(search.open){search.close();win.requestAnimationFrame(openFind)}};
    $('search-open').onclick=openFind;
    $('settings-open').onclick=()=>panel.showModal();
    $('schedule-open').onclick=()=>$('schedule-dialog').showModal();
    for(const close of d.querySelectorAll('[data-close]'))close.onclick=()=>close.closest('dialog').close();
    d.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&search.open&&!d.querySelector(':modal'))search.close();
      if(e.key==='Escape'&&!search.open)clear();
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'&&!panel.open&&!$('schedule-dialog').open){e.preventDefault();openFind()}
    });
    let timer,manual=false;
    function save(){
      const at=gloss.anchor();
      saved.word=at?Number(at.el.dataset.w):0;
      saved.y=at?.y||0;store();
    }
    for(const type of ['wheel','touchmove','keydown'])win.addEventListener(type,()=>{manual=true},{passive:true});
    win.addEventListener('scroll',()=>{
      if(!manual)return;
      win.clearTimeout(timer);timer=win.setTimeout(save,240);
    },{passive:true});
    win.addEventListener('pagehide',()=>{if(manual)save()});
    if(!fresh&&saved.word>0&&tokens[saved.word]){
      win.scrollBy({top:tokens[saved.word].getBoundingClientRect().top-saved.y,behavior:'instant'});
    }
  }
  return {template,prepare};
})();
