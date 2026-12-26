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
  const proseTags=new Set('p span div em strong h4 h3 br td tr li blockquote cite h2 sup table th hr ol'.split(' '));
  function proseNode(d,block){
    if(typeof block==='string')return d.createTextNode(block);
    const [tag,children,data]=block;
    if(tag==='img'){
      const el=d.createElement('img');
      el.alt=children;el.src='data:image/png;base64,'+data;
      const header=d.defaultView.atob(data.slice(0,32));
      const bytes=new DataView(Uint8Array.from(header,c=>c.charCodeAt(0)).buffer);
      el.width=bytes.getUint32(16);el.height=bytes.getUint32(20);
      return el;
    }
    if(!proseTags.has(tag))throw Error('Invalid story element');
    const el=d.createElement(tag);
    for(const child of children)el.append(proseNode(d,child));
    return el;
  }
  function paragraphPosition(win,tokens){
    function anchor(){
      if(win.scrollY<4)return null;
      let lo=0,hi=tokens.length-1;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(tokens[mid].getBoundingClientRect().bottom<win.innerHeight*.25)lo=mid+1;
        else hi=mid;
      }
      const el=tokens[lo];return {el,y:el.getBoundingClientRect().top};
    }
    return {anchor,reflow(fn){
      const at=anchor();fn();
      if(at)win.scrollBy({top:at.el.getBoundingClientRect().top-at.y,behavior:'instant'});
    }};
  }
  // Search all caption rows, but mount just one episode's word spans. The
  // stable word numbers also let a quote detour return to another episode.
  function dialogue(d,edition,spot,saved,tokens,node,jump,refresh){
    const $=id=>d.getElementById(id),reader=$('reader'),query=$('search-query');
    const {lexicon,speakers}=edition;
    const rules=node('style','',d.head);
    rules.textContent=
      '.ab-text #reader[lang=ja]{font-family:"Hiragino Mincho ProN","Yu Mincho",serif;line-height:1.65}'+
      '.ab-dialogue h2{padding-block:1.4rem .7rem;font-size:1.4rem}'+
      '.ab-dialogue .cue{margin:.62em 0;scroll-margin-top:68px;display:grid;grid-template-columns:3.3rem minmax(0,1fr)}'+
      '.ab-dialogue .cue time,.ab-dialogue .who{color:var(--muted);font:500 .78rem/1.55 system-ui,sans-serif}'+
      '.ab-dialogue .cue time{font-variant-numeric:tabular-nums;padding-top:.47em}'+
      '.ab-dialogue .who{display:block;color:var(--accent);margin-top:.25em}'+
      '.ab-dialogue .manga .cue{display:block;border-left:2px solid var(--line);padding-left:.7em}'+
      '.ab-dialogue .note{display:block;color:var(--muted);font:400 .94rem/1.5 system-ui,sans-serif;margin:.3em 0 1em}'+
      '.ab-dialogue .forward{display:flex;justify-content:space-between;gap:.75rem;margin-top:2rem}'+
      '.ab-dialogue .forward button,.ab-feature{border:0;background:none;padding:0;min-height:44px;color:var(--accent);font:600 .94rem/1.4 system-ui;cursor:pointer}'+
      '.ab-text #search-dialog{overflow-y:auto}.ab-text .ab-dialogue a{color:var(--accent)}'+
      '.ab-text #search-scope{width:100%;margin-top:.5rem}'+
      '.ab-text .ab-genre{margin-top:1rem;font:600 .8rem system-ui;color:var(--muted)}'+
      '.ab-text #chapter-list .ab-genre~button small{min-width:5.2rem}'+
      '.ab-text #chapter-list button[aria-current]{font-weight:700;color:var(--accent)}'+
      '.ab-text #search-results span[lang=ja]{display:block;font-family:inherit;font-size:1.05rem}';
    // Folding NFD marks as in Greek would make e.g. が indistinguishable from か.
    const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
      .replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
    const clock=ms=>ms==null?'':Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
    const heading=part=>part.id+' · '+part.label;
    const groups={anime:'Anime · Season 1',manga:'Manga · excerpts'};
    const scope=d.createElement('select');scope.id='search-scope';scope.setAttribute('aria-label','Search within');
    $('search-status').before(scope);
    node('option','All episodes and excerpts',scope).value='';
    for(const [kind,title] of Object.entries(groups))node('option',title,scope).value=kind;
    query.placeholder='Japanese, speaker or English gloss';
    let active,buttons=[],opt,feature,serial=0;
    const parts=edition.sections.map((part,i)=>{
      if(edition.sections[i-1]?.kind!==part.kind){
        opt=node('optgroup','',scope);opt.label=groups[part.kind];
        node('div',opt.label,$('chapter-list')).className='ab-genre';
      }
      node('option',heading(part),opt).value=String(i+1);
      const b=node('button','',$('chapter-list'));buttons.push(b);
      node('small',part.id,b);b.append(part.label);
      b.onclick=()=>{$('schedule-dialog').close();open(i)};
      const start=serial++;
      const rows=part.lines.map(([ms,name,ids,note],index)=>{
        const first=serial;serial+=ids.length;
        const line={first,name,ms,ids,note,index};
        if(note&&!feature)feature={i,line};
        return line;
      });
      return {...part,i,rows,start};
    });
    if(feature){
      const {i,line}=feature;
      const link=node('button',parts[i].id+' · '+(speakers[line.name]||line.name)+' · '+clock(line.ms),d.querySelector('.ab-front'));
      link.className='ab-feature';link.onclick=()=>open(i,line);
    }
    const sectionFor=word=>Math.max(0,parts.findLastIndex(p=>p.start<=word));
    function render(i){
      const part=parts[i];
      if(!part||active===part)return;
      if(active)buttons[active.i].removeAttribute('aria-current');
      active=part;buttons[i].setAttribute('aria-current','true');
      tokens.length=0;
      const wrap=d.createElement('div');wrap.className='ab-dialogue';
      const body=node('section','',wrap);body.className=part.kind;
      const title=node('h2',heading(part),body);title.id='section-'+(i+1);
      title.dataset.w=part.start;tokens[part.start]=title;
      const credit=node('div','',body);credit.className='note';credit.lang='en';
      const source=node('a',part.kind==='anime'?'Japanese captions':'Fan transcription',credit);
      source.href=part.source;source.rel='noopener noreferrer';source.target='_blank';
      credit.append(part.kind==='anime'?' · Times in this caption edition':' · Selected dialogue, not full OCR.');
      for(const row of part.rows){
        const p=node('div','',body);p.className='cue';
        if(row.ms!=null)node('time',clock(row.ms),p).dateTime='PT'+row.ms/1000+'S';
        const col=node('div','',p);
        if(row.name)node('span',row.name,col).className='who';
        const sentence=node('span','',col);sentence.className='utterance';
        for(const [k,id] of row.ids.entries()){
          const [word,hint,kana]=lexicon[id],w=node('span',word,sentence);
          tokens[row.first+k]=w;w.dataset.w=row.first+k;
          if(hint)w.dataset.gloss=hint;
          if(kana)w.dataset.kana=kana;
        }
        if(row.note){
          const meaning=node('span',row.note,col);meaning.className='note';meaning.lang='en';
        }
      }
      const nav=node('nav','',wrap);nav.className='forward';
      for(const next of [i-1,i+1])if(parts[next]){
        const label=heading(parts[next]);
        node('button',next<i?'← '+label:label+' →',nav).onclick=()=>open(next);
      }
      reader.replaceChildren(wrap);refresh();
    }
    function open(i,row){
      render(i);
      const el=tokens[row?.first??parts[i].start];
      jump(row?el.closest('.cue'):el,!!row);
    }
    reader.addEventListener('reading-restore',e=>render(sectionFor(e.detail)));
    render(spot?spot.ch-1:sectionFor(saved.word||0));
    function buildIndex(row){
      const entries=row.ids.map(k=>lexicon[k]);
      row.text=entries.map(w=>w[0]).join('');
      row.original=norm(row.text);
      row.kana=norm(entries.map(w=>w[2]||w[0]).join(''));
      row.who=norm(row.name+' '+(speakers[row.name]||''));
      row.hints=entries.map(w=>w[1].toLowerCase());
    }
    function search(){
      $('search-dialog').scrollTop=0;
      const q=query.value.trim(),term=norm(q),lower=q.toLowerCase();
      const matches=[];
      for(const part of parts){
        if(!term)break;
        if(scope.value&&scope.value!==part.kind&&+scope.value!==part.i+1)continue;
        for(const row of part.rows){
          if(!row.original)buildIndex(row);
          const direct=row.original.includes(term),speaker=row.who.includes(term);
          const k=direct||speaker?-1:row.hints.findIndex(s=>s.includes(lower));
          if(!direct&&!speaker&&k<0&&!row.kana.includes(term)&&!row.note?.toLowerCase().includes(lower))continue;
          matches.push({part,row,k});
        }
      }
      let count=0;
      function more(){
        const chunk=matches.slice(count,count+100);
        for(const {part,row,k} of chunk){
          const b=node('button','',$('search-results'));
          const info=[heading(part),clock(row.ms),row.name,speakers[row.name],k<0?'':row.hints[k]].filter(Boolean);
          node('small',info.join(' · '),b);
          const clip=node('span','',b);clip.lang='ja';
          const at=row.text.indexOf(q);
          if(at>=0){
            clip.append(row.text.slice(0,at));node('mark',q,clip);clip.append(row.text.slice(at+q.length));
          }else if(k>=0){
            row.ids.forEach((id,i)=>i===k?node('mark',lexicon[id][0],clip):clip.append(lexicon[id][0]));
          }else clip.textContent=row.text;
          b.onclick=()=>open(part.i,row);
        }
        count+=chunk.length;
        if(count<matches.length){
          const next=node('button','More results ('+(matches.length-count)+')',$('search-results'));
          next.onclick=()=>{next.remove();more()};
        }
      }
      more();
      $('search-status').textContent=term?matches.length+' match'+(matches.length===1?'':'es'):'';
    }
    return {scope,search};
  }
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
    const prose=edition.format==='reading-prose/1';
    if(prose){
      $('search-query').placeholder='Find in text';
      $('search-query').setAttribute('aria-label','Find in text');
      const rules=d.createElement('style');
      rules.textContent='.ab-text #reader img{max-width:100%;height:auto}.ab-text #reader h3{font-size:1.55em;line-height:1.15;margin:2.8em 0 1em}.ab-text #reader h2{font:inherit;font-style:italic;margin-top:3em}.ab-text #reader h4{margin-bottom:.3em}.ab-text #reader h4+h4{margin-top:0}.ab-text #reader div+div{margin-top:.5em}.ab-text #reader table{width:100%;table-layout:fixed}';
      d.head.append(rules);
    }
    let p,gloss;
    const scenes=edition.layout==='dialogue'?dialogue(d,edition,spot,saved,tokens,node,(el,found)=>{
      clear();
      if(found){
        if(search.open&&!desktop.matches)search.close();
        hits=[el];el.classList.add('ab-found');
      }
      go(el);
    },()=>gloss?.refresh()):null;
    if(!scenes)for(const [idx,part] of edition.sections.entries()){
      const label=part.id+' · '+part.label;
      const b=node('button','',$('chapter-list'));
      node('small',part.id,b);b.append(part.label);
      const marker=d.createElement('span');marker.className='ab-loc';marker.id='section-'+(idx+1);
      marker.dataset.ref=part.id;marker.setAttribute('aria-label',label);
      b.onclick=()=>{$('schedule-dialog').close();go(marker)};
      const start=tokens.length;
      if(prose){
        for(const block of part.blocks){
          const el=proseNode(d,block);
          el.dataset.w=tokens.length;
          if(tokens.length===start){
            el.id=marker.id;
            b.onclick=()=>{$('schedule-dialog').close();go(el)};
          }
          reader.append(el);tokens.push(el);
        }
        passages.push({label,start,count:tokens.length-start});
        continue;
      }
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
    const panel=$('settings-dialog');
    gloss=prose?paragraphPosition(win,tokens):bookGloss.mount(d,slug,panel,edition);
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
    // Normalization is for matching only; links and clipboard use the original.
    const index=passages.map(part=>{
      const list=tokens.slice(part.start,part.start+part.count);
      return {...part,list,original:list.map(w=>fold(w.textContent)),english:prose?null:list.map(w=>fold(w.dataset.gloss))};
    });
    function find(){
      clear();results.replaceChildren();
      if(scenes)return scenes.search();
      const term=fold(query.value);
      let n=0;
      if(term)for(const part of index){
        if(prose){
          for(let i=0;i<part.count;i++){
            const pos=part.original[i].indexOf(term);
            if(pos<0)continue;
            if(++n>100)break;
            const block=part.list[i],text=block.textContent;
            const b=node('button','',results);node('small',part.label,b);
            const at=text.toLowerCase().indexOf(query.value.toLowerCase());
            const start=Math.max(0,(at<0?pos:at)-45);
            const clip=node('span',start?'...':'',b);
            if(at<0)clip.append(text.slice(start,start+145));
            else{
              clip.append(text.slice(start,at));
              node('mark',text.slice(at,at+query.value.length),clip);
              clip.append(text.slice(at+query.value.length,at+query.value.length+90));
            }
            b.onclick=()=>{
              if(!desktop.matches)search.close();
              clear();hits=[block];block.classList.add('ab-found');go(block);
            };
          }
          if(n>100)break;
          continue;
        }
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
      $('search-status').textContent=prose&&n>100?'First 100 matching passages':term?n+' match'+(n===1?'':'es'):'';
    }
    query.oninput=find;
    if(scenes)scenes.scope.onchange=find;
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
      saved.word=at?Number(at.el.dataset.w):scenes?Number(reader.querySelector('h2').dataset.w):0;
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

'use strict';
const shelfWorker=document.currentScript.dataset.worker;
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
const resultRows=matches.querySelector('tbody');
const personalId=/^lib-[0-9a-f]{12}$/;
const privateBase='/audiobooks/personal/';
const publishedIndex='published.json?v=1ff251c5d9d4';
// Apply shelf labels to the catalogue and offline fallback alike. Keep the
// edition ID, chapters and device-local reading position on the original book.
const featured=new Map([
  ['The Hugging Face Incident',{title:'METR Report: The Hugging Face Incident',aliases:'HuggingFace'}]
]);
books.set('pokemon',{
  title:'Pokémon: The Origin of Species',author:'Daystar Eld',aliases:'DaystarEld PTOOS Askwho',
  podcast:true,art:'/audiobooks/pokemon/cover.jpg'
});
const animeTitles='新生 対決 取引 追跡 駆引 綻び 曇天 目線 接触 疑惑 突入 恋心 告白 友達 賭け 決断 執行 仲間 松田 姑息 活躍 誘導 狂騒 復活 沈黙 再生 誘拐 焦燥 父親 正義 移譲 選択 嘲笑 虎視 殺意 1.28 新世界'.split(' ');
const mangaTitles='通告 自分 削除 偶然 当選 日本 明日 会話 同心 予告 停止 夜 決定 外 納得 一方 色々 全員 二人 対面 誘導 我慢 宣言 答 殺意 幕 完'.split(' ');
books.set('death-note',{
  title:'Death Note',author:'Tsugumi Ohba & Takeshi Obata',aliases:'デスノート DeathNote Ryuk リューク',
  text:'./death-note-61a5249ae5f407bc.json',
  titleCard:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="310"><path fill="#151518" d="M0 0h200v310H0z"/><path d="M16 0v310M32 35h152" stroke="#787475"/><g fill="#eeeae2" font-family="Georgia,serif" font-size="40"><text x="30" y="81">DEATH</text><text x="30" y="121">NOTE</text><text x="32" y="275" font-size="16" letter-spacing="4">デスノート</text></g></svg>'),
  stories:[...animeTitles.map((t,i)=>'Season 1 · Episode '+(i+1)+' · '+t),
    ...mangaTitles.map((t,i)=>'Manga excerpts · Chapter '+(i<24?81+i:82+i)+' · '+t)]
});
books.set('sherlock-holmes',{
  title:'The Complete Sherlock Holmes',author:'Arthur Conan Doyle',
  text:'./holmes-72573d84b687ec35.json',art:'./holmes-decbb30f1789a51a.jpg',
  stories:[
    "A Study In Scarlet",
    "The Sign of the Four",
    "A Scandal in Bohemia",
    "The Red-Headed League",
    "A Case of Identity",
    "The Boscombe Valley Mystery",
    "The Five Orange Pips",
    "The Man with the Twisted Lip",
    "The Adventure of the Blue Carbuncle",
    "The Adventure of the Speckled Band",
    "The Adventure of the Engineer's Thumb",
    "The Adventure of the Noble Bachelor",
    "The Adventure of the Beryl Coronet",
    "The Adventure of the Copper Beeches",
    "Silver Blaze",
    "The Yellow Face",
    "The Stock-Broker's Clerk",
    "The “Gloria Scott”",
    "The Musgrave Ritual",
    "The Reigate Squires",
    "The Crooked Man",
    "The Resident Patient",
    "The Greek Interpreter",
    "The Naval Treaty",
    "The Final Problem",
    "The Adventure of the Empty House",
    "The Adventure of the Norwood Builder",
    "The Adventure of the Dancing Men",
    "The Adventure of the Solitary Cyclist",
    "The Adventure of the Priory School",
    "The Adventure of Black Peter",
    "The Adventure of Charles Augustus Milverton",
    "The Adventure of the Six Napoleons",
    "The Adventure of the Three Students",
    "The Adventure of the Golden Pince-Nez",
    "The Adventure of the Missing Three-Quarter",
    "The Adventure of the Abbey Grange",
    "The Adventure of the Second Stain",
    "The Hound of the Baskervilles",
    "The Valley Of Fear",
    "The Adventure of Wisteria Lodge",
    "The Adventure of the Cardboard Box",
    "The Adventure of the Red Circle",
    "The Adventure of the Bruce-Partington Plans",
    "The Adventure of the Dying Detective",
    "The Disappearance of Lady Frances Carfax",
    "The Adventure of the Devil's Foot",
    "His Last Bow",
    "The Illustrious Client",
    "The Blanched Soldier",
    "The Adventure Of The Mazarin Stone",
    "The Adventure of the Three Gables",
    "The Adventure of the Sussex Vampire",
    "The Adventure of the Three Garridebs",
    "The Problem of Thor Bridge",
    "The Adventure of the Creeping Man",
    "The Adventure of the Lion's Mane",
    "The Adventure of the Veiled Lodger",
    "The Adventure of Shoscombe Old Place",
    "The Adventure of the Retired Colourman"
  ]
});
books.set('prime-intellect',{
  title:'The Metamorphosis of Prime Intellect',author:'Roger Williams',aliases:'MOPI TMOPI',
  text:'./prime-intellect-ad5024b7fbfd7b12.json',
  titleCard:'data:image/svg+xml,'+encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="310" viewBox="0 0 200 310">'+
    '<rect width="200" height="310" fill="#12242b"/><g fill="#ffebce" font-family="Georgia,serif">'+
    '<text x="14" y="27" font-size="14">The</text><text x="13" y="52" font-size="24" textLength="173" lengthAdjust="spacingAndGlyphs">Metamorphosis</text>'+
    '<text x="14" y="74" font-size="18">of</text><text x="38" y="74" font-size="21">Prime Intellect</text></g>'+
    '<g fill="none" stroke="#f48251" stroke-width="2" transform="translate(100,175)">'+
    Array.from({length:10},(_,i)=>'<rect x="-58" y="-58" width="116" height="116" transform="rotate('+i*8+') scale('+Math.pow(.87,i)+')"/>').join('')+
    '</g><circle cx="100" cy="175" r="8" fill="#ffebce"/>'+
    '<text x="100" y="288" fill="#ffebce" text-anchor="middle" font-family="sans-serif" font-size="12" letter-spacing="2">ROGER WILLIAMS</text></svg>'),
  stories:['Chapter One: Caroline At Play','Chapter Two: Lawrence Builds a Computer',
    'Chapter Three: Caroline and Anne-Marie','Chapter Four: After the Night of Miracles',
    'Chapter Five: Caroline Approaches','Chapter Six: After the Change',
    'Chapter Seven: Caroline and Lawrence','Chapter Eight: After the Fall']
});
const publicIds=[...books.keys()];
const chapterList=fetch('./chapters.json?v=fa181e0a88ef',{priority:'high'}).then(r=>r.json()).then(data=>{
  for(const [id,entry] of books)if(entry.stories)data[id]=entry.stories.map(title=>[title,0]);
  if(!publicIds.every(id=>Array.isArray(data[id])&&data[id].length))throw Error('Incomplete catalogue');
  return data;
}).catch(()=>null);
let chapters=null;
const key='audiobooks:active-book:v1';
let active=null, pending=null, activeSlug='', epoch=0, opener=null;
// Fetch in the parent, never from another edition's offline shell. Missing
// artwork must not stop loading or switching the actual books.
let requestArtwork;
const artwork=new Promise(start=>{requestArtwork=start})
  .then(()=>fetch('./covers.json',{priority:'low'})).then(r=>r.ok?r.json():{}).catch(()=>({}));
function jacket(doc,id){
  const img=doc.createElement('img');
  img.className='ab-cover';img.alt='';img.hidden=true;
  img.fetchPriority='low';img.decoding='async';
  if(books.get(id)?.art){
    img.referrerPolicy='no-referrer';img.loading='lazy';img.hidden=false;
    img.onerror=()=>{img.hidden=true};img.src=books.get(id).art;
    return img;
  }
  if(privateBase&&personalId.test(id)&&!books.get(id)?.cover){
    img.hidden=false;img.loading='lazy';img.decoding='async';
    img.onerror=()=>{img.hidden=true};
    img.src=privateBase+id+'/cover.webp?v='+publishedIndex.split('=')[1];
    return img;
  }
  artwork.then(pack=>{
    // A built-in title card alone must not force the grid into cover mode.
    if(books.get(id)?.titleCard&&Object.keys(pack).length){
      img.onload=()=>{img.hidden=false};img.src=books.get(id).titleCard;return;
    }
    const url=books.get(id)?.cover||pack[id];
    if(!url?.startsWith('data:image/webp;base64,'))return;
    img.onload=()=>{img.hidden=false};
    img.src=url;
  });
  return img;
}
const orderBar=document.querySelector('#shelf-order');
const sortKey='audiobooks:library-order:v1';
const byName=new Intl.Collator('en',{sensitivity:'base',numeric:true,ignorePunctuation:true});
let shelfOrder='recent';
try{
  const saved=localStorage.getItem(sortKey);
  if(['title','author'].includes(saved))shelfOrder=saved;
}catch{}
function paintOrder(){
  for(const [i,b] of [...orderBar.children].entries()){
    const on=b.dataset.order===shelfOrder;
    b.setAttribute('aria-pressed',String(on));
    if(on)orderBar.style.setProperty('--choice',i);
  }
}
paintOrder();
function orderTiles(){
  const recent=shelfOrder==='recent'?listeningLog.recent():[];
  const rank=new Map(recent.map((id,i)=>[id,i]));
  const items=Array.from(titles.children,el=>{
    const id=el.dataset.book,{title,author=''}=books.get(id);
    const first=author.split(/\s+(?:&|and)\s+|,\s*/i)[0].trim();
    const surname=first.split(/\s+/).at(-1);
    return {el,title:title.replace(/^(?:the|an?)\s+/i,''),author,surname,rank:rank.get(id)??recent.length};
  });
  items.sort((a,b)=>a.rank-b.rank||
    (shelfOrder==='author'&&(byName.compare(a.surname,b.surname)||byName.compare(a.author,b.author)))||
    byName.compare(a.title,b.title)||byName.compare(a.author,b.author));
  let changed=false;
  for(const [i,{el}] of items.entries()){
    if(titles.children[i]===el)continue;
    titles.insertBefore(el,titles.children[i]);changed=true;
  }
  return changed;
}
orderBar.addEventListener('click',e=>{
  const order=e.target.closest('[data-order]')?.dataset.order;
  if(!order||order===shelfOrder)return;
  shelfOrder=order;
  try{localStorage.setItem(sortKey,order)}catch{}
  paintOrder();indexChapters();
  shelf.scrollTop=matches.scrollTop=0;
});
function menu(from){
  opener=from;
  requestArtwork();
  loadPersonal();
  if('serviceWorker' in navigator&&(!active||offlineLibrary.enabled()))refreshShelf().catch(()=>{});
  if(shelfOrder==='recent'&&orderTiles()){
    const top=matches.scrollTop;
    indexChapters();matches.scrollTop=top;
  }
  for(const b of titles.children)b.setAttribute('aria-current',String(b.dataset.book===activeSlug));
  const keyboard=matchMedia('(pointer:fine)').matches;
  const dismiss=shelf.querySelector('#close');
  dismiss.autofocus=!keyboard;
  if(!shelf.open)shelf.showModal();
  const selected=matches.hidden&&(shelfOrder==='recent'?titles.firstChild:titles.querySelector('[aria-current=true]')||titles.firstChild);
  (keyboard?filter:selected||dismiss).focus({preventScroll:true});
  if(selected&&shelfOrder==='recent')shelf.scrollTop=0;
  else if(selected)selected.scrollIntoView({block:'nearest'});
}
const searchText=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,' ');
const fold=s=>searchText(s).replace(/ +/g,' ').trim();
// Numeric terms must be whole numbers in both the filter and the highlight.
const matchAt=(text,token,from=0)=>/^\d+$/.test(token)
  ?(' '+text+' ').indexOf(' '+token+' ',from):text.indexOf(token,from);
