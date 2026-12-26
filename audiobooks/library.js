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
  ['cave','The Allegory of the Cave','Plato','/audiobooks/cave.json?v=0834d41235f3'],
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
  text:'/audiobooks/death-note-61a5249ae5f407bc.json',
  titleCard:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="310"><path fill="#151518" d="M0 0h200v310H0z"/><path d="M16 0v310M32 35h152" stroke="#787475"/><g fill="#eeeae2" font-family="Georgia,serif" font-size="40"><text x="30" y="81">DEATH</text><text x="30" y="121">NOTE</text><text x="32" y="275" font-size="16" letter-spacing="4">デスノート</text></g></svg>'),
  stories:[...animeTitles.map((t,i)=>'Season 1 · Episode '+(i+1)+' · '+t),
    ...mangaTitles.map((t,i)=>'Manga excerpts · Chapter '+(i<24?81+i:82+i)+' · '+t)]
});
books.set('sherlock-holmes',{
  title:'The Complete Sherlock Holmes',author:'Arthur Conan Doyle',
  text:'/audiobooks/holmes-72573d84b687ec35.json',art:'/audiobooks/holmes-decbb30f1789a51a.jpg',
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
  text:'/audiobooks/prime-intellect-ad5024b7fbfd7b12.json',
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
// BEGIN print shelf
const readingShelf=[{"id":"read-2001-a-space-odyssey","title":"2001: A Space Odyssey","author":"Arthur C. Clarke","language":"en","note":"","hash":"dddc92ad8123ace705c5925c4cf0b15dd06b806a5173c8aea59156cd864318bf","parts":[["Opening",[904]],["Chapter 1",[4386]],["Chapter 2",[4409]],["Chapter 3",[3560]],["Chapter 4",[4488]],["Chapter 5",[1570]],["Chapter 6",[2047]],["PART TWO",[40]],["Chapter 7",[6673]],["Chapter 8",[3245]],["Chapter 9",[7741]],["Chapter 10",[5716]],["Chapter 11",[3465]],["Chapter 12",[5937]],["Chapter 13",[3339]],["Chapter 14",[2081]],["PART THREE",[52]],["Chapter 15",[4605]],["Chapter 16",[3039]],["Chapter 17",[5792]],["Chapter 18",[2716]],["Chapter 19",[5615]],["Chapter 20",[2507]],["PART FOUR",[41]],["Chapter 21",[4073]],["Chapter 22",[5948]],["Chapter 23",[2979]],["Chapter 24",[3634]],["Chapter 25",[2928]],["Chapter 26",[4515]],["Chapter 27",[1538]],["Chapter 28",[6051]],["Chapter 29",[1759]],["Chapter 30",[3175]],["PART FIVE",[55]],["Chapter 31",[4102]],["Chapter 32",[3912]],["Chapter 33",[2797]],["Chapter 34",[3135]],["Chapter 35",[1747]],["Chapter 36",[893]],["Chapter 37",[1849]],["Chapter 38",[1517]],["Chapter 39",[2864]],["Chapter 40",[265]],["PART SIX",[55]],["Chapter 41",[4054]],["Chapter 42",[3781]],["Chapter 43",[2875]],["Chapter 44",[6442]],["Chapter 45",[1744]],["Chapter 46",[2972]],["Chapter 47",[661]]]},{"id":"read-a-dolls-house","title":"A Doll's House","author":"Henrik Ibsen","language":"en","note":"","hash":"6fcebc3523f22003bcc833056a3fb365b70c178164f417c0cc6f3348894d774e","parts":[["Opening",[10072]],["Act One",[12709,4544]],["Act Two",[12200]],["Act Three",[12656,1175]]]},{"id":"read-a-trial-by-jury","title":"A Trial by Jury","author":"D. Graham Burnett","language":"en","note":"","hash":"8a6bda99b4a59b480eda3e6cb8c4ab39306736a448792ea239ce5e88e16860ee","parts":[["Opening",[3595]],["1. How It Ended",[4662]],["2. How It Began",[13702]],["3. The Defendant",[7660]],["4. The Evidence",[13534,8102]],["5. Into the",[5338]],["6. The First Day",[8277]],["7. The Second Day",[12997,7430]],["8. The Third Day",[13361,6813]],["9. The Final Day",[13025,4159]]]},{"id":"read-aging-thoughtfully","title":"Aging Thoughtfully","author":"Martha Nussbaum, Saul Levmore","language":"en","note":"","hash":"f36bfb191dd2218cce867b12e819da2d774106421d5b29fdd33fba0b2b018e79","parts":[["Opening",[7924]],["Chapter 1",[13593,13059,5264]],["Chapter 2",[11882,12548]],["Chapter 3",[13154,13718,5052]],["Chapter 4",[12275,13014,4971]],["Chapter 5",[12919,13541,720]],["Chapter 6",[13261,13538,5349]],["Chapter 7",[12155,12755,952]],["Chapter 8",[12359,13240,12066]]]},{"id":"read-brave-new-world","title":"Brave New World","author":"Aldous Huxley","language":"en","note":"","hash":"ebb2a8ee4b1fc9ebe8bd445b249cfa8971767556ed41fbdd5c76eb5c1ee8474a","parts":[["Chapter One",[10524]],["Chapter Two",[6974]],["Chapter Three",[14323,269]],["Chapter Four",[9549]],["Chapter Five",[9555]],["Chapter Six",[12695]],["Chapter Seven",[11095]],["Chapter Eight",[10916]],["Chapter Nine",[3540]],["Chapter Ten",[4515]],["Chapter Eleven",[13039]],["Chapter Twelve",[8943]],["Chapter Thirteen",[7536]],["Chapter Fourteen",[6873]],["Chapter Fifteen",[5635]],["Chapter Sixteen",[8642]],["Chapter Seventeen",[7090]],["Chapter Eighteen",[12768]]]},{"id":"read-cats-cradle","title":"Cat's Cradle","author":"Kurt Vonnegut","language":"en","note":"","hash":"c4879e5914a1206bafa097606c7a66735e423f1298c1605a8ca2bd96f3ee8562","parts":[["Opening",[2600]],["Chapter 1: THE DAY THE WORLD ENDED",[843]],["Chapter 2: NICE, NICE, VERY NICE",[506]],["Chapter 3: FOLLY",[761]],["Chapter 4: A TENTATIVE TANGLING OF TENDRILS",[1371]],["Chapter 5: LETTER FROM A PRE-MED",[2951]],["Chapter 6: BUG FIGHTS",[2901]],["Chapter 7: THE ILLUSTRIOUS HOENIKKERS",[714]],["Chapter 8: NEWT’S THING WITH ZINKA",[781]],["Chapter 9: VICE-PRESIDENT IN CHARGE OF VOLCANOES",[750]],["Chapter 10: SECRET AGENT X-9",[1294]],["Chapter 11: PROTEIN",[748]],["Chapter 12: END OF THE WORLD DELIGHT",[1047]],["Chapter 13: THE JUMPING-OFF PLACE",[1270]],["Chapter 14: WHEN AUTOMOBILES HAD CUT-GLASS VASES",[1165]],["Chapter 15: MERRY CHRISTMAS",[1762]],["Chapter 16: BACK TO KINDERGARTEN",[1027]],["Chapter 17: THE GIRL POOL",[1123]],["Chapter 18: THE MOST VALUABLE COMMODITY ON EARTH",[1680]],["Chapter 19: NO MORE MUD",[1499]],["Chapter 20: ICE-NINE",[1551]],["Chapter 21: THE MARINES MARCH ON",[577]],["Chapter 22: MEMBER OF THE YELLOW PRESS",[1033]],["Chapter 23: THE LAST BATCH OF BROWNIES",[696]],["Chapter 24: WHAT A WAMPETER IS",[723]],["Chapter 25: THE MAIN THING ABOUT DR. HOENIKKER",[702]],["Chapter 26: WHAT GOD IS",[333]],["Chapter 27: MEN FROM MARS",[1542]],["Chapter 28: MAYONNAISE",[1177]],["Chapter 29: GONE, BUT NOT FORGOTTEN",[680]],["Chapter 30: ONLY SLEEPING",[533]],["Chapter 31: ANOTHER BREED",[868]],["Chapter 32: DYNAMITE MONEY",[946]],["Chapter 33: AN UNGRATEFUL MAN",[1538]],["Chapter 34: VIN-DIT",[2674]],["Chapter 35: HOBBY SHOP",[2075]],["Chapter 36: MEOW",[1201]],["Chapter 37: A MODERN MAJOR GENERAL",[1155]],["Chapter 38: BARRACUDA CAPITAL OF THE WORLD",[803]],["Chapter 39: FATA MORGANA",[1139]],["Chapter 40: HOUSE OF HOPE AND MERCY",[1029]],["Chapter 41: A KARASS BUILT FOR TWO",[1383]],["Chapter 42: BICYCLES FOR AFGHANISTAN",[1959]],["Chapter 43: THE DEMONSTRATOR",[1972]],["Chapter 44: COMMUNIST SYMPATHIZERS",[1027]],["Chapter 45: WHY AMERICANS ARE HATED",[705]],["Chapter 46: THE BOKONONIST METHOD FOR HANDLING CAESAR",[1078]],["Chapter 47: DYNAMIC TENSION",[1094]],["Chapter 48: JUST LIKE SAINT AUGUSTINE",[675]],["Chapter 49: A FISH PITCHED UP BY AN ANGRY SEA",[2691]],["Chapter 50: A NICE MIDGET",[531]],["Chapter 51: O.K., MOM",[1825]],["Chapter 52: NO PAIN",[1200]],["Chapter 53: THE PRESIDENT OF FABRI-TEK",[1200]],["Chapter 54: COMMUNISTS, NAZIS, ROYALISTS, PARACHUTISTS, AND DRAFT DODGERS",[873]],["Chapter 55: NEVER INDEX YOUR OWN BOOK",[1929]],["Chapter 56: A SELF-SUPPORTING SQUIRREL CAGE",[1074]],["Chapter 57: THE QUEASY DREAM",[1167]],["Chapter 58: TYRANNY WITH A DIFFERENCE",[880]],["Chapter 59: FASTEN YOUR SEAT BELTS",[1735]],["Chapter 60: AN UNDERPRIVILEGED NATION",[1064]],["Chapter 61: WHAT A CORPORAL WAS WORTH",[1027]],["Chapter 62: WHY HAZEL WASN’T SCARED",[897]],["Chapter 63: REVERENT AND FREE",[824]],["Chapter 64: PEACE AND PLENTY",[1146]],["Chapter 65: A GOOD TIME TO COME TO SAN LORENZO",[1982]],["Chapter 66: THE STRONGEST THING THERE IS",[1192]],["Chapter 67: HY-U-O-OOK-KUH!",[1011]],["Chapter 68: HOON-YERA MORA-TOORZ",[456]],["Chapter 69: A BIG MOSAIC",[1370]],["Chapter 70: TUTORED BY BOKONON",[713]],["Chapter 71: THE HAPPINESS OF BEING AN AMERICAN",[796]],["Chapter 72: THE PISSANT HILTON",[1529]],["Chapter 73: BLACK DEATH",[2209]],["Chapter 74: CAT’S CRADLE",[1765]],["Chapter 75: GIVE MY REGARDS TO ALBERT SCHWEITZER",[782]],["Chapter 76: JULIAN CASTLE AGREES WITH NEWT THAT EVERYTHING IS MEANINGLESS",[1236]],["Chapter 77: ASPIRIN AND BOKO-MARU",[1062]],["Chapter 78: RING OF STEEL",[1141]],["Chapter 79: WHY McCABE’S SOUL GREW COARSE",[1133]],["Chapter 80: THE WATERFALL STRAINERS",[1854]],["Chapter 81: A WHITE BRIDE FOR THE SON OF A PULLMAN PORTER",[1881]],["Chapter 82: ZAH-MAH-KI-BO",[886]],["Chapter 83: DR. SCHLICHTER VON KOENIGSWALD APPROACHES THE BREAK-EVEN POINT",[1117]],["Chapter 84: BLACKOUT",[1071]],["Chapter 85: A PACK OF FOMA",[1470]],["Chapter 86: TWO LITTLE JUGS",[1472]],["Chapter 87: THE CUT OF MY JIB",[1903]],["Chapter 88: WHY FRANK COULDN’T BE PRESIDENT",[828]],["Chapter 89: DUFFLE",[1242]],["Chapter 90: ONLY ONE CATCH",[896]],["Chapter 91: MONA",[1176]],["Chapter 92: ON THE POET’S CELEBRATION OF HIS FIRST BOKO-MARU",[307]],["Chapter 93: HOW I ALMOST LOST MY MOMA",[1576]],["Chapter 94: THE HIGHEST MOUNTAIN",[1029]],["Chapter 95: I SEE THE HOOK",[792]],["Chapter 96: BELL, BOOK, AND CHICKEN IN A HATBOX",[1470]],["Chapter 97: THE STINKING CHRISTIAN",[1519]],["Chapter 98: LAST RITES",[758]],["Chapter 99: DYOT MEET MAT",[846]],["Chapter 100: DOWN THE OUBLIETTE GOES FRANK",[1330]],["Chapter 101: LIKE MY PREDECESSORS, I OUTLAW BOKONON",[945]],["Chapter 102: ENEMIES OF FREEDOM",[1938]],["Chapter 103: A MEDICAL OPINION ON THE EFFECTS OF A WRITERS’ STRIKE",[1323]],["Chapter 104: SULFATHIAZOLE",[1399]],["Chapter 105: PAIN-KILLER",[1328]],["Chapter 106: WHAT BOKONONISTS SAY WHEN THEY COMMIT SUICIDE",[883]],["Chapter 107: FEAST YOUR EYES!",[636]],["Chapter 108: FRANK TELLS US WHAT TO DO",[945]],["Chapter 109: FRANK DEFENDS HIMSELF",[1114]],["Chapter 110: THE FOURTEENTH BOOK",[1014]],["Chapter 111: TIME OUT",[1666]],["Chapter 112: NEWT’S MOTHER’S RETICULE",[983]],["Chapter 113: HISTORY",[1104]],["Chapter 114: WHEN I FELT THE BULLET ENTER MY HEART",[2655]],["Chapter 115: AS IT HAPPENED",[1502]],["Chapter 116: THE GRAND AH-WHOOM",[1199]],["Chapter 117: SANCTUARY",[1263]],["Chapter 118: THE IRON MAIDEN AND THE OUBLIETTE",[1723]],["Chapter 119: MONA THANKS ME",[1842]],["Chapter 120: TO WHOM IT MAY CONCERN",[1641]],["Chapter 121: I AM SLOW TO ANSWER",[968]],["Chapter 122: THE SWISS FAMILY ROBINSON",[879]],["Chapter 123: OF MICE AND MEN",[1662]],["Chapter 124: FRANK’S ANT FARM",[1623]],["Chapter 125: THE TASMANIANS",[1500]],["Chapter 126: SOFT PIPES, PLAY ON",[1280]],["Chapter 127: THE END",[1026]]]},{"id":"read-cyrano-de-bergerac","title":"Cyrano de Bergerac","author":"Edmond Rostand","language":"fr","note":"","hash":"cdc94c071e9a17554c0ad2662626b93c7cbca20b88d3b9eb8157c1f0d3e6f31d","parts":[["Opening",[816]],["Acte I.",[13433,9230]],["Acte II.",[13482,6029]],["Acte III.",[13265,4776]],["Acte IV.",[13776,5763]],["Acte V.",[11205]]]},{"id":"read-dont-be-a-feminist-essays-on-genuine-justice","title":"Don't Be A Feminist - Essays on Genuine Justice","author":"Bryan Caplan","language":"en","note":"","hash":"dc79ebc17e5e6e21edfa82f6b2ecf6de5d8e2805aa4d15efda663121f063a561","parts":[["Opening",[1261]],["I",[12380,12844,13048,8638]],["II",[13042,4615]],["III",[13322,7397]],["IV",[13347,13246,3690]]]},{"id":"read-dracula","title":"Dracula","author":"Bram Stoker","language":"en","note":"","migration":{"oldHash":"0ca710e7c285b462870327f255ca2e391fffa16957f7b2231b782a8fd631796e","shifts":[[0,0],[11,-1],[12,-2],[13,-3],[14,-4],[15,-5],[16,-6],[17,-7],[18,-8],[19,-9],[20,-10],[21,-11],[22,-12],[23,-13],[24,-14],[25,-15],[26,-16],[27,-17],[28,-18],[29,-19],[30,-20],[31,-21],[32,-22],[33,-23],[34,-24],[35,-25],[36,-26],[37,-27],[38,-28],[39,-29],[40,-2]],"old":[10,31,2,42,60,43,73,50,52,46,64,75,102,78,111,108,111,104,61,76,84,44,105,69,64,82,70,81,93,72,38],"new":[10,29,2,42,60,43,73,50,52,46,64,75,102,78,111,108,111,104,61,76,84,44,105,69,64,82,70,81,93,72,38]},"hash":"9d03bd3029bbfc26c9e7a04c2a5ec4db23a4a44a5958831d307deeabde556adf","parts":[["Opening",[216]],["Contents",[539]],["D R A C U L A",[49]],["CHAPTER I",[12614]],["CHAPTER II",[11853]],["CHAPTER III",[12466]],["CHAPTER IV",[12397]],["CHAPTER V",[7794]],["CHAPTER VI",[12590]],["CHAPTER VII",[12720]],["CHAPTER VIII",[13428,126]],["CHAPTER IX",[12403]],["CHAPTER X",[12833]],["CHAPTER XI",[11525]],["CHAPTER XII",[13308,2576]],["CHAPTER XIII",[13122,1468]],["CHAPTER XIV",[13118,265]],["CHAPTER XV",[12474]],["CHAPTER XVI",[10015]],["CHAPTER XVII",[12098]],["CHAPTER XVIII",[13506,1920]],["CHAPTER XIX",[12309]],["CHAPTER XX",[13194]],["CHAPTER XXI",[13180]],["CHAPTER XXII",[11741]],["CHAPTER XXIII",[12283]],["CHAPTER XXIV",[13227]],["CHAPTER XXV",[12694,951]],["CHAPTER XXVI",[13210,2635]],["CHAPTER XXVII",[13188,2882]],["NOTE",[1756]]]},{"id":"read-dragon-rider","title":"Dragon Rider","author":"Cornelia Funke","language":"en","note":"","hash":"2d6354c568ba1163415f98d2d612847e427703ce4fa13ec65693d1ab8f5a6f6d","parts":[["Opening",[906]],["1. Bad News",[3270]],["2. A Meeting in the Rain",[5984]],["3. Advice and Warnings",[2938]],["4. A Big City and a Small Human Being",[3693]],["5. Gilbert the Ship’s Rat",[9168]],["6. Dragon-Fire",[4769]],["7. Waiting for Dark",[3590]],["8. Flying Off Course",[7400]],["9. Nettlebrand, the Golden One",[4689]],["10. The Spy",[4652]],["11. The Storm",[5366]],["12. Captured",[6485]],["13. The Basilisk",[6444]],["14. Professor Greenbloom Explains",[8318]],["15. Twigleg’s Second Report",[7929]],["16. Flying South",[5991]],["17. The Raven",[3829]],["18. A Visitor for the Professor",[5843]],["19. The Signpost",[5249]],["20. The Djinn’s Ravine",[5337]],["21. Twigleg’s Decision",[3229]],["22. The Vanishing Moon",[8408]],["23. The Stone",[3420]],["24. The Anger of Nettlebrand",[3812]],["25. The Indus Delta",[1564]],["26. An Unexpected Reunion",[6934]],["27. The Dragon",[4724]],["28. The Tomb of the Dragon Rider",[5857]],["29. Twigleg the Traitor",[5871]],["30. All Is Revealed to Nettlebrand",[2662]],["31. Return of the Dragon Rider",[4692]],["32. All Lies",[3983]],["33. Face-to-Face",[2724]],["34. Snatched Away",[4271]],["35. The Nest of the Giant Roc",[4217]],["36. Losing the Trail",[3181]],["37. An Old Campfire",[5892]],["38. The Monastery",[6598]],["39. The Rat’s Report",[2900]],["40. Work for Gravelbeard",[1413]],["41. Burr-Burr-Chan",[4504]],["42. A Farewell and a Departure",[5508]],["43. The Pursuers",[1956]],["44. The Rim of Heaven",[5476]],["45. The Eye of the Moon",[4144]],["46. The Dragons’ Cave",[5667]],["47. No, No, and No Again",[1166]],["48. The Captive Dwarf",[3854]],["49. Making Plans",[4356]],["50. Deceiving the Spy",[3159]],["51. Polishing Nettlebrand for the Hunt",[3003]],["52. Nettlebrand’s End",[5678]],["53. The Dwarf’s Request",[5067]],["54. A Dragon Wakes",[2625]],["55. What Now?",[2013]],["56. The Way Back",[6083]],["57. Good News",[9341]]]},{"id":"read-enders-game","title":"Ender's Game","author":"Orson Scott Card","language":"en","note":"","migration":{"oldHash":"a75216b5b07724ba35e80bb1879e1ce30610455f6d4767b1a7e16d7661061183","shifts":[[0,0],[1,-1]],"old":[95,83,80,142,109,187,125,302,232,350,192,238,274,289,474,203],"new":[94,83,80,142,109,187,125,302,232,350,192,238,274,289,474,203]},"hash":"0a60cb371ea2cfd12edebd0666c1767d53f281a0f4e5355c68dc8f15a80a5b80","parts":[["Opening",[13021]],["Chapter 1",[5035]],["Chapter 2",[4707]],["Chapter 3",[7640]],["Chapter 4",[7214]],["Chapter 5",[11573]],["Chapter 6",[8213]],["Chapter 7",[13355,9109]],["Chapter 8",[13103,2773]],["Chapter 9",[12956,11210]],["Chapter 10",[12654]],["Chapter 11",[13188,6119]],["Chapter 12",[13136,6366]],["Chapter 13",[12752,7071]],["Chapter 14",[13073,12765,10031]],["Chapter 15",[13281,594]]]},{"id":"read-it","title":"It","author":"Stephen King","language":"en","note":"","hash":"991827cd28ec339c238d8a0a8398a2781e362df89edf6ac039df4db98cef7292","parts":[["Opening",[1143]],["CHAPTER 1",[12363]],["CHAPTER 2",[13569,6045]],["CHAPTER 3",[13575,13708,13381,13592,13603,13304,13666,13842,4757]],["CHAPTER 4",[13637,13938,13401,11192]],["CHAPTER 5",[13818,13581,366]],["CHAPTER 6",[13449,13490,9305]],["CHAPTER 7",[13661,13493,2393]],["CHAPTER 8",[13696,13648,13327,13617,6896]],["CHAPTER 9",[13254,13200,13498,13592,13419,12278]],["CHAPTER 10",[13833,13267,13480,13290,1234]],["CHAPTER 11",[13649,13616,13836,14195,13524,4896]],["CHAPTER 12",[13322,13787,10338]],["CHAPTER 13",[13542,13863,12532]],["CHAPTER 14",[13181,13769,3616]],["CHAPTER 15",[13392,13069,470]],["CHAPTER 16",[13332,13416,13287,1691]],["CHAPTER 17",[13374,13313,6047]],["CHAPTER 18",[13604,13550,13792,7578]],["CHAPTER 19",[13623,13494,13036,13414,13661,13414,318]],["CHAPTER 20",[13529,6758]],["CHAPTER 21",[13170,13393,12635]],["CHAPTER 22",[13508,13786,7845]],["CHAPTER 23",[13265,13790,13568,983]]]},{"id":"read-le-petit-prince","title":"Le Petit Prince","author":"Antoine de Saint-Exupéry","language":"fr","note":"Text only, without illustrations","hash":"dc363f6e3dfef761ef17c5b60696bfaffcf4dd130e54f4c0cb731cda30038031","parts":[["DEDICACE",[436]],["PREMIER CHAPITRE",[1286]],["CHAPITRE II",[1846]],["CHAPITRE III",[1225]],["CHAPITRE IV",[2050]],["CHAPITRE V",[1922]],["CHAPITRE VI",[653]],["CHAPITRE VII",[1876]],["CHAPITRE VIII",[1900]],["CHAPITRE IX",[1211]],["CHAPITRE X",[2825]],["CHAPITRE XI",[832]],["CHAPITRE XII",[493]],["CHAPITRE XIII",[1922]],["CHAPITRE XIV",[1650]],["CHAPITRE XV",[1869]],["CHAPITRE XVI",[793]],["CHAPITRE XVII",[1389]],["CHAPITRE XVIII",[349]],["CHAPITRE XIX",[531]],["CHAPITRE XX",[704]],["CHAPITRE XXI",[2633]],["CHAPITRE XXII",[623]],["CHAPITRE XXIII",[360]],["CHAPITRE XXIV",[1715]],["CHAPITRE XXV",[1919]],["CHAPITRE XXVI",[3314]],["CHAPITRE XXVII",[1278]]]},{"id":"read-monkey","title":"Monkey","author":"Wu Ch'eng-en (translated by Arthur Waley)","language":"en","note":"","migration":{"oldHash":"997e5cc76cd8dda0805043824457e505d4e20da6082e8218051b38256eccefc7","shifts":[[0,0],[1223,-1]],"old":[83,41,44,32,25,37,43,27,26,32,27,15,28,31,36,25,17,13,26,131,79,94,59,35,38,26,30,17,29,19,59],"new":[83,41,44,32,25,37,43,27,26,32,27,15,28,31,36,25,17,13,26,131,79,94,59,35,38,26,30,17,29,19,58]},"hash":"a11b900d91cf291afcc7447346362e4f642dd2204cb94e4c76dbcd1e4d29f449","parts":[["Opening",[7319]],["CHAPTER I",[8454]],["CHAPTER II",[11643]],["CHAPTER III",[10957]],["CHAPTER IV",[8627]],["CHAPTER V",[8891]],["CHAPTER VI",[8699]],["CHAPTER VII",[5569]],["CHAPTER VIII",[7240]],["CHAPTER IX",[10142]],["CHAPTER X",[7494]],["CHAPTER XI",[6036]],["CHAPTER XII",[8788]],["CHAPTER XIII",[6838]],["CHAPTER XIV",[10775]],["CHAPTER XV",[7105]],["CHAPTER XVI",[7295]],["CHAPTER XVII",[5998]],["CHAPTER XVIII",[6267]],["CHAPTER XIX",[13128,852]],["CHAPTER XX",[12942]],["CHAPTER XXI",[13205,1260]],["CHAPTER XXII",[12826,1010]],["CHAPTER XXIII",[9037]],["CHAPTER XXIV",[11995]],["CHAPTER XXV",[11141]],["CHAPTER XXVI",[9189]],["CHAPTER XXVII",[9194]],["CHAPTER XXVIII",[10452]],["CHAPTER XXIX",[6664]],["CHAPTER XXX",[9031]]]},{"id":"read-morning-glory-milking-farm","title":"Morning Glory Milking Farm","author":"C.M. Nascosta","language":"en","note":"","hash":"7e572352e4240a168fadcfd1194c658a070b730d710d8360b7c66bb323431c68","parts":[["Opening",[1004]],["Chapter 1",[9665]],["Chapter 2",[8659]],["Chapter 3",[10438]],["Chapter 4",[10484]],["Chapter 5",[10716]],["Chapter 6",[6334]],["Chapter 7",[5597]],["Chapter 8",[6986]],["Chapter 9",[4856]],["Chapter 10",[7409]],["Chapter 11",[8320]],["Chapter 12",[3854]],["Chapter 13",[12047]],["Chapter 14",[9430]],["Chapter 15",[10778]],["Chapter 16",[12951]],["Chapter 17",[8914]]]},{"id":"read-o-alquimista","title":"O Alquimista","author":"Paulo Coelho","language":"pt","note":"","hash":"ceb7adced3f38c133146de9348ffdf7b09082f23708a1cdc57ddaaf662d3f57f","parts":[["Opening",[143]],["PREFÁCIO",[3299]],["PRÓLOGO",[12496,12592,12490,12484,11957,12186,3573]],["EPÍLOGO",[1452]]]},{"id":"read-the-catcher-in-the-rye","title":"The Catcher in the Rye","author":"J.D. Salinger","language":"en","note":"","hash":"5fd25e2a4fffb96044ab8916da9577aceb85acb73fe13cda22d1bfb745904aa1","parts":[["Opening",[82]],["Chapter 1",[4363]],["Chapter 2",[6697]],["Chapter 3",[7351]],["Chapter 4",[5740]],["Chapter 5",[3736]],["Chapter 6",[4346]],["Chapter 7",[4743]],["Chapter 8",[4463]],["Chapter 9",[5528]],["Chapter 10",[7123]],["Chapter 11",[3797]],["Chapter 12",[5172]],["Chapter 13",[7304]],["Chapter 14",[4668]],["Chapter 15",[6579]],["Chapter 16",[6958]],["Chapter 17",[8632]],["Chapter 18",[5322]],["Chapter 19",[5277]],["Chapter 20",[5572]],["Chapter 21",[6363]],["Chapter 22",[5578]],["Chapter 23",[4571]],["Chapter 24",[9227]],["Chapter 25",[11745,1336]],["Chapter 26",[767]]]},{"id":"read-the-devils-arithmetic","title":"The Devil's Arithmetic","author":"Jane Yolen","language":"en","note":"Scanned text. Expect OCR errors.","migration":{"oldHash":"4614aae13e33fa5188e83125b98d4e717e01c6c63134e74a926adf0a69c11374","shifts":[[0,0],[67,-1],[93,-2],[113,-3],[119,-4],[136,-5],[183,-6],[208,-7],[220,-8],[244,-9],[248,-10],[256,-11],[290,-12],[308,-13],[337,-14],[341,-15],[348,-16],[361,-17],[408,-18],[421,-19],[446,-20],[482,-21],[498,-22],[535,-23],[545,-24],[559,-25],[596,-26],[600,-27],[606,-28],[615,-29],[629,-30],[644,-31],[653,-32],[681,-33],[690,-34],[696,-35],[737,-36],[773,-37],[780,-38],[803,-39],[813,-40],[873,-41],[894,-42],[908,-43],[912,-44],[925,-45],[962,-46],[996,-47],[1018,-48],[1031,-49],[1119,-50],[1122,-51],[1139,-52],[1152,-53],[1166,-54],[1172,-55],[1190,-56],[1274,-57],[1286,-58],[1294,-59],[1335,-60],[1418,-61],[1436,-62],[1441,-63],[1462,-64],[1494,-65],[1533,-66],[1561,-67],[1572,-68],[1621,-69],[1646,-70],[1654,-71],[1712,-72],[1741,-73],[1753,-74],[1766,-75],[1773,-76],[1787,-77],[1799,-78],[1806,-79],[1826,-80]],"old":[258,206,216,238,216,195,294,204],"new":[247,197,204,226,209,187,284,193]},"hash":"5458b597ed689e98a843cf37bf78923f0eca5cb687dc35efcc4c9f225e721414","parts":[["Section 1",[11808]],["Section 2",[11569]],["Section 3",[11585]],["Section 4",[11473]],["Section 5",[11276]],["Section 6",[11368]],["Section 7",[11477]],["Section 8",[11185]]]},{"id":"read-the-elephant-in-the-brain","title":"The Elephant in the Brain","author":"Kevin Simler and Robin Hanson","language":"en","note":"","hash":"d7a2fb90f77ab9617c2f723df616b5df04e8328f558db9fa36aa219b04aab1af","parts":[["Opening",[14016,2150]],["Chapter 1",[6204]],["Chapter 2",[13157,532]],["Chapter 3",[12688]],["Chapter 4",[11198]],["Chapter 5",[13552,1419]],["Chapter 6",[12694,838]],["Chapter 7",[13357,2089]],["Chapter 8",[13574,4201]],["Chapter 9",[13156,3154]],["Chapter 10",[13382,1803]],["Chapter 11",[13140,2906]],["Chapter 12",[13080,3768]],["Chapter 13",[12974,1407]],["Chapter 14",[12932,3258]],["Chapter 15",[13662,4769]],["Chapter 16",[13229,3846]],["Chapter 17",[14077,14937,14647,14477,14104,15351,4400]]]},{"id":"read-the-great-gatsby","title":"The Great Gatsby","author":"F. Scott Fitzgerald","language":"en","note":"","migration":{"oldHash":"7f4e0d1cd94171e86d4afb2e0829ce029879e9ef5dcea39d4ea8ba28ba390b73","shifts":[[0,0],[1615,-1],[1616,-2],[1617,-3],[1618,-4],[1619,-5],[1620,-6],[1621,-7],[1622,-8],[1623,-9],[1624,-2]],"old":[19,155,138,173,178,160,137,420,121,187],"new":[19,155,138,173,178,160,137,420,121,185]},"hash":"01324ad8e2b25171b01dddefca056b19ac68ffd3bcf4fee47a210ba06c033adc","parts":[["Table of Contents",[248]],["I",[13560,835]],["II",[10366]],["III",[13854,479]],["IV",[13457]],["V",[10310]],["VI",[10127]],["VII",[13521,7706]],["VIII",[10635]],["IX",[12334]]]},{"id":"read-the-little-prince","title":"The Little Prince","author":"Antoine de Saint-Exupéry","language":"en","note":"Text only, without illustrations","hash":"1ba9f43acd1cda4d8ab2fe8ec2d27e983a39b30905505b3a5eccc16dc63d9670","parts":[["DEDICATION",[376]],["FIRST CHAPTER",[1108]],["CHAPTER II",[1645]],["CHAPTER III",[1065]],["CHAPTER IV",[1863]],["CHAPTER V",[1752]],["CHAPTER VI",[582]],["CHAPTER VII",[1703]],["CHAPTER VIII",[1751]],["CHAPTER IX",[1115]],["CHAPTER X",[2594]],["CHAPTER XI",[761]],["CHAPTER XII",[462]],["CHAPTER XIII",[1727]],["CHAPTER XIV",[1542]],["CHAPTER XV",[1702]],["CHAPTER XVI",[709]],["CHAPTER XVII",[1264]],["CHAPTER XVIII",[317]],["CHAPTER XIX",[451]],["CHAPTER XX",[625]],["CHAPTER XXI",[2480]],["CHAPTER XXII",[596]],["CHAPTER XXIII",[342]],["CHAPTER XXIV",[1566]],["CHAPTER XXV",[1773]],["CHAPTER XXVI",[3020]],["CHAPTER XXVII",[1134]]]},{"id":"read-the-tale-of-despereaux","title":"The Tale of Despereaux","author":"Kate DiCamillo","language":"en","note":"","hash":"d702d10e61091bc5305d7f62b91245e8ef006c4583b6ac5efdf0545b71d09339","parts":[["Section 1",[10878]],["Section 2",[10406]],["Section 3",[10736]],["Section 4",[10779]],["Section 5",[10571]],["Section 6",[10362]],["Section 7",[7085]]]},{"id":"read-the-wolf-of-wall-street","title":"The Wolf of Wall Street","author":"Jordan Belfort","language":"en","note":"","hash":"3d01ba46920e5f25d8151227171c571069e089db50bdf43b2125bf28359e8850","parts":[["Opening",[11600]],["CHAPTER 1",[6706]],["CHAPTER 2",[12921]],["CHAPTER 3",[8027]],["CHAPTER 4",[4104]],["CHAPTER 5",[13984,513]],["CHAPTER 6",[12465]],["CHAPTER 7",[10707]],["CHAPTER 8",[10648]],["CHAPTER 9",[3370]],["CHAPTER 10",[11958]],["CHAPTER 11",[12006]],["CHAPTER 12",[5367]],["CHAPTER 13",[11495]],["CHAPTER 14",[9726]],["CHAPTER 15",[13467,1553]],["CHAPTER 16",[4143]],["CHAPTER 17",[13328,2071]],["CHAPTER 18",[11300]],["CHAPTER 19",[7517]],["CHAPTER 20",[7930]],["CHAPTER 21",[11152]],["CHAPTER 22",[13332,1162]],["CHAPTER 23",[10518]],["CHAPTER 24",[13544,1934]],["CHAPTER 25",[13580,5216]],["CHAPTER 26",[13631,4545]],["CHAPTER 27",[13238,2140]],["CHAPTER 28",[3574]],["CHAPTER 29",[13432]],["CHAPTER 30",[4262]],["CHAPTER 31",[11127]],["CHAPTER 32",[10955]],["CHAPTER 33",[7264]],["CHAPTER 34",[13206,4689]],["CHAPTER 35",[13458,1116]],["CHAPTER 36",[9604]],["CHAPTER 37",[13313,8986]],["CHAPTER 38",[13235,12851,2522]],["CHAPTER 39",[13276,8364]]]},{"id":"read-theory-of-games-and-economic-behavior","title":"Theory of Games and Economic Behavior","author":"John von Neumann and Oskar Morgenstern","language":"en","note":"Scanned text. Equations, diagrams and tables may not be legible.","hash":"9bec3ce86ecfcf14599e6364ccb7a54136736c75e2e3bf168924e8dc7c397ca2","parts":[["Opening",[11678]],["CHAPTER I",[11990,11984,11764,11504,4093]],["CHAPTER II",[11919,12094,11584,5628]],["CHAPTER III",[11789,10714,12255,13173,12575,12756,3296]],["CHAPTER IV",[11953,12410,13172,8812]],["CHAPTER V",[11644,6547]],["CHAPTER VI",[11776,12519,11963,10671]],["CHAPTER VII",[11902,12156,12196]],["CHAPTER VIII",[7255]],["CHAPTER IX",[12316,12103,12570,12970,12149,4360]],["CHAPTER X",[11766,12318,11448,11426,12401,12681,1085]],["CHAPTER XI",[11683,11680,11514,12025,12558,12273]],["CHAPTER XII",[11681,11780,12471,13753,5249]]]},{"id":"read-trying-leviathan","title":"Trying Leviathan","author":"D. Graham Burnett","language":"en","note":"","hash":"cd203a970b79bcf0bec085b224221f3301c1668228bd71ed8db9d21a322780f3","parts":[["Opening",[3982]],["ONE Introduction",[13168,9747]],["TWO Common Sense",[13263,13627,2348]],["THREE The Philosophical Whale",[13372,13458,13696,13602,4368]],["FOUR Naturalists in the Crow’s Nest",[13667,12639,14165,12475]],["FIVE Men of Affairs",[13411,10822]],["SIX The Jury Steps Out",[13280,14103,12133,13806,12959,12960,13125,14478,6219]]]},{"id":"read-under-the-feet-of-jesus","title":"Under the Feet of Jesus","author":"Helena Maria Viramontes","language":"en","note":"","hash":"508bf26b026c80969801725e782999f18a2d1c11880ae329b2f1f296d49bfc60","parts":[["Opening",[2820]],["One",[13439,11607]],["Two",[13266,10912]],["Three",[13288,7742]],["Four",[12677]],["Five",[12811]]]},{"id":"read-my-life-in-the-bush-of-ghosts","title":"My Life in the Bush of Ghosts","author":"Amos Tutuola","language":"en","note":"","hash":"cd303c71a03ba48d9dc86637ec736a2aa27baec559469e19f81e18066fb58efe","parts":[["Section 1",[10690]],["Section 2",[9105]],["Section 3",[9462]],["Section 4",[10006]],["Section 5",[9533]],["Section 6",[10232]],["Section 7",[9878]],["Section 8",[10378]],["Section 9",[6709]]]},{"id":"read-the-palm-wine-drinkard","title":"The Palm-Wine Drinkard","author":"Amos Tutuola","language":"en","note":"","migration":{"oldHash":"782f53c3690daed503192813517b6d531c21c8b07fa47c4477b51f4e585038b7","shifts":[[0,0],[49,2],[51,-2],[53,0]],"old":[12,18,18,17,17,17,17,14],"new":[12,18,18,17,17,17,17,14]},"hash":"190b02d2eb398a27ac297c54068259ecad4ca8960cf5c109b8d938b633d08a9e","parts":[["Section 1",[11119]],["Section 2",[8392]],["Section 3",[9706]],["Section 4",[9641]],["Section 5",[9407]],["Section 6",[8812]],["Section 7",[9006]],["Section 8",[8672]]]},{"id":"read-harry-potter-and-the-philosophers-stone","title":"Harry Potter and the Philosopher's Stone","author":"J. K. Rowling","language":"en","note":"Harry Potter, book 1.","hash":"c883cc8fbfdc26efb2c9d92ceeeba3016be1468b5e8e9bb4f0a6be19bb6d37ba","parts":[["Section 1",[10981]],["Section 2",[11063]],["Section 3",[11684]],["Section 4",[11676]],["Section 5",[11420]],["Section 6",[11487]],["Section 7",[11588]],["Section 8",[11419]],["Section 9",[11306]],["Section 10",[11390]],["Section 11",[11421]],["Section 12",[11446]],["Section 13",[11400]],["Section 14",[11313]],["Section 15",[11370]],["Section 16",[10860]]],"series":"Harry Potter"},{"id":"read-harry-potter-and-the-chamber-of-secrets","title":"Harry Potter and the Chamber of Secrets","author":"J. K. Rowling","language":"en","note":"Harry Potter, book 2.","hash":"01cc5d41aecbbc99451ebbe6d87e53882225e159aecc77ca905bf3a4eeb899ba","parts":[["Section 1",[11353]],["Section 2",[11788]],["Section 3",[11753]],["Section 4",[11874]],["Section 5",[11696]],["Section 6",[11596]],["Section 7",[11855]],["Section 8",[11497]],["Section 9",[11535]],["Section 10",[11664]],["Section 11",[11561]],["Section 12",[11483]],["Section 13",[11413]],["Section 14",[11384]],["Section 15",[11313]],["Section 16",[11258]],["Section 17",[11182]],["Section 18",[10099]]],"series":"Harry Potter"},{"id":"read-harry-potter-and-the-prisoner-of-azkaban","title":"Harry Potter and the Prisoner of Azkaban","author":"J. K. Rowling","language":"en","note":"Harry Potter, book 3.","hash":"26d275fffc147be0a372f61f2d2c880e3424a4f5b4122f3e1607d6816be7a828","parts":[["Section 1",[11387]],["Section 2",[11504]],["Section 3",[11841]],["Section 4",[11347]],["Section 5",[11126]],["Section 6",[11506]],["Section 7",[11341]],["Section 8",[11504]],["Section 9",[11295]],["Section 10",[11416]],["Section 11",[11401]],["Section 12",[11624]],["Section 13",[11241]],["Section 14",[11392]],["Section 15",[11469]],["Section 16",[11525]],["Section 17",[11572]],["Section 18",[11120]],["Section 19",[11235]],["Section 20",[11196]],["Section 21",[11076]],["Section 22",[10731]],["Section 23",[9042]]],"series":"Harry Potter"},{"id":"read-harry-potter-and-the-goblet-of-fire","title":"Harry Potter and the Goblet of Fire","author":"J. K. Rowling","language":"en","note":"Harry Potter, book 4.","hash":"e163a1b3db6694c9675d08518a85a231c1ca31dc990198278590de318215ec7c","parts":[["Section 1",[11401]],["Section 2",[11135]],["Section 3",[11250]],["Section 4",[11475]],["Section 5",[11671]],["Section 6",[11383]],["Section 7",[11282]],["Section 8",[11035]],["Section 9",[11418]],["Section 10",[11654]],["Section 11",[11530]],["Section 12",[11327]],["Section 13",[11716]],["Section 14",[11314]],["Section 15",[11249]],["Section 16",[11359]],["Section 17",[11385]],["Section 18",[11388]],["Section 19",[11503]],["Section 20",[11267]],["Section 21",[11488]],["Section 22",[11608]],["Section 23",[11735]],["Section 24",[11684]],["Section 25",[11511]],["Section 26",[11150]],["Section 27",[11396]],["Section 28",[11247]],["Section 29",[11295]],["Section 30",[11437]],["Section 31",[11064]],["Section 32",[11328]],["Section 33",[10737]],["Section 34",[11245]],["Section 35",[11137]],["Section 36",[10988]],["Section 37",[10587]],["Section 38",[10749]],["Section 39",[10938]],["Section 40",[11299]],["Section 41",[2755]]],"series":"Harry Potter"},{"id":"read-harry-potter-and-the-order-of-the-phoenix","title":"Harry Potter and the Order of the Phoenix","author":"J. K. Rowling","language":"en","note":"Harry Potter, book 5.","hash":"df6339e9cc832dabcdb0e2f4131654b83193df8f454461da5acaba8d91eab513","parts":[["Section 1",[11488]],["Section 2",[11524]],["Section 3",[11536]],["Section 4",[11557]],["Section 5",[11481]],["Section 6",[11089]],["Section 7",[11661]],["Section 8",[11376]],["Section 9",[11272]],["Section 10",[11433]],["Section 11",[11537]],["Section 12",[11594]],["Section 13",[11443]],["Section 14",[11484]],["Section 15",[11159]],["Section 16",[11489]],["Section 17",[11268]],["Section 18",[11547]],["Section 19",[11541]],["Section 20",[11161]],["Section 21",[11253]],["Section 22",[11417]],["Section 23",[11407]],["Section 24",[11470]],["Section 25",[11679]],["Section 26",[11420]],["Section 27",[11422]],["Section 28",[11553]],["Section 29",[11276]],["Section 30",[11899]],["Section 31",[11460]],["Section 32",[11569]],["Section 33",[11502]],["Section 34",[11376]],["Section 35",[11563]],["Section 36",[11481]],["Section 37",[11230]],["Section 38",[11660]],["Section 39",[11407]],["Section 40",[11395]],["Section 41",[11609]],["Section 42",[11057]],["Section 43",[11569]],["Section 44",[11640]],["Section 45",[11359]],["Section 46",[11267]],["Section 47",[11240]],["Section 48",[11502]],["Section 49",[11077]],["Section 50",[10681]],["Section 51",[11074]],["Section 52",[10940]],["Section 53",[11323]],["Section 54",[11510]],["Section 55",[2856]]],"series":"Harry Potter"},{"id":"read-harry-potter-and-the-half-blood-prince","title":"Harry Potter and the Half-Blood Prince","author":"J. K. Rowling","language":"en","note":"Harry Potter, book 6.","hash":"911fef8d63a5dc6d753a62982addf73ba7a6db442b60e5be8240ecd556b502a9","parts":[["Section 1",[10982]],["Section 2",[11190]],["Section 3",[11378]],["Section 4",[11583]],["Section 5",[11748]],["Section 6",[11740]],["Section 7",[11567]],["Section 8",[11593]],["Section 9",[11506]],["Section 10",[11629]],["Section 11",[11504]],["Section 12",[11506]],["Section 13",[11616]],["Section 14",[11424]],["Section 15",[11268]],["Section 16",[11626]],["Section 17",[11589]],["Section 18",[11562]],["Section 19",[11412]],["Section 20",[11572]],["Section 21",[11373]],["Section 22",[11556]],["Section 23",[11556]],["Section 24",[11500]],["Section 25",[11219]],["Section 26",[11425]],["Section 27",[11505]],["Section 28",[11078]],["Section 29",[11536]],["Section 30",[11528]],["Section 31",[11190]],["Section 32",[10763]],["Section 33",[11147]],["Section 34",[11199]],["Section 35",[11277]],["Section 36",[9928]]],"series":"Harry Potter"},{"id":"read-harry-potter-and-the-deathly-hallows","title":"Harry Potter and the Deathly Hallows","author":"J. K. Rowling","language":"en","note":"Harry Potter, book 7.","hash":"9cb68d119aa5495b2658294f0fe5a6bfe0ca6ba232a25abbfb34094ebb3ec0f6","parts":[["Section 1",[11588]],["Section 2",[11539]],["Section 3",[11700]],["Section 4",[11192]],["Section 5",[11533]],["Section 6",[11541]],["Section 7",[11685]],["Section 8",[11916]],["Section 9",[11615]],["Section 10",[11542]],["Section 11",[11192]],["Section 12",[11533]],["Section 13",[11679]],["Section 14",[11789]],["Section 15",[11386]],["Section 16",[11370]],["Section 17",[11624]],["Section 18",[11206]],["Section 19",[11231]],["Section 20",[11757]],["Section 21",[11384]],["Section 22",[11507]],["Section 23",[11196]],["Section 24",[11261]],["Section 25",[11693]],["Section 26",[11231]],["Section 27",[11244]],["Section 28",[11302]],["Section 29",[11708]],["Section 30",[11071]],["Section 31",[11477]],["Section 32",[11411]],["Section 33",[11296]],["Section 34",[11487]],["Section 35",[11405]],["Section 36",[11208]],["Section 37",[11434]],["Section 38",[11515]],["Section 39",[11187]],["Section 40",[11117]],["Section 41",[11443]],["Section 42",[5697]]],"series":"Harry Potter"},{"id":"read-swanns-way","title":"Swann's Way","author":"Marcel Proust","language":"en","note":"In Search of Lost Time, book 1.","hash":"b1c5ac09001ee8212b29fafcbfbce1190ec34a2977be92cba547fb2baf12f4fc","parts":[["Opening",[12670,2786]],["COMBRAY",[13131,13619,12781,13733,13524,12667,13514,12818,13435,13189,13617,13281,12986,13139,6559]],["SWANN IN LOVE",[13058,13520,13631,12946,13348,13483,12355,12882,13153,11495,13491,13155,13296,13137,12478,4088]],["PLACE-NAMES • THE NAME",[13410,13433,12922,10429]]],"series":"In Search of Lost Time"},{"id":"read-within-a-budding-grove","title":"Within a Budding Grove","author":"Marcel Proust","language":"en","note":"In Search of Lost Time, book 2.","hash":"b2fbb2b5b129857f6d54ec314dab50599376bbca6b4f2aa4a1a66a02b71c59be","parts":[["Section 1",[12709]],["Section 2",[11989]],["Section 3",[11679]],["Section 4",[12083]],["Section 5",[12445]],["Section 6",[11682]],["Section 7",[12014]],["Section 8",[11673]],["Section 9",[11402]],["Section 10",[12118]],["Section 11",[11918]],["Section 12",[11664]],["Section 13",[11445]],["Section 14",[12483]],["Section 15",[11559]],["Section 16",[12053]],["Section 17",[11746]],["Section 18",[10674,3573]],["Section 19",[11674]],["Section 20",[11665]],["Section 21",[11441,3306]],["Section 22",[11963]],["Section 23",[11647]],["Section 24",[11789]],["Section 25",[11256]],["Section 26",[12476]],["Section 27",[12199]],["Section 28",[12118]],["Section 29",[11782]],["Section 30",[11945]],["Section 31",[11645]],["Section 32",[11793]],["Section 33",[11729]],["Section 34",[11637]],["Section 35",[11780]],["Section 36",[9810,5317]],["Section 37",[12490]],["Section 38",[11744]],["Section 39",[11680]],["Section 40",[11702]],["Section 41",[11811]],["Section 42",[12346]],["Section 43",[11457]],["Section 44",[12218]],["Section 45",[13326]],["Section 46",[8533]]],"series":"In Search of Lost Time"},{"id":"read-the-guermantes-way","title":"The Guermantes Way","author":"Marcel Proust","language":"en","note":"In Search of Lost Time, book 3.","hash":"fb54611927be8495ab37c94ef4445fb07d62878facf1683b6cef946b2c334edb","parts":[["Section 1",[12611]],["Section 2",[12161]],["Section 3",[11959]],["Section 4",[12048]],["Section 5",[11710]],["Section 6",[11538]],["Section 7",[11689]],["Section 8",[12027]],["Section 9",[12037]],["Section 10",[11500]],["Section 11",[11814]],["Section 12",[11589]],["Section 13",[11892]],["Section 14",[11486]],["Section 15",[11578]],["Section 16",[11629]],["Section 17",[11637]],["Section 18",[11620]],["Section 19",[12123]],["Section 20",[11591]],["Section 21",[11794]],["Section 22",[12145]],["Section 23",[11444]],["Section 24",[11438]],["Section 25",[12575]],["Section 26",[11970]],["Section 27",[12235]],["Section 28",[11587]],["Section 29",[11910]],["Section 30",[11571]],["Section 31",[11705]],["Section 32",[12164]],["Section 33",[11441]],["Section 34",[11587]],["Section 35",[13512]],["Section 36",[11905]],["Section 37",[11764]],["Section 38",[12081]],["Section 39",[12071]],["Section 40",[11554]],["Section 41",[11379]],["Section 42",[12306]],["Section 43",[11598]],["Section 44",[11868]],["Section 45",[12007]],["Section 46",[12011]],["Section 47",[11858]],["Section 48",[12767]],["Section 49",[11460]],["Section 50",[11486]],["Section 51",[10308]]],"series":"In Search of Lost Time"},{"id":"read-sodom-and-gomorrah","title":"Sodom and Gomorrah","author":"Marcel Proust","language":"en","note":"In Search of Lost Time, book 4.","hash":"08bf04ab69f64c7b8be866df66dd6380d17786ef41a8b15330514a14022d12e7","parts":[["Section 1",[13536]],["Section 2",[12969]],["Section 3",[11555]],["Section 4",[12006]],["Section 5",[11461,2812]],["Section 6",[11808]],["Section 7",[12936]],["Section 8",[11607]],["Section 9",[12252]],["Section 10",[11652]],["Section 11",[11736]],["Section 12",[11705]],["Section 13",[11712]],["Section 14",[12116]],["Section 15",[11234,3276]],["Section 16",[11855]],["Section 17",[11451]],["Section 18",[11596]],["Section 19",[10003,4754]],["Section 20",[13030]],["Section 21",[11440]],["Section 22",[11368]],["Section 23",[11552]],["Section 24",[11622]],["Section 25",[11868]],["Section 26",[11259,5230]],["Section 27",[11773]],["Section 28",[11805]],["Section 29",[12103]],["Section 30",[13213]],["Section 31",[12176]],["Section 32",[11412]],["Section 33",[12506]],["Section 34",[12673]],["Section 35",[11873]],["Section 36",[10672,3646]],["Section 37",[11979]],["Section 38",[11461]],["Section 39",[12678]],["Section 40",[11877]],["Section 41",[12787]],["Section 42",[12011]],["Section 43",[11356]],["Section 44",[11919]],["Section 45",[9568]]],"series":"In Search of Lost Time"},{"id":"read-the-captive-and-the-fugitive","title":"The Captive and The Fugitive","author":"Marcel Proust","language":"en","note":"In Search of Lost Time, book 5.","hash":"b7dccf0989054dcd66b7ca010812d91c7e5d9f0ff3ff74b5d3708910dba8b7e1","parts":[["Section 1",[11771]],["Section 2",[11620]],["Section 3",[11648]],["Section 4",[11563]],["Section 5",[11502]],["Section 6",[11377]],["Section 7",[12015]],["Section 8",[11235]],["Section 9",[11447]],["Section 10",[11859]],["Section 11",[11512]],["Section 12",[11407,3357]],["Section 13",[11993]],["Section 14",[11616]],["Section 15",[11837]],["Section 16",[12828]],["Section 17",[13544]],["Section 18",[11627]],["Section 19",[11461,2883]],["Section 20",[13146]],["Section 21",[11661]],["Section 22",[11461]],["Section 23",[12272]],["Section 24",[11804]],["Section 25",[11742]],["Section 26",[12420]],["Section 27",[12804]],["Section 28",[10906]],["Section 29",[12298]],["Section 30",[11078]],["Section 31",[11963]],["Section 32",[11880]],["Section 33",[12650]],["Section 34",[12073]],["Section 35",[11654]],["Section 36",[11024]],["Section 37",[11177]],["Section 38",[11353]],["Section 39",[11240]],["Section 40",[12566]],["Section 41",[12520]],["Section 42",[11250]],["Section 43",[10950]],["Section 44",[10896]],["Section 45",[11247]],["Section 46",[11126]],["Section 47",[11295]],["Section 48",[11582]],["Section 49",[11402]],["Section 50",[11590]],["Section 51",[11630]],["Section 52",[11276]],["Section 53",[11407]],["Section 54",[11401]],["Section 55",[11232]],["Section 56",[11554]],["Section 57",[12526]],["Section 58",[12289]],["Section 59",[3172]]],"series":"In Search of Lost Time"},{"id":"read-time-regained","title":"Time Regained","author":"Marcel Proust","language":"en","note":"In Search of Lost Time, book 6.","hash":"78ed6c0e62c9c86f42383a23e8012cdf8b17217d8c541f117dc847c86c30059d","parts":[["Section 1",[11715]],["Section 2",[11592]],["Section 3",[11744]],["Section 4",[11483]],["Section 5",[11511]],["Section 6",[12565]],["Section 7",[11762]],["Section 8",[11772]],["Section 9",[11693]],["Section 10",[12166]],["Section 11",[11952]],["Section 12",[11931]],["Section 13",[12152]],["Section 14",[12213]],["Section 15",[11707]],["Section 16",[12193]],["Section 17",[11153]],["Section 18",[11797]],["Section 19",[12450]],["Section 20",[11258]],["Section 21",[11278]],["Section 22",[11272]],["Section 23",[11195]],["Section 24",[11759]],["Section 25",[12987]],["Section 26",[12401]],["Section 27",[11893]],["Section 28",[11974]],["Section 29",[12633]],["Section 30",[11543]],["Section 31",[11366]],["Section 32",[12342]],["Section 33",[11604]],["Section 34",[6290]]],"series":"In Search of Lost Time"},{"id":"read-looking-for-alaska","title":"Looking for Alaska","author":"John Green","language":"en","note":"","hash":"595b0153157a8cad19ffa7eabd2440c67988f73e8087f04eb01ddb83b11c55db","parts":[["Opening",[4665]],["one hundred thirty-six days before",[2373]],["one hundred twenty-eight days before",[11963]],["one hundred twenty-seven days before",[6635]],["one hundred twenty-six days before",[4626]],["one hundred twenty-two days before",[3779]],["one hundred ten days before",[5156]],["one hundred nine days before",[4614]],["one hundred eight days before",[479]],["one hundred one days before",[1842]],["one hundred days before",[2254]],["ninety-nine days before",[1406]],["ninety-eight days before",[2045]],["eighty-nine days before",[1586]],["eighty-seven days before",[4841]],["eighty-four days before",[1919]],["seventy-six days before",[2059]],["sixty-seven days before",[3059]],["fifty-eight days before",[4514]],["fifty-two days before",[2564]],["fifty-one days before",[2157]],["forty-nine days before",[3176]],["forty-seven days before",[3272]],["forty-six days before",[937]],["forty-four days before",[3199]],["eight days before",[1831]],["four days before",[848]],["three days before",[8345]],["two days before",[8702]],["one day before",[1463]],["the last day",[6102]],["the day after",[4825]],["two days after",[3902]],["four days after",[1484]],["six days after",[2162]],["seven days after",[3685]],["eight days after",[2112]],["nine days after",[1868]],["thirteen days after",[3316]],["fourteen days after",[2861]],["twenty days after",[3317]],["twenty-one days after",[2094]],["twenty-seven days after",[5180]],["twenty-eight days after",[1340]],["twenty-nine days after",[3378]],["thirty-seven days after",[709]],["forty-five days after",[1815]],["forty-six days after",[3245]],["fifty-one days after",[1636]],["sixty-two days after",[1793]],["sixty-nine days after",[1150]],["eighty-three days after",[763]],["eighty-four days after",[2167]],["one hundred two days after",[5386]],["one hundred fourteen days after",[1482]],["one hundred eighteen days after",[1885]],["one hundred nineteen days after",[566]],["one hundred twenty-two days after",[1793]],["one hundred thirty-six days after",[7769]]]},{"id":"read-an-abundance-of-katherines","title":"An Abundance of Katherines","author":"John Green","language":"en","note":"","hash":"993e084d977cd7f947754cf094c7927aa0b8206fe9c121d3e31353eae60ba1e0","parts":[["Opening",[1513]],["(one)",[3522]],["(two)",[2906]],["(three)",[7442]],["(four)",[3445]],["(five)",[11250]],["(six)",[5131]],["(seven)",[14081,3545]],["(eight)",[8001]],["(nine)",[13168]],["(ten)",[9460]],["(eleven)",[6568]],["(twelve)",[8449]],["(thirteen)",[11560]],["(fourteen)",[7096]],["(fifteen)",[13264]],["(sixteen)",[6715]],["(seventeen)",[5714]],["(eighteen)",[5578]],["(nineteen)",[13036,5670]],["(acknowledgments)",[3978]]]},{"id":"read-paper-towns","title":"Paper Towns","author":"John Green","language":"en","note":"","hash":"1d8e4038717e16b7ac1ff152a903246ded85814557e6c77056037bdbe742abf4","parts":[["Opening",[6001]],["PART ONE",[13554,12966,13134,4836]],["PART TWO",[13631,13250,13246,13064,13283,13332,13375,3561]],["PART THREE",[13430,13361,12949,3120]]]},{"id":"read-the-fault-in-our-stars","title":"The Fault in Our Stars","author":"John Green","language":"en","note":"","hash":"45c492367215172e353533f3a3c0337c9fdbbff2e274adf118dab87d08f54145","parts":[["Opening",[2303]],["CHAPTER ONE",[10426]],["CHAPTER TWO",[8683]],["CHAPTER THREE",[5714]],["CHAPTER FOUR",[8291]],["CHAPTER FIVE",[13483]],["CHAPTER SIX",[6797]],["CHAPTER SEVEN",[5005]],["CHAPTER EIGHT",[7344]],["CHAPTER NINE",[3455]],["CHAPTER TEN",[9670]],["CHAPTER ELEVEN",[11831]],["CHAPTER TWELVE",[13275,4017]],["CHAPTER THIRTEEN",[4909]],["CHAPTER FOURTEEN",[6108]],["CHAPTER FIFTEEN",[2029]],["CHAPTER SIXTEEN",[2753]],["CHAPTER SEVENTEEN",[1337]],["CHAPTER EIGHTEEN",[2853]],["CHAPTER NINETEEN",[2281]],["CHAPTER TWENTY",[4179]],["CHAPTER TWENTY-ONE",[3401]],["CHAPTER TWENTY-TWO",[6296]],["CHAPTER TWENTY-THREE",[6224]],["CHAPTER TWENTY-FOUR",[4282]],["CHAPTER TWENTY-FIVE",[8331]]]},{"id":"read-palm-sunday","title":"Palm Sunday","author":"Kurt Vonnegut","language":"en","note":"","hash":"329ab99a5a81a55c7569adfd8765c7556c54b0ccedf178d1eb68a5a5a6308b18","parts":[["Section 1",[11988]],["Section 2",[11650]],["Section 3",[11639]],["Section 4",[12005]],["Section 5",[11853]],["Section 6",[11336]],["Section 7",[11550]],["Section 8",[12450]],["Section 9",[11698]],["Section 10",[11741]],["Section 11",[11886]],["Section 12",[11388]],["Section 13",[11681]],["Section 14",[11784]],["Section 15",[12133]],["Section 16",[11764]],["Section 17",[11851]],["Section 18",[9618]]]},{"id":"read-the-hunger-games","title":"The Hunger Games","author":"Suzanne Collins","language":"en","note":"The Hunger Games, book 1.","series":"The Hunger Games","chapterHeadings":true,"migration":{"oldHash":"65a42f13853bac929451cd8f408eb7096f6af55c89e44ae6b609d52ded9c732c","shifts":[[0,0],[1,-1],[2,0],[3,-1],[4,-2],[5,0],[16,-1],[27,-2],[30,-1],[34,-2],[37,-1],[40,-2],[46,-3],[49,-4],[50,-3],[52,-4],[67,-5],[68,-6],[69,-7],[74,-8],[78,-9],[82,-10],[99,-11],[100,-12],[101,-13],[102,-11],[107,-12],[124,-13],[126,-14],[127,-13],[136,-14],[140,-15],[145,-16],[149,-17],[156,-18],[159,-19],[164,-20],[165,-19],[168,-14],[176,-15],[197,-16],[207,-17],[208,-16],[215,-17],[221,-18],[226,-19],[242,-20],[246,-21],[247,-22],[248,-21],[255,-22],[262,-23],[269,-24],[273,-25],[279,-26],[284,-27],[290,-28],[295,-29],[310,-30],[311,-29],[313,-30],[314,-29],[317,-30],[322,-31],[323,-30],[326,-31],[335,-32],[340,-31],[341,-32],[342,-33],[343,-32],[356,-33],[377,-34],[381,-35],[384,-36],[400,-35],[412,-36],[413,-35],[416,-36],[421,-37],[435,-36],[444,-37],[452,-38],[460,-39],[464,-38],[476,-39],[492,-40],[493,-41],[494,-39],[499,-40],[503,-41],[542,-42],[546,-43],[553,-44],[565,-45],[575,-46],[584,-47],[590,-48],[596,-49],[600,-50],[601,-51],[602,-50],[606,-51],[617,-52],[626,-53],[627,-52],[634,-53],[639,-54],[640,-53],[645,-54],[656,-55],[670,-56],[672,-57],[673,-56],[678,-57],[686,-58],[687,-59],[688,-58],[703,-59],[704,-60],[705,-59],[711,-60],[712,-61],[720,-62],[724,-61],[747,-62],[752,-63],[761,-64],[770,-65],[774,-64],[777,-65],[778,-64],[798,-65],[800,-66],[807,-67],[808,-66],[812,-67],[813,-68],[814,-66],[822,-67],[823,-68],[824,-67],[840,-68],[858,-69],[866,-70],[873,-71],[878,-72],[882,-71],[886,-72],[887,-71],[899,-72],[907,-73],[915,-74],[916,-75],[921,-76],[922,-75],[926,-74],[930,-75],[931,-76],[936,-77],[940,-78],[945,-79],[949,-80],[954,-81],[960,-82],[963,-83],[985,-84],[986,-83],[987,-84],[988,-83],[1012,-84],[1018,-85],[1031,-84],[1035,-85],[1046,-86],[1049,-87],[1052,-88],[1054,-87],[1058,-88],[1063,-89],[1069,-90],[1074,-91],[1075,-92],[1080,-93],[1084,-94],[1093,-95],[1104,-96],[1105,-95],[1108,-96],[1123,-97],[1133,-98],[1138,-99],[1142,-100],[1143,-99],[1146,-100],[1148,-101],[1149,-102],[1150,-99],[1152,-100],[1156,-101],[1160,-102],[1184,-103],[1185,-102],[1186,-103],[1225,-102],[1230,-103],[1231,-102],[1234,-103],[1255,-104],[1272,-105],[1283,-106],[1287,-107],[1299,-108],[1303,-109],[1307,-110],[1312,-111],[1315,-112],[1316,-111],[1321,-112],[1325,-113],[1331,-114],[1337,-115],[1342,-116],[1345,-117],[1349,-118],[1356,-119],[1358,-120],[1359,-119],[1364,-120],[1365,-119],[1371,-120],[1378,-119],[1380,-120],[1381,-121],[1382,-122],[1383,-117],[1388,-118],[1389,-116],[1390,-117],[1391,-118],[1392,-116],[1395,-117],[1401,-118],[1409,-119],[1414,-120],[1415,-121],[1424,-122],[1430,-123],[1443,-124],[1444,-125],[1445,-123],[1463,-124],[1469,-125],[1472,-126],[1477,-127],[1485,-128],[1486,-127],[1492,-128],[1506,-129],[1510,-128],[1517,-129],[1527,-130],[1539,-131],[1540,-130],[1541,-129],[1542,-130],[1548,-131],[1549,-130],[1553,-131],[1554,-132],[1564,-133],[1568,-132],[1572,-133],[1588,-132],[1595,-133],[1600,-134],[1607,-135],[1608,-134],[1609,-135],[1618,-136],[1625,-135],[1630,-136],[1639,-135],[1640,-136],[1655,-137],[1662,-138],[1665,-137],[1668,-138],[1677,-139],[1682,-140],[1686,-141],[1690,-142],[1703,-143],[1726,-144],[1727,-143],[1731,-142],[1746,-141],[1753,-142],[1782,-143],[1788,-144],[1789,-143],[1808,-144],[1819,-145],[1820,-146],[1821,-145],[1824,-143],[1827,-144],[1833,-145],[1834,-146],[1835,-145],[1843,-146],[1854,-147],[1860,-148],[1868,-147],[1872,-146],[1877,-147],[1880,-148],[1882,-147],[1896,-148],[1899,-149],[1900,-148],[1901,-149],[1907,-150],[1916,-151],[1927,-152],[1928,-151],[1933,-152],[1955,-153],[1956,-152],[1957,-153],[1959,-152],[1960,-153],[1966,-154],[1970,-155],[1971,-154],[1980,-155],[1982,-154],[1986,-155],[1987,-154],[1997,-155],[2014,-156],[2022,-157],[2025,-155],[2037,-156],[2043,-155],[2048,-156],[2055,-157],[2058,-155],[2059,-156],[2072,-157],[2077,-158],[2082,-159],[2109,-160],[2120,-161],[2134,-162],[2135,-161],[2144,-162],[2145,-161],[2147,-160],[2150,-161],[2159,-162],[2167,-163],[2187,-164],[2193,-165],[2199,-166],[2200,-165],[2207,-164],[2217,-165],[2218,-164],[2220,-165],[2223,-166],[2227,-167],[2233,-168],[2247,-167],[2253,-168],[2263,-169],[2270,-168],[2272,-169],[2276,-168],[2277,-169],[2278,-168],[2305,-169],[2306,-170]],"old":[2,809,631,865],"new":[2,743,574,819]},"hash":"84ff5cc6d27e07c530e9e37fd45748008798b03b7f5b9f2955eea0074292d516","parts":[["Opening",[54]],["PART I",[13680,13624,13773,13693,13601,10721]],["PART II",[13697,13619,13522,13367,13420,1110]],["PART III",[13428,13644,13199,13559,13522,9672]]]},{"id":"read-catching-fire","title":"Catching Fire","author":"Suzanne Collins","language":"en","note":"The Hunger Games, book 2.","series":"The Hunger Games","chapterHeadings":true,"migration":{"oldHash":"24b5ce344f61764f879a8f95588de5b0c85f74e1d1946a53eeebe392df593e3d","shifts":[[0,0],[4,1],[76,2],[142,3],[218,4],[312,5],[384,6],[474,7],[590,8],[683,9],[784,10],[864,11],[937,12],[986,13],[1065,14],[1156,15],[1239,16],[1341,17],[1441,18],[1517,19],[1584,20],[1684,21],[1736,22],[1832,23],[1913,24],[2006,25],[2082,26],[2140,27]],"old":[2,780,733,705],"new":[2,789,742,714]},"hash":"e5cc04e823155405c5c6dc88a308a8e41e5e40e00bc9a4d744d4fe21efe62dc0","parts":[["Opening",[49]],["PART I",[13856,13689,13682,13679,13614,12067]],["PART II",[13451,13399,13754,13782,13485,7041]],["PART III",[13695,13796,13333,13403,13439,7935]]]},{"id":"read-mockingjay","title":"Mockingjay","author":"Suzanne Collins","language":"en","note":"The Hunger Games, book 3.","series":"The Hunger Games","chapterHeadings":true,"migration":{"oldHash":"4ace001b0fd0f98b16021a46354f062df396c8d9f358c825b7df05f6d3ee0795","shifts":[[0,0],[1,-1],[2,0],[3,2],[6,3],[7,4],[8,5],[10,6],[11,7],[12,8],[17,7],[18,8],[20,9],[21,10],[26,12],[27,11],[28,13],[30,14],[32,17],[33,20],[35,23],[36,24],[38,23],[42,24],[43,26],[44,27],[46,26],[48,30],[49,32],[50,33],[51,34],[52,37],[53,40],[54,41],[55,43],[56,47],[57,50],[58,53],[59,54],[60,57],[62,58],[63,62],[64,67],[65,70],[66,71],[67,72],[68,75],[71,79],[72,82],[73,86],[74,87],[76,89],[77,91],[78,93],[79,94],[80,98],[81,97],[82,98],[84,101],[85,104],[86,105],[87,107],[88,109],[89,111],[90,112],[91,115],[92,118],[93,121],[94,122],[95,125],[96,129],[97,133],[98,136],[99,138],[100,140],[101,142],[102,144],[103,145],[104,147],[105,151],[106,152],[107,155],[108,159],[109,162],[111,166],[112,169],[113,171],[114,175],[115,178],[116,179],[117,180],[118,184],[119,186],[120,189],[121,190],[124,191],[125,192],[126,194],[127,197],[128,198],[129,201],[132,203],[133,206],[134,208],[136,210],[140,209],[141,210],[143,212],[144,215],[145,216],[146,220],[147,221],[148,223],[149,226],[150,227],[151,228],[152,232],[153,235],[154,236],[155,237],[157,238],[158,240],[159,245],[160,247],[161,249],[165,250],[167,252],[168,254],[169,255],[170,256],[172,258],[173,260],[174,264],[175,267],[176,271],[177,272],[178,276],[179,279],[180,282],[182,283],[183,286],[184,289],[185,291],[186,295],[187,296],[188,298],[189,300],[190,301],[193,302],[194,306],[195,307],[196,310],[199,312],[200,313],[201,317],[202,321],[203,323],[205,324],[206,326],[207,329],[210,330],[211,332],[212,336],[213,339],[214,341],[216,346],[217,348],[218,347],[219,351],[220,354],[221,355],[222,359],[223,361],[224,363],[225,365],[226,368],[227,371],[229,374],[232,375],[233,377],[234,376],[235,377],[236,381],[238,382],[241,384],[242,385],[245,384],[246,387],[247,388],[248,390],[249,391],[250,394],[251,395],[253,398],[254,400],[256,401],[257,403],[258,407],[259,408],[261,409],[262,410],[263,412],[264,415],[265,417],[266,418],[267,420],[270,423],[271,426],[272,429],[274,431],[276,434],[277,437],[281,436],[285,442],[286,455],[287,461],[288,460],[290,459],[293,460],[294,463],[296,464],[297,465],[298,466],[299,468],[300,469],[301,471],[302,472],[303,475],[304,477],[305,480],[306,481],[307,483],[310,484],[311,485],[312,487],[314,491],[315,492],[316,494],[317,493],[320,494],[321,495],[322,498],[323,500],[324,501],[326,503],[327,505],[328,506],[329,509],[330,510],[331,511],[332,515],[334,516],[335,515],[336,517],[337,519],[338,520],[340,523],[341,524],[342,525],[343,528],[344,529],[346,535],[348,536],[349,535],[351,536],[353,538],[354,540],[355,541],[356,543],[357,545],[358,547],[359,548],[361,549],[362,550],[364,552],[365,554],[366,557],[367,559],[370,564],[371,568],[372,569],[373,573],[374,577],[375,578],[376,582],[377,586],[378,589],[379,594],[380,596],[381,598],[382,599],[383,602],[384,603],[385,607],[386,606],[387,608],[388,610],[389,611],[390,612],[392,611],[393,612],[394,614],[395,617],[396,616],[397,617],[398,620],[399,621],[400,624],[401,625],[402,627],[403,630],[405,632],[406,633],[407,634],[409,635],[411,636],[412,637],[413,640],[414,643],[415,645],[416,646],[418,647],[420,649],[422,651],[423,653],[425,656],[427,657],[428,661],[429,665],[430,666],[431,668],[432,673],[433,676],[434,679],[435,686],[436,690],[437,693],[438,696],[440,695],[443,696],[447,698],[448,702],[450,708],[451,710],[452,711],[454,713],[455,717],[456,719],[458,723],[459,722],[462,723],[463,726],[464,728],[465,732],[466,735],[468,737],[469,739],[470,743],[471,744],[472,745],[474,746],[475,745],[477,749],[479,753],[481,756],[482,758],[483,760],[485,763],[486,764],[487,767],[488,769],[490,770],[491,771],[492,773],[493,774],[494,776],[495,777],[496,780],[497,784],[499,785],[500,786],[501,787],[502,788],[503,792],[504,796],[505,798],[506,802],[507,806],[508,808],[510,810],[511,811],[512,812],[513,813],[514,814],[515,813],[516,814],[517,813],[518,814],[521,815],[522,818],[523,821],[525,822],[526,824],[527,826],[528,830],[529,834],[530,839],[531,843],[532,846],[533,849],[534,852],[535,854],[536,857],[537,860],[539,865],[540,867],[542,870],[543,869],[544,870],[545,871],[546,875],[547,877],[548,879],[549,880],[552,883],[553,886],[554,889],[555,891],[556,894],[557,896],[558,900],[559,903],[560,905],[561,907],[562,910],[563,909],[564,910],[566,912],[567,911],[568,912],[569,911],[570,910],[572,911],[575,913],[576,916],[578,919],[579,922],[580,924],[581,926],[582,928],[583,929],[584,933],[585,938],[587,939],[589,942],[590,943],[591,944],[592,948],[596,949],[599,951],[600,950],[601,952],[602,954],[603,955],[604,959],[605,964],[606,967],[607,970],[608,975],[609,977],[610,979],[611,982],[612,984],[615,985],[616,986],[617,991],[618,995],[619,997],[620,1001],[621,1000],[625,1002],[628,1003],[630,1005],[631,1007],[632,1006],[633,1005],[634,1072],[635,1073],[636,1075],[637,1081],[638,1083],[639,1090],[640,1091],[641,1092],[642,1093],[643,1097],[644,1099],[648,1100],[649,1101],[651,1103],[652,1106],[653,1108],[654,1111],[655,1114],[656,1118],[658,1119],[659,1121],[660,1122],[663,1123],[664,1122],[665,1123],[667,1127],[668,1129],[669,1131],[670,1133],[672,1135],[673,1138],[674,1139],[676,1142],[677,1147],[678,1149],[680,1150],[681,1151],[682,1153],[684,1155],[685,1156],[686,1159],[688,1160],[690,1161],[691,1163],[692,1165],[693,1168],[694,1171],[696,1175],[698,1177],[699,1180],[700,1181],[701,1182],[704,1183],[705,1185],[706,1187],[708,1188],[709,1187],[711,1188],[712,1191],[713,1192],[714,1193],[717,1195],[718,1198],[719,1201],[720,1204],[721,1206],[722,1207],[723,1210],[724,1213],[725,1214],[727,1216],[728,1220],[729,1225],[730,1227],[731,1229],[734,1230],[736,1231],[737,1230],[741,1231],[742,1232],[743,1235],[744,1239],[745,1244],[746,1248],[748,1249],[749,1250],[750,1253],[751,1254],[752,1255],[753,1257],[755,1259],[756,1260],[757,1262],[759,1261],[760,1262],[763,1263],[765,1264],[769,1263],[770,1264],[773,1266],[774,1267],[775,1268],[776,1270],[778,1271],[779,1273],[780,1272],[781,1273],[784,1274],[787,1275],[788,1277],[789,1278],[790,1280],[791,1281],[793,1283],[795,1284],[796,1285],[797,1288],[801,1287],[802,1289],[803,1290],[805,1291],[806,1294],[807,1295],[808,1294],[809,1295],[810,1294],[812,1297],[813,1299],[815,1298],[816,1301],[817,1303],[818,1304],[819,1306],[820,1309],[822,1310],[823,1315],[824,1320],[825,1321],[826,1326],[827,1328],[829,1331],[831,1332],[833,1333],[834,1334],[835,1335],[839,1334],[841,1335],[842,1336],[843,1335],[844,1336],[845,1339],[846,1341],[847,1342],[848,1344],[850,1346],[853,1348],[854,1349],[856,1351],[857,1353],[858,1356],[859,1355],[861,1356],[862,1355],[864,1356],[867,1359],[869,1364],[870,1368],[871,1371],[872,1370],[873,1369],[874,1368]],"old":[2,309,290,274],"new":[2,794,757,690]},"hash":"84bd9de0749b7fc0133a9c7b5437c7290df71225dfed74e16c796197a06c6d8a","parts":[["Opening",[46]],["PART I",[14041,13833,13899,13818,13326,13628,331]],["PART II",[13887,13771,13645,13625,13269,8997]],["PART III",[13716,13807,13897,13737,13805,11782]]]},{"id":"read-the-name-of-the-wind","title":"The Name of the Wind","author":"Patrick Rothfuss","language":"en","note":"The Kingkiller Chronicle, book 1.","hash":"9638af379d378f9146da33d03c42d1c22794c12b7df402a2eb2f8a58167dd062","parts":[["Opening",[2821]],["CHAPTER ONE: A Place for Demons",[13122,862]],["CHAPTER TWO: A Beautiful Day",[3446]],["CHAPTER THREE: Wood and Word",[10380]],["CHAPTER FOUR: Halfway to Newarre",[4557]],["CHAPTER FIVE: Notes",[2795]],["CHAPTER SIX: The Price of Remembering",[6646]],["CHAPTER SEVEN: Of Beginnings and the Names of Things",[4919]],["CHAPTER EIGHT: Thieves, Heretics, and Whores",[10112]],["CHAPTER NINE: Riding in the Wagon with Ben",[5034]],["CHAPTER TEN: Alar and Several Stones",[2596]],["CHAPTER ELEVEN: The Binding of Iron",[6137]],["CHAPTER TWELVE: Puzzle Pieces Fitting",[9264]],["CHAPTER THIRTEEN: Interlude—Flesh with Blood Beneath",[5472]],["CHAPTER FOURTEEN: The Name of the Wind",[8282]],["CHAPTER FIFTEEN: Distractions and Farewells",[5012]],["CHAPTER SIXTEEN: Hope",[8080]],["CHAPTER SEVENTEEN: Interlude—Autumn",[2110]],["CHAPTER EIGHTEEN: Roads to Safe Places",[3894]],["CHAPTER NINETEEN: Fingers and Strings",[3910]],["CHAPTER TWENTY: Bloody Hands Into Stinging Fists",[7567]],["CHAPTER TWENTY-ONE: Basement, Bread and Bucket",[4150]],["CHAPTER TWENTY-TWO: A Time for Demons",[9927]],["CHAPTER TWENTY-THREE: The Burning Wheel",[11395]],["CHAPTER TWENTY-FOUR: Shadows Themselves",[1706]],["CHAPTER TWENTY-FIVE: Interlude—Eager for Reasons",[1994]],["CHAPTER TWENTY-SIX: Lanre Turned",[12735]],["CHAPTER TWENTY-SEVEN: His Eyes Unveiled",[2537]],["CHAPTER TWENTY-EIGHT: Tehlu’s Watchful Eye",[5166]],["CHAPTER TWENTY-NINE: The Doors of My Mind",[2007]],["CHAPTER THIRTY: The Broken Binding",[2399]],["CHAPTER THIRTY-ONE: The Nature of Nobility",[5698]],["CHAPTER THIRTY-TWO: Coppers, Cobblers and Crowds",[7016]],["CHAPTER THIRTY-THREE: A Sea of Stars",[4393]],["CHAPTER THIRTY-FOUR: Yetto Learn",[3562]],["CHAPTER THIRTY-FIVE: A Parting of Ways",[2636]],["CHAPTER THIRTY-SIX: Less Talents",[11685]],["CHAPTER THIRTY-SEVEN: Bright-Eyed",[9476]],["CHAPTER THIRTY-EIGHT: Sympathy in the Mains",[7910]],["CHAPTER THIRTY-NINE: Enough Rope",[4814]],["CHAPTER FORTY: On the Horns",[9716]],["CHAPTER FORTY-ONE: Friend’s Blood",[5095]],["CHAPTER FORTY-TWO: Bloodless",[5261]],["CHAPTER FORTY-THREE: The Flickering Way",[12100]],["CHAPTER FORTY-FOUR: The Burning Glass",[6804]],["CHAPTER FORTY-FIVE: Interlude—Some Tavern Tale",[1808]],["CHAPTER FORTY-SIX: The Ever-Changing Wind",[10251]],["CHAPTER FORTY-SEVEN: Barbs",[2538]],["CHAPTER FORTY-EIGHT: Interlude—A Silence of a Different Kind",[2483]],["CHAPTER FORTY-NINE: The Nature of Wild Things",[2597]],["CHAPTER FIFTY: Negotiations",[8672]],["CHAPTER FIFTY-ONE: Tar and Tin",[4132]],["CHAPTER FIFTY-TWO: Burning",[10332]],["CHAPTER FIFTY-THREE: Slow Circles",[5411]],["CHAPTER FIFTY-FOUR: A Place to Burn",[13090]],["CHAPTER FIFTY-FIVE: Flame and Thunder",[643]],["CHAPTER FIFTY-SIX: Patrons, Maids and Metheglin",[9275]],["CHAPTER FIFTY-SEVEN: Interlude—The Parts that Form Us",[3496]],["CHAPTER FIFTY-EIGHT: Names for Beginning",[8677]],["CHAPTER FIFTY-NINE: All This Knowing",[771]],["CHAPTER SIXTY: Fortune",[11512]],["CHAPTER SIXTY-ONE: Jackass, Jackass",[9723]],["CHAPTER SIXTY-TWO: Leaves",[9166]],["CHAPTER SIXTY-THREE: Walking and Talking",[3298]],["CHAPTER SIXTY-FOUR: Nine in the Fire",[5897]],["CHAPTER SIXTY-FIVE: Spark",[7261]],["CHAPTER SIXTY-SIX: Volatile",[7467]],["CHAPTER SIXTY-SEVEN: A Matter of Hands",[4952]],["CHAPTER SIXTY-EIGHT: The Ever-Changing Wind",[9601]],["CHAPTER SIXTY-NINE: Wind or Women’s Fancy",[13609,218]],["CHAPTER SEVENTY: Signs",[8645]],["CHAPTER SEVENTY-ONE: Strange Attraction",[13399,665]],["CHAPTER SEVENTY-TWO: Borrorill",[13064,5170]],["CHAPTER SEVENTY-THREE: Pegs",[11347]],["CHAPTER SEVENTY-FOUR: Waystone",[6325]],["CHAPTER SEVENTY-FIVE: Interlude—Obedience",[800]],["CHAPTER SEVENTY-SIX: The Mating Habits of the Common Draccus",[2845]],["CHAPTER SEVENTY-SEVEN: Bluffs",[13016,3434]],["CHAPTER SEVENTY-EIGHT: Poison",[4023]],["CHAPTER SEVENTY-NINE: Sweet Talk",[7568]],["CHAPTER EIGHTY: Touching Iron",[7895]],["CHAPTER EIGHTY-ONE: Pride",[595]],["CHAPTER EIGHTY-TWO: Ash and Elm…",[8978]],["CHAPTER EIGHTY-THREE: Return",[1664]],["CHAPTER EIGHTY-FOUR: A Sudden Storm",[7286]],["CHAPTER EIGHTY-FIVE: Hands Against Me",[4030]],["CHAPTER EIGHTY-SIX: The Fire Itself",[4597]],["CHAPTER EIGHTY-SEVEN: Winter",[4518]],["CHAPTER EIGHTY-EIGHT: Interlude—Looking",[12740,3884]],["CHAPTER EIGHTY-NINE: A Pleasant Afternoon",[643]],["CHAPTER NINETY: Half-Built Houses",[7396]],["CHAPTER NINETY-ONE: Worthy of Pursuit",[3644]],["CHAPTER NINETY-TWO: The Music that Plays",[8505]]],"series":"The Kingkiller Chronicle"},{"id":"read-the-wise-mans-fear","title":"The Wise Man's Fear","author":"Patrick Rothfuss","language":"en","note":"The Kingkiller Chronicle, book 2.","hash":"ebd73172af9b1d8ea5c75bd4e0cb0ab82abf570f23e0385f88830778c57fa936","parts":[["Opening",[3756]],["CHAPTER ONE: Apple and Elderberry",[7854]],["CHAPTER TWO: Holly",[11974]],["CHAPTER THREE: Luck",[5237]],["CHAPTER FOUR: Tar and Tin",[5281]],["CHAPTER FIVE: The Eolian",[13602,2324]],["CHAPTER SIX: Love",[11660]],["CHAPTER SEVEN: Admissions",[12553]],["CHAPTER EIGHT: Questions",[7260]],["CHAPTER NINE: A Civil Tongue",[5102]],["CHAPTER TEN: Being Treasured",[11531]],["CHAPTER ELEVEN: Haven",[9697]],["CHAPTER TWELVE: The Sleeping Mind",[6558]],["CHAPTER THIRTEEN: The Hunt",[6044]],["CHAPTER FOURTEEN: The Hidden City",[3913]],["CHAPTER FIFTEEN: Interesting Fact",[4887]],["CHAPTER SIXTEEN: Unspoken Fear",[1799]],["CHAPTER SEVENTEEN: Interlude—Parts",[4166]],["CHAPTER EIGHTEEN: Wine and Blood",[10116]],["CHAPTER NINETEEN: Gentlemen and Thieves",[6235]],["CHAPTER TWENTY: The Fickle Wind",[8427]],["CHAPTER TWENTY-ONE: Piecework",[8112]],["CHAPTER TWENTY-TWO: Slipping",[8219]],["CHAPTER TWENTY-THREE: Principles",[10275]],["CHAPTER TWENTY-FOUR: Clinks",[2742]],["CHAPTER TWENTY- FIVE: Wrongful Apprehension",[11886]],["CHAPTER TWENTY-SIX: Trust",[7245]],["CHAPTER TWENTY-SEVEN: Pressure",[3941]],["CHAPTER TWENTY-EIGHT: Kindling",[3902]],["CHAPTER TWENTY-NINE: Stolen",[1180]],["CHAPTER THIRTY: More Than Salt",[10362]],["CHAPTER THIRTY-ONE: The Crucible",[2393]],["CHAPTER THIRTY-TWO: Blood and Ash",[5608]],["CHAPTER THIRTY-THREE: Fire",[13374]],["CHAPTER THIRTY-FOUR: Baubles",[1982]],["CHAPTER THIRTY-FIVE: Secrets",[5919]],["CHAPTER THIRTY-SIX: All This Knowing",[6423]],["CHAPTER THIRTY-SEVEN: A Piece of Fire",[7660]],["CHAPTER THIRTY-EIGHT: Kernels of Truth",[3370]],["CHAPTER THIRTY-NINE: Contradictions",[4245]],["CHAPTER FORTY: Puppet",[6870]],["CHAPTER FORTY-ONE: The Greater Good",[4941]],["CHAPTER FORTY-TWO: Penance",[5717]],["CHAPTER FORTY-THREE: Without Word or Warning",[5125]],["CHAPTER FORTY-FOUR: The Catch",[7596]],["CHAPTER FORTY-FIVE: Consortation",[3603]],["CHAPTER FORTY-SIX: Interlude—A Bit of Fiddle",[4839]],["CHAPTER FORTY-SEVEN: Interlude—The Hempen Verse",[5553]],["CHAPTER FORTY-EIGHT: A Significant Absence",[4322]],["CHAPTER FORTY- NINE: The Ignorant Edema",[6659]],["CHAPTER FIFTY: Chasing the Wind",[9271]],["CHAPTER FIFTY-ONE: All Wise Men Fear",[2192]],["CHAPTER FIFTY-TWO: A Brief Journey",[1045]],["CHAPTER FIFTY-THREE: The Sheer",[4713]],["CHAPTER FIFTY-FOUR: The Messenger",[4220]],["CHAPTER FIFTY-FIVE: Grace",[3935]],["CHAPTER FIFTY-SIX: Power",[4901]],["CHAPTER FIFTY-SEVEN: A Handful of Iron",[7605]],["CHAPTER FIFTY-EIGHT: Courting",[4866]],["CHAPTER FIFTY-NINE: Purpose",[4380]],["CHAPTER SIXTY: Wisdom’s Tool",[9730]],["CHAPTER SIXTY-ONE: Deadnettle",[4456]],["CHAPTER SIXTY-TWO: Crisis",[8683]],["CHAPTER SIXTY-THREE: The Gilded Cage",[4133]],["CHAPTER SIXTY-FOUR: Flight",[13331,866]],["CHAPTER SIXTY-FIVE: A Beautiful Game",[3587]],["CHAPTER SIXTY-SIX: Within Easy Reach",[3440]],["CHAPTER SIXTY-SEVEN: Telling Faces",[5980]],["CHAPTER SIXTY-EIGHT: The Cost of a Loaf",[5936]],["CHAPTER SIXTY-NINE: Such Madness",[3627]],["CHAPTER SEVENTY: Clinging",[6927]],["CHAPTER SEVENTY-ONE: Interlude—The Thrice-locked Chest",[4892]],["CHAPTER SEVENTY-TWO: Horses",[7910]],["CHAPTER SEVENTY-THREE: Blood and Ink",[11066]],["CHAPTER SEVENTY-FOUR: Rumors",[6334]],["CHAPTER SEVENTY-FIVE: The Players",[6499]],["CHAPTER SEVENTY-SIX: Tinder",[3295]],["CHAPTER SEVENTY-SEVEN: Pennysworth",[6932]],["CHAPTER SEVENTY-EIGHT: Another Road, Another Forest",[10591]],["CHAPTER SEVENTY-NINE: Signs",[5130]],["CHAPTER EIGHTY: Tone",[3070]],["CHAPTER EIGHTY-ONE: The Jealous Moon",[4077]],["CHAPTER EIGHTY-TWO: Barbarians",[5972]],["CHAPTER EIGHTY-THREE: Lack of Sight",[6335]],["CHAPTER EIGHTY-FOUR: The Edge of the Map",[3444]],["CHAPTER EIGHTY-FIVE: Interlude—Fences",[5018]],["CHAPTER EIGHTY-SIX: The Broken Road",[5135]],["CHAPTER EIGHTY-SEVEN: The Lethani",[13036,385]],["CHAPTER EIGHTY-EIGHT: Listening",[7233]],["CHAPTER EIGHTY-NINE: Losing the Light",[5002]],["CHAPTER NINETY: To Sing a Song About",[7062]],["CHAPTER NINETY-ONE: Flame, Thunder, Broken Tree",[8480]],["CHAPTER NINETY-TWO: Taborlin the Great",[425]],["CHAPTER NINETY-THREE: Mercenaries All",[7924]],["CHAPTER NINETY-FOUR: Over Rock and Root",[2377]],["CHAPTER NINETY-FIVE: Chased",[2718]],["CHAPTER NINETY-SIX: The Fire Itself",[6262]],["CHAPTER NINETY-SEVEN: Blood and Bitter Rue",[4836]],["CHAPTER NINETY-EIGHT: The Lay of Felurian",[5912]],["CHAPTER NINETY-NINE: Magic of a Different Kind",[6286]],["CHAPTER ONE HUNDRED: Shaed",[8251]],["CHAPTER ONE HUNDRED ONE: Close Enough to Touch",[2318]],["CHAPTER ONE HUNDRED TWO: The Ever-Moving Moon",[6431]],["CHAPTER ONE HUNDRED THREE: Close Enough to Touch",[1558]],["CHAPTER ONE HUNDRED FOUR: The Cthaeh",[9195]],["CHAPTER ONE HUNDRED FIVE: Interlude—A Certain Sweetness",[5321]],["CHAPTER ONE HUNDRED SIX: Returning",[3794]],["CHAPTER ONE HUNDRED SEVEN: Fire",[8264]],["CHAPTER ONE HUNDRED EIGHT: Quick",[6281]],["CHAPTER ONE HUNDRED NINE: Barbarians and Madmen",[6199]],["CHAPTER ONE HUNDRED TEN: Beauty and Branch",[7004]],["CHAPTER ONE HUNDRED ELEVEN: A Liar and a Thief",[4628]],["CHAPTER ONE HUNDRED TWELVE: The Hammer",[6271]],["CHAPTER ONE HUNDRED THIRTEEN: Barbarian Tongue",[11079]],["CHAPTER ONE HUNDRED FOURTEEN: His Sharp and Single Arrow",[10236]],["CHAPTER ONE HUNDRED FIFTEEN: Storm and Stone",[10464]],["CHAPTER ONE HUNDRED SIXTEEN: Height",[3934]],["CHAPTER ONE HUNDRED SEVENTEEN: Barbarian Cunning",[8690]],["CHAPTER ONE HUNDRED EIGHTEEN: Purpose",[3319]],["CHAPTER ONE HUNDRED NINETEEN: Hands",[5202]],["CHAPTER ONE HUNDRED TWENTY: Kindness",[6052]],["CHAPTER ONE HUNDRED TWENTY-ONE: When Words Fail",[1700]],["CHAPTER ONE HUNDRED TWENTY-TWO: Leaving",[3269]],["CHAPTER ONE HUNDRED TWENTY-THREE: The Spinning Leaf",[6584]],["CHAPTER ONE HUNDRED TWENTY-FOUR: Of Names",[7673]],["CHAPTER ONE HUNDRED TWENTY-FIVE: Caesura",[5772]],["CHAPTER ONE HUNDRED TWENTY-SIX: The First Stone",[6558]],["CHAPTER ONE HUNDRED TWENTY-SEVEN: Anger",[8562]],["CHAPTER ONE HUNDRED TWENTY-EIGHT: Names",[4792]],["CHAPTER ONE HUNDRED TWENTY-NINE: Interlude—Din of Whispering",[2864]],["CHAPTER ONE HUNDRED THIRTY: Wine and Water",[8562]],["CHAPTER ONE HUNDRED THIRTY-ONE: Black by Moonlight",[4250]],["CHAPTER ONE HUNDRED THIRTY-TWO: The Broken Circle",[4248]],["CHAPTER ONE HUNDRED THIRTY-THREE: Dreams",[4028]],["CHAPTER ONE HUNDRED THIRTY-FOUR: The Road to Levinshir",[4084]],["CHAPTER ONE HUNDRED THIRTY-FIVE: Homecoming",[11992]],["CHAPTER ONE HUNDRED THIRTY-SIX: Interlude—Close to Forgetting",[11559]],["CHAPTER ONE HUNDRED THIRTY-SEVEN: Questions",[8919]],["CHAPTER ONE HUNDRED THIRTY-EIGHT: Notes",[3139]],["CHAPTER ONE HUNDRED THIRTY-NINE: Lockless",[8927]],["CHAPTER ONE HUNDRED FORTY: Just Rewards",[7489]],["CHAPTER ONE HUNDRED FORTY-ONE: A Journey to Return",[691]],["CHAPTER ONE HUNDRED FORTY-TWO: Home",[5294]],["CHAPTER ONE HUNDRED FORTY-THREE: Bloodless",[5105]],["CHAPTER ONE HUNDRED FORTY-FOUR: Sword and Shaed",[4412]],["CHAPTER ONE HUNDRED FORTY-FIVE: Stories",[3602]],["CHAPTER ONE HUNDRED FORTY-SIX: Failures",[6892]],["CHAPTER ONE HUNDRED FORTY-SEVEN: Debts",[8714]],["CHAPTER ONE HUNDRED FORTY-EIGHT: The Stories of Stones",[8255]],["CHAPTER ONE HUNDRED FORTY-NINE: Tangled",[5308]],["CHAPTER ONE HUNDRED FIFTY: Folly",[2245]],["CHAPTER ONE HUNDRED FIFTY-ONE: Locks",[7248]],["CHAPTER ONE HUNDRED FIFTY-TWO: Elderberry",[3101]]],"series":"The Kingkiller Chronicle"},{"id":"read-the-fairy-tale-detectives","title":"The Fairy-Tale Detectives","author":"Michael Buckley","language":"en","note":"The Sisters Grimm, book 1.","hash":"e8f8116a581f62db1d981a18568d6f46b8fde2563f63c8a22ed7048071ebd804","parts":[["Opening",[1062]],["Chapter 1",[12875]],["Chapter 2",[13041,3800]],["Chapter 3",[10761]],["Chapter 4",[7444]],["Chapter 5",[8385]],["Chapter 6",[10544]],["Chapter 7",[12373]],["Chapter 8",[13126,4979]],["Chapter 9",[10193]],["Chapter 10",[13328,488]],["Chapter 11",[9019]]],"series":"The Sisters Grimm"},{"id":"read-the-unusual-suspects","title":"The Unusual Suspects","author":"Michael Buckley","language":"en","note":"The Sisters Grimm, book 2.","hash":"0376e9f7f13dd0d969d98ee89bbe4a6561319ff8625e9eb77607eafd6e65740e","parts":[["Section 1",[12192]],["Section 2",[11482]],["Section 3",[11185]],["Section 4",[11183]],["Section 5",[11155]],["Section 6",[11341]],["Section 7",[11363]],["Section 8",[11222]],["Section 9",[11402]],["Section 10",[11133]],["Section 11",[11381]],["Section 12",[11038]],["Section 13",[5833]]],"series":"The Sisters Grimm"},{"id":"read-the-problem-child","title":"The Problem Child","author":"Michael Buckley","language":"en","note":"The Sisters Grimm, book 3.","hash":"d33ebb5f95bcdcac3db843e2ae3c04d4cbe202a7074a5e195bd44415b1af7a0c","parts":[["Opening",[1461]],["Chapter 1",[8775]],["Chapter 2",[10749]],["Chapter 3",[8410]],["Chapter 4",[13571,1494]],["Chapter 5",[13603,1884]],["Chapter 6",[13587,1736]],["Chapter 7",[12866,620]],["Chapter 8",[12955]],["Chapter 9",[12269]],["Chapter 10",[7834]],["Chapter 11",[11781]]],"series":"The Sisters Grimm"},{"id":"read-once-upon-a-crime","title":"Once Upon a Crime","author":"Michael Buckley","language":"en","note":"The Sisters Grimm, book 4.","hash":"514bce4caeddc3f39b382fa1519eb8b3a340c038da7c4a6ba3f36f1066743c03","parts":[["Opening",[93]],["Chapter 1",[10587]],["Chapter 2",[13149]],["Chapter 3",[5479]],["Chapter 4",[13432,2394]],["Chapter 5",[13881,2795]],["Chapter 6",[13284,2199]],["Chapter 7",[13533,1404]],["Chapter 8",[13493,915]],["Chapter 9",[13342,1773]],["Chapter 10",[9749]]],"series":"The Sisters Grimm"},{"id":"read-magic-and-other-misdemeanors","title":"Magic and Other Misdemeanors","author":"Michael Buckley","language":"en","note":"The Sisters Grimm, book 5.","hash":"f72833f049d548d044ab4c85443dc0c09ac4c53813a91c4c2949603b318478c2","parts":[["Opening",[1020]],["Chapter 1",[12739]],["Chapter 2",[11898]],["Chapter 3",[13794,704]],["Chapter 4",[13535,414]],["Chapter 5",[8310]],["Chapter 6",[13295,1870]],["Chapter 7",[13119,1831]],["Chapter 8",[12446]],["Chapter 9",[9704]],["Chapter 10",[13116,7168]]],"series":"The Sisters Grimm"},{"id":"read-tales-from-the-hood","title":"Tales from the Hood","author":"Michael Buckley","language":"en","note":"The Sisters Grimm, book 6.","hash":"cdaa394b9a21afce7abd8ed202fc5bd655a1624e5ac855ffcf38d5c018ec355e","parts":[["Section 1",[12262]],["Section 2",[11574]],["Section 3",[11523]],["Section 4",[11541]],["Section 5",[11249]],["Section 6",[11229]],["Section 7",[11229]],["Section 8",[11279]],["Section 9",[11521]],["Section 10",[11025]],["Section 11",[11109]],["Section 12",[10784]]],"series":"The Sisters Grimm"},{"id":"read-the-everafter-war","title":"The Everafter War","author":"Michael Buckley","language":"en","note":"The Sisters Grimm, book 7.","hash":"4c1ec02eb964fe2146c3db2adf633a24940f6dc3b7d82d3345e81bf20c5f234c","parts":[["Section 1",[12044]],["Section 2",[11373]],["Section 3",[11449]],["Section 4",[11588]],["Section 5",[11645]],["Section 6",[11303]],["Section 7",[11294]],["Section 8",[11520]],["Section 9",[11603]],["Section 10",[11294]],["Section 11",[11306]],["Section 12",[11276]],["Section 13",[10666]]],"series":"The Sisters Grimm"},{"id":"read-the-inside-story","title":"The Inside Story","author":"Michael Buckley","language":"en","note":"The Sisters Grimm, book 8.","hash":"eea7ff8db7ae145a7b58f658b1c7cd679df919f80a182ee38e00a93042fe7117","parts":[["Opening",[2839]],["Chapter 1",[13065,5060]],["Chapter 2",[13030,1054]],["Chapter 3",[9214]],["Chapter 4",[13030,3042]],["Chapter 5",[12945,3533]],["Chapter 6",[13036,364]],["Chapter 7",[8095]],["Chapter 8",[9612]],["Chapter 9",[12213]],["Chapter 10",[7663]]],"series":"The Sisters Grimm"},{"id":"read-the-council-of-mirrors","title":"The Council of Mirrors","author":"Michael Buckley","language":"en","note":"The Sisters Grimm, book 9.","hash":"96831af89fd1bda6a1ebe6115a9037cb666d09d0efa6502d0038f1189e13a3af","parts":[["Section 1",[12266]],["Section 2",[11673]],["Section 3",[11931]],["Section 4",[11928]],["Section 5",[11593]],["Section 6",[11498]],["Section 7",[11665]],["Section 8",[11334]],["Section 9",[11551]],["Section 10",[11556]],["Section 11",[11539]],["Section 12",[11394]],["Section 13",[11855]],["Section 14",[10379]]],"series":"The Sisters Grimm"},{"id":"read-bartleby-the-scrivener","title":"Bartleby, The Scrivener","author":"Herman Melville","language":"en","note":"","hash":"c6b3e2f9bf9e03470d029225c98c1874ae7d6ea93186129be74f3b0a05b95fbe","parts":[["Section 1",[11809]],["Section 2",[11555]],["Section 3",[11788]],["Section 4",[59]]]},{"id":"read-the-island","title":"The Island","author":"Peter Watts","language":"en","note":"","hash":"477459229d778a7b324637857fc9359f7796af920e211cee4d3802dfa426af6d","parts":[["Section 1",[12242]],["Section 2",[12154]],["Section 3",[8969]]]},{"id":"read-the-machine-stops","title":"The Machine Stops","author":"E. M. Forster","language":"en","note":"","migration":{"oldHash":"e0d2ba11068ff114bf074324025a713dd44da8957e0c992326e37bac5eac215c","shifts":[[0,0],[1,-1]],"old":[175,112,85],"new":[174,112,85]},"hash":"fbaa9c135d945209c98406eadf8ef5dfb3235bb7f3c286df1120b803bcec1f6a","parts":[["Section 1",[11354]],["Section 2",[11384]],["Section 3",[5978]]]},{"id":"read-the-ones-who-walk-away-from-omelas","title":"The Ones Who Walk Away from Omelas","author":"Ursula K. Le Guin","language":"en","note":"","hash":"b9d0e4fcb6d5161e740c8fe79c766b01021dbcbbd6a21af6f266fd798e2419fc","parts":[["The Ones Who Walk Away from Omelas",[6778]]]},{"id":"read-roller-ball-murder","title":"Roller Ball Murder","author":"William Harrison","language":"en","note":"","hash":"ee541aa57abf8e931610e60d73f4f6050d3713758e2b6ab0cef93a45e2db9156","parts":[["Roller Ball Murder",[13172]]]},{"id":"read-seventh-victim","title":"Seventh Victim","author":"Robert Sheckley","language":"en","note":"","hash":"fc8d7e22a3ad2cc18740332ba148ab1f8bb50f99efb9fa6b316d5939abb8a8b4","parts":[["Seventh Victim",[11642]]]},{"id":"read-the-last-question","title":"The Last Question","author":"Isaac Asimov","language":"en","note":"","hash":"293f50e7332c78ef366dd52029e4aad3ca18d580f51cdfd58d4c74c45c029a52","parts":[["The Last Question",[10996]]]},{"id":"read-the-most-dangerous-game","title":"The Most Dangerous Game","author":"Richard Connell","language":"en","note":"","hash":"bc8185ba5c4db8a6261b122e8712def9ae66491aa5699f301685c01904bee359","parts":[["The Most Dangerous Game",[13553,5384]]]},{"id":"read-the-rime-of-the-ancient-mariner","title":"The Rime of the Ancient Mariner","author":"Samuel Taylor Coleridge","language":"en","note":"","hash":"8c8494c4028971835f8ba3aad3417f4f5c345c3141faa58d296e5e3582f60461","parts":[["Opening",[291]],["PART I",[1363]],["PART II",[993]],["PART III",[1445]],["PART IV",[1126]],["PART V",[1906]],["PART VI",[1710]],["PART VII",[1885]]]},{"id":"read-the-things","title":"The Things","author":"Peter Watts","language":"en","note":"","hash":"5bdda2de89f136517706479b98b55fa89a3836d54deca3d22cf77ec769dc5fb7","parts":[["The Things",[13662,3336]]]},{"id":"read-the-highwayman","title":"The Highwayman","author":"Alfred Noyes","language":"en","note":"","hash":"a9523930bbf8d05cd680b099bd819cdfbd28adc40b2fe0a7474e7d12a2d59ead","parts":[["The Highwayman",[2254]]]},{"id":"read-1984-partial","title":"1984","author":"George Orwell","language":"en","note":"Nineteen Eighty-Four · Project Gutenberg Australia","aliases":"Nineteen Eighty-Four","migration":{"oldHash":"bf784325b8f1032f96fcaebacc9bc2ace174c83824640bcd0ac6a4c507c2de7e","shifts":[[0,0],[806,-1],[818,-2],[819,-3],[825,-4],[826,-5],[827,-4]],"old":[8,52,45,26,33,71,23,33,108,56,64,50,68,26,18,33,84,8,12,7,101,88,157,10],"new":[8,52,45,26,33,71,23,33,108,56,64,50,68,26,18,33,84,124,88,157,85,38,27,44,28]},"hash":"b188f808330c7263efb4ae730618db0504d08408deac1356ebbd0f42da01b731","parts":[["Opening",[569]],["Part One: Chapter 1",[13394,1312]],["Part One: Chapter 2",[7204]],["Part One: Chapter 3",[6936]],["Part One: Chapter 4",[8430]],["Part One: Chapter 5",[12136]],["Part One: Chapter 6",[4779]],["Part One: Chapter 7",[9842]],["Part One: Chapter 8",[13388,4757]],["Part Two: Chapter 1",[9329]],["Part Two: Chapter 2",[7664]],["Part Two: Chapter 3",[8131]],["Part Two: Chapter 4",[8442]],["Part Two: Chapter 5",[7971]],["Part Two: Chapter 6",[2575]],["Part Two: Chapter 7",[6160]],["Part Two: Chapter 8",[8791]],["Part Two: Chapter 9",[13136,12464,11243]],["Part Three: Chapter 1",[10722]],["Part Three: Chapter 2",[12627,2699]],["Part Three: Chapter 3",[10453]],["Part Three: Chapter 4",[6604]],["Part Three: Chapter 5",[3644]],["Part Three: Chapter 6",[8683]],["Appendix: The Principles of Newspeak",[10626]]]},{"id":"read-fanged-noumena","title":"Fanged Noumena","author":"Nick Land","language":"en","note":"","hash":"7b2b4195592fdf00d98daff1fba1f050d8cfb9ef02fb2c978458f9530bcffe00","parts":[["Section 1",[11844]],["Section 2",[11148]],["Section 3",[11750]],["Section 4",[11622]],["Section 5",[11842]],["Section 6",[11871]],["Section 7",[12100]],["Section 8",[10746]],["Section 9",[11367]],["Section 10",[11990]],["Section 11",[12372]],["Section 12",[11632]],["Section 13",[11575]],["Section 14",[10853]],["Section 15",[11519]],["Section 16",[11091]],["Section 17",[11021]],["Section 18",[12403]],["Section 19",[11893]],["Section 20",[11647]],["Section 21",[12462]],["Section 22",[12171]],["Section 23",[14140,689]],["Section 24",[12775]],["Section 25",[10790]],["Section 26",[12872]],["Section 27",[12478]],["Section 28",[11662]],["Section 29",[11625]],["Section 30",[6331]]]},{"id":"read-collected-fictions","title":"Collected Fictions","author":"Jorge Luis Borges","language":"en","note":"Translated by Andrew Hurley. Scanned text, with OCR errors.","hash":"002e4e5dbe23a49d7ae8412bc630e749a96fcffc1c1c26705a7cb2974299c3b9","parts":[["Section 1",[13692]],["Section 2",[13079]],["Section 3",[12832]],["Section 4",[12426]],["Section 5",[12551]],["Section 6",[11938]],["Section 7",[12413]],["Section 8",[11925]],["Section 9",[12616]],["Section 10",[12785]],["Section 11",[12654]],["Section 12",[12782]],["Section 13",[12469]],["Section 14",[12779]],["Section 15",[12359]],["Section 16",[11917]],["Section 17",[12400]],["Section 18",[12507]],["Section 19",[12650]],["Section 20",[12997]],["Section 21",[12548]],["Section 22",[12173]],["Section 23",[12536]],["Section 24",[12906]],["Section 25",[12184]],["Section 26",[12457]],["Section 27",[12654]],["Section 28",[11777]],["Section 29",[12279]],["Section 30",[12800]],["Section 31",[12107]],["Section 32",[13245]],["Section 33",[12677]],["Section 34",[12898]],["Section 35",[12747]],["Section 36",[12450]],["Section 37",[12767]],["Section 38",[12080]],["Section 39",[12884]],["Section 40",[12041]],["Section 41",[12639]],["Section 42",[12260]],["Section 43",[11653]],["Section 44",[11972]],["Section 45",[1455]]]},{"id":"read-flowers-for-algernon-short-story","title":"Flowers for Algernon (short story)","author":"Daniel Keyes","language":"en","note":"The original short story, not the later novel.","hash":"5787106370679b43bf7f6f74a56202e4a102ac32c51d5d11a79d0427135bae55","parts":[["Opening",[70]],["Progris riport 1 martch 3.",[513]],["Progris riport 2 - martch 4.",[2303]],["Progris riport 4.",[2413]],["Progris riport 5 mar 6.",[1694]],["Progris riport 6th Mar 8.",[1240]],["PROGRESS REPORT 7 MARCH 11",[2825]],["PROGRESS REPORT 8",[6800]],["PROGRESS REPORT 9",[12903,367]],["PROGRESS REPORT 12",[5282]],["PROGRESS REPORT 15",[3792]],["PROGRESS REPORT 16",[8006]],["PROGRESS REPORT 17",[9866]]]},{"id":"read-the-sonnets","title":"The Sonnets","author":"William Shakespeare","language":"en","note":"","hash":"2bc026856908795b23172d6f87eb8fda59d795d8e6873419e9a1e0a8828839f8","parts":[["Opening",[75]],["Sonnet 1",[390]],["Sonnet 2",[398]],["Sonnet 3",[388]],["Sonnet 4",[363]],["Sonnet 5",[406]],["Sonnet 6",[380]],["Sonnet 7",[393]],["Sonnet 8",[407]],["Sonnet 9",[392]],["Sonnet 10",[394]],["Sonnet 11",[412]],["Sonnet 12",[396]],["Sonnet 13",[376]],["Sonnet 14",[396]],["Sonnet 15",[394]],["Sonnet 16",[390]],["Sonnet 17",[412]],["Sonnet 18",[389]],["Sonnet 19",[415]],["Sonnet 20",[401]],["Sonnet 21",[396]],["Sonnet 22",[391]],["Sonnet 23",[386]],["Sonnet 24",[403]],["Sonnet 25",[391]],["Sonnet 26",[395]],["Sonnet 27",[403]],["Sonnet 28",[404]],["Sonnet 29",[405]],["Sonnet 30",[399]],["Sonnet 31",[375]],["Sonnet 32",[409]],["Sonnet 33",[409]],["Sonnet 34",[405]],["Sonnet 35",[386]],["Sonnet 36",[384]],["Sonnet 37",[385]],["Sonnet 38",[406]],["Sonnet 39",[389]],["Sonnet 40",[378]],["Sonnet 41",[369]],["Sonnet 42",[371]],["Sonnet 43",[385]],["Sonnet 44",[391]],["Sonnet 45",[395]],["Sonnet 46",[367]],["Sonnet 47",[366]],["Sonnet 48",[395]],["Sonnet 49",[376]],["Sonnet 50",[406]],["Sonnet 51",[399]],["Sonnet 52",[393]],["Sonnet 53",[369]],["Sonnet 54",[401]],["Sonnet 55",[412]],["Sonnet 56",[404]],["Sonnet 57",[394]],["Sonnet 58",[382]],["Sonnet 59",[387]],["Sonnet 60",[405]],["Sonnet 61",[386]],["Sonnet 62",[365]],["Sonnet 63",[391]],["Sonnet 64",[384]],["Sonnet 65",[407]],["Sonnet 66",[360]],["Sonnet 67",[379]],["Sonnet 68",[376]],["Sonnet 69",[410]],["Sonnet 70",[388]],["Sonnet 71",[390]],["Sonnet 72",[380]],["Sonnet 73",[397]],["Sonnet 74",[361]],["Sonnet 75",[392]],["Sonnet 76",[376]],["Sonnet 77",[387]],["Sonnet 78",[369]],["Sonnet 79",[389]],["Sonnet 80",[399]],["Sonnet 81",[385]],["Sonnet 82",[401]],["Sonnet 83",[378]],["Sonnet 84",[392]],["Sonnet 85",[414]],["Sonnet 86",[405]],["Sonnet 87",[395]],["Sonnet 88",[382]],["Sonnet 89",[397]],["Sonnet 90",[388]],["Sonnet 91",[373]],["Sonnet 92",[368]],["Sonnet 93",[401]],["Sonnet 94",[388]],["Sonnet 95",[403]],["Sonnet 96",[385]],["Sonnet 97",[409]],["Sonnet 98",[413]],["Sonnet 99",[419]],["Sonnet 100",[403]],["Sonnet 101",[384]],["Sonnet 102",[414]],["Sonnet 103",[386]],["Sonnet 104",[400]],["Sonnet 105",[365]],["Sonnet 106",[392]],["Sonnet 107",[416]],["Sonnet 108",[409]],["Sonnet 109",[384]],["Sonnet 110",[397]],["Sonnet 111",[390]],["Sonnet 112",[402]],["Sonnet 113",[399]],["Sonnet 114",[391]],["Sonnet 115",[426]],["Sonnet 116",[381]],["Sonnet 117",[390]],["Sonnet 118",[400]],["Sonnet 119",[404]],["Sonnet 120",[390]],["Sonnet 121",[400]],["Sonnet 122",[386]],["Sonnet 123",[384]],["Sonnet 124",[399]],["Sonnet 125",[405]],["Sonnet 126",[376]],["Sonnet 127",[387]],["Sonnet 128",[398]],["Sonnet 129",[387]],["Sonnet 130",[390]],["Sonnet 131",[389]],["Sonnet 132",[379]],["Sonnet 133",[396]],["Sonnet 134",[376]],["Sonnet 135",[373]],["Sonnet 136",[377]],["Sonnet 137",[396]],["Sonnet 138",[390]],["Sonnet 139",[404]],["Sonnet 140",[409]],["Sonnet 141",[396]],["Sonnet 142",[389]],["Sonnet 143",[403]],["Sonnet 144",[377]],["Sonnet 145",[341]],["Sonnet 146",[387]],["Sonnet 147",[390]],["Sonnet 148",[398]],["Sonnet 149",[363]],["Sonnet 150",[371]],["Sonnet 151",[390]],["Sonnet 152",[376]],["Sonnet 153",[401]],["Sonnet 154",[398]],["Edition notice",[342]]]},{"id":"read-alls-well-that-ends-well","title":"All's Well That Ends Well","author":"William Shakespeare","language":"en","note":"","hash":"cafcea935503c94b4f3e01283b1681ddbc813377079626a49653c3aa59fb1417","parts":[["Opening",[432]],["ACT I. SCENE 1.",[4907]],["ACT I. SCENE 2.",[1977]],["ACT I. SCENE 3.",[5294]],["ACT II. SCENE 1.",[4814]],["ACT II. SCENE 2.",[1479]],["ACT II. SCENE 3.",[6334]],["ACT II. SCENE 4.",[1247]],["ACT II. SCENE 5.",[2118]],["ACT III. SCENE 1.",[725]],["ACT III. SCENE 2.",[2872]],["ACT III. SCENE 3.",[450]],["ACT III. SCENE 4.",[1128]],["ACT III. SCENE 5.",[2441]],["ACT III. SCENE 6.",[2603]],["ACT III. SCENE 7.",[1211]],["ACT IV. SCENE 1.",[2177]],["ACT IV. SCENE 2.",[1764]],["ACT IV. SCENE 3.",[6890]],["ACT IV SCENE 4.",[1010]],["ACT IV SCENE 5.",[2310]],["ACT V. SCENE 1.",[989]],["ACT V SCENE 2.",[1341]],["ACT V SCENE 3.",[7342]],["Edition notice",[342]]]},{"id":"read-antony-and-cleopatra","title":"Antony and Cleopatra","author":"William Shakespeare","language":"en","note":"","hash":"c75b108e0f4e51ead272f1ed98de69aefb665c557eb165fc60b4f783a660bf7b","parts":[["Opening",[579]],["ACT I. SCENE I.",[1722]],["Act I · SCENE II.",[4264]],["Act I · SCENE III.",[2552]],["Act I · SCENE IV.",[2127]],["Act I · SCENE V.",[1881]],["ACT II. SCENE I.",[1398]],["Act II · SCENE II.",[5421]],["Act II · SCENE III.",[1129]],["Act II · SCENE IV.",[387]],["Act II · SCENE V.",[2866]],["Act II · SCENE VI.",[3066]],["Act II · SCENE VII.",[3318]],["ACT III. SCENE I.",[1105]],["Act III · SCENE II. Rome. CAESAR'S house",[1783]],["Act III · SCENE III.",[1319]],["Act III · SCENE IV.",[1023]],["Act III · SCENE V.",[701]],["Act III · SCENE VI.",[2369]],["Act III · SCENE VII.",[2089]],["Act III · SCENE VIII.",[255]],["Act III · SCENE IX.",[239]],["Act III · SCENE X.",[1160]],["Act III · SCENE XI.",[1794]],["Act III · SCENE XII.",[1083]],["Act III · SCENE XIII.",[4784]],["ACT IV. SCENE I.",[570]],["Act IV · SCENE II.",[1276]],["Act IV · SCENE III.",[781]],["Act IV · SCENE IV.",[1171]],["Act IV · SCENE V.",[609]],["Act IV · SCENE VI.",[1062]],["Act IV · SCENE VII.",[617]],["Act IV · SCENE VIII.",[1165]],["Act IV · SCENE IX.",[970]],["Act IV · SCENE X.",[356]],["Act IV · SCENE XI.",[230]],["Act IV · SCENE XII.",[1380]],["Act IV · SCENE XIII.",[416]],["Act IV · SCENE XIV.",[3453]],["Act IV · SCENE XV.",[2279]],["ACT V. SCENE I.",[1944]],["Act V · SCENE II.",[8276]],["Edition notice",[342]]]},{"id":"read-as-you-like-it","title":"As You Like It","author":"William Shakespeare","language":"en","note":"","hash":"8ef8c7c04944f634f6dce127a90b60a724784d12f7b6f1ba06cb9b99840d5d79","parts":[["Opening",[531]],["ACT I. SCENE I.",[3728]],["Act I · SCENE II.",[5638]],["Act I · SCENE III.",[2975]],["ACT II. SCENE I.",[1744]],["Act II · SCENE II.",[630]],["Act II · SCENE III.",[1706]],["Act II · SCENE IV.",[2213]],["Act II · SCENE V.",[1138]],["Act II · SCENE VI.",[569]],["Act II · SCENE VII.",[4264]],["ACT III. SCENE I.",[555]],["Act III · SCENE II.",[8054]],["Act III · SCENE III.",[2212]],["Act III · SCENE IV.",[1331]],["Act III · SCENE V.",[3078]],["ACT IV. SCENE I.",[4198]],["Act IV · SCENE II.",[479]],["Act IV · SCENE III.",[3793]],["ACT V. SCENE I.",[1364]],["Act V · SCENE II.",[2432]],["Act V · SCENE III.",[854]],["Act V · SCENE IV.",[4593]],["Edition notice",[342]]]},{"id":"read-the-comedy-of-errors","title":"The Comedy of Errors","author":"William Shakespeare","language":"en","note":"","hash":"263dd1fed62c912cfe8464eb7c43086f9138fa3e5be202c010f743521e70c870","parts":[["Opening",[430]],["ACT I. SCENE 1",[3425]],["Act I · SCENE 2",[4725]],["Act I · SCENE 2",[4366]],["ACT III. SCENE 1",[3223]],["Act III · SCENE 2",[3960]],["ACT IV. SCENE 1",[2592]],["Act IV · SCENE 2",[1768]],["Act IV · SCENE 3",[2134]],["Act IV · SCENE 4",[3617]],["ACT V. SCENE 1",[8729]],["Edition notice",[342]]]},{"id":"read-coriolanus","title":"Coriolanus","author":"William Shakespeare","language":"en","note":"","hash":"bfb2ca7c276bc0707b00ef0f3894beff12a0d5fa120a48542eaeafdeed5e3b14","parts":[["Opening",[513]],["ACT I. SCENE I.",[6118]],["Act I · SCENE II.",[1045]],["Act I · SCENE III.",[2644]],["Act I · SCENE IV.",[1951]],["Act I · SCENE V.",[903]],["Act I · SCENE VI.",[2187]],["Act I · SCENE VII.",[392]],["Act I · SCENE VIII.",[617]],["Act I · SCENE IX.",[2371]],["Act I · SCENE X.",[963]],["ACT II. SCENE I.",[6008]],["Act II · SCENE II.",[3838]],["Act II · SCENE III.",[5615]],["ACT III. SCENE I.",[7377]],["Act III · SCENE II.",[3399]],["Act III · SCENE III.",[3325]],["ACT IV. SCENE I.",[1543]],["Act IV · SCENE II.",[1473]],["Act IV · SCENE III.",[1221]],["Act IV · SCENE IV.",[814]],["Act IV · SCENE V.",[4889]],["Act IV · SCENE VI.",[3676]],["Act IV · SCENE VII.",[1447]],["ACT V. SCENE I.",[1838]],["Act V · SCENE II.",[2544]],["Act V · SCENE III.",[4805]],["Act V · SCENE IV.",[1650]],["Act V · SCENE V.",[338]],["Act V · SCENE VI.",[3745]],["Edition notice",[342]]]},{"id":"read-cymbeline","title":"Cymbeline","author":"William Shakespeare","language":"en","note":"","hash":"d5de11bfcbc9f85ebfcb2eb147d7fdf02774fd61ad15512d58ab7b80318c7fe6","parts":[["Opening",[606]],["ACT I. SCENE I.",[4269]],["Act I · SCENE II.",[886]],["Act I · SCENE III.",[1091]],["Act I · SCENE IV.",[3739]],["Act I · SCENE V.",[2232]],["Act I · SCENE VI.",[4708]],["ACT II. SCENE I.",[1486]],["Act II · SCENE II.",[1466]],["Act II · SCENE III.",[3652]],["Act II · SCENE IV.",[3595]],["Act II · SCENE V.",[967]],["ACT III. SCENE I.",[2146]],["Act III · SCENE II.",[2073]],["Act III · SCENE III.",[2669]],["Act III · SCENE IV.",[4502]],["Act III · SCENE V.",[3840]],["Act III · SCENE VI.",[2433]],["Act III · SCENE VII.",[537]],["ACT IV. SCENE I.",[816]],["Act IV · SCENE II.",[9072]],["Act IV · SCENE III.",[1289]],["Act IV · SCENE IV.",[1432]],["ACT V. SCENE I.",[925]],["Act V · SCENE II.",[882]],["Act V · SCENE III.",[2530]],["Act V · SCENE IV.",[4672]],["Act V · SCENE V.",[10651]],["Edition notice",[342]]]},{"id":"read-hamlet-prince-of-denmark","title":"Hamlet, Prince of Denmark","author":"William Shakespeare","language":"en","note":"","hash":"7392c2063983bac487f61ce20e93550746dc91297eff85c76fdfda758b574b47","parts":[["Opening",[495]],["ACT I. Scene I.",[3740]],["Act I · Scene II.",[5540]],["Act I · Scene III.",[3056]],["Act I · Scene IV.",[2169]],["Act I · Scene V.",[3975]],["Act II. Scene I.",[2591]],["Act II · Scene II.",[12089]],["ACT III. Scene I.",[4200]],["Act III · Scene II.",[8280]],["Act III · Scene III.",[2372]],["Act III · Scene IV.",[4765]],["ACT IV. Scene I.",[1189]],["Act IV · Scene II.",[750]],["Act IV · Scene III.",[1676]],["Act IV · Scene IV.",[1624]],["Act IV · Scene V.",[4557]],["Act IV · Scene VI.",[921]],["Act IV · Scene VII.",[4336]],["ACT V. Scene I.",[6177]],["Act V · Scene II.",[8475]],["Edition notice",[342]]]},{"id":"read-henry-iv-part-1","title":"Henry IV, Part 1","author":"William Shakespeare","language":"en","note":"","hash":"69920d9620a1f73fb2bd6999ef1d01b5e19afc58dfeda095424e15cbae6030be","parts":[["Opening",[529]],["ACT I. Scene I.",[2444]],["Act I · Scene II.",[4544]],["Act I · Scene III.",[6159]],["ACT II. Scene I.",[2232]],["Act II · Scene II.",[2549]],["Act II · Scene III.",[2685]],["Act II · Scene IV.",[10737]],["ACT III. Scene I.",[5400]],["Act III · Scene II.",[3884]],["Act III · Scene III.",[4353]],["ACT IV. Scene I.",[3024]],["Act IV · Scene II.",[2021]],["Act IV · Scene III.",[2557]],["Act IV · Scene IV.",[1009]],["ACT V. Scene I.",[3140]],["Act V · Scene II.",[2295]],["Act V · Scene III.",[1575]],["Act V · Scene IV.",[3832]],["Act V · Scene V.",[1158]],["Edition notice",[342]]]},{"id":"read-henry-iv-part-2","title":"Henry IV, Part 2","author":"William Shakespeare","language":"en","note":"","hash":"0c7138f42a1b58535d81259b1a55bba71d7d0903c7bb44c62e01098901a2ed91","parts":[["Opening",[1720]],["ACT I. SCENE I.",[4841]],["Act I · SCENE II.",[5327]],["Act I · SCENE III.",[2551]],["ACT II. SCENE I.",[4084]],["Act II · SCENE II.",[3678]],["Act II · SCENE III.",[1683]],["Act II · SCENE IV.",[7978]],["ACT III. SCENE I.",[2469]],["Act III · SCENE II.",[6374]],["ACT IV. SCENE I.",[4805]],["Act IV · SCENE II.",[2971]],["Act IV · SCENE III.",[3203]],["Act IV · SCENE IV.",[3152]],["Act IV · SCENE V.",[5245]],["ACT V. SCENE I.",[1963]],["Act V · SCENE II.",[3188]],["Act V · SCENE III.",[2795]],["Act V · SCENE IV.",[859]],["Act V · SCENE V.",[3303]],["Edition notice",[342]]]},{"id":"read-henry-v","title":"Henry V","author":"William Shakespeare","language":"en","note":"","hash":"5dd3985b4d3a66549c32ca5f96ced69161becebbeec6b422774631f4d35ed57a","parts":[["Opening",[1599]],["ACT I. SCENE I.",[2273]],["Act I · SCENE II.",[6442]],["ACT II. PROLOGUE.",[1066]],["Act II · SCENE I.",[2764]],["Act II · SCENE II.",[4189]],["Act II · SCENE III.",[1515]],["Act II · SCENE IV.",[3361]],["ACT III. PROLOGUE.",[977]],["Act III · SCENE I.",[986]],["Act III · SCENE II.",[3124]],["Act III · SCENE III.",[1468]],["Act III · SCENE IV.",[1104]],["Act III · SCENE V.",[1749]],["Act III · SCENE VI.",[3871]],["Act III · SCENE VII.",[3219]],["ACT IV. PROLOGUE.",[1291]],["Act IV · SCENE I.",[6508]],["Act IV · SCENE II.",[1600]],["Act IV · SCENE III.",[3123]],["Act IV · SCENE IV.",[1698]],["Act IV · SCENE V.",[721]],["Act IV · SCENE VI.",[1051]],["Act IV · SCENE VII.",[3939]],["Act IV · SCENE VIII.",[2834]],["ACT V. PROLOGUE.",[1158]],["Act V · SCENE I.",[2040]],["Act V · SCENE II.",[8342]],["Edition notice",[342]]]},{"id":"read-henry-vi-part-1","title":"Henry VI, Part 1","author":"William Shakespeare","language":"en","note":"","hash":"97130c00ae7d2e37dfcca780f7d230596dc04edf78b77defbc622520233bfcf1","parts":[["Opening",[881]],["ACT I. SCENE 1.",[4162]],["Act I · SCENE 2.",[3641]],["Act I · SCENE 3.",[2452]],["Act I · SCENE 4.",[2792]],["Act I · SCENE 5.",[1204]],["Act I · SCENE 6.",[892]],["ACT II. SCENE 1.",[2291]],["Act II · SCENE 2.",[1588]],["Act II · SCENE 3.",[1944]],["Act II · SCENE 4.",[2988]],["Act II · SCENE 5.",[2900]],["ACT III. SCENE 1.",[4605]],["Act III · SCENE 2.",[3483]],["Act III · SCENE 3.",[2255]],["Act III · SCENE 4.",[1305]],["ACT IV. SCENE 1.",[4399]],["Act IV · SCENE 2.",[1451]],["Act IV · SCENE 3.",[1360]],["Act IV · SCENE 4.",[1221]],["Act IV · SCENE 5.",[1342]],["Act IV · SCENE 6.",[1432]],["Act IV · SCENE 7.",[2443]],["ACT V. SCENE 1.",[1581]],["Act V · SCENE 2.",[692]],["Act V · SCENE 3.",[4395]],["Act V · SCENE 4.",[4020]],["Act V · SCENE 5.",[2456]],["Edition notice",[342]]]},{"id":"read-henry-vi-part-2","title":"Henry VI, Part 2","author":"William Shakespeare","language":"en","note":"","hash":"c671bb52e704b3d570a33e717bf61f3d64a5783b74d62d401c39430a418c0721","parts":[["Opening",[822]],["ACT I. SCENE I.",[5506]],["Act I · SCENE II.",[2530]],["Act I · SCENE III.",[4867]],["Act I · SCENE IV.",[2114]],["ACT II. SCENE I.",[4555]],["Act II · SCENE II.",[1841]],["Act II · SCENE III.",[2686]],["Act II · SCENE IV.",[2666]],["ACT III. SCENE I.",[7993]],["Act III · SCENE II.",[8821]],["Act III · SCENE III.",[976]],["ACT IV. SCENE I.",[3544]],["Act IV · SCENE II.",[3958]],["Act IV · SCENE III.",[583]],["Act IV · SCENE IV.",[1557]],["Act IV · SCENE V.",[458]],["Act IV · SCENE VI.",[528]],["Act IV · SCENE VII.",[3136]],["Act IV · SCENE VIII.",[1783]],["Act IV · SCENE IX.",[1340]],["Act IV · SCENE X.",[2148]],["ACT V. SCENE I.",[4853]],["Act V · SCENE II.",[2311]],["Act V · SCENE III.",[958]],["Edition notice",[342]]]},{"id":"read-henry-vi-part-3","title":"Henry VI, Part 3","author":"William Shakespeare","language":"en","note":"","hash":"c57f1b508c1a77e1ea5d998853a47abe48b3f392c98166480af4984e47229118","parts":[["Opening",[666]],["ACT I. SCENE I.",[5974]],["Act I · SCENE II.",[1877]],["Act I · SCENE III.",[1322]],["Act I · SCENE IV.",[4153]],["ACT II. SCENE I.",[4594]],["Act II · SCENE II.",[4084]],["Act II · SCENE III.",[1499]],["Act II · SCENE IV.",[451]],["Act II · SCENE V.",[3162]],["Act II · SCENE VI.",[2675]],["ACT III. SCENE I.",[2299]],["Act III · SCENE II.",[4273]],["Act III · SCENE III.",[5756]],["ACT IV. SCENE I.",[3383]],["Act IV · SCENE II.",[858]],["Act IV · SCENE III.",[1795]],["Act IV · SCENE IV.",[964]],["Act IV · SCENE V.",[907]],["Act IV · SCENE VI.",[2462]],["Act IV · SCENE VII.",[2262]],["Act IV · SCENE VIII.",[1746]],["ACT V. SCENE I.",[2913]],["Act V · SCENE II.",[1381]],["Act V · SCENE III.",[751]],["Act V · SCENE IV.",[2158]],["Act V · SCENE V.",[2300]],["Act V · SCENE VI.",[2248]],["Act V · SCENE VII.",[1326]],["Edition notice",[342]]]},{"id":"read-henry-viii","title":"Henry VIII","author":"William Shakespeare","language":"en","note":"","hash":"c58066f8f15a98e03badd536c4d7667fa708cb675100a05f52336d01620e462e","parts":[["Opening",[1496]],["ACT I. SCENE 1.",[5404]],["ACT I. SCENE 2.",[5091]],["ACT I. SCENE 3.",[1805]],["ACT I. SCENE 4.",[3039]],["ACT II. SCENE 1.",[4062]],["ACT II. SCENE 2.",[3514]],["ACT II. SCENE 3.",[2595]],["ACT II. SCENE 4.",[5681]],["ACT III. SCENE 1.",[4120]],["ACT III.SCENE 2.",[9919]],["ACT IV. SCENE 1.",[3519]],["ACT IV. SCENE 2.",[4445]],["ACT V. SCENE 1.",[4248]],["ACT V. SCENE 2.",[1076]],["ACT V. SCENE 3.",[4351]],["ACT V. SCENE 4.",[2323]],["ACT V. SCENE 5.",[2476]],["Edition notice",[342]]]},{"id":"read-king-john","title":"King John","author":"William Shakespeare","language":"en","note":"","hash":"e8584724eb03424f44e15c3ec725ab25b75eab176e544b9404c18254facefb1d","parts":[["Opening",[613]],["ACT I. SCENE 1",[5791]],["ACT II. SCENE 1",[12089]],["ACT III. SCENE 1.",[7198]],["Act III · SCENE 2.",[419]],["Act III · SCENE 3.",[1839]],["Act III · SCENE 4.",[4052]],["ACT IV. SCENE 1.",[3029]],["Act IV · SCENE 2.",[5746]],["Act IV · SCENE 3.",[3651]],["ACT V. SCENE 1.",[1909]],["Act V · SCENE 2.",[4006]],["Act V · SCENE 3.",[583]],["Act V · SCENE 4.",[1505]],["Act V · SCENE 5.",[685]],["Act V · SCENE 6.",[1167]],["Act V · SCENE 7.",[2797]],["Edition notice",[342]]]},{"id":"read-julius-caesar","title":"Julius Caesar","author":"William Shakespeare","language":"en","note":"","hash":"21be0fae46938626f820cde413f62db3022a25e3a2fecb58a33add2978cb4a42","parts":[["Opening",[657]],["ACT I. SCENE I.",[1749]],["Act I · SCENE II.",[6397]],["Act I · SCENE III.",[3572]],["ACT II. SCENE I.",[6803]],["Act II · SCENE II.",[2873]],["Act II · SCENE III.",[492]],["Act II · SCENE IV.",[1170]],["ACT III. SCENE I.",[6227]],["Act III · SCENE II.",[5266]],["Act III · SCENE III.",[784]],["ACT IV. SCENE I.",[1285]],["Act IV · SCENE II.",[1266]],["Act IV · SCENE III.",[6161]],["ACT V. SCENE I.",[2841]],["Act V · SCENE II.",[262]],["Act V · SCENE III.",[2544]],["Act V · SCENE IV.",[869]],["Act V · SCENE V.",[1964]],["Edition notice",[342]]]},{"id":"read-king-lear","title":"King Lear","author":"William Shakespeare","language":"en","note":"","hash":"3bd8322ecc107e788e2d987929451201815f05baf08f98eda55b5fcd9bc139fc","parts":[["Opening",[376]],["ACT I. Scene I.",[6602]],["Act I · Scene II.",[4149]],["Act I · Scene III.",[784]],["Act I · Scene IV.",[6809]],["Act I · Scene V.",[1066]],["ACT II. Scene I.",[3071]],["Act II · Scene II.",[3827]],["Act II · Scene III.",[606]],["Act II · Scene IV.",[6657]],["ACT III. Scene I.",[1387]],["Act III · Scene II.",[2197]],["Act III · Scene III.",[739]],["Act III · Scene IV.",[4061]],["Act III · Scene V.",[686]],["Act III · Scene VI.",[2639]],["Act III · Scene VII.",[2686]],["ACT IV. Scene I.",[1952]],["Act IV · Scene II.",[2411]],["Act IV · Scene III.",[1438]],["Act IV · Scene IV.",[826]],["Act IV · Scene V.",[1004]],["Act IV · Scene VI.",[6448]],["Act IV · Scene VII.",[2351]],["ACT V. Scene I.",[1801]],["Act V · Scene II.",[485]],["Act V · Scene III.",[7510]],["Edition notice",[342]]]},{"id":"read-loves-labours-lost","title":"Love's Labour's Lost","author":"William Shakespeare","language":"en","note":"","hash":"e8dc2c93ba22630c1c4a3ace93798d5f62cfae8e2f64ba2aca732f75ee15d69b","parts":[["Opening",[425]],["ACT I. SCENE I.",[6056]],["Act I · SCENE II.",[3416]],["ACT II. SCENE II.",[5473]],["ACT III. SCENE I.",[4054]],["ACT IV. SCENE I.",[3665]],["Act IV · SCENE II.",[3964]],["Act IV · SCENE III.",[8222]],["ACT V. SCENE I.",[3368]],["Act V · SCENE II.",[13740,5325]],["Edition notice",[342]]]},{"id":"read-macbeth","title":"Macbeth","author":"William Shakespeare","language":"en","note":"","hash":"d8be2b663abd233a2a3c15e979d80518c171e9785d0d3c2da03053ecf8b04acd","parts":[["Opening",[534]],["ACT I. SCENE I.",[328]],["Act I · SCENE II.",[1783]],["Act I · SCENE III.",[3314]],["Act I · SCENE IV.",[1514]],["Act I · SCENE V.",[1892]],["Act I · SCENE VI.",[981]],["Act I · SCENE VII",[2108]],["ACT II. SCENE I.",[1656]],["Act II · SCENE II.",[1900]],["Act II · SCENE III.",[3561]],["Act II · SCENE IV.",[1162]],["ACT III. SCENE I.",[3360]],["Act III · SCENE II.",[1526]],["Act III · SCENE III.",[740]],["Act III · SCENE IV.",[3515]],["Act III · SCENE V.",[903]],["Act III · SCENE VI.",[1316]],["ACT IV. SCENE I.",[3427]],["Act IV · SCENE II.",[1963]],["Act IV · SCENE III.",[5412]],["ACT V. SCENE I.",[1786]],["Act V · SCENE II.",[929]],["Act V · SCENE III.",[1618]],["Act V · SCENE IV.",[726]],["Act V · SCENE V.",[1372]],["Act V · SCENE VI.",[428]],["Act V · SCENE VII.",[923]],["Act V · SCENE VIII.",[960]],["Act V · SCENE IX.",[1193]],["Edition notice",[342]]]},{"id":"read-measure-for-measure","title":"Measure for Measure","author":"William Shakespeare","language":"en","note":"","hash":"01c4faf4f864754d166e68ad21802c43f3e2f693174aa65af6c6d89b22659b8e","parts":[["Opening",[463]],["ACT I. SCENE I.",[1921]],["Act I · SCENE II.",[3856]],["Act I · SCENE III.",[1382]],["Act I · SCENE IV.",[2114]],["ACT II. Scene I.",[5236]],["Act II · SCENE II.",[4187]],["Act II · SCENE III.",[1100]],["Act II · SCENE IV.",[3919]],["ACT III. SCENE I.",[5851]],["Act III · Scene II.",[5772]],["Act IV. Scene I.",[1828]],["Act IV · SCENE II.",[4491]],["Act IV · SCENE III.",[3873]],["Act IV · SCENE IV.",[914]],["Act IV · SCENE V.",[512]],["Act IV · SCENE VI.",[522]],["ACT V. SCENE I.",[10723]],["Edition notice",[342]]]},{"id":"read-the-merchant-of-venice","title":"The Merchant of Venice","author":"William Shakespeare","language":"en","note":"","hash":"3b454daa3a5dba095fd23d969b5132c67033de90e023b8a8c65fa4f38f3b615e","parts":[["Opening",[491]],["ACT I. SCENE I.",[3950]],["Act I · SCENE II.",[3010]],["Act I · SCENE III.",[3716]],["ACT II. SCENE I.",[1269]],["Act II · SCENE II.",[4210]],["Act II · SCENE III.",[616]],["Act II · SCENE IV.",[1004]],["Act II · SCENE V.",[1379]],["Act II · SCENE VI.",[1717]],["Act II · SCENE VII.",[1805]],["Act II · SCENE VIII.",[1255]],["Act II · SCENE IX.",[2291]],["ACT III. SCENE I.",[2734]],["Act III · SCENE II.",[6734]],["Act III · SCENE III.",[921]],["Act III · SCENE IV.",[1954]],["Act III · SCENE V.",[1947]],["ACT IV. SCENE I.",[9075]],["Act IV · SCENE II.",[614]],["ACT V. SCENE I.",[6226]],["Edition notice",[342]]]},{"id":"read-the-merry-wives-of-windsor","title":"The Merry Wives of Windsor","author":"William Shakespeare","language":"en","note":"","hash":"3ef570a54b58ddc7994f73a5e3ab7ee2dc9ba60a4fec4c8e9f2b662f70225c73","parts":[["Opening",[457]],["ACT I. SCENE 1.",[5708]],["Act I · SCENE 2.",[413]],["Act I · SCENE 3.",[2331]],["Act I · SCENE 4.",[3351]],["ACT II. SCENE 1.",[4752]],["Act II · SCENE 2.",[6252]],["Act II · SCENE 3.",[1867]],["ACT III SCENE 1.",[2452]],["Act III · SCENE 2.",[2069]],["Act III · SCENE 3.",[4622]],["Act III · SCENE 4.",[2419]],["Act III · SCENE 5.",[3193]],["ACT IV. SCENE I.",[1527]],["Act IV · SCENE 2.",[4294]],["Act IV · SCENE 3.",[387]],["Act IV · SCENE 4",[2173]],["Act IV · SCENE 5.",[2716]],["Act IV · SCENE 6.",[1312]],["ACT V. SCENE 1.",[850]],["Act V · SCENE 2.",[477]],["Act V · SCENE 3.",[694]],["Act V · SCENE 4.",[234]],["Act V · SCENE 5.",[5633]],["Edition notice",[342]]]},{"id":"read-a-midsummer-nights-dream","title":"A Midsummer Night's Dream","author":"William Shakespeare","language":"en","note":"","hash":"4fae6a050728a635d4c7b925c27205f852ee2c020823f3bc1cc3a8fce6dd9658","parts":[["Opening",[551]],["ACT I. SCENE I.",[5235]],["Act I · SCENE II.",[2154]],["ACT II. SCENE I.",[5615]],["Act II · SCENE II.",[3304]],["ACT III. SCENE I.",[4106]],["Act III · SCENE II.",[9357]],["ACT IV. SCENE I.",[4773]],["Act IV · SCENE II.",[1075]],["ACT V. SCENE I.",[8210]],["Edition notice",[342]]]},{"id":"read-much-ado-about-nothing","title":"Much Ado About Nothing","author":"William Shakespeare","language":"en","note":"","hash":"d61275c0012a060a1bc2574113b4833c377566be1e5866bab0809377586e9ca8","parts":[["Opening",[409]],["ACT I. Scene I.",[6143]],["Act I · Scene II.",[789]],["Act I · Scene III.",[1610]],["ACT II. Scene I.",[7366]],["Act II · Scene II.",[1269]],["Act II · Scene III.",[5252]],["ACT III. Scene I.",[2673]],["Act III · Scene II.",[2534]],["Act III · Scene III.",[3452]],["Act III · Scene IV.",[1964]],["Act III · Scene V.",[1400]],["ACT IV. Scene I.",[6469]],["Act IV · Scene II.",[1717]],["ACT V. Scene I.",[6705]],["Act V · Scene II.",[2157]],["Act V · Scene III.",[795]],["Act V · Scene IV",[2954]],["Edition notice",[342]]]},{"id":"read-othello-moor-of-venice","title":"Othello, Moor of Venice","author":"William Shakespeare","language":"en","note":"","hash":"7a1912f5f07fec4c6ed9ce9f201d5e5c48035310c6b1418d61d036b36ddd84df","parts":[["Opening",[424]],["ACT I. SCENE I.",[4169]],["Act I · SCENE II.",[2565]],["Act I · SCENE III.",[8493]],["ACT II. SCENE I.",[6955]],["Act II · SCENE II.",[458]],["Act II · SCENE III.",[7845]],["ACT III. SCENE I.",[1408]],["Act III · SCENE II.",[294]],["Act III · SCENE III.",[9810]],["Act III · SCENE IV.",[4243]],["ACT IV. SCENE I.",[5801]],["Act IV · SCENE II.",[5342]],["Act IV · SCENE III.",[2391]],["ACT V. SCENE I.",[2955]],["Act V · SCENE II.",[7784]],["Edition notice",[342]]]},{"id":"read-richard-ii","title":"Richard II","author":"William Shakespeare","language":"en","note":"","hash":"1edee740f5e62728d56878577f854f3ef97e0bf57587bb12dd2b08ce5f6ec82e","parts":[["Opening",[636]],["ACT I. SCENE I.",[4459]],["Act I · SCENE 2.",[1824]],["Act I · SCENE 3.",[6429]],["Act I · SCENE 4.",[1609]],["ACT II. SCENE I.",[6547]],["Act II · SCENE 2.",[3319]],["Act II · SCENE 3.",[3711]],["Act II · SCENE 4.",[700]],["ACT III. SCENE I.",[1202]],["Act III · SCENE 2.",[4868]],["Act III · SCENE 3.",[4635]],["Act III · SCENE 4.",[2517]],["ACT IV. SCENE 1.",[6925]],["ACT V. SCENE 1.",[2470]],["Act V · SCENE 2.",[2653]],["Act V · SCENE 3.",[3396]],["Act V · SCENE 4.",[400]],["Act V · SCENE 5.",[2809]],["Act V · SCENE 6.",[1439]],["Edition notice",[342]]]},{"id":"read-richard-iii","title":"Richard III","author":"William Shakespeare","language":"en","note":"","hash":"9f7c8fd93207f9e2661fc619a224f07710e7991f9a71b19b95b58dcac1e2783d","parts":[["Opening",[887]],["ACT I. SCENE 1.",[3568]],["Act I · SCENE 2.",[5603]],["Act I · SCENE 3.",[7624]],["Act I · SCENE 4.",[5821]],["ACT II. SCENE 1.",[3217]],["Act II · SCENE 2.",[3486]],["Act II · SCENE 3.",[1301]],["Act II · SCENE 4.",[1850]],["ACT III. SCENE 1.",[4296]],["Act III · SCENE 2.",[2808]],["Act III · SCENE 3.",[783]],["Act III · SCENE 4",[2597]],["Act III · SCENE 5.",[2576]],["Act III · SCENE 6.",[475]],["Act III · SCENE 7.",[5152]],["ACT IV. SCENE 1.",[2635]],["Act IV · SCENE 2.",[2882]],["Act IV · SCENE 3.",[1484]],["Act IV · SCENE 4.",[11185]],["Act IV · SCENE 5.",[644]],["ACT V. SCENE 1.",[828]],["Act V · SCENE 2.",[758]],["Act V · SCENE 3.",[7691]],["Act V · SCENE 4.",[457]],["Act V · SCENE 5.",[1150]],["Edition notice",[342]]]},{"id":"read-romeo-and-juliet","title":"Romeo and Juliet","author":"William Shakespeare","language":"en","note":"","hash":"088b80a795ec9dcd9d2e27db1cb323fb9fd1c414976a27613fdf94c25b28e0cf","parts":[["Opening",[901]],["ACT I. Scene I.",[4944]],["Act I · Scene II.",[2382]],["Act I · Scene III.",[2395]],["Act I · Scene IV.",[2657]],["Act I · Scene V.",[3646]],["ACT II. Scene I.",[1103]],["Act II · Scene II.",[4026]],["Act II · Scene III.",[2215]],["Act II · Scene IV.",[4258]],["Act II · Scene V.",[1883]],["Act II · Scene VI.",[986]],["ACT III. Scene I.",[4315]],["Act III · Scene II.",[3201]],["Act III · Scene III.",[3779]],["Act III · Scene IV.",[925]],["Act III · Scene V.",[5138]],["ACT IV. Scene I.",[2786]],["Act IV · Scene II.",[1206]],["Act IV · Scene III.",[1475]],["Act IV · Scene IV.",[847]],["Act IV · Scene V.",[2985]],["ACT V. Scene I.",[2048]],["Act V · Scene II.",[768]],["Act V · Scene III.",[6675]],["Edition notice",[342]]]},{"id":"read-the-taming-of-the-shrew","title":"The Taming of the Shrew","author":"William Shakespeare","language":"en","note":"","hash":"ef5083d435eb60dd049837c7f40e631a52e7278979f59052bd8e5b2ed4533fab","parts":[["Opening",[3550]],["SCENE II.",[3288]],["ACT I. SCENE I.",[5411]],["Act I · SCENE II.",[13600]],["ACT III. SCENE I.",[2135]],["Act III · SCENE II.",[5334]],["ACT IV. SCENE I.",[4331]],["Act IV · SCENE II.",[2737]],["Act IV · SCENE III.",[4064]],["Act IV · SCENE IV.",[2312]],["Act IV · SCENE V.",[1825]],["ACT V. SCENE I.",[3108]],["Act V · SCENE II.",[4237]],["Edition notice",[342]]]},{"id":"read-the-tempest","title":"The Tempest","author":"William Shakespeare","language":"en","note":"","hash":"a49352fc2017a6809b7cdc9cbd624df00c46d1045d34d0a181cf2a598d859218","parts":[["Opening",[434]],["ACT I. SCENE 1",[1754]],["Act I · SCENE 2",[10781]],["ACT II. SCENE 1",[6726]],["Act II · SCENE 2",[4075]],["ACT III. SCENE 1",[2358]],["Act III · SCENE 2",[3162]],["Act III · SCENE 3",[3108]],["ACT IV. SCENE 1",[6202]],["ACT V. SCENE 1",[7684]],["Edition notice",[342]]]},{"id":"read-timon-of-athens","title":"Timon of Athens","author":"William Shakespeare","language":"en","note":"","hash":"523b88fb1c50ffd796135d92333c0983b1e336a7744f6d89d1d3da30217edd87","parts":[["Opening",[466]],["ACT I. SCENE I.",[5906]],["Act I · SCENE II.",[5649]],["ACT II. SCENE I.",[917]],["Act II · SCENE II.",[5104]],["ACT III. SCENE I.",[1552]],["Act III · SCENE II.",[2080]],["Act III · SCENE III.",[1135]],["Act III · SCENE IV.",[2589]],["Act III · SCENE V.",[2658]],["Act III · SCENE VI.",[2631]],["ACT IV. SCENE I.",[1086]],["Act IV · SCENE II.",[1385]],["Act IV · SCENE III.",[11319]],["ACT V. SCENE I.",[5095]],["Act V · SCENE II.",[605]],["Act V · SCENE III.",[409]],["Act V · SCENE IV.",[2182]],["Edition notice",[342]]]},{"id":"read-titus-andronicus","title":"Titus Andronicus","author":"William Shakespeare","language":"en","note":"","hash":"300a6de9c87492f5435c007567c4dc99d1de1dd0aa37b59a4dc29cba047990b0","parts":[["Opening",[10394]],["ACT II. SCENE I.",[3055]],["Act II · SCENE II.",[868]],["Act II · SCENE III.",[6687]],["Act II · SCENE IV.",[1497]],["ACT III. SCENE I.",[6301]],["Act III · SCENE II.",[2026]],["ACT IV. SCENE I.",[3057]],["Act IV · SCENE II.",[4109]],["Act IV · SCENE III.",[2700]],["Act IV · SCENE IV.",[2700]],["ACT V. SCENE I.",[3701]],["Act V · SCENE II.",[4361]],["Act V · SCENE III.",[4667]],["Edition notice",[342]]]},{"id":"read-troilus-and-cressida","title":"Troilus and Cressida","author":"William Shakespeare","language":"en","note":"","hash":"cebec47a7b03f55a7ee8448a4d1f4e186283da258aa52b504cea5376387d62e4","parts":[["Opening",[1267]],["ACT I. SCENE 1.",[2591]],["ACT I. SCENE 2.",[5463]],["ACT I. SCENE 3.",[8038]],["ACT II. SCENE 1.",[2487]],["ACT II. SCENE 2.",[4613]],["ACT II. SCENE 3.",[5406]],["ACT III. SCENE 1.",[2844]],["ACT III. SCENE 2.",[4577]],["ACT III. SCENE 3.",[6430]],["ACT IV. SCENE 1.",[1966]],["ACT IV. SCENE 2.",[2425]],["ACT IV. SCENE 3.",[431]],["ACT IV. SCENE 4.",[3366]],["ACT IV. SCENE 5.",[6484]],["ACT V. SCENE 1.",[2536]],["ACT V. SCENE 2.",[4147]],["ACT V. SCENE 3.",[2697]],["ACT V. SCENE 4.",[1047]],["ACT V. SCENE 5.",[1274]],["ACT V. SCENE 6.",[913]],["ACT V. SCENE 7.",[714]],["ACT V. SCENE 8.",[729]],["ACT V. SCENE 9.",[394]],["ACT V. SCENE 10.",[1481]],["Edition notice",[342]]]},{"id":"read-twelfth-night","title":"Twelfth Night","author":"William Shakespeare","language":"en","note":"","hash":"0aa3069127ecea53cf711b4524b32f140cf3ade805c2ad1eed5094b378833fdb","parts":[["Opening",[431]],["ACT I. SCENE I.",[1102]],["Act I · SCENE II.",[1454]],["Act I · SCENE III.",[2770]],["Act I · SCENE IV.",[1099]],["Act I · SCENE V.",[6199]],["ACT II. SCENE I.",[1187]],["Act II · SCENE II.",[1056]],["Act II · SCENE III.",[3866]],["Act II · SCENE IV.",[2685]],["Act II · SCENE V.",[4204]],["ACT III. SCENE I.",[3499]],["Act III · SCENE II.",[2003]],["Act III · SCENE III.",[1241]],["Act III · SCENE IV.",[7972]],["ACT IV. SCENE I.",[1588]],["Act IV · SCENE II.",[2554]],["Act IV · SCENE III.",[952]],["ACT V. SCENE I.",[8149]],["Edition notice",[342]]]},{"id":"read-the-two-gentlemen-of-verona","title":"The Two Gentlemen of Verona","author":"William Shakespeare","language":"en","note":"","hash":"64d7f0b3e2ab886b1d424a88198dbbb61b9f9e8da1a96dc54a75ea074adc6207","parts":[["Opening",[435]],["ACT I. SCENE I.",[3028]],["Act I · SCENE II.",[2990]],["Act I · SCENE III.",[2000]],["ACT II. SCENE I.",[3222]],["Act II · SCENE II.",[633]],["Act II · SCENE III.",[1370]],["Act II · SCENE IV.",[4189]],["Act II · SCENE V.",[1095]],["Act II · SCENE VI.",[1050]],["Act II · SCENE VII.",[2028]],["ACT III. SCENE I.",[7089]],["Act III · SCENE II.",[2182]],["ACT IV. SCENE I.",[1700]],["Act IV · SCENE II.",[2829]],["Act IV · SCENE III.",[1109]],["Act IV · SCENE IV.",[4281]],["ACT V. SCENE I.",[407]],["Act V · SCENE II.",[1268]],["Act V · SCENE III.",[461]],["Act V · SCENE IV.",[3805]],["Edition notice",[342]]]},{"id":"read-the-winters-tale","title":"The Winter's Tale","author":"William Shakespeare","language":"en","note":"","hash":"5b56b340a4ec49f10a9a42c24ef97886baef83f27f9c1efb0a3ab4baae8bf234","parts":[["Opening",[465]],["ACT I. SCENE I.",[1177]],["Act I · SCENE II.",[10062]],["ACT II. SCENE I.",[4607]],["Act II · SCENE II.",[1648]],["Act II · SCENE III.",[4781]],["ACT III. SCENE I.",[686]],["Act III · SCENE II.",[5406]],["Act III · SCENE III.",[3231]],["ACT IV. SCENE I.",[851]],["Act IV · SCENE II.",[1465]],["Act IV · SCENE III.",[2794]],["Act IV · SCENE IV.",[14539,3129]],["ACT V. SCENE I.",[5275]],["Act V · SCENE II.",[3930]],["Act V · SCENE III.",[3676]],["Edition notice",[342]]]},{"id":"read-a-lovers-complaint","title":"A Lover's Complaint","author":"William Shakespeare","language":"en","note":"","hash":"3bcd5788dcc6f9db1b5986c42adcda21ad26cb389cc2bcc947a6cdbdbbf0be84","parts":[["Opening",[6967]],["Edition notice",[342]]]},{"id":"read-the-gulag-archipelago-volume-1","title":"The Gulag Archipelago, Volume 1","author":"Aleksandr Solzhenitsyn","language":"en","note":"Parts I and II. Scanned text, with OCR errors.","hash":"7eeecc47d095759aef05b7f5e110cfc7b3c678a815c38f6923372a87477a73f1","parts":[["Opening",[4095]],["Part I: Chapter 1",[14000,7376]],["Part I: Chapter 2",[13698,14036,13086,13820,13526,1080]],["Part I: Chapter 3",[14073,13517,13912,10004]],["Part I: Chapter 4",[13812,14040,7922]],["Part I: Chapter 5",[13535,14060,13951,13582,2891]],["Part I: Chapter 6",[13744,13824,13797,1814]],["Part I: Chapter 7",[14184,7343]],["Part I: Chapter 8",[13523,13748,6241]],["Part I: Chapter 9",[13449,13502,8408]],["Part I: Chapter 10",[13901,13537,13442,13258,5494]],["Part I: Chapter 11",[13921,9714]],["Part I: Chapter 12",[13744,13202,2305]],["Part II: Chapter 1",[13397,13066,13453,2982]],["Part II: Chapter 2",[13645,13595,4990]],["Part II: Chapter 3",[13505,8471]],["Part II: Chapter 4",[13712,13967,13034,13813,14617,4645]]]},{"id":"read-the-torah","title":"The Torah","author":"Traditional","language":"en","note":"Five Books of Moses. English text, translation unverified.","hash":"3ebfeb3abee1ee7f2dc9c66b443f123576584e97568fc8a58f9856356e238c65","parts":[["The Book of Bereishit (Genesis):",[10060,10876,10713,10985,10809,10787,3336]],["The Book of Shemot (Exodus)",[10268,10381,11315,8526,9987,3638]],["The Book of Vayikra (Leviticus)",[7697,8626,8947,9632,117]],["The Book of Bamidbar (Numbers)",[7354,8378,10284,10525,8550,5355]],["The Book of D'varim (Deuteronomy)",[10584,10266,10331,10250,7581]]]},{"id":"read-worm","title":"Worm","author":"Wildbow (John C. McCrae)","language":"en","note":"","hash":"aa64cbeca10cc3be13ec46817804f211dcb862cbea93badd2a3d6d22ac97a722","parts":[["Gestation · 1.01",[7047]],["Gestation · 1.02",[5319]],["Gestation · 1.03",[4733]],["Gestation · 1.04",[5134]],["Gestation · 1.05",[6440]],["Gestation · 1.06",[5793]],["Gestation · 1.x (Interlude; Danny)",[7311]],["Insinuation · 2.01",[3421]],["Insinuation · 2.02",[6829]],["Insinuation · 2.03",[5329]],["Insinuation · 2.04",[5250]],["Insinuation · 2.05",[4882]],["Insinuation · 2.06",[7314]],["Insinuation · 2.07",[8379]],["Insinuation · 2.08",[6148]],["Insinuation · 2.09",[4725]],["Insinuation · 2.x (Interlude; Victoria)",[8998]],["Agitation · 3.01",[8095]],["Agitation · 3.02",[7006]],["Agitation · 3.03",[9755]],["Agitation · 3.04",[7090]],["Agitation · 3.05",[4737]],["Agitation · 3.06",[4835]],["Agitation · 3.07",[5951]],["Agitation · 3.08",[6724]],["Agitation · 3.09",[5653]],["Agitation · 3.10",[5622]],["Agitation · 3.11",[6908]],["Agitation · 3.12",[6749]],["Agitation · 3.x (Interlude; Wards)",[11630]],["Shell · 4.01",[6223]],["Shell · 4.02",[5877]],["Shell · 4.03",[7142]],["Shell · 4.04",[8363]],["Shell · 4.05",[5572]],["Shell · 4.06",[6067]],["Shell · 4.07",[6655]],["Shell · 4.08",[6017]],["Shell · 4.09",[5620]],["Shell · 4.10",[6616]],["Shell · 4.11",[10091]],["Shell · 4.x (Apology Interlude; Purity)",[9455]],["Shell · 4.x (Interlude; Brutus)",[5989]],["Hive · 5.01",[9105]],["Hive · 5.02",[7027]],["Hive · 5.03",[7093]],["Hive · 5.04",[9723]],["Hive · 5.05",[6366]],["Hive · 5.06",[5972]],["Hive · 5.07",[5253]],["Hive · 5.08",[6324]],["Hive · 5.09",[10656]],["Hive · 5.10",[9613]],["Hive · 5.x (Interlude; Gregor the Snail)",[12246]],["Tangle · 6.01",[7221]],["Tangle · 6.02",[7798]],["Tangle · 6.03",[10030]],["Tangle · 6.04",[6465]],["Tangle · 6.05",[9486]],["Tangle · 6.06",[13040,971]],["Tangle · 6.07",[9666]],["Tangle · 6.08",[9585]],["Tangle · 6.09",[11002]],["Tangle · 6.x (Interlude; Canary)",[13053,5067]],["Buzz · 7.01",[9066]],["Buzz · 7.02",[7014]],["Buzz · 7.03",[9605]],["Buzz · 7.04",[8530]],["Buzz · 7.05",[7260]],["Buzz · 7.06",[9566]],["Buzz · 7.07",[8245]],["Buzz · 7.08",[9410]],["Buzz · 7.09",[6566]],["Buzz · 7.10",[8892]],["Buzz · 7.11",[8271]],["Buzz · 7.12",[7078]],["Buzz · 7.x (Interlude; Hannah)",[12567]],["Extermination · 8.01",[7562]],["Extermination · 8.02",[7805]],["Extermination · 8.03",[13122,2345]],["Extermination · 8.04",[13002,315]],["Extermination · 8.05",[13059,8220]],["Extermination · 8.06",[11795]],["Extermination · 8.07",[11376]],["Extermination · 8.08",[9639]],["Extermination · 8.x (Bonus Interlude; Lisa)",[13504,1325]],["Extermination · 8.x (Interlude; Coil)",[9991]],["Sentinel · 9.01",[13244]],["Sentinel · 9.02",[12860,2187]],["Sentinel · 9.03",[13280,50]],["Sentinel · 9.04",[13390,2023]],["Sentinel · 9.05",[13009]],["Sentinel · 9.06",[12607]],["Parasite · 10.01",[9246]],["Parasite · 10.02",[11071]],["Parasite · 10.03",[10239]],["Parasite · 10.04",[7338]],["Parasite · 10.05",[9615]],["Parasite · 10.06",[13282,1279]],["Parasite · 10.x (Interlude; Alec)",[13268,739]],["Parasite · 10.x (Bonus Interlude; Dragon)",[13172,2311]],["Infestation · 11.01",[13176]],["Infestation · 11.02",[11469]],["Infestation · 11.03",[12347]],["Infestation · 11.04",[9402]],["Infestation · 11.05",[11084]],["Infestation · 11.06",[11811]],["Infestation · 11.07",[12912,2078]],["Infestation · 11.08",[10667]],["Infestation · 11.a",[12972,4906]],["Infestation · 11.b",[8877]],["Infestation · 11.c",[9875]],["Infestation · 11.d",[9527]],["Infestation · 11.e",[11363]],["Infestation · 11.f",[10666]],["Infestation · 11.g",[10661]],["Infestation · 11.h",[13008,7570]],["Plague · 12.01",[13307,1040]],["Plague · 12.02",[13169,466]],["Plague · 12.03",[11366]],["Plague · 12.04",[11185]],["Plague · 12.05",[9820]],["Plague · 12.06",[11846]],["Plague · 12.07",[13032,3514]],["Plague · 12.08",[11259]],["Plague · 12.x (Interlude; Jack)",[12402]],["Plague · 12.x (Bonus Interlude; Jamie)",[13346,9569]],["Snare · 13.01",[11427]],["Snare · 13.02",[10822]],["Snare · 13.x (Bonus Interlude; Aisha)",[10158]],["Snare · 13.03",[12512]],["Snare · 13.04",[10516]],["Snare · 13.05",[10472]],["Snare · 13.06",[12997,2675]],["Snare · 13.07",[10235]],["Snare · 13.08",[13029]],["Snare · 13.09",[13180,3418]],["Snare · 13.10",[9479]],["Snare · 13.x (Interlude; Piggot)",[13204]],["Prey · 14.1",[11402]],["Prey · 14.2",[11567]],["Prey · 14.3",[13012,220]],["Prey · 14.4",[13105]],["Prey · 14.5",[10890]],["Prey · 14.6",[10910]],["Prey · 14.7",[13035,381]],["Prey · 14.8",[13075,3902]],["Prey · 14.9",[12722]],["Prey · 14.10",[13245,3043]],["Prey · 14.11",[12953,335]],["Prey · 14.x (Interlude; Sierra)",[13229,1770]],["Prey · 14.y (Bonus Interlude; Legend)",[12864,1692]],["Colony · 15.1",[13346,1789]],["Colony · 15.x (Bonus Interlude #1; Carol)",[13171,5460]],["Colony · 15.2",[13248]],["Colony · 15.3",[11591]],["Colony · 15.y (Bonus Interlude #2; A guy with the second trigger event)",[13301,1044]],["Colony · 15.4",[11663]],["Colony · 15.5",[11416]],["Colony · 15.6",[11200]],["Colony · 15.7",[11142]],["Colony · 15.z (Bonus Interlude #3; Alexandria)",[13389,5061]],["Colony · 15.8",[11343]],["Colony · 15.9",[11204]],["Colony · 15.10",[13385,757]],["Colony · 15.x (Interlude; Rory Christner)",[13127,994]],["Monarch · 16.1",[11583]],["Monarch · 16.2",[13066]],["Monarch · 16.x (Bonus Interlude 1; PRT Squad)",[12223]],["Monarch · 16.3",[11885]],["Monarch · 16.4",[12655]],["Monarch · 16.5",[13226,2772]],["Monarch · 16.6",[11888]],["Monarch · 16.y (Bonus Interlude #2; Defiant)",[13136,2581]],["Monarch · 16.7",[12713]],["Monarch · 16.8",[10386]],["Monarch · 16.9",[11409]],["Monarch · 16.10",[13071,2085]],["Monarch · 16.z (Bonus Interlude #3; Marquis)",[13153,1778]],["Monarch · 16.11",[12677,1174]],["Monarch · 16.12",[12840]],["Monarch · 16.13",[13164,6935]],["Migration · 17.1",[13218,1668]],["Migration · 17.2",[12942,1508]],["Migration · 17.3",[12853,802]],["Migration · 17.4",[13142,785]],["Migration · 17.5",[10981]],["Migration · 17.6",[13176,7860]],["Migration · 17.7",[12819,4630]],["Migration · 17.8",[13238,6101]],["Queen · 18.1",[11761]],["Queen · 18.2",[11140]],["Queen · 18.x (Bonus Interlude #1; The Most Powerful Man in the World)",[11561]],["Queen · 18.3",[12762]],["Queen · 18.4",[12956,694]],["Queen · 18.y (Bonus Interlude #2; Crusader)",[12736,2688]],["Queen · 18.5",[11262]],["Queen · 18.6",[11958]],["Queen · 18.z (Bonus Interlude #3; Jessica Yamada, Therapist)",[13051,7206]],["Queen · 18.7",[12473]],["Queen · 18.8",[12959,1080]],["Queen · 18.z (Bonus Interlude #4; Faultline)",[13276,5437]],["Queen · 18.z (Interlude; Echidna)",[13156,5356]],["Scourge · 19.1",[13149,3942]],["Scourge · 19.2",[12754]],["Scourge · 19.3",[12253]],["Scourge · 19.x (Bonus Interlude #1; Blasto)",[13618,5933]],["Scourge · 19.4",[12847]],["Scourge · 19.5",[12897,2880]],["Scourge · 19.6",[13072,1275]],["Scourge · 19.7",[13036,6984]],["Scourge · 19.y (Bonus Interlude #2; Parahumans Online)",[12953,495]],["Scourge · 19.z (Interlude; Emma)",[13046,7297]],["Chrysalis · 20.1",[13334,2195]],["Chrysalis · 20.2",[13478,971]],["Chrysalis · 20.3",[12802]],["Chrysalis · 20.4",[11519]],["Chrysalis · 20.5",[12895,2522]],["Chrysalis · 20.x (Bonus Interlude #1; Stan)",[13104,2409]],["Chrysalis · 20.y (Interlude; Accord)",[13485,4973]],["Image · 21.1",[12946,708]],["Image · 21.2",[11826]],["Image · 21.3",[13171,1083]],["Image · 21.4",[13105,1602]],["Image · 21.5",[12843,1361]],["Image · 21.6",[13273,6191]],["Image · 21.7",[11063]],["Image · 21.x (Bonus Interlude #1; Number Man)",[13304,4012]],["Image · 21.y (Interlude, Parian)",[12982,6630]],["Cell · 22.1",[13375,6314]],["Cell · 22.2",[12904,3281]],["Cell · 22.3",[12816,4904]],["Cell · 22.4",[13015,5725]],["Cell · 22.5",[13022]],["Cell · 22.6",[13148,954]],["Cell · 22.x (Interlude, Charlotte)",[12882,5581]],["Cell · 22.y (Bonus Interlude; Lung)",[13083,9035]],["Drone · 23.1",[13324,10570]],["Drone · 23.2",[13484,8483]],["Drone · 23.3",[12942]],["Drone · 23.4",[12872,2797]],["Drone · 23.5",[13363,4691]],["Drone · 23.x (Interlude; Number Thirty-Six)",[13088,5090]],["Crushed · 24.1",[13177,4560]],["Crushed · 24.2",[13182,5416]],["Crushed · 24.3",[13130,6806]],["Crushed · 24.4",[13354,8958]],["Crushed · 24.5",[13259,2943]],["Crushed · 24.x (Interlude, Chevalier)",[13204,10642]],["Crushed · 24.y (Interlude 2, Aftermath)",[13476,4204]],["Scarab · 25.1",[12920,2235]],["Scarab · 25.2",[12717]],["Scarab · 25.3",[13365,13005]],["Scarab · 25.4",[13442,4316]],["Scarab · 25.5",[13022,4926]],["Scarab · 25.6",[13607,6193]],["Scarab · 25.x (Interlude, Bonesaw)",[13526,10070]],["Sting · 26.1",[13313,3955]],["Sting · 26.2",[13355,5919]],["Sting · 26.3",[13213,10625]],["Sting · 26.x (Bonus Interlude; Saint)",[13412,5729]],["Sting · 26.4",[13436,8914]],["Sting · 26.5",[13362,4922]],["Sting · 26.6",[13244,7712]],["Sting · 26.a (Interlude A, Golem part 1)",[13272,6765]],["Sting · 26.b (Interlude B, Golem part 2)",[13196,6963]],["Sting · 26.x (Interlude, ...)",[12319,13124]],["Extinction · 27.1",[13250,1609]],["Extinction · 27.2",[13247,4779]],["Extinction · 27.3",[13128,5765]],["Extinction · 27.4",[13298,4009]],["Extinction · 27.5",[12972,5484]],["Extinction · 27.x (Interlude, Eidolon)",[12969,7770]],["Extinction · 27.y (Interlude, Addendum)",[101]],["Cockroaches · 28.1",[13217,5467]],["Cockroaches · 28.2",[13126,1728]],["Cockroaches · 28.3",[13008,2228]],["Cockroaches · 28.4",[12921,4188]],["Cockroaches · 28.5",[13357,4632]],["Cockroaches · 28.6",[13248,5584]],["Cockroaches · 28.x (Interlude)",[13167,7283]],["Venom · 29.1",[13060,4116]],["Venom · 29.2",[13122,4525]],["Venom · 29.3",[13137,2611]],["Venom · 29.4",[13168,2431]],["Venom · 29.5",[13057,4209]],["Venom · 29.6",[13231,2001]],["Venom · 29.7",[13137,6260]],["Venom · 29.8",[13103,3939]],["Venom · 29.9",[13295,3163]],["Venom · 29.x (Interlude; Fortuna)",[12839,10160]],["Speck · 30.1",[12952,2335]],["Speck · 30.2",[13278,4263]],["Speck · 30.3",[13104,6064]],["Speck · 30.4",[13042,5227]],["Speck · 30.5",[13072,6917]],["Speck · 30.6",[13159,8117]],["Speck · 30.7",[12929,3209]],["Teneral · E.1",[13158,4129]],["Teneral · E.2",[13000,5397]],["Teneral · E.3",[13141,8120]],["Teneral · E.4",[12803,3971]],["Teneral · E.5",[13191,6363]],["Teneral · E.x (Interlude: End)",[13069,5653]]]},{"id":"read-glow-worm","title":"Glow-worm","author":"Wildbow (John C. McCrae)","language":"en","note":"Nine bridge posts between Worm and Ward.","hash":"95085c9c29cdbc797d3b52c1b102a9a64464ced066622a8be8801aab8a163034","parts":[["P.1",[5475]],["P.2",[6540]],["P.3",[6739]],["P.4",[7563]],["P.5",[2393]],["P.6",[8501]],["P.7",[7834]],["P.8",[10261]],["P.9",[7567]]]}];
function printJacket(entry){
  const ink=['#204438','#303b60','#752f32','#303039','#384930','#61422e','#0e4658'];
  let seed=0;
  for(const ch of entry.id)seed=(seed*31+ch.charCodeAt(0))>>>0;
  const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const lines=[''];
  for(const word of entry.title.split(' ')){
    if(lines.at(-1)&&lines.at(-1).length+word.length>14)lines.push('');
    lines[lines.length-1]=(lines.at(-1)+' '+word).trim();
  }
  const title=lines.map((s,i)=>'<text x="100" y="'+(128+(i-(lines.length-1)/2)*25)+'" '+
    (s.length>=12?'textLength="166" lengthAdjust="spacingAndGlyphs"':'')+'>'+xml(s)+'</text>').join('');
  const name=entry.author.toUpperCase();
  const mark=Array.from({length:6},(_,i)=>'<ellipse rx="24" ry="'+(6+seed%10)+'" transform="rotate('+(i*(17+seed%17))+')"/>').join('');
  return 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="310" viewBox="0 0 200 310">'+
    '<rect width="200" height="310" fill="'+ink[seed%ink.length]+'"/>'+
    '<path d="M17 35H183 M17 254H183" stroke="#dcb576" stroke-width="1.3"/>'+
    '<g transform="translate(100 217)" stroke="#dcb576" stroke-width="1.3" fill="none">'+mark+'</g>'+
    '<g text-anchor="middle" font-family="Georgia,serif" font-size="22" fill="#fff3d5">'+title+
    '<text x="100" y="281" font-size="12" font-family="sans-serif" '+(name.length>=20?'textLength="166" lengthAdjust="spacingAndGlyphs"':'letter-spacing="1"')+'>'+xml(name)+'</text></g></svg>');
}
for(const entry of readingShelf){
  if(books.has(entry.id))throw Error('Repeated shelf entry');
  books.set(entry.id,{title:entry.title,author:entry.author,aliases:entry.aliases||entry.series||'',text:true,prose:entry,
    get titleCard(){return printJacket(entry)},stories:entry.parts.map(part=>part[0])});
}
// END print shelf
// BEGIN image editions
// An image edition shares the shelf shell, not the all-text download.
// The budget is in bytes, not page counts: one large spread may cost several pages.
const comicReader=(()=>{
  function windowFor(spec,page){
    const wanted=[page],size=i=>spec.pages[i-1][1];
    let left=Math.floor(spec.limit/3),right=spec.limit-left-size(page);
    for(let i=page+1;i<=spec.pages.length&&size(i)<=right;i++){
      wanted.push(i);right-=size(i);
    }
    for(let i=page-1;i>0&&size(i)<=left;i--){
      wanted.push(i);left-=size(i);
    }
    // Fetch the first two following pages before alternating sides.
    return wanted.sort((a,b)=>Math.abs(a-page)*(a<page?2:1)-Math.abs(b-page)*(b<page?2:1));
  }

  function reserve(slug,spec,status){
    const key='library:pages:v1:'+slug;
    let enabled=true,stopped=false,turn=0,bg,anchor=0;
    try{enabled=localStorage.getItem(key)!=='off'}catch{}
    const db=new Promise((resolve,reject)=>{
      const r=indexedDB.open(key,1);
      r.onupgradeneeded=()=>r.result.createObjectStore('pages');
      r.onerror=()=>reject(r.error);
      r.onsuccess=()=>resolve(r.result);
    }).catch(()=>null);
    async function stored(n){
      const conn=await db;
      if(!conn||stopped||!enabled)return;
      const row=await new Promise((resolve,reject)=>{
        const req=conn.transaction('pages').objectStore('pages').get(n);
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      });
      const [hash,bytes]=spec.pages[n-1];
      if(row?.hash===hash&&row.blob.size===bytes)return row.blob;
    }
    async function load(n,signal,force=false){
      if(!force){
        const found=await stored(n).catch(()=>null);
        if(found)return found;
      }
      const [hash,size]=spec.pages[n-1];
      const integrity='sha256-'+btoa(String.fromCharCode(...hash.match(/../g).map(x=>parseInt(x,16))));
      const r=await fetch('/audiobooks/comics/'+slug+'/'+hash+'.webp',{
        cache:'no-store',redirect:'error',credentials:'same-origin',integrity,signal
      });
      if(r.status!==200)throw Error('Page not available');
      const blob=await r.blob();
      if(blob.size!==size)throw Error('Incomplete page');
      return blob;
    }
    // Only the current window can commit. A late fetch, even from another
    // tab, must not put evicted pages back or undo an explicit removal.
    async function write(id,action){
      const conn=await db;
      if(!conn||stopped||turn!==id)return false;
      return new Promise((resolve,reject)=>{
        const tx=conn.transaction('pages','readwrite'),store=tx.objectStore('pages');
        let accepted=false;
        tx.oncomplete=()=>resolve(accepted);
        tx.onabort=()=>reject(tx.error);
        const read=store.get('owner');
        read.onsuccess=()=>{
          if(!stopped&&id===turn)accepted=action(store,read.result);
        };
      });
    }
    async function save(page,blob){
      bg?.abort();
      const id=++turn;
      anchor=page;
      if(!enabled||stopped)return;
      const keep=windowFor(spec,page),saved=new Set(),owner=Date.now()+':'+Math.random();
      const row=(i,data)=>({hash:spec.pages[i-1][0],blob:data});
      const task=bg=new AbortController();
      const show=note=>{
        if(stopped||id!==turn)return;
        let a=page,b=page,bytes=0;
        for(const i of saved)bytes+=spec.pages[i-1][1];
        while(saved.has(a-1))a--;
        while(saved.has(b+1))b++;
        status(enabled,saved.size?'Pages '+a+'\u2013'+b+' \u00b7 '+(bytes/1e6).toFixed(1)+' MB'+(note?' \u00b7 '+note:''):note);
      };
      try{
        const ok=await write(id,store=>{
          if(!enabled)return false;
          const keys=store.getAllKeys();
          keys.onsuccess=()=>{
            // Moving through cached pages is not a reason to evict either
            // edge. Only trim once we actually have new bytes to put there.
            const adding=!keys.result.includes(page);
            for(const i of keys.result){
              if(i==='owner')continue;
              if(!spec.pages[i-1]||adding&&!keep.includes(i))store.delete(i);
              else if(i!==page){
                const r=store.get(i),[hash,size]=spec.pages[i-1];
                r.onsuccess=()=>{
                  if(r.result.hash===hash&&r.result.blob.size===size)saved.add(i);
                  else store.delete(i);
                };
              }
            }
          };
          store.put(owner,'owner');store.put(row(page,blob),page);saved.add(page);
          return true;
        });
        if(!ok){show('Storage unavailable');return}
        show('');
        for(const i of keep){
          if(saved.has(i))continue;
          if(task.signal.aborted)return;
          if(!navigator.onLine){show('Paused');return}
          const data=await load(i,AbortSignal.any([task.signal,AbortSignal.timeout(25000)]));
          if(!await write(id,(store,current)=>{
            if(current!==owner)return false;
            for(const old of saved){
              if(!keep.includes(old)){store.delete(old);saved.delete(old)}
            }
            store.put(row(i,data),i);
            return true;
          }))return;
          saved.add(i);show('');
        }
      }catch(e){show(e.name==='QuotaExceededError'?'Storage full':'Paused')}
    }
    async function set(on,blob){
      enabled=on;bg?.abort();
      const id=++turn;
      status(on,on?'Saving...':'Off');
      if(!on){
        try{
          if(!await write(id,store=>{store.clear();return true})&&id===turn)status(false,'Storage unavailable');
        }catch{if(id===turn)status(false,'Could not clear pages')}
      }else if(anchor&&blob)save(anchor,blob);
    }
    status(enabled,enabled?'Up to '+(spec.limit/1e6)+' MB':'Off');
    return {
      load,save,
      pause(){bg?.abort();turn++},
      toggle(blob){
        const on=!enabled;
        try{localStorage.setItem(key,on?'on':'off')}catch{}
        return set(on,blob);
      },
      change(e,blob){if(e.key===key)set(e.newValue!=='off',blob)},
      close(){stopped=true;turn++;bg?.abort();db.then(conn=>conn?.close())}
    };
  }

  // Keep the searchable layer separate from the image reserve. A query needs
  // one small, pinned file, never an image request for every match.
  const recentIndexes=new Map();
  async function readIndex(slug,spec,signal,onlySaved=false){
    const recent=recentIndexes.get(spec.index)?.deref();
    if(recent)return recent;
    const url='/audiobooks/comics/'+slug+'/'+spec.index+'.bin';
    const cache=await window.caches?.open('library:ocr:v1:'+slug).catch(()=>null);
    const saved=await cache?.match(url).catch(()=>null);
    if(!saved&&onlySaved)return;
    const response=saved||await fetch(url,{signal,priority:'low',redirect:'error'});
    if(response.status!==200)throw Error('Missing OCR layer');
    const bytes=await response.arrayBuffer();
    if(crypto.subtle){
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      if(Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')!==spec.index){
        if(saved)await cache.delete(url);
        throw Error('Incorrect OCR layer');
      }
    }
    const json=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const data=await new Response(json).json();
    if(data.version!==1||data.book!==slug||data.pages.length!==spec.pages.length)throw Error('Wrong scan');
    if(cache&&!saved&&!signal.aborted){
      try{
        await cache.put(url,new Response(bytes));
        for(const key of await cache.keys())if(new URL(key.url).pathname!==url)await cache.delete(key);
      }catch{} // Limited storage must not prevent online search.
    }
    const index=data.pages.map(preparePage);
    if(typeof WeakRef==='function')recentIndexes.set(spec.index,new WeakRef(index));
    return index;
  }
  const normalize=s=>s.normalize('NFKD').toLowerCase().replace(/[\p{M}'\u2018\u2019]/gu,'')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function preparePage(rows,i){
    const starts=[];
    let text='';
    for(const [j,row] of rows.entries()){
      if(j&&!/[\p{L}][-\u2010]$/u.test(rows[j-1][4])&&text&&!text.endsWith(' '))text+=' ';
      starts.push(text.length);
      text+=normalize(row[4]);
    }
    return {n:i+1,rows,starts,text};
  }
  function findLines(pages,term,limit=Infinity){
    const hits=[];
    for(const {n,rows,starts,text} of pages){
      let at=text.indexOf(term),i=0;
      while(at>=0){
        while(starts[i+1]<=at)i++;
        const first=i;
        while(starts[i+1]<at+term.length)i++;
        hits.push({n,boxes:rows.slice(first,i+1),snippet:rows.slice(Math.max(first-1,0),i+2).map(r=>r[4]).join(' ')});
        if(hits.length===limit)return hits;
        if(++i===rows.length)break;
        at=text.indexOf(term,starts[i]);
      }
    }
    return hits;
  }

  // Only consult already-opened editions in the shelf. Searching for a
  // title must never download an unrequested book or its text.
  const savedResults=document.createElement('section');
  savedResults.className='passages';savedResults.hidden=true;matches.append(savedResults);
  let searchTimer,revision=0;
  function searchSaved(query){
    const term=normalize(query),ticket=++revision;
    clearTimeout(searchTimer);savedResults.replaceChildren();savedResults.hidden=true;
    if(term.length<3)return;
    searchTimer=setTimeout(async()=>{
      const list=document.createDocumentFragment();
      for(const [slug,{comic,title}] of books){
        if(!comic)continue;
        const pages=await readIndex(slug,comic,undefined,true).catch(()=>null);
        if(revision!==ticket)return;
        if(!pages)continue;
        for(const hit of findLines(pages,term,3)){
          const b=document.createElement('button'),head=document.createElement('span'),clip=document.createElement('span');
          b.type='button';b.dataset.scan=slug;head.textContent=title+' \u00b7 Page '+hit.n;
          markMatches(clip,hit.snippet,fold(query).split(' ').filter(Boolean));
          b.append(head,clip);list.append(b);
          b.onclick=()=>switchBook(slug,{page:hit.n,scanQuery:query,line:hit.boxes[0][1]},true);
        }
      }
      if(list.childElementCount){
        const heading=document.createElement('div');
        heading.className='passage-status';heading.textContent='In scanned pages';
        savedResults.append(heading,list);savedResults.hidden=false;
      }
    },155);
  }

  const css=String.raw`
    body.ab-comic{overflow:hidden;--accent:light-dark(#835400,#ffdb45)}
    body.ab-comic main{position:fixed;inset:0;max-width:none;padding:0;overflow:hidden;user-select:none}
    .ab-comic #reader{position:absolute;inset:0;touch-action:none;cursor:zoom-in;overflow:hidden}
    .ab-comic #reader img{display:block;width:100%;height:100%;object-fit:contain;pointer-events:none}
    .ab-comic #reader.zoomed{cursor:grab}
    .ab-comic #reader.zoomed:active{cursor:grabbing}
    .ab-comic .ab-top nav,.ab-comic #page-tools,.ab-comic #page-message{
      border-radius:24px;background:color-mix(in srgb,var(--paper) 94%,transparent);
      box-shadow:0 1px 9px #0002,inset 0 0 0 1px var(--line);color:var(--ink);padding:2px}
    .ab-comic .ab-top nav{gap:0}
    .ab-comic #page-tools{display:flex;align-items:center;position:fixed;left:50%;transform:translateX(-50%);
      bottom:calc(21px + env(safe-area-inset-bottom));z-index:5}
    .ab-comic #page-tools.gutter{left:auto;right:calc(7px + env(safe-area-inset-right));transform:none}
    .ab-comic #page-tools button{cursor:pointer;display:grid;place-items:center;min-width:44px;height:44px;
      color:inherit;border-radius:22px;background:none;border:0;font:600 14px/1.25 system-ui,sans-serif;
      font-variant-numeric:tabular-nums;white-space:nowrap;touch-action:manipulation}
    .ab-comic #page-tools button:disabled{opacity:.3;cursor:default}
    .ab-comic #page-tools button:enabled:is(:hover,:focus-visible){background:var(--line)}
    .ab-comic #page-tools #page-count{min-width:84px}
    .ab-comic #page-tools button[aria-pressed=true]{color:var(--accent)}
    .ab-comic #page-message:not([hidden]){position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);
      max-width:89%;width:max-content;text-align:center;padding:6px 18px;font-size:14px}
    .ab-comic #page-message button{min-height:44px;color:var(--accent);background:none;border:none;font:inherit;cursor:pointer}
    .ab-comic .ab-front,.ab-comic footer,.ab-comic[data-clean] :is(.ab-top,#page-tools,#scan-nav){display:none!important}
    .ab-comic #scan-overlay,.ab-comic #scan-overlay span{position:absolute;pointer-events:none}
    .ab-comic #scan-overlay span{background:#ffce3470;outline:1.5px solid #dd7a00;border-radius:2px}
    .ab-comic #search-dialog{overflow-y:auto;scroll-padding-top:64px}
    .ab-comic #search-results button[aria-current=true] small{font-weight:700;color:var(--accent)}
    .ab-comic #search-results mark{background:#ffdd79;color:#302005;border-radius:2px}
    .ab-comic #scan-nav:not([hidden]){position:fixed;right:12px;top:calc(60px + env(safe-area-inset-top));z-index:5;
      display:flex;align-items:center;border-radius:22px;box-shadow:0 1px 9px #0003;background:var(--paper);
      font:600 13px/1.3 system-ui,sans-serif;font-variant-numeric:tabular-nums}
    .ab-comic #scan-nav button{height:44px;width:44px;background:transparent;border:none;color:inherit;cursor:pointer}
    .ab-comic #scan-nav svg{width:19px;vertical-align:middle}
    @media(min-width:1121px){
      body.ab-comic.ab-find main{left:320px;padding:0}
      body.ab-comic.ab-find #page-tools:not(.gutter){left:calc(50% + 160px)}
    }
    .ab-comic #chapter-list button{white-space:normal;line-height:1.34;border-bottom:1px solid var(--line)}
    .ab-comic #chapter-list button[aria-current=true]{color:var(--accent);font-weight:700}
    .ab-comic #page-jump{display:flex;align-items:center;gap:12px;margin:8px 0}
    .ab-comic #page-jump input{border:1px solid var(--line);color:inherit;background:none;border-radius:6px;
      font:inherit;min-width:0;width:6ch;padding:8px}
    .ab-comic #page-jump button{flex:1;text-align:right;color:var(--accent)}
    .ab-comic #page-jump small,.ab-comic #page-reserve small{color:var(--muted)}
    .ab-comic #page-reserve{display:flex;justify-content:space-between;align-items:center;gap:8px;
      min-height:48px;width:100%;font-size:14px;border-bottom:1px solid var(--line)}
    .ab-comic #page-reserve[aria-pressed=true] span{font-weight:650;color:var(--accent)}
    .ab-comic #page-reserve small{font-size:12px;text-align:right}
    .ab-comic #page-reserve[aria-pressed=true] span:before{content:"\2713  "}
    .ab-comic #page-zoom{width:min(34vw,136px);height:42px}
    .ab-comic #comic-credit{font-size:13px;color:var(--muted);margin:.75em 0}
    @media(min-height:660px) and (max-width:650px){
      .ab-comic:not([data-clean]) #reader:not(.zoomed){inset:calc(54px + env(safe-area-inset-top)) 0 calc(76px + env(safe-area-inset-bottom))}
    }
  `;
  function mount(d,slug,spot){
    const book=books.get(slug),spec=book.comic,total=spec.pages.length;
    const w=d.defaultView,$=id=>d.getElementById(id),reader=$('reader');
    const add=(root,tag,id,text='')=>{
      const el=d.createElement(tag);if(id)el.id=id;el.textContent=text;root.append(el);return el;
    };
    d.body.classList.add('ab-comic');d.title=book.title;
    add(d.head,'style','',css);
    const key='library:page:v1:'+slug;
    const valid=n=>Number.isInteger(n)&&n>0&&n<=total;
    const saved=Number(oldPlace(key));
    const start=valid(spot?.page)?spot.page:spec.sections[spot?.ch-1]?.[0]||(valid(saved)?saved:1);
    const contents=$('schedule-dialog'),settings=$('settings-dialog'),theme=$('theme-mode');
    const list=$('chapter-list'),form=d.createElement('form');
    form.id='page-jump';list.before(form);
    add(form,'label','','Page').htmlFor='page-number';
    const number=add(form,'input','page-number');
    number.type='number';number.inputMode='numeric';number.min=1;number.max=total;number.required=true;
    add(form,'small','','of '+total);add(form,'button','','Go').type='submit';
    const buttons=spec.sections.map(([n,name])=>{
      const b=add(list,'button');add(b,'small','',n);b.append(name);
      b.onclick=()=>{contents.close();open(n)};return b;
    });
    const dock=add(d.body,'nav','page-tools');dock.setAttribute('aria-label','Page controls');
    const prev=toolButton(add(dock,'button'),'Previous page','m15 18-6-6 6-6');
    const count=add(dock,'button','page-count');count.title='Go to page';
    const next=toolButton(add(dock,'button'),'Next page','m9 18 6-6-6-6');
    const zoom=toolButton(add(dock,'button'),'Zoom','M21 21l-4.35-4.35 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M7 10h6M10 7v6');
    dock.append($('ab-share'));
    const note=add(d.body,'div','page-message');note.setAttribute('role','status');
    const info=add(note,'span'),retry=add(note,'button','','Retry'),back=add(note,'button','','Saved page');
    const display=settings.querySelector('.ab-display'),size=display.querySelector('.ab-size');
    size.replaceChildren();add(size,'label','','Zoom').htmlFor='page-zoom';
    const slider=add(size,'input','page-zoom');slider.type='range';slider.min=1;slider.max=5;slider.step=.1;slider.value=1;
    theme.value=oldPlace(key+':theme')||'system';
    theme.oninput=()=>{
      d.documentElement.dataset.theme=theme.value;
      try{localStorage.setItem(key+':theme',JSON.stringify(theme.value))}catch{}
    };
    d.documentElement.dataset.theme=theme.value;
    theme.dispatchEvent(new w.Event('change',{bubbles:true}));
    const reserveButton=d.createElement('button');reserveButton.id='page-reserve';display.after(reserveButton);
    add(reserveButton,'span','','Cache nearby pages');
    const status=add(reserveButton,'small');status.setAttribute('role','status');
    let paused=false;
    const cache=reserve(slug,spec,(on,s)=>{
      paused=on&&s.endsWith('Paused');
      reserveButton.setAttribute('aria-pressed',String(on));status.textContent=s;
    });
    add(settings,'p','comic-credit',spec.credit);
    let current=0,target=start,task,blob,img,disposed=false;
    let scale=1,x=0,y=0;
    const imageUrl=n=>{
      const url=new URL(location.href);url.searchParams.delete('start');url.searchParams.set('book',slug);
      url.hash='page='+n;return url.href;
    };
    const share=()=>({kind:'Page',label:'page '+(current||target),href:imageUrl(current||target)});
    bookSpots.bindShare(d,book,()=>null,share);
    const here=()=>!disposed&&w.frameElement?.isConnected;
    const release=el=>{if(el)URL.revokeObjectURL(el.src)};
    function clean(on){d.body.toggleAttribute('data-clean',on)}
    function draw(){
      if(!img)return;
      const a=reader.clientWidth,b=reader.clientHeight,fit=Math.min(a/img.naturalWidth,b/img.naturalHeight);
      dock.classList.toggle('gutter',a-img.naturalWidth*fit*scale>2*(dock.offsetWidth+25));
      const bound=(v,len)=>Math.sign(v)*Math.min(Math.abs(v),Math.max(0,len*.5));
      x=bound(x,img.naturalWidth*fit*scale-a);y=bound(y,img.naturalHeight*fit*scale-b);
      img.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
      const layer=$('scan-overlay');
      if(layer){
        const width=img.naturalWidth*fit*scale,height=img.naturalHeight*fit*scale;
        Object.assign(layer.style,{left:((a-width)/2+x)+'px',top:((b-height)/2+y)+'px',
          width:width+'px',height:height+'px'});
      }
    }
    function magnify(f,dx=0,dy=0){
      const old=scale;scale=Math.min(5,Math.max(1,f));slider.value=scale;
      x=dx-(dx-x)*scale/old;y=dy-(dy-y)*scale/old;
      reader.classList.toggle('zoomed',scale>1);zoom.setAttribute('aria-pressed',String(scale>1));
      draw();
    }
    function controls(){
      count.textContent=(current||target)+' / '+total;
      count.setAttribute('aria-label','Go to page, '+count.textContent);
      prev.disabled=target<=1;next.disabled=target>=total;
      const index=spec.sections.findLastIndex(([n])=>n<=(current||target));
      buttons.forEach((b,i)=>b.setAttribute('aria-current',String(i===index)));
    }
    function message(label,failed=false){
      info.textContent=label;retry.hidden=!failed;back.hidden=!failed||!valid(current||saved)||(current||saved)===target;note.hidden=!label;
    }
    let waiting=0,retryAt=0,delayMs=2000;
    async function open(n,hit=null){
      if(!valid(n)||!here())return;
      wantedHit=hit;
      task?.abort();cache.pause();target=n;controls();waiting=0;paused=false;
      const controller=task=new AbortController();
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]);
      message('');
      if(current===n){showHit(wantedHit);cache.save(n,blob);return}
      const timer=w.setTimeout(()=>message('Opening page '+n+'...'),220);
      let page;
      try{
        const data=await cache.load(n,signal);
        if(controller.signal.aborted||!here())return;
        page=new w.Image();page.alt=book.title+', page '+n;page.draggable=false;
        page.src=URL.createObjectURL(data);await page.decode();
        if(controller.signal.aborted||!here()){release(page);return}
        reader.replaceChildren(page);release(img);img=page;
        current=n;blob=data;delayMs=2000;controls();magnify(1);message('');showHit(wantedHit);
        if(!index&&!loading)loadIndex();
        const href=imageUrl(n);
        history.replaceState({...history.state,savedText:null,resumeHere:href},'',href);
        try{localStorage.setItem(key,String(n))}catch{}
        cache.save(n,blob);
      }catch{
        if(page!==img)release(page);
        if(here()&&!controller.signal.aborted){
          message('Page '+n+(navigator.onLine?' unavailable.':' not saved.'),true);
          if(current)target=current;
          controls();clean(false);
          waiting=n;retryAt=Date.now()+delayMs;delayMs=Math.min(60000,delayMs*2);
          retry.onclick=()=>open(n,wantedHit);back.onclick=()=>open(current||saved);
        }
      }finally{w.clearTimeout(timer)}
    }
    reserveButton.onclick=()=>cache.toggle(blob);
    prev.onclick=()=>open(target-1);next.onclick=()=>open(target+1);
    zoom.onclick=()=>magnify(scale>1?1:2.5);slider.oninput=()=>magnify(Number(slider.value));
    function jump(focus){
      number.value=current||target;contents.showModal();contents.scrollTop=0;
      if(focus){number.focus();number.select()}
      else if(current>1)buttons.find(b=>b.getAttribute('aria-current')==='true')?.scrollIntoView({block:'center'});
    }
    form.onsubmit=e=>{e.preventDefault();contents.close();open(number.valueAsNumber)};
    count.onclick=()=>jump(true);$('schedule-open').onclick=()=>jump(false);
    $('settings-open').onclick=()=>settings.showModal();
    for(const b of d.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();

    const search=$('search-dialog'),query=$('search-query'),results=$('search-results'),summary=$('search-status');
    const desktop=w.matchMedia('(min-width:1121px)'),lifetime=new AbortController();
    query.placeholder='Find in scanned pages';query.setAttribute('aria-label',query.placeholder);
    const nav=add(d.body,'div','scan-nav');nav.hidden=true;
    const before=toolButton(add(nav,'button'),'Previous match','m18 15-6-6-6 6');
    const position=add(nav,'span');position.setAttribute('role','status');
    const after=toolButton(add(nav,'button'),'Next match','m6 9 6 6 6-6');
    const clear=toolButton(add(nav,'button'),'Dismiss highlights','M6 6l12 12M6 18 18 6');
    let index,loading=false,wantedHit,hits=[],selected=-1,rendered=0;
    async function loadIndex(){
      if(index||loading)return;
      loading=true;summary.textContent='Opening searchable text...';
      try{
        const pages=await readIndex(slug,spec,AbortSignal.any([lifetime.signal,AbortSignal.timeout(30000)]));
        if(!here())return;
        index=pages;
        const fromShelf=spot?.scanQuery&&!query.value&&current===start&&target===start;
        if(fromShelf)query.value=spot.scanQuery;
        find();
        if(fromShelf)showHit(hits.find(h=>h.n===start&&h.boxes[0][1]===spot.line));
      }catch{
        summary.textContent='Search unavailable. ';
        add(summary,'button','','Retry').onclick=loadIndex;
      }finally{loading=false}
    }
    function resetHit(){
      wantedHit=null;selected=-1;nav.hidden=true;
      $('scan-overlay')?.remove();
      results.querySelector('[aria-current]')?.removeAttribute('aria-current');
    }
    function showHit(hit){
      resetHit();
      if(!hit||hit.n!==current||!hits.includes(hit))return;
      selected=hits.indexOf(hit);nav.hidden=false;
      position.textContent=(selected+1)+' / '+hits.length;
      before.disabled=after.disabled=hits.length===1;
      const row=results.querySelector('[data-hit="'+selected+'"]');
      row?.setAttribute('aria-current','true');
      if(search.open)row?.scrollIntoView({block:'nearest'});
      const layer=add(reader,'div','scan-overlay');
      layer.setAttribute('aria-hidden','true');
      let left=10000,right=0,top=10000,bottom=0;
      for(const [l,t,r,b] of hit.boxes){
        Object.assign(add(layer,'span').style,{left:l/100+'%',top:t/100+'%',width:(r-l)/100+'%',height:(b-t)/100+'%'});
        left=Math.min(left,l);right=Math.max(right,r);top=Math.min(top,t);bottom=Math.max(bottom,b);
      }
      // Enlarge a small caption but never crop the matching passage.
      magnify(1);
      const a=reader.clientWidth,b=reader.clientHeight,fit=Math.min(a/img.naturalWidth,b/img.naturalHeight);
      magnify(Math.min(2.5,a*9000/(fit*img.naturalWidth*(right-left)),b*6500/(fit*img.naturalHeight*(bottom-top))));
      x=(.5-(left+right)/20000)*img.naturalWidth*fit*scale;
      y=(.5-(top+bottom)/20000)*img.naturalHeight*fit*scale;draw();
    }
    function choose(i){
      if(!hits.length)return;
      const hit=hits[(i+hits.length)%hits.length];
      if(!desktop.matches)search.close();
      open(hit.n,hit);
    }
    function showRows(){
      $('scan-more')?.remove();
      const end=Math.min(hits.length,rendered+40),tokens=fold(query.value).split(' ').filter(Boolean);
      for(;rendered<end;rendered++){
        const i=rendered,hit=hits[i],b=add(results,'button');
        b.dataset.hit=i;b.onclick=()=>choose(i);
        if(selected===i)b.setAttribute('aria-current','true');
        add(b,'small','','Page '+hit.n);
        markMatches(add(b,'span'),hit.snippet,tokens);
      }
      if(rendered<hits.length)add(results,'button','scan-more','More results').onclick=showRows;
    }
    function find(){
      if(!index)return;
      resetHit();results.replaceChildren();search.scrollTop=0;rendered=0;
      const term=normalize(query.value);
      hits=term?findLines(index,term):[];
      summary.textContent=term?(hits.length+' passage'+(hits.length===1?'':'s')+' in scanned text'):
        'Search '+total+' pages. OCR may misread some words.';
      showRows();
    }
    function showSearch(){
      clean(false);
      if(!search.open){
        d.body.classList.toggle('ab-find',desktop.matches);
        if(desktop.matches)search.show();else search.showModal();
      }
      query.focus();query.select();loadIndex();draw();
    }
    function resizeSearch(){
      if(search.open&&desktop.matches!==d.body.classList.contains('ab-find')){
        search.close();showSearch();
      }
      draw();
    }
    query.oninput=find;
    query.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing){
        e.preventDefault();choose(selected<0?(e.shiftKey?-1:0):selected+(e.shiftKey?-1:1));
      }
    };
    search.onclose=()=>{if(!search.open){d.body.classList.remove('ab-find');draw()}};
    $('search-open').onclick=showSearch;
    before.onclick=()=>choose(selected-1);after.onclick=()=>choose(selected+1);
    clear.onclick=()=>{resetHit();magnify(1)};

    const fingers=new Map();
    let drag,pinch,lastTap,delay;
    function center(pt){
      const r=reader.getBoundingClientRect();
      return {x:pt.x-r.x-r.width/2,y:pt.y-r.y-r.height/2};
    }
    function pair(){
      const [a,b]=fingers.values();
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,len:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    reader.addEventListener('click',e=>e.stopPropagation());
    reader.onpointerdown=e=>{
      if(e.button!==0)return;
      reader.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      drag={x:e.clientX,y:e.clientY,left:x,top:y,swipe:fingers.size===1&&scale===1};
      if(fingers.size===2){pinch=pair();lastTap=null;w.clearTimeout(delay)}
    };
    reader.onpointermove=e=>{
      if(!fingers.has(e.pointerId))return;
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(fingers.size===2){
        const to=pair(),c=center(pinch);
        magnify(scale*to.len/pinch.len,c.x,c.y);
        x+=to.x-pinch.x;y+=to.y-pinch.y;draw();pinch=to;
      }else if(fingers.size===1&&scale>1&&!pinch){
        x=drag.left+e.clientX-drag.x;y=drag.top+e.clientY-drag.y;draw();
      }
    };
    reader.onlostpointercapture=reader.onpointercancel=e=>{
      if(fingers.delete(e.pointerId)&&!fingers.size){pinch=drag=null}
    };
    reader.onpointerup=e=>{
      if(!fingers.delete(e.pointerId)||fingers.size)return;
      if(pinch){pinch=drag=null;return}
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(drag.swipe&&Math.abs(dx)>44&&Math.abs(dx)>1.3*Math.abs(dy)){
        w.clearTimeout(delay);lastTap=null;open(target-Math.sign(dx));return;
      }
      if(Math.hypot(dx,dy)>9)return;
      const pt={x:e.clientX,y:e.clientY},c=center(pt);
      if(lastTap&&Math.hypot(pt.x-lastTap.x,pt.y-lastTap.y)<36){
        lastTap=null;w.clearTimeout(delay);magnify(scale>1?1:2.5,c.x,c.y);return;
      }
      if(scale===1&&Math.abs(c.x)>.30*reader.clientWidth){
        w.clearTimeout(delay);lastTap=null;open(target+Math.sign(c.x));return;
      }
      lastTap=pt;w.clearTimeout(delay);
      delay=w.setTimeout(()=>{lastTap=null;clean(!d.body.hasAttribute('data-clean'))},260);
    };
    function keydown(e){
      if(shelf.open||!here()||document.querySelector('dialog[open]')||d.querySelector('dialog[open]:not(#search-dialog)'))return;
      if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='f'){
        e.preventDefault();showSearch();return;
      }
      if(search.open&&e.key==='Escape'){e.preventDefault();search.close();return}
      if(search.open&&!desktop.matches||e.altKey||e.metaKey||e.ctrlKey||e.target.closest?.('input,select,textarea'))return;
      const turns={ArrowLeft:-1,ArrowRight:1,PageUp:-1,PageDown:1};
      if(Object.hasOwn(turns,e.key))open(target+turns[e.key]);
      else if(e.key==='Home')open(1);
      else if(e.key==='End')open(total);
      else if(e.key==='+'||e.key==='=')magnify(scale+.5);
      else if(e.key==='-')magnify(scale-.5);
      else if(e.key==='0'||e.key==='Escape'){resetHit();magnify(1);clean(false)}
      else if(e.key==='g')jump(true);
      else return;
      e.preventDefault();
    }
    function online(){
      if(waiting)open(waiting,wantedHit);
      else if(current===target&&blob)cache.save(current,blob);
      if(search.open&&!index)loadIndex();
    }
    // Firefox can resume a service-worker tab without an online event.
    // Poll the flag, not the network. Retry a requested page with backoff.
    let connected=navigator.onLine,lastSave=0;
    const check=()=>{
      if(d.hidden||!here())return;
      const restored=!connected&&navigator.onLine;
      connected=navigator.onLine;
      if(!connected)return;
      if(waiting&&(restored||Date.now()>=retryAt))open(waiting,wantedHit);
      else if(paused&&(restored||Date.now()-lastSave>=15000)){
        lastSave=Date.now();paused=false;online();
      }
    };
    const monitor=w.setInterval(check,1500);
    const change=e=>cache.change(e,blob);
    const hooks=[[window,'keydown',keydown],[d,'keydown',keydown],[w,'resize',resizeSearch],
      [window,'online',online],[d,'visibilitychange',check],[window,'storage',change]];
    for(const [node,event,fn] of hooks)node.addEventListener(event,fn);
    d.addEventListener('ab:unmount',()=>{
      disposed=true;lifetime.abort();task?.abort();cache.close();release(img);w.clearTimeout(delay);w.clearInterval(monitor);
      for(const [node,event,fn] of hooks)node.removeEventListener(event,fn);
    },{once:true});
    open(start);
  }
  return {mount,searchSaved};
})();
for(const [slug,entry] of [["watchmen",{"title":"Watchmen","author":"Alan Moore & Dave Gibbons","aliases":"John Higgins graphic novel comic DC Comics","cover":"data:image/webp;base64,UklGRpwdAABXRUJQVlA4IJAdAAAwcACdASrIADQBPmEsk0akIqGhJ7IakIAMCWZu/HyZVOQBhPr35Vd71k3uH5I/3j9jvlyrD9r/t/6I/uH7RfKjtd608wPmH/Xf4X9wv7p/////9yv7t/uP7H+13yZ/TP+b9wX9Uf9p/dP3F/t/xh+pX90fwz+AP9F/rX+9/zH74fLp/pf2h9zX9b/1X/Z/z3wAf0v+n/8/11PY7/cz2Df55/nv/n6537bfDD+137S+0n/8NY08k/3LtO/wH5e/2P1T8sHsTxj5o0TX499s/3H+B/dH44f0P+t/FX0T4BH5J/Qv8F+aH5kch8AL82/mv+Y8R7/O9D/sV7AH6l/6PkZPtX/I+gD7Bv4//Yv+T/oPyk+Q//e/1X5be7z6p/8/+j+BL+Y/2v/q/3H21PYr+6fsW/sAWBrdlxHDscWM7bIfHXMPwgSek11/KuvSWo/1NpVLoGU0WC8FwQbydqj1w7dBZX8eLcr1xkIBvTydA3apD//wOFjSORLYMqAxpPvSW0DNahtWLrVQCc7GnvoIP+sExDjGdR2S/Uzkhf4DtTS06+6WhN3PnXrQ7+SXddSlYSPCxU0dJIur+U0uN4iqC6VKecx4RvkbxHDGCa0Ez4BNzBLfvSjcU0dOBTEXnU89bkZ7AO3LPMsc91/vLJHbsJX9FyfheXmk73CeSDQ4tDhc8uSnWBofQunvbBPxcR+KiMa1a2Z+0kotpMuhWYbimp2Hp8ByzhAMtsAmrKgO8P/kQd5jnjEQWiOSlJUs3V2B73RVyGBTBzUrnZDl1WsXjhM6SfNsGPOmVbAJdUIFRCyvkjdmLDlFjf3Rt+b9pakQM9ocDNyzFfClWANgdofuy47IVnP+XBZV3pxmV9Yn6VIChNSMGyAFuwyy4KUTvEJ6QZXC4X56rlG2DmQqp836fZ9/uk/Y4Mvg7YJPd0TG/+rzbCPTrl5QFOjn6MHx8nkCSZgM8EY3C12y0Ke+KT1oIMrn65FYSobIZDGeQNLAGP25yPJ2A2va9AY7abg3WNsQ7z6qxp17UasXVzPVUUph6OExb+hfnm4xZhi0tYyeDuSQgM72moc0gr4rI9yXsh9uOvm3QNnZR9NeE6JeZnjhPVBE5U0kF9E3/+VLcawTbDbwrEeWlnsPXqfKR6TdT4TdbCrDxPNvQqcpX4uzObuhoErCxtnqyyI30UCB3/BHZybMYDuC74qndf11rTgA/uzLAVZzMqcdSx1r6/YjuG1lsudqCP+EoFQvnKP5DLG4PLM6OKxr3GxHcMSrPdcYxifL+GK47J7G91sGw5/b4H/050BgFBR1qb6h8HJBSpcAsGcr0Z/2FeI28vErnXfb3j7hKuUxEc9KJ4DYjILqbleTAjTv+7emEHPkdgbhs/UzKzUhU92TpsGd5Rfw84//paC/JryB36LGF+un6aTWt/WANqJcIfnOokf42aIf4OzqJcf3971xieAlduNyMLIRyw8eAbeRHfjbXO3izkJ9/j3ujgXa61SnMP0QsMdLhWK+19Flzzjh4ivqwMu/BIFf44igi7m3RAlzjiL/M6p4dyjOD2eVB3Nzmk+eX0aLSIXffLoIiJceEzXHtqaS7xwKxE7eHKa/WqlO9FKZd/7iYUj9R9ON8UVd+l51/jjRaJLa4SIgaIj8JydbxFopQWfx9wYI+wG+50CrnM7EBPY6HnXvpEUdlbo9eH/d4oBQYcisT9u1cV53EzXrqA7+yiHV62RQ55VqlRk7W5CjUpu7DbXQeD4Q5y/2USW3ZQJ/0iVTDlQTaYBkf875TPhvQwc8ZAJUC9lPes8bXcY9Dm1HXcOLorC41Bts94WC3g5nMcJ7U6ML0b9BeY1R8JxOadG2afwjhm5QrL+qkpVAuPCOnb2nfQFdzHLEjanafIcm2S8Co81FWO2rKmC0f/KH3WYqXb8+WQxwUPOsn5rOoZOE9f3df7Ht3bF35tqPfOjpRbQ3pRjj+zlvc67sw/c2MAAmw88L4tMpzC5OhSqOYC+nILAJ3Typ84i40IrVsDvBbSVAkutaaIVQjRNG3h24dm2SztiUabOm9jAhLZmbMc22TJPivuCCZQ8MJYv1gplRP1xyoijZ26bhTG6KuSxJ9rDGMKB5mNZPIdO7IkNCXDyxCdU4olQxE+5DDx2F5Sl6vWxLwdBh6FMFlHm3y0KFAn7pkqt4nKMhhmp+/r/y5EfFZ9igdXWOuuaKWWu3/NFMUU2VJyeZ1cIqO8StlQdntD/+Zr/dx1B8tuL7uehpAGLxHFc2dYjsLG+kbAzZa7ACXu4fN9AEnBuzAVo5CQekLSNEs+VkL2CwBp/27aPLt+FJSMI2vxwXMZ8/rsOyMg4h6ZSp196D9JwVTvo6+OUSjr8GXyaDELjcFndM2aitJgoWRJr8UNB5Pklub0JdyrSdwzBOwjjmiuF7CO/J45c8BAYpI7mCxQBmt3mRT+TipAUzuuFteUhq/KQCZ/f6W/x88jh8dftDDvFv5w5eTJM7DJj6PS6fLYENjtPVzRaWvvz5n42eJRb8lv/qYgbTYvtTaTS7pItuTohM8PpY7BWyhjGBSVV6YcrNCzvc5ErcKBDdib+TkK8fHzAp6XfXaeWmsqGUWPBXa4w6ftyATvSbhzLCiKPzLEBL/AvAYVFaPkuNZmEEpeGMhX84onCVGyc/Kff4AwPi81CvY50Nmrq8ZQyeOiT0ejZebwOkPVF8FVlcVAsM/EZDdh/TH5KZNNoYL2eC4EUOBPJ8HO3TcLpb6AV2+1wz41TIX60J7iN5W0bgDbl3BZHFj4PSlEgelq+vRj7GJimZsCF6Ef/mBF+yvdtLNsJLAF0DjSwmykGcW9LfwA8OemKbBZD6ORZLiUD60jPCe7qrzNhg5LvrJMUfUWchJ2FeAgOohE7YOyjMB35o3ru37E4MSGIynoaTIjoW0svQdPn5fidW6pga/ADV/chwOifQ4D6fK7pqcyGmLtJ3m+BEXmcJTYadrT17VDr72Q6e1skvwjoWD7I/+5aEouNM/xHNmx8aL3g0RW9fPnc1yy50EDUBHWjSLj25KWjwBv75XH+LR2z0GDaStOy9WJ+lhq4DqDO/Eqz8+FJxK9nks4wJn+hwPgVynHftFeghivD9Huvqi5SinM5bqf/6snZZj2kTqt/ngcNOJNIeh31lsELvVb3rfLGtAeo4tTo3zE16eUgsYaHiPiulqK093aBzDbfLwLRGxy5GdTELHzQXv2JIaD66GfE6rmhcHrga9gIdgG3fvI+Y22rl+DHkLnYCU26E2gV0znj993AZcPswBGpdX6KF46nNwkmw0Cer+JokS8OksJNDzUtdxjS7YJAkGiaRa52FcKKqHc0vo4TMCNNPKY4wgfaayM7EGw4e1mIaLw824XH1ebxwyg4NO/DuiwxSp8cxwZ8OH4kBaNb97s1v9Kkfi/2cqL56ubqHEUdFwh5soDkH3pCLrpzR/ZqCC6PLAriplYBYKnEdgZOgjC6lUihNhesQ9ljUbl+Nh8bdj6QUxn6yjKuuoNqbGUjV6A4rthR28IWf5s9UQQq8D4JWFWGiVD03EqmozB6oaUAzvnb7Np/g5vmfqhR3UbHQRg0pYO686EYpiRcKDBNhN2o5UtI3i0mshAHO2kkhsSlkJH0FtCafyWZ7nIG/TuJztRn/9R6BAe0AruTEol3avxf6M7W5ZaP4PedGEArvplmyahzw3grhQ/LyEmKSOrwg8d1Jn+iYaLKwshqBGpjRSmPpaLoaTtp4zoBRIn52UeEkbmjdy5Sa8VpOw1EDQwNWx/MWudZvpkia5UTTeiaci6NRq/bOH9dUuq7uHtWJQcgVPqLPaUIKuuouJg7susCuHPIoTCvsw8q0I8x5kGqjrMygp5TS1oLo1nI/Xc7U9ExKhIiKx6sEsqxMC8A7TD1PtUevBATHfebYN/+9DEb8PVFnQowtrRXpUU/Qm9budI9NNhFWFYRX3zK0RMlrmcRWxAlgtfyZ+qRL2IVLNa86MCzYZH/Jd75ceUfw39Lyw/m8I4vh3jyTilBHLD+KQkXwVcOilYTKOECXm8Cv+28lY/v+Jpqycyo4w+6IEJzO5tVIWTt+G0YgQVfIBPg7gEXMUpQAdK+sHsS1jE2kJYCip3lucfeZzCGDkHfpnoMz6jWqyV+8XBrYi3OblhjWALho0EefNNypMX91Z57ClBQIDnVvTaGO4sbFtkEOTsIqHAQOqxJiI9z85sA+wqk29T4S3H1uvHqFlLi0KgXX9jy+gffBSBy3rO59NNEuuHwM598cw8xuhWpx52XIIOQdQIDUkdGKOT8O2hEWHOZUUIrUOmvexJQE0uWUjnFv6OXK+KaDRUtmQzyIM+loRZNHUhr4esCbGd4s6oEoqOOfrU7y+Hj+tdhbsog5uuGP7BTrfWImr+ns/FIDSZfbReqeboAu/dWwQwibPJtcyJ6+a4y+ecd5o583Ap6iZmnm6Y5HLP32IfiFzWiq3Hdtpr4n24b1vbLDSK2mQCQzSkRMRoGmQ9gH87kGD8QceLjqfYI0F4t0xfWPyFi5V8H5RVJbTNzWEXHG1sXY/lWZUDSIPxMmrUmIrnYCGRNyhS9NoxCGpW/m+HQ0V5ToLXmCyBIXdixrtaEmUT7DYH1ZXuDCC+S/D3x/uu+36kuZR62whYozngjsieiEvx1FfnElQ/P8PgvMaIH5Pcm+q/Ma9Jpx5K5l3DAoqVCcfNK/Ay13NcSM1XPuKTeGkJNiV9fiNPIIZoLdfPnO/YzCu0IsFVCHHphR0lEQuO+LPIcGpfob3nIDtAKeZUNEPHxCszYbX4gZSgbs9p5abB2M+BjkfdMaGfZDzN7EtwXvg+sN4o05kmOVdOFeY3e4AFh06sbEvZHFQ/4p9WMZpz9PcNqWsX2cbcE+8Aep8C07meNkWK+oG7/56o6rpX9t0/bYlL3v2YTG4o86UDZyTWetL/rgUNnEfZZVNOlV+BwM+Had1/bvv10SBN3ENjS2CknyqRNfOO9W9c9BUhhSN5DzclRaEjaudaCSOMSKnLOP/spwMNEwE2SszHr8HY8IJyYmWfSeJnn2KGMTxxE9rBH1Q1AEl9ASMUFVsZt3E7rvOvGik7ckCOJSJzkqRGnPAPyyj2v4FMWS20YC9Q8UY6ocWHKt1cgBEysQXEisNI9q9topx8XKizWBtualmhF8P1HRtvXjtnHAOma6Z69zysCcJ+SiW+/mvtSybo0X5VDIZAE5EQ9I7GRs7WY6KXLG1iWbGP3pTuVqwcqUnhF+ZpYg/jQtx+92WlZoYsenkdCm6m1Pvfxf718I4rIX3Vc80attBWAwvtf7XlH/V5H9J6gBrvJx48y/aLn3aO4g4/MzDKuZyKiGoyh+xz5iq0oP1Pmu+etvvI3EtL0hR52iDP4bQjMfIDxbXswlFRdD3uVnmg+Yt+66Bibe3G2JAGoDhvlx4BWV32nZb7qqzg/pKy/hopGelou7d5J0t+NePRudynoHPyxR65LXHLhkZTAfuL1qVmAFZrreDV/1nzyFUwrAGQ3JznoFqsp0vrvDDw6vpT7ZqynrKMXnfUkZwqbvkpR7HhKWPI/8jLDzjECm/i32v9+ZJF7SlgQPq9rjfwyYr7EY7kpjDKyqD3sUrzLvCIsLudYXHlz8mmTubveYuIqCKiA/kw6dGEA+POD5EALMWyiB+lLL2RIRqCnkVVnS1T2veSdvgJAAiGHG+9DR2mDE9BIKmcbsiLZTDtgl3bYzcM0N/wAHzG9vGVZjYw/MbMP5QV5dO+W3U9lCsNI2BQ5qfqreZCgSefgF9FMvYymzC4k9AVnK6CxzQTB6z3fp1xmb0vswsGH6Up+YLK0vI0hB2PWqPQgdfsGl/HEnQM8YugR3tqQewvvko41OA44mog6fu+7bt1xrbBcNvyURwqh/NhXNKTN+dbAYEZivux3wJf+4gaZHjclbcRrFGkQ2bM2JuK/a4HIYsAc80KMnoRvZcqYUXN6rDHus7M6xgAdKJo1cPlN0G/T37tWoOwlbY0p2FQZ5K1s8nmxskOlgK77UiHoSknjLOlf8PS+UJDq4ndos+OQs1r3BfcLQfd0iA9+hTazxGRTXEJNSqIbGj36IIsWSOEsEnR39ncwrRQgKslcjxXJaf/M33iZDBH0TQ41hv0uW2SYAaS7KsxotqtLIv1iPkTrFSBbtZ/QBtxN1Zjee86qWFUGJz5u80rvYUxJsRF4Jnnsca1Mr6fKk58QoReOSEx/saoi6CSPbCoRduX1xr5f2c9hVBrsel0oXFziZLlq1sUgNgbXEhID+qC38bdDQ4kyViqQK1Y09jllWpPJw8j9fp/GYe+t/moKIgn60Wxzpf8robzFZTSKkyq6X+Q8GLjGYAHiC6PFhP9VawfYLUCeRc/pWvQ/0EkxvgpDBQ9v40pNOOAwc78mtXJGbYb17ve1wj8OLBN9w4WVV6BV3tTTgL0PZA6ejg2VoQJ874+CKWDGeMtc4mLNkrzTM0C0Z7nRWUjGsh2GmrO7DfkYJxhndClMkwfbdi/P16i8xogh8l71g6dERKu4L7WDM82Kbn/xM2sp5mtx8pnBPutloPF9G2g+glGC/we0nx9cLa60dDzvOXLUvIeCu7/bhWS0q+Dyg7a1s9J8A4wEkSve+CikJkgBp2kcK2uGwG4J8NuFcsMWakBLlUWkkf0jZw2scebSQCXJVTvCf2fMeyYjEUKkwXnVvTmIxiGbJX5ol5xjRe3Jl5JHMnsqWhX+OcYlR0Msv5waxu7Kj3OIy8caAREz2Yf9JK27Z71EKKbootWSe81tQzJ2x0G/SD0fhZaDbQrxz/V2AoeBYY6EsfpfpInO5aGXLUq8H4CC5kFPmMSwdopHiicA/lrQ4RZgCd3OfrfgblP55HrkefT680fMA3ogbDlyyiIAGbG4xjMrEXB8bNS6seVSaSW5BUzVpmxAiuLecZBAay2jy7S9JS3SgXu/XztpfSluDLQ+yux2/9n5ggH0BOKTzwKdv+8xxKsSB8FMkhjLYtMuhelrLdx8iQivpJvmt3IrVj1Q7pnp08hSskb/hTwTfVKQI1Ivat+j81yq+3G4FflmU/OeRmEXUEFwo1Xq3abeeef9aX38EBFCnS3fu3m1Ha5G6a33qRuNfuLz9RGisMjxgr1fe+1V1e3+FNpOU3tuRyUh/kikWP4SB5i8zEZrvikfoHEacasTIjtbj9IzGXa0dth8Bsc0mnyiBKx3bh44Z88kb6dckcvKZmULDAZE2VHq1d9EdLGHfxeBStB9y1YZBsQvL3gjlLwQ/aOlPLmocyphCPioj81RlzbRwAuR0dJJG5EQqF7ft01Kg3a4Pg+qTjZ6yW5f3yMgYv0esLrSp+4cDj9YYsPpCJsCwQ+cUXN1ewFwewggKMuxYb9ARvxOuNOQzIY4jK3wb0akru4PtQjMJHuQLHoHnzKOCOpFjTY5WXBOjTezEDIuF+RTvwUm+ilEsTmv2Yz+JdIsNo+fScX8IrSLSlNq5HGHqIWiqqTZUU0n2wFltL1hIynUq/UFCLOEzc1OovlHwIgMgyB9R/9tFwjobuf91lAtKJS2GpbK/eYZdC4BHeDxCM5BwQ1Ml/Uqh9y91fZPGqdHY8tg40qCt4bWTyw2fWX76C3EGL9DmhzPEMfIb4pmc6CMxx0TEdJOKmVXMVh8f9Cgyb3ki3mQuT767qB/nu27ZLZ4fFMVc/45ypkVj/lpy/DxfgzFNB8rX1aQDMyAf+bLAbpPjy+uJx4/ju3rsds+QvAzhcBV0aHIymFQdfnkssVOHftVxqLKpgnaDt2GFPKs+wRYxotDOiD9/yv2uMYg4gL/9zzy1QIcx+xJnnJjX+QE+HmjSHdxIlAEVg2ppXIWq6SHL/bcgJgD+/U/TjusGyULt2lJeSfAPSr7zqkdeEj9U22B72sI9+lN2Lm/cbNYWPFcCOfhsd//dZxAGClFKf59rDAOM33vc5evHDZjvFqw0lN+srbtTBTSz5imkIOz0Lr3cc9do7XRf3NjfoxdO6lxJvzoABxYRbWEQaKpGjJ4HV9Yb49KVTeIlfJE5C0LnC681D4SpTLG8DHqvFEkcAXqEhRnWKdxFE+rCv33PoiuxJIikWnhy3uu5DiltDJxjCzvlMs1IDwy7C8KBBnvWezQPqYOPXKu3ZnXRmhmlFsGbPN608HE5ISNlDmw16J3djxnr4h9+6t1eCLB5OHF1jLXL4h9Xv5LJvoxgm6CvEO65zSFbp3bSavKdsQ1AAxe9cCxRpSY9+fYU5BDixofaaldUt3z4NulRjPIUJwMofgYdvOns4qp7Vd7dAYpSPD57oVWyj/GB7aoe6/b2rAiiLJp13dmhKf+UXul2lAJ91UfBxAUdFxWLSkIvDfHSk1IJXRtSQemypAwFDPRXiLbZVVbXKOhM8DfRWzGNpWZ120hDyTQcnZKXBN1dJfY6xOEXT6MGy4mjBbUBZwWe7/mi8YteaaAfN+lAoN8b+UHr1hB3feKIXw/wbkZ6vDqM6wfExJv+GGuo6T3u2i6T1ODDf2jAZTycedu3kn3KSxkRzPMo1mj59M14RuNuF4MLmhvan8fd5cr1TnXkgLzHTHE9YwwAtfatQTN7SMzYBGNk/dxwYAiueSNMdmx90vYaNs3h38ibTFOiqeNi6Kntq/hRbp/8pOhUziPQKSVzi0B2zpS92P+j+uPqWNAk1dDYYw1MC84QU2EMfqt5LDL4GWRXfBaDN3yUXk2Y+E5FV2LQ1CWEmk4A+UaKqgJ+jMVkKyX+EFNo+H78Jeq7k9LuPjLx1K+cczuFplKqq0Hx8l4Lpk8SF6JkZ5r8R5KUycab3kVhBHHo31aO+AidYbRpgZVHrLUw51HZ8e93P4GxGOYV4lAwrs/gj9WZJzCI68t6/2q6qYgRqV3UFY9XtktvC2VpiT8S7CfHFQ6mIpeenZT8GfNiRYe2dtdqJrUXxOLyWQX6hrnICILYWlheij51qp9MnrIdaB5kxsK+Ghlsqq9p8SMZwKY9FuP3pn60JSjN4oajdbZpXTjqsGZHuAR6Hy3GDyfoMj3aFkJEiso0P1w2soEEuT//CG7xWofw6dNryIWr87XWo7bqhdpd6LOVNdszacN62NPJ2b5RMirpX0QU3B+X2XSqPu9Qnsc0wZMDcXIcHvP6tkpU482aKfXuyrPXTnb3y7nUprpJtbnNWK7E2gVNYkyTNLSYiF4CItbq0g423RWgaod+Sl9NCuOzQrpvIREXdCUrTxOO7ZEIUZ0XJ6zCX3SbcUmZS7AYKxfjUmZJC2GPSVshsKM6lJaNeVkKBUBJ+7XskjNdtJjTGzNkXW/uE+ft1m/m3Hf+fp+kvcD4RkHhrK2sWgYpebgXgnJJZIqFRlmrcKFVMyNT/NYyKX1X6tfLGptZBpaz7fdCS4MCc+Z4Xo+myscfK8p7p+i3PDMfHzx+2GI3jwGMGNRgGWjy017riLgs4kYWbcz7mQZgUZVHia8U9bJi4nnfn/g6Ywv/hOB+fkHYlFNLEmoyJudkfM9JXyEasnLQ5i5rY/tBcG7TPlL8ftGTOtz6+0BTGY/sjsuVQBUSA1hJEphTYeeCK+2wl425yrmI1Uni/GjNNHFkef8Y/0Fh7DDm3lmJACODKd5v7mdKMEoQMHk7DMmf28+yQuwi7w8UOzkvazL0b6Fm8b/1L0NPOKieFv5cpk2MkUkGN/it8fROVf5lE3585ZRsJDQXCUk9VP6M+wwBS0E/29yy02Y0pTwd7HWud9M40zcvVIcSxuktYpvam2ci8MWBB41fKuZELiRtL5E2JI/doZiipjSVLf20C9xepgCvW1Lb/gf+1j1om7nYq3bpaPAqqINkxrH0rJ+CEk2s6NFAuEZdCDy7wvF/h/fZXhT7jJ+NRbNFVaiLChAB0r0CS7Cvqiv4DKy0bpYqWfWsqtacLV3ZSrwK3rr04WjYvPAChw8KoQJ98d/vQ9/K7UGkJBXJylN7j9z/gPCL7r99Od2n86YzkBO/X96sHgaIyEDRyKWJnyjQgXGWDjrAeMsP7++f8iX1prNdFY1h/CHt29cS1KXPs1lk1CN8aixgRiPQc9iGgFsnd2qmwP+JLhMf+77YDknjpXqHQAZGJiFSnhe4sgAAAA==","text":true,"comic":{"limit":16200000,"sections":[[1,"Cover"],[8,"Introduction"],[10,"I. At Midnight, All the Agents..."],[44,"II. Absent Friends"],[78,"III. The Judge of All the Earth"],[112,"IV. Watchmaker"],[146,"V. Fearful Symmetry"],[179,"VI. The Abyss Gazes Also"],[213,"VII. A Brother to Dragons"],[247,"VIII. Old Ghosts"],[281,"IX. The Darkness of Mere Being"],[315,"X. Two Riders Were Approaching..."],[349,"XI. Look on My Works, Ye Mighty..."],[383,"XII. A Stronger Loving World"],[417,"Closing quotation"],[418,"Glimpses: Sketches, process and development"]],"pages":[["8f0f8cb07f99399aa28884b52bde07c551cb6de10d784218a8a3e305ca413772",135746],["0b06fc1ed373881620802a9d38ae4860a7a7a75a4381346abd6e2a9c2bd9763f",461898],["079cd4e056df32d8191a01522d057162bd8964bc7cdd0eab92659db78c137be2",57058],["cdf3b062558c2d1ac5e8a4259a8c8e0d8aa3c86f355101710ad9c7c9928925e1",10936],["5b8e82cc8b2b6a92077f4a4f7ef538c6ca0acf6500ce664d6703d044b0f86daa",68318],["632051d854198fb10fd5e8177d7c3cdc964752bb55f40765c48d2079b7051cca",303370],["7742195372b2a38b5f3cd4913bcc15e13508e20e6501b1a5d04dbe04984c95db",27350],["7aaf99d48b2f8faa34cef3e17d2422105060b4ea51489da69387c2b82ee0ffd9",220292],["7a8cb1848c4d0cf6d5289919c6b8ba9f8e5d189fef474ad65a044efdfff8209a",360562],["6f6e5adf0b3beb2032eb2804970515f6b0b82598d2fb1f0eeb25fbc25e46556a",555328],["75e2b9305a22840a66eff4c7cded36a6ec7baacc8227d501046269b951cef0d3",947852],["bdc67f01bca0a396400fbb422e1b96ef281b81677fe575c1241c3e8fd1578cad",943936],["cb94c64bf45b71c5ac7a3cae03374380a99f248df41365776f68d8a3140f10e4",887866],["bfec4fce75365d606276f6658bf39dd672d6ba014281efa94d5f40d2588e55b7",1052178],["60c153df4b40f1a63e2b6770ffc3f253dff953009f7a63e4c2f2e1741df9ec0a",637594],["2a81b01074831f07d955162bad8cf1fa2ab0b92114691f305002f0fc556fc4a5",650332],["1654188eb099a3dd712f7d2803c494a0dd65f677d990a3bbc151b9a24e67232d",465042],["81d324dbcde01d087adaac91c1584b509ae12b91e99ddf2fa1cc5c6b149a6956",777986],["58532270ce57971ee04feb5a8255aa2dc54e7412165f11af03fae2ddc0b323d4",930368],["8703abcfab6de312e853daf560a002f796fcf5495f09d3cd1029a3c83a6afefd",700432],["9d38d9555da9706e05194aa578a22d91233d60e64c6b46b64f57ecb1376f2698",798974],["4fa06c519ac09b7e86ef5c4f7861948a85819afdc000d57334f3432749aca558",863424],["982b3033c4b78a2ec2a23360d7cea6b07f3937983b400dfe90a5a83e8f910f25",524748],["b65b927a0d205d97f7b3396454a4881bea862a0d91e2a94d57f4afb42d180572",840056],["86116e619b96902245380b6c36c96a0f429dd5f27f0d292850ac639936d495b7",923476],["4bfe96b79004a1e1735d70837cbfe49a55999b1587996cc71216f81ee4975888",897186],["7cc7ecb92a2660a082537990dd06bc670304e30becd2ae521c2e068e94fd9652",923318],["bb701db6f30a3321f6521bbc6bf4638e6a9a12abf240d74b4940a623f78f6180",937046],["1e789446e2b231f9e145bb21b78d945d0920e7b656848bce7ad715e653718830",907112],["a25f58e3abc94c69b22272a1ca91f0e0b2ec5fba40bb925b4710b2bdc35b11fd",931376],["59e1cacd8fff7e03494e32f920eb4d33afc4d971269869f81085ffe8e0ead1e4",928808],["31fe3e2d43c9a8d51a7e610976c390f8e52b192fd129fe78029f444b9ff0053d",880074],["78225897d788c1bf88d713f8ca393d86b2dd6337bc2babdc5511cca329abc8e3",884476],["c52708f12c7b7e3f498a482d31ba9ff6b6d8543a691124ede9c25bcebeeb7034",965282],["776e25b1096ffb16e6fd8bf597ff0a00b08e778142a930e0e502ffc6d91c16bf",993342],["e860991b5be13117cd431a56ff05c551cd906b4793314637ff7a1b20a47dc0ca",910986],["8c4148bb0e93ef96a49ad520fb5b5fcb3ea677642fb938d420c45bdf7bfb0b77",544734],["4cc439f4ed1b29f9303185b38f3b65e498a21c12a13598f0a0f4fe72580995ef",894496],["ae1a9aa5d54c1090ce584974cd20845de0b4772840f688b686c6d475b17c9cb9",563120],["f1938a9e5b103ae3ae799514f54ba978337e9594dc30c02d91452c7e8e3fd55e",481324],["364ff08f109bcdcf5611571dc541a3627a379d77bcdf46c19cecf79d8b67b474",590938],["c3297a89c9b8f4fe82ece0b4a4ae084f5d95f0395a738c828fc01b0cd7f78cc2",523480],["af39fc7443144bc80a96357e9802a5a03f2c7099a1af59b6ad6fb1dad0175602",51060],["000dc2818f865fdc3e1736a3febe853607e4712e4fc64aa5b207ef286b317582",716562],["5465ff5534c735f00d85e308bc1f00f97b84968a1ec2c15cd290aaa31fae216a",1009694],["01dfc2198661b8c26b3eb80f94c789a1fe8fa0dd8414052483e8b574650aadf6",998840],["41cc905e40ded2c9d14a3af88318d0322fe50ca8452120fabf2e15adeaece6a6",696738],["de9a5a1f0bbd77c826d829656a507b17c2f23edb0876750ba821a0c942f2d0f3",951040],["165e33d04ebe3f2f36c3fa7c3c29e49215811e2d7a21711ab54a9d8de4c654ca",913456],["aea8674661f77632ddc7c8cd05e7cf5769ceb6b57b3c4aef01a489b744dfe7ec",784684],["7abccd65249d8454e1f4f74eee45a810766d6358c54e53b66d861cb62b003905",701634],["22849e95b5f5d17e4b5090cee9a659a00db802e5e29415d4dca465b015394c1a",908604],["18cbeee1c3d8de3b472f13eb22f67f21bd0fd543708dfc6a8835c25937c938b9",768298],["1be58f71bd398f3c73a1cce9d5402068ceb03d6d5e863b771caaaad27e0c2799",1010372],["f838258ed14960ad1cc8e8afc74994ff0a680614d1a3ed8ab7f4583cfdbd10ac",933840],["1ef004882f0c86e53f7afd70cf6541b9ed69d0970bf4a028e5e13a89063fb89f",806348],["fc25bed55d5c9e48eb7eddc31173aa2a8e1bcab20ad905ee906153b65545f97d",1069870],["c38cfd3fd96752087d6fd48316c8e7bff47baeb0f643316292cf9521b4467d90",908884],["0e927cc02e4759f64181a0e9c6608422790d715f64d435ba299aa02bb38d98dc",962142],["72754d93a38c3f4cf8743ba60ae7fe3eb805c30723a4acc83477ea5fd95e4d95",860280],["a5871adf4e36ee9f483c8a3ab578b77070129a7f10b3f5cd34d3ddd173b2ad79",964236],["4f9c59508cd571de926514efadfa11edd0150e21041d8ada80a52466e84da2e8",978024],["2b2643a8b9e5e5b6a5ad31e87b6c93e20c7ca09ab96fdebbcee0dca94105794b",866050],["aca01909e87868837a7fb94dfd3a93376dc72cd2509f4a35d2329231bfdfa6db",721986],["bcf92fec9abc1d120f24ce8b6f92ac21a5c921b70c8a8139db201e3b502051cd",948374],["3190aecf93ca64c203c13bba7b1043e55beb0d94894c5a73416b598487935d50",813160],["d587a1accc95511044aac66a4b99c340950e30ebb4c505df9695d742a6335b6d",791574],["17153abb07f07f2c0edaa9c878ebcdb11963a174bbe45a341994382d16b7cb1a",812806],["6be2b00e16c4e1a9ebea14f7932f0a8d2e14c649f4a838184293b43fdcf7678f",952728],["2c98a46faebe4269161d7a549a49b511fd7b3bb62005244c0f60e2710e3c444f",938222],["4793d5a383bf69b0e9743a6dbe7c7fcecf647326730a15de1de315fcf1b28a5c",869632],["a073aaa0dccbb960cc19e5868d69b191de8ae650284e636763db9205d997e132",723746],["80267c981ff883421b8d04bffec2105430441280f3f1359bce78028b51bb054d",588202],["33501dfad7197ad9fea3fcf44706cd78ccd4503ca0a9f062de98e35508862906",564612],["6bd3ddebc8cc245189753e39353a6e8bdf4d43b8e7659aa6383473b8522fd9b9",505204],["e289395942394f4286d6fb71ebedc0434fa31129f70e0a6b2fa2203c3f99393f",512642],["13ca52c82364bbc9d88536ad69248374ec4f1223754ab20eb9d670a1d241a726",56110],["bf793e781d4fcda5b90c9b66a62c55dac11f8f28bd457b2a7d6209d472ab9892",376288],["5c13a9413141ec219e5b139f5f013bc01dc74bd92657439a668974fe1f075fc5",1037268],["6ff003c79230faa00d94721ce141c3a8ecf1c5cc8d1633323d82defde6151953",1390464],["48e1a02632adf1ef9bf40151a0fde7099c6f5ba21fb79bd2cf9c7a80a9db7f0f",1253654],["8726972e782d0eca922805bd9e171947b92a6d4ab01c86091d884a2aaf47aade",864610],["4f4531e4aa56bd9ff97a529c84c78aee6d005fa82cc9fcd09c0079df6e6c35ea",886908],["22d0bb97f668170c2a92cc964c4ca7eb3811927c310d391ea6374ae27a210c8d",905822],["9c605cd158336fc2709a8fdef4acedaf650999a7f3820cd23e49de119737528d",947812],["05b7f7c18d5b5aabf3fb344d4720961779ad2d701e2a0a2e0fdbb38b5d79fd2e",937120],["07c645a2160fc638d55809e8f2ec7c860e9cbc965f73e3da5989b588aae7877d",837784],["2d3cb7368e3d449c049c794f1b0932ee1ae605330593a7b922723038235bd822",826608],["f3b6f1a3d777b42166536fc5abca9596e28322fff449c98bb8f9fc3ba7af0c69",889420],["881d14f91cf84c8c1c4377d3201d7f0674c97552287da2ec0c19c05d40d1ad71",908778],["40bec0e9bb51455ca40cf1f6c65cf328b28fb46a242318327e7e00f0e6180d37",950376],["7b82094885ef321b7d572e44add7387e54301fb7ac690dd89fe20c83f69b0a04",830934],["872cafa047c4509b0468be07a781f6e44f18e27d41720aaa42e451ad0a826d39",907872],["37ead122f7f3aebd8102076878f698c70961fd237dfa51fc4653b9455ae233a0",855308],["99a4d0a297059f979bbc7673e240ec2eca5c0d658ebe308a77ba4324636d0edb",914430],["d567f059c9b8e96dba29a7b5b85a7d18783cebfa5472bc659d4cebf27665597a",1173154],["2ea0e6e0db2fc14446b154a91e137210f8ab8de947a753c98e7ada2fe2924ab0",670352],["bc1be6df40d54166274cb147211eda96a725df6bac163daa187f09d0d5f745b4",909780],["fda0ac47cbffa260e90b02e4640370fc0bf551d1fabe8bd9fe071cb07b64c34f",859582],["b264541a69b6d3102cd13bbc07bca4bdcf45e06df0ef6485023c770de2573c3c",1413692],["b3f56be0962ae1298afa86aed81ccbc673f6d61092b62422eaa3e979170040e3",851958],["72527d15133d913ec09066a451cad686aec6aceb492f07bc6a318c33d300bc9f",862114],["6f7916511c2e94a6ab13e4670f4fe8c8435a315e73b0317e929a24d1b9e65085",1113572],["c76384e79e2c8f604e73f1dafb337f1cade5333ee7d0b6dd5d4785c0fa386775",723770],["bb47a5b8683b9b031eeff9df82eac83c767abfbe387517a4710f848cae52ac84",620528],["68c2f7120cbde9173f6fc92ca82a7c84c926c3569a79d790f94ea62ed3bebde2",340052],["1b775c102eec71817ba8e94fb626b65d2896378529c2453e6f45b81d5cb3d783",660180],["d2288d9a15d3adf0274503793cc8be5fcd307693ca46654f73949676f05a240f",691298],["3adcff5b32313906fa141ad1d21a91b8234c8be4ccfbf9ec92c88cf370f6aede",589002],["80d39a581e51de00a511cb103c65462ac60c87dfac87b3c6253d4726e209ec2a",529700],["8ad20b2a6f0c5d1fab0b550202aefad996aeff329c6b4bbe0623b664797c9106",59994],["375f60ceccfffad8ee4e818247939823d0a4603bfce7965a33ccefea452d5cdb",612110],["50f16acca45af41cdd29e74e314a75c8068f8fd957ed708d9b5d141624844496",722696],["9b0d859380acbb6963e930ffe0a5e6b887c86b616fa7ac43a2aaa0b6b3e07800",544642],["734c5ffa96d90efe5c0210bfc37c7308ceb1c23d79305ff37f601fc161bcc39a",847292],["64cd38d905c68adc873f173d73407b9734cfc6685a95efd9f67d1651d4aa228b",766262],["a6ad297f8b0661388866f0c84b02a65cb41ab90dac005c8471185091f0c2b2d6",845730],["79f3b0fdef075f4e5023c297a28b9d3b8776c9b7997877e5aec32785f4a70178",899998],["8e5c6ae0d0ab90027f30c2ae17cecfc6059fa30ec3810ae6abdd46231df8b799",840620],["d9050cac2bf4f5c8147b24291359eed654dc0c53d114350266f04b1c26156ea1",680444],["5c84dcf4d93c5297e0ba5a8120d92fba2917b5a2266e1afccd35d5e7438511c2",984500],["33bd5093e03407117eea0a55be3140fe52214f8ca5f47c52cde6657fc0494d08",995920],["2244343665c648b88127dbe169b21b99f9ebb216981af7c2fccb61ab025296b0",905614],["e178f50f32016cb5954da2789e287588f23a2aca6208ff9e6edb5d50cb1723c8",897820],["a2723d085db475dd2b3fd94c3a9fc2bc074534c5c50ea3f125d7422f027e0ca2",872964],["acd5a2eb17ae18c3ebe3d3c9f1380fd84c9710e5cfbcd443874c25e04792eaa5",954660],["d74994b7ddf55eb975d0216bcf5b1fb47246630993e565e056bcaae114d5453d",866928],["08d112da7b647481e29b6bd38aec3c6158fde360d284a066fe6da01e331f310f",904110],["94445ed396c862acc59827c6b4d7679ef25b272eb11383de5963577824f984f6",884440],["6540ba7d18565c077ae43f1932e36f17e2be17cce213fc6bef00bba72e9fe5a5",790496],["fc542ce6d5d6c09ce272569fbb2aeaf45de4c439e250f41c91059b9a8c271c05",1093824],["ac2fd66ec471fb307cc9cc6f3314112f47eb3ca803acdaea2fb2f71445118153",906196],["4daf7c8b528245ccd3e62e6878efd11472e3839b3b6b770881027f7821532cc8",915994],["01a505fc06094b25856c1478ab9108f4c5ea501de9362220584e48dc7c5bf7fd",1085220],["67b493282532803fedc73239898f8ff02404947d569527b40b41514b6c141b77",833372],["791d8ae4cdc7632a2d28c9d9c6eee1f1a7a07d1c0d588a65c19641ed2bb44033",936446],["8c59488f4df54b2a371ea556a1c893ef2a6f595e62e9499cc43ce7da6cbff41c",908440],["918c033e3f7778151fbb8bd6a1bb48b6b7872d6f44ff72930b19bfc5968da948",410776],["a19ae6cf1f3c42665d4bc07800d0854f508a236910853dca6180b0e9bb4ffb3f",705990],["254c961d6287db84cd28760801127739020f70ad691e514a3add1dab1fa0cec6",684846],["2a674794ab207e9b9b63619650051fcc122caa0d13180a60f3b12b491bd60ea6",172920],["483ed697581bafb51d9a7cd077291cf344858a02c1f402c3048cdf58e7328997",486596],["39062ab73ff54e45d313874ebd1be72a696f044ebcab5149c65174a39255ac2a",546398],["87362c8643dada8775282da00c20788cb2a1938372e15902bacb9c8f04a3a751",559636],["93ef86c3e1f2d5e4e1e23a4f9d2f489a602786c4eef38bff41436737164926b7",62416],["066861ac17953c19117f6830cc6603c98605e9fc08f008d98b9dae4bf531060c",666262],["cd3aea4002cc25c9cb00f523faa6cf41e2fbf78093fef0de5381d7d9a48065f1",904012],["2d1e3a6f82583d58888a3ba5a81c49e9b99e3d76853d98c9be50ef07bf2e2303",642022],["f6ec02a336e19f8f99cf3c6f616f09f02d90686e976d5142db1120ddf0e3f947",696014],["0cf71a443078205bfbed6eae0c702757c041e8d90826f75f240b9d45f6ae518d",773008],["b46ff274762e16bc7cf79782a6c004bf090cae3b6925363d21c9a14104bdcf48",922770],["17a8ec1876eeca4c3ace27fe85f09a35cb663dc8106d51ff8a3c5786968d5460",886628],["966778f0794aa1e8e6c57ff3007450a05d5065202387ca9b4426fbc544a9da87",962556],["2853d128af812028845a3f8b63a085132aef96c27b24bc683f4f6a64c880af74",1239400],["8f1e3b9321ad5be58c4213e0791303714b37381880d605ea1e952746388a8ce2",2388526],["438369f31f457ce67854832c9fac1146b8fb4923c0de74be0571447027222a11",937952],["20c5fe101e9d6b31317b408b2b21a14614cf7e106abbf121818435b429dd9ae9",1067146],["20dca98a4d59397e113515e5b6139128d382af32ea8bfb624467cb233aa5fe05",1783022],["cc80278fb8428a6dfb90d6e2d978f053d0a5a06a598a51393f872103f92c080d",972704],["d2ef7d481eeaaf1a5eb3c4e3fa64525aeb12cfe9a4588b90aec6ae669c1cacb3",1692224],["2c551252788aeaf3b0db3344fff83e0aa14b9e37b521aa97bfabaec3d6b6c729",971924],["8f5d298e46532600eadc7fd034af605d2ed81c056a389566be6fd0b91fcc974a",1598106],["c277ccc9aa3d431a701d62c364d16406fdb2fa4916a7a6146610543a1c5d044a",987506],["6f5d4cac144dd662e4a8809d73971b583b00773adc996e9f66ff4420b387e3f7",770542],["51143a3bdbd6cb5d3ab2616fd242a18805d6a6720fb591334b3f106cd8dd239c",2289462],["5f059c652e6bc9f94344867dca383c627c619b14f2e740dc677022ce6c120c92",1306360],["7914782b4f8077914436d42cdacca598a7dc10226a4157b4617626f01d6e6ad5",1125998],["4f1d912c201c69a8ca2ad8f17884989ce5596e0edf213f17f1f5b72232188e56",806592],["6884f08dbad2a369aecf5155e1ca93b158464ab96db53fc60466f895bf75c32c",792026],["f8076aacc462992b66d2c112269bdca3eca9f039b7b723fa03ad0239137d47b7",890936],["077962b3230a7c99fca1813a76c77ce97401b9edee25e64bd0448f80fd45e52d",969654],["468290aefba112bce0dab94f02e1c8594369060e5639d89a2b70a72415536b6a",920762],["96dd9bc92464095ea3aed2db7e28a24293d0b57c1d12d0fc53b30cecc5b11b0b",1028580],["74de2552412c153f2975c541a3111390def068abc4a09af9bf064ad0b7e80c9c",686606],["ceddf2eebf9cb5a4204b9ed57740822769576f43e69cffd2ade5b6bc304218f8",912374],["654f778eba8d05fcf0b5b52f01005097ce3a7fd09d5e6249e9dfe8c5238310c1",637602],["3c0e0aba83d1e3981e1b7692482971f55bae145ba63fbd4a580a7e266ef21f98",319630],["2d9cb47311c581cdee9e1b667b7b52139c7e24f56f0ccb9255f05667dbf23c26",60556],["0206525f20ddf62ee0a38e67f67e52a868939502358494e73b8e87d1e027789e",392916],["5244e7354ff4d8ff4b5287651d18fae8a3d6147732f90926b5dedc078df1260b",755678],["32f8a15e834d6656ec8a957bdba6ed14179d63534c612e0905860180449c0fd6",673738],["937020c64427f48f34a223e333d2d85366d16c5051e92ac30334c4be8ea57094",680930],["e92e933d85866aca8c2efa5faeafa8a5a6111dfbaaf48518aa666af19fb65d12",762320],["d2c18e3f5af6f1e756051fb560ec73af11c068e7320b7bfe9c4a1f42a0622ef5",798228],["7741b8fb3a7ef8edb00e4f3179cf480a4234109921d4106d008806c07fec9812",889450],["3b4da11ebc71313a427ee38857dacb8bb004278f290e13e61c4fbf5627c3abd5",926108],["89f6f65a1c2262fb00f58f8b416231d83a1268f18b307b20c79baf657335d80b",863524],["80a8eb5c1d6b7894be451649695cb42fae8be99280a2eb17ec30dc07ca4b9ffd",628622],["01a1c6165cb2ed54de4876313b116ddfba4b787f7930068947911263a3d34e1d",931998],["0bb2cfee5db6d1d74b674b4bfda1d59a232e4f4d8761632904a6d21072d95363",799950],["d255d74753439c4c4a49f87e7ac7b524db60d5f989731799861ab03d7f4edf01",904810],["46285f7b1b272470cea71645982362ab0b3d1a6a31524510cd7a47580068cd2d",911362],["cb0aee55df5622407e412dc89eb3d7826ba166a4bf8cb466d45fedd5a77c9f08",810862],["cd87af6b1682cfaf1377590a4d1a21a3369bfbf4949d0349738442bd5cf9f842",939426],["cf7bc1f5e09deb3f90a6472805afdd60c125004f58fa6fa068e51ea1473b3a8b",693886],["61af48aa40e114499dc23a0ad690b94c43ed0f435011b806f1676516b52f4841",720674],["b4000e60251969712524481434592fbaca5e015b56dadeea02b1b2d4d91fc9d4",697862],["990c9e260957e39e270556215c7d651e24cb05be404c4c86b098c61accace391",856654],["9e4452d0e283a6b659fcc53a6d6f7d4a32ed9f7e3626e9c8b123f6bc4d191c18",785330],["7c0b715ac28607327688cb0982edcb844479d52226cff3eaa700ee83ee1c136e",618078],["53db8bab3cc4c5cc895b8eb70b70094f034da10b68351e13ce9ff53d80213c4b",872838],["129a59dd93e9cb1045e06421be58f6e21c08c252d120deadabf3eb5d024e78d6",847730],["ce1e86ccaf1cd6ce9b97c3c9853b9ee84b8f8dc524d2b2e66ea6c61851626f72",947290],["5992324c73f9c17ef1b43135876810328c53679db3ee1a4e045b9539c59e9de3",769378],["c07e87902be43010f14e3c45d5a86c7f93e5adb09294941dc2c1b89e19e43e64",804000],["ad9990018582bc8fa0aaba09c47ec28863bf64f3a7e991e8ac946b6c970db63e",962612],["1381b8d28310cb9969fdadede192c0e70b4a0dc5c1510b628543e394132a2f60",514190],["c80f2260d2f1518193bdf917ee174badd0980bbdebb8bfd713a00b6b463b4e42",665376],["778f17d53b645492b7a47b4d618114c65a8b308663de299373f3953bca1ffe6f",627804],["eacf1600e0766e0baf086ee5c34c30dfb459d9deb368fa58573bdaada4d3274b",459706],["924d99fbef3da09111de2cca7007cbe4db20160785359aedbd681c05544ed7b9",506652],["0202e52e3f2d821d7b379b43a0bc1c5a12c2fd8e481e111750a2443b8cb3453a",60282],["47aa31c3f7280ba345db1d83163802a5c10f2758f30f98aa049c78ef97131772",413208],["92182744b12f61d77517983dbd9a359eb171881b975e7c22434f2c196d6ebc54",662936],["f5c99bea556206c3f12468cc5ee0ae21652773a18b5509f454628f3d1532f9c0",656066],["5501adfcdde2dcec7effba70aedb64fabb17b4a2deca97f59433190283dd4402",762014],["4a7488a78a2bb78ef3bceb8d82f9a77fcad29890c5e1a1b4cf9c40b2c3cff44b",959774],["beceeb4d0e2513022d8f3a877cc62882f001236e4dd1bcaff7920e9b2e4e11ac",958488],["981a9939237bf644ec17b2b995fd6021ed5e2b446a116c17f9ed2fead5d7722e",948978],["480e0b12aca00b4137f97d4c80db96bd5b1e3da9c92470822c2fd857832674a8",939432],["470cc070b7fd54c808de1bdabdd93ff0e3fe282833bb1bc149d05f4c0d610456",872164],["2909bb93169b9affa59b1730e23a06beb0444520b4c40e05d1e2d794c6d802cc",927888],["b774ab2dbe9359cf995d0a6501ea9c58d3b542c3ffdedde8e347df626c93262b",793602],["942a903b66d44c0e69866d3c06dcdbccd79eb319166fe85ca226b59a78a997af",964204],["e6373444af962b7ca28adb6fb4e64d34cbaf8da47b6ed143ac707bbce2a8323d",1020376],["007e82d8152b76f9586b98401f5824408ee7094e5008170f15608c151b193706",953574],["e5bcb2464c3284e2dba0f6f0c1c8bf9aaf4042b2d4286734261709fd99b758e8",822682],["108ea8cf170e90f82d2a4219b4d05ca9a7f9e7b035cc312e55057fba5af82f06",714968],["f7afc36d1c93a5de62f2c433001cf844ed5f502ee3a5ef62550c6cd09ee5990f",717812],["a7d7913c89a760eb6f3b2ee58550886f65af60b32c69f8d8918085c6ed613109",700308],["fe40764db85d3f3576f3e70a3cb2c25ec0f5f13caa8853ec8097a709336f162e",515754],["5f02eab89e6317323fd34cbf2af9124c4d3e6f609d02b5c37f55559f6d7fdd15",727228],["496e0799b0288035d35e7eee023e0a483f57e52c089abf28549fc8422261cf5b",784950],["8659eb21eb6cc6e0bc01d259405306ab677ada5a57dc0c10b693157ae2a74303",575958],["1dd5a97ea202e995574d0341d7f978d4683de335a53aff0e01aea810e411bb12",924706],["44076192f17bfc088050d17896ad60d241cba4a6350beb29ab09527c059ba14f",880080],["d02c8e2dcd842b70059e351ced6402c2ca2e5eb6a3628a09ea2082a8b5d50cbe",807184],["f077edab278ef48792651c3607bbba4ec4a2dc1d8bfc882b112b1ac2aa835cf8",941480],["f4e3ebace1d36566eb63e1235324ed51772ad04791d7f2c272c48779364fa065",856848],["d7efd759f20fdee831ef8869f06ae7251b3eb3a15cdf1d999c36f0b52ec8f61c",596534],["12fa9d8483736f0e1d15f58ba9ebe7482a42f261700042c9cdbd1b3088a01851",732080],["a999da4bdd560752217098ce507864a9172da3998a48c732a97127450d07cf13",347524],["ff402ea0fb2845a71617c0eab5b370fd4f8ea2726bbb1f6274317354de256d53",651810],["6a69810f296a639edc505f9cec4645eb1efc794ddf6002a961911ed2167a3a67",597418],["771306e88ed2430ba7c401c95510a418a85239fce467ad7b68748ef3ba7b7af3",481050],["6f4c844295e35c72c41ea9b00e65a03702e4df2e0880704070a78550ad4e4eba",61328],["b7dad70d8feacb0578809311b582fbddb8b0d9ef6e170abd5a25d2bdbe970733",636368],["d072ffa2ccd6c7eef7e5d628fdabca4ad49aef20f7835a8022c92551bd3d70be",998248],["16aabf4dbfc44734b7df3d84584e6d256fe605ccaa08b2a7523bb1a4fe402dec",859540],["dc86cdfcb568906517d5ecc8cbe46fbd375401724778d1fadc9be6f5264928c0",1578698],["c79b5e975f0096ff6ac2f2f4bd7cd7f0d1499cb8078e39e4b2b00b2167ad0719",935930],["e1d719825f3d29c3837cd0753973d6ef01814b4d404af7f2b26024d7573c14e3",871090],["01082b139a660ef77703325bdd6a171dbf3c3a4aa0016279be2f9796ae95c96b",748242],["0c36ba1c4d39cef3a0717be6655129d60d6105b9f8d63efbc20b0e0f4fef7425",807276],["4b9eae29419d2d9d0f3500ddd0be41678d7c93d7d5c3db3588ce18564182ddba",1010806],["8bbfdd6f64910c0d29fdfe059b7a804db2c7608ee8a24ca7abbd7003c18a184c",966462],["c4d414626275f3e3d3ed8f200104ba22e7e696f8bcf9572e61f4d9cf1776d5e6",1002774],["15e23396ba94f3fe6bf6717681466605bce144fd3c48d0b6b29506291c5f9d7b",949624],["96ad64a70fc0c97fdebcfb068254f8292d3dab26455f96fe89d452db6539ecad",1089334],["85e0b760141a718a780a37a3ad66930dde2ee45b8e2bb5f0833df1df34c547f0",1181824],["92721eed61a1d219c598a052ca93fe033367c0f852f421d9d4a9d5d1cfdb1e91",878840],["d48f2a9293b3eaeaae0badd8fecf11ff3f40d67c7ac400dd88762e3b9517bfb8",911418],["0192dec2d5b8daa6e6b8d987869b150a29028c8a783cdd2e26c79d8f9652b3f4",675634],["9198828f271377944f1208a8a9c748b4bdcf764fbd1f0578453fc1ef1eefcb6d",1034014],["ee3b6fa900bad1c77218566ccdb5dc95321491a4d3d5cf86bdb66547b3510add",915732],["c8bf0c7acbc26be002d2451bc4aba77a7eafab7aecb51793a33952de8d79c08f",793130],["5204ebbf84ea2b48ab90d95c10c4d1a1aefc5b1ddfc82b5b8c7bf5a53b708aca",796380],["e4a82320aa7ba608e1f8f404926a51e0a5636f24ce99aad5127feb569163e50e",791350],["cdbbaf5015961ace3f24bffd45915d3e9b17bec39062f42f67d1363bedac356c",874902],["f6db9496fda3717b69ca7547d8b3dfc9ea2999353b7d2e738f00f52f1f8ad79b",951282],["d106de760115483d63aac3d97d1da756697446077d8aa3442f6d9e8df29001f5",903234],["f5dfb10ee72c6b95b76b2b7e57ed8d6312b495bde997c07af94e678da28a7218",1594614],["1430e29c91b3510689871e57906db72d7c44d03edc52d4e3a685787a40055fe5",1714176],["9298c83115f3017d071caef054f969ffc5ef165a8c2c74bb7b7da50a29c8d60b",1038484],["ff85f871e9793a303f62e85139b07585b29731f83ee62d399b862d1ed92bee8b",944448],["20be5dec4ba09ccd00f3211534fa286a26c0d203d826cd661080725eddd69ae3",645034],["4ad5abddb14581364db3a517319d422b5ed2556e0cc0c20eb869f011e55f0db1",826804],["ffc95a98251507a2782b98f802a53de908f75d523aa5f13459412e5c5dcdb6e7",865918],["c2be5ab41cd4f48adadb26f8bdf3cdea928880c0afea6f8c335a57388bf29d3a",763736],["175a643f47cb7ebf6afb8317f58969d162704aa1c1db8872bd023eaaa2ed57b7",60302],["f1e96ae1f82dad88774bbb36aeb6c89c26613a889babbedf04a8b9f2d0b5daf8",594714],["472381f801ca0de6388c2c6397253ddaee66e363bedcb6772a438115d6c98fa4",415552],["179832fb19ac749a9cacaaab7fe9b11d524fdb7d8813d64af3a448f6fe83e47c",492472],["227beb4d6071ffd4b576981460f3d5a1ef6e2492f34cc71294f24e1f0987a35f",667288],["e5026a7664e6d5b016176c8e1bf86826c74bd25117fce832c40c134c1d852e2a",624426],["cd802cada58711a4f7839681d625c33987cdc7f781ec3f7575740c760bfc30e1",958852],["b8f14ba6f9611d6c549b3db2819a7712cc8e01e9218c35b41037295c807c7a98",1080706],["d394a2f96c39425d68ccef97bc590a873546807dd52f2c0f89d300d357a402a9",893560],["b68f9e22a882dfb393f0aa180d2a700f5a067ada29ac2fed7c00259b7baa3f5e",962414],["7bbfc0a305057ca048de7f1e54e7bdfd83eabbaa0b5f8b49b2ff10bc3ce63594",829590],["10e595c9676996f537166ed87e78a606b12a4e2698277a4b2a515bd9c95a5dbf",803610],["e3b05a5ada56afbaa9c269c155858be7f1f9281c4dd2ef1c706652a9770c23be",866334],["ee8164f0e269ff7e446bc4a4554dfd981f31de6281dbb4b76bdb4acd60500973",944582],["33ad5771462b92fbd3560622e574e6e073b57db54fffb018d58a2560d8ea64d5",896564],["cfabc9a571fdde2fe9c8eadc28806ffd89c79218a9f993c449f18efbaafe9790",713456],["21ca3cfd03cfac4152e82f4024de7d7ea391ac24732042d920b2a1df6fbc2176",927110],["8b852e7fbb7b13d4170e5124c6502215dff1295fcec08129dd86af8c811f85f4",829170],["cb1c0cb5785a6e98137cd385573f4e60335a582e0d24f561064d544a7a7bccf7",648844],["f9a4a59ceceac4bf5c2ac2babf81fc04d3e1eb8d265c40afb962f846f981c6f1",731184],["d3dee16989f506390c73fe6a8da6c7c3be15582d376377aa3fd8c6beaf05db4a",702882],["d4976a8d98fc65be00216e64bb8005d2b90bd6e12153a91dea8e9bc7e9f02d5f",904194],["f68067df4adf4c72bea5a4ce7efd8b73afcf7c2a7658a26538594fea6f1fee63",883710],["542f2da6d7e4769d2c7dd950d532ae6046a33323156399d67f17200541366ee4",760152],["1be6a5e439c80e1092318d60eeb04366a7f36655a23749d58cfdd71dbe658d8f",960626],["cdf007e394f494ec02b7f9aa1a63a9fa09e3d6e2bc517257dfa045139af3eb0b",780734],["99cda000fda609e6bd6154498aee77124e9febc92e92e79a59c0239c49f8c702",878476],["ab0b7679c1a423b93c322a929bc8807bc5c5e0d4cad7c87869da9610e54bf778",638718],["df7b4704e8d43167bd16dcebf8528663becf2796db257cd30105383633969ef1",669668],["03e58d11d518158e0e4ba30ed0f9aed6b2bef22155eb8931f1ba3c8e339d7941",139148],["bfac54f153a3bc9fc8fbbb6eb4a4efdd451febda9d9d2f02606e7f4c16a33c16",826812],["8d97258dc7eef560c00de09d3931c129f2db6de7cb27f5dbb40318992aea9a71",332032],["1dc130418ac45d3347c93e8236afe45050b274a5707abf3ea9c8ca2c50a3a440",407392],["749a9b4629f453279475d38b5a92b98f4cd6edf05b03f9afb5f46c64af93c8fb",621720],["cca79b76f6b27763d46c996e82c6df6ff3b9721d145f31f4be90e9b4fad704bd",61090],["cb40a63e75cc6adecceb23419247729b70a1ac8c8b40af59d646dd5f99f12ffc",533120],["59c90aac50aa4c9649da048fd7fff879cdc3c4bff3a0e1925de9d63091ad8bb3",629264],["2067a3dda8b3bb02eb36307a9b9d96a4baf9fcf066ee021087d3c47ffac406bd",799350],["99d78c9f94c92e0905857bf038ffc53d493e748dbdcfe273b8856433d80c5954",762684],["258f36fd7d0e4af8aba808504d1a7ccca5e4dc8768b9f9fad9a8f1b02e9c469a",684432],["b187a639dfcc23d7dd7f70d9bd4741d5aaae48a300b9456ba50381bb6472bd70",880404],["81f6bf2ee04b87b8c48403344fbdc3dd2f5f06016eefa7cdc637de04c38039e4",831026],["1ea82c3a897160b84648da3b3cc3e95afee7dfee77d85df37850b24b07efdb60",968562],["6ee347c16c0d1836ef45fcdfdf32e08fc307b0f783c312b8c290e0cb67d79fc4",934510],["28998a50b591f26fb706baeda43c57395d526e2cba77ed421de9e6a5c2ae7886",837550],["5a27f4682cd4379356c6c28b322e227e459dc7a9178ed41a5c8d2a116b58fbe7",821476],["720da5d47f03ce55f555f44b1219aff39388cd25e8500b4bff09098e1ca2cda2",724306],["dde0ebacd4218bc2ef91310d960013ed30ecfefff8ce25cf1153cdf709361e21",2520856],["02f9430308df7e0e5224bc74ea8aa71a4c54c72a11ea56199f289b0cb2a6ae03",1677488],["8d628187befb5713e82229f8c53b6fb322da6943d662d0e5bb769dcb803eae03",821180],["ab160efdf97ba077146389c39a623edf6573617415c339ed665380ec733ef690",901376],["a320fbf13795a8bb9cb5ed68d51b099c347965b13c04fabdd56a8d37e54fa300",873178],["ba8c2f3a84aa8d7b8c9da71dd9d998b11e94dfd8690aad550cc8d3bedba9750f",757462],["c65fa223662b114f5a75424b98d63f9fa594f52ae117d015bea713084a659168",755698],["e0c192b8fdb65f5ac098468daae974639c91f5ee99bd20b850fe59ffd99c283d",830908],["2e496512f86319d403aa30fcc6e6be730ccb30bbbd9538cdd505ec201f601147",854674],["c1564a7ceb51eb7e1c74b8f1bf0e735afee5be2c8fdc9101358f37e0f7031822",615464],["78e53eb0a82302262fd2da9ee650c4c5c8f0dd943d04f9df2cc2dd9074d0d7e9",889660],["602a6c8ccd47a25d3f3054c579dab6c05c5e5b83c4651ed19a01b3d5d4ec7d3a",1822214],["9e1bbdbbae1ee366d4ec34ff34c5730f6ba59bcc8423905a061d430c227c5db3",972888],["7169b9b4b7c9e1aa6660ac021471e78594e19c3f257e946d146d6690cf612847",487080],["e397c176122bd3b3b1e74a3fdefa7e7dd9d824a246da40f540694cd676379646",443340],["540bc907d29dd0259571c77ce2709fcd6c2d8e5f2327cde6d5c28331c4bceae4",777586],["562c452f66e754301bb08336a08b9d7f0e691a5335e114fec01a6b9e400d6e46",570236],["8d569a2fa2b12c8c7f98382b8f5e41caad96711b10777f9f13020628a667c1c2",311164],["0e60a741becb96ee8ad00af0890b0f3b17af0281cfdc21a0fb15fd5c49bc7b33",701750],["f32d07ae4f0f6fe6cad1f1c2ee36dd3e7e22591d2c6bf27380ec7a924b929acd",537058],["b5de58be97e71881e31b44e62afa4413d71205faf091e7af09c368fce538a60c",627890],["68ba236d38ae676e5c5a98673bd4729bedd6a2d1cae9d1b2d0360fcdd688daf1",59680],["2dbbc109d0d0da4b06c87d48829b92fee0bea572a5f90b0434befa712706efa8",141472],["560f16de4e3b4c3366cdd0b88a6eedcef64930fe5ca85a8a27e08a3283676b5e",671532],["6a2031f24a30eee34465e46afdc74f7159f189dd24589c44fcc31e8fe1dfcec7",793874],["023718394759399c30ee0d5c6e6ac4911bd1c7c24f4da2e9db3d8c7c65bc9a34",716166],["5c0f36658b71c42602310d5926b417028e9fa43c689836bfd3a52aa53abd1081",757434],["296de35371a51d88df90d88be9ee96d496ca9aa19400d7aebda2ff2553b6912e",792422],["eb489d1d71ba9b7ca171819e0fce1a5864433b9509029ce0fc57148b4d3b764a",1627320],["2835eb1ade6a57c205193eb85c1b0ac94d24bfb29c2ffbb1068bf9827d7f8d08",1115378],["9c0b9e814027c655bb17f31ce2f73863d2f194f7c047f13c1cd709aef889af96",1021732],["3a09e8f4eb36c73c32ade19d11770a4ae37f5bb7089ef3f5a023d84043570c08",1039472],["2127ae870b52b1bcc3b2e25253eec42381bef316296eadd4d834b29c80e7c60c",947600],["bdd06f249de3c94537a42d9312d349d5a95d779f44c620c28dc9e3a117a84156",943048],["75e2caf6eeec6baa0d2170a6bed78ab99932bfb22214ea00322cbd931d430764",968672],["b27336927214ce216ff5875e92ce8ffdf5dd179f06cf565ba5a467ac7a9545d0",1940904],["da3a1d4dceda87a7485bb7e693d6bc6834b78af7e0a3ae678279fb0e1d096233",773248],["eef30a58215caaec068f0aa3bc2a00191c56647a02bf1d8cc73de91e609c88c0",849626],["d42c2fe09c043f367e090d275abc20072888396ac9e28d9d63f2d7bc7c8db823",860666],["e311609a4dd79073c874b60ed280a6a5b85ba2dd9fd314d0c28bbb47beda2d56",806050],["381b5d8c5a19f3eb952b5170c5ba43b8096c95f6b82cd112145bde25fa6ca50a",971402],["ccd193b8543c7cf1c7ca11c44ae6635ced6012627c5a612cecdc9993d9b9c578",980118],["1398147c52cd2e9fc8177ea1eb56f2276599c11ee6a61231f5f49be22d7d9ef6",988634],["03104be5d5f2a0bdb9ae11b50ba3c1ca0f43e4b56279f7fc8b48e2e3cbae1a89",863222],["299f65e306f21659c67cb9211657b183782c9aede0df6059b9c5053fe43118e4",860452],["08cd9c81fd4b3c30f0a442d393b0ecdbca885e19227e62425b65332e4f8b6300",1230152],["09b687d2cd878e7338cb3c23b07642a58ee98ae442a96d7ba2e2ee8def61c111",933268],["418586df401066d60abe8cea364779689d3d7b7482314f8a7bab32d6fa1c6b1a",922600],["3d2e7dcdc1cb8806cc2a14ca545e204dc163fae7a813725e5f5aeec652cc945c",878272],["7252cb151d96457a60025ef173e9c21e29a7527850f1b77faf5523c113f5cc33",612164],["6cb54874ebc595b4625c39f0e53bedb34a559e076616e92b93d73e29e26242b1",455430],["09fd6d1a53a413ca26b794d2c92571c9d9ae3441e1861ecf5110d8638e93da90",684600],["2a6d822d418c0ea907e7c8a0aa934e8a1e31f583a274fa11e53fe45c86f8db29",919796],["be5a9b0ada9c49001695d514d9da74886f506083aa7c42aad0608477ae6b6fa2",736170],["64a343a5a0a0271365cbfadf4ab3faa8689bfbbc2ead2e76ff1fc82bc08fe883",631328],["ef1392d1d0a9e66d025fb5a1a5cf7e67ece717572bfae4e8819d18c4394a78a4",51782],["ad6e2b3880a1a314e7bfc9ef6057a642c7d6eae89c52fffc4de1796e74681882",379000],["07385883a6fb19d6a383f012a790ad17ba1ac177a564160860c78f8c443ccab5",853740],["a968eb02ecce56eb2207ac44c35f9fe89fa4c5a968711783d118b0908488924a",779412],["0bf15c2829b3f42930eedfbb4bbe617933dd21b26188cb7fd1420358de754a8d",837030],["8c1a91d37d2ff1de0d47cf5ab2a90dea71f4b3f9cfcdacc3c28e32b82e470fbb",802022],["a3f4b06c912e5c567f5b1300369b3e31aca8d7c71c07aab57bf8ee1a76146a57",816266],["c8c4b67cb42b63a567b9cff78408abd8c92b2a789515491c57c9314f2cc8c564",830436],["1c56ca75dff678ae93ae3dfd409b15ca01c718e612251541944aca5a93654680",932184],["aeb467c76a80e3d23053bc1bcc602a2a05b77efaafaee9ca59840f2738f86a41",1065482],["8252b2da7256e59fdd17e05fb53a0f073573867fcbedb406babf643baf2dca48",875138],["a043033615e5e53412307866bf4ac3b725e3bf739920f0d38e8e1e41018f7e85",893004],["4dc97319bd42211ad5381ffc170fb1fb690267a3ddc019e99a28cc1184255420",879438],["ff4485a58698452ea784155f5cef80395c31cdf5bfb76e2d560cb98f523b2c45",650012],["4d935a802668f3252d15bc5625184a1596cefa84003b36b589d7db4cc06f7519",728028],["2d5492ddfd907c113c829973c004438f2e0eaad407d9f7b2cf1d1862aa50b8ba",781298],["0f3286e2eec0cd98b2f82299b3b5c37a7ca8e1f5f91f4198f7961100fdc2d778",800430],["952e08e8edfbd69734232c7b3e1ebb50b5ebb07403a886ddecffcb6fc4ec9fc2",738288],["9d8027048e3f0a8baf24693ea61c2874aac623b580aee0170a4e68506bc84e71",768774],["33c2452563a4a9968f10565dc78a9fc2b666d6965f46ddf87a05deaeedfbb99d",885842],["cba5c728dd8ff82e554bc423ee02937a82c95d00cafb8ee82faed706a776b6b7",928734],["46219c27170d96d8d760c3079cc7083b340711e84d80b059e2f3f6ecb77b6292",944686],["6a303d9d3a9b95b13c22563a98788360511ffb0b1336d08056bb8d0014488272",801438],["b2e5a4ec2b9dfec6ed292d6f7a89117b3b725e63df7668858e83193988c297be",724264],["be0f903a8ad2fedfcc8943747edd0a584da4d3c7d732d42f98289dc562e570e2",667976],["414090b96397586048040f3ec0cf950cc8bf48a1a2688108d5deafe4edf35ae0",823392],["1c64253f81ae62feacbe96ac23b2e03d7958673aba946b5e987808c5baf89c50",652520],["3f567de4e4171ac17e0e2ac1d620d9915bac01f1e7e0b5a5f8080deae2686c6f",595816],["5a88747d756d5731d8c20c8e884ec1141406aaefd19100a98b837f1c8af84649",769496],["749b6ea6d39846b3d67f2d7729c952c794e417f061e0faf036e2b28ec9d2b3f6",884540],["8dc1c7a1e595a4ebef0d8c255ec1f8879a41b163e6886b28375f7d0cadd6fb4a",866680],["3d98e5404ff513c92df4826b11d04cfedd40e6a3d4404e512dd315f546e9ca01",756978],["7643033aa7e3bb69cc46d37a6854a428f5640b557ad227a6fdf8781e99b6c39e",840954],["2aba8ba11ce641dc261170a023b245a3928d1f020c679e939764ff4b2a69ccaf",758796],["b891547927f293afe275a57ccff1b998721744afb483cc0a81f4dd7c3a511de6",25658],["57409d9060d466c1ba66327aa2d1c18a8151f585075cde686edf7b6601581f83",35094],["05336a881b73b1134c3696117441b510c862c41e4c5ad36290166955d825dd6c",418470],["09c1d11b79f9ba65e7559faadd266dd808c2856b9c1d2608b9c8a4cf0e5d92da",531718],["ac7660272f7226f87df9ad92a899e5ef57d2843be751876747726e9afdb4f7f0",1016366],["abde8056690453c480da3917f1b02b3a83d704fa345ebeb0f845259d1ae87aa5",743540],["b24b6e446f88a1c67fe389476b69cd0fa54fbabc9571035fedcd634e3319ea68",731326],["bfa5d0bb7aa626eb04dde0656e6443924d10d96e6519db8af0266a81a28e0244",708318],["9644b20dfb493a22dac624b1a199b5569135a3a508c3456c770e779b10e8fd02",542798],["d0a2f1c68d8ae0be4f779cfb33006287e518b01250309a167d6ee06fa68d3476",662268],["b6f95ac7d61cadbc733f74b9fbf684c6ca2490d833761c2dd22704f5fe959f98",540426],["002a7a3fd9b6efd84c37eaf095f01fdd04313670cb87c8d6822a640a299486ec",318234],["b88a1e2c4bd4cb440a79d22c3efa9c3c8a754742d4b8b1d0a14d64cc2f3a95c1",342570],["e964feefc29cb0fe288cd96f2a1cc3b8314011200a02cfb9d7faffbf23f85f8e",821988],["66f90bd095b48a3424fc77de820338a10c0d979167ea3c7df6c0f0d003bed580",635776],["cbdce4964312b8649cf9a7697f52ea164d03e614af873ea8e3990abd5880b4a1",703216],["81fe7916acca62eca02ab18f00fadc5ac9f336c28414268b8cc3b5fbea766598",784142],["73d24f0a4b20d9c95b7f0f90942dc17b2222fe783c6e2a7901226c42b72cb510",298682],["ce843a9cfa3372ac207a0ebd773876706ac75843e28c152f06a2f7a999b1c133",529430],["4dc3dae1b48cb297fd5c27c880895ce439fdc409b68657166cd37d41a7699225",547970],["b66a2cbaf3718196dc4986016a76c773346161edfea0ecbbf8da5445a8ed6be0",641432],["8488f27082f280dd1a92a9a066642a8ce2f4a00d5be76bbcf25ad3f4019e7866",478140],["a5a3a0d0d9295bb029b282409ecd3f4453b8b8a36c43cc9c0cbb7bf0800efc86",774524],["8adb92fbde8463c9d1d2dfff579a6eb77cf7f7def939298565171812554a1cd1",240062],["23ab755df84543f1fd88251608aa0f40879cbc644fc16d811ee8d98b01e405de",343060],["01166a5b6567349d61158ebc7a718f71a9ceb4557a8c09ad38e3acad7eabb803",178926],["e42ecfdc7fc2a7aebcba94de6f8bbd9b5b13b16aee9fd3688dcb41b38b22533d",366384],["7c79f16e53a22c895096f8f8d90805a21fce7b73d7e63b1dace7cbee26072e58",387520],["a151f982c86e83106bf8669674bd63ba9c0dcdbadc4bf8365e25cc4504ff8e2f",423984],["a1c70214b1b74d8d74d3b4d536d3050c688715abfb8147bdc30a99a1ec3d2773",538074],["a326bbf97752e220db8bbe456c26596ecc0a4c5b719d69252b869e9f27243741",557606],["b3cba09f0bd902881ff19d543cda69d3e207548913e383bf1d3aa72b6086c7a4",593762],["0b8fef839925efd73da38064bccd6820bb7dae85a1b0c8c294d88ba4d0af01a1",971732],["f9234f9448e819e428d8671c0d6e9dfb3968b086555ea6d84aaad7b208d2df61",210592]],"index":"edff2f6ab1577104eef150d7026a3f09f2472f178e1221c2b62ed7d3973321f4","credit":"Written by Alan Moore. Art by Dave Gibbons. Colors by John Higgins."},"stories":["Cover","Introduction","I. At Midnight, All the Agents...","II. Absent Friends","III. The Judge of All the Earth","IV. Watchmaker","V. Fearful Symmetry","VI. The Abyss Gazes Also","VII. A Brother to Dragons","VIII. Old Ghosts","IX. The Darkness of Mere Being","X. Two Riders Were Approaching...","XI. Look on My Works, Ye Mighty...","XII. A Stronger Loving World","Closing quotation","Glimpses: Sketches, process and development"]}]]){
  if(books.has(slug))throw Error('Duplicate comic');
  books.set(slug,entry);
}
// END image editions
const publicIds=[...books.keys()];
const chapterList=fetch('/audiobooks/chapters.json?v=fa181e0a88ef',{priority:'high'}).then(r=>r.json()).then(data=>{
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
  .then(()=>fetch('/audiobooks/covers.json',{priority:'low'})).then(r=>r.ok?r.json():{}).catch(()=>({}));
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
  comicReader.searchSaved(filter.value);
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
      button.append(noAudio(books.get(r.slug).comic));
      const comic=books.get(r.slug).comic;
      button.setAttribute('aria-label',button.getAttribute('aria-label')+(comic?', '+(comic.format||'Comic')+', no audio':', text only'));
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
function noAudio(comic=false){
  const icon=document.createElement('span');
  icon.title=(comic?.format||(comic?'Comic':'Text only'))+', no audio';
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
    const comic=books.get(id).comic;
    if(comic)b.dataset.comic='true';
    note.append(noAudio(comic),comic?(comic.format||'Comic'):id==='cave'?'Greek · Text only':'Text only');by.append(note);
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
    const res=await fetch('/audiobooks/history.php',{credentials:'same-origin',redirect:'error',cache:'no-store',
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
      pending=bookGloss.resource('/audiobooks/parallel/'+spec.file).then(data=>{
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
const dockReady=fetch('/audiobooks/dock.css?v=7906b77ee91e',{priority:'high'})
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
    const page=await fetch('/library/?shelf-update='+checkedShelf,{cache:'no-store',priority:'low',signal:AbortSignal.timeout(8000)});
    if(!page.ok||page.redirected)return;
    const html=await page.text();
    const next=html.match(/data-worker="((?:\/library\/|\.\/)?sw\.js\?v=[a-f0-9]+)"/)?.[1];
    if(!next)return;
    const pin=html.match(/data-text-shelf="([a-f0-9:]+)"/)?.[1];
    if(pin)offlineLibrary.offer(pin);
    worker=next;
  }
  await navigator.serviceWorker.register(worker,{updateViaCache:'none'});
  // Refresh only our old navigation worker, never an edition or another app.
  if(!checkedShelf){
    const old=await navigator.serviceWorker.getRegistration('/audiobooks/');
    if(old?.scope===location.origin+'/audiobooks/'&&
       new URL(old.active?.scriptURL||location.href).pathname==='/audiobooks/sw.js')
      old.update().catch(()=>{});
  }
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
// A corrected print edition can merge spurious headings or reflow the
// paragraph under a bookmark. Convert the old paragraph index only once.
function revisedChapter(slug,ch){
  return slug==='read-1984-partial'&&ch>18&&ch<=24?Math.max(18,ch-3):ch;
}
function revisedPlace(slug,ed=null){
  const entry=books.get(slug)?.prose,move=entry?.migration;
  if(!move||ed&&ed.hash!==entry.hash)return;
  const prefix='audiobooks:text:v1:'+slug,tag='print6';
  const offset=(sizes,n)=>sizes.slice(0,n-1).reduce((s,t)=>s+t,0);
  const translate=(old,from,to)=>{
    const i=from+(Number(old.word)||0);
    const step=move.shifts.findLast(row=>row[0]<=i);
    return {...old,word:Math.max(0,i+(step?.[1]||0)-to),[tag]:true};
  };
  try{
    if(!ed){
      const old=oldPlace(prefix)||{};
      if(!old[tag])localStorage.setItem(prefix,JSON.stringify(translate(old,0,0)));
      return;
    }
    const chapterKey='audiobooks:offline-chapter:'+slug+':'+ed.lang;
    const marker=chapterKey+':'+tag;
    if(localStorage.getItem(marker))return;
    const current=Number(oldPlace(chapterKey));
    const key=prefix+':offline:'+ed.lang+':';
    // Read from old keys before installing a new value at a lower number.
    const order=move.old.map((_,i)=>i+1);
    if(current>0&&current<=order.length)order.unshift(current);
    const pending=order.map(ch=>[ch,oldPlace(key+ch)]);
    const writes=new Map();
    for(const [ch,old] of pending){
      if(!old||old[tag])continue;
      const dest=revisedChapter(slug,ch);
      if(writes.has(dest))continue;
      writes.set(dest,translate(old,offset(move.old,ch),offset(move.new,dest)));
    }
    for(const [dest,pos] of writes)localStorage.setItem(key+dest,JSON.stringify(pos));
    if(current)localStorage.setItem(chapterKey,String(revisedChapter(slug,current)));
    localStorage.setItem(marker,'1');
  }catch{} // Reading must not depend on writable storage.
}
function printBlock(s,i,entry){
  const subheading=entry?.chapterHeadings&&/^(?:Chapter \d+|EPILOGUE|ACKNOWLEDGMENTS)$/.test(s);
  return [!i?'h3':subheading?'h4':'p',[s]];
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
  const comic=books.get(slug).comic;
  const text=offline||books.get(slug).text;
  if(!offline&&books.get(slug).prose)revisedPlace(slug);
  const prior=fromShelf||offline?null:bookSpots.remember(slug,spot,text,activeSlug===slug?active?.contentWindow:null);
  const label=title+(comic?'':spot?.ch?' \u00b7 Ch. '+spot.ch:'');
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
      else if(comic)comicReader.mount(d,slug,spot);
      else if(text)bookText.prepare(d,slug,edition,spot);
      if(books.get(slug).prose){
        const ink=d.createElement('style');
        ink.textContent='.ab-text #reader p{white-space:pre-line;overflow-wrap:anywhere}';d.head.append(ink);
      }
      if(!offline&&history.state?.savedText)history.replaceState({...history.state,savedText:null},'');
      if(!offline&&!comic)bookSpots.mount(d,slug,mountedRows,spot,books.get(slug),()=>{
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
      fallback.hidden=true;notice.textContent='';document.title=title+' | Library';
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
  if(comic)f.srcdoc=bookText.template;
  else if(text){
    try{
      edition=offline?await offlineLibrary.read(slug,spot):books.get(slug).prose?
        await offlineLibrary.prose(slug):await bookGloss.resource(text);
      if(!current())return;
      if(!['reading-gloss/1','reading-prose/1'].includes(edition.format)||edition.title!==title||!edition.sections?.length)return fail();
      f.srcdoc=bookText.template;
    }catch{return fail()}
  }else f.src=route+bookSpots.frameHash(slug,rows,spot);
  host.append(f);
  requestAnimationFrame(mountWhenReady);
}
async function navigate(){
  const link=new URL(location.href).searchParams.get('book');
  let slug=bookSpots.shelfId(link);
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
    if(offlineLibrary.volume(slug,saved.lang)){
      const ch=link==='read-1984-partial'&&offlineLibrary.volume(slug,saved.lang).hash===books.get(slug).prose?.hash?
        revisedChapter(slug,saved.ch):saved.ch;
      return switchBook(slug,{...saved,ch,saved:true});
    }
  }
  const page=Number(new URLSearchParams(location.hash.slice(1)).get('page'));
  const spot=books.get(slug).comic&&page?{page}:bookSpots.read(chapters?.[slug]||[]);
  if(spot&&link==='read-1984-partial')spot.ch=revisedChapter(slug,spot.ch);
  switchBook(slug,spot);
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
    for(const url of ['/library/',privateBase+publishedIndex,'/audiobooks/chapters.json?v=fa181e0a88ef','/audiobooks/dock.css?v=7906b77ee91e']){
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
            const r=await fetch('/audiobooks/offline-text/'+hash+'.bin',{signal:timeout.signal,credentials:'omit',cache:'no-store',redirect:'error'});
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
  // The online reader and offline search open the same immutable paragraph
  // blocks. Merely opening a book does not turn on the offline collection.
  async function prose(slug){
    const {title,author,prose:entry}=books.get(slug);
    const {hash,parts,language,note}=entry;
    await ready;
    let file=db&&volume(slug)?.hash===hash?await get(hash).catch(()=>null):null;
    if(!file){
      const response=await fetch('/audiobooks/offline-text/'+hash+'.bin',{credentials:'omit',redirect:'error'});
      if(response.status!==200)throw Error('Text unavailable');
      file=await response.blob();
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
      if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==hash)throw Error('Wrong text');
    }
    let start=0;
    const sections=[];
    for(const [label,lengths] of parts){
      const blocks=[];
      for(const size of lengths){
        const lines=await decode(file.slice(start,start+size));
        start+=size;
        for(const s of lines)blocks.push(printBlock(s,blocks.length,entry));
      }
      if(blocks[0]?.[1][0]!==label)throw Error('Wrong section');
      sections.push({label,id:String(sections.length+1),blocks});
    }
    if(start!==file.size)throw Error('Incomplete text');
    return {format:'reading-prose/1',title,author,work:note,language,links:[],attribution:'',sections};
  }
  async function read(slug,spot){
    const ed=volume(slug,spot?.lang),{title,author}=books.get(slug);
    const print=books.get(slug).prose;
    revisedPlace(slug,ed);
    const key='audiobooks:offline-chapter:'+slug+':'+ed.lang;
    const ch=Math.min(ed.parts.length,Math.max(1,Number(spot?.ch)||Number(oldPlace(key))||1));
    const [label,blocks]=ed.parts[ch-1],file=await get(ed.hash),lines=[];
    for(const [pos,size] of blocks)lines.push(...await decode(file.slice(pos,pos+size)));
    if(!lines.length)throw Error('Empty chapter');
    const note=print&&ed.hash!==print.hash?'Older saved copy. Reconnect to finish updating.':print?.note;
    return {format:'reading-prose/1',title,author,work:note||'Saved text',language:ed.lang||print?.language||'und',links:[],
      attribution:'',key,ch,ed,sections:[{label,id:String(ch),blocks:lines.map((s,i)=>printBlock(s,i,print))}]};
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
    const url=new URL(location.href);url.searchParams.delete('start');url.searchParams.set('book',bookSpots.linkId(slug));
    url.hash=ed.lang?'':'ch='+ch;
    history.replaceState({...history.state,savedText:{slug,ch,lang:ed.lang},resumeHere:url.href},'',url);
  }
  return {ready,find,settings,volume,read,prose,mount,offer,enabled,catalogue};
})();
boot();