function markMatches(node,text,tokens,alias=''){
  const key=searchText(text),hits=[];
  function collect(value,offset=i=>i){
    for(const token of tokens){
      for(let i=matchAt(value,token);i>=0;i=matchAt(value,token,i+1))
        hits.push([offset(i),offset(i+token.length-1)+1]);
    }
  }
  collect(key);
  if(alias){
    // A joined alias such as HuggingFace must point to the visible, spaced title.
    const joined=fold(alias),start=key.replaceAll(' ','').indexOf(joined);
    if(start>=0){
      const letters=Array.from(key.matchAll(/[^ ]/g),m=>m.index);
      collect(joined,i=>letters[start+i]);
    }
  }
  if(!hits.length){node.append(text);return}
  // Most offsets already match. Map decomposed accents and expanded ligatures
  // back to the original glyphs rather than changing the displayed spelling.
  if(key.length!==text.length||/\p{M}/u.test(text)){
    const source=[];
    for(const m of text.matchAll(/\P{M}\p{M}*/gu))
      for(let n=searchText(m[0]).length;n>0;n--)source.push(m);
    for(const hit of hits){
      const last=source[hit[1]-1];
      hit[0]=source[hit[0]].index;hit[1]=last.index+last[0].length;
    }
  }
  hits.sort((a,b)=>a[0]-b[0]);
  let end=0;
  for(let i=0;i<hits.length;i++){
    let [a,b]=hits[i];
    while(i+1<hits.length&&hits[i+1][0]<=b)b=Math.max(b,hits[++i][1]);
    const mark=document.createElement('mark');
    mark.textContent=text.slice(a,b);
    node.append(text.slice(end,a),mark);end=b;
  }
  node.append(text.slice(end));
}
const libraryIndex=[];
function indexChapters(){
  orderTiles();
  libraryIndex.length=0;
  // Keep equally ranked matches in the same order as the visible shelf.
  for(const tile of titles.children){
    const slug=tile.dataset.book;
    const {title,author,aliases=''}=books.get(slug);
    const book=fold(title+' '+author+' '+aliases);
    libraryIndex.push({slug,book});
    chapters?.[slug]?.forEach(([label],i)=>{
      const chapter=fold(label);
      // A numbering prefix isn't part of the chapter's name.
      const heading=chapter.replace(/^(?:chapter|part|book|section|canto|episode) (?:\d+|[ivxlcdm]+) /,'');
      libraryIndex.push({slug,book,label,chapter,heading,ch:i+1});
    });
  }
  // A catalogue may finish loading while the picker is closed.
  if(filter.value){
    const top=matches.scrollTop;
    search();
    matches.scrollTop=top;
  }
}
function search(){
  const q=fold(filter.value),tokens=[...new Set(q.split(' '))];
  titles.hidden=!!q;matches.hidden=!q;
  resultRows.replaceChildren();count.textContent='';shelf.scrollTop=matches.scrollTop=0;
  if(!q){offlineLibrary.find('');return}
  const has=(text,token)=>matchAt(text,token)>=0;
  const result=libraryIndex.filter(row=>{
    const rest=tokens.filter(w=>!has(row.book,w));
    return row.ch?rest.length>0&&rest.every(t=>has(row.chapter,t)):!rest.length;
  });
  const score=r=>!r.ch?0:r.chapter===q||r.heading===q?1:
    r.chapter.startsWith(q+' ')||r.heading.startsWith(q+' ')?2:3;
  result.sort((a,b)=>score(a)-score(b));
  const list=document.createDocumentFragment();
  for(const r of result){
    const {title,author,aliases}=books.get(r.slug);
    const row=document.createElement('tr'),book=row.insertCell(),by=row.insertCell(),chapter=row.insertCell();
    const button=document.createElement('button'),byline=document.createElement('small');
    button.type='button';button.dataset.book=r.slug;
    markMatches(button,title,tokens,aliases);
    button.setAttribute('aria-label',r.ch?'Open '+r.label+' in '+title+' by '+author:'Open '+title+' by '+author);
    if(books.get(r.slug).text){
      button.append(noAudio());
      button.setAttribute('aria-label',button.getAttribute('aria-label')+', text only');
    }
    if(r.ch)button.dataset.chapter=r.ch;
    by.className='result-author';
    markMatches(by,author,tokens);
    byline.append('by ',...Array.from(by.childNodes,n=>n.cloneNode(true)));
    book.append(button,byline);
    if(r.ch)markMatches(chapter,r.label,tokens);
    else{chapter.textContent='Whole book';chapter.className='whole-book'}
    row.onclick=()=>switchBook(r.slug,r.ch?{ch:r.ch}:null,true);
    list.append(row);
  }
  resultRows.append(list);
  if(!result.length)count.textContent=chapters?'No matches':'Chapter index unavailable';
  offlineLibrary.find(q);
}
filter.addEventListener('input',search);
shelf.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'&&filter.value){
    e.preventDefault();filter.value='';search();filter.focus();return;
  }
  const row=e.target.closest('#matches button');
  const first=matches.querySelector('button');
  if(e.key==='Enter'&&e.target===filter&&first){e.preventDefault();first.click()}
  if(e.key==='ArrowDown'&&(row||e.target===filter)){
    e.preventDefault();const items=[...matches.querySelectorAll('button')];items[items.indexOf(row)+1]?.focus();
  }else if(e.key==='ArrowUp'&&row){e.preventDefault();const items=[...matches.querySelectorAll('button')];(items[items.indexOf(row)-1]||filter).focus()}
});
function noAudio(){
  const icon=document.createElement('span');
  icon.title='Text only, no audio';
  icon.setAttribute('aria-hidden','true');
  icon.style.cssText='display:inline-flex;vertical-align:middle;margin-inline:.35em;color:inherit';
  icon.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14v-2q0-2.8 1.6-5.1M8 4a9 9 0 0 1 13 8v4M3 14h4v7H5a2 2 0 0 1-2-2zM17 14h4M17 18v3h2M2 2l20 20"/></svg>';
  return icon;
}
function addTile(id,{title,author,transcript,coverage},first=false){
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
  if(books.get(id).podcast){
    const note=document.createElement('span');note.className='edition';
    note.textContent='AI cast · Remastered';by.append(note);
  }
  if(books.get(id).text){
    const note=document.createElement('span');note.className='edition';
    note.append(noAudio(),id==='cave'?'Greek · Text only':'Text only');by.append(note);
  }
  b.onclick=()=>switchBook(id,null,true);
  if(first)titles.prepend(b);else titles.append(b);
}
for(const [id,metadata] of books)addTile(id,metadata);
async function savedEditions(){
  if(!('caches'in window))return [];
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
    rows.push({id,title:b.title,author:b.authors,transcript:b.transcript,coverage:b.coverage,
      chapters:b.weeks.flatMap(w=>w.chapters.map(c=>[c.label,c.start]))});
  }
  return rows;
}
async function publishedCatalogue(){
  try{
    const res=await fetch(privateBase+publishedIndex,{credentials:'omit',signal:AbortSignal.timeout(4500)});
    if(!res.ok)throw Error('Catalogue unavailable');
    const rows=await res.json();
    if(!Array.isArray(rows))throw Error('Invalid catalogue');
    return rows;
  }catch{
    // A book explicitly saved before the shelf update can still open offline.
    return savedEditions().catch(()=>[]);
  }
}
// BEGIN collection volumes
const collected='lib-9f25e4bbf975';
const volumes=new Map();
function splitCollection(rows){
  const row=rows.find(r=>r.id===collected);
  if(!row||row.chapters.length!==852)return rows;
  const parts=row.chapters,starts=[];
  for(let i=0;i<parts.length;i++){
    const title=parts[i][0].split(':')[0];
    if(!i||parts[i-1][0].split(':')[0]!==title)starts.push(i);
  }
  const results=[];
  for(const [i,first] of starts.entries()){
    if([0,1,668,745,851].includes(first))continue;
    const end=starts[i+1],base=parts[first][1],prefix=parts[first][0].split(':')[0];
    const title=prefix.replace('Unpleasent','Unpleasant');
    const id='lib-9f25e4bbf'+String(first).padStart(3,'0');
    const chapters=parts.slice(first,end).map(([label,t])=>[
      label.startsWith(prefix+': ')?label.slice(prefix.length+2):title,
      (Math.round(t*1000)-Math.round(base*1000))/1000
    ]);
    results.push({id,title,chapters,first,end,base,limit:parts[end][1],
      author:first===847?'Virginia Woolf':row.author,aliases:'Dostoevsky Dostoyevsky'+
        (first===339?' Eternal Husband':'')+(first===467?' Notes from Underground':''),
      art:privateBase+collected+'/cover.webp?v='+publishedIndex.split('=')[1]});
  }
  if(results.length!==37)return rows;
  for(const entry of results)volumes.set(entry.id,entry);
  return rows.flatMap(r=>r===row?results:[r]);
}
function oldPlace(key){
  try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}
}
function inheritPlace(v){
  const book='-web-reader-v1',text='audiobooks:reading-place:v1:',mode='audiobooks:text-only:v1:';
  const saved=oldPlace(collected+book),place=oldPlace(text+collected);
  const inside=t=>t>=v.base&&t<v.limit;
  const block=id=>id?.startsWith('section-')?'section-'+(Number(id.slice(8))-v.first):id;
  try{
    if(saved&&!localStorage.getItem(v.id+book)){
      const p=saved.weeks?.book;
      const pos=inside(p?.time)?{...p,time:p.time-v.base,block:block(p.block)}:{};
      const marks=(saved.importedPlaces||[]).filter(m=>inside(m.time)).map(m=>({...m,time:m.time-v.base}));
      localStorage.setItem(v.id+book,JSON.stringify({...saved,weeks:{book:pos},importedPlaces:marks}));
    }
    if(place?.ch>v.first&&place.ch<=v.end&&!localStorage.getItem(text+v.id)){
      localStorage.setItem(text+v.id,JSON.stringify({...place,ch:place.ch-v.first,block:block(place.block)}));
    }
    if(localStorage.getItem(mode+v.id)===null&&bookSpots.textMode(collected))bookSpots.setTextMode(v.id,true);
  }catch{}
}
function collectionTarget(){
  const list=[...volumes.values()];
  const hash=new URLSearchParams(location.hash.slice(1));
  const ch=Number(hash.get('ch'));
  const explicit=Number.isInteger(ch)&&ch>0&&ch<=852&&(hash.has('q')||history.state?.resumeHere!==location.href);
  const prior=oldPlace(collected+'-web-reader-v1')?.weeks?.book;
  const text=bookSpots.textMode(collected)&&oldPlace('audiobooks:reading-place:v1:'+collected);
  const target=explicit?ch:text?.ch;
  const volume=(target?list.find(v=>v.end>=target):list.find(v=>v.limit>(prior?.time||0)))||list.at(-1);
  if(explicit){
    hash.set('ch',Math.max(1,Math.min(volume.chapters.length,ch-volume.first)));
    const quote=hash.get('q');
    const local=Number(hash.get('ch'))-1,short=volume.chapters[local][0];
    const original=volume.title.replace('Unpleasant','Unpleasent');
    if(quote&&short!==volume.title&&/^[0-9a-z]+\./.test(quote)){
      const offset=parseInt(quote,36)-original.length-2;
      if(offset>=0)hash.set('q',offset.toString(36)+quote.slice(quote.indexOf('.')));
    }
  }
  const url=new URL(location.href);
  url.searchParams.set('book',volume.id);
  url.hash=explicit?hash.toString():'';
  history.replaceState({...history.state,resumeHere:null},'',url);
  return volume.id;
}
// END collection volumes
let catalogueLoad=null;
function mergeCatalogue(rows,replace=false){
  for(const row of splitCollection(rows)){
    if(!personalId.test(row.id)||!Array.isArray(row.chapters)||!row.chapters.length)continue;
    const prior=books.get(row.id);
    if(prior&&!replace)continue;
    const feature=featured.get(row.title),entry=feature?{...row,...feature}:row;
    books.set(row.id,entry);chapters[row.id]=entry.chapters;
    if(!prior)addTile(row.id,entry,!!feature);
    else if(prior.title!==entry.title||prior.author!==entry.author){
      titles.querySelector('[data-book="'+row.id+'"]')?.remove();
      addTile(row.id,entry,!!feature);
    }
  }
  indexChapters();
  updateHistory();
  if(shelf.open){
    for(const b of titles.children)b.setAttribute('aria-current',String(b.dataset.book===activeSlug));
  }
}
function loadPersonal(){
  if(!privateBase)return;
  if(catalogueLoad)return catalogueLoad;
  catalogueLoad=Promise.all([chapterList,publishedCatalogue(),offlineLibrary.ready]).then(([index,live])=>{
    const rows=offlineLibrary.catalogue()||live;
    if(!rows.length){catalogueLoad=null;return}
    chapters??=index||{};
    mergeCatalogue(rows);
  });
  return catalogueLoad;
}
document.querySelector('#shelf').onclick=e=>menu(e.currentTarget);
document.querySelector('#shelf').disabled=false;
document.querySelector('#close').onclick=()=>shelf.close();
shelf.addEventListener('close',()=>{
  if(shelf.open)return;
  clearPickerLoad();
  if(opener?.isConnected)opener.focus({preventScroll:true});
});
shelf.addEventListener('click',e=>{if(e.target===shelf){const r=shelf.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)shelf.close()}});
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
  // Settle the toolbar before the edition's play handler measures the viewport.
  const reading=()=>{lastInput=-Infinity;quiet(true)};
  audio?.addEventListener('play',reading,true);
  d.querySelector('#return-audio,#narration-return')?.addEventListener('click',e=>{
    if(!e.currentTarget.hasAttribute('data-reattach'))reading();
  },true);
  audio?.addEventListener('pause',()=>quiet(false));
  bar.addEventListener('focusin',()=>quiet(false));
  d.addEventListener('click',e=>{
    if(!e.target.closest('main')||e.target.closest('a,button,.timed,.synced-word,input,summary,#reader[data-ab-lookup] [data-gloss]')||!win.getSelection()?.isCollapsed)return;
    quiet(!bar.classList.contains('ab-quiet'));
  });
}
// BEGIN standalone transport
// BEGIN shared number drag
// Shared with the Audiobooks shelf. Pick a touch axis once, so moving
// sideways to see a vertical drag never changes its meaning.
function readerDragSteps(drag, event, pixels) {
  const x = event.clientX - drag.x, up = drag.y - event.clientY;
  const distance = Math.hypot(x, up);
  if (distance > 4) drag.moved = true;
  if (event.pointerType === 'touch' && !drag.axis) {
    if (distance <= Math.max(4, pixels / 2)) return 0;
    const large = Math.max(Math.abs(x), Math.abs(up));
    // Wait in the two 30-degree wedges where the directions disagree.
    if (x * up < 0 && large < Math.sqrt(3) * Math.min(Math.abs(x), Math.abs(up))) return 0;
    drag.axis = Math.abs(x) > Math.abs(up) ? 'x' : 'y';
  }
  return Math.round((drag.axis === 'x' ? x : up) / pixels);
}
// END shared number drag
function makeBookPager(window){
  const document=window.document,getComputedStyle=window.getComputedStyle.bind(window);
  const matchMedia=window.matchMedia.bind(window);
// BEGIN shared narration pager
// Both read-alongs inline this policy; each supplies its own unobscured viewport.
const narrationPaging = (() => {
  let tail = null;
  const bounds = (word, highlight) =>
    (highlight?.classList.contains('visible') ? highlight : word).getBoundingClientRect();

  function needsTurn(word, viewport, highlight) {
    if (!word) return false;
    const row = bounds(word, highlight);
    if (!row.height) return false;
    const room = viewport.bottom - viewport.top;
    if (row.height >= room - 1) return Math.abs(row.top - viewport.top) > 1;
    return row.bottom >= viewport.bottom - 0.5 || row.top < viewport.top - 0.5;
  }

  function naturalMax() {
    const root = document.scrollingElement;
    return Math.max(0, root.scrollHeight - root.clientHeight - (tail?.offsetHeight || 0));
  }

  function releaseTail() {
    if (tail && window.scrollY <= naturalMax()) {
      tail.remove();
      tail = null;
    }
  }
  document.addEventListener('scrollend', releaseTail);

  function land(word, viewport, behavior = 'instant', highlight) {
    const row = bounds(word, highlight);
    if (!row.height) return;
    const block = word.closest('p,li,blockquote,pre,h1,h2,h3,h4,h5,h6') || word;
    const pitch = parseFloat(getComputedStyle(block).lineHeight) || row.height;
    const gap = Math.min(pitch, Math.max(0, viewport.bottom - viewport.top - row.height - 1));
    const top = Math.max(0, window.scrollY + row.top - viewport.top - gap);
    if (Math.abs(top - window.scrollY) <= .5) return;

    // At the very end the browser would clamp the last lines halfway down.
    // Reserve only the missing space, never a blank screen between chapters.
    const extra = Math.ceil(top - naturalMax());
    if (extra > 0) {
      if (!tail) {
        tail = document.createElement('div');
        tail.setAttribute('aria-hidden', 'true');
        tail.style.overflowAnchor = 'none';
        document.body.append(tail);
      }
      tail.style.height = extra + 'px';
    } else {
      releaseTail();
    }
    const smooth = behavior === 'smooth' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({top, behavior:smooth ? 'smooth' : 'instant'});
  }
  // A line passing through the viewport during a fling isn't a return.
  // Only reconsider following after a real reading gesture has settled.
  function watchReturn(onSettle) {
    let finger = false, moved = false, deadline = 0, timer;
    function stop() {
      window.clearTimeout(timer);
      moved = false;
      deadline = 0;
    }
    function gesture(event) {
      if (event.target?.closest?.('dialog, input, select, button, [contenteditable=true]')) return;
      deadline = Date.now() + 700;
    }
    function settle() {
      window.clearTimeout(timer);
      if (!moved || finger) return;
      timer = window.setTimeout(() => {
        stop();
        if (!document.hidden && !document.querySelector('dialog[open]') &&
            window.getSelection()?.isCollapsed !== false) onSettle();
      }, 180);
    }
    const passive = {passive:true};
    window.addEventListener('wheel', gesture, passive);
    window.addEventListener('touchstart', () => {finger=true; window.clearTimeout(timer)}, passive);
    window.addEventListener('touchmove', gesture, passive);
    for (const event of ['touchend','touchcancel']) window.addEventListener(event, e => {
      finger = !!e.touches.length;
      settle();
    }, passive);
    window.addEventListener('keydown', e => {
      if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)) gesture(e);
    });
    window.addEventListener('scroll', () => {
      if (Date.now() > deadline) return;
      moved = true;
      deadline = Date.now() + 700;
      settle();
    }, passive);
    for (const type of ['play','seeking','pagehide','visibilitychange']) window.addEventListener(type, stop, true);
  }
  return {needsTurn, land, watchReturn};
})();
// END shared narration pager
  return narrationPaging;
}

function mountBookPaging(d,audio,api){
  const w=d.defaultView,pager=makeBookPager(w);
  const tools=d.querySelector('.ab-top')||d.querySelector('.topbar,.float-chrome');
  const dock=d.querySelector('.transport,.player-dock');
  function viewport(){
    const visual=w.visualViewport;
    let top=visual?.offsetTop||0;
    if(tools){
      const box=tools.getBoundingClientRect();
      const floating=tools.classList.contains('ab-top');
      if(!floating||(!tools.classList.contains('ab-quiet')&&w.innerWidth<=1120))
        top=Math.max(top,box.bottom);
      else top=Math.max(top,box.top);
    }
    const find=d.getElementById('prose-locator');
    if(find&&!find.hidden)top=Math.max(top,find.getBoundingClientRect().bottom);
    const bottom=Math.min(visual?visual.offsetTop+visual.height:w.innerHeight,
      api?dock.getBoundingClientRect().top-4:w.readingBottom());
    return {top:top+4,bottom};
  }
  const visible=word=>word?.isConnected&&word.getClientRects().length&&
    !d.documentElement.hasAttribute('data-ab-reading')&&!pager.needsTurn(word,viewport());
  if(api){
    // Older single-file readers expose the scrolling functions directly.
    if(api.setNarrationPager){
      api.setNarrationPager({
        needsTurn:(word,_,row)=>pager.needsTurn(word,viewport(),row),
        land:(word,_,behavior,row)=>pager.land(word,viewport(),'instant',row)
      });
    }else{
      w.scrollToNarration=api.scrollToNarration=word=>{
        if(!word)return;
        api.holdAutomaticScroll(400);
        api.setUserDetached(false);
        pager.land(word,viewport());
      };
      w.outsideReadingViewport=word=>pager.needsTurn(word,viewport());
      w.pageToNarration=w.scrollToNarration;
    }
    pager.watchReturn(()=>{
      if(api.isUserDetached()&&visible(api.currentNarrationWord()))api.setUserDetached(false);
    });
    d.addEventListener('ab:return',()=>{
      api.setUserDetached(false);
      api.syncNarration(false);
      const word=api.currentNarrationWord();
      if(word)api.scrollToNarration(word,'instant');
    });
    return;
  }
  const previous=w.scrollToNode,arrow=d.getElementById('return-audio');
  const clock=w.bookTime||w.playbackPosition;
  const following=()=>d.getElementById('follow')?.getAttribute('aria-pressed')==='true';
  let landingY=null;
  const land=(word,force)=>{
    if(!word||d.hidden||!following())return;
    const view=viewport();
    if(!force&&!pager.needsTurn(word,view))return;
    const before=w.scrollY;
    pager.land(word,view);
    if(w.scrollY!==before)landingY=w.scrollY;
  };
  // Packet players also call scrollToNode for search results and text bookmarks.
  // Only the ordinary active-word calls are narration page turns or returns.
  let rejoining=false;
  w.scrollToNode=(node,behavior)=>{
    if(rejoining)return;
    if(behavior!==undefined||!node?.classList.contains('timed'))return previous(node,behavior);
    land(node,!arrow.hidden);
  };
  function rejoin(){
    // Packet adapters own the follow flag. Reuse their action, but don't
    // reposition the page, hide chrome, or clear a shared quote on scroll.
    rejoining=true;
    arrow.dataset.reattach='';
    try{arrow.click()}finally{delete arrow.dataset.reattach;rejoining=false}
  }
  // Packet editions remember manual scroll intent for 600ms. Don't
  // mistake our own instant landing after a swipe for another swipe.
  w.addEventListener('scroll',()=>{
    const y=landingY;landingY=null;
    if(y!==null&&Math.abs(w.scrollY-y)<1&&following())rejoin();
  },{passive:true});
  pager.watchReturn(()=>{
    if(following()&&visible(w.findWord(clock())))rejoin();
  });
  d.addEventListener('ab:return',async()=>{
    const part=w.sliceAt?.(clock());
    if(part&&!part.rows){
      try{await w.mount(part)}catch(e){w.displayError(e);return}
      if(part!==w.sliceAt(clock()))return;
    }
    w.updatePlayback();
    rejoin();
    land(w.findWord(clock()),true);
  });
  let resume=false;
  function onResume(){
    if(!resume||d.hidden||audio.paused||!following())return;
    const word=w.findWord(clock());
    if(!word)return;
    resume=false;
    if(arrow.hidden)land(word,true);
  }
  audio.addEventListener('play',()=>{resume=true;onResume()});
  audio.addEventListener('timeupdate',onResume);
  for(const event of ['wheel','touchmove'])w.addEventListener(event,()=>{resume=false;landingY=null},{passive:true});
}

const backButton='#back,.skip-button[data-direction="-1"]';
const forwardButton='#forward,.skip-button[data-direction="1"]';

function mountSeekRepeat(d,atBoundary){
  const w=d.defaultView;
  let press, suppress;
  function stop(cancelled=true){
    if(!press)return;
    const {button,id,timer,repeated}=press;
    press=null;
    w.clearTimeout(timer);
    if(cancelled||repeated)suppress=button;
    if(button.hasPointerCapture(id))button.releasePointerCapture(id);
  }
  function repeat(){
    const active=press;
    if(d.hidden||!active.button.isConnected||active.button.disabled||atBoundary(active.button))return stop();
    active.repeated=true;
    // Use each edition's own skip size, pending seek and bookmark handling.
    active.button.click();
    if(press!==active)return;
    if(atBoundary(active.button))return stop();
    active.timer=w.setTimeout(repeat,200);
  }
  d.addEventListener('pointerdown',()=>{if(press)stop()},true);
  for(const button of d.querySelectorAll(backButton+','+forwardButton)){
    button.style.touchAction='none';
    button.style.userSelect='none';
    button.style.webkitTouchCallout='none';
    button.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0||button.disabled)return;
      suppress=null;
      button.setPointerCapture(e.pointerId);
      press={button,id:e.pointerId,timer:w.setTimeout(repeat,400)};
    });
    const finish=e=>{
      if(press?.id!==e.pointerId)return;
      const r=button.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom)stop();
      else if(e.type==='pointerup')stop(false);
    };
    button.addEventListener('pointermove',finish);
    button.addEventListener('pointerup',finish);
    for(const type of ['lostpointercapture','pointercancel'])
      button.addEventListener(type,e=>{if(press?.id===e.pointerId)stop()});
    button.addEventListener('contextmenu',e=>{if(press?.button===button)e.preventDefault()});
    button.addEventListener('click',e=>{
      // Only swallow the physical release, not keyboard or repeat clicks.
      if(suppress===button&&e.detail){suppress=null;e.preventDefault();e.stopImmediatePropagation()}
    },true);
  }
  for(const type of ['blur','pagehide'])w.addEventListener(type,()=>stop());
  d.addEventListener('visibilitychange',()=>{if(d.hidden)stop()});
}

// The shelf can open older offline editions as well as newly built ones.
// Intercept terminal media events before the edition saves or advances.
function mountBookTransport(d){
  const w=d.defaultView, audio=d.querySelector('audio'), api=w.readerApi;
  const metro=typeof w.expectedAudioDuration==='function';
  const continuous=!api&&!metro;
  const slider=d.querySelector('#seek');
  const duration=()=>metro?w.expectedAudioDuration():api?api.tracks[0].duration:Number(slider?.max);
  const position=()=>continuous&&audio.src?w.bookTime():audio.currentTime;
  let good=position()||0, wanted=!audio.paused, failures=0, lastRetry=0;
  let retry,stall,source=audio.src,awaiting=false,allowEnd=false,discardEnd=false;
  const stopTimers=()=>{w.clearTimeout(retry);w.clearTimeout(stall);retry=stall=null};
  const current=()=>audio.src===source&&audio.isConnected;
  function reload(){
    stopTimers();
    if(!current())return;
    // The reader accepts scrubs even while the decoder has no metadata.
    if(continuous&&awaiting&&!audio.readyState)good=w.bookTime();
    const t=good, resume=wanted;
    lastRetry=Date.now();failures++;
    awaiting=true;discardEnd=false;
    if(metro){
      w.setAudio(t,{resume});
    }else{
      const url=new w.URL(audio.src);
      // Re-open the existing source adapter, including its pending-seek
      // callback. Never replace a user's offline window with a network URL.
      if(continuous)w.setAudio(t);
      if(!w.podcastStream&&(url.protocol==='https:'||url.protocol==='http:')){
        url.searchParams.set('audio-retry',String(lastRetry));
        audio.src=url.href;audio.load();
        audio.currentTime=continuous?w.mediaTime(t):t;
      }else if(!continuous)audio.currentTime=t;
      if(resume)audio.play().catch(()=>{}); // error event owns retries
    }
    source=audio.src;
  }
  function reconnect(){
    if(retry||!current())return;
    const wait=Math.min(30000,750*2**Math.min(failures,6))-(Date.now()-lastRetry);
    if(!failures||wait<=0)return reload();
    // Back and the play bar must also work while a retry is pending.
    if(audio.ended||position()>=duration()-.1){
      audio.currentTime=continuous?w.mediaTime(good):good;
    }
    retry=w.setTimeout(reload,wait);
  }
  function watchStall(){
    if(!continuous||audio.src.startsWith('blob:')||!wanted||stall||retry)return;
    const from=audio.currentTime;
    stall=w.setTimeout(()=>{
      stall=null;
      if(current()&&wanted&&audio.currentTime===from&&audio.readyState<3)reconnect();
    },9000);
  }
  function check(e){
    if(!audio.src)return;
    if(audio.src!==source){
      stopTimers();source=audio.src;failures=0;awaiting=false;
      wanted=!audio.paused;good=position()||0;allowEnd=false;discardEnd=false;
    }
    const type=e.type, end=w.podcastStream?.end()??duration(), t=w.podcastStream||w.volumeClock?position():audio.currentTime;
    if(type==='play'||type==='playing'){wanted=true;discardEnd=false}
    if(discardEnd&&(type==='pause'||type==='ended')){
      if(type==='ended')discardEnd=false;
      e.stopImmediatePropagation();return;
    }
    // Firefox may jump to the duration in the WebM header, fire pause
    // and ended, and expose no MediaError at all on a truncated response.
    const atEnd=Number.isFinite(end)&&end>0&&t>=end-.1;
    if(end>0&&audio.readyState>=1&&!allowEnd&&
      ((atEnd&&good<end-2)||(audio.ended&&t<end-1))){
      // A seek out of EOF clears .ended immediately, but the browser may
      // already have queued its automatic pause and ended notifications.
      discardEnd=audio.ended;
      e.stopImmediatePropagation();reconnect();return;
    }
    if(type==='ended'&&!audio.ended){e.stopImmediatePropagation();return}
    if(type==='error'&&continuous&&wanted){
      e.stopImmediatePropagation();reconnect();return;
    }
    if(type==='pause'&&!audio.ended&&!audio.error){
      if(!audio.paused){e.stopImmediatePropagation();return}
      wanted=false;stopTimers();
    }
    if(type==='ended'){wanted=false;stopTimers();return}
    if(type==='seeking'&&!atEnd)allowEnd=false;
    if(type==='waiting'||type==='stalled'||type==='play')watchStall();
    if(type==='loadedmetadata'){
      // A second seek can clear pendingTime between HAVE_METADATA and
      // delivery of this event. Older adapters then apply zero. Capture
      // the real target before their handler and restore only that reset.
      if(continuous&&!w.podcastStream){
        const requested=w.mediaTime(position()),src=audio.src;
        if(requested>0)audio.addEventListener('loadedmetadata',()=>{
          if(audio.src===src&&audio.currentTime===0)audio.currentTime=requested;
        },{once:true});
      }
      awaiting=false;
    }
    if(!awaiting&&!audio.error&&audio.readyState>=1&&
       ['seeking','seeked','playing','timeupdate'].includes(type)){
      const next=position();
      if(Number.isFinite(next)&&next>=0){
        if(type==='seeking'&&retry&&wanted&&Math.abs(next-good)>.25){
          good=next;reload();return;
        }
        if(next!==good){w.clearTimeout(stall);stall=null}
        good=next;
        if(type==='timeupdate'&&!audio.paused&&Date.now()-lastRetry>10000)failures=0;
      }
    }
  }
  d.addEventListener('input',e=>{
    if(e.target.matches('input[type=range]')&&Number(e.target.max)>=duration()-1)
      allowEnd=Number(e.target.value)>=Number(e.target.max)-.1;
  },true);
  // A click changes intent synchronously. Its media pause event may arrive
  // after an already queued timeupdate or a seek reporting the bogus EOF.
  d.querySelector('#play,#play-toggle').addEventListener('click',e=>{
    if(!audio.paused){
      wanted=false;stopTimers();
    }else if(wanted&&retry&&e.currentTarget.getAttribute('aria-label')==='Pause'){
      wanted=false;stopTimers();e.stopImmediatePropagation();
      if(api)api.pausePlayback();else w.syncPlay();
    }else if(continuous&&audio.error){
      wanted=true;e.stopImmediatePropagation();reload();
    }
  },true);
  if(continuous)for(const [id,delta] of [['back',-15],['forward',15]]){
    d.getElementById(id).addEventListener('click',e=>{
      if(!awaiting||audio.readyState)return;
      // A failed request can reset native currentTime to 0. Use the actual
      // pending bookmark, not that empty clock, until the adapter is ready.
      e.stopImmediatePropagation();
      w.seek(w.bookTime()+delta);good=w.bookTime();
      if(retry&&wanted)reload();
    },true);
  }
  for(const type of ['loadstart','loadedmetadata','play','playing','timeupdate','seeking','seeked','pause','ended','error','waiting','stalled'])
    audio.addEventListener(type,check,true);
  w.addEventListener('online',()=>{if(wanted&&(stall||retry))reload()});
  w.addEventListener('pagehide',stopTimers);
  const forward=d.querySelector(forwardButton);
  const atBoundary=button=>button===forward?position()>=duration()-.1:position()<=.01;
  // The edition clamps a deliberate skip in the last few seconds to EOF.
  // Recognize that synchronous seek, not an unexpected later decoder jump.
  forward.addEventListener('click',()=>{
    if(audio.seeking&&atBoundary(forward))allowEnd=true;
  });
  mountSeekRepeat(d,atBoundary);
  mountRateControl(d,audio,api);
  mountBookPaging(d,audio,api);
  d.addEventListener('ab:sleep',()=>{
    wanted=false;stopTimers();
    if(api)api.pausePlayback();else audio.pause();
  });
  // Only a deliberate skip can bypass the truncated-stream EOF guard.
  return end=>{
    wanted=false;stopTimers();allowEnd=true;
    audio.pause();w.seek(end);
  };
}

function mountRateControl(d,audio,api){
  const w=d.defaultView, control=d.querySelector('#speed,#rate-drag');
  const quantize=v=>Math.max(.5,Math.min(3,Math.round(v*10)/10));
  let value=quantize(audio.playbackRate), drag, wheel=0, lastWheel=0;
  // Frozen single-file editions round their internal saved value to a
  // quarter. Keep their original storage key, but restore the exact tenth.
  const key=api&&(w.location.pathname.startsWith('/antimemetics/')?'antimemetics.w01.v1':'threeWorlds.audio.v1')+'-playback-rate';
  if(api)try{value=quantize(Number(w.localStorage.getItem(key))||value)}catch{}
  function restore(){
    audio.defaultPlaybackRate=value;
    if(audio.playbackRate!==value)audio.playbackRate=value;
  }
  function set(rate){
    const next=quantize(rate);
    if(next===value)return;
    value=next;
    if(api){
      try{w.localStorage.setItem(key,String(value))}catch{}
    }else w.setRate(value);
    restore();
    control.dispatchEvent(new w.Event('input',{bubbles:true}));
  }
  if(!api&&value!==audio.playbackRate)w.setRate(value);
  restore();
  if(api)for(const ev of ['play','loadedmetadata'])audio.addEventListener(ev,restore);
  control.setAttribute('aria-valuemin','.5');
  const intercept=e=>{e.stopImmediatePropagation();if(e.cancelable)e.preventDefault()};
  function cancel(){
    if(!drag)return;
    const {id,start}=drag;drag=null;
    if(control.hasPointerCapture(id))control.releasePointerCapture(id);
    set(start);
  }
  control.addEventListener('pointerdown',e=>{
    e.stopImmediatePropagation();
    if(drag||e.button!==0||!e.isPrimary)return;
    e.preventDefault();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:value,moved:false};
    control.setPointerCapture(e.pointerId);
  },true);
  control.addEventListener('pointermove',e=>{
    e.stopImmediatePropagation();
    if(drag?.id!==e.pointerId)return;
    set(drag.start+readerDragSteps(drag,e,12)/10);
  },true);
  control.addEventListener('pointerup',e=>{
    e.stopImmediatePropagation();
    if(drag?.id!==e.pointerId)return;
    const tap=!drag.moved&&Math.hypot(drag.x-e.clientX,drag.y-e.clientY)<=4;
    drag=null;
    if(tap)set(value+.1);
  },true);
  for(const event of ['pointercancel','lostpointercapture'])control.addEventListener(event,e=>{
    e.stopImmediatePropagation();if(e.pointerId===drag?.id)cancel();
  },true);
  w.addEventListener('blur',cancel);
  d.addEventListener('visibilitychange',()=>{if(d.hidden)cancel()});
  control.addEventListener('click',e=>{intercept(e);if(e.detail===0)set(value+.1)},true);
  control.addEventListener('wheel',e=>{
    e.stopImmediatePropagation();
    if(control.disabled||drag||e.ctrlKey||e.metaKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
    e.preventDefault();
    if(e.timeStamp-lastWheel>300||wheel*e.deltaY<0)wheel=0;
    lastWheel=e.timeStamp;
    wheel+=e.deltaY*(e.deltaMode===1?40:e.deltaMode===2?100:1);
    if(Math.abs(wheel)>=60){set(value-Math.sign(wheel)/10);wheel=0}
  },{capture:true,passive:false});
  w.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,textarea,select,[contenteditable=true]')||d.querySelector('dialog[open]'))return;
    const step=({'<':-1,'>':1})[e.key]??(e.target===control?
      ({ArrowDown:-1,ArrowLeft:-1,ArrowRight:1,ArrowUp:1,Home:-30,End:30})[e.key]:null);
    if(step!=null){intercept(e);set(value+step/10)}
  },true);
}
// END standalone transport
// The legacy readers draw a line but not a word. Packet readers expose
// findWord() in book time, with the codec correction already applied.
function mountNarration(d){
  const win=d.defaultView, api=win.readerApi, audio=d.querySelector('audio');
  const reader=d.getElementById('reader');
  if(!api&&!win.findWord)return;
  const clock=api?.globalCurrentTime||win.bookTime||win.playbackPosition;
  const line=api?null:d.createElement('span');
  if(line){
    line.className='ab-line';line.hidden=true;line.setAttribute('aria-hidden','true');
    d.body.append(line);
  }
  reader.classList.add('ab-narrated');
  let spoken=null, rowY=null, timer=0, frame=0, sleepingAt=null;
  function drawRow(word,force){
    const r=Array.from(word.getClientRects()).find(r=>r.width&&r.height);
    if(!r){line.hidden=true;return}
    const y=win.scrollY+r.top+r.height/2;
    if(!force&&!line.hidden&&Math.abs(y-rowY)<1)return;
    rowY=y;
    // Use individual line fragments rather than a paragraph's bounding
    // box. No wrappers or new text nodes in the searchable/bookmarked text.
    const range=d.createRange();
    range.selectNodeContents(word.closest('p,li,h2,h3,blockquote,pre,td')||word.parentNode);
    let left=r.left,right=r.right;
    for(const box of range.getClientRects()){
      if(!box.width||Math.abs(box.top+box.height/2-r.top-r.height/2)>=r.height/2)continue;
      left=Math.min(left,box.left);right=Math.max(right,box.right);
    }
    const pitch=parseFloat(win.getComputedStyle(word).lineHeight);
    const height=Math.min(r.height+4,pitch||r.height+4);
    Object.assign(line.style,{top:(y-height/2)+'px',left:(left+win.scrollX-2)+'px',
      width:(right-left+4)+'px',height:height+'px'});
    line.hidden=false;
  }
  function paint(force=false){
    if(d.hidden||!win.frameElement?.isConnected)return;
    const word=(api?api.currentNarrationWord():win.findWord(clock()))||null;
    if(word!==spoken){
      spoken?.classList.remove('ab-spoken');
      spoken=word?.isConnected?word:null;
      spoken?.classList.add('ab-spoken');
    }else if(!force)return;
    if(!line)return;
    if(spoken)drawRow(spoken,force);
    else line.hidden=true;
  }
  function stop(){
    win.clearTimeout(timer);timer=0;
    win.cancelAnimationFrame(frame);frame=0;
  }
  function tick(){
    timer=0;
    if(d.hidden||!win.frameElement?.isConnected)return;
    paint();
    // Native timeupdate can be a quarter-second apart, skipping short words.
    if(!audio.paused&&!audio.ended&&!audio.seeking&&audio.readyState>=2)
      timer=win.setTimeout(tick,40);
  }
  function refresh(){
    if(d.hidden||frame)return;
    frame=win.requestAnimationFrame(()=>{
      frame=0;
      if(d.hidden)return;
      if(api){
        // Legacy geometry can predate the shell, font or spelling change.
        reader.querySelector('.narration-row-highlight')?.classList.remove('visible');
        api.syncNarration(false);
      }
      paint(true);
    });
  }
  function sync(){
    if(!timer)tick();
    else if(audio.paused||audio.seeking){stop();paint()}
  }
  function wakePacket(){
    if(d.hidden||!win.frameElement?.isConnected)return;
    win.updatePlayback();
    refresh();
    // The packet player normally only follows on a *new* word while playing.
    // A lock-screen pause or seek can already have selected that word.
    const word=win.findWord(clock());
    if(!word||!d.getElementById('return-audio')?.hidden||
       d.getElementById('follow')?.getAttribute('aria-pressed')!=='true'||
       d.querySelector('dialog[open],.text-only,[data-book-text-only=true],[data-audio-controls=off]'))return;
    const r=word.getBoundingClientRect();
    if(r.top<0||r.bottom>win.readingBottom())win.scrollToNode(word);
  }
  function visibility(){
    stop();
    if(d.hidden){sleepingAt=clock();return}
    const advanced=sleepingAt!==null&&Math.abs(clock()-sleepingAt)>.1;
    sleepingAt=null;
    if(api){
      api.syncNarration(!audio.paused);
      // The pager suppresses a second automatic turn for 400ms. A paused
      // seek during that window won't get a subsequent playback tick.
      const word=api.currentNarrationWord();
      if(advanced&&word&&!api.isUserDetached()&&api.narrationDirection(word))
        api.scrollToNarration(word,'instant');
    }else if(advanced){
      // A paused lock-screen seek can end in a packet that was never mounted.
      const part=win.sliceAt?.(clock());
      if(part&&!part.rows)win.mount(part).then(wakePacket).catch(win.displayError);
      else wakePacket();
    }
    else win.updatePlayback();
    tick();refresh();
  }
  for(const type of ['playing','timeupdate','pause','seeked','ended'])audio.addEventListener(type,sync);
  for(const type of ['seeking','waiting','emptied'])audio.addEventListener(type,stop);
  d.addEventListener('visibilitychange',visibility);
  win.addEventListener('pagehide',stop);
  win.addEventListener('pageshow',visibility);
  win.addEventListener('reader:layout',refresh);
  win.addEventListener('resize',refresh);
  d.fonts?.addEventListener('loadingdone',refresh);
  new win.ResizeObserver(refresh).observe(reader);
  refresh();
}
// Seconds on the original book clock, never on a trimmed copy. Each entry
// is [duration, [start, end), ...] keyed by the recording fingerprint.
// Reviewed metadata + transcript boundaries only: some chapters called
// "Opening Credits" contain the story, or even the entire first part.
const creditRegions={
  '07e74e25ee368216': [106144.972, [0,8.55], [106050.5,106144.972]], // Unsong
  'ec4dbc2448093a36': [593026.729, [0,12.73]], // Project Lawful
  '5fed42003246d5c7': [25572.901, [0,12.55]], // Galapagos
  '3f8cbb69f8846d7a': [18712.516, [0,7.58], [18704.84,18712.516]], // Slaughterhouse-Five
  // Metropolitan Man changes files at session boundaries (Opus and MP3).
  'ef0c763381785a7f': [3291, [0,20.05]],
  '72004ecf79a97db5': [3291, [0,20.05]],
  'a6a2541a1584c08a': [3078.85059, [2994,3078.85059]],
  '407594d11dca90ef': [3078.85059, [2994,3078.85059]],
  '41cf7fff50a45819': [13742.488, [0,18.013], [13719.598,13742.488]], // $100M Offers
  'abd261d24d39a5a1': [56442.593, [0,17.987], [56407.08,56442.593]], // 12 Rules for Life
  'c4ff694feaf0aac6': [77989.153, [0,42.7], [77927.5,77989.153]], // A Fire Upon the Deep
  '3c82701f11cf1518': [29870.136, [0,28.48], [29832.28,29870.136]], // A Hunter-Gatherer's Guide to the 21st Century
  '36c7938db0110a02': [29862.583, [0,24.653], [29817.44,29862.583]], // A Portrait of the Artist as a Young Man
  '842b7c4366c1c848': [72865.696, [0,10.2], [72839.7,72865.696]], // Adults in the Room
  'f1d40ca7fae69bea': [7667.341, [0,15.093], [7622.587,7667.341]], // Agent 355
  'b86fc8f9616b4ff3': [95433.754, [0,20.93], [95323.8,95433.754]], // American Prometheus
  '876a006f9f16db92': [12321.688, [0,29.05], [12316.2,12321.688]], // Animal Farm
  '43e37dbeb24219ac': [128130.816, [0,18.6], [128072.816,128130.816]], // Anna Karenina
  '741498eaa83a4414': [44146.134, [0,29.013], [44109.307,44146.134]], // Arguing with Zombies
  '90a5d206e387d75e': [226595.133, [0,10.1], [226551.133,226595.133]], // Atlas Shrugged
  '112df1b7206311d0': [42449.373, [0,43.613], [42424.44,42449.373]], // Blindsight
  '34849ac9d182dbbd': [68197.406, [0,43.55], [68155.406,68197.406]], // Bowling Alone: Revised and Updated
  'de586806e1fa6822': [19930.201, [0,41.12], [19910.901,19930.201]], // Bronze Age Mindset
  '15655da80478fd0d': [176237.606, [0,40.627], [176201.56,176237.606]], // Capital and Ideology
  '2de0cfe237cca704': [155093.496, [0,15.52], [155071.28,155093.496]], // Capital: Volume 1
  'e91ea63fccaed1ae': [8528.644, [0,31.6], [8442.644,8528.644]], // Carmilla
  '12914513b030bbdf': [39190.726, [0,13.893], [39157.507,39190.726]], // Chaos
  '643600181b8b6f76': [91251.468, [0,15.95], [91208.648,91251.468]], // Conversación en La Catedral
  '6fa9b2e807b82bab': [90114.346, [0,28.8], [90092.133,90114.346]], // Crime and Punishment (Recorded Books Edition)
  '3dcb95dd38ce4437': [42172.723, [0,15.227], [42145.933,42172.723]], // Dear Reader
  '6d93169e6082805e': [64135.413, [0,31.027], [64114.613,64135.413]], // Debt - Updated and Expanded
  'f15d3fe0eb85d53a': [27884.051, [0,24.3], [27773.751,27884.051]], // Deep Work
  '12def3d9564e99f8': [22719.233, [0,48.013], [22682.233,22719.233]], // Designing Your Life
  '587b43aabe8160c1': [52642.108, [0,22.027], [52606.067,52642.108]], // Dissolving Illusions
  '2dcb987b8e1d2d79': [33143.736, [0,36], [33102.736,33143.736]], // Dollars and Sense
  'c0068f5040e7eb63': [19479.406, [0,10.6], [19467.856,19479.406]], // Don Quijote de la Mancha
  '78236aff013a0f58': [26568.081, [0,61.05], [26502.08,26568.081]], // Dubliners
  '32a7a237dc3a510f': [45530.221, [0,16.4], [45491.221,45530.221]], // Echopraxia
  '958bda8c7ca8650b': [121883.569, [0,16.7], [121844.569,121883.569]], // El Espía del Inca
  '681550e1ba217ba4': [10101.636, [0,8.3], [10091.036,10101.636]], // El Llamado de la Selva
  '3dad32d76d90e1b6': [53113.691, [0,8.147], [53109.891,53113.691]], // Emma
  'ba3a0ed4f1a22864': [30074.526, [0,31], [29917.3,30074.526]], // Emma (Audio drama)
  '6563c0a729f77bca': [58973.484, [0,16.5], [58927.36,58973.484]], // Eragon
  '34ff2d5c46f6ce0d': [4601.614, [0,22], [4597.314,4601.614]], // Focusing
  'd976e282b8844f00': [58997.408, [58897.208,58997.408]], // For Whom the Bell Tolls
  '882622f9f8a8c4fa': [28272.706, [0,49.627], [28238.08,28272.706]], // Freakonomics
  '0e24cd45cd03b787': [24230.789, [0,13.27], [24226.609,24230.789]], // Gym Launch Secrets
  'd6edb75beeea63d3': [329058.471, [0,12.55], [329038.6,329058.471]], // Harry Potter and the Methods of Rationality
  'c9aa6c40ab52c42a': [52393.883, [0,16.413], [52263.947,52393.883]], // How Not to Kill Yourself
  '9b3e8c3a29d465e6': [51150.344, [0,34.75], [51142.084,51150.344]], // Human Smoke
  'b9bd002c67f59780': [22743.864, [0,35.8], [22632.613,22743.864]], // If Anyone Builds It, Everyone Dies
  '7f77cda95d4064ac': [231119.958, [0,50.987], [231041.08,231119.958]], // Infinite Jest
  '465b9b3a58c697d2': [69061.134, [0,18.72], [69007.16,69061.134]], // Jane Eyre
  '09fa8d8d68c64a5b': [68916.651, [0,13.55], [68880.951,68916.651]], // Kafka on the Shore
  'fbf60f68468f81ab': [44349.624, [0,15.45], [44285.084,44349.624]], // La amiga estupenda
  '3aa9a4faa5e423e3': [41219.373, [0,8.84], [41189.373,41219.373]], // Lolita
  'be5cd8c47f1887e7': [38302.205, [0,56.55], [38288.6,38302.205]], // Lord of Light
  'b06139267427f552': [48026.986, [0,17.28], [47985.387,48026.986]], // Maelstrom
  'd36ee0d91333b86f': [69934.326, [0,17.387], [69884.64,69934.326]], // Manias, Panics, and Crashes (Seventh Edition)
  '6e526d3b53688ba3': [53128.641, [0,6.547], [53115.947,53128.641]], // Mansfield Park
  '03a1dd59796af975': [111156.136, [0,24.95], [111117.136,111156.136]], // Maps of Meaning
  'ac3f98ab2fd2bd23': [61420.443, [0,16.28], [61386.043,61420.443]], // Master Assassins
  '85b46e1e8442509f': [71117.024, [0,80.3], [23063,23578.5], [45301.25,45726.6], [70801.024,71117.024]], // Mistborn: The Final Empire
  '1ad9bed8ba010f68': [85954.926, [0,35.7], [85890.526,85954.926]], // Moby Dick
  '9e1605ed540f18db': [47786.918, [0,52.82], [47511.693,47786.918]], // My Own Words
  '527866f5c67a93d5': [34608.321, [0,16], [34559.821,34608.321]], // Más allá del invierno
  'df3ee47ca455ff34': [37881.484, [0,10.68], [37855.3,37881.484]], // Neuromancer
  '863d6f676bfbb923': [10066.781, [0,15.32], [10048.107,10066.781]], // On Having No Head
  '6bd270f811b19139': [61689.019, [0,32.547], [61650.027,61689.019]], // Outlive
  'c9cfb454ee5f3dc4': [126659.772, [0,16], [126629.772,126659.772]], // Perhaps the Stars
  '0817ec3a9802c31f': [46702.276, [0,11.22], [46675.036,46702.276]], // Permutation City
  'fd5dda378d3fd9a1': [29623.383, [0,7.413], [29616.173,29623.383]], // Persuasion
  '24867950881591bc': [11850.304, [0,8.1], [11727.304,11850.304]], // Peter Pan (Audio drama)
  '23791c687e27cd29': [41731.418, [0,26.96], [41684.318,41731.418]], // Pride and Prejudice
  '816918897966db7b': [186670.499, [0,16.87]], // Rationality: From AI to Zombies
  '1d46bfa415add9d1': [55100.219, [0,15.453], [55068.173,55100.219]], // Sapiens
  '68b9962ec56f7081': [41123.671, [0,19.587], [41065.187,41123.671]], // Sense and Sensibility
  'e8862a63de80b6e8': [63028.437, [0,18.66], [62997.377,63028.437]], // Seven Surrenders
  '8d7a133556992849': [60895.691, [0,39], [27987.7,28333.2], [60599.571,60895.691]], // Seven Surrenders (GraphicAudio)
  'd2fc78b214cc4c91': [114909.504, [0,25.44], [114838.504,114909.504]], // Seveneves
  'f304753c82c75095': [126924.246, [0,21], [126884.946,126924.246]], // Sexual Personae
  '522c4832440d8a6a': [92397.723, [0,17.933], [92362.507,92397.723]], // Sidewinders
  '3069c5cb34d86c8a': [6851.376, [0,18.35]], // Significant Digits (Chapters 1-3)
  '06166d035a668e33': [22688.746, [0,18.707], [22646.173,22688.746]], // Slow Productivity
  'ffb1a07128bdfe11': [61446.673, [0,2.48], [61407.4,61446.673]], // Snow Crash
  'd223f6bd0342456f': [43039.993, [0,15.533], [43004.973,43039.993]], // Starfish
  '8ed13727db43cee1': [58992.733, [0,16.96], [58969.693,58992.733]], // Starting Strength
  '05c8b7607a7aa757': [37405.898, [0,15.91], [37357.027,37405.898]], // Stories of Your Life and Others
  '9c62507873c4a45f': [53827.086, [0,40.55], [53793.486,53827.086]], // Sugar in the Blood
  '519ba99a91a7478a': [35119.389, [0,30.507], [35083,35119.389]], // Superforecasting
  '448e5c982603c560': [41521.524, [0,13.853], [41432.3,41521.524]], // Surely You're Joking, Mr. Feynman!
  '82263ff9ecfbb023': [73400.073, [0,26.693], [73304.25,73400.073]], // Surface Detail
  'e3597d77d5f22b87': [32088.976, [0,23.69], [32038.8,32088.976]], // The Bhagavad Gita
  '925298f420eb7873': [56919.009, [0,16.3], [56881.013,56919.009]], // The Black Swan, Second Edition: The Impact of the Highl
  '8e2eec48478b1165': [75209.138, [0,33.04], [75149.638,75209.138]], // The Brethren
  'c4c92e59f91b06e6': [6485.823, [0,11.92], [6444.573,6485.823]], // The Burnout Generation
  '7cc6371fea77bff1': [5079.164, [0,25.08], [1246.7,1263.86], [3258.8,3276.2], [5062.5,5079.164]], // The Call of Cthulhu
  '00abb19dbc835450': [18780.434, [0,13.3], [18747.434,18780.434]], // The Common Good
  '6faf0e17857af7d6': [39142.829, [0,25.68], [39043.093,39142.829]], // The Deficit Myth
  'e7768d1b4402f542': [52722.089, [0,14.6], [52694.2,52722.089]], // The Divine Comedy
  '6cc252cc7e7b905f': [60306.313, [0,20.64], [60252.213,60306.313]], // The End of the World Is Just the Beginning
  '2d04bb165949ae4a': [41181.051, [0,19.6], [41106.533,41181.051]], // The Extended Mind
  '3bc7bb89377d52b7': [115550.901, [0,9.52], [115496.44,115550.901]], // The Fountainhead
  'c5eca108a8c93dfd': [957975.401, [0,58.6], [957920.36,957975.401]], // The Fyodor Dostoyevsky Complete Collection
  'f15cbcfecb76e2a7': [39678.689, [0,29.453], [39610,39678.689]], // The Handmaid's Tale
  'cdb0a4df612b4c6e': [37510.779, [0,19.92], [37461.2,37510.779]], // The Hobbit
  '3a83e2a4fff7acea': [298407.224, [0,21], [298369.36,298407.224]], // The Holy Bible: King James Version
  '34841900a96a3404': [8458.491, [0,16.02], [8442.751,8458.491]], // The Hugging Face Incident
  'b5f5230ba2d69e5c': [33028.744, [0,8.95], [32982.744,33028.744]], // The Machiavellians
  '83e7ccb23ae40a26': [134858.103, [0,11.25], [134833.503,134858.103]], // The Magic Mountain
  '2e73ee83b432d018': [6900.104, [0,13.253], [6868.427,6900.104]], // The Minuteman
  '6116ccbca1d5c8bc': [59465.084, [0,40.1], [59425.6,59465.084]], // The Moral Animal
  '0e8603c27e8b7dac': [27043.708, [0,17.267], [27000.013,27043.708]], // The Murder of Roger Ackroyd
  '8d3d59a539f41b69': [20383.028, [0,16.893], [20349.65,20383.028]], // The Myth of Sisyphus
  '39d7091050b7c18a': [108454.809, [0,32.32], [108430.159,108454.809]], // The Night of the Swarm
  '21d511595f3566f9': [8921.341, [0,42.893], [8856.667,8921.341]], // The Old Man and the Sea
  '63f66ec5a8af6f80': [34917.276, [0,33.6], [34890.276,34917.276]], // The Physics of Wall Street
  '1a5909b705fad78d': [69332.198, [0,15.893], [69292.893,69332.198]], // The Qur'an
  '5b31fc2dcfb30df0': [98459.553, [0,17.32], [98432.707,98459.553]], // The Real Anthony Fauci
  '6b38b12bc54aeac8': [69222.938, [0,32.44], [69211.978,69222.938]], // The Red Wolf Conspiracy
  'aa7559adaf9d0345': [85641.246, [0,33.53], [85632.236,85641.246]], // The River of Shadows
  'd3cebe84d4b55ffa': [42712.311, [0,17.56], [42670.907,42712.311]], // The Romance of American Communism
  '0726d6bd0924fa2f': [98609.078, [0,34.15], [98598.278,98609.078]], // The Ruling Sea
  'c6801194f1d912d7': [39733.999, [0,3.16], [38835.16,39733.999]], // The Sandman
  'fd110b3bbbe6d4a4': [57753.493, [0,28], [57670.5,57753.493]], // The Science of Enlightenment
  'a129f09513f13203': [58331.584, [0,40], [58271.684,58331.584]], // The Selfish Gene
  'fa00f8cfb01a0569': [49075.731, [0,15.88], [49031.6,49075.731]], // The Spirit Catches You and You Fall Down
  '8f976204b57ed369': [48373.273, [0,43.6], [48307.3,48373.273]], // The Three-Body Problem
  '0e56a2b0b75fd7a9': [28985.674, [0,7.91]], // The Trial
  'd1d090ec809147d1': [61691.5, [0,14.16], [61665.39,61691.5]], // The Will to Battle
  'c2dbff43f2f7e06d': [56428.445, [0,29.53], [28507.7,29107.1], [55947.445,56428.445]], // The Will to Battle (GraphicAudio)
  '0349952d217511b4': [72131.459, [0,16.85], [72093.459,72131.459]], // Thinking, Fast and Slow
  'ac6736874ea5cb99': [46621.908, [0,20.25], [46611.608,46621.908]], // Thus Spoke Zarathustra
  '15146a8c0ac76640': [73057.61, [0,16.86], [73028.67,73057.61]], // Too Like the Lightning
  'f6756bba63a1a0b7': [98220.996, [0,18], [98216.996,98220.996]], // Ulysses
  '796a8a2f18016275': [21217.234, [0,33.7], [21138.234,21217.234]], // Waking Up
  'a894cc0c33a92ca2': [41084.444, [0,20.35], [41075.374,41084.444]], // Welcome to the Monkey House
  '7eb29deead0ed1dc': [34321.079, [0,21.46], [34309,34321.079]], // What Doesn't Kill Us
  'b01b7b94f9e47565': [15036.224, [0,15.6], [14997.824,15036.224]], // What Kind of Creatures Are We?
  'dbd23a7bb93783fa': [49929.023, [0,36.3], [49865.2,49929.023]], // Why We Sleep
  '0d9f7d6ad24e8379': [62225.424, [0,70.56], [62196,62225.424]], // Why Zebras Don't Get Ulcers
  '336f8b43784b46f3': [45132.436, [0,10.133], [45105.947,45132.436]], // Wuthering Heights
  'af7a94961cf791d4': [10098.939, [0,2.6], [9990.939,10098.939]], // You Ought to Know Adam Wade
};

function recordingCredits(hash,rows){
  if(hash!=='527b047346f0dc9c')return creditRegions[hash];
  // The same bumper and promo are present in each of these 145 tracks.
  // Keep the spoken chapter number; cross both sides of a join in one seek.
  if(rows.length!==145||rows[0][1]!==0||rows[144][1]!==472610.349)return;
  const duration=478058.421;
  return [duration,...rows.map(([,t],i)=>[i?t-41:0,t+5.72]),[duration-41,duration]];
}

function mountCredits(d,panel,rows,finish){
  const w=d.defaultView,audio=d.querySelector('audio'),seek=d.getElementById('seek');
  if(w.volumeClock)return; // Collection-level credits are outside each work.
  // The decoder may be playing a blob, but Download retains the edition URL.
  const file=d.getElementById('download');
  const packets=typeof w.expectedAudioDuration==='function';
  const clock=packets?w.playbackPosition:w.bookTime;
  if(!clock||!w.seek||!seek)return;
  const hash=file?.pathname?.match(/-([a-f0-9]{16})\.webm$/)?.[1];
  const single=recordingCredits(hash,rows);
  if(!packets&&!single)return;
  let entry=single,source;
  function refresh(){
    if(packets){
      source=audio.src;
      const mc=source&&new w.URL(source).searchParams.get('mc');
      entry=mc&&creditRegions[mc.slice(0,16)];
    }else if(!file.pathname.endsWith('-'+hash+'.webm'))entry=null;
    else entry=single;
  }
  refresh();
  audio.addEventListener('loadstart',refresh);
  const key='audiobooks:skip-credits:v1';
  const button=d.createElement('button');
  button.type='button';button.id='ab-skip-credits';
  button.setAttribute('aria-label','Skip credits');
  let enabled=true;
  function set(on){
    enabled=on;
    button.setAttribute('aria-pressed',String(on));
    button.textContent=(on?'\u2713 ':'')+'Skip credits';
  }
  try{enabled=w.localStorage.getItem(key)!=='off'}catch{}
  set(enabled);
  button.onclick=()=>{
    set(!enabled);
    try{w.localStorage.setItem(key,enabled?'on':'off')}catch{}
  };
  w.addEventListener('storage',e=>{
    if(e.key===key||e.key===null)set(e.newValue!=='off');
  });
  const setting=panel.querySelector('.ab-playbar-setting');
  if(setting){
    const caption=d.createElement('span');
    caption.textContent='Playbar';
    setting.firstChild.replaceWith(button,caption);
    setting.lastElementChild.title='Playbar scale';
  }
  else panel.append(button);

  // Use the reader's own seek so cached windows, text, and resume all move
  // together. Do not rewrite a saved position just because a book opened.
  let boundaryTimer;
  function cancelBoundary(){
    if(boundaryTimer!=null)w.clearTimeout(boundaryTimer);
    boundaryTimer=null;
  }
  function skip(preplay){
    cancelBoundary();
    if(!enabled||audio.error||(!preplay&&audio.paused))return;
    if(packets&&source!==audio.src)refresh();
    if(!entry||Math.round(Number(seek.max)*1000)!==Math.round(entry[0]*1000))return;
    const t=clock();
    if(!Number.isFinite(t))return;
    // Firefox can report just below a seek target. Don't loop at that edge.
    for(let i=1;i<entry.length;i++){
      const [start,end]=entry[i];
      if(t<start){
        // At 3x an entire word can play between timeupdates. Wake only near
        // the boundary and recheck the media clock in case playback stalled.
        const delay=(start-t)*1000/audio.playbackRate;
        if(!preplay&&!audio.seeking&&audio.readyState>=2&&delay>0&&delay<=1000){
          boundaryTimer=w.setTimeout(()=>{if(clock()>t)skip()},Math.max(25,delay));
        }
        return;
      }
      if(t>=end-.025)continue;
      if(end===entry[0]){
        // Don't launch the decoder into the credits on a paused resume.
        preplay?.stopImmediatePropagation();
        finish(Number(seek.max));
      }else w.seek(end);
      return;
    }
  }
  d.getElementById('play').addEventListener('click',e=>{
    if(audio.paused&&!audio.ended)skip(e);
  },true);
  for(const event of ['pause','seeking','loadstart','waiting','ended'])audio.addEventListener(event,cancelBoundary);
  for(const event of ['play','playing','seeked','timeupdate','ratechange']){
    audio.addEventListener(event,()=>skip(),true);
  }
}

// A replacement recording can move every subsequent chapter without changing
// the searchable table of contents. Read the mounted edition, even offline.
function editionRows(w,rows){
  if(w.readerApi)return w.readerApi.chapters.map(c=>[c.label,c.start]);
  if(!w.bookTime||!w.currentChapter)return rows;
  const loaded=[];
  let c=w.currentChapter(Infinity);
  while(c&&Number.isFinite(c.start)){
    loaded.push([c.label,c.start]);
    const previous=w.currentChapter(c.start-.0001);
    if(!previous||previous.start>=c.start)break;
    c=previous;
  }
  if(!loaded.length)return rows;
  return loaded.reverse().concat(rows.slice(loaded.length).map(([label])=>[label,Infinity]));
}
function toolButton(node,label,path){
  node.type='button';node.classList.add('ab-tool');
  node.setAttribute('aria-label',label);node.title=label;
  node.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="'+path+'"/></svg>';
  return node;
}
const playbarKey='audiobooks:playbar:v1';
function mountPlaybarSetting(d,panel,change){
  const w=d.defaultView,setting=d.createElement('div'),pill=d.createElement('button');
  setting.className='ab-playbar-setting';
  pill.type='button';pill.className='ab-playbar-mode';
  pill.setAttribute('role','switch');pill.setAttribute('aria-label','Whole-book playbar');
  pill.innerHTML='<span>Chapter</span><span>Book</span>';
  setting.append('Playbar',pill);
  (panel.querySelector('.ab-reading-setting')||panel.querySelector('.ab-display')).after(setting);
  function select(book,save=false){
    if(pill.getAttribute('aria-checked')===String(book))return;
    pill.setAttribute('aria-checked',String(book));
    if(save)try{w.localStorage.setItem(playbarKey,book?'book':'chapter')}catch{}
    change(book);
  }
  pill.onclick=()=>select(pill.getAttribute('aria-checked')!=='true',true);
  pill.onkeydown=e=>{
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
    e.preventDefault();e.stopPropagation();select(e.key==='ArrowRight',true);
  };
  w.addEventListener('storage',e=>{
    if(e.key===playbarKey||e.key===null)select(e.newValue==='book');
  });
  let mode;
  try{mode=w.localStorage.getItem(playbarKey)}catch{}
  select(mode==='book');
}
function mountChapterBar(d,rows,keys,panel){
  rows=rows.filter(row=>Number.isFinite(row[1]));
  const w=d.defaultView,api=w.readerApi,audio=d.querySelector('audio');
  const absolute=d.getElementById('seek'),nativeTime=d.getElementById('time');
  const clock=api?.globalCurrentTime||w.bookTime||w.playbackPosition;
  if(!rows.length||!clock||!absolute)return;
  const bar=d.createElement('div');bar.className='ab-timeline';
  const before=toolButton(d.createElement('button'),'Previous chapter','M5 5v14M19 5 9 12l10 7z');
  const after=toolButton(d.createElement('button'),'Next chapter','M19 5v14M5 5l10 7-10 7z');
  const center=d.createElement('div');center.className='ab-track';
  const range=d.createElement('input');
  range.type='range';range.min=0;range.step='any';range.id='ab-chapter-seek';
  const elapsed=d.createElement('button'),title=d.createElement('span');
  elapsed.type='button';elapsed.className='ab-elapsed';
  elapsed.title='Return to narration';
  elapsed.onclick=()=>d.dispatchEvent(new w.Event('ab:return'));
  const total=d.createElement(nativeTime?'button':'span');
  title.className='ab-chapter-title';
  center.append(range,elapsed,title,total);bar.append(before,center,after);
  keys.before(bar);
  // Leave the edition's own absolute clock in place for media keys, saved
  // places, switching codecs, and interrupted-stream recovery.
  for(const node of keys.parentElement.querySelectorAll('.scrubber,.chapter-seek,.player-times,.player-time'))
    node.classList.add('ab-book-clock');
  const format=t=>{
    const s=Math.max(0,Math.floor(t)),m=Math.floor(s/60);
    return (m>=60?Math.floor(m/60)+':'+String(m%60).padStart(2,'0'):m)+':'+String(s%60).padStart(2,'0');
  };
  // Only packet-based editions reset the media clock between files. Keep
  // their native seek times and bookmarks separate from the displayed clock.
  const offsets=new Map();
  let packetTotal=0;
  const chapterStarts=rows.map(([,at,id,seconds])=>{
    if(id&&!offsets.has(id)){
      offsets.set(id,packetTotal);
      packetTotal+=seconds;
    }
    return at+(offsets.get(id)||0);
  });
  const chapterAt=t=>Math.max(0,chapterStarts.findLastIndex(at=>at<=t));
  let index=-1,preview=false,start=0,length=0,loading=false,whole=false;
  function marks(){
    const width=range.clientWidth-13;
    const stops=[];
    let last=0;
    if(whole&&length>0)for(const at of chapterStarts){
      const px=width*at/length;
      if(px-last<5||width-px<5)continue;
      const x=(6.5+px).toFixed(1)+'px';
      stops.push('transparent '+x+',var(--ab-break) '+x+' calc('+x+' + 1.5px),transparent 0');
      last=px;
    }
    range.style.setProperty('--ab-marks',stops.length?'linear-gradient(to right,'+stops.join(',')+')':'none');
  }
  function paint(offset){
    const value=Math.min(length,Math.max(0,offset));
    const label=rows[whole&&preview?chapterAt(value):index][0];
    if(title.textContent!==label)title.textContent=title.title=label;
    range.value=value;
    range.style.setProperty('--played',100*value/length+'%');
    const remaining=nativeTime?.textContent.startsWith('−');
    if(elapsed.textContent!==format(value)){
      elapsed.textContent=format(value);
      elapsed.setAttribute('aria-label',elapsed.textContent+' · '+elapsed.title);
    }
    total.textContent=remaining?'−'+format((length-value)/audio.playbackRate):format(length);
    if(nativeTime){
      const scope=whole?'book':'chapter';
      total.title=remaining?'Show '+scope+' duration':'Show remaining '+scope+' time at playback speed';
      total.setAttribute('aria-label',total.textContent+' · '+total.title);
    }
    range.setAttribute('aria-valuetext',label+', '+format(value)+' of '+format(length));
  }
  function sync(){
    if(preview||d.hidden)return;
    const t=clock(),packet=audio.dataset.week;
    // Metropolitan Man has one clock per session, not per book.
    // Media decoders can return just below a requested chapter boundary.
    const here=rows.findLastIndex(([,at,id])=>(!id||id===packet)&&at<=t+.01);
    index=here>=0?here:rows.findIndex(([,at,id])=>!id||id===packet);
    if(index<0)return;
    const row=rows[index],next=rows[index+1];
    const end=next&&next[2]===row[2]?next[1]:Number(absolute.max);
    start=whole?0:row[1];
    const span=whole?(packetTotal||Number(absolute.max)):end-start;
    if(!(span>0))return;
    if(span!==length){length=span;range.max=length;marks()}
    range.disabled=loading;
    before.disabled=loading||index===0;after.disabled=loading||!next;
    paint(whole?t+(offsets.get(packet)||0):t-start);
  }
  function followSeek(target){
    // Text may arrive after a paused seek. Don't let a late packet move a
    // reader who has since scrubbed to a different chapter.
    w.requestAnimationFrame(()=>{
      if(d.hidden||preview||target!==index)return;
      if(api){
        const word=api.currentNarrationWord();
        if(word)api.scrollToNarration(word,'instant');
        return;
      }
      if(d.getElementById('follow')?.getAttribute('aria-pressed')!=='true')return;
      const word=w.findWord(clock());
      if(word)w.scrollToNode(word);
      else d.getElementById('section-'+(target+1))?.scrollIntoView({block:'start',behavior:'instant'});
    });
  }
  async function switchPacket(target,time,heading){
    const packet=rows[target][2];
    loading=true;sync();
    try{
      await w.loadWeek(packet,time,{autoplay:!audio.paused});
      if(heading)w.requestAnimationFrame(()=>d.getElementById('section-'+(target+1))?.scrollIntoView({block:'start',behavior:'instant'}));
      else followSeek(target);
    }catch(e){w.displayError(e)}finally{loading=false;sync()}
  }
  function jump(delta){
    const target=index+delta,row=rows[target];
    if(!row||loading)return;
    const [,time,packet]=row;
    if(api){
      api.setUserDetached(false);api.seekAudioTo(time,true);
      d.getElementById(api.chapters[target].target)?.scrollIntoView({block:'start',behavior:'instant'});
    }else if(packet){
      if(packet!==audio.dataset.week)return switchPacket(target,time,true);
      // Centering a packet heading leaves the *previous* chapter at the
      // reading anchor used for share links. Land like a cross-file jump.
      w.seek(time);
      d.getElementById('section-'+(target+1))?.scrollIntoView({block:'start',behavior:'instant'});
    }else{
      // Reuse the edition's Contents action, including lazy text loading and
      // scroll stabilization while the adjacent packet is mounted.
      const local=target-rows.findIndex(r=>r[2]===packet);
      d.querySelectorAll('#chapter-list button')[local]?.click();
    }
    sync();
  }
  before.onclick=()=>jump(-1);after.onclick=()=>jump(1);
  // Legacy readers already own the chapter shortcuts. The other players
  // otherwise treat modified arrows as ordinary short skips.
  if(!api)w.addEventListener('keydown',e=>{
    const mac=/Mac|iPhone|iPad/.test(w.navigator.platform);
    if(!['ArrowLeft','ArrowRight'].includes(e.key)||e.metaKey||e.shiftKey||
       (mac?(!e.altKey||e.ctrlKey):(!e.ctrlKey||e.altKey))||
       d.querySelector('dialog:modal')||keys.getClientRects().length===0||
       e.target.closest?.('textarea,select,input:not([type=range]),[contenteditable=true]'))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!e.repeat)(e.key==='ArrowLeft'?before:after).click();
  },true);
  if(nativeTime)total.onclick=()=>{nativeTime.click();sync()};
  // Preview locally while dragging, then make just one network seek. Keep the
  // original bounds even if playback crosses a chapter during the gesture.
  range.oninput=()=>{preview=true;paint(Number(range.value))};
  range.onchange=()=>{
    preview=false;
    if(loading)return;
    // File seeks must stay outside the last 100 ms: a new recording
    // resets the transport's seek intent, and Firefox rounds to that
    // boundary. A deliberate End would otherwise look like a false EOF.
    const next=rows[index+1];
    const margin=whole||!next||next[2]!==rows[index][2] ? .15 : .1;
    let t=start+Math.min(Number(range.value),Math.max(0,length-margin));
    const target=whole?chapterAt(t):index,crossing=target!==index;
    if(whole&&offsets.size){
      const packet=rows[target][2];
      t-=offsets.get(packet);
      if(packet!==audio.dataset.week)return switchPacket(target,t,false);
    }
    if(api){api.setUserDetached(false);api.seekAudioTo(t,true)}
    else w.seek(t);
    sync();
    if(crossing){
      const part=w.sliceAt?.(t);
      // mount() returns the in-flight promise started by seek(), which
      // already handles and displays any packet error.
      if(part&&!part.rows)w.mount(part).then(()=>followSeek(target),()=>{});
      else followSeek(target);
    }
  };
  range.onpointercancel=range.onblur=()=>{preview=false;sync()};
  // Returning the thumb to the same value may not fire change.
  range.onpointerup=()=>w.requestAnimationFrame(()=>{if(preview){preview=false;sync()}});
  range.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    range.value=e.key==='Home'?0:e.key==='End'?length:Number(range.value)+(['ArrowRight','ArrowUp'].includes(e.key)?5:-5);
    range.dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  for(const event of ['timeupdate','seeked','seeking','loadedmetadata','ratechange'])audio.addEventListener(event,sync);
  d.addEventListener('visibilitychange',sync);
  // An offline seek can change the pending book clock before audio has metadata.
  new w.MutationObserver(sync).observe(absolute,{attributes:true,attributeFilter:['max','aria-valuetext']});
  new w.ResizeObserver(marks).observe(range);
  mountPlaybarSetting(d,panel,book=>{
    whole=book;preview=false;length=0;
    range.setAttribute('aria-label',book?'Position in book':'Position in chapter');
    sync();
  });
}
function displayControls(d,slug,panel){
  const w=d.defaultView, row=d.createElement('div'), select=d.getElementById('theme-mode');
  const themes=Array.from(panel.querySelectorAll('[data-theme-choice]'));
  const oldTheme=select||themes[0];
  oldTheme?.closest('.setting,.packet-row,label')?.setAttribute('hidden','');
  row.className='ab-display';
  row.innerHTML='<button type="button" class="ab-theme" aria-label="Dark theme">'+
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true" focusable="false">'+
    '<path d="M 20 8.69 V 4 h -4.69 L 12 0.69 L 8.69 4 H 4 v 4.69 L 0.69 12 L 4 15.31 V 20 h 4.69 L 12 23.31 L 15.31 20 H 20 v -4.69 L 23.31 12 L 20 8.69 Z M 12 18 c -0.89 0 -1.74 -0.2 -2.5 -0.55 C 11.56 16.5 13 14.42 13 12 s -1.44 -4.5 -3.5 -5.45 C 10.26 6.2 11.11 6 12 6 c 3.31 0 6 2.69 6 6 s -2.69 6 -6 6 Z"/>'+
    '</svg></button>'+
    '<div class="ab-size"><span>Text size</span></div>';
  const theme=row.firstChild,system=w.matchMedia('(prefers-color-scheme: dark)');
  const sync=()=>{
    const value=select?.value||themes.find(b=>b.classList.contains('active'))?.dataset.themeChoice;
    const dark=value==='dark'||(value!=='light'&&system.matches);
    theme.setAttribute('aria-pressed',String(dark));
    theme.title=dark?'Switch to light theme':'Switch to dark theme';
    return dark;
  };
  theme.onclick=()=>{
    const choice=sync()?'light':'dark';
    if(select){
      select.value=choice;
      select.dispatchEvent(new w.Event('input',{bubbles:true}));
      select.dispatchEvent(new w.Event('change',{bubbles:true}));
    }else themes.find(b=>b.dataset.themeChoice===choice)?.click();
    sync();
  };
  system.addEventListener('change',sync);
  // Three Worlds Collide's original standalone page clears the theme
  // attribute after its controls have read the preference.
  if(!select&&themes.length&&!d.documentElement.hasAttribute('data-theme'))
    themes.find(b=>b.classList.contains('active')&&b.dataset.themeChoice!=='auto')?.click();
  sync();w.requestAnimationFrame(sync);
  let size=d.getElementById('font-size'),setSize;
  if(size){
    size.closest('.setting,label').hidden=true;
    size.setAttribute('aria-label','Text size');
    if(size.matches('button')&&w.setFont)setSize=w.setFont;
  }else{
    // The two original single-page readers have no native size control.
    const key='audiobooks:size:v1:'+slug,reader=d.getElementById('reader');
    size=d.createElement('button');size.type='button';size.id='font-size';
    size.setAttribute('role','spinbutton');size.setAttribute('aria-label','Text size');
    size.setAttribute('aria-valuemin','14');size.setAttribute('aria-valuemax','28');
    let value=parseInt(w.getComputedStyle(reader).fontSize)||18;
    try{value=Number(w.localStorage.getItem(key))||value}catch{}
    function change(n,save=true){
      value=Math.min(28,Math.max(14,n));
      size.textContent=value;size.setAttribute('aria-valuenow',value);
      reader.style.fontSize=value+'px';
      if(!save)return;
      try{w.localStorage.setItem(key,value)}catch{}
      w.dispatchEvent(new w.Event('reader:layout'));
    }
    change(value,false);
    setSize=change;
    size.onkeydown=e=>{
      const n={ArrowUp:value+1,ArrowDown:value-1,ArrowLeft:value-1,ArrowRight:value+1,Home:14,End:28}[e.key];
      if(n){e.preventDefault();change(n)}
    };
  }
  if(setSize){
    let drag;
    const value=()=>Number(size.getAttribute('aria-valuenow'));
    const set=n=>{if(n!==value())setSize(n)};
    function cancel(){
      if(!drag)return;
      const {id,start}=drag;drag=null;
      if(size.hasPointerCapture(id))size.releasePointerCapture(id);
      set(start);
    }
    size.addEventListener('pointerdown',e=>{
      e.stopImmediatePropagation();
      if(!e.isPrimary||e.button!==0||drag)return;
      e.preventDefault();
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:value()};
      size.setPointerCapture(e.pointerId);
    },true);
    size.addEventListener('pointermove',e=>{
      e.stopImmediatePropagation();
      if(drag?.id===e.pointerId)set(drag.start+readerDragSteps(drag,e,8));
    },true);
    size.addEventListener('pointerup',e=>{
      e.stopImmediatePropagation();
      if(drag?.id!==e.pointerId)return;
      const tap=!drag.moved&&Math.hypot(drag.x-e.clientX,drag.y-e.clientY)<=4;
      drag=null;
      if(tap)set(value()+1);
    },true);
    for(const event of ['pointercancel','lostpointercapture'])size.addEventListener(event,e=>{
      e.stopImmediatePropagation();if(e.pointerId===drag?.id)cancel();
    },true);
    size.addEventListener('click',e=>{
      e.stopImmediatePropagation();
      if(e.detail===0)set(value()+1);
    },true);
    w.addEventListener('blur',cancel);
    d.addEventListener('visibilitychange',()=>{if(d.hidden)cancel()});
  }
  row.lastChild.append(size);
  return row;
}

function mountReadingMode(d,slug,panel,display){
  const w=d.defaultView,root=d.documentElement,audio=d.querySelector('audio');
  const native=panel.querySelector('#audio-controls-pill,#text-only,#book-text-only');
  const follow=panel.querySelector('#follow');
  if(follow){
    follow.closest('.setting').hidden=true;
    if(follow.getAttribute('aria-pressed')==='false')follow.click();
  }
  native?.closest('.setting,.packet-row')?.setAttribute('hidden','');
  const row=d.createElement('div');
  row.className='ab-reading-setting';
  row.innerHTML='Reading<button type="button" class="ab-reading-mode" role="switch" aria-label="Text only">'+
    '<span>Audio</span><span>Text only</span></button>';
  display.after(row);
  const pill=row.lastChild;
  const nativeText=()=>root.matches('.text-only,[data-audio-controls=off],[data-book-text-only=true]');
  const text=()=>root.hasAttribute('data-ab-reading');
  function sync(on){
    root.toggleAttribute('data-ab-reading',on);
    pill.setAttribute('aria-checked',String(on));
    if(on&&!audio.paused)audio.pause();
  }
  function choose(on){
    if(on===text())return;
    d.dispatchEvent(new w.Event('ab:before-mode'));
    if(native&&nativeText()!==on)native.click();
    sync(on);
    bookSpots.setTextMode(slug,on);
    w.dispatchEvent(new w.Event('reader:layout'));
  }
  sync(native?nativeText():bookSpots.textMode(slug));
  if(native){
    new w.MutationObserver(()=>{
      if(nativeText()!==text()){sync(nativeText());bookSpots.setTextMode(slug,text())}
    }).observe(root,{attributes:true,attributeFilter:['class','data-audio-controls','data-book-text-only']});
  }
  pill.onclick=()=>choose(!text());
  pill.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();choose(e.key==='ArrowRight');
  };
  // Text navigation is independent of the listening clock. A word tap
  // should still select text or open a hyperlink, never start hidden audio.
  d.getElementById('reader').addEventListener('click',e=>{
    if(text()&&e.target.closest('.timed')&&!e.target.closest('a,button'))e.stopImmediatePropagation();
  },true);
  audio.addEventListener('play',()=>{
    if(text()){audio.pause();return}
    if(w.readerApi)w.readerApi.setUserDetached(false);
    else d.getElementById('return-audio')?.click();
  },true);
  if(!native){
    const toggle=w.togglePlay;
    w.togglePlay=()=>{if(!text())return toggle()};
    // In text mode Space and arrows belong to document scrolling.
    d.addEventListener('keydown',e=>{
      if(text()&&!e.target.closest('button,input,select,textarea,dialog,[contenteditable=true]')&&
        ['Space','ArrowLeft','ArrowRight'].includes(e.code))e.stopPropagation();
    },true);
  }
}

// Shelf preferences are per book. Starting a reserve is not the same as
// opening a cover, reading text or exporting a complete file.
function mountOffline(d,slug,panel){
  const w=d.defaultView,audio=d.querySelector('audio');
  const reserve=panel.querySelector('#window-enable');
  const auto=panel.querySelector('#auto-download-audio');
  const packet=d.getElementById('offline-download');
  if(!audio||!(reserve||auto||packet))return;
  const key='audiobooks:offline:v1:'+slug;
  const packetKey=key+':automatic-packet';
  const detail=packet&&panel.querySelector('#offline-detail');
  const pref=k=>{try{return w.localStorage.getItem(k)}catch{return null}};
  const enabled=()=>reserve?.getAttribute('aria-pressed')==='true';
  let on=enabled()||auto?.checked||(
    pref(key)!=='off'&&(!auto||pref('antimemetics.reader.v1.autoDownload')!=='false')
  );
  const toggle=d.createElement('button');
  toggle.type='button';toggle.className='ab-offline';
  toggle.setAttribute('aria-label','Offline audio');
  const label=d.createElement('span');label.textContent='Offline audio';
  const status=panel.querySelector('#window-status');
  if(reserve){
    // The single-track legacy seek handler compares its source string
    // with the audio element and reopens HTTP on *any* mismatch.
    const track=w.readerApi?.tracks?.length===1&&w.readerApi.tracks[0];
    if(track){
      const original=track.source;
      const bind=()=>{track.source=audio.src.startsWith('blob:')?audio.src:original};
      bind();
      audio.addEventListener('loadedmetadata',bind,true);
      new w.MutationObserver(bind).observe(audio,{attributes:true,attributeFilter:['src']});
    }
    const section=reserve.closest('.offline-settings')||reserve.parentElement;
    section.classList.add('ab-reserve');
    reserve.previousElementSibling?.replaceWith(label);
    reserve.before(toggle);reserve.hidden=true;
    const description=section.querySelector('p:not(#window-status)');
    if(description)description.textContent='60 min ahead, 30 min behind at your speed';
    toggle.setAttribute('aria-describedby','window-status');
  }else{
    const row=d.createElement('div');row.className='ab-reserve setting';
    row.append(label,toggle);
    if(auto){
      const old=auto.closest('label');old.before(row);old.hidden=true;
    }else panel.querySelector('#offline-detail').before(row);
  }
  function render(){
    toggle.disabled=!!(reserve?.disabled||auto?.disabled||packet?.disabled);
    toggle.textContent=on?'On':'Off';
    toggle.setAttribute('aria-pressed',String(on));
    if(status)status.hidden=!enabled()&&status.textContent==='Streaming only';
    if(detail)detail.hidden=on&&detail.textContent.startsWith('Downloads start only');
  }
  function remember(value){
    on=value;
    try{w.localStorage.setItem(key,on?'on':'off')}catch{}
    render();
  }
  function switchSource(){
    // The installed reserve captures time and play state *before* registering
    // its worker and fetching the range index. Keep newer actions during setup.
    const original=audio.src,scope=new w.AbortController();
    let time=audio.currentTime,play=!audio.paused;
    function rememberClock(){
      if(audio.src===original&&audio.readyState){
        time=audio.currentTime;
        play=!audio.paused;
      }
    }
    for(const event of ['play','pause','timeupdate','seeking','seeked'])
      audio.addEventListener(event,rememberClock,{capture:true,signal:scope.signal});
    const transition=new w.MutationObserver(()=>{
      if(audio.src===original){
        if(!reserve.disabled)finish();
        return;
      }
      const target=audio.src;
      finish();
      // The edition restores its original snapshot in loadedmetadata. This
      // listener runs after it, and only on the replacement it just installed.
      audio.addEventListener('loadedmetadata',()=>{
        if(!audio.isConnected||audio.src!==target)return;
        if(Math.abs(time-audio.currentTime)>.12)audio.currentTime=time;
        if(!play)audio.pause();
        else if(audio.paused&&!d.documentElement.hasAttribute('data-ab-reading'))
          audio.play().catch(()=>{});
      },{once:true});
    });
    function finish(){scope.abort();transition.disconnect()}
    transition.observe(audio,{attributes:true,attributeFilter:['src']});
    transition.observe(reserve,{attributes:true,attributeFilter:['disabled']});
    reserve.click();
  }
  async function savePacket(manual){
    const src=audio.src;
    if(!src)return;
    // This reader keeps one packet OR an explicit whole-book download.
    // Advance only a packet previously started by the shelf itself.
    let policy;
    try{
      await w.refreshOffline();
      ({policy}=await w.offlineMessage('metro-status'));
    }catch{return}
    if(!on||(!manual&&audio.paused)||src!==audio.src||packet.disabled||
       !['empty','partial'].includes(packet.dataset.state))return;
    if(!manual&&policy?.url&&(policy.mode==='all'||policy.url!==pref(packetKey)))return;
    const url=new URL(src);
    url.searchParams.delete('audio-retry');
    packet.click();
    if(packet.dataset.state==='saving'&&policy?.mode!=='all'){
      try{w.localStorage.setItem(packetKey,url.href)}catch{}
    }
  }
  let waiting=false;
  function start(manual=false){
    waiting=false;
    if(!on||(!manual&&audio.paused)||d.documentElement.hasAttribute('data-ab-reading'))return;
    if((reserve&&!reserve.onclick)||packet?.disabled){waiting=!manual;return}
    if(reserve){
      if(!enabled()&&!reserve.disabled&&reserve.onclick)switchSource();
    }else if(auto){
      if(!auto.disabled&&!auto.checked){
        auto.checked=true;auto.dispatchEvent(new w.Event('change',{bubbles:true}));
      }
    }else if(packet)void savePacket(manual);
  }
  toggle.onclick=()=>{
    const next=!on;
    if(reserve){
      // The current rolling player reads this same key synchronously to
      // distinguish "save on first play" from "off". Toggle it BEFORE
      // committing our preference, or an opt-out starts the download.
      if(enabled()!==next)switchSource();
      remember(next);
      return;
    }
    remember(next);
    if(on)start(true);
    else if(auto?.checked){auto.checked=false;auto.dispatchEvent(new w.Event('change',{bubbles:true}))}
    else if(packet?.dataset.state==='saving')packet.click();
  };
  const observer=new w.MutationObserver(()=>{
    render();
    if(waiting&&!toggle.disabled&&(!reserve||reserve.onclick))start();
  });
  observer.observe(reserve||auto||packet,{attributes:true,attributeFilter:['disabled','aria-pressed']});
  if(status)observer.observe(status,{childList:true});
  if(detail)observer.observe(detail,{childList:true});
  audio.addEventListener('playing',()=>start());
  w.addEventListener('online',()=>start());
  w.addEventListener('storage',e=>{if(e.key===key){on=e.newValue!=='off';render()}});
  for(const el of [packet,panel.querySelector('#offline-all'),panel.querySelector('#offline-remove'),panel.querySelector('#save-offline'),panel.querySelector('#remove-offline-audio')]){
    el?.addEventListener('click',e=>{
      if(packet&&e.isTrusted){
        try{w.localStorage.removeItem(packetKey)}catch{}
      }
      if(e.isTrusted&&(el.id.includes('remove')||packet?.dataset.state==='saving'||el.dataset.action==='pause')){
        remember(false);
        if(auto?.checked){auto.checked=false;try{w.localStorage.setItem('antimemetics.reader.v1.autoDownload','false')}catch{}}
      }
    },true);
  }
  render();
}

function mountSettings(d,slug,panel,offline){
  const {title,author}=books.get(slug),text=offline||books.get(slug).text;
  panel.classList.add('ab-settings');
  // Legacy players bind Space to playback even with a settings button focused.
  d.defaultView.addEventListener('keydown',e=>{
    if(e.key===' '&&panel.contains(e.target)&&e.target.closest('button,[role="switch"]'))e.stopPropagation();
  },true);
  const heading=panel.querySelector('.dialog-heading');
  const info=d.createElement('div'),example=d.createElement('span'),art=jacket(d,slug);
  info.className='ab-books';info.setAttribute('role','heading');info.setAttribute('aria-level','2');
  example.className='ab-example';example.setAttribute('aria-live','polite');
  example.textContent=title+' by '+author;
  art.width=28;art.height=40;art.style.objectFit='contain';
  info.append(art,example);
  if(heading){
    heading.querySelector('h2').replaceWith(info);
    panel.setAttribute('aria-label','Reader settings');
    const close=heading.querySelector('[data-close]');
    close.setAttribute('aria-label','Close settings');close.textContent='\u00d7';
  }else panel.prepend(info);
  const display=displayControls(d,slug,panel);
  (heading||info).after(display);
  if(!text&&(!books.get(slug).podcast||d.querySelector('#reader[data-readalong]')))mountReadingMode(d,slug,panel,display);
  const reserve=panel.querySelector('#window-enable');
  if(!text&&(reserve||!books.get(slug).podcast))mountOffline(d,slug,panel);
  const detail=panel.querySelector('#codec-detail'),download=panel.querySelector('#download');
  if(download&&detail&&!books.get(slug).podcast){
    const line=d.createElement('div');line.className='ab-download';
    download.before(line);line.append(download,detail);
    download.textContent='Download file';
    if(reserve)panel.querySelector('.ab-reserve').after(line);
  }
  for(const p of panel.querySelectorAll('p.muted.small')){
    if(p.textContent.startsWith('Drag numbers'))p.remove();
  }
  const imports=panel.querySelector('#places-file')?.closest('details');
  if(imports)imports.querySelector('summary').textContent='Import bookmarks';
  const appearance=panel.querySelector('#appearance summary');
  if(appearance)appearance.textContent='Highlight and credits';
  if(panel.querySelector('#edition-controls')){
    const actions=panel.querySelector('.book-actions');
    actions.querySelector('[download]').lastChild.textContent=' Download';
    actions.querySelector('#book-share').hidden=true;
    const history=panel.querySelector('#history-list').closest('.setting');
    history.classList.add('ab-history');
    history.firstElementChild.textContent='History';
    panel.querySelector('#history-back').textContent='Back';
  }
  offlineLibrary.settings(d,panel,slug,offline);
  return example;
}
// BEGIN shared listening
// Only forward progress on the book clock earns listening time. Wall time
// bounds it, but never earns time by itself (e.g. during buffering).
const listeningLog=(()=>{
  const prefix='audiobooks:listening:v1:',pref='audiobooks:record-listening:v1';
  const orderKey='audiobooks:last-played:v1';
  // Historical logs are rounded to five minutes. Keep just the order of
  // subsequent listens, not another log or more precise personal timestamps.
  function recent(){
    try{
      const stored=JSON.parse(localStorage.getItem(orderKey));
      if(Array.isArray(stored)&&stored.every(s=>typeof s==='string'))return stored;
    }catch{}
    const latest=new Map();
    try{
      for(const k of Object.keys(localStorage)){
        if(!k.startsWith(prefix))continue;
        try{
          const r=JSON.parse(localStorage.getItem(k));
          if(typeof r.slug==='string'&&r.seconds>0&&r.spans?.length&&Number.isFinite(r.end))
            latest.set(r.slug,Math.max(latest.get(r.slug)||0,r.end));
        }catch{}
      }
      const ids=[...latest.keys()].sort((a,b)=>latest.get(b)-latest.get(a));
      try{localStorage.setItem(orderKey,JSON.stringify(ids))}catch{}
      return ids;
    }catch{return []}
  }
  function updateRecent(slug,remove=false){
    const ids=recent();
    if(!remove&&ids[0]===slug)return;
    const next=ids.filter(id=>id!==slug);
    if(!remove)next.unshift(slug);
    try{localStorage.setItem(orderKey,JSON.stringify(next))}catch{}
  }
  const round5=ms=>Math.round(ms/300000)*300000;
  const stamp=t=>Math.round(t*1000)/1000;
  const duration=s=>s>0&&s<150?'<5 min':Math.round(s/300)*5+' min';
  function timecode(t){
    const sec=Math.round(t),pad=n=>String(n).padStart(2,'0');
    return Math.floor(sec/3600)+':'+pad(Math.floor(sec/60)%60)+':'+pad(sec%60);
  }
  const importKey='audiobooks:audible-summary:v1';
  const day=t=>{
    const d=new Date(t),pad=n=>String(n).padStart(2,'0');
    return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  };
  function records(){
    const items=[];
    for(const k of Object.keys(localStorage)){
      if(!k.startsWith(prefix))continue;
      try{
        const s=JSON.parse(localStorage.getItem(k));
        if(typeof s.slug==='string'&&Array.isArray(s.spans)&&s.spans.length&&
           s.seconds>0&&Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.end>=s.start)
          items.push({...s,key:k});
      }catch{}
    }
    return items.sort((a,b)=>b.start-a.start);
  }
  // At each depth count unique seconds, not time spent rewinding. A second
  // pass needs a second hearing of nearly the whole book, including its end.
  function passes(total,spans){
    if(!Number.isFinite(total)||total<=0)return 0;
    const edges=[];
    for(const a of spans){
      if(!Number.isFinite(a?.from)||!Number.isFinite(a.to)||a.from<0||a.to<=a.from||a.to>total+1)continue;
      edges.push([a.from,1],[Math.min(a.to,total),-1]);
    }
    const lengths=[],ends=[];
    let depth=0,prior=0;
    for(const [at,delta] of edges.sort((a,b)=>a[0]-b[0])){
      if(depth>0&&at>prior){
        lengths[depth]=(lengths[depth]||0)+at-prior;
        ends[depth]=at;
      }
      depth+=delta;prior=at;
    }
    let covered=0,end=0;
    for(let n=lengths.length-1;n>0;n--){
      covered+=lengths[n]||0;end=Math.max(end,ends[n]||0);
      if(covered>=total*.95&&end>=total*.98)return n;
    }
    return 0;
  }
  function summary(log,imports){
    const rows=new Map();
    const entry=id=>{
      if(!rows.has(id))rows.set(id,{id,site:'',audible:'',last:'',marked:false,website:0,external:0,seconds:0,items:[]});
      return rows.get(id);
    };
    for(const s of log){
      if(s.sleep||(!s.seconds&&!s.synced)||!s.spans?.length)continue;
      const row=entry(s.slug);
      row.items.push(s);
      if(!s.synced)row.seconds+=s.seconds;
      if(day(s.end)>row.site)row.site=day(s.end);
    }
    for(const {id,last,marked,passes} of imports){
      const row=entry(id);
      row.audible=last;row.marked=marked;row.external=passes;
    }
    for(const row of rows.values()){
      row.last=row.site>row.audible?row.site:row.audible;
      const totals=new Set(row.items.map(r=>r.bookSeconds).filter(n=>Number.isFinite(n)&&n>0));
      for(const total of totals){
        // Don't combine clocks across a replacement recording. Old logs
        // without a length can contribute only when there's one known clock.
        const same=row.items.filter(r=>r.bookSeconds===total||(!r.bookSeconds&&totals.size===1));
        row.website+=passes(total,same.flatMap(r=>r.spans));
      }
      row.count=row.website+row.external;
      delete row.items;
    }
    return [...rows.values()].sort((a,b)=>b.last.localeCompare(a.last)||b.count-a.count||a.id.localeCompare(b.id));
  }
  function decodeImport(raw){
    const file=JSON.parse(raw),seen=new Set();
    if(file?.format!=='audible-summary/1'||!Array.isArray(file.books)||!file.books.length||file.books.length>10000)
      throw Error('Invalid summary');
    return file.books.map(({id,last,marked,passes})=>{
      if(typeof id!=='string'||!/^lib-[0-9a-f]{12}$/.test(id)||seen.has(id)||
         typeof marked!=='boolean'||!Number.isSafeInteger(passes)||passes<0||passes>100000||
         typeof last!=='string'||(last&&(!/^\d{4}-\d\d-\d\d$/.test(last)||
           day(last+'T12:00:00')!==last))||(!last&&(!marked||passes)))throw Error('Invalid book');
      seen.add(id);
      return {id,last,marked,passes};
    });
  }
  function imported(){
    const file=localStorage.getItem(importKey);
    return file?decodeImport(file):[];
  }
  function mergeImport(raw,books){
    const incoming=decodeImport(raw);
    if(incoming.some(r=>!books.has(r.id)))throw Error('Unknown edition');
    const merged=new Map(imported().map(r=>[r.id,r]));
    for(const item of incoming){
      const old=merged.get(item.id);
      if(old){
        item.marked||=old.marked;
        item.passes=Math.max(old.passes,item.passes);
        if(old.last>item.last)item.last=old.last;
      }
      merged.set(item.id,item);
    }
    localStorage.setItem(importKey,JSON.stringify({format:'audible-summary/1',books:[...merged.values()]}));
    return incoming.length;
  }
  function recorder(slug,title,save){
    let last,session,span,lastWrite=0,changed=false;
    function commit(){
      if(changed&&save(session)!==false){changed=false;lastWrite=session.end}
    }
    function close(){commit();changed=false;session=last=span=null;lastWrite=0}
    function sample(now,position,rate,running,chapter,sleep,skip=false){
      if(!Number.isFinite(position)||position<0||!(rate>0)){last=span=null;return}
      if(session&&(session.sleep!==sleep||(!last&&now-session.end>=300000)))close();
      if(last&&!skip){
        const delta=position-last.position,elapsed=(now-last.time)/1000;
        if(delta>0&&elapsed>=0&&delta<=last.rate*elapsed+.45){
          if(!session)session={slug,title,start:last.time,end:now,seconds:0,sleep,spans:[]};
          if(!span||last.rate!==span.rate||last.chapter!==span.chapter){
            span={from:last.position,to:position,chapter:last.chapter,rate:last.rate};
            session.spans.push(span);
          }
          span.to=position;
          session.end=now;
          session.seconds+=delta/last.rate;
          changed=true;
        }else if(delta!==0)span=null;
      }
      if(skip||!running||last&&rate!==last.rate)span=null;
      last=running?{time:now,position,rate,chapter}:null;
      if(!running||skip||now-lastWrite>=60000)commit();
    }
    return {sample,commit,close};
  }
  function record(s){
    return {slug:s.slug,title:s.title,start:round5(s.start),end:round5(s.end),
      bookSeconds:s.bookSeconds,seconds:stamp(s.seconds),sleep:s.sleep,spans:s.spans.map(a=>({
        from:stamp(a.from),to:stamp(a.to),rate:stamp(a.rate),chapter:a.chapter
      }))};
  }
  function csv(records){
    const lines=[['session','book_id','book','start_utc_5m','end_utc_5m','session_minutes_5m','sleep_timer',
      'range','chapter','book_start_s','book_end_s','speed','listened_seconds']];
    for(const [i,s] of records.entries()){
      for(const [j,a] of s.spans.entries())lines.push([i+1,s.slug,s.title,new Date(s.start).toISOString(),
        new Date(s.end).toISOString(),Math.round(s.seconds/300)*5,s.sleep,j+1,a.chapter,
        a.from,a.to,a.rate,stamp((a.to-a.from)/a.rate)]);
    }
    const quote=value=>'"'+String(value).replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
    return lines.map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
  }
  function mount(d,slug,title,panel,rows,stop){
    const w=d.defaultView,audio=d.querySelector('audio');
    const clock=w.readerApi?.globalCurrentTime||w.bookTime||w.playbackPosition||(()=>audio.currentTime);
    const offsets=new Map();
    let length=0;
    const starts=rows.map(([,at,id,seconds])=>{
      if(id&&!offsets.has(id)){offsets.set(id,length);length+=seconds}
      return at+(offsets.get(id)||0);
    });
    const position=()=>clock()+(offsets.get(audio.dataset.week)||0);
    const chapter=t=>1+Math.max(0,starts.findLastIndex(start=>start<=t+.001));
    let enabled=true,failed=false,timer=null,alarm,displayTick,closed=false;
    try{enabled=localStorage.getItem(pref)!=='off'}catch{failed=true}
    const log=recorder(slug,title,s=>{
      try{
        s.key??=prefix+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2);
        const total=length||Number(d.getElementById('seek')?.max)||w.readerApi?.tracks?.[0]?.duration;
        if(Number.isFinite(total)&&total>starts.at(-1)&&starts.every(Number.isFinite))s.bookSeconds=stamp(total);
        localStorage.setItem(s.key,JSON.stringify(record(s)));
        updateRecent(slug);
        if(!s.sleep)window.dispatchEvent(new Event('ab:history-changed'));
        failed=false;return true;
      }catch{failed=true;return false}
    });
    const controls=d.createElement('div');
    controls.className='ab-listening';
    controls.innerHTML='<div class="ab-session-buttons">'+
      '<button type="button" aria-expanded="false" aria-controls="ab-timer">Sleep timer <small>Off</small></button>'+
      '<button type="button" aria-expanded="false" aria-controls="ab-log">Listening log</button></div>'+
      '<div id="ab-timer" hidden><div class="ab-presets"></div><small>Timer sessions are marked as sleep and excluded from totals.</small></div>'+
      '<div id="ab-log" hidden><div class="ab-log-actions"><button type="button">Log on this device</button>'+
      '<button type="button">Export CSV</button></div><small role="status"></small>'+
      '<div class="ab-sessions"></div><button type="button" class="ab-clear">Clear this book’s log</button></div>';
    (panel.querySelector('.ab-playbar-setting')||panel.querySelector('.ab-display')).after(controls);
    const [sleep,history]=controls.querySelectorAll('.ab-session-buttons button');
    const picker=controls.querySelector('#ab-timer'),drawer=controls.querySelector('#ab-log');
    const [tracking,download,clear]=drawer.querySelectorAll('button');
    const status=drawer.querySelector('small'),list=drawer.querySelector('.ab-sessions');
    function read(all=false){
      try{return records().filter(s=>all||s.slug===slug)}
      catch{failed=true;return []}
    }
    function sample(skip=false,paused=false){
      if(!enabled||closed)return;
      const t=position(),playing=!paused&&!audio.paused&&!audio.seeking&&!audio.ended;
      log.sample(Date.now(),t,audio.playbackRate,playing,chapter(t),!!timer,skip||audio.seeking);
    }
    d.addEventListener('ab:history',()=>{sample();log.commit()});
    function renderLog(){
      sample();log.commit();
      const all=read(true),records=all.filter(r=>r.slug===slug);
      const total=records.reduce((n,s)=>n+(s.sleep?0:s.seconds),0);
      tracking.setAttribute('aria-pressed',String(enabled));
      clear.hidden=!records.length;clear.textContent='Clear this book’s log';delete clear.dataset.confirm;
      download.disabled=!all.length;
      status.textContent=failed?'This browser could not save your log.':
        (records.length?duration(total)+' awake · '+records.length+(records.length===1?' session':' sessions'):
          'No sessions for this book yet')+' · CSV includes all books on this device.';
      list.replaceChildren();
      const date=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'});
      const time=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
      for(const s of records){
        const details=d.createElement('details'),summary=d.createElement('summary');
        const rates=[...new Set(s.spans.map(a=>a.rate+'×'))];
        const title=d.createElement('span'),dur=d.createElement('strong'),sub=d.createElement('small');
        title.textContent=date.format(s.start)+(s.sleep?' · Sleep':'');
        dur.textContent=duration(s.seconds);
        sub.textContent=time.format(s.start)+' to '+time.format(s.end)+' · '+(rates.length<=2?rates.join(', '):'Mixed speeds');
        summary.append(title,dur,sub);details.append(summary);
        details.ontoggle=()=>{
          if(!details.open||details.childElementCount>1)return;
          for(const a of s.spans){
            const line=d.createElement('div');
            line.textContent='Ch '+a.chapter+' · '+timecode(a.from)+' → '+timecode(a.to)+' · '+a.rate+'×';
            details.append(line);
          }
        };
        list.append(details);
      }
    }
    function show(which){
      for(const [button,area] of [[sleep,picker],[history,drawer]]){
        area.hidden=which!==area;button.setAttribute('aria-expanded',String(!area.hidden));
      }
      if(which===drawer)renderLog();
    }
    history.onclick=()=>show(drawer.hidden?drawer:null);
    sleep.onclick=()=>show(picker.hidden?picker:null);
    tracking.onclick=()=>{
      sample();log.close();enabled=!enabled;
      try{localStorage.setItem(pref,enabled?'on':'off')}catch{failed=true}
      sample();renderLog();
    };
    clear.onclick=()=>{
      if(!clear.dataset.confirm){clear.dataset.confirm='1';clear.textContent='Confirm deletion';return}
      log.close();
      for(const s of read())localStorage.removeItem(s.key);
      updateRecent(slug,true);
      window.dispatchEvent(new Event('ab:history-changed'));
      sample();renderLog();
    };
    download.onclick=()=>{
      sample();log.commit();
      const a=d.createElement('a');
      a.href=URL.createObjectURL(new Blob([csv(read(true))],{type:'text/csv;charset=utf-8'}));
      a.download='audiobook-sessions.csv';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    };
    function label(){
      const left=timer?.until?Math.max(0,Math.ceil((timer.until-Date.now())/1000)):0;
      sleep.querySelector('small').textContent=!timer?'Off':timer.until?
        Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'Chapter';
      for(const b of picker.querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.value===(timer?.value||0)));
    }
    function setTimer(value){
      sample();log.close();
      w.clearTimeout(alarm);w.clearInterval(displayTick);
      timer=value===-1?{value,chapter:chapter(position())}:value?{value,until:Date.now()+60000*value}:null;
      label();show(null);sample();
      if(timer){
        if(timer.until)alarm=w.setTimeout(expire,value*60000);
        displayTick=w.setInterval(()=>{if(!d.hidden&&controls.getClientRects().length)label()},1000);
      }
    }
    function expire(){
      if(!timer)return;
      sample();log.close();
      timer=null;w.clearTimeout(alarm);w.clearInterval(displayTick);label();
      stop();
    }
    function check(e){
      if(closed)return;
      const type=e.type;
      sample(['seeking','seeked','emptied','loadstart'].includes(type),type==='waiting');
      if(timer&&(timer.until?Date.now()>=timer.until:
          (type==='ended'||chapter(position())>timer.chapter))){
        // A packet end must not queue another file after a chapter stop.
        if(type==='ended')e.stopImmediatePropagation();
        expire();
      }
    }
    for(const value of [0,5,10,15,30,45,60,-1]){
      const b=d.createElement('button');b.type='button';b.value=value;
      b.textContent=value===-1?'End of chapter':value?value+'m':'Off';
      b.onclick=()=>setTimer(value);picker.firstElementChild.append(b);
    }
    label();
    for(const type of ['playing','timeupdate','pause','waiting','ratechange','seeking','seeked','ended','emptied','loadstart'])
      audio.addEventListener(type,check,true);
    d.addEventListener('visibilitychange',e=>{check(e);log.commit();label()});
    w.addEventListener('storage',e=>{
      if(e.key!==pref)return;
      log.close();enabled=e.newValue!=='off';sample();
      if(!drawer.hidden)renderLog();
    });
    function leave(){
      if(closed)return;
      sample();log.close();closed=true;
      timer=null;w.clearTimeout(alarm);w.clearInterval(displayTick);
    }
    d.addEventListener('ab:unmount',leave);
    w.addEventListener('pagehide',e=>{if(e.persisted){sample();log.commit()}else leave()});
  }
  return {mount,recorder,record,csv,recent,summary,passes,records,imported,mergeImport,day,
    removeImport:()=>localStorage.removeItem(importKey)};
})();
// END shared listening
// One replaceable contribution per paired browser. Never persist another
// browser's history on this device or copy it into the next outgoing snapshot.
function historySnapshot(){
  const groups=new Map();
  for(const r of listeningLog.records()){
    if(r.sleep)continue;
    const duration=Math.round((r.bookSeconds||0)*1000);
    const id=r.slug+':'+duration;
    let group=groups.get(id);
    for(const span of r.spans){
      const a=Math.round(span?.from*1000),b=Math.round(span?.to*1000);
      if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<=a)continue;
      if(!group){
        group=[r.slug,listeningLog.day(r.end),duration,[]];
        groups.set(id,group);
      }
      const ranges=group[3];
      // Collapse adjacent chapter/rate boundaries, but preserve repeat depth.
      if(ranges.at(-1)===a)ranges[ranges.length-1]=b;
      else ranges.push(a,b);
      const end=listeningLog.day(r.end);
      if(end>group[1])group[1]=end;
    }
  }
  return {played:[...groups.values()],audible:listeningLog.imported().map(r=>[r.id,r.last,r.marked,r.passes])};
}
function combinedHistory(others){
  const records=listeningLog.records();
  const imports=new Map(listeningLog.imported().map(r=>[r.id,r]));
  for(const source of others){
    for(const [slug,day,total,ranges] of source.played){
      const spans=[];
      for(let i=0;i<ranges.length;i+=2)spans.push({from:ranges[i]/1000,to:ranges[i+1]/1000});
      records.push({slug,end:new Date(day+'T12:00:00').getTime(),bookSeconds:total/1000,synced:true,spans});
    }
    for(const [id,last,marked,passes] of source.audible){
      const old=imports.get(id);
      imports.set(id,{id,last:old?.last>last?old.last:last,marked:marked||!!old?.marked,
        passes:Math.max(passes,old?.passes||0)});
    }
  }
  return listeningLog.summary(records,[...imports.values()]);
}
function bindHistorySync(panel,repaint){
  const binding='audiobooks:history-sync:v1',identity='audiobooks:history-browser:v1';
  const state=panel.querySelector('#sync-state'),hint=panel.querySelector('#sync-hint');
  const toggle=panel.querySelector('#sync-toggle'),login=panel.querySelector('#sync-login');
  const erase=panel.querySelector('#history-erase');
  let account=null,others=[],linked=false,serial=0,timer,refreshTimer,retry=0,pending=false;
  const paired=()=>{
    try{return JSON.parse(localStorage.getItem(binding))}catch{return null}
  };
  const visible=()=>panel.open&&!document.hidden;
  function render(note=''){
    const enabled=paired();
    login.hidden=!!account?.signedIn||!!enabled;
    toggle.hidden=!login.hidden;
    toggle.textContent=enabled?'Stop syncing':'Sync this browser';
    toggle.disabled=pending&&!enabled;
    erase.hidden=!account?.saved;
    erase.disabled=pending;
    state.textContent=linked?'Synced · '+account.label:enabled?'Sync pending':'On this browser only';
    hint.textContent=note||(linked?'Listening history across linked browsers.':
      enabled?'Local changes are saved on this device.':account?.signedIn?
        'Add existing and future history, including Audible, to '+account.label+' on diegozc.com.':
        'Sign in to link this browser. Nothing syncs until you choose to.');
  }
  function forget(){
    clearTimeout(refreshTimer);
    account=null;others=[];linked=false;
    delete erase.dataset.confirm;erase.textContent='Delete all synced history';
    render();
    if(panel.open)repaint();
  }
  function stop(){
    serial++;clearTimeout(timer);pending=false;
    localStorage.removeItem(binding);
    forget();queue(0);
  }
  async function request(device,body,csrf){
    const headers={Accept:'application/json'};
    if(device)headers['X-History-Browser']=device;
    if(body){
      headers['Content-Type']='application/json';
      headers['X-CSRF-Token']=csrf;
    }
    const res=await fetch('./history.php',{credentials:'same-origin',redirect:'error',cache:'no-store',
      referrerPolicy:'no-referrer',method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,
      signal:AbortSignal.timeout(12000)});
    if(!res.ok)throw Object.assign(Error('History unavailable'),{status:res.status});
    return res.json();
  }
  function queue(delay=1200){
    clearTimeout(timer);
    if(!paired()&&!visible())return;
    timer=setTimeout(()=>run(),delay);
  }
  async function run(action='check'){
    if(pending){if(action==='check')queue(900);return}
    const show=visible(),pair=paired(),previous=account;
    if(!pair&&!show)return;
    if(!navigator.onLine){
      forget();render('Offline. Showing this browser only.');return;
    }
    const ticket=++serial;
    pending=true;render();
    let note='';
    try{
      let device=pair?.device;
      if(action==='connect'){
        device=localStorage.getItem(identity);
        if(!device){
          device=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
          localStorage.setItem(identity,device);
          device=localStorage.getItem(identity);
        }
      }
      const session=await request(device);
      if(ticket!==serial)return;
      const expected=action==='check'?pair:previous;
      const changed=expected&&(!session.signedIn||expected.tag!==session.tag||expected.epoch!==session.epoch);
      if(changed||!session.signedIn){
        if(pair)localStorage.removeItem(binding);
        forget();account=session;
        if(changed)note='Sign-in or sync changed. Reconnect to resume.';
        return;
      }
      account=session;
      const {tag,epoch,revision,csrf}=session;
      if(action==='erase'){
        const reply=await request(device,{action:'erase',tag,epoch,confirm:'erase synced listening history'},csrf);
        if(ticket!==serial||!reply.ok)return;
        localStorage.removeItem(binding);
        forget();account={...session,epoch:reply.epoch,saved:false,revision:''};
        note='Synced copies deleted. Local history kept.';
        return;
      }
      if(action==='connect'){
        if(!previous?.signedIn||pair||paired()||!device)return;
        localStorage.setItem(binding,JSON.stringify({tag,epoch,device}));
      }else if(!pair)return;
      const data=historySnapshot();
      const encoded=new TextEncoder().encode(JSON.stringify(data));
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoded)),n=>n.toString(16).padStart(2,'0')).join('');
      const pinned=paired();
      if(ticket!==serial||pinned?.tag!==tag||pinned.epoch!==epoch||pinned.device!==device)return;
      const dirty=hash!==revision&&!!(revision||data.played.length||data.audible.length);
      if(dirty||show){
        const reply=await request(device,{action:'sync',tag,epoch,revision,read:show,data:dirty?data:undefined},csrf);
        if(ticket!==serial||!reply.ok)return;
        if(dirty)session.saved=true;
        if(show&&visible()){
          others=reply.others;linked=true;
          repaint();
          // Refresh an open dashboard, never poll in a background reader.
          clearTimeout(refreshTimer);
          refreshTimer=setTimeout(()=>{if(visible()&&paired())run()},60000);
        }
      }
      retry=0;
    }catch(e){
      if(ticket!==serial)return;
      forget();
      if([401,403,409,410].includes(e.status)){
        note='Rechecking sign-in and history.';
        if(!retry++)queue(750);
      }else if(e.status===413||e.status===422){
        note='Sync could not save this history. Local records kept.';
      }else{
        note='Sync unavailable. Showing this browser only.';
        if(paired()&&navigator.onLine&&retry++<3)queue(15000*retry);
      }
    }finally{
      if(ticket===serial){pending=false;render(note)}
    }
  }
  toggle.onclick=()=>{if(paired())stop();else run('connect')};
  erase.onclick=()=>{
    if(!erase.dataset.confirm){erase.dataset.confirm='yes';erase.textContent='Confirm deletion on all devices';return}
    delete erase.dataset.confirm;erase.textContent='Delete all synced history';run('erase');
  };
  const changed=()=>{if(paired())queue()};
  const reset=()=>{
    serial++;pending=false;retry=0;forget();queue(100);
  };
  window.addEventListener('storage',e=>{
    if(!e.key||e.key===binding)reset();
    else if(visible()&&(e.key.startsWith('audiobooks:listening:')||e.key.startsWith('audiobooks:audible-summary:')))queue();
  });
  window.addEventListener('online',reset);
  window.addEventListener('offline',reset);
  window.addEventListener('focus',()=>{if(visible())reset()});
  window.addEventListener('pageshow',e=>{if(e.persisted)reset()});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(panel.open)forget();if(paired())queue(0)}
    else reset();
  });
  panel.addEventListener('close',()=>{forget();if(paired())queue()});
  window.addEventListener('ab:history-changed',changed);
  if(paired())queue(2000);
  return {open:reset,changed,rows:()=>combinedHistory(others),linked:()=>linked};
}
function bindShelfHistory(){
  const panel=document.querySelector('#listen-history'),body=panel.querySelector('tbody');
  const status=panel.querySelector('#history-status'),clear=panel.querySelector('#history-clear');
  const picker=panel.querySelector('#history-file'),importButton=panel.querySelector('#history-import');
  const filters=panel.querySelectorAll('[data-show]');
  const date=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'});
  const element=(tag,label)=>{
    const el=document.createElement(tag);el.textContent=label;return el;
  };
  let show='all';
  const sync=bindHistorySync(panel,()=>refresh());
  function refresh(message=''){
    body.replaceChildren();
    clear.textContent='Remove local Audible history';delete clear.dataset.confirm;
    let rows;
    try{
      const saved=listeningLog.imported();
      clear.hidden=!saved.length;
      rows=sync.rows().filter(r=>books.has(r.id));
    }catch{
      status.textContent='Could not read history in this browser.';return;
    }
    const totals={all:rows.length,finished:rows.filter(r=>r.count||r.marked).length,replays:rows.filter(r=>r.count>1).length};
    for(const b of filters){
      b.setAttribute('aria-pressed',String(show===b.dataset.show));
      b.textContent=b.dataset.show[0].toUpperCase()+b.dataset.show.slice(1)+' '+totals[b.dataset.show];
    }
    for(const r of rows){
      if(show==='finished'&&!r.count&&!r.marked||show==='replays'&&r.count<2)continue;
      const {title,author}=books.get(r.id);
      const tr=body.insertRow(),book=tr.insertCell(),last=tr.insertCell(),finished=tr.insertCell();
      const jump=element('button',title);
      jump.type='button';
      jump.onclick=()=>{panel.close();switchBook(r.id,null,true)};
      book.append(jump,element('small',author||''));
      last.textContent=r.last?date.format(new Date(r.last+'T12:00:00')):'Unknown';
      const site=sync.linked()?'Reader':'This browser';
      if(r.last)last.append(element('small',r.site===r.audible?'Both':r.site>r.audible?site:'Audible'));
      finished.textContent=r.count?r.count+'×':r.marked?'Marked':'–';
      if(r.count||r.marked){
        finished.className='finished';
        const sources=[];
        if(r.website)sources.push(r.external?r.website+' reader':site);
        if(r.external)sources.push(r.website?r.external+' Audible':'Audible');
        else if(r.marked&&!r.website)sources.push('Audible');
        finished.append(element('small',sources.join(' + ')));
      }
    }
    status.textContent=message||(!rows.length?'Play a book or import a summary to see your history here.':
      !body.rows.length?'No matching books yet.':'');
  }
  document.querySelector('#open-history').onclick=()=>{
    if(active)active.contentDocument.dispatchEvent(new active.contentWindow.Event('ab:history'));
    show='all';
    refresh();panel.showModal();panel.scrollTop=0;sync.open();
  };
  document.querySelector('#close-history').onclick=()=>panel.close();
  for(const b of filters)b.onclick=()=>{show=b.dataset.show;refresh()};
  importButton.onclick=()=>picker.click();
  picker.onchange=async()=>{
    const file=picker.files[0];picker.value='';
    if(!file)return;
    if(file.size>1048576||!file.name.toLowerCase().endsWith('.json')){
      status.textContent='Choose a converted Audible summary (.json, up to 1 MB).';return;
    }
    importButton.disabled=true;
    try{
      const raw=await file.text();
      if(catalogueLoad)await catalogueLoad;
      const count=listeningLog.mergeImport(raw,books);sync.changed();
      show='all';refresh(count+(count===1?' edition':' editions')+' imported in this browser.');
    }catch(err){
      status.textContent=err.message==='Unknown edition'?'A book is missing from the shelf. Check the catalogue and retry.':
        err.name==='QuotaExceededError'?'Not enough browser storage.':'Could not import. Choose a converted Audible summary (.json).';
    }finally{importButton.disabled=false}
  };
  clear.onclick=()=>{
    if(!clear.dataset.confirm){clear.dataset.confirm='1';clear.textContent='Confirm removal';return}
    try{listeningLog.removeImport();sync.changed();refresh('Local Audible history removed. Your listening log is unchanged.')}
    catch{status.textContent='Could not remove imported history.'}
  };
  return ()=>{if(panel.open)refresh()};
}
const updateHistory=bindShelfHistory();
// BEGIN shared companions
// Companion text never participates in audio, quote or search offsets.
const chapterCompanion=(()=>{
  const books={"lib-fe0fb605f3cb":{"lang":"fr","role":"Original","file":"lib-fe0fb605f3cb-a7c0b81f7a348ef0.json","sections":17},"ficciones":{"lang":"en","role":"Translation","file":"ficciones-c825e2bc7ca4ff75.json","sections":16},"cave":{"lang":"en","role":"Translation","file":"cave-89cb507dc57e6313.json","sections":25},"lib-f9fb03767549":{"lang":"de","role":"Original","file":"lib-f9fb03767549-660784732b23be71.json","sections":8},"lib-169d199fe40a":{"lang":"de","role":"Original","file":"lib-169d199fe40a-13081ccba63ae65f.json","sections":10},"lib-fe4bac8825c1":{"lang":"it","role":"Original","file":"lib-fe4bac8825c1-15b88dfbe553940e.json","sections":100},"lib-88e63126c3b8":{"lang":"en","role":"Original","file":"lib-88e63126c3b8-01159df2216884c6.json","sections":3},"lib-ed19a47223fe":{"lang":"de","role":"Original","file":"lib-ed19a47223fe-74c1f5cdc3a5cbaf.json","sections":4},"lib-c171ef067658":{"lang":"sa","role":"Original","file":"lib-c171ef067658-79e1ef59b39bd990.json","sections":18},"lib-693f1fd6ff06":{"lang":"ar","role":"Original","file":"lib-693f1fd6ff06-140e831e96fe55d2.json","sections":114},"lib-9f25e4bbf702":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf702-165f9476ca66b648.json","sections":1},"lib-9f25e4bbf616":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf616-606ec263dba6d356.json","sections":6},"lib-9f25e4bbf704":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf704-ce4b2bb2893a2cd5.json","sections":5},"lib-9f25e4bbf232":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf232-310f77f3233e32a0.json","sections":3},"lib-9f25e4bbf723":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf723-c0dde24e54e9707c.json","sections":1},"lib-9f25e4bbf002":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf002-1f692e3ca57fc2ae.json","sections":97},"lib-9f25e4bbf339":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf339-d9c4976b2788c0e0.json","sections":17},"lib-9f25e4bbf676":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf676-523acc5e9ef4e91e.json","sections":1},"lib-9f25e4bbf603":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf603-ad3b28bfb9d9945f.json","sections":13},"lib-9f25e4bbf578":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf578-8670983c426516e8.json","sections":15},"lib-9f25e4bbf467":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf467-184aa351dee3c387.json","sections":21},"lib-9f25e4bbf407":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf407-c38aa49707ca610c.json","sections":17},"lib-9f25e4bbf357":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf357-7c63d5f93b8cdfee.json","sections":50},"lib-9f25e4bbf728":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf728-ace2238116a92506.json","sections":10},"lib-9f25e4bbf718":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf718-f49ff06e1227a9e7.json","sections":4},"lib-9f25e4bbf710":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf710-0f554af08cdfc330.json","sections":1},"lib-9f25e4bbf726":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf726-e222cba8d1b5ccba.json","sections":1},"lib-9f25e4bbf593":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf593-3a34be480820b6d9.json","sections":7},"lib-9f25e4bbf100":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf100-b57dc059a92c6a98.json","sections":128},"lib-9f25e4bbf713":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf713-a533dfb2af6e16b5.json","sections":1},"lib-9f25e4bbf684":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf684-8e1d232224837137.json","sections":9},"lib-9f25e4bbf559":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf559-87f44d693c87b5d1.json","sections":18},"lib-9f25e4bbf714":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf714-4e660d204d1910d3.json","sections":1},"lib-9f25e4bbf697":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf697-c2c2552b23bd2ac6.json","sections":1},"lib-9f25e4bbf739":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf739-c0565b6407d27505.json","sections":5},"lib-9f25e4bbf512":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf512-4275c29d9bfb971f.json","sections":46},"lib-9f25e4bbf669":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf669-c0200b09c9865a0a.json","sections":6},"lib-9f25e4bbf700":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf700-09acabbffdf601d1.json","sections":1},"lib-9f25e4bbf694":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf694-34bf73b30a9455ca.json","sections":2},"lib-db89eb292200":{"lang":"ru","role":"Original","file":"lib-db89eb292200-2233eb8bd1e763fe.json","sections":239},"lib-9f25e4bbf724":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf724-a67d973082aef234.json","sections":1},"lib-9f25e4bbf846":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf846-760edbd91f88a046.json","sections":1},"lib-9f25e4bbf679":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf679-20ca1d4712626282.json","sections":1},"lib-961cd104d841":{"lang":"ru","role":"Original","file":"lib-961cd104d841-51bbafa06615e034.json","sections":41},"lib-9f25e4bbf425":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf425-244ae342bbbebbc1.json","sections":41},"lib-9f25e4bbf489":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf489-5c07b734f8a56339.json","sections":22},"lib-9f25e4bbf746":{"lang":"ru","role":"Original","file":"lib-9f25e4bbf746-19e0155277fd4bfd.json","sections":8},"lib-93296f1d829f":{"lang":"mul","role":"Original","file":"lib-93296f1d829f-8fbbebf444a90d16.json","sections":1189}};
  function mount(d,slug,panel){
    const spec=books[slug];
    if(!spec)return;
    const w=d.defaultView,frame=w.frameElement,host=frame.parentElement;
    const key='audiobooks:companion:v1:'+slug;
    const row=d.createElement('div'),toggle=d.createElement('button');
    const languages={en:'English',de:'German',it:'Italian',fr:'French',ru:'Russian',es:'Spanish',
      sa:'Sanskrit',ar:'Arabic',mul:'Hebrew / Aramaic / Greek'};
    const name=languages[spec.lang]+' '+spec.role.toLowerCase();
    row.className='ab-companion';
    toggle.type='button';toggle.textContent=name;toggle.setAttribute('aria-pressed','false');
    row.append('Parallel text',toggle);
    (panel.querySelector('.ab-spelling:not(.ab-companion)')||panel.querySelector('.ab-display')).after(row);
    const aside=document.createElement('aside');
    aside.className='ab-parallel';aside.setAttribute('aria-label',name);
    aside.innerHTML='<header><select></select><button type="button" hidden>Follow</button>'+
      '<button type="button" aria-label="Close parallel text">×</button></header>'+
      '<section tabindex="0"></section>';
    const select=aside.querySelector('select'),body=aside.querySelector('section');
    const [follow,close]=aside.querySelectorAll('button');
    select.setAttribute('aria-label',name+' section');
    select.lang=body.lang=spec.lang==='mul'?'en':spec.lang;
    if(spec.lang==='ar')body.dir='rtl';
    follow.title='Return to current chapter';
    let chapter=1,current=-2,edition,pending,open=false,disposed=false;
    function syncStyle(){
      aside.dataset.mode=panel.querySelector('.ab-theme')?.getAttribute('aria-pressed')==='true'?'night':'day';
      const size=parseFloat(w.getComputedStyle(d.querySelector('#reader')).fontSize);
      if(size)body.style.fontSize=Math.min(38,Math.max(15,size))+'px';
    }
    function draw(i){
      const p=edition.parts[i];
      follow.hidden=i===current;select.value=String(i);
      body.replaceChildren();body.scrollTop=0;
      if(spec.lang==='mul'){
        body.lang=p?.lang||'en';
        body.dir=body.lang==='he'?'rtl':'ltr';
      }
      if(!p){
        const note=document.createElement('p');note.lang='en';
        note.textContent='No parallel text for this section. Choose another section above.';
        body.append(note);return;
      }
      const fragment=document.createDocumentFragment();
      const verses=spec.lang==='ar';
      const paragraphs=verses?edition.lines.slice(...p.range).map(line=>line.split('|')[2]):p.paragraphs;
      for(const paragraph of paragraphs){
        const item=document.createElement('p');item.textContent=paragraph;fragment.append(item);
      }
      const credit=document.createElement('footer');
      credit.lang='en';credit.dir='ltr';
      credit.textContent=edition.edition;
      edition.links.forEach((href,index)=>{
        if(!href.startsWith('https://'))return;
        const a=document.createElement('a');a.href=href;a.rel='noopener noreferrer';a.target='_blank';
        a.textContent=verses?['Tanzil Project','License'][index]:
          href.startsWith('https://creativecommons.org/')?'License':
          edition.links.length===1?'Source':'Source '+(index+1);
        credit.append(' · ',a);
      });
      if(verses){
        const info=document.createElement('details'),label=document.createElement('summary');
        label.textContent='Copyright and source';info.style.whiteSpace='pre-line';
        info.append(label,edition.document.slice(edition.document.indexOf('# PLEASE')));credit.append(info);
      }
      fragment.append(credit);body.append(fragment);
    }
    function sync(){
      if(!edition||!open)return;
      let i=edition.parts.findLastIndex(part=>chapter>=part.first);
      if(i>=0&&chapter>edition.parts[i].last)i=-1;
      if(i!==current){current=i;draw(i)}
    }
    function render(){
      if(!open||disposed)return;
      const none=new Option('Choose a section…','-1');
      none.disabled=true;
      select.replaceChildren(none,...edition.parts.map((p,i)=>new Option(p.label,String(i))));
      select.disabled=false;sync();
    }
    function load(){
      if(edition){render();return}
      if(pending)return;
      select.disabled=true;select.replaceChildren(new Option(name));
      body.textContent='Opening '+name+'…';
      pending=bookGloss.resource('./parallel/'+spec.file).then(data=>{
        if(data.format!==1||data.slug!==slug||data.language!==spec.lang||data.parts.length!==spec.sections)
          throw Error('Unexpected companion');
        if(spec.lang==='ar'){
          data.lines=data.document.split('\n');
          if(!data.lines[6235].startsWith('114|6|'))throw Error('Incomplete Arabic text');
        }
        edition=data;render();
      }).catch(()=>{
        if(disposed)return;
        const retry=document.createElement('button');retry.type='button';retry.textContent='Retry';
        retry.onclick=load;body.replaceChildren('Could not open '+name+'. ',retry);
      }).finally(()=>pending=null);
    }
    const observer=new w.MutationObserver(syncStyle);
    function set(on,save=true){
      open=on;
      if(save)try{localStorage.setItem(key,on?'on':'off')}catch{}
      toggle.setAttribute('aria-pressed',String(open));
      if(!on){
        observer.disconnect();aside.remove();delete frame.dataset.companion;return;
      }
      frame.dataset.companion=aside.dataset.side=spec.role==='Original'?'left':'right';
      host.append(aside);syncStyle();
      observer.observe(panel.querySelector('.ab-theme'),{attributes:true,attributeFilter:['aria-pressed']});
      for(const el of [d.documentElement,d.getElementById('reader')])
        observer.observe(el,{attributes:true,attributeFilter:['style']});
      load();
    }
    select.onchange=()=>draw(Number(select.value));
    follow.onclick=()=>draw(current);
    close.onclick=()=>{set(false);frame.focus()};
    toggle.onclick=()=>set(!open);
    d.addEventListener('ab:chapter',e=>{chapter=e.detail;sync()});
    d.addEventListener('ab:unmount',()=>{disposed=true;set(false,false)},{once:true});
    let saved=false;
    try{saved=localStorage.getItem(key)==='on'}catch{}
    if(saved)w.requestAnimationFrame(()=>{if(!disposed&&frame.isConnected)set(true,false)});
  }
  return {mount};
})();
// END shared companions
function decorate(d,slug,rows,offline){
  const keys=d.querySelector('.playback-controls'), tools=d.querySelector('.topbar,.float-left');
  const controls=['#speed,#rate-drag',backButton,'#play,#play-toggle',forwardButton].map(s=>keys?.querySelector(s));
  if(!tools)throw Error('Reader tools not available');
  if(!offline&&!books.get(slug).text){
    if(!keys||controls.some(c=>!c)||!d.querySelector('audio'))throw Error('Reader controls not available');
    // Move the connected controls rather than proxy clicks: gestures, focus, media keys and book-specific state remain native.
    const row=d.createElement('div');row.className='ab-primary';keys.classList.add('ab-keys');keys.prepend(row);
    for(const c of controls)row.append(c);
  }
  const bar=d.createElement('div');bar.className='ab-top';
  const contents=d.querySelector('#schedule-open,#menu-open'),search=d.querySelector('#search-open'),settings=d.querySelector('#settings-open');
  const panel=d.querySelector('#settings-dialog,#settings-panel');
  const toolsRow=d.createElement('nav');toolsRow.setAttribute('aria-label','Reading tools');
  const library=toolButton(d.createElement('button'),'Library','M12 7v14M3 3v18M7 3v18M16 3l4 18');
  library.setAttribute('aria-haspopup','dialog');library.onclick=()=>menu(library);
  toolsRow.append(library);
  // The standalone position links target the iframe, not the shared shelf.
  // Keep their native nodes for the edition's own event bindings only.
  const share=toolButton(d.createElement('button'),'Share',
    'M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M9 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M21 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M8.6 10.5l6.8-4 M8.6 13.5l6.8 4');
  share.id='ab-share';
  d.body.append(share);
  const icons={Contents:'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',Search:'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    Settings:'M4 4v5m0 5v6m8-16v10m0 4v2m8-16v2m0 5v9M1 10h6m2 5h6m2-7h6'};
  for(const [text,node] of [['Contents',contents],['Search',search],['Settings',settings]]){
    if(!node)continue;
    const oldSetting=node.closest('.setting');
    toolsRow.append(toolButton(node,text,icons[text]));
    if(node===search&&oldSetting&&!oldSetting.querySelector('button,input,select'))oldSetting.remove();
  }
  bar.append(toolsRow);
  if(keys){
    const placeTools=()=>{
      const hidden=d.documentElement.matches('.text-only,[data-audio-controls=off],[data-book-text-only=true],[data-ab-reading]');
      if(contents.parentElement===(hidden?toolsRow:keys))return;
      if(hidden){
        settings.before(contents,search);
        d.body.append(share);
      }else{
        keys.prepend(contents);keys.append(share,search);
      }
    };
    placeTools();
    new d.defaultView.MutationObserver(placeTools).observe(d.documentElement,
      {attributes:true,attributeFilter:['class','data-audio-controls','data-book-text-only','data-ab-reading']});
  }
  // Drawer gestures aren't scrolling the book. Don't detach narration or
  // hide the toolbar just because the user browsed a long chapter list.
  for(const pane of d.querySelectorAll('dialog,#drawer')){
    for(const kind of ['wheel','touchmove'])pane.addEventListener(kind,e=>e.stopPropagation(),{passive:true});
  }
  const oldBar=d.querySelector('.topbar');
  if(oldBar){
    // The theme selector is already in Settings. Retain each edition's own
    // RSS and account actions without a second floating menu.
    const extras=d.createElement('div');extras.className='ab-extras';
    for(const el of oldBar.querySelectorAll('nav > :is(button,a):not([hidden],#theme-toggle)')){
      el.addEventListener('click',()=>panel.close(),{capture:true});
      extras.append(el);
    }
    if(extras.childElementCount)panel.append(extras);
    oldBar.before(bar);oldBar.hidden=true;
  }else{
    d.body.classList.add('ab-legacy');
    d.querySelector('.float-right').append(bar);
    const edition=d.querySelector('#edition-controls');
    if(edition)panel.prepend(edition);
  }
  floatTools(d,bar);
  // Inline the already loaded shared stylesheet so each edition's offline shell and dependency list stay unchanged.
  const style=d.createElement('style');style.textContent=dockRules;d.head.append(style);
  const example=mountSettings(d,slug,panel,offline);
  if(!offline&&!books.get(slug).text){
    if(!books.get(slug).podcast||d.querySelector('#reader[data-readalong]'))bookSpelling.mount(d,slug,panel,example);
    bookGloss.mount(d,slug,panel);
    const language=panel.querySelector('.ab-spelling');
    if(language)panel.querySelector('.ab-display').after(language);
    const finish=mountBookTransport(d);
    mountChapterBar(d,rows,keys,panel);
    mountCredits(d,panel,rows,finish);
    listeningLog.mount(d,slug,books.get(slug).title,panel,rows,()=>d.dispatchEvent(new d.defaultView.Event('ab:sleep')));
    mountNarration(d);
  }
  if(!offline)chapterCompanion.mount(d,slug,panel);
}
let dockRules='';
const dockReady=fetch('./dock.css?v=7906b77ee91e',{priority:'high'})
  .then(r=>r.ok?r.text():'').catch(()=>'');
function openingError(message){
  fallback.classList.toggle('over-reader',!!active);
  fallback.setAttribute('data-error','');
  fallback.hidden=false;notice.textContent=message;
}
function backgroundAssets(){
  // Loading artwork or installing an offline shell must not compete with
  // the initial text, current recording or the first paint of the dock.
  loadPersonal();
  requestArtwork();
  if('serviceWorker' in navigator)refreshShelf().catch(()=>{});
}
let checkedShelf=0;
async function refreshShelf(force=false){
  // Never wait for the network to show the saved book. Install the next shelf
  // (including its versioned catalogue) as a unit for the following visit.
  let worker=shelfWorker;
  if(navigator.serviceWorker.controller){
    if(!navigator.onLine||!force&&Date.now()-checkedShelf<60000)return;
    checkedShelf=Date.now();
    const page=await fetch('./?shelf-update='+checkedShelf,{cache:'no-store',priority:'low',signal:AbortSignal.timeout(8000)});
    if(!page.ok||page.redirected)return;
    const html=await page.text();
    const next=html.match(/data-worker="((?:\.\/)?sw\.js\?v=[a-f0-9]+)"/)?.[1];
    if(!next)return;
    const pin=html.match(/data-text-shelf="([a-f0-9:]+)"/)?.[1];
    if(pin)offlineLibrary.offer(pin);
    worker=next;
  }
  await navigator.serviceWorker.register(worker,{updateViaCache:'none'});
}
// Keep feedback in the sticky header, independent of search results being rebuilt.
const pickerLoad=document.createElement('div');
const pickerStatus=document.createElement('span'),pickerAction=document.createElement('button');
pickerLoad.className='picker-load';pickerLoad.hidden=true;
pickerStatus.setAttribute('role','status');
pickerAction.type='button';
pickerLoad.append(pickerStatus,pickerAction);
shelf.querySelector('header').append(pickerLoad);
let cancelPick=null;
function clearPickerLoad(){
  cancelPick?.();cancelPick=null;
  pickerLoad.hidden=true;pickerAction.onclick=null;pickerStatus.textContent='';
}
function showPickerLoad(label,failed,action){
  pickerLoad.hidden=false;
  pickerLoad.classList.toggle('failed',failed);
  pickerStatus.textContent=failed?'Could not open '+label:'Opening '+label+'\u2026';
  pickerAction.textContent=failed?'Retry':'Cancel';
  pickerAction.onclick=action;
}
async function switchBook(slug,spot=null,fromShelf=false){
  if(!books.has(slug))return;
  if(volumes.has(slug))inheritPlace(volumes.get(slug));
  clearPickerLoad();
  const seq=++epoch;if(pending){pending.remove();pending=null}
  if(activeSlug===slug&&!spot&&(!active.contentDocument.body.dataset.saved||!navigator.onLine)){
    fallback.hidden=true;if(fromShelf)shelf.close();return;
  }
  const rows=chapters?.[slug]||[];
  const {title}=books.get(slug);
  const route=(books.get(slug).podcast?'/audiobooks/':personalId.test(slug)?privateBase:'/')+slug+'/';
  const force=spot?.player;
  if(force)spot=null;
  let offline=!!spot?.saved;
  if(!force&&!offline&&!navigator.onLine){
    await offlineLibrary.ready;
    if(offlineLibrary.volume(slug)){
      const cached=await caches.has('book-window-shell-v1:'+route).catch(()=>false);
      offline=!cached;
    }
    if(seq!==epoch||fromShelf&&!shelf.open)return;
  }
  const text=offline||books.get(slug).text;
  const prior=fromShelf||offline?null:bookSpots.remember(slug,spot,text,activeSlug===slug?active?.contentWindow:null);
  const label=title+(spot?.ch?' \u00b7 Ch. '+spot.ch:'');
  let edition;
  const f=document.createElement('iframe');pending=f;f.className='pending';f.title=title;f.allow='autoplay; fullscreen';
  // Pass the requested chapter before the iframe boots, without overwriting
  // the audio checkpoint for a shared quote or an independent text bookmark.
  let initialChapter=spot?.ch;
  if(!initialChapter&&bookSpots.textMode(slug)){
    try{
      const pos=JSON.parse(localStorage.getItem('audiobooks:reading-place:v1:'+slug));
      initialChapter=pos?.start?1:pos?.ch;
    }catch{}
  }
  f.dataset.shelfChapter=Number.isInteger(initialChapter)&&rows[initialChapter-1]?String(initialChapter):'';
  const current=()=>seq===epoch&&pending===f&&(!fromShelf||shelf.open);
  const discard=()=>{
    clearTimeout(timer);pending=null;f.remove();
    if(fromShelf&&!active)openingError('Choose a book or retry the original page.');
  };
  const fail=()=>{
    if(!current())return;
    discard();
    if(!offline&&!force&&offlineLibrary.volume(slug)){
      cancelPick=null;
      return switchBook(slug,{saved:true,ch:spot?.ch},fromShelf);
    }
    if(fromShelf){
      cancelPick=null;
      showPickerLoad(label,true,()=>switchBook(slug,spot,true));
    }else openingError('Could not open '+title+'. Choose a saved book or retry online.');
  };
  const timer=setTimeout(fail,25000);
  if(fromShelf){
    cancelPick=discard;
    showPickerLoad(label,false,clearPickerLoad);
  }
  async function mountWhenReady(){
    if(!current())return;
    try{
      const d=f.contentDocument;
      // Window.load also waits for images and media. Mount the real reader
      // as soon as its DOM and chapter are ready, even on a slow connection.
      if(!d||d.URL==='about:blank'||d.readyState==='loading'){
        setTimeout(mountWhenReady,40);return;
      }
      if(!text&&(d.location.pathname!==route||!d.querySelector('audio')))throw Error('Wrong edition');
      // The packet reader intentionally has no audio source in text-only
      // mode. Wait for its current packet instead of an enabled Play button.
      const textPacket=d.documentElement.dataset.audioControls==='off'&&d.querySelector('#reader [id^="section-"]');
      const win=f.contentWindow;
      if(win.chapterReady){
        await win.chapterReady;
        if(!current())return;
      }
      // An explicit chapter seek can round just before its start on the media clock.
      const status=d.querySelector('#status'),playable=d.querySelector('#play:not(:disabled)');
      if(!text&&!textPacket&&!win.readerApi){
        // Audio format errors and background prefetch failures don't mean
        // the requested text failed. Check the requested packet itself.
        if(!playable){
          if(status?.classList.contains('error')||/could not load|failed to fetch|networkerror|load failed|unavailable/i.test(status?.textContent||''))return fail();
          setTimeout(mountWhenReady,70);return;
        }
        if(!f.dataset.shelfChapter&&!/^#section-\d+$/.test(win.location.hash)&&typeof win.sliceAt==='function'&&typeof win.bookTime==='function'){
          const region=win.sliceAt(win.bookTime())?.region;
          if(region?.classList.contains('unloaded')){
            if(region.querySelector('button'))return fail();
            setTimeout(mountWhenReady,70);return;
          }
        }
      }
      if(!text&&spot&&(spot.quote||bookSpots.textMode(slug))&&!f.contentWindow.readerApi&&!rows[spot.ch-1][2]){
        // A native #section link is an explicit seek and writes the resume
        // clock. A shared quote needs just its packet, not a media seek.
        const win=f.contentWindow;
        await win.mount(win.partForBlock('section-'+spot.ch));
        if(!current())return;
      }
      if(!text&&spot&&!d.getElementById((f.contentWindow.readerApi?'c':'section-')+spot.ch)){
        if(status?.classList.contains('error')||playable&&win.partForBlock?.('section-'+spot.ch)?.region?.matches('.unloaded:has(button)'))return fail();
        setTimeout(mountWhenReady,70);return;
      }
      dockRules=await dockReady;
      if(!current())return;
      if(!dockRules)throw Error('Missing reader styles');
      const mountedRows=editionRows(f.contentWindow,rows);
      decorate(d,slug,mountedRows,offline);
      if(offline)offlineLibrary.mount(d,slug,edition,spot);
      else if(text)bookText.prepare(d,slug,edition,spot);
      if(!offline&&history.state?.savedText)history.replaceState({...history.state,savedText:null},'');
      if(!offline)bookSpots.mount(d,slug,mountedRows,spot,books.get(slug),()=>{
        openingError('The selected text changed. Opened the chapter instead.');
        setTimeout(()=>{if(epoch===seq)fallback.hidden=true},5000);
      },prior);
      if(active){
        const old=active.contentDocument;
        old.dispatchEvent(new active.contentWindow.Event('ab:unmount'));
        old.querySelector('audio')?.pause();active.remove();
      }
      const initial=!active;
      clearTimeout(timer);active=f;activeSlug=slug;pending=null;f.className='';
      if(fromShelf){cancelPick=null;clearPickerLoad();shelf.close()}
      fallback.hidden=true;notice.textContent='';document.title=title+' | Audiobooks';
      bookIcon(slug,books.get(slug));
      try{localStorage.setItem(key,slug)}catch{}
      if(initial)requestAnimationFrame(()=>requestAnimationFrame(backgroundAssets));
    }catch(err){if(offline)console.error('Saved text unavailable',err);fail()}
  }
  f.onerror=fail;
  f.onload=()=>{if(!f.contentDocument)fail()};
  fallback.removeAttribute('data-error');
  fallback.hidden=!!active;notice.textContent='';
  if(!active)openingLayout(slug);
  if(text){
    try{
      edition=offline?await offlineLibrary.read(slug,spot):await bookGloss.resource(text);
      if(!current())return;
      if(!['reading-gloss/1','reading-prose/1'].includes(edition.format)||edition.title!==title||!edition.sections?.length)return fail();
      f.srcdoc=bookText.template;
    }catch{return fail()}
  }else f.src=route+bookSpots.frameHash(slug,rows,spot);
  host.append(f);
  requestAnimationFrame(mountWhenReady);
}
async function navigate(){
  let slug=new URL(location.href).searchParams.get('book');
  if(!books.has(slug)&&!(privateBase&&personalId.test(slug)))try{slug=localStorage.getItem(key)}catch{}
  if(privateBase&&personalId.test(slug)){
    const before=epoch;
    await loadPersonal();
    if(epoch!==before)return;
    if(slug===collected&&volumes.size)slug=collectionTarget();
    if(!books.has(slug)){
      openingError('This book is unavailable. Retry online or choose a saved book.');
      return;
    }
  }
  if(!books.has(slug))slug='antimemetics';
  const saved=history.state?.savedText;
  if(saved?.slug===slug&&history.state.resumeHere===location.href){
    await offlineLibrary.ready;
    if(offlineLibrary.volume(slug,saved.lang))return switchBook(slug,{...saved,saved:true});
  }
  switchBook(slug,bookSpots.read(chapters?.[slug]||[]));
}
async function boot(){
  try{
    const selected=new URL(location.href).searchParams.get('book');
    let last;
    try{last=localStorage.getItem(key)}catch{}
    if(personalId.test(selected||last))loadPersonal();
    const before=epoch;
    chapters??=(await chapterList)||{};indexChapters();
    if(before===epoch&&!selected&&new URLSearchParams(location.search).get('start')==='library'){
      // A pinned shelf must not acquire the last book's URL, title or favicon.
      shelf.addEventListener('close',()=>{
        const url=new URL(location.href);
        url.searchParams.delete('start');
        history.replaceState(history.state,'',url);
        if(!active)navigate();
      },{once:true});
      menu(document.querySelector('#shelf'));
      if(new URLSearchParams(location.search).get('history')==='1'){
        const url=new URL(location.href);url.searchParams.delete('history');
        history.replaceState(history.state,'',url);
        document.querySelector('#open-history').click();
      }
    }else if(before===epoch)await navigate();
    window.addEventListener('hashchange',navigate);
  }catch{openingError('The player could not load. Reopen online to save it.')}
}
// The worker intersects block postings, then checks the exact folded phrase
// within the original paragraph. No uncompressed corpus or user query is stored.
function passageWorker(){
  let database,manifest,dictionary,job=0,volume;
  const decode=async blob=>new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const read=hash=>new Promise((resolve,reject)=>{
    const req=database.transaction('files').objectStore('files').get(hash);
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const utf=new TextDecoder();
  async function initialize({name,info}){
    manifest=info;
    database=await new Promise((resolve,reject)=>{
      const req=indexedDB.open(name);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    return Promise.all([info.index,info.overlay].filter(Boolean).map(loadIndex));
  }
  async function loadIndex(hash){
    const data=await decode(await read(hash));
    const view=new DataView(data),n=view.getUint32(0,true),len=view.getUint32(4,true),pos=8+(n+1)*4;
    const terms=utf.decode(new Uint8Array(data,pos,len)).split('\n');
    if(terms.length!==n)throw Error('Dictionary mismatch');
    const offsets=new Uint32Array(n+1);
    for(let i=0;i<=n;i++)offsets[i]=view.getUint32(8+i*4,true);
    const postings=new Uint8Array(data,pos+len);
    return {terms,offsets,postings,phrases:phraseIndex(postings.subarray(offsets[n]),terms)};
  }
  function phraseIndex(bytes,terms){
    if(bytes.length<8||utf.decode(bytes.subarray(0,4))!=='NGR2')return null;
    const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    const count=data.getUint32(4,true),groups=Math.ceil(count/64),base=8+4*1024;
    const left=new Map(),middle=new Map(),right=new Map();
    for(let i=0;i<1024;i++){
      const t=terms[data.getUint32(8+4*i,true)],l=t.slice(-2),r=t.slice(0,3);
      if(!left.has(l))left.set(l,i);
      if(!right.has(r))right.set(r,i);
      middle.set(t,i);
    }
    const first=g=>data.getUint32(base+g*8,true);
    // A zero length is an intentionally omitted, high-frequency posting.
    // A missing key means this particular sequence never occurs.
    function include(key,hits){
      let lo=0,hi=groups;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(first(mid)<=key)lo=mid+1;else hi=mid;
      }
      if(!lo)return true;
      const g=lo-1;
      let k=first(g),pos=base+groups*8+data.getUint32(base+8*g+4,true);
      function next(){
        let delta=0,shift=0,b;
        do{b=bytes[pos++];delta|=(b&127)<<shift;shift+=7}while(b&128);
        return delta;
      }
      for(let i=g*64;i<Math.min(lo*64,count);i++){
        k+=next();
        if(k>key)break;
        const rows=next();
        if(k===key){
          if(!rows)return false;
          let block=0;
          for(let j=0;j<rows;j++)hits[block+=next()]=1;
          break;
        }
        for(let j=0;j<rows;j++)next();
      }
      return true;
    }
    return {left,middle,right,include};
  }
  function candidates({terms,offsets,postings,phrases},q,overlay){
    let size=0;
    for(const e of manifest.editions)if(!!e.overlay===overlay)
      size=Math.max(size,e.first+e.parts.reduce((n,p)=>n+p[1].length,0));
    const out=new Uint8Array(size).fill(1),words=q.split(' ');
    // Match exactly the same edges as phrase-index.cjs. A short, partial
    // query edge can span several keys, so never use it to exclude a block.
    function narrow(i,j){
      if((!i&&words[i].length<2)||(j===words.length-1&&words[j].length<3))return;
      const a=phrases.left.get(words[i].slice(-2)),b=phrases.right.get(words[j].slice(0,3));
      const pair=j===i+1;
      if(a===undefined||b===undefined||Math.min(a,b)>=(pair?32:64))return;
      const mid=pair?0:phrases.middle.get(words[i+1]);
      if(mid===undefined||mid>=128)return;
      const key=(pair?a:(a+1)*1024+mid)*1024+b;
      const keep=new Uint8Array(size);
      if(phrases.include(key,keep))for(let k=0;k<size;k++)out[k]&=keep[k];
    }
    for(const [i,word] of words.entries()){
      const hits=new Uint8Array(size);
      // The dictionary is sorted. Interior words are exact; the last is a prefix.
      let start=0;
      if(i){
        let hi=terms.length;
        while(start<hi){
          const mid=(start+hi)>>>1;
          if(terms[mid]<word)start=mid+1;else hi=mid;
        }
      }
      for(let j=start;j<terms.length;j++){
        const t=terms[j];
        if(i){if(i===words.length-1?!t.startsWith(word):t!==word)break}
        else if(!(words.length===1?t.includes(word):t.endsWith(word)))continue;
        let id=0;
        for(let p=offsets[j];p<offsets[j+1];){
          let next,delta=0,shift=0;
          do{next=postings[p++];delta|=(next&127)<<shift;shift+=7}while(next&128);
          id+=delta;hits[id]=1;
        }
      }
      let any=false;
      for(let j=0;j<size;j++)if(out[j]&=hits[j])any=true;
      if(!any)break;
      if(phrases&&i)narrow(i-1,i);
      if(phrases&&i>1)narrow(i-2,i);
    }
    return out;
  }
  // Translate matches back to UTF-16 offsets, retaining original accents.
  function offsets(text,at,end){
    const raw=text.matchAll(/\P{M}\p{M}*/gu);
    let space=false,n=0,start=0;
    for(const m of raw){
      const letters=m[0].normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
      for(const c of letters){
        if(!/[\p{L}\p{N}]/u.test(c)){space=n>0;continue}
        if(space){n++;space=false}
        if(n===at)start=m.index;
        n+=c.length;
        if(n>=end)return [start,m.index+m[0].length];
      }
    }
    return [0,text.length];
  }
  async function* hits(dict,q,only,ticket){
    const ids=dict.map((v,i)=>candidates(v,q,!!i));
    for(const [v,e] of manifest.editions.entries()){
      if(only!==undefined&&only!==v)continue;
      let id=e.first;
      for(const [ch,[,blocks]] of e.parts.entries()){
        for(const [offset,length,first] of blocks){
          if(ticket!==job)return;
          if(!ids[e.overlay?1:0][id++])continue;
          if(volume?.hash!==e.hash)volume={hash:e.hash,blob:await read(e.hash)};
          if(ticket!==job)return;
          const lines=JSON.parse(utf.decode(await decode(volume.blob.slice(offset,offset+length))));
          for(const [idx,line] of lines.entries()){
            const at=fold(line).indexOf(q);
            if(at<0)continue;
            const [a,b]=offsets(line,at,at+q.length);
            yield {v,ch:ch+1,p:first+idx,a,b,before:(a>66?'\u2026':'')+line.slice(Math.max(0,a-66),a),
              match:line.slice(a,b),after:line.slice(b,b+92)+(line.length>b+92?'\u2026':'')};
          }
        }
      }
    }
  }
  let iterator;
  onmessage=async({data:m})=>{
    if(m.info){dictionary=initialize(m);dictionary.catch(()=>{});return}
    job=m.ticket;
    try{
      if(!m.more){
        if(!m.q)return;
        const dict=await dictionary;
        if(job!==m.ticket)return;
        iterator=hits(dict,m.q,m.only,job);
      }
      let batch=[];
      for(let i=0;i<40;i++){
        const {value,done}=await iterator.next();
        if(job!==m.ticket)return;
        if(done){postMessage({ticket:job,batch,done});return}
        batch.push(value);
        if(!i||batch.length===8){postMessage({ticket:job,batch});batch=[]}
      }
      postMessage({ticket:job,batch,more:true});
    }catch{postMessage({ticket:m.ticket,error:true})}
  };
}
const offlineLibrary=(()=>{
  const name='audiobooks:offline-text:v1',mb=n=>Math.round(n/1e6)+' MB';
  function parsePin(pin){
    const m=/^([1-9]\d{0,12}):([0-9a-f]{64}):([1-9]\d{0,11})$/.exec(pin);
    return m&&{revision:Number(m[1]),version:m[2],total:Number(m[3])};
  }
  const initial=parsePin(document.currentScript.dataset.textShelf)||
    parsePin('1:0ff69ac1dcaeeb4fc8eeb8843e28c3a152b022af0a24ac6cffa31f03dc3b47ee:99909010');
  let {revision,version,total}=initial;
  let target=initial,retry,monitor,online=navigator.onLine,backoff=4000;
  function offer(pin){
    const next=typeof pin==='string'?parsePin(pin):pin;
    if(!next||next.revision<=revision)return;
    target=next;
    ({revision,version,total}=next);
    download?.abort();download=null;received=0;
    start();update();
  }
  const available=window.indexedDB&&window.caches&&window.DecompressionStream&&navigator.serviceWorker&&crypto.subtle;
  let db,info,state={},download,error='',received=0,worker,redraw,serial=0,delay,receive;
  const channel=available&&window.BroadcastChannel?new BroadcastChannel(name):null;
  const decode=async blob=>new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json();
  const get=(id,keys=false)=>new Promise((resolve,reject)=>{
    const files=db.transaction('files').objectStore('files'),req=keys?files.getAllKeys():files.get(id);
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  // Compare the opt-in generation and write the chunk in the SAME transaction.
  // A paused/removed save cannot be resurrected by a late request or another tab.
  const write=(generation,change)=>new Promise((resolve,reject)=>{
    const tx=db.transaction('files','readwrite'),files=tx.objectStore('files'),req=files.get('state');
    let next;
    req.onsuccess=()=>{
      next=req.result||{};
      if(generation!==null&&next.generation!==generation){tx.abort();return}
      change(files,next);files.put(next,'state');
    };
    tx.oncomplete=()=>resolve(next);tx.onabort=()=>reject(tx.error||Error('Save superseded'));
  });
  const volume=(slug,lang='')=>info?.editions.find(e=>e.slug===slug&&e.lang===lang);
  const excerpts=document.createElement('section');
  excerpts.className='passages';excerpts.hidden=true;matches.append(excerpts);
  const original=filter.placeholder;
  function update(){
    monitorConnection();
    redraw?.();
    const hint=info?'Books, chapters, authors or text':original;
    filter.placeholder=hint;
    filter.setAttribute('aria-label','Search '+hint.toLowerCase());
  }
  const enabled=()=>state.automatic??state.enabled??false;
  const catalogue=()=>state.revision>=initial.revision?info?.rows:null;
  function activate(manifest){
    worker?.terminate();worker=null;info=manifest;
    clearTimeout(delay);serial++;
    update();
    if(catalogue()&&chapters)mergeCatalogue(catalogue(),true);
    else if(filter.value)search();
    else excerpts.replaceChildren();
  }
  async function restore(){
    download?.abort();download=null;error='';
    const current=await get('state')||{};
    const prior=state.active;
    state=current;
    offer(current.target);
    if(current.active!==prior||(!info&&current.active)){
      const bin=current.active&&await get(current.active);
      activate(bin?await decode(bin):null);
    }
    update();
    start();
  }
  if(channel)channel.onmessage=()=>restore().catch(failed);
  function failed(e){
    error=e?.name==='QuotaExceededError'?'Not enough space':info?'Update pending':'Unable to save. Retry online.';
    if(error!=='Not enough space')retryLater();
    update();
  }
  function retryLater(){
    if(!enabled()||state.paused||!navigator.onLine)return;
    clearTimeout(retry);
    retry=setTimeout(()=>recheck(true),backoff);
    backoff=Math.min(backoff*2,300000);
  }
  const ready=available?new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('files');
    req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
  }).then(conn=>{db=conn;return restore()}).catch(failed):Promise.resolve();
  async function choose(action){
    download?.abort();download=null;
    const clear=action==='remove';
    const generation=crypto.randomUUID();
    state=await write(null,(files,s)=>{
      if(clear){files.clear();delete s.active;delete s.revision}
      delete s.enabled;
      Object.assign(s,{automatic:!clear,paused:action==='pause',generation});
    });
    error='';
    clearTimeout(retry);backoff=4000;
    if(clear){received=0;activate(null)}
    channel?.postMessage(action);
    if(enabled()&&!state.paused)recheck(true);
    update();
  }
  async function save(generation,signal,next){
    const {version,total,revision}=next;
    // The same service worker that serves a normal launch must also own a
    // cached catalogue. Never advertise readiness from text bytes alone.
    if(!navigator.serviceWorker.controller)await refreshShelf();
    await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(reject,25000))]);
    const shell=await caches.open('audiobooks:library-shell:v1');
    for(const url of ['./',privateBase+publishedIndex,'./chapters.json?v=fa181e0a88ef','./dock.css?v=7906b77ee91e']){
      if(!await shell.match(url))await shell.add(new Request(url,{signal,cache:'reload'}));
    }
    const known=new Set(await get(null,true));
    async function fetchOne(hash,size){
      if(known.has(hash))return;
      let bytes;
      for(let attempt=0;attempt<3;attempt++){
        signal.throwIfAborted();
        try{
          const timeout=new AbortController(),timer=setTimeout(()=>timeout.abort(),90000);
          const stop=()=>timeout.abort();
          signal.addEventListener('abort',stop,{once:true});
          try{
            const r=await fetch('./offline-text/'+hash+'.bin',{signal:timeout.signal,credentials:'omit',cache:'no-store',redirect:'error'});
            if(r.status!==200)throw Error('Pack unavailable');
            bytes=await r.arrayBuffer();
          }finally{clearTimeout(timer);signal.removeEventListener('abort',stop)}
          const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
          if(digest!==hash||(size&&bytes.byteLength!==size))throw Error('Pack mismatch');
          break;
        }catch(e){
          if(attempt===2||!navigator.onLine||signal.aborted)throw e;
          await new Promise(r=>setTimeout(r,800*(attempt+1)));
        }
      }
      signal.throwIfAborted();
      await write(generation,files=>files.put(new Blob([bytes]),hash));
    }
    await fetchOne(version);
    const bin=await get(version),manifest=await decode(bin);
    signal.throwIfAborted();
    const hashes=new Set([manifest.index,...manifest.editions.map(e=>e.hash)]);
    if(manifest.overlay)hashes.add(manifest.overlay);
    if(manifest.format!==1||!manifest.editions.length||hashes.size!==Object.keys(manifest.files).length||
       [...hashes].some(h=>!/^([a-f0-9]{64})$/.test(h)||!Number.isSafeInteger(manifest.files[h])||manifest.files[h]<=0)||
       manifest.editions.some(e=>e.overlay&&!manifest.overlay)||
       bin.size+Object.values(manifest.files).reduce((a,b)=>a+b,0)!==total)throw Error('Invalid library');
    const queue=Object.entries(manifest.files);
    received=bin.size+queue.reduce((n,[h,size])=>n+(known.has(h)?size:0),0);update();
    const todo=queue.filter(([h])=>!known.has(h)).sort((a,b)=>a[1]-b[1]);
    async function lane(){
      while(todo.length){
        const [hash,size]=todo.pop();
        await fetchOne(hash,size);
        signal.throwIfAborted();received+=size;update();
      }
    }
    await Promise.all([lane(),lane(),lane()]);
    signal.throwIfAborted();
    state=await write(generation,(files,s)=>{
      // The old fixed-snapshot client listens for this broadcast too. Leave
      // its "enabled" flag unset so it won't reinstall its original snapshot.
      delete s.enabled;
      Object.assign(s,{active:version,revision,automatic:true,target:next});
      for(const k of known)if(k!=='state'&&k!==version&&!manifest.files[k])files.delete(k);
    });
    if(!signal.aborted){backoff=4000;activate(manifest)}
    channel?.postMessage('saved');
  }
  function start(){
    if(download||!enabled()||state.paused||state.active===version||!navigator.onLine)return;
    clearTimeout(retry);
    const next=target,generation=state.generation;
    const task=download=new AbortController();
    error='';update();
    const run=async()=>{
      const current=await get('state');
      task.signal.throwIfAborted();
      if(current?.generation!==generation||current?.active===next.version||current?.target?.revision>next.revision)return restore();
      // Persist the newest observed revision before any transfer, including
      // a failed attempt. An older tab must resume it, never roll it back.
      if(!current.target||current.target.revision<next.revision){
        await write(generation,(_,s)=>{s.target=next;delete s.enabled;s.automatic=true});
      }
      await save(generation,task.signal,next);
    };
    const work=navigator.locks?navigator.locks.request(name,{signal:task.signal},run):run();
    work.catch(e=>{if(download===task){task.abort();failed(e)}})
      .finally(()=>{if(download===task){download=null;update()}});
  }
  function recheck(force=false){
    if(!enabled()||state.paused||!navigator.onLine)return;
    refreshShelf(force).catch(retryLater);
    start();
  }
  // Firefox may change navigator.onLine without delivering an online event
  // to a document restored from a service worker. Sample only the local flag
  // on a visible opted-in page, not the network.
  function monitorConnection(){
    if(!enabled()||state.paused||document.hidden){
      clearInterval(monitor);monitor=null;return;
    }
    if(!monitor)monitor=setInterval(()=>{
      if(online!==navigator.onLine)connection();
      else if(online&&Date.now()-checkedShelf>900000)recheck();
    },2500);
  }
  function connection(){
    online=navigator.onLine;
    if(online){backoff=4000;recheck(true)}
    else{clearTimeout(retry);download?.abort();download=null;update()}
  }
  ready.then(()=>recheck());
  window.addEventListener('offline',connection);
  window.addEventListener('online',connection);
  document.addEventListener('visibilitychange',()=>{
    monitorConnection();
    if(!document.hidden){
      if(online!==navigator.onLine)connection();
      else recheck();
    }
  });
  window.addEventListener('pageshow',e=>{
    if(e.persisted&&db)restore().then(()=>recheck()).catch(failed);
  });
  function settings(d,panel,slug,offline){
    const group=d.createElement('div'),toggle=d.createElement('button'),status=d.createElement('span');
    const remove=d.createElement('button'),open=d.createElement('button');
    group.className='ab-library-save';toggle.id='save-library';status.setAttribute('role','status');
    remove.textContent='Remove';remove.setAttribute('aria-label','Remove saved library text');
    open.textContent=offline?'Open player':'Read saved text';
    open.onclick=()=>switchBook(slug,offline?{player:true}:{saved:true});
    remove.onclick=()=>choose('remove').catch(failed);
    toggle.onclick=()=>choose(download?'pause':state.active===version?'remove':'save').catch(failed);
    group.append(toggle,status,remove,open);
    (panel.querySelector('.ab-reserve')||panel.querySelector('.ab-display')).after(group);
    const style=d.createElement('style');
    style.textContent='.ab-library-save{display:flex;align-items:center;gap:0 10px;flex-wrap:wrap;border-top:1px solid var(--ab-edge);font:14px/1.4 "Avenir Next",sans-serif}.ab-library-save button{border:0;background:none;color:inherit;padding:0;min-height:44px;font:inherit;cursor:pointer}.ab-library-save button[hidden]{display:none}.ab-library-save button:first-child{font-weight:600;margin-right:auto;display:flex;align-items:center;gap:.45em}.ab-library-save button:first-child:before{content:"";width:.95em;height:.95em;border-radius:4px;border:1px solid currentColor}.ab-library-save button[aria-pressed=true]:before{background:var(--accent,currentColor);box-shadow:inset 0 0 0 3px var(--bg,Canvas)}.ab-library-save span{opacity:.78;font-size:.9em}.ab-library-save button:not(:first-child){text-decoration:underline;text-underline-offset:3px}';
    d.head.append(style);
    function render(){
      toggle.disabled=!db;
      toggle.textContent=download?(info?'Pause update':'Pause saving'):enabled()&&state.active!==version?(info?'Resume update':'Resume saving'):'Offline library';
      toggle.setAttribute('aria-pressed',String(enabled()&&!state.paused));
      toggle.setAttribute('aria-label',toggle.textContent+' (all book text, no audio)');
      status.textContent=!available?'Unavailable':error||(!enabled()?'All text \u00b7 '+mb(total):
        state.active===version?info?.editions.filter(e=>!e.lang).length+' books saved':
        (state.paused?'Paused \u00b7 ':'')+Math.min(99,Math.floor(received*100/total))+'% of '+mb(total));
      remove.hidden=!enabled()||state.active===version;
      open.hidden=offline?!!books.get(slug).text:!volume(slug);
    }
    redraw=render;render();
  }
  function find(q,container=excerpts,only){
    const ticket=++serial,d=container.ownerDocument;
    clearTimeout(delay);worker?.postMessage({ticket});
    container.replaceChildren();
    container.hidden=!info||!q;
    if(container.hidden)return;
    const inShelf=container===excerpts;
    const status=d.createElement('div');
    status.className='passage-status';status.setAttribute('role','status');
    status.textContent='Searching saved text\u2026';container.append(status);
    if(inShelf){
      count.textContent='';
      if(resultRows.children.length>3){
        const jump=d.createElement('button');jump.textContent='Passages \u2193';
        jump.onclick=()=>container.scrollIntoView({block:'start'});count.append(jump);
      }
    }
    let n=0;
    function failure(){status.textContent='Search unavailable. Reopen the library to retry.'}
    receive=m=>{
      if(m.ticket!==serial)return;
      if(m.error){failure();return}
      for(const hit of m.batch){
        const ed=info.editions[hit.v],book=books.get(ed.slug);
        if(!book)continue;
        const button=d.createElement('button'),heading=d.createElement('span'),clip=d.createElement('span'),mark=d.createElement('mark');
        heading.textContent=(inShelf?book.title+' \u00b7 ':'')+ed.parts[hit.ch-1][0]+(ed.lang?' \u00b7 '+ed.lang.toUpperCase():'');
        mark.textContent=hit.match;
        clip.dir='auto';clip.append(hit.before,mark,hit.after);
        button.append(heading,clip);button.dataset.passage=ed.slug;
        button.onclick=()=>switchBook(ed.slug,{saved:true,lang:ed.lang,ch:hit.ch,hit},inShelf);
        container.append(button);n++;
      }
      status.textContent=n?'In saved text \u00b7 '+n+(m.done?'':'+'):'No matching passages';
      if(m.more){
        const more=d.createElement('button');more.textContent='More passages';
        more.onclick=()=>{more.remove();worker.postMessage({ticket,more:true})};
        container.append(more);
      }
    };
    delay=setTimeout(()=>{
      if(ticket!==serial||!info)return;
      try{
        if(!worker){
          const url=URL.createObjectURL(new Blob(['('+passageWorker.toString()+')()'],{type:'text/javascript'}));
          worker=new Worker(url);URL.revokeObjectURL(url);
          worker.onmessage=e=>receive(e.data);
          worker.onerror=()=>{worker.terminate();worker=null;receive({ticket:serial,error:true})};
          worker.postMessage({name,info});
        }
        worker.postMessage({ticket,q,only});
      }catch{failure()}
    },125);
  }
  async function read(slug,spot){
    const ed=volume(slug,spot?.lang),{title,author}=books.get(slug);
    const key='audiobooks:offline-chapter:'+slug+':'+ed.lang;
    const ch=Math.min(ed.parts.length,Math.max(1,Number(spot?.ch)||Number(oldPlace(key))||1));
    const [label,blocks]=ed.parts[ch-1],file=await get(ed.hash),lines=[];
    for(const [pos,size] of blocks)lines.push(...await decode(file.slice(pos,pos+size)));
    if(!lines.length)throw Error('Empty chapter');
    return {format:'reading-prose/1',title,author,work:'Saved text',language:ed.lang||'und',links:[],
      attribution:'',key,ch,ed,sections:[{label,id:String(ch),blocks:lines.map((s,i)=>[i?'p':'h3',[s]])}]};
  }
  function mount(d,slug,entry,spot){
    const {key,ch,ed}=entry;
    bookText.prepare(d,slug+':offline:'+ed.lang+':'+ch,entry,spot?.ch?spot:null);
    d.querySelector('#ab-share').remove();
    d.body.dataset.saved=slug;
    const list=d.querySelector('#chapter-list'),footer=d.querySelector('footer');
    list.replaceChildren();footer.replaceChildren();
    function button(root,title,to,lang=ed.lang){
      const b=d.createElement('button');b.textContent=title;
      b.onclick=()=>switchBook(slug,{saved:true,lang,ch:to});root.append(b);return b;
    }
    const twin=info.editions.find(e=>e.slug===slug&&e.lang!==ed.lang);
    if(twin)button(list,twin.lang?'Companion text \u00b7 '+twin.lang.toUpperCase():'Main text',1,twin.lang);
    ed.parts.forEach(([label],i)=>{
      const b=button(list,label,i+1),number=d.createElement('small');number.textContent=String(i+1);b.prepend(number);
      if(i+1===ch)b.setAttribute('aria-current','true');
    });
    d.querySelector('#schedule-open').addEventListener('click',()=>list.querySelector('[aria-current]')?.scrollIntoView({block:'center'}));
    if(ch>1)button(footer,'\u2190 Previous chapter',ch-1);
    if(ch<ed.parts.length)button(footer,'Next chapter \u2192',ch+1);
    const css=d.createElement('style');
    css.textContent='#chapter-list [aria-current]{color:var(--accent);font-weight:bold}#reader [data-w]{unicode-bidi:plaintext}#reader mark,#search-results mark{color:#191708;background:#ffdd78;border-radius:2px}footer{display:flex;justify-content:space-between;gap:1em}footer button{min-height:44px;font:inherit;color:var(--accent);border:none;background:none;cursor:pointer}#search-results button span{display:block}#search-results button span:first-child,.passage-status{font:13px/1.4 sans-serif;opacity:.8}';
    d.head.append(css);
    const input=d.querySelector('#search-query'),results=d.querySelector('#search-results');
    input.oninput=()=>find(fold(input.value),results,info?.editions.indexOf(volume(slug,ed.lang)));
    input.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing)results.querySelector('button')?.click();
      if(e.key==='ArrowDown')results.querySelector('button')?.focus();
    };
    d.querySelector('#search-open').addEventListener('click',()=>{if(input.value)input.oninput()});
    if(spot?.hit){
      const {p,a,b,match}=spot.hit,el=d.querySelector('[data-w="'+p+'"]');
      if(!el||el.textContent.slice(a,b)!==match)throw Error('Stale search result');
      const mark=d.createElement('mark'),text=el.textContent;
      mark.textContent=match;el.replaceChildren(text.slice(0,a),mark,text.slice(b));
      d.defaultView.requestAnimationFrame(()=>mark.scrollIntoView({block:'center',behavior:'instant'}));
    }
    try{localStorage.setItem(key,JSON.stringify(ch))}catch{}
    const url=new URL(location.href);url.searchParams.delete('start');url.searchParams.set('book',slug);
    url.hash=ed.lang?'':'ch='+ch;
    history.replaceState({...history.state,savedText:{slug,ch,lang:ed.lang},resumeHere:url.href},'',url);
  }
  return {ready,find,settings,volume,read,mount,offer,enabled,catalogue};
})();
boot();
