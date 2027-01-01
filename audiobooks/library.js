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
    const filmFind=edition.film&&movieCues.attach(d,edition,tokens,spot,go);
    function find(){
      clear();results.replaceChildren();
      if(filmFind)return filmFind();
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
// BEGIN film scripts
// A prose edition can attach intervals to source character spans. Search plain
// script text, never generated time labels or the third-party subtitles.
const movieCues=(()=>{
  const cache=new WeakMap();
  const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const clock=ms=>{
    const t=Math.floor(ms/1000);
    const pad=n=>String(n).padStart(2,'0');
    return Math.floor(t/3600)+':'+pad(Math.floor(t/60)%60)+':'+pad(t%60);
  };
  const label=(edition,row)=>row?(edition.film.level==='word'?'Word ':'Subtitle ')+clock(row[2]):'Untimed';
  function index(edition){
    if(cache.has(edition))return cache.get(edition);
    let block=0;
    const pages=edition.sections.map((section,n)=>{
      const starts=[],blocks=[],text=[];
      let length=0;
      for(const [, [s],spans=[]] of section.blocks){
        const normalized=fold(s);
        if(normalized){
          starts.push(length);
          blocks.push({id:block,s,spans});
          text.push(normalized);
          length+=normalized.length+1;
        }
        block++;
      }
      return {text:text.join(' '),starts,blocks,ch:n+1,section:section.label};
    });
    cache.set(edition,pages);
    return pages;
  }
  function offset(s,n){
    // Return a UTF-16 position in the original, retaining accents and hyphens.
    for(const m of s.matchAll(/[\p{L}\p{N}\p{M}]+/gu)){
      const k=fold(m[0]).length;
      if(n<k)return m.index+Math.min(n,m[0].length-1);
      n-=k+1;
    }
    return s.length;
  }
  function *find(edition,term){
    if(!term)return;
    for(const page of index(edition)){
      const {text,starts,blocks,ch,section}=page;
      let i=0;
      for(let at=text.indexOf(term);at>=0;at=text.indexOf(term,at+term.length)){
        const end=at+term.length;
        while(starts[i+1]<=at)i++;
        let j=i;
        while(starts[j+1]<end)j++;
        const first=blocks[i],last=blocks[j];
        const a=offset(first.s,at-starts[i]),b=offset(last.s,end-1-starts[j])+1;
        let row,anchor;
        for(let k=i;k<=j&&!row;k++){
          row=blocks[k].spans.find(r=>r[1]>(k===i?a:0)&&r[0]<(k===j?b:Infinity));
          if(row)anchor=blocks[k].id;
        }
        const highlight=i===j?first.s.slice(a,b):[first.s.slice(a),
          ...blocks.slice(i+1,j).map(b=>b.s),last.s.slice(0,b)].join(' ');
        yield {ch,section,first:first.id,last:last.id,anchor,row,before:(a>55?'…':'')+first.s.slice(Math.max(a-55,0),a),
          highlight,after:last.s.slice(b,b+85)+(last.s.length>b+85?'…':'')};
      }
    }
  }
  function results(root,items,open,global){
    const d=root.ownerDocument;
    root.replaceChildren();
    let total=0;
    for(const {entry,hit,slug} of items){
      const b=d.createElement('button');
      b.type='button';
      const head=d.createElement(global?'span':'small'),clip=d.createElement('span'),mark=d.createElement('mark');
      head.textContent=(global?entry.title:hit.section)+' · '+label(entry,hit.row);
      if(hit.row)b.dataset.filmMs=hit.row[2];
      if(global)b.dataset.passage=slug;
      mark.textContent=hit.highlight;
      clip.append(hit.before,mark,hit.after);b.append(head,clip);
      b.onclick=()=>open(hit,slug);
      root.append(b);
      if(++total>=100)break;
    }
    return total;
  }
  function attach(d,edition,tokens,spot,go){
    const css=d.createElement('style');
    css.textContent='.ab-text #reader .film-line{position:relative;margin-block:.65em}'+
      '.ab-text #reader .film-line:before{content:attr(data-clock);display:inline-block;vertical-align:.13em;color:var(--accent);'+
      'font:550 .72em/1.2 ui-monospace,monospace;margin-inline-end:.65em;font-variant-numeric:tabular-nums}'+
      '.ab-text #reader [data-film-ms]{cursor:pointer}'+
      '.ab-text #reader [data-film-ms]:hover,.ab-text #reader .film-picked{background:color-mix(in srgb,var(--accent) 16%,transparent);text-decoration:underline;text-decoration-color:var(--accent);text-underline-offset:.12em}'+
      '@media(min-width:1100px){.ab-text:not(.ab-find) #reader .film-line:before{position:absolute;right:100%;top:.45em}}';
    d.head.append(css);
    let pos=0,chosen;
    function pick(w){
      if(chosen){
        chosen.classList.remove('film-picked');
        const p=chosen.parentElement;
        p.dataset.clock=clock(+p.querySelector('[data-film-ms]').dataset.filmMs);
      }
      chosen=w;
      if(!w)return;
      w.classList.add('film-picked');
      w.parentElement.dataset.clock=clock(+w.dataset.filmMs);
    }
    for(const section of edition.sections){
      for(const [,[s],spans] of section.blocks){
        const el=tokens[pos++];
        if(!spans?.length)continue;
        el.classList.add('film-line');
        el.dataset.clock=clock(spans[0][2]);
        el.replaceChildren();
        let prev=0;
        for(const row of spans){
          const [a,b,start,end]=row;
          if(!(a>=prev&&b>a&&b<=s.length&&start>=0&&end>start))throw Error('Wrong film clock');
          const w=d.createElement('span');
          w.dataset.filmMs=start;
          w.title=label(edition,row)+' – '+clock(end);
          w.textContent=s.slice(a,b);
          el.append(s.slice(prev,a),w);prev=b;
        }
        el.append(s.slice(prev));
      }
    }
    d.getElementById('reader').addEventListener('click',e=>{
      const w=e.target.closest('[data-film-ms]');
      if(w&&d.getSelection()?.isCollapsed)pick(w);
    });
    let marked=[];
    const show=hit=>{
      for(const el of marked)el.classList.remove('ab-found');
      marked=tokens.slice(hit.first,hit.last+1);
      for(const el of marked)el.classList.add('ab-found');
      const w=hit.row&&tokens[hit.anchor]?.querySelector('[data-film-ms="'+hit.row[2]+'"]');
      pick(w);go(marked[0]);
    };
    let selected=spot?.filmHit;
    if(spot?.hit){
      const {p,a,b,match}=spot.hit;
      const part=edition.sections[spot.ch-1];
      const block=part?.blocks[p];
      if(!block||block[1][0].slice(a,b)!==match)throw Error('Stale film result');
      const first=edition.sections.slice(0,spot.ch-1).reduce((n,s)=>n+s.blocks.length,p);
      const row=block[2]?.find(r=>r[1]>a&&r[0]<b);
      selected={first,last:first,anchor:first,row};
    }
    if(selected)d.defaultView.requestAnimationFrame(()=>d.defaultView.requestAnimationFrame(()=>show(selected)));
    d.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||d.getElementById('search-dialog').open)return;
      for(const el of marked)el.classList.remove('ab-found');
      pick(null);
    });
    return ()=>{
      for(const el of marked)el.classList.remove('ab-found');
      pick(null);
      const query=fold(d.getElementById('search-query').value);
      function *matches(){for(const hit of find(edition,query))yield {hit,entry:edition}}
      const count=results(d.getElementById('search-results'),matches(),hit=>{
        if(!d.defaultView.matchMedia('(min-width:1121px)').matches)d.getElementById('search-dialog').close();
        show(hit);
      },false);
      d.getElementById('search-status').textContent=query?(count===100?'First 100 matches':count+' match'+(count===1?'':'es')):'';
    };
  }
  function onShelf(data,open){
    const el=document.createElement('section');
    el.className='passages';el.hidden=true;
    document.querySelector('#matches').append(el);
    return q=>{
      const needle=fold(q);
      function *all(){
        if(needle.length<3)return;
        for(const [slug,entry] of Object.entries(data)){
          for(const hit of find(entry,needle))yield {entry,hit,slug};
        }
      }
      const n=results(el,all(),open,true);
      el.hidden=!n;
      if(n)document.querySelector('#match-count').textContent=n===100?'First 100 passages':n+' passage'+(n===1?'':'s');
    };
  }
  return {attach,onShelf,label};
})();
const filmShelf=[{"id":"read-film-2001","title":"2001: A Space Odyssey","author":"Stanley Kubrick & Arthur C. Clarke","aliases":"film movie script 1968 Screenplay","words":17057,"language":"en","note":"1968 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":1968,"source":"https://www.subtitlecat.com/subs/1544/2001.A.Space.Odyssey.1968.1080p.BluRay.x264-%5BYTS.AM%5D.en.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"faaad97bbe35218d1b0263aaa78954ab4688f7073528867002f1ee78af636d35","parts":[["Screenplay",[14698,15148,11736]]],"filmAt":41582},{"id":"read-film-amelie","title":"Amélie","author":"Jean-Pierre Jeunet & Guillaume Laurant","aliases":"film movie script 2001 English dialogue","words":7044,"language":"en","note":"2001 · Subtitle times, not individual word starts (English translation). Untimed passages have no confirmed match.","film":{"level":"caption","year":2001,"source":"https://www.subtitlecat.com/subs/1715/Le.Fabuleux.Destin.d.Amelie.Poulain.2001.720p.BluRay.x264-SiNNERS_%5BEnglish%5D%20%28SUBRIP%29.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"8a02d58723f9a4ed85b161e98d59b0b573c4c38c0ca17a525c8265f3738ca6c4","parts":[["English dialogue",[14527,3140]]],"filmAt":17667},{"id":"read-film-avatar","title":"Avatar","author":"James Cameron","aliases":"film movie script 2009 Screenplay","words":34804,"language":"en","note":"2009 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":2009,"source":"https://www.subtitlecat.com/subs/1493/Avatar.2009.2160p.4K.BluRay.x265.10bit.AAC5.1-%5BYTS.MX%5D-eng-en.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"f28d479a56b95e8ace69cea251c6ba3c7d07115457cc9263a5f774b56b3d2c92","parts":[["Screenplay",[15448,14922,14790,14626,14735,14121]]],"filmAt":88642},{"id":"read-film-coraline","title":"Coraline","author":"Henry Selick","aliases":"film movie script 2009 Screenplay","words":24146,"language":"en","note":"2009 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":2009,"source":"https://www.subtitlecat.com/subs/1531/Coraline.2009.1080p.BluRay.H264.AAC-RARBG-en.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"75aa011a2c96160e79d709b8b873417a41f0df05bfdf4d5bdae6f40f79b73ec1","parts":[["Screenplay",[14863,14887,14111,14362,2198]]],"filmAt":60421},{"id":"read-film-deadpool","title":"Deadpool","author":"Rhett Reese & Paul Wernick","aliases":"film movie script 2016 Shooting script","words":27027,"language":"en","note":"2016 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":2016,"source":"https://www.subtitlecat.com/subs/887/Deadpool%20%282016%29%20BluRay%20H264%20DolbyD%205.1%20%2B%20nickarad.eng.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"c69df5986650174a9994da04f19b27195712f63b75e2f7454ce43ede5b67337c","parts":[["Shooting script",[15603,15131,15241,15194,10232]]],"filmAt":71401},{"id":"read-film-eternal-sunshine","title":"Eternal Sunshine of the Spotless Mind","author":"Charlie Kaufman","aliases":"film movie script 2004 Shooting script","words":25901,"language":"en","note":"2004 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":2004,"source":"https://www.subtitlecat.com/subs/1653/Eternal%20Sunshine%20of%20the%20Spotless%20Mind%20%282004%29%20eng.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"2a630801c66ef8f84d0edebc9d25191ae77d4f1d31254fb79db6d6eee84bfc61","parts":[["Shooting script",[13339,13666,13839,13595,4156]]],"filmAt":58595},{"id":"read-film-fantastic-mr-fox","title":"Fantastic Mr. Fox","author":"Wes Anderson & Noah Baumbach","aliases":"film movie script 2009 Screenplay","words":21421,"language":"en","note":"2009 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":2009,"source":"https://www.subtitlecat.com/subs/128/Fantastic.Mr.Fox.2009.1080p.BrRip.x264.YIFY.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"1beab31c98bdb542fcf91ba32478d7ed98040b93c3256aab6008f19762883c9a","parts":[["Screenplay",[14000,14111,14375,8091]]],"filmAt":50577},{"id":"read-film-good-will-hunting","title":"Good Will Hunting","author":"Matt Damon & Ben Affleck","aliases":"film movie script 1997 Screenplay","words":23460,"language":"en","note":"1997 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":1997,"source":"https://www.subtitlecat.com/subs/1684/Good.Will.Hunting.1997.1080p.BrRip.x26.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"3c3467faaa4b8833d4d2dbc2a0b6ef6657f5a0a568875559cb702c823fe74ea8","parts":[["Screenplay",[14759,14170,13903,11140]]],"filmAt":53972},{"id":"read-film-hercules","title":"Hercules","author":"Ron Clements & John Musker","aliases":"film movie script 1997 Dialogue transcript","words":12541,"language":"en","note":"1997 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":1997,"source":"https://www.subtitlecat.com/subs/1603/Hercules.1997.1080p.BluRay.x264-%5BYTS.AG%5D.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"5fd5c4abc5bd0cc2e79f3d06a9f16c231e25799d5ee81ac66954f10611718e46","parts":[["Dialogue transcript",[14675,14161,1022]]],"filmAt":29858},{"id":"read-film-in-and-of-itself","title":"In & Of Itself","author":"Derek DelGaudio","aliases":"film movie script 2020 Performance transcript","words":8871,"language":"en","note":"2020 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":2020,"source":"https://www.subtitlecat.com/subs/253/Derek.DelGaudios.In.Of.Itself.2020.720p.WEBRip.x264.AAC-%5BYTS.MX%5D.eng.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"728c9f02e335bef062583e5ae5b7d28969c288a4a8d4f5ce7ac26cc1bf7e4d21","parts":[["Performance transcript",[12903,6142]]],"filmAt":19045},{"id":"read-film-magnolia","title":"Magnolia","author":"Paul Thomas Anderson","aliases":"film movie script 1999 Screenplay","words":40749,"language":"en","note":"1999 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":1999,"source":"https://www.subtitlecat.com/subs/331/Magnolia.1999.1080p.BluRay.x265-RARBG.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"c77883247881925c1d0302e010b9924f467bfbc6772b2a58686b2ea35561bc3f","parts":[["Screenplay",[13977,13810,13942,14082,13319,12956,9394]]],"filmAt":91480},{"id":"read-film-memento","title":"Memento","author":"Christopher Nolan","aliases":"film movie script 2000 Dialogue transcript","words":9380,"language":"en","note":"2000 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":2000,"source":"https://www.subtitlecat.com/subs/782/Memento.2000.1080p.720p.BluRay.x264.%5BYTS.MX%5D-English.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"edde20950b8e89954d078ebeb60bad4cc043f52fc2f551f25d143efa8618ffb6","parts":[["Dialogue transcript",[13055,6760]]],"filmAt":19815},{"id":"read-film-phantom-thread","title":"Phantom Thread","author":"Paul Thomas Anderson","aliases":"film movie script 2017 Dialogue transcript","words":6782,"language":"en","note":"2017 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":2017,"source":"https://www.subtitlecat.com/subs/500/Phantom.Thread.2017.720p.BluRay.x264.%5BYTS.MX%5D-English.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"8f3088c46f16c003922b9bab2abca5626d9e5cd2d6c4ab6f9035d931f60c35e0","parts":[["Dialogue transcript",[13154,934]]],"filmAt":14088},{"id":"read-film-pulp-fiction","title":"Pulp Fiction","author":"Quentin Tarantino","aliases":"film movie script 1994 Screenplay","words":27748,"language":"en","note":"1994 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":1994,"source":"https://www.subtitlecat.com/subs/1650/Pulp.Fiction.1994.1080p.BluRay.x265-RARBG-en.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"d433b34778ac7cf8731210736f6e6242a430edc3c2d2221f7fd51eb7acc701ca","parts":[["Screenplay",[13647,13910,13831,13815,8487]]],"filmAt":63690},{"id":"read-film-ratatouille","title":"Ratatouille","author":"Brad Bird","aliases":"film movie script 2007 Dialogue transcript","words":7494,"language":"en","note":"2007 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":2007,"source":"https://www.subtitlecat.com/subs/1687/Ratatouille.2007.1080p.BluRay.x265-RARBG.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"917ed6ffa86bbe0a4ce89f80bfd879431fd7d4cb823a662c672567bc668a513c","parts":[["Dialogue transcript",[14100,3098]]],"filmAt":17198},{"id":"read-film-sabrina","title":"Sabrina","author":"Billy Wilder, Samuel A. Taylor & Ernest Lehman","aliases":"film movie script 1954 Dialogue transcript","words":10030,"language":"en","note":"1954 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":1954,"source":"https://www.subtitlecat.com/subs/1591/Sabrina.1954.720p.Bluray.x264.anoXmous_eng.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"335f47fb8aa6de99d7180f4c793f7599df03216087e081d3f04059a4938815c2","parts":[["Dialogue transcript",[14098,8989]]],"filmAt":23087},{"id":"read-film-silence-of-the-lambs","title":"The Silence of the Lambs","author":"Ted Tally","aliases":"film movie script 1991 Dialogue transcript","words":38556,"language":"en","note":"1991 · Subtitle times, not individual word starts. Untimed passages have no confirmed match.","film":{"level":"caption","year":1991,"source":"https://www.subtitlecat.com/subs/7/The.Silence.Of.The.Lambs.1991.720p.BluRay.X264.YIFY.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"778ae923ae5472e97a99765d26686a3e6b0d2bc452f14e15018dd7e69390b36b","parts":[["Dialogue transcript",[14452,4395]],["Screenplay draft (untimed)",[15000,14789,14802,14318,14391,5243]]],"filmAt":97390},{"id":"read-film-the-shining","title":"The Shining","author":"Stanley Kubrick & Diane Johnson","aliases":"film movie script 1980 Post-production script","words":23243,"language":"en","note":"1980 · Subtitle times, not individual word starts (US cut). Untimed passages have no confirmed match.","film":{"level":"caption","year":1980,"source":"https://www.subtitlecat.com/subs/1647/The.Shining.1980.US.DC.REMASTERED.1080p.BluRay.x265-RARBG.html","attribution":"Times can vary between cuts. Search matches in the script, not a substituted caption transcript."},"hash":"3365b0d4bb8b5dedfde710bfa264aacf3694a704527263dd96f3e9f028dfdd97","parts":[["Post-production script",[12184,11384,10880,5494]]],"filmAt":39942}];
// END film scripts
for(const entry of [...readingShelf,...filmShelf]){
  if(books.has(entry.id))throw Error('Repeated shelf entry');
  books.set(entry.id,{title:entry.title,author:entry.author,aliases:entry.aliases||entry.series||'',text:true,prose:entry,
    words:entry.words,get titleCard(){return printJacket(entry)},stories:entry.parts.map(part=>part[0])});
}
// END print shelf
// BEGIN image editions
// GEB is part of the opt-in book archive. Watchmen is always independent.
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

  const pageKey=slug=>'library:pages:v1:'+slug;
  const pageDB=slug=>new Promise((resolve,reject)=>{
    const r=indexedDB.open(pageKey(slug),1);
    r.onupgradeneeded=()=>r.result.createObjectStore('pages');
    r.onerror=()=>reject(r.error);
    r.onsuccess=()=>resolve(r.result);
  });
  const inArchive=slug=>slug==='geb'&&offlineLibrary.enabled();
  function reserve(slug,spec,status,managed=false){
    const key=pageKey(slug);
    const preference=value=>value==='all'||value==='off'||value==='on'?value:slug==='watchmen'?'off':'on';
    let mode='on',stopped=false,turn=0,bg,anchor=0,complete=false;
    const preferenceNow=()=>{try{return managed?'all':preference(localStorage.getItem(key))}catch{return mode}};
    mode=preferenceNow();
    const db=pageDB(slug).catch(()=>null);
    async function stored(n){
      const conn=await db;
      // Legacy Nearby users may have saved pages but no preference key.
      // Do not fetch more, but keep those pages readable until explicit removal.
      if(!conn||stopped)return;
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
        complete=false;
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
          if(!stopped&&id===turn&&mode===preferenceNow()&&managed===inArchive(slug))accepted=action(store,read.result);
        };
      });
    }
    async function save(page,blob,trim=false){
      anchor=page;
      const all=mode==='all';
      if(stopped||mode==='off'||managed!==inArchive(slug)||(all&&complete))return;
      bg?.abort();
      const id=++turn;
      const keep=windowFor(spec,page),saved=new Set(),owner=(managed?'archive:':'')+Date.now()+':'+Math.random();
      // Fetch the reader's surroundings first, then fill the rest without
      // replacing the existing rolling cache or requesting saved pages again.
      if(all){
        const near=new Set(keep);
        for(let n=1;n<=spec.pages.length;n++)if(!near.has(n))keep.push(n);
      }
      const row=(i,data)=>({hash:spec.pages[i-1][0],blob:data});
      const task=bg=new AbortController();
      const show=note=>{
        if(stopped||id!==turn)return;
        if(all){
          complete=saved.size===spec.pages.length;
          const label=complete?'All '+saved.size+' pages saved':saved.size+' / '+spec.pages.length+' pages';
          status(mode,label+(note?' \u00b7 '+note:''),saved.size,note);
          return;
        }
        let a=page,b=page,bytes=0;
        for(const i of saved)bytes+=spec.pages[i-1][1];
        while(saved.has(a-1))a--;
        while(saved.has(b+1))b++;
        status(mode,saved.size?'Pages '+a+'\u2013'+b+' \u00b7 '+(bytes/1e6).toFixed(1)+' MB'+(note?' \u00b7 '+note:''):note);
      };
      try{
        const ok=await write(id,store=>{
          const keys=store.getAllKeys();
          keys.onsuccess=()=>{
            // Moving through cached pages is not a reason to evict either
            // edge. Only trim once we actually have new bytes to put there.
            const adding=!keys.result.includes(page);
            for(const i of keys.result){
              if(i==='owner')continue;
              if(!spec.pages[i-1]||!all&&(trim||adding)&&!keep.includes(i))store.delete(i);
              else if(i!==page){
                const r=store.get(i),[hash,size]=spec.pages[i-1];
                r.onsuccess=()=>{
                  if(r.result.hash===hash&&r.result.blob?.size===size)saved.add(i);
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
        const pending=keep.filter(n=>!saved.has(n)).values();
        async function fill(){
          for(const i of pending){
            if(task.signal.aborted)return;
            if(!navigator.onLine)throw Error('Offline');
            const data=await load(i,AbortSignal.any([task.signal,AbortSignal.timeout(25000)]));
            if(task.signal.aborted)return;
            if(!await write(id,(store,current)=>{
              if(current!==owner)return false;
              if(!all)for(const old of saved){
                if(!keep.includes(old)){store.delete(old);saved.delete(old)}
              }
              store.put(row(i,data),i);
              return true;
            }))return;
            saved.add(i);show('');
          }
        }
        await Promise.all(Array.from({length:all?4:1},fill));
        if(managed&&complete&&!task.signal.aborted){
          const tag=await archiveTag();
          return write(id,(store,current)=>{
            if(current!==owner)return false;
            store.put(tag,'owner');
            return true;
          });
        }
      }catch(e){
        task.abort();
        show(e.name==='QuotaExceededError'?'Storage full':'Paused');
      }
    }
    async function set(next,blob){
      const trim=mode==='all'&&next==='on';
      mode=next;complete=false;bg?.abort();
      const id=++turn;
      status(mode,mode==='off'?'Off':'Saving...');
      if(mode==='off'){
        try{
          if(await write(id,store=>{store.clear();return true})){
            if(slug==='watchmen'&&id===turn)await forgetIndex(slug,spec);
          }else if(id===turn)status(mode,'Storage unavailable');
        }catch{if(id===turn)status(mode,'Could not clear pages')}
      }else if(anchor&&blob)save(anchor,blob,trim);
    }
    status(mode,mode==='off'?'Off':mode==='all'?'Checking pages...':'Up to '+(spec.limit/1e6)+' MB');
    return {
      load,save,
      pause(){bg?.abort();turn++},
      choose(next,blob){
        try{localStorage.setItem(key,next)}catch{status(mode,'Storage unavailable');return}
        return set(next,blob);
      },
      change(e,blob){if(e.key===key)set(preferenceNow(),blob)},
      close(){stopped=true;turn++;bg?.abort();db.then(conn=>conn?.close())}
    };
  }

  // Keep the searchable layer separate from the image reserve. A query needs
  // one small, pinned file, never an image request for every match.
  const recentIndexes=new Map();
  const indexURL=(slug,spec)=>'/audiobooks/comics/'+slug+'/'+spec.index+'.bin';
  const indexStore=slug=>'library:ocr:v1:'+slug;
  async function forgetIndex(slug,spec){
    recentIndexes.delete(spec.index);
    if(window.caches)await caches.delete(indexStore(slug));
  }
  async function readIndex(slug,spec,signal,onlySaved=false,ensureSaved=false){
    const recent=recentIndexes.get(spec.index)?.deref();
    if(recent&&!ensureSaved)return recent;
    const url=indexURL(slug,spec);
    if(onlySaved&&!await window.caches?.has(indexStore(slug)))return;
    const cache=await window.caches?.open(indexStore(slug)).catch(()=>null);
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
    const keep=()=>{
      try{return slug!=='watchmen'||['all','on'].includes(localStorage.getItem(pageKey(slug)))}
      catch{return false}
    };
    if(cache&&!saved&&!signal?.aborted&&keep()){
      try{
        await cache.put(url,new Response(bytes));
        for(const key of await cache.keys())if(new URL(key.url).pathname!==url)await cache.delete(key);
        if(!keep())await cache.delete(url);
      }catch(e){if(ensureSaved)throw e} // Online search still works without storage.
    }
    if(ensureSaved&&(!cache||!await cache.match(url)))throw Error('Index not saved');
    const index=data.pages.map(preparePage);
    if(keep()&&typeof WeakRef==='function')recentIndexes.set(spec.index,new WeakRef(index));
    return index;
  }
  // Mark a complete edition only after every page transaction has committed.
  // Keep this separate from the text pack revision so no old text is fetched.
  const geb=()=>books.get('geb').comic;
  let tagPromise;
  function archiveTag(){
    if(!tagPromise){
      const data=new TextEncoder().encode(JSON.stringify([geb().index,geb().pages]));
      tagPromise=crypto.subtle.digest('SHA-256',data).then(b=>'archive:'+Array.from(new Uint8Array(b)).join('.'));
    }
    return tagPromise;
  }
  const archive={
    bytes(){return geb().pages.reduce((n,p)=>n+p[1],0)+1144373}, // compressed OCR for this pinned edition
    async ready(){
      const tag=await archiveTag();
      if(!await caches.match(indexURL('geb',geb()),{cacheName:indexStore('geb')}))return false;
      const db=await pageDB('geb');
      try{
        return await new Promise((resolve,reject)=>{
          const tx=db.transaction('pages'),store=tx.objectStore('pages');
          const owner=store.get('owner'),count=store.count();
          tx.onabort=()=>reject(tx.error);
          tx.oncomplete=()=>resolve(owner.result===tag&&count.result===geb().pages.length+1);
        });
      }finally{db.close()}
    },
    async save(signal,progress){
      signal.throwIfAborted();
      if(await this.ready())return;
      await readIndex('geb',geb(),signal,false,true);
      signal.throwIfAborted();
      let problem='';
      const cache=reserve('geb',geb(),(mode,label,n,note)=>{
        if(n!==undefined){progress(n,geb().pages.length);problem=note}
      },true);
      signal.addEventListener('abort',cache.close,{once:true});
      try{
        const first=await cache.load(1,AbortSignal.any([signal,AbortSignal.timeout(25000)]));
        signal.throwIfAborted();
        if(!await cache.save(1,first)){
          if(problem==='Storage full')throw new DOMException(problem,'QuotaExceededError');
          throw Error('Incomplete GEB archive');
        }
      }finally{signal.removeEventListener('abort',cache.close);cache.close()}
    },
    async remove(){
      // A standalone All download predating the archive remains independently owned.
      if(localStorage.getItem(pageKey('geb'))==='all')return;
      const db=await pageDB('geb');
      try{
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('pages','readwrite'),store=tx.objectStore('pages');
          const owner=store.get('owner');
          owner.onsuccess=()=>{
            if(owner.result?.startsWith('archive:')&&localStorage.getItem(pageKey('geb'))!=='all')store.clear();
          };
          tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
        });
        if(localStorage.getItem(pageKey('geb'))!=='all')await forgetIndex('geb',geb());
      }finally{db.close()}
    }
  };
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
    .ab-comic #page-reserve{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;
      gap:6px;padding:10px 0;border-bottom:1px solid var(--line);font-size:14px}
    .ab-comic #page-reserve small{font-size:12px;font-variant-numeric:tabular-nums}
    .ab-comic #page-reserve[hidden]{display:none}
    .ab-comic #page-reserve:has(#watchmen-download){padding-block:0}
    .ab-comic #watchmen-download{display:flex;align-items:center;justify-content:space-between;
      width:100%;gap:6px;flex-wrap:wrap;min-height:48px;font-weight:600;color:var(--accent)}
    .ab-comic #watchmen-download small{font-weight:400}
    .ab-comic #page-modes{display:grid;grid-template-columns:repeat(3,1fr);position:relative;isolation:isolate;
      flex:1 0 100%;background:color-mix(in srgb,var(--ink) 7%,var(--paper));border-radius:24px}
    .ab-comic #page-modes:before{content:'';position:absolute;inset:3px auto 3px 0;z-index:-1;
      width:calc(100% / 3 - 4px);margin-left:2px;left:calc(var(--selected) * 100% / 3);
      border-radius:21px;background:var(--paper);box-shadow:0 1px 4px #0002}
    @media(prefers-reduced-motion:no-preference){.ab-comic #page-modes:before{transition:left .16s ease}}
    .ab-comic #page-modes button{text-align:center;font-size:14px;white-space:nowrap;min-height:44px;border-radius:22px}
    .ab-comic #page-modes button[aria-pressed=true]{font-weight:650;color:var(--accent)}
    .ab-comic #page-modes small{font-size:11px;margin-left:4px}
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
    const reserveRow=d.createElement('div');reserveRow.id='page-reserve';display.after(reserveRow);
    const download=slug==='watchmen'?add(reserveRow,'button','watchmen-download'):null;
    const label=add(download||reserveRow,'span','page-mode-label','Offline pages');
    const status=add(download||reserveRow,'small','page-status');status.setAttribute('role','status');
    const sizeLabel=Math.ceil(spec.pages.reduce((n,p)=>n+p[1],0)/1e6)+' MB';
    reserveRow.hidden=inArchive(slug);
    const modes=download?null:add(reserveRow,'div','page-modes');
    const options=[['off','Off'],['on','Nearby'],['all','All']];
    if(download){
      download.onclick=async()=>{
        const save=download.getAttribute('aria-pressed')!=='true';
        await cache.choose(save?'all':'off',blob);
        if(save&&download.getAttribute('aria-pressed')==='true'&&here()){
          try{await readIndex(slug,spec,lifetime.signal,false,true)}
          catch{if(here())status.textContent='Search index unavailable'}
        }
      };
    }else{
      modes.setAttribute('role','group');modes.setAttribute('aria-labelledby','page-mode-label');
      for(const [key,name] of options){
        const b=add(modes,'button','',name);b.dataset.mode=key;
        if(key==='all')add(b,'small','',sizeLabel);
        b.onclick=()=>cache.choose(key,blob);
      }
    }
    let paused=false;
    const cache=reserve(slug,spec,(mode,s)=>{
      paused=mode!=='off'&&s.endsWith('Paused');
      if(download){
        const chosen=mode==='all';
        download.setAttribute('aria-pressed',String(chosen));
        label.textContent=chosen?'Remove download':'Download Watchmen';
        status.textContent=chosen||s.includes('unavailable')||s.includes('Could not')?s:sizeLabel;
        return;
      }
      if(modes.dataset.mode!==mode){
        modes.dataset.mode=mode;
        modes.style.setProperty('--selected',options.findIndex(([v])=>v===mode));
        for(const b of modes.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
      }
      status.textContent=s;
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
      if(slug==='geb')await offlineLibrary.ready;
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
  return {mount,searchSaved,archive};
})();
for(const [slug,entry] of [["watchmen",{"title":"Watchmen","author":"Alan Moore & Dave Gibbons","aliases":"John Higgins graphic novel comic DC Comics","cover":"data:image/webp;base64,UklGRpwdAABXRUJQVlA4IJAdAAAwcACdASrIADQBPmEsk0akIqGhJ7IakIAMCWZu/HyZVOQBhPr35Vd71k3uH5I/3j9jvlyrD9r/t/6I/uH7RfKjtd608wPmH/Xf4X9wv7p/////9yv7t/uP7H+13yZ/TP+b9wX9Uf9p/dP3F/t/xh+pX90fwz+AP9F/rX+9/zH74fLp/pf2h9zX9b/1X/Z/z3wAf0v+n/8/11PY7/cz2Df55/nv/n6537bfDD+137S+0n/8NY08k/3LtO/wH5e/2P1T8sHsTxj5o0TX499s/3H+B/dH44f0P+t/FX0T4BH5J/Qv8F+aH5kch8AL82/mv+Y8R7/O9D/sV7AH6l/6PkZPtX/I+gD7Bv4//Yv+T/oPyk+Q//e/1X5be7z6p/8/+j+BL+Y/2v/q/3H21PYr+6fsW/sAWBrdlxHDscWM7bIfHXMPwgSek11/KuvSWo/1NpVLoGU0WC8FwQbydqj1w7dBZX8eLcr1xkIBvTydA3apD//wOFjSORLYMqAxpPvSW0DNahtWLrVQCc7GnvoIP+sExDjGdR2S/Uzkhf4DtTS06+6WhN3PnXrQ7+SXddSlYSPCxU0dJIur+U0uN4iqC6VKecx4RvkbxHDGCa0Ez4BNzBLfvSjcU0dOBTEXnU89bkZ7AO3LPMsc91/vLJHbsJX9FyfheXmk73CeSDQ4tDhc8uSnWBofQunvbBPxcR+KiMa1a2Z+0kotpMuhWYbimp2Hp8ByzhAMtsAmrKgO8P/kQd5jnjEQWiOSlJUs3V2B73RVyGBTBzUrnZDl1WsXjhM6SfNsGPOmVbAJdUIFRCyvkjdmLDlFjf3Rt+b9pakQM9ocDNyzFfClWANgdofuy47IVnP+XBZV3pxmV9Yn6VIChNSMGyAFuwyy4KUTvEJ6QZXC4X56rlG2DmQqp836fZ9/uk/Y4Mvg7YJPd0TG/+rzbCPTrl5QFOjn6MHx8nkCSZgM8EY3C12y0Ke+KT1oIMrn65FYSobIZDGeQNLAGP25yPJ2A2va9AY7abg3WNsQ7z6qxp17UasXVzPVUUph6OExb+hfnm4xZhi0tYyeDuSQgM72moc0gr4rI9yXsh9uOvm3QNnZR9NeE6JeZnjhPVBE5U0kF9E3/+VLcawTbDbwrEeWlnsPXqfKR6TdT4TdbCrDxPNvQqcpX4uzObuhoErCxtnqyyI30UCB3/BHZybMYDuC74qndf11rTgA/uzLAVZzMqcdSx1r6/YjuG1lsudqCP+EoFQvnKP5DLG4PLM6OKxr3GxHcMSrPdcYxifL+GK47J7G91sGw5/b4H/050BgFBR1qb6h8HJBSpcAsGcr0Z/2FeI28vErnXfb3j7hKuUxEc9KJ4DYjILqbleTAjTv+7emEHPkdgbhs/UzKzUhU92TpsGd5Rfw84//paC/JryB36LGF+un6aTWt/WANqJcIfnOokf42aIf4OzqJcf3971xieAlduNyMLIRyw8eAbeRHfjbXO3izkJ9/j3ujgXa61SnMP0QsMdLhWK+19Flzzjh4ivqwMu/BIFf44igi7m3RAlzjiL/M6p4dyjOD2eVB3Nzmk+eX0aLSIXffLoIiJceEzXHtqaS7xwKxE7eHKa/WqlO9FKZd/7iYUj9R9ON8UVd+l51/jjRaJLa4SIgaIj8JydbxFopQWfx9wYI+wG+50CrnM7EBPY6HnXvpEUdlbo9eH/d4oBQYcisT9u1cV53EzXrqA7+yiHV62RQ55VqlRk7W5CjUpu7DbXQeD4Q5y/2USW3ZQJ/0iVTDlQTaYBkf875TPhvQwc8ZAJUC9lPes8bXcY9Dm1HXcOLorC41Bts94WC3g5nMcJ7U6ML0b9BeY1R8JxOadG2afwjhm5QrL+qkpVAuPCOnb2nfQFdzHLEjanafIcm2S8Co81FWO2rKmC0f/KH3WYqXb8+WQxwUPOsn5rOoZOE9f3df7Ht3bF35tqPfOjpRbQ3pRjj+zlvc67sw/c2MAAmw88L4tMpzC5OhSqOYC+nILAJ3Typ84i40IrVsDvBbSVAkutaaIVQjRNG3h24dm2SztiUabOm9jAhLZmbMc22TJPivuCCZQ8MJYv1gplRP1xyoijZ26bhTG6KuSxJ9rDGMKB5mNZPIdO7IkNCXDyxCdU4olQxE+5DDx2F5Sl6vWxLwdBh6FMFlHm3y0KFAn7pkqt4nKMhhmp+/r/y5EfFZ9igdXWOuuaKWWu3/NFMUU2VJyeZ1cIqO8StlQdntD/+Zr/dx1B8tuL7uehpAGLxHFc2dYjsLG+kbAzZa7ACXu4fN9AEnBuzAVo5CQekLSNEs+VkL2CwBp/27aPLt+FJSMI2vxwXMZ8/rsOyMg4h6ZSp196D9JwVTvo6+OUSjr8GXyaDELjcFndM2aitJgoWRJr8UNB5Pklub0JdyrSdwzBOwjjmiuF7CO/J45c8BAYpI7mCxQBmt3mRT+TipAUzuuFteUhq/KQCZ/f6W/x88jh8dftDDvFv5w5eTJM7DJj6PS6fLYENjtPVzRaWvvz5n42eJRb8lv/qYgbTYvtTaTS7pItuTohM8PpY7BWyhjGBSVV6YcrNCzvc5ErcKBDdib+TkK8fHzAp6XfXaeWmsqGUWPBXa4w6ftyATvSbhzLCiKPzLEBL/AvAYVFaPkuNZmEEpeGMhX84onCVGyc/Kff4AwPi81CvY50Nmrq8ZQyeOiT0ejZebwOkPVF8FVlcVAsM/EZDdh/TH5KZNNoYL2eC4EUOBPJ8HO3TcLpb6AV2+1wz41TIX60J7iN5W0bgDbl3BZHFj4PSlEgelq+vRj7GJimZsCF6Ef/mBF+yvdtLNsJLAF0DjSwmykGcW9LfwA8OemKbBZD6ORZLiUD60jPCe7qrzNhg5LvrJMUfUWchJ2FeAgOohE7YOyjMB35o3ru37E4MSGIynoaTIjoW0svQdPn5fidW6pga/ADV/chwOifQ4D6fK7pqcyGmLtJ3m+BEXmcJTYadrT17VDr72Q6e1skvwjoWD7I/+5aEouNM/xHNmx8aL3g0RW9fPnc1yy50EDUBHWjSLj25KWjwBv75XH+LR2z0GDaStOy9WJ+lhq4DqDO/Eqz8+FJxK9nks4wJn+hwPgVynHftFeghivD9Huvqi5SinM5bqf/6snZZj2kTqt/ngcNOJNIeh31lsELvVb3rfLGtAeo4tTo3zE16eUgsYaHiPiulqK093aBzDbfLwLRGxy5GdTELHzQXv2JIaD66GfE6rmhcHrga9gIdgG3fvI+Y22rl+DHkLnYCU26E2gV0znj993AZcPswBGpdX6KF46nNwkmw0Cer+JokS8OksJNDzUtdxjS7YJAkGiaRa52FcKKqHc0vo4TMCNNPKY4wgfaayM7EGw4e1mIaLw824XH1ebxwyg4NO/DuiwxSp8cxwZ8OH4kBaNb97s1v9Kkfi/2cqL56ubqHEUdFwh5soDkH3pCLrpzR/ZqCC6PLAriplYBYKnEdgZOgjC6lUihNhesQ9ljUbl+Nh8bdj6QUxn6yjKuuoNqbGUjV6A4rthR28IWf5s9UQQq8D4JWFWGiVD03EqmozB6oaUAzvnb7Np/g5vmfqhR3UbHQRg0pYO686EYpiRcKDBNhN2o5UtI3i0mshAHO2kkhsSlkJH0FtCafyWZ7nIG/TuJztRn/9R6BAe0AruTEol3avxf6M7W5ZaP4PedGEArvplmyahzw3grhQ/LyEmKSOrwg8d1Jn+iYaLKwshqBGpjRSmPpaLoaTtp4zoBRIn52UeEkbmjdy5Sa8VpOw1EDQwNWx/MWudZvpkia5UTTeiaci6NRq/bOH9dUuq7uHtWJQcgVPqLPaUIKuuouJg7susCuHPIoTCvsw8q0I8x5kGqjrMygp5TS1oLo1nI/Xc7U9ExKhIiKx6sEsqxMC8A7TD1PtUevBATHfebYN/+9DEb8PVFnQowtrRXpUU/Qm9budI9NNhFWFYRX3zK0RMlrmcRWxAlgtfyZ+qRL2IVLNa86MCzYZH/Jd75ceUfw39Lyw/m8I4vh3jyTilBHLD+KQkXwVcOilYTKOECXm8Cv+28lY/v+Jpqycyo4w+6IEJzO5tVIWTt+G0YgQVfIBPg7gEXMUpQAdK+sHsS1jE2kJYCip3lucfeZzCGDkHfpnoMz6jWqyV+8XBrYi3OblhjWALho0EefNNypMX91Z57ClBQIDnVvTaGO4sbFtkEOTsIqHAQOqxJiI9z85sA+wqk29T4S3H1uvHqFlLi0KgXX9jy+gffBSBy3rO59NNEuuHwM598cw8xuhWpx52XIIOQdQIDUkdGKOT8O2hEWHOZUUIrUOmvexJQE0uWUjnFv6OXK+KaDRUtmQzyIM+loRZNHUhr4esCbGd4s6oEoqOOfrU7y+Hj+tdhbsog5uuGP7BTrfWImr+ns/FIDSZfbReqeboAu/dWwQwibPJtcyJ6+a4y+ecd5o583Ap6iZmnm6Y5HLP32IfiFzWiq3Hdtpr4n24b1vbLDSK2mQCQzSkRMRoGmQ9gH87kGD8QceLjqfYI0F4t0xfWPyFi5V8H5RVJbTNzWEXHG1sXY/lWZUDSIPxMmrUmIrnYCGRNyhS9NoxCGpW/m+HQ0V5ToLXmCyBIXdixrtaEmUT7DYH1ZXuDCC+S/D3x/uu+36kuZR62whYozngjsieiEvx1FfnElQ/P8PgvMaIH5Pcm+q/Ma9Jpx5K5l3DAoqVCcfNK/Ay13NcSM1XPuKTeGkJNiV9fiNPIIZoLdfPnO/YzCu0IsFVCHHphR0lEQuO+LPIcGpfob3nIDtAKeZUNEPHxCszYbX4gZSgbs9p5abB2M+BjkfdMaGfZDzN7EtwXvg+sN4o05kmOVdOFeY3e4AFh06sbEvZHFQ/4p9WMZpz9PcNqWsX2cbcE+8Aep8C07meNkWK+oG7/56o6rpX9t0/bYlL3v2YTG4o86UDZyTWetL/rgUNnEfZZVNOlV+BwM+Had1/bvv10SBN3ENjS2CknyqRNfOO9W9c9BUhhSN5DzclRaEjaudaCSOMSKnLOP/spwMNEwE2SszHr8HY8IJyYmWfSeJnn2KGMTxxE9rBH1Q1AEl9ASMUFVsZt3E7rvOvGik7ckCOJSJzkqRGnPAPyyj2v4FMWS20YC9Q8UY6ocWHKt1cgBEysQXEisNI9q9topx8XKizWBtualmhF8P1HRtvXjtnHAOma6Z69zysCcJ+SiW+/mvtSybo0X5VDIZAE5EQ9I7GRs7WY6KXLG1iWbGP3pTuVqwcqUnhF+ZpYg/jQtx+92WlZoYsenkdCm6m1Pvfxf718I4rIX3Vc80attBWAwvtf7XlH/V5H9J6gBrvJx48y/aLn3aO4g4/MzDKuZyKiGoyh+xz5iq0oP1Pmu+etvvI3EtL0hR52iDP4bQjMfIDxbXswlFRdD3uVnmg+Yt+66Bibe3G2JAGoDhvlx4BWV32nZb7qqzg/pKy/hopGelou7d5J0t+NePRudynoHPyxR65LXHLhkZTAfuL1qVmAFZrreDV/1nzyFUwrAGQ3JznoFqsp0vrvDDw6vpT7ZqynrKMXnfUkZwqbvkpR7HhKWPI/8jLDzjECm/i32v9+ZJF7SlgQPq9rjfwyYr7EY7kpjDKyqD3sUrzLvCIsLudYXHlz8mmTubveYuIqCKiA/kw6dGEA+POD5EALMWyiB+lLL2RIRqCnkVVnS1T2veSdvgJAAiGHG+9DR2mDE9BIKmcbsiLZTDtgl3bYzcM0N/wAHzG9vGVZjYw/MbMP5QV5dO+W3U9lCsNI2BQ5qfqreZCgSefgF9FMvYymzC4k9AVnK6CxzQTB6z3fp1xmb0vswsGH6Up+YLK0vI0hB2PWqPQgdfsGl/HEnQM8YugR3tqQewvvko41OA44mog6fu+7bt1xrbBcNvyURwqh/NhXNKTN+dbAYEZivux3wJf+4gaZHjclbcRrFGkQ2bM2JuK/a4HIYsAc80KMnoRvZcqYUXN6rDHus7M6xgAdKJo1cPlN0G/T37tWoOwlbY0p2FQZ5K1s8nmxskOlgK77UiHoSknjLOlf8PS+UJDq4ndos+OQs1r3BfcLQfd0iA9+hTazxGRTXEJNSqIbGj36IIsWSOEsEnR39ncwrRQgKslcjxXJaf/M33iZDBH0TQ41hv0uW2SYAaS7KsxotqtLIv1iPkTrFSBbtZ/QBtxN1Zjee86qWFUGJz5u80rvYUxJsRF4Jnnsca1Mr6fKk58QoReOSEx/saoi6CSPbCoRduX1xr5f2c9hVBrsel0oXFziZLlq1sUgNgbXEhID+qC38bdDQ4kyViqQK1Y09jllWpPJw8j9fp/GYe+t/moKIgn60Wxzpf8robzFZTSKkyq6X+Q8GLjGYAHiC6PFhP9VawfYLUCeRc/pWvQ/0EkxvgpDBQ9v40pNOOAwc78mtXJGbYb17ve1wj8OLBN9w4WVV6BV3tTTgL0PZA6ejg2VoQJ874+CKWDGeMtc4mLNkrzTM0C0Z7nRWUjGsh2GmrO7DfkYJxhndClMkwfbdi/P16i8xogh8l71g6dERKu4L7WDM82Kbn/xM2sp5mtx8pnBPutloPF9G2g+glGC/we0nx9cLa60dDzvOXLUvIeCu7/bhWS0q+Dyg7a1s9J8A4wEkSve+CikJkgBp2kcK2uGwG4J8NuFcsMWakBLlUWkkf0jZw2scebSQCXJVTvCf2fMeyYjEUKkwXnVvTmIxiGbJX5ol5xjRe3Jl5JHMnsqWhX+OcYlR0Msv5waxu7Kj3OIy8caAREz2Yf9JK27Z71EKKbootWSe81tQzJ2x0G/SD0fhZaDbQrxz/V2AoeBYY6EsfpfpInO5aGXLUq8H4CC5kFPmMSwdopHiicA/lrQ4RZgCd3OfrfgblP55HrkefT680fMA3ogbDlyyiIAGbG4xjMrEXB8bNS6seVSaSW5BUzVpmxAiuLecZBAay2jy7S9JS3SgXu/XztpfSluDLQ+yux2/9n5ggH0BOKTzwKdv+8xxKsSB8FMkhjLYtMuhelrLdx8iQivpJvmt3IrVj1Q7pnp08hSskb/hTwTfVKQI1Ivat+j81yq+3G4FflmU/OeRmEXUEFwo1Xq3abeeef9aX38EBFCnS3fu3m1Ha5G6a33qRuNfuLz9RGisMjxgr1fe+1V1e3+FNpOU3tuRyUh/kikWP4SB5i8zEZrvikfoHEacasTIjtbj9IzGXa0dth8Bsc0mnyiBKx3bh44Z88kb6dckcvKZmULDAZE2VHq1d9EdLGHfxeBStB9y1YZBsQvL3gjlLwQ/aOlPLmocyphCPioj81RlzbRwAuR0dJJG5EQqF7ft01Kg3a4Pg+qTjZ6yW5f3yMgYv0esLrSp+4cDj9YYsPpCJsCwQ+cUXN1ewFwewggKMuxYb9ARvxOuNOQzIY4jK3wb0akru4PtQjMJHuQLHoHnzKOCOpFjTY5WXBOjTezEDIuF+RTvwUm+ilEsTmv2Yz+JdIsNo+fScX8IrSLSlNq5HGHqIWiqqTZUU0n2wFltL1hIynUq/UFCLOEzc1OovlHwIgMgyB9R/9tFwjobuf91lAtKJS2GpbK/eYZdC4BHeDxCM5BwQ1Ml/Uqh9y91fZPGqdHY8tg40qCt4bWTyw2fWX76C3EGL9DmhzPEMfIb4pmc6CMxx0TEdJOKmVXMVh8f9Cgyb3ki3mQuT767qB/nu27ZLZ4fFMVc/45ypkVj/lpy/DxfgzFNB8rX1aQDMyAf+bLAbpPjy+uJx4/ju3rsds+QvAzhcBV0aHIymFQdfnkssVOHftVxqLKpgnaDt2GFPKs+wRYxotDOiD9/yv2uMYg4gL/9zzy1QIcx+xJnnJjX+QE+HmjSHdxIlAEVg2ppXIWq6SHL/bcgJgD+/U/TjusGyULt2lJeSfAPSr7zqkdeEj9U22B72sI9+lN2Lm/cbNYWPFcCOfhsd//dZxAGClFKf59rDAOM33vc5evHDZjvFqw0lN+srbtTBTSz5imkIOz0Lr3cc9do7XRf3NjfoxdO6lxJvzoABxYRbWEQaKpGjJ4HV9Yb49KVTeIlfJE5C0LnC681D4SpTLG8DHqvFEkcAXqEhRnWKdxFE+rCv33PoiuxJIikWnhy3uu5DiltDJxjCzvlMs1IDwy7C8KBBnvWezQPqYOPXKu3ZnXRmhmlFsGbPN608HE5ISNlDmw16J3djxnr4h9+6t1eCLB5OHF1jLXL4h9Xv5LJvoxgm6CvEO65zSFbp3bSavKdsQ1AAxe9cCxRpSY9+fYU5BDixofaaldUt3z4NulRjPIUJwMofgYdvOns4qp7Vd7dAYpSPD57oVWyj/GB7aoe6/b2rAiiLJp13dmhKf+UXul2lAJ91UfBxAUdFxWLSkIvDfHSk1IJXRtSQemypAwFDPRXiLbZVVbXKOhM8DfRWzGNpWZ120hDyTQcnZKXBN1dJfY6xOEXT6MGy4mjBbUBZwWe7/mi8YteaaAfN+lAoN8b+UHr1hB3feKIXw/wbkZ6vDqM6wfExJv+GGuo6T3u2i6T1ODDf2jAZTycedu3kn3KSxkRzPMo1mj59M14RuNuF4MLmhvan8fd5cr1TnXkgLzHTHE9YwwAtfatQTN7SMzYBGNk/dxwYAiueSNMdmx90vYaNs3h38ibTFOiqeNi6Kntq/hRbp/8pOhUziPQKSVzi0B2zpS92P+j+uPqWNAk1dDYYw1MC84QU2EMfqt5LDL4GWRXfBaDN3yUXk2Y+E5FV2LQ1CWEmk4A+UaKqgJ+jMVkKyX+EFNo+H78Jeq7k9LuPjLx1K+cczuFplKqq0Hx8l4Lpk8SF6JkZ5r8R5KUycab3kVhBHHo31aO+AidYbRpgZVHrLUw51HZ8e93P4GxGOYV4lAwrs/gj9WZJzCI68t6/2q6qYgRqV3UFY9XtktvC2VpiT8S7CfHFQ6mIpeenZT8GfNiRYe2dtdqJrUXxOLyWQX6hrnICILYWlheij51qp9MnrIdaB5kxsK+Ghlsqq9p8SMZwKY9FuP3pn60JSjN4oajdbZpXTjqsGZHuAR6Hy3GDyfoMj3aFkJEiso0P1w2soEEuT//CG7xWofw6dNryIWr87XWo7bqhdpd6LOVNdszacN62NPJ2b5RMirpX0QU3B+X2XSqPu9Qnsc0wZMDcXIcHvP6tkpU482aKfXuyrPXTnb3y7nUprpJtbnNWK7E2gVNYkyTNLSYiF4CItbq0g423RWgaod+Sl9NCuOzQrpvIREXdCUrTxOO7ZEIUZ0XJ6zCX3SbcUmZS7AYKxfjUmZJC2GPSVshsKM6lJaNeVkKBUBJ+7XskjNdtJjTGzNkXW/uE+ft1m/m3Hf+fp+kvcD4RkHhrK2sWgYpebgXgnJJZIqFRlmrcKFVMyNT/NYyKX1X6tfLGptZBpaz7fdCS4MCc+Z4Xo+myscfK8p7p+i3PDMfHzx+2GI3jwGMGNRgGWjy017riLgs4kYWbcz7mQZgUZVHia8U9bJi4nnfn/g6Ywv/hOB+fkHYlFNLEmoyJudkfM9JXyEasnLQ5i5rY/tBcG7TPlL8ftGTOtz6+0BTGY/sjsuVQBUSA1hJEphTYeeCK+2wl425yrmI1Uni/GjNNHFkef8Y/0Fh7DDm3lmJACODKd5v7mdKMEoQMHk7DMmf28+yQuwi7w8UOzkvazL0b6Fm8b/1L0NPOKieFv5cpk2MkUkGN/it8fROVf5lE3585ZRsJDQXCUk9VP6M+wwBS0E/29yy02Y0pTwd7HWud9M40zcvVIcSxuktYpvam2ci8MWBB41fKuZELiRtL5E2JI/doZiipjSVLf20C9xepgCvW1Lb/gf+1j1om7nYq3bpaPAqqINkxrH0rJ+CEk2s6NFAuEZdCDy7wvF/h/fZXhT7jJ+NRbNFVaiLChAB0r0CS7Cvqiv4DKy0bpYqWfWsqtacLV3ZSrwK3rr04WjYvPAChw8KoQJ98d/vQ9/K7UGkJBXJylN7j9z/gPCL7r99Od2n86YzkBO/X96sHgaIyEDRyKWJnyjQgXGWDjrAeMsP7++f8iX1prNdFY1h/CHt29cS1KXPs1lk1CN8aixgRiPQc9iGgFsnd2qmwP+JLhMf+77YDknjpXqHQAZGJiFSnhe4sgAAAA==","text":true,"comic":{"limit":16200000,"sections":[[1,"Cover"],[8,"Introduction"],[10,"I. At Midnight, All the Agents..."],[44,"II. Absent Friends"],[78,"III. The Judge of All the Earth"],[112,"IV. Watchmaker"],[146,"V. Fearful Symmetry"],[179,"VI. The Abyss Gazes Also"],[213,"VII. A Brother to Dragons"],[247,"VIII. Old Ghosts"],[281,"IX. The Darkness of Mere Being"],[315,"X. Two Riders Were Approaching..."],[349,"XI. Look on My Works, Ye Mighty..."],[383,"XII. A Stronger Loving World"],[417,"Closing quotation"],[418,"Glimpses: Sketches, process and development"]],"pages":[["8f0f8cb07f99399aa28884b52bde07c551cb6de10d784218a8a3e305ca413772",135746],["0b06fc1ed373881620802a9d38ae4860a7a7a75a4381346abd6e2a9c2bd9763f",461898],["079cd4e056df32d8191a01522d057162bd8964bc7cdd0eab92659db78c137be2",57058],["cdf3b062558c2d1ac5e8a4259a8c8e0d8aa3c86f355101710ad9c7c9928925e1",10936],["5b8e82cc8b2b6a92077f4a4f7ef538c6ca0acf6500ce664d6703d044b0f86daa",68318],["632051d854198fb10fd5e8177d7c3cdc964752bb55f40765c48d2079b7051cca",303370],["7742195372b2a38b5f3cd4913bcc15e13508e20e6501b1a5d04dbe04984c95db",27350],["7aaf99d48b2f8faa34cef3e17d2422105060b4ea51489da69387c2b82ee0ffd9",220292],["7a8cb1848c4d0cf6d5289919c6b8ba9f8e5d189fef474ad65a044efdfff8209a",360562],["6f6e5adf0b3beb2032eb2804970515f6b0b82598d2fb1f0eeb25fbc25e46556a",555328],["75e2b9305a22840a66eff4c7cded36a6ec7baacc8227d501046269b951cef0d3",947852],["bdc67f01bca0a396400fbb422e1b96ef281b81677fe575c1241c3e8fd1578cad",943936],["cb94c64bf45b71c5ac7a3cae03374380a99f248df41365776f68d8a3140f10e4",887866],["bfec4fce75365d606276f6658bf39dd672d6ba014281efa94d5f40d2588e55b7",1052178],["60c153df4b40f1a63e2b6770ffc3f253dff953009f7a63e4c2f2e1741df9ec0a",637594],["2a81b01074831f07d955162bad8cf1fa2ab0b92114691f305002f0fc556fc4a5",650332],["1654188eb099a3dd712f7d2803c494a0dd65f677d990a3bbc151b9a24e67232d",465042],["81d324dbcde01d087adaac91c1584b509ae12b91e99ddf2fa1cc5c6b149a6956",777986],["58532270ce57971ee04feb5a8255aa2dc54e7412165f11af03fae2ddc0b323d4",930368],["8703abcfab6de312e853daf560a002f796fcf5495f09d3cd1029a3c83a6afefd",700432],["9d38d9555da9706e05194aa578a22d91233d60e64c6b46b64f57ecb1376f2698",798974],["4fa06c519ac09b7e86ef5c4f7861948a85819afdc000d57334f3432749aca558",863424],["982b3033c4b78a2ec2a23360d7cea6b07f3937983b400dfe90a5a83e8f910f25",524748],["b65b927a0d205d97f7b3396454a4881bea862a0d91e2a94d57f4afb42d180572",840056],["86116e619b96902245380b6c36c96a0f429dd5f27f0d292850ac639936d495b7",923476],["4bfe96b79004a1e1735d70837cbfe49a55999b1587996cc71216f81ee4975888",897186],["7cc7ecb92a2660a082537990dd06bc670304e30becd2ae521c2e068e94fd9652",923318],["bb701db6f30a3321f6521bbc6bf4638e6a9a12abf240d74b4940a623f78f6180",937046],["1e789446e2b231f9e145bb21b78d945d0920e7b656848bce7ad715e653718830",907112],["a25f58e3abc94c69b22272a1ca91f0e0b2ec5fba40bb925b4710b2bdc35b11fd",931376],["59e1cacd8fff7e03494e32f920eb4d33afc4d971269869f81085ffe8e0ead1e4",928808],["31fe3e2d43c9a8d51a7e610976c390f8e52b192fd129fe78029f444b9ff0053d",880074],["78225897d788c1bf88d713f8ca393d86b2dd6337bc2babdc5511cca329abc8e3",884476],["c52708f12c7b7e3f498a482d31ba9ff6b6d8543a691124ede9c25bcebeeb7034",965282],["776e25b1096ffb16e6fd8bf597ff0a00b08e778142a930e0e502ffc6d91c16bf",993342],["e860991b5be13117cd431a56ff05c551cd906b4793314637ff7a1b20a47dc0ca",910986],["8c4148bb0e93ef96a49ad520fb5b5fcb3ea677642fb938d420c45bdf7bfb0b77",544734],["4cc439f4ed1b29f9303185b38f3b65e498a21c12a13598f0a0f4fe72580995ef",894496],["ae1a9aa5d54c1090ce584974cd20845de0b4772840f688b686c6d475b17c9cb9",563120],["f1938a9e5b103ae3ae799514f54ba978337e9594dc30c02d91452c7e8e3fd55e",481324],["364ff08f109bcdcf5611571dc541a3627a379d77bcdf46c19cecf79d8b67b474",590938],["c3297a89c9b8f4fe82ece0b4a4ae084f5d95f0395a738c828fc01b0cd7f78cc2",523480],["af39fc7443144bc80a96357e9802a5a03f2c7099a1af59b6ad6fb1dad0175602",51060],["000dc2818f865fdc3e1736a3febe853607e4712e4fc64aa5b207ef286b317582",716562],["5465ff5534c735f00d85e308bc1f00f97b84968a1ec2c15cd290aaa31fae216a",1009694],["01dfc2198661b8c26b3eb80f94c789a1fe8fa0dd8414052483e8b574650aadf6",998840],["41cc905e40ded2c9d14a3af88318d0322fe50ca8452120fabf2e15adeaece6a6",696738],["de9a5a1f0bbd77c826d829656a507b17c2f23edb0876750ba821a0c942f2d0f3",951040],["165e33d04ebe3f2f36c3fa7c3c29e49215811e2d7a21711ab54a9d8de4c654ca",913456],["aea8674661f77632ddc7c8cd05e7cf5769ceb6b57b3c4aef01a489b744dfe7ec",784684],["7abccd65249d8454e1f4f74eee45a810766d6358c54e53b66d861cb62b003905",701634],["22849e95b5f5d17e4b5090cee9a659a00db802e5e29415d4dca465b015394c1a",908604],["18cbeee1c3d8de3b472f13eb22f67f21bd0fd543708dfc6a8835c25937c938b9",768298],["1be58f71bd398f3c73a1cce9d5402068ceb03d6d5e863b771caaaad27e0c2799",1010372],["f838258ed14960ad1cc8e8afc74994ff0a680614d1a3ed8ab7f4583cfdbd10ac",933840],["1ef004882f0c86e53f7afd70cf6541b9ed69d0970bf4a028e5e13a89063fb89f",806348],["fc25bed55d5c9e48eb7eddc31173aa2a8e1bcab20ad905ee906153b65545f97d",1069870],["c38cfd3fd96752087d6fd48316c8e7bff47baeb0f643316292cf9521b4467d90",908884],["0e927cc02e4759f64181a0e9c6608422790d715f64d435ba299aa02bb38d98dc",962142],["72754d93a38c3f4cf8743ba60ae7fe3eb805c30723a4acc83477ea5fd95e4d95",860280],["a5871adf4e36ee9f483c8a3ab578b77070129a7f10b3f5cd34d3ddd173b2ad79",964236],["4f9c59508cd571de926514efadfa11edd0150e21041d8ada80a52466e84da2e8",978024],["2b2643a8b9e5e5b6a5ad31e87b6c93e20c7ca09ab96fdebbcee0dca94105794b",866050],["aca01909e87868837a7fb94dfd3a93376dc72cd2509f4a35d2329231bfdfa6db",721986],["bcf92fec9abc1d120f24ce8b6f92ac21a5c921b70c8a8139db201e3b502051cd",948374],["3190aecf93ca64c203c13bba7b1043e55beb0d94894c5a73416b598487935d50",813160],["d587a1accc95511044aac66a4b99c340950e30ebb4c505df9695d742a6335b6d",791574],["17153abb07f07f2c0edaa9c878ebcdb11963a174bbe45a341994382d16b7cb1a",812806],["6be2b00e16c4e1a9ebea14f7932f0a8d2e14c649f4a838184293b43fdcf7678f",952728],["2c98a46faebe4269161d7a549a49b511fd7b3bb62005244c0f60e2710e3c444f",938222],["4793d5a383bf69b0e9743a6dbe7c7fcecf647326730a15de1de315fcf1b28a5c",869632],["a073aaa0dccbb960cc19e5868d69b191de8ae650284e636763db9205d997e132",723746],["80267c981ff883421b8d04bffec2105430441280f3f1359bce78028b51bb054d",588202],["33501dfad7197ad9fea3fcf44706cd78ccd4503ca0a9f062de98e35508862906",564612],["6bd3ddebc8cc245189753e39353a6e8bdf4d43b8e7659aa6383473b8522fd9b9",505204],["e289395942394f4286d6fb71ebedc0434fa31129f70e0a6b2fa2203c3f99393f",512642],["13ca52c82364bbc9d88536ad69248374ec4f1223754ab20eb9d670a1d241a726",56110],["bf793e781d4fcda5b90c9b66a62c55dac11f8f28bd457b2a7d6209d472ab9892",376288],["5c13a9413141ec219e5b139f5f013bc01dc74bd92657439a668974fe1f075fc5",1037268],["6ff003c79230faa00d94721ce141c3a8ecf1c5cc8d1633323d82defde6151953",1390464],["48e1a02632adf1ef9bf40151a0fde7099c6f5ba21fb79bd2cf9c7a80a9db7f0f",1253654],["8726972e782d0eca922805bd9e171947b92a6d4ab01c86091d884a2aaf47aade",864610],["4f4531e4aa56bd9ff97a529c84c78aee6d005fa82cc9fcd09c0079df6e6c35ea",886908],["22d0bb97f668170c2a92cc964c4ca7eb3811927c310d391ea6374ae27a210c8d",905822],["9c605cd158336fc2709a8fdef4acedaf650999a7f3820cd23e49de119737528d",947812],["05b7f7c18d5b5aabf3fb344d4720961779ad2d701e2a0a2e0fdbb38b5d79fd2e",937120],["07c645a2160fc638d55809e8f2ec7c860e9cbc965f73e3da5989b588aae7877d",837784],["2d3cb7368e3d449c049c794f1b0932ee1ae605330593a7b922723038235bd822",826608],["f3b6f1a3d777b42166536fc5abca9596e28322fff449c98bb8f9fc3ba7af0c69",889420],["881d14f91cf84c8c1c4377d3201d7f0674c97552287da2ec0c19c05d40d1ad71",908778],["40bec0e9bb51455ca40cf1f6c65cf328b28fb46a242318327e7e00f0e6180d37",950376],["7b82094885ef321b7d572e44add7387e54301fb7ac690dd89fe20c83f69b0a04",830934],["872cafa047c4509b0468be07a781f6e44f18e27d41720aaa42e451ad0a826d39",907872],["37ead122f7f3aebd8102076878f698c70961fd237dfa51fc4653b9455ae233a0",855308],["99a4d0a297059f979bbc7673e240ec2eca5c0d658ebe308a77ba4324636d0edb",914430],["d567f059c9b8e96dba29a7b5b85a7d18783cebfa5472bc659d4cebf27665597a",1173154],["2ea0e6e0db2fc14446b154a91e137210f8ab8de947a753c98e7ada2fe2924ab0",670352],["bc1be6df40d54166274cb147211eda96a725df6bac163daa187f09d0d5f745b4",909780],["fda0ac47cbffa260e90b02e4640370fc0bf551d1fabe8bd9fe071cb07b64c34f",859582],["b264541a69b6d3102cd13bbc07bca4bdcf45e06df0ef6485023c770de2573c3c",1413692],["b3f56be0962ae1298afa86aed81ccbc673f6d61092b62422eaa3e979170040e3",851958],["72527d15133d913ec09066a451cad686aec6aceb492f07bc6a318c33d300bc9f",862114],["6f7916511c2e94a6ab13e4670f4fe8c8435a315e73b0317e929a24d1b9e65085",1113572],["c76384e79e2c8f604e73f1dafb337f1cade5333ee7d0b6dd5d4785c0fa386775",723770],["bb47a5b8683b9b031eeff9df82eac83c767abfbe387517a4710f848cae52ac84",620528],["68c2f7120cbde9173f6fc92ca82a7c84c926c3569a79d790f94ea62ed3bebde2",340052],["1b775c102eec71817ba8e94fb626b65d2896378529c2453e6f45b81d5cb3d783",660180],["d2288d9a15d3adf0274503793cc8be5fcd307693ca46654f73949676f05a240f",691298],["3adcff5b32313906fa141ad1d21a91b8234c8be4ccfbf9ec92c88cf370f6aede",589002],["80d39a581e51de00a511cb103c65462ac60c87dfac87b3c6253d4726e209ec2a",529700],["8ad20b2a6f0c5d1fab0b550202aefad996aeff329c6b4bbe0623b664797c9106",59994],["375f60ceccfffad8ee4e818247939823d0a4603bfce7965a33ccefea452d5cdb",612110],["50f16acca45af41cdd29e74e314a75c8068f8fd957ed708d9b5d141624844496",722696],["9b0d859380acbb6963e930ffe0a5e6b887c86b616fa7ac43a2aaa0b6b3e07800",544642],["734c5ffa96d90efe5c0210bfc37c7308ceb1c23d79305ff37f601fc161bcc39a",847292],["64cd38d905c68adc873f173d73407b9734cfc6685a95efd9f67d1651d4aa228b",766262],["a6ad297f8b0661388866f0c84b02a65cb41ab90dac005c8471185091f0c2b2d6",845730],["79f3b0fdef075f4e5023c297a28b9d3b8776c9b7997877e5aec32785f4a70178",899998],["8e5c6ae0d0ab90027f30c2ae17cecfc6059fa30ec3810ae6abdd46231df8b799",840620],["d9050cac2bf4f5c8147b24291359eed654dc0c53d114350266f04b1c26156ea1",680444],["5c84dcf4d93c5297e0ba5a8120d92fba2917b5a2266e1afccd35d5e7438511c2",984500],["33bd5093e03407117eea0a55be3140fe52214f8ca5f47c52cde6657fc0494d08",995920],["2244343665c648b88127dbe169b21b99f9ebb216981af7c2fccb61ab025296b0",905614],["e178f50f32016cb5954da2789e287588f23a2aca6208ff9e6edb5d50cb1723c8",897820],["a2723d085db475dd2b3fd94c3a9fc2bc074534c5c50ea3f125d7422f027e0ca2",872964],["acd5a2eb17ae18c3ebe3d3c9f1380fd84c9710e5cfbcd443874c25e04792eaa5",954660],["d74994b7ddf55eb975d0216bcf5b1fb47246630993e565e056bcaae114d5453d",866928],["08d112da7b647481e29b6bd38aec3c6158fde360d284a066fe6da01e331f310f",904110],["94445ed396c862acc59827c6b4d7679ef25b272eb11383de5963577824f984f6",884440],["6540ba7d18565c077ae43f1932e36f17e2be17cce213fc6bef00bba72e9fe5a5",790496],["fc542ce6d5d6c09ce272569fbb2aeaf45de4c439e250f41c91059b9a8c271c05",1093824],["ac2fd66ec471fb307cc9cc6f3314112f47eb3ca803acdaea2fb2f71445118153",906196],["4daf7c8b528245ccd3e62e6878efd11472e3839b3b6b770881027f7821532cc8",915994],["01a505fc06094b25856c1478ab9108f4c5ea501de9362220584e48dc7c5bf7fd",1085220],["67b493282532803fedc73239898f8ff02404947d569527b40b41514b6c141b77",833372],["791d8ae4cdc7632a2d28c9d9c6eee1f1a7a07d1c0d588a65c19641ed2bb44033",936446],["8c59488f4df54b2a371ea556a1c893ef2a6f595e62e9499cc43ce7da6cbff41c",908440],["918c033e3f7778151fbb8bd6a1bb48b6b7872d6f44ff72930b19bfc5968da948",410776],["a19ae6cf1f3c42665d4bc07800d0854f508a236910853dca6180b0e9bb4ffb3f",705990],["254c961d6287db84cd28760801127739020f70ad691e514a3add1dab1fa0cec6",684846],["2a674794ab207e9b9b63619650051fcc122caa0d13180a60f3b12b491bd60ea6",172920],["483ed697581bafb51d9a7cd077291cf344858a02c1f402c3048cdf58e7328997",486596],["39062ab73ff54e45d313874ebd1be72a696f044ebcab5149c65174a39255ac2a",546398],["87362c8643dada8775282da00c20788cb2a1938372e15902bacb9c8f04a3a751",559636],["93ef86c3e1f2d5e4e1e23a4f9d2f489a602786c4eef38bff41436737164926b7",62416],["066861ac17953c19117f6830cc6603c98605e9fc08f008d98b9dae4bf531060c",666262],["cd3aea4002cc25c9cb00f523faa6cf41e2fbf78093fef0de5381d7d9a48065f1",904012],["2d1e3a6f82583d58888a3ba5a81c49e9b99e3d76853d98c9be50ef07bf2e2303",642022],["f6ec02a336e19f8f99cf3c6f616f09f02d90686e976d5142db1120ddf0e3f947",696014],["0cf71a443078205bfbed6eae0c702757c041e8d90826f75f240b9d45f6ae518d",773008],["b46ff274762e16bc7cf79782a6c004bf090cae3b6925363d21c9a14104bdcf48",922770],["17a8ec1876eeca4c3ace27fe85f09a35cb663dc8106d51ff8a3c5786968d5460",886628],["966778f0794aa1e8e6c57ff3007450a05d5065202387ca9b4426fbc544a9da87",962556],["2853d128af812028845a3f8b63a085132aef96c27b24bc683f4f6a64c880af74",1239400],["8f1e3b9321ad5be58c4213e0791303714b37381880d605ea1e952746388a8ce2",2388526],["438369f31f457ce67854832c9fac1146b8fb4923c0de74be0571447027222a11",937952],["20c5fe101e9d6b31317b408b2b21a14614cf7e106abbf121818435b429dd9ae9",1067146],["20dca98a4d59397e113515e5b6139128d382af32ea8bfb624467cb233aa5fe05",1783022],["cc80278fb8428a6dfb90d6e2d978f053d0a5a06a598a51393f872103f92c080d",972704],["d2ef7d481eeaaf1a5eb3c4e3fa64525aeb12cfe9a4588b90aec6ae669c1cacb3",1692224],["2c551252788aeaf3b0db3344fff83e0aa14b9e37b521aa97bfabaec3d6b6c729",971924],["8f5d298e46532600eadc7fd034af605d2ed81c056a389566be6fd0b91fcc974a",1598106],["c277ccc9aa3d431a701d62c364d16406fdb2fa4916a7a6146610543a1c5d044a",987506],["6f5d4cac144dd662e4a8809d73971b583b00773adc996e9f66ff4420b387e3f7",770542],["51143a3bdbd6cb5d3ab2616fd242a18805d6a6720fb591334b3f106cd8dd239c",2289462],["5f059c652e6bc9f94344867dca383c627c619b14f2e740dc677022ce6c120c92",1306360],["7914782b4f8077914436d42cdacca598a7dc10226a4157b4617626f01d6e6ad5",1125998],["4f1d912c201c69a8ca2ad8f17884989ce5596e0edf213f17f1f5b72232188e56",806592],["6884f08dbad2a369aecf5155e1ca93b158464ab96db53fc60466f895bf75c32c",792026],["f8076aacc462992b66d2c112269bdca3eca9f039b7b723fa03ad0239137d47b7",890936],["077962b3230a7c99fca1813a76c77ce97401b9edee25e64bd0448f80fd45e52d",969654],["468290aefba112bce0dab94f02e1c8594369060e5639d89a2b70a72415536b6a",920762],["96dd9bc92464095ea3aed2db7e28a24293d0b57c1d12d0fc53b30cecc5b11b0b",1028580],["74de2552412c153f2975c541a3111390def068abc4a09af9bf064ad0b7e80c9c",686606],["ceddf2eebf9cb5a4204b9ed57740822769576f43e69cffd2ade5b6bc304218f8",912374],["654f778eba8d05fcf0b5b52f01005097ce3a7fd09d5e6249e9dfe8c5238310c1",637602],["3c0e0aba83d1e3981e1b7692482971f55bae145ba63fbd4a580a7e266ef21f98",319630],["2d9cb47311c581cdee9e1b667b7b52139c7e24f56f0ccb9255f05667dbf23c26",60556],["0206525f20ddf62ee0a38e67f67e52a868939502358494e73b8e87d1e027789e",392916],["5244e7354ff4d8ff4b5287651d18fae8a3d6147732f90926b5dedc078df1260b",755678],["32f8a15e834d6656ec8a957bdba6ed14179d63534c612e0905860180449c0fd6",673738],["937020c64427f48f34a223e333d2d85366d16c5051e92ac30334c4be8ea57094",680930],["e92e933d85866aca8c2efa5faeafa8a5a6111dfbaaf48518aa666af19fb65d12",762320],["d2c18e3f5af6f1e756051fb560ec73af11c068e7320b7bfe9c4a1f42a0622ef5",798228],["7741b8fb3a7ef8edb00e4f3179cf480a4234109921d4106d008806c07fec9812",889450],["3b4da11ebc71313a427ee38857dacb8bb004278f290e13e61c4fbf5627c3abd5",926108],["89f6f65a1c2262fb00f58f8b416231d83a1268f18b307b20c79baf657335d80b",863524],["80a8eb5c1d6b7894be451649695cb42fae8be99280a2eb17ec30dc07ca4b9ffd",628622],["01a1c6165cb2ed54de4876313b116ddfba4b787f7930068947911263a3d34e1d",931998],["0bb2cfee5db6d1d74b674b4bfda1d59a232e4f4d8761632904a6d21072d95363",799950],["d255d74753439c4c4a49f87e7ac7b524db60d5f989731799861ab03d7f4edf01",904810],["46285f7b1b272470cea71645982362ab0b3d1a6a31524510cd7a47580068cd2d",911362],["cb0aee55df5622407e412dc89eb3d7826ba166a4bf8cb466d45fedd5a77c9f08",810862],["cd87af6b1682cfaf1377590a4d1a21a3369bfbf4949d0349738442bd5cf9f842",939426],["cf7bc1f5e09deb3f90a6472805afdd60c125004f58fa6fa068e51ea1473b3a8b",693886],["61af48aa40e114499dc23a0ad690b94c43ed0f435011b806f1676516b52f4841",720674],["b4000e60251969712524481434592fbaca5e015b56dadeea02b1b2d4d91fc9d4",697862],["990c9e260957e39e270556215c7d651e24cb05be404c4c86b098c61accace391",856654],["9e4452d0e283a6b659fcc53a6d6f7d4a32ed9f7e3626e9c8b123f6bc4d191c18",785330],["7c0b715ac28607327688cb0982edcb844479d52226cff3eaa700ee83ee1c136e",618078],["53db8bab3cc4c5cc895b8eb70b70094f034da10b68351e13ce9ff53d80213c4b",872838],["129a59dd93e9cb1045e06421be58f6e21c08c252d120deadabf3eb5d024e78d6",847730],["ce1e86ccaf1cd6ce9b97c3c9853b9ee84b8f8dc524d2b2e66ea6c61851626f72",947290],["5992324c73f9c17ef1b43135876810328c53679db3ee1a4e045b9539c59e9de3",769378],["c07e87902be43010f14e3c45d5a86c7f93e5adb09294941dc2c1b89e19e43e64",804000],["ad9990018582bc8fa0aaba09c47ec28863bf64f3a7e991e8ac946b6c970db63e",962612],["1381b8d28310cb9969fdadede192c0e70b4a0dc5c1510b628543e394132a2f60",514190],["c80f2260d2f1518193bdf917ee174badd0980bbdebb8bfd713a00b6b463b4e42",665376],["778f17d53b645492b7a47b4d618114c65a8b308663de299373f3953bca1ffe6f",627804],["eacf1600e0766e0baf086ee5c34c30dfb459d9deb368fa58573bdaada4d3274b",459706],["924d99fbef3da09111de2cca7007cbe4db20160785359aedbd681c05544ed7b9",506652],["0202e52e3f2d821d7b379b43a0bc1c5a12c2fd8e481e111750a2443b8cb3453a",60282],["47aa31c3f7280ba345db1d83163802a5c10f2758f30f98aa049c78ef97131772",413208],["92182744b12f61d77517983dbd9a359eb171881b975e7c22434f2c196d6ebc54",662936],["f5c99bea556206c3f12468cc5ee0ae21652773a18b5509f454628f3d1532f9c0",656066],["5501adfcdde2dcec7effba70aedb64fabb17b4a2deca97f59433190283dd4402",762014],["4a7488a78a2bb78ef3bceb8d82f9a77fcad29890c5e1a1b4cf9c40b2c3cff44b",959774],["beceeb4d0e2513022d8f3a877cc62882f001236e4dd1bcaff7920e9b2e4e11ac",958488],["981a9939237bf644ec17b2b995fd6021ed5e2b446a116c17f9ed2fead5d7722e",948978],["480e0b12aca00b4137f97d4c80db96bd5b1e3da9c92470822c2fd857832674a8",939432],["470cc070b7fd54c808de1bdabdd93ff0e3fe282833bb1bc149d05f4c0d610456",872164],["2909bb93169b9affa59b1730e23a06beb0444520b4c40e05d1e2d794c6d802cc",927888],["b774ab2dbe9359cf995d0a6501ea9c58d3b542c3ffdedde8e347df626c93262b",793602],["942a903b66d44c0e69866d3c06dcdbccd79eb319166fe85ca226b59a78a997af",964204],["e6373444af962b7ca28adb6fb4e64d34cbaf8da47b6ed143ac707bbce2a8323d",1020376],["007e82d8152b76f9586b98401f5824408ee7094e5008170f15608c151b193706",953574],["e5bcb2464c3284e2dba0f6f0c1c8bf9aaf4042b2d4286734261709fd99b758e8",822682],["108ea8cf170e90f82d2a4219b4d05ca9a7f9e7b035cc312e55057fba5af82f06",714968],["f7afc36d1c93a5de62f2c433001cf844ed5f502ee3a5ef62550c6cd09ee5990f",717812],["a7d7913c89a760eb6f3b2ee58550886f65af60b32c69f8d8918085c6ed613109",700308],["fe40764db85d3f3576f3e70a3cb2c25ec0f5f13caa8853ec8097a709336f162e",515754],["5f02eab89e6317323fd34cbf2af9124c4d3e6f609d02b5c37f55559f6d7fdd15",727228],["496e0799b0288035d35e7eee023e0a483f57e52c089abf28549fc8422261cf5b",784950],["8659eb21eb6cc6e0bc01d259405306ab677ada5a57dc0c10b693157ae2a74303",575958],["1dd5a97ea202e995574d0341d7f978d4683de335a53aff0e01aea810e411bb12",924706],["44076192f17bfc088050d17896ad60d241cba4a6350beb29ab09527c059ba14f",880080],["d02c8e2dcd842b70059e351ced6402c2ca2e5eb6a3628a09ea2082a8b5d50cbe",807184],["f077edab278ef48792651c3607bbba4ec4a2dc1d8bfc882b112b1ac2aa835cf8",941480],["f4e3ebace1d36566eb63e1235324ed51772ad04791d7f2c272c48779364fa065",856848],["d7efd759f20fdee831ef8869f06ae7251b3eb3a15cdf1d999c36f0b52ec8f61c",596534],["12fa9d8483736f0e1d15f58ba9ebe7482a42f261700042c9cdbd1b3088a01851",732080],["a999da4bdd560752217098ce507864a9172da3998a48c732a97127450d07cf13",347524],["ff402ea0fb2845a71617c0eab5b370fd4f8ea2726bbb1f6274317354de256d53",651810],["6a69810f296a639edc505f9cec4645eb1efc794ddf6002a961911ed2167a3a67",597418],["771306e88ed2430ba7c401c95510a418a85239fce467ad7b68748ef3ba7b7af3",481050],["6f4c844295e35c72c41ea9b00e65a03702e4df2e0880704070a78550ad4e4eba",61328],["b7dad70d8feacb0578809311b582fbddb8b0d9ef6e170abd5a25d2bdbe970733",636368],["d072ffa2ccd6c7eef7e5d628fdabca4ad49aef20f7835a8022c92551bd3d70be",998248],["16aabf4dbfc44734b7df3d84584e6d256fe605ccaa08b2a7523bb1a4fe402dec",859540],["dc86cdfcb568906517d5ecc8cbe46fbd375401724778d1fadc9be6f5264928c0",1578698],["c79b5e975f0096ff6ac2f2f4bd7cd7f0d1499cb8078e39e4b2b00b2167ad0719",935930],["e1d719825f3d29c3837cd0753973d6ef01814b4d404af7f2b26024d7573c14e3",871090],["01082b139a660ef77703325bdd6a171dbf3c3a4aa0016279be2f9796ae95c96b",748242],["0c36ba1c4d39cef3a0717be6655129d60d6105b9f8d63efbc20b0e0f4fef7425",807276],["4b9eae29419d2d9d0f3500ddd0be41678d7c93d7d5c3db3588ce18564182ddba",1010806],["8bbfdd6f64910c0d29fdfe059b7a804db2c7608ee8a24ca7abbd7003c18a184c",966462],["c4d414626275f3e3d3ed8f200104ba22e7e696f8bcf9572e61f4d9cf1776d5e6",1002774],["15e23396ba94f3fe6bf6717681466605bce144fd3c48d0b6b29506291c5f9d7b",949624],["96ad64a70fc0c97fdebcfb068254f8292d3dab26455f96fe89d452db6539ecad",1089334],["85e0b760141a718a780a37a3ad66930dde2ee45b8e2bb5f0833df1df34c547f0",1181824],["92721eed61a1d219c598a052ca93fe033367c0f852f421d9d4a9d5d1cfdb1e91",878840],["d48f2a9293b3eaeaae0badd8fecf11ff3f40d67c7ac400dd88762e3b9517bfb8",911418],["0192dec2d5b8daa6e6b8d987869b150a29028c8a783cdd2e26c79d8f9652b3f4",675634],["9198828f271377944f1208a8a9c748b4bdcf764fbd1f0578453fc1ef1eefcb6d",1034014],["ee3b6fa900bad1c77218566ccdb5dc95321491a4d3d5cf86bdb66547b3510add",915732],["c8bf0c7acbc26be002d2451bc4aba77a7eafab7aecb51793a33952de8d79c08f",793130],["5204ebbf84ea2b48ab90d95c10c4d1a1aefc5b1ddfc82b5b8c7bf5a53b708aca",796380],["e4a82320aa7ba608e1f8f404926a51e0a5636f24ce99aad5127feb569163e50e",791350],["cdbbaf5015961ace3f24bffd45915d3e9b17bec39062f42f67d1363bedac356c",874902],["f6db9496fda3717b69ca7547d8b3dfc9ea2999353b7d2e738f00f52f1f8ad79b",951282],["d106de760115483d63aac3d97d1da756697446077d8aa3442f6d9e8df29001f5",903234],["f5dfb10ee72c6b95b76b2b7e57ed8d6312b495bde997c07af94e678da28a7218",1594614],["1430e29c91b3510689871e57906db72d7c44d03edc52d4e3a685787a40055fe5",1714176],["9298c83115f3017d071caef054f969ffc5ef165a8c2c74bb7b7da50a29c8d60b",1038484],["ff85f871e9793a303f62e85139b07585b29731f83ee62d399b862d1ed92bee8b",944448],["20be5dec4ba09ccd00f3211534fa286a26c0d203d826cd661080725eddd69ae3",645034],["4ad5abddb14581364db3a517319d422b5ed2556e0cc0c20eb869f011e55f0db1",826804],["ffc95a98251507a2782b98f802a53de908f75d523aa5f13459412e5c5dcdb6e7",865918],["c2be5ab41cd4f48adadb26f8bdf3cdea928880c0afea6f8c335a57388bf29d3a",763736],["175a643f47cb7ebf6afb8317f58969d162704aa1c1db8872bd023eaaa2ed57b7",60302],["f1e96ae1f82dad88774bbb36aeb6c89c26613a889babbedf04a8b9f2d0b5daf8",594714],["472381f801ca0de6388c2c6397253ddaee66e363bedcb6772a438115d6c98fa4",415552],["179832fb19ac749a9cacaaab7fe9b11d524fdb7d8813d64af3a448f6fe83e47c",492472],["227beb4d6071ffd4b576981460f3d5a1ef6e2492f34cc71294f24e1f0987a35f",667288],["e5026a7664e6d5b016176c8e1bf86826c74bd25117fce832c40c134c1d852e2a",624426],["cd802cada58711a4f7839681d625c33987cdc7f781ec3f7575740c760bfc30e1",958852],["b8f14ba6f9611d6c549b3db2819a7712cc8e01e9218c35b41037295c807c7a98",1080706],["d394a2f96c39425d68ccef97bc590a873546807dd52f2c0f89d300d357a402a9",893560],["b68f9e22a882dfb393f0aa180d2a700f5a067ada29ac2fed7c00259b7baa3f5e",962414],["7bbfc0a305057ca048de7f1e54e7bdfd83eabbaa0b5f8b49b2ff10bc3ce63594",829590],["10e595c9676996f537166ed87e78a606b12a4e2698277a4b2a515bd9c95a5dbf",803610],["e3b05a5ada56afbaa9c269c155858be7f1f9281c4dd2ef1c706652a9770c23be",866334],["ee8164f0e269ff7e446bc4a4554dfd981f31de6281dbb4b76bdb4acd60500973",944582],["33ad5771462b92fbd3560622e574e6e073b57db54fffb018d58a2560d8ea64d5",896564],["cfabc9a571fdde2fe9c8eadc28806ffd89c79218a9f993c449f18efbaafe9790",713456],["21ca3cfd03cfac4152e82f4024de7d7ea391ac24732042d920b2a1df6fbc2176",927110],["8b852e7fbb7b13d4170e5124c6502215dff1295fcec08129dd86af8c811f85f4",829170],["cb1c0cb5785a6e98137cd385573f4e60335a582e0d24f561064d544a7a7bccf7",648844],["f9a4a59ceceac4bf5c2ac2babf81fc04d3e1eb8d265c40afb962f846f981c6f1",731184],["d3dee16989f506390c73fe6a8da6c7c3be15582d376377aa3fd8c6beaf05db4a",702882],["d4976a8d98fc65be00216e64bb8005d2b90bd6e12153a91dea8e9bc7e9f02d5f",904194],["f68067df4adf4c72bea5a4ce7efd8b73afcf7c2a7658a26538594fea6f1fee63",883710],["542f2da6d7e4769d2c7dd950d532ae6046a33323156399d67f17200541366ee4",760152],["1be6a5e439c80e1092318d60eeb04366a7f36655a23749d58cfdd71dbe658d8f",960626],["cdf007e394f494ec02b7f9aa1a63a9fa09e3d6e2bc517257dfa045139af3eb0b",780734],["99cda000fda609e6bd6154498aee77124e9febc92e92e79a59c0239c49f8c702",878476],["ab0b7679c1a423b93c322a929bc8807bc5c5e0d4cad7c87869da9610e54bf778",638718],["df7b4704e8d43167bd16dcebf8528663becf2796db257cd30105383633969ef1",669668],["03e58d11d518158e0e4ba30ed0f9aed6b2bef22155eb8931f1ba3c8e339d7941",139148],["bfac54f153a3bc9fc8fbbb6eb4a4efdd451febda9d9d2f02606e7f4c16a33c16",826812],["8d97258dc7eef560c00de09d3931c129f2db6de7cb27f5dbb40318992aea9a71",332032],["1dc130418ac45d3347c93e8236afe45050b274a5707abf3ea9c8ca2c50a3a440",407392],["749a9b4629f453279475d38b5a92b98f4cd6edf05b03f9afb5f46c64af93c8fb",621720],["cca79b76f6b27763d46c996e82c6df6ff3b9721d145f31f4be90e9b4fad704bd",61090],["cb40a63e75cc6adecceb23419247729b70a1ac8c8b40af59d646dd5f99f12ffc",533120],["59c90aac50aa4c9649da048fd7fff879cdc3c4bff3a0e1925de9d63091ad8bb3",629264],["2067a3dda8b3bb02eb36307a9b9d96a4baf9fcf066ee021087d3c47ffac406bd",799350],["99d78c9f94c92e0905857bf038ffc53d493e748dbdcfe273b8856433d80c5954",762684],["258f36fd7d0e4af8aba808504d1a7ccca5e4dc8768b9f9fad9a8f1b02e9c469a",684432],["b187a639dfcc23d7dd7f70d9bd4741d5aaae48a300b9456ba50381bb6472bd70",880404],["81f6bf2ee04b87b8c48403344fbdc3dd2f5f06016eefa7cdc637de04c38039e4",831026],["1ea82c3a897160b84648da3b3cc3e95afee7dfee77d85df37850b24b07efdb60",968562],["6ee347c16c0d1836ef45fcdfdf32e08fc307b0f783c312b8c290e0cb67d79fc4",934510],["28998a50b591f26fb706baeda43c57395d526e2cba77ed421de9e6a5c2ae7886",837550],["5a27f4682cd4379356c6c28b322e227e459dc7a9178ed41a5c8d2a116b58fbe7",821476],["720da5d47f03ce55f555f44b1219aff39388cd25e8500b4bff09098e1ca2cda2",724306],["dde0ebacd4218bc2ef91310d960013ed30ecfefff8ce25cf1153cdf709361e21",2520856],["02f9430308df7e0e5224bc74ea8aa71a4c54c72a11ea56199f289b0cb2a6ae03",1677488],["8d628187befb5713e82229f8c53b6fb322da6943d662d0e5bb769dcb803eae03",821180],["ab160efdf97ba077146389c39a623edf6573617415c339ed665380ec733ef690",901376],["a320fbf13795a8bb9cb5ed68d51b099c347965b13c04fabdd56a8d37e54fa300",873178],["ba8c2f3a84aa8d7b8c9da71dd9d998b11e94dfd8690aad550cc8d3bedba9750f",757462],["c65fa223662b114f5a75424b98d63f9fa594f52ae117d015bea713084a659168",755698],["e0c192b8fdb65f5ac098468daae974639c91f5ee99bd20b850fe59ffd99c283d",830908],["2e496512f86319d403aa30fcc6e6be730ccb30bbbd9538cdd505ec201f601147",854674],["c1564a7ceb51eb7e1c74b8f1bf0e735afee5be2c8fdc9101358f37e0f7031822",615464],["78e53eb0a82302262fd2da9ee650c4c5c8f0dd943d04f9df2cc2dd9074d0d7e9",889660],["602a6c8ccd47a25d3f3054c579dab6c05c5e5b83c4651ed19a01b3d5d4ec7d3a",1822214],["9e1bbdbbae1ee366d4ec34ff34c5730f6ba59bcc8423905a061d430c227c5db3",972888],["7169b9b4b7c9e1aa6660ac021471e78594e19c3f257e946d146d6690cf612847",487080],["e397c176122bd3b3b1e74a3fdefa7e7dd9d824a246da40f540694cd676379646",443340],["540bc907d29dd0259571c77ce2709fcd6c2d8e5f2327cde6d5c28331c4bceae4",777586],["562c452f66e754301bb08336a08b9d7f0e691a5335e114fec01a6b9e400d6e46",570236],["8d569a2fa2b12c8c7f98382b8f5e41caad96711b10777f9f13020628a667c1c2",311164],["0e60a741becb96ee8ad00af0890b0f3b17af0281cfdc21a0fb15fd5c49bc7b33",701750],["f32d07ae4f0f6fe6cad1f1c2ee36dd3e7e22591d2c6bf27380ec7a924b929acd",537058],["b5de58be97e71881e31b44e62afa4413d71205faf091e7af09c368fce538a60c",627890],["68ba236d38ae676e5c5a98673bd4729bedd6a2d1cae9d1b2d0360fcdd688daf1",59680],["2dbbc109d0d0da4b06c87d48829b92fee0bea572a5f90b0434befa712706efa8",141472],["560f16de4e3b4c3366cdd0b88a6eedcef64930fe5ca85a8a27e08a3283676b5e",671532],["6a2031f24a30eee34465e46afdc74f7159f189dd24589c44fcc31e8fe1dfcec7",793874],["023718394759399c30ee0d5c6e6ac4911bd1c7c24f4da2e9db3d8c7c65bc9a34",716166],["5c0f36658b71c42602310d5926b417028e9fa43c689836bfd3a52aa53abd1081",757434],["296de35371a51d88df90d88be9ee96d496ca9aa19400d7aebda2ff2553b6912e",792422],["eb489d1d71ba9b7ca171819e0fce1a5864433b9509029ce0fc57148b4d3b764a",1627320],["2835eb1ade6a57c205193eb85c1b0ac94d24bfb29c2ffbb1068bf9827d7f8d08",1115378],["9c0b9e814027c655bb17f31ce2f73863d2f194f7c047f13c1cd709aef889af96",1021732],["3a09e8f4eb36c73c32ade19d11770a4ae37f5bb7089ef3f5a023d84043570c08",1039472],["2127ae870b52b1bcc3b2e25253eec42381bef316296eadd4d834b29c80e7c60c",947600],["bdd06f249de3c94537a42d9312d349d5a95d779f44c620c28dc9e3a117a84156",943048],["75e2caf6eeec6baa0d2170a6bed78ab99932bfb22214ea00322cbd931d430764",968672],["b27336927214ce216ff5875e92ce8ffdf5dd179f06cf565ba5a467ac7a9545d0",1940904],["da3a1d4dceda87a7485bb7e693d6bc6834b78af7e0a3ae678279fb0e1d096233",773248],["eef30a58215caaec068f0aa3bc2a00191c56647a02bf1d8cc73de91e609c88c0",849626],["d42c2fe09c043f367e090d275abc20072888396ac9e28d9d63f2d7bc7c8db823",860666],["e311609a4dd79073c874b60ed280a6a5b85ba2dd9fd314d0c28bbb47beda2d56",806050],["381b5d8c5a19f3eb952b5170c5ba43b8096c95f6b82cd112145bde25fa6ca50a",971402],["ccd193b8543c7cf1c7ca11c44ae6635ced6012627c5a612cecdc9993d9b9c578",980118],["1398147c52cd2e9fc8177ea1eb56f2276599c11ee6a61231f5f49be22d7d9ef6",988634],["03104be5d5f2a0bdb9ae11b50ba3c1ca0f43e4b56279f7fc8b48e2e3cbae1a89",863222],["299f65e306f21659c67cb9211657b183782c9aede0df6059b9c5053fe43118e4",860452],["08cd9c81fd4b3c30f0a442d393b0ecdbca885e19227e62425b65332e4f8b6300",1230152],["09b687d2cd878e7338cb3c23b07642a58ee98ae442a96d7ba2e2ee8def61c111",933268],["418586df401066d60abe8cea364779689d3d7b7482314f8a7bab32d6fa1c6b1a",922600],["3d2e7dcdc1cb8806cc2a14ca545e204dc163fae7a813725e5f5aeec652cc945c",878272],["7252cb151d96457a60025ef173e9c21e29a7527850f1b77faf5523c113f5cc33",612164],["6cb54874ebc595b4625c39f0e53bedb34a559e076616e92b93d73e29e26242b1",455430],["09fd6d1a53a413ca26b794d2c92571c9d9ae3441e1861ecf5110d8638e93da90",684600],["2a6d822d418c0ea907e7c8a0aa934e8a1e31f583a274fa11e53fe45c86f8db29",919796],["be5a9b0ada9c49001695d514d9da74886f506083aa7c42aad0608477ae6b6fa2",736170],["64a343a5a0a0271365cbfadf4ab3faa8689bfbbc2ead2e76ff1fc82bc08fe883",631328],["ef1392d1d0a9e66d025fb5a1a5cf7e67ece717572bfae4e8819d18c4394a78a4",51782],["ad6e2b3880a1a314e7bfc9ef6057a642c7d6eae89c52fffc4de1796e74681882",379000],["07385883a6fb19d6a383f012a790ad17ba1ac177a564160860c78f8c443ccab5",853740],["a968eb02ecce56eb2207ac44c35f9fe89fa4c5a968711783d118b0908488924a",779412],["0bf15c2829b3f42930eedfbb4bbe617933dd21b26188cb7fd1420358de754a8d",837030],["8c1a91d37d2ff1de0d47cf5ab2a90dea71f4b3f9cfcdacc3c28e32b82e470fbb",802022],["a3f4b06c912e5c567f5b1300369b3e31aca8d7c71c07aab57bf8ee1a76146a57",816266],["c8c4b67cb42b63a567b9cff78408abd8c92b2a789515491c57c9314f2cc8c564",830436],["1c56ca75dff678ae93ae3dfd409b15ca01c718e612251541944aca5a93654680",932184],["aeb467c76a80e3d23053bc1bcc602a2a05b77efaafaee9ca59840f2738f86a41",1065482],["8252b2da7256e59fdd17e05fb53a0f073573867fcbedb406babf643baf2dca48",875138],["a043033615e5e53412307866bf4ac3b725e3bf739920f0d38e8e1e41018f7e85",893004],["4dc97319bd42211ad5381ffc170fb1fb690267a3ddc019e99a28cc1184255420",879438],["ff4485a58698452ea784155f5cef80395c31cdf5bfb76e2d560cb98f523b2c45",650012],["4d935a802668f3252d15bc5625184a1596cefa84003b36b589d7db4cc06f7519",728028],["2d5492ddfd907c113c829973c004438f2e0eaad407d9f7b2cf1d1862aa50b8ba",781298],["0f3286e2eec0cd98b2f82299b3b5c37a7ca8e1f5f91f4198f7961100fdc2d778",800430],["952e08e8edfbd69734232c7b3e1ebb50b5ebb07403a886ddecffcb6fc4ec9fc2",738288],["9d8027048e3f0a8baf24693ea61c2874aac623b580aee0170a4e68506bc84e71",768774],["33c2452563a4a9968f10565dc78a9fc2b666d6965f46ddf87a05deaeedfbb99d",885842],["cba5c728dd8ff82e554bc423ee02937a82c95d00cafb8ee82faed706a776b6b7",928734],["46219c27170d96d8d760c3079cc7083b340711e84d80b059e2f3f6ecb77b6292",944686],["6a303d9d3a9b95b13c22563a98788360511ffb0b1336d08056bb8d0014488272",801438],["b2e5a4ec2b9dfec6ed292d6f7a89117b3b725e63df7668858e83193988c297be",724264],["be0f903a8ad2fedfcc8943747edd0a584da4d3c7d732d42f98289dc562e570e2",667976],["414090b96397586048040f3ec0cf950cc8bf48a1a2688108d5deafe4edf35ae0",823392],["1c64253f81ae62feacbe96ac23b2e03d7958673aba946b5e987808c5baf89c50",652520],["3f567de4e4171ac17e0e2ac1d620d9915bac01f1e7e0b5a5f8080deae2686c6f",595816],["5a88747d756d5731d8c20c8e884ec1141406aaefd19100a98b837f1c8af84649",769496],["749b6ea6d39846b3d67f2d7729c952c794e417f061e0faf036e2b28ec9d2b3f6",884540],["8dc1c7a1e595a4ebef0d8c255ec1f8879a41b163e6886b28375f7d0cadd6fb4a",866680],["3d98e5404ff513c92df4826b11d04cfedd40e6a3d4404e512dd315f546e9ca01",756978],["7643033aa7e3bb69cc46d37a6854a428f5640b557ad227a6fdf8781e99b6c39e",840954],["2aba8ba11ce641dc261170a023b245a3928d1f020c679e939764ff4b2a69ccaf",758796],["b891547927f293afe275a57ccff1b998721744afb483cc0a81f4dd7c3a511de6",25658],["57409d9060d466c1ba66327aa2d1c18a8151f585075cde686edf7b6601581f83",35094],["05336a881b73b1134c3696117441b510c862c41e4c5ad36290166955d825dd6c",418470],["09c1d11b79f9ba65e7559faadd266dd808c2856b9c1d2608b9c8a4cf0e5d92da",531718],["ac7660272f7226f87df9ad92a899e5ef57d2843be751876747726e9afdb4f7f0",1016366],["abde8056690453c480da3917f1b02b3a83d704fa345ebeb0f845259d1ae87aa5",743540],["b24b6e446f88a1c67fe389476b69cd0fa54fbabc9571035fedcd634e3319ea68",731326],["bfa5d0bb7aa626eb04dde0656e6443924d10d96e6519db8af0266a81a28e0244",708318],["9644b20dfb493a22dac624b1a199b5569135a3a508c3456c770e779b10e8fd02",542798],["d0a2f1c68d8ae0be4f779cfb33006287e518b01250309a167d6ee06fa68d3476",662268],["b6f95ac7d61cadbc733f74b9fbf684c6ca2490d833761c2dd22704f5fe959f98",540426],["002a7a3fd9b6efd84c37eaf095f01fdd04313670cb87c8d6822a640a299486ec",318234],["b88a1e2c4bd4cb440a79d22c3efa9c3c8a754742d4b8b1d0a14d64cc2f3a95c1",342570],["e964feefc29cb0fe288cd96f2a1cc3b8314011200a02cfb9d7faffbf23f85f8e",821988],["66f90bd095b48a3424fc77de820338a10c0d979167ea3c7df6c0f0d003bed580",635776],["cbdce4964312b8649cf9a7697f52ea164d03e614af873ea8e3990abd5880b4a1",703216],["81fe7916acca62eca02ab18f00fadc5ac9f336c28414268b8cc3b5fbea766598",784142],["73d24f0a4b20d9c95b7f0f90942dc17b2222fe783c6e2a7901226c42b72cb510",298682],["ce843a9cfa3372ac207a0ebd773876706ac75843e28c152f06a2f7a999b1c133",529430],["4dc3dae1b48cb297fd5c27c880895ce439fdc409b68657166cd37d41a7699225",547970],["b66a2cbaf3718196dc4986016a76c773346161edfea0ecbbf8da5445a8ed6be0",641432],["8488f27082f280dd1a92a9a066642a8ce2f4a00d5be76bbcf25ad3f4019e7866",478140],["a5a3a0d0d9295bb029b282409ecd3f4453b8b8a36c43cc9c0cbb7bf0800efc86",774524],["8adb92fbde8463c9d1d2dfff579a6eb77cf7f7def939298565171812554a1cd1",240062],["23ab755df84543f1fd88251608aa0f40879cbc644fc16d811ee8d98b01e405de",343060],["01166a5b6567349d61158ebc7a718f71a9ceb4557a8c09ad38e3acad7eabb803",178926],["e42ecfdc7fc2a7aebcba94de6f8bbd9b5b13b16aee9fd3688dcb41b38b22533d",366384],["7c79f16e53a22c895096f8f8d90805a21fce7b73d7e63b1dace7cbee26072e58",387520],["a151f982c86e83106bf8669674bd63ba9c0dcdbadc4bf8365e25cc4504ff8e2f",423984],["a1c70214b1b74d8d74d3b4d536d3050c688715abfb8147bdc30a99a1ec3d2773",538074],["a326bbf97752e220db8bbe456c26596ecc0a4c5b719d69252b869e9f27243741",557606],["b3cba09f0bd902881ff19d543cda69d3e207548913e383bf1d3aa72b6086c7a4",593762],["0b8fef839925efd73da38064bccd6820bb7dae85a1b0c8c294d88ba4d0af01a1",971732],["f9234f9448e819e428d8671c0d6e9dfb3968b086555ea6d84aaad7b208d2df61",210592]],"index":"edff2f6ab1577104eef150d7026a3f09f2472f178e1221c2b62ed7d3973321f4","credit":"Written by Alan Moore. Art by Dave Gibbons. Colors by John Higgins."},"stories":["Cover","Introduction","I. At Midnight, All the Agents...","II. Absent Friends","III. The Judge of All the Earth","IV. Watchmaker","V. Fearful Symmetry","VI. The Abyss Gazes Also","VII. A Brother to Dragons","VIII. Old Ghosts","IX. The Darkness of Mere Being","X. Two Riders Were Approaching...","XI. Look on My Works, Ye Mighty...","XII. A Stronger Loving World","Closing quotation","Glimpses: Sketches, process and development"]}],["geb",{"title":"Gödel, Escher, Bach: An Eternal Golden Braid","author":"Douglas R. Hofstadter","aliases":"GEB Goedel 20th anniversary Basic Books","text":true,"cover":"data:image/webp;base64,UklGRmggAABXRUJQVlA4IFwgAAAQmQCdASrIACgBPl0qkUWjoqQipzWMWIALiWVsATBojdAPylumRfiucf1l6kD3+rMvOxv/z/W9uOed69Pv9936H0QOmhrWHiv5n/eMEHzP/m35D/aeen/Y8mfiT/peoF+Sfy3/Pf27yS9JLQJ+T/2Hvx/7/+3+rv2P/4HuC/q//tvXT/ZeIT5D+1HwB/zj+vf7v/Af4r9z/pm/uv/R/rvzY9zH6V/qP/d/qvgH/nn94+oT51/Yz+13/290z9bP/+bH/O/Y5j4JDMqz/4VIRUCmXiweKebbH2Vxj52v+Ee6ttoo/FcareNtiGrCBa4J7FWPrSRR9E+q6CkxiYy4rrEgB+zK2PgAjFQTnaJNauOoj+Byxe6Ar2fHsxNlo8W2EATwegfAUlLP3wwEYZSi6jkhO0O19kyktgwcQ1Gn5CYG5lBpQ+8JiqGxEkMzPeCbQvTSeccBG2fs+9c2qwn9T6eTnc8EdPWIO38hM1ebZOcW7tFavPFAOMgZZNfP+KlqswYgxuoDIpQ4T1Dg99hguUWvid/rfvT2uqAUmd8RklyWfwAxKoG9fpNXv3iP5frQ3ODyaxmwwsEtUHeaAEO4Mh5J9uEQ28hrO8TKtizXo2q1Q/BVu1hvEUWQrXUI3n/ypuydgzCkCxN5HBhYHLUC1w5ZV6lh0WnaQbcJGa92fp9df/kNSRumDWibld9BgqRaDPV6foOenq0+aPKrCDO/Qa3N7vUvZArF/wTNIbDesGm9xCS91R4Wey3nctbJXlyQzmyQpxA0JLxRX1rXeB5wa/09Bei6zi1cjqI28oQeKpPCzvfvV7PvZDQC7Sz42OHo7mZdP+QzFsKUL/c3DbDjYTne3Gr98p6HhVY/150+nGYpC1q59cb7+2VG8YkH4ySmGM1T7yr62sYT/spK9hwnBfK3R9Mwr5uRKshlndBZxNpnYb6DVM4iA3knZ1eD2Y+fqlZeZexBmB92VoVMUn9pQQ3Zfz5FSpbMt6rqjZpitcxdnZOSCegD6//3X+XmC5CdnCcHmlVMcaY+FEgUCTKeo0y6+8yciD2fsdszvl3gHHVQGKi2P0EzUvSW69dqmIJbWdAaJhpB/qTFgvOTGiVfe2EZsnMJlvPCoeXG8TqTlk43alKY69LNi8k+ZGLOvs0tWt2Dx/cJ6Ntv2hi2jvYPokd14MBd4frBR/uJ9JO8+P3odqfQ0HDj/w/b+RAhEQT9INCIGlPQ/XmCcv+OsM3vRNAlljmWrL7gP7Sbb8Ymyyd6YQBF7aCwA8/CdREzir20GkmL/ZySq/m+DQ8i7j43BZCjcWOE9gz4ArdxZKyZQHQUVkZAcDO7Vxn1DL5/qB004ArnDCEYwmrgHHDxeKlylbBunLeN9TounBB8E1RwSLUBIgmIBWuQ+AlVuyFkVfysuzDxRRdLHE67seUhCRXDzMSuODbcmpUM/4VsJWJhTTo0fXS+T08I71cMmiiqyjaWLoht5pjJckwf76CVwHKTOBWGyFONwdf7l9JLQTQTIrUi+XTMMnTpUNnjSpJimMBPqEvdbChsWpz8m735WaqFhYe24Qim7FA4yn+9Au/ftlMQloRuvf7zkO0rJzpwzB5dhV0vaNCTquhBNHaJUN4lGxqlHG3o4b+E3MdHa+HTfq3j40AA/vTAnO5gw8aVfBjKOpGKdrA6RSTo+8flnafFBpWT1iLoCiZ9G20+ksImsPzB3FP4fmkevwMSDST3ntJrVq1MnJbFQi6MbPArsGwuy/ECUfdtGg/PII5P/c+DX6Q/dnfWCKu3tqRaG9YYts1qwBgmzRPHhpYbiQqIyo5QlQtpuaO6OGA8gpuTspp5qQsdDYB8OZha+48MOt59IJJmNKZ84luoA2P7gvL5gmlyI7jOUff7oztDZ5YhPwBZdyeLCsUOeMzxEKaSNpBxGUs5nUjGqrCHbMvzG4GsF9KMPq98wb7+SPJw0lM6Kvty0ukJJW2JlR1wxWM2Y3iPJCKtCoAVC0usunRtByI8Z+46I0ZX0cDKoBu3EKb0hfW8J3eIx/MtuSxy20Q/9DICpzsccJ6nAE1uyHS9ykL7rm76N/OHhoDzNh/m0Ap2KysFpbkeymnNw0zGskF4g0o4E9z4cBh2gD24kkZ8hS3lFgZftHM3W+thnmQRLq8lzvR1DwcU7GDBk1J0p9fc6Ui3tGQHNz3Z3HIKSU528ZOIfBJblV6G4JPpJBawx31qr7H3BmhEWKH3FhbsdXKL2gJI/BaW3kwUTYjZlBE67ptgIPnKMkwJ1ghe2RElg+lV6BoB4fmJvbzCPvWlzf/cyUolM/c2yuDqB1MACW+BLpZK5SjgJwOsYCCFyCymIifejMuYwE+T2M3oJ7Zxlaiekb4iLb+5ddBQIU267zzU89TtJrnd9RD/G8hL07haTCYI8Y9JlY7ryJ4ryq155We9N3vwqKd+8zTEt+ZX/x+K6Z2vgWVoRCzgijYlHC88p3yFCSDa2TpiWgDsCgvTUMmqXPj+VqSPZ+EhQ9vueqDJ5Ka9SlpcQnK8e8DGBDHSS9MUH9GJ7jPi2loSWLewAXkIVvMg6QQOnBqZEzaPRo57naGYZaRO9PCD3XVQx9QUXNDPPvGfIZ/xlNU36dunjDwP1k/FIxNEbOqIO0Z6BIUTYykXtjlY6I5xX8bCdG8g7OA9vPGSdcREuRJa6TEKiWDJbmWoEXD5H5HCU7u6vvUcT8t0qcFZyuGTnIZbWwJC7ev7W5sU0+tXIz/1jy2N8ydWyzyBJJ8AOWAN1qVTMHgoQd076TIu7YFCjKeP26EpFrStEb2GkHM0pk0M/JmfkNw5t2958AP+ZRplj9chamrYeWvJ2IvovTf0NZGGdI+Hs7kb/EeCRMvNAZ0fnUUBQOmPbPXZfC2kmh4s1Fk2Za65mrWKgSLBsGaVRu90FekqKb/f0kUsxsAOqiRGvvpmInFmCwaYm9ZbivYsfwD7PRNCyy+6+kCrVCzhlnnhBcbzULk8kAEtR64D+a5rzpMai/Vy52zRZlCeHjxrHpuw3akzp2wW3DUdcdP8JBaU/qVh38WR5kUPxf/7JTpIwJ+B8OAw7ynL8A2Ymdo1hCit7rZVFl5LDdWTxPpQzZJiSnhQ7PamGQaSAGPVo5Abr9hmthcbNK2Dc9NqQlB7mNtLBjYX0nWS+0wkDwdvxRDu4YxsZSqNABJ/PlrEdxbJVb2GLEfKpCnlqZ35i1eR6sdWiP78ShbvNoLd0fUi4bTgYOQUdpbF5ZxwESCECp1gkJLryf5kqiKy1V6wbz+k7OavbYRisSQL4i4g5D0rjMBb++bOFKPCmhSBlGJ2wT4ZZL+ZbKd9/DqVLIoYovzjgzCqidCqH5PlhDDBV3lEcYm77JpntOzcN/KF1eABn0ScRwuYPY5aYP7XzrtE6WLUKfEByO223YNvNOCgUjreFFzsJusvpRF0ADGSNj8ozJavqXS1rtWmbQJq03ju66NnIq0xDd6Yp2L27Z3SPGKOpr9pqmmmLT/ozIHq6VeOG3EJyZRt/cJqlSD6oDessJ2K7HTs/8zkv1OP4UXd3q1lF3nfIT5AJkiARkhFxRZoqjhz7XSkV1WcAH1aPn+BCISWH2PzaU0aHubzrzoO7EA0DENqXHl6L6TmLzQL+Cl5lja+xpGaiX/zHOl9FW8EwAIoxKyfojQ+0PyiJU6uvNWKzGxQ1hiQQS8Ty3dtIByMiStIyRY9JKtex0vkOMgltLHv018GKAZTYkrkFTziiyp9IQt8GtbkUyhXbsQktCNwTACsCATqr4cRMgRJZiQCGjRb0I+LGTbdjqF1DNVdA3tG1Fa9FP6lcQl8Ga1d6VjcFcwDsPKHNijMoFfnG+hXu6XRFm2kgrJTQPlDpgxVNf5iGzQAMB1+rVcTCSxO77vpp13w3ZCigBQfFXphl6/5USOsRcnK0FOIgOqvY9xwyGeoyn7Bcu/DdlbUpsiHdebrplpYRiQzb/ayNHUUBJLAIVMqFIh2qlo5TsUvu6ND0bojphZ8qeStAPkazUk7/dVlkMCu/wceUBH9T/VLWwghFIS3v6W3CwdhWdAe3GMzSstmGWgczFdWiimDL0i2VHIug/nbB2Dfu+a8dsW+86W/4ihO5prA6NiE/tJ90uoTKyxAODz/eMkE7eRQVAHgL+FWxenkE5u4cYMR8Cl09DmmobWewpG4yKwFTlV5QJ8fdIQihu6srbgjPSZayiEQsBuvwHLsFDn2CfR2EwK1bO1PHEt8kQtVEy/CIBDPawBTFrSnlCcoepI0LkWQhp8hlLfT3fp7dma57PnBzRS1RdCp2xEJUt6wqrFFX+6PKkZFdNReptCZ+LbrlyrO2Vv6wEWkKfIGqex9o1MKWDlcd05t2oXEp9M+Q91fsxjsNa0cScUj0vGhHIQhTGSnOJ0wTkKWzUFI22QqZN8Y31T8uA46IxY8WjbY8EzbrXrRdAR/C4DlRtil+f2Q61V8+VmIXl6mnS3uppr7qSWMD3J6ddHm0hy4OShYqjjkERppWhLD+II4CW/MjsLJg8tTavX4RALn/FC3zuENV70TUS1PTA5MkGa1sqnMUHUTSsMVEk0xNLbMUVlbbQXSUbici1hnNQjpSRULg0lTgtl0pR+5gWz05q0eM94kmIQriZO2Q/KPrf4kL4I5KN/oCgTB9bCAVMn1XkWVJB0BLU4C6iYCAOoLIfRMR3aNDHfk6+w13YsOFElnvaYLyFSKsC1aC8aH32ZZItGo/yvngoN2M2sAKVWpzhCLnmHvEt+dX0ifBEotYxOoLH9uV8II8CKJyYkJVtAYLNdgf4cUlNm5PYNu+LOcFC9J6rtMAliVHTOsdlRcW1CdazfexmkiwzkJJN/PL7qbAEGpWZqgP/befsB/rVF4qRJm3giZMsq6neKbVpN37RXGPI2OnwAocASv2R0mwBOXDZSdyefeqDxFV1pOMD5Lvnp/BN8IK6mT++bK/AKFpEMfjve6QsOep3cXsgsOe+CEUOQL9evVzaC7YS/8kz+bz5vbz4VmyFVJ9E5wupRAldqyA5OVWv8/IRZ9AAojDW7alWRLpafnH1yBFJou8IspD7vNigKGsP6TgKGiMGiRgLZE54BInfhyEYzREbowDvvszHno+WhX9uHQS2VTro14Ys8rqT20C0HzKT7MBFmUw7azXVOI3rLVj/8QIqp2SQsxKW9LsBcC1pZnfY1sDc86sBxDoFObvrkCWCXiRknlOCB5z5HwPb0ei7n26GZnvzE4jlLXx5OjadyoiWETfj73+ELQDMYaiiFi7ZvIeY6A/zuOJCsgv3RMM17dRSAbgmfFarIODGe3veIG2WJaIdUiIxohKWt927btj0Av+2y9Iw3DcpfiJUq8KgrPpMffsLhAnxKMTfa6iS8ZT2TZm3DaJ58FD+VZR9rXWL6u60+kK7Sp9DvrXbW/a7ZHhFxM4D+hVF2Nt1IQy7lf1Jqt4DySzEDu021sgUFDHde0cZGFdrRidS+MvpXXmDwm616Nz0QcMe0aSRroI55EkLECNRhUgh1W85MVrZYEfwRZMuXZJcUcYuLbx7jOhSOUPkagI8ZElQC48ZBuZd1oT4H4nsYEok3QoxrA5gVGilNJu/FrSDSGoxtepHGBvYJRrG+OfIjjHbW7ufWOJ5NfY7vlErm3nUk3/0LiZn16EyCiSRkWF4Ho/jhwpAZCW8yvzKLJp09hkoSwqjtlfRjT19cHgytQmWT8Vc3asci36o/a1d3TmRVPtqVjoDH4bqAQdoA31ra3/AYKGHwaqfseGfhjnPIyl7pcjBYWm02zY4v1MnTrkj/bPuzqrcVPZjEO3Zt//XxyuTcR0ZYu6R6wgkaMNf3NOcsP9tIiApExQUYNtw84wTYf63pIzoFZOxdW8vrWMqTuR1zuw0jV3csTHUJj9a2/labW9lUb7JfpM/SOhF0qvV/xcs78XPFa2ySMnHk7ct/CI4xEpTm0lXBUo9DL0dJZHNjUYgIW8LRkE2MY4spbgpJh2S9h0eJfhgGVXg6K03MH9/M389l2DvU8/qowKA5aihPV7A9hzPoyehc9UPF0b047M2vu1x8W9ahS3Ow84OGsY8dKWK85usZjF4l66bu9jCNTMyR8VqDHxq32zFnLpRqknTLezNpM/t9iR3xCv5vgF83OGtEvZK32fvgoxnf9tuTQQtDSsbZYvSByQ1yePRzQWWkXlp+AR6+EMn/F/jS5tVYEFhaXCUJjZ85z5yaLoUESlzwHcyXoXEzMQXidF0uM4XZA3l5Vxlk1Ir9sq3C1xD1l/QmWFScYMPddpATrxovKiXPdvyRTbwpdxKps0HJVdE2NNxe2tvEz7Py0ZkykLCCUylJglp4x0me/cs9nCosVaam/zt2SGPdom4pKuEnjlKIIN2QL4R6YNkKJg/AwUrp5jrdSPCS5QSJfYoV9EuLwGdve5sTPUr8p5NgmfSwgnjKag9mv3HjkHuq/lBoq3A/XuUVb+W6twe2tHTZmsxZ8z1Jk5tB9P9mHalPX+ny2r5xVIQwHjNKXBXUPMx8luN7CjT3G95s3hx4xLZ280XAcre/HG1XPmLEUW8w71sc41o3IvZ0hd+L9g2RaRSd6hm5MGVXD/sXeyNQybS5gt8vPFTLtkZFsvAOMoHl15uVLP0rHGgvaSi2IaviJUx2NuAdbl188XqZAXvHSt1cu53Jkm4ViWbK89Wc2NMfCBWH15TiquOq2CHmP8y5ZH7iGkSF1N4w+Y2OSDbNSSJZoPH6MrUTWRNQ/S+sPSEVCjKKlHsTN3hnhOpgGrnMDib5BZgVueH4FBgFA8MjAIgvrSKQevF9n1lDw5Z9QngbM0PtzisoP8hQYOQYqnwEGdBRIr5EZsulwV6vKd8kSBSYFhsTPVoLrgwjgMgIG3ISQwzZqxfl1gTeKymY4LcUBP7GqPkO3RDN9SyivWrKI76rg6g3ml+/texHtdliy850tWJtb8jypeFgeJVGyuV0dnsETZa2Af3asN95anQlCOSTll+R7/ZqoyZDPACqAIebznTvRR563hlr/v1FEDvGAoLHsk1ZmWOxpfgdWsSMMq+4CiE9Y8GgA1wGgCBc95J33TF/5Fcw0FLkDeulElocCu77Y+GsPfZEbjdQn//DedcHOCuufeXBKJ6nys4E8GMt/mOuH3t3ZUeYmDAeHTsAU39u0iG26/E0ZyBLaC+E4MXgZr6/CX+iU0+t0lTXBfpUvGSP243wU7NFYjipS4sbkNbM18U8/I6guP+/fHG+/dH/btFUgFAzE0Pzw1UniEbU9/xrL4/MiRJ3Cr9AGd/5Cmx29Va9bfQgPpehMw/uTBVls+J5iYfSL/AtstZagUD0vYX4Y+2+bEW2qLqA6BfDT5SqnPm+xViLPtGKDrV4TZUZj3j0Aa9ffT9xmy4adDd3SdgSj357Bfxn+F2BhT2EDoOcLciNYao/rr3iaqfZapAJ85hO+krRCSBXY88im4ny6JGNcjd1QYVJcp8ZbKMztJ+uJOTM43HYfkF1Zhlk+1XN+KKQQan+GirK72ZenBSGgI49KX+269qPAZ9twkTknXbqyYyMoufvsE8eh5+Yey0W5EN37/I9m8yHN/ZBXW0G4e6UqhjWhbW6sPp3B2wjJqoGlZXLcrJ82E7DKTU3Kc/L0fmjm7zykui8f7PqSchd370RCdpUJfsW8l2UWb4easWANmpa5lt48rWHG221ujppXiG5RXS7VMNzFAwinLcLAh2RWKXf50GaZathC6Q/e2b5e9P4sy7xmjnHGxZKqTX8GtnUlfvyr24dH8XzvoEnk1rBPhDfAM/oY9SavGmmA9C6nhC+Gy+xp6ucj04+jlJYIJU+xjiIxTOb7SjEG07j1XrbSZX+M0ZTYr1Wly2/DW/uYGQY3EOH43gYlEoXmwUgOfcHCs2yMaUSp90MDPc00fF58SlNaY1KsrZtLXUSxue9FrYij8qx4y1RyHOZBO39bAysNTAMGKGheMTHvQA5zIX4t3dr1ifQK+qJz6Kf/UP9RhdR+Y1FbBh4XN2LcY0aYSBOPSDQ+9KJRdjt8X1dQZgaUqTsjzejYyGBVIsX6etZ0dzM5D+jFt7vrVMajIcf8pSB8682DCk05M65kV/nrJVoBAyDja62dAt31Sn5vXwEJewpIISJSd6kRSAf8WDIKcTT1MjOq5Np6Sgp0PTuEjnE5Q9uPecJaGLeJcadShrsRYrp+5Npwb5X89KhyQzo2p7HXfUQ4OwIZoNP6RdwHtJca3ket22u02RgqWo5SVDokeYIcFBnp+MCLBdMQ1mDXajfzO5O25+QvidRt1Mv3H3l+KC4skY5h7cWUIfypkrSiPW/v1EzBt0c8U20t3Qjyq8vLlJvNhfiATWh4eDXY4TExjZu+aTIJR8jGIXpnWBzJGhZM+3JXfriJ+4+j/iMQf24RRZsR0g5Xpa7ZDv42Ncw36uSkVD9DKusTgqoAKud64ghENOUuAnvwX0SeQqMeLrFoWanALR/cMQXfF6K5KvF0RGGWlGHTNQSMsUCqN3cUfKioMi3ONVl2NOw5v0ATRnJeJwj5hImq6diPlHLDuDwfLwMUVhn1Nvpb+M6NTXrfRqVgnAZovuX+Kw/47MYERcn7oQmCUU3czKXOzdfsDvr90pK4MZRpJyQjMhCJBu/srKDUZJ8XdiJslnzfGxWji4IdCZvNt3eDOvJnpM+s0kgKit3MORifZd+w5gJdk66NuE9iN/hx9Cl0LDH6KFU6PHVtRZgVkA6lc6aq4y1JGgIOkNGsRKQfaBgfK/ld+iFV93nF6T/QwCbIuUeEnXg29rhWR/T3+BZ1mc64KX1rZ2Xs8h3MSZpZQMAd3WXQk9eSjuis9PWgpUFf5DgWPlzl/PhiZ0ysEehKe5N17MFdBky6frX2atvvzzBaHoB75jIy9x4pJOQndjHv/7XNUQHsBis8f8RvSJGydofVVePsWiMKXame//+WPdt6EAmmIevmkVBHrcJVNnW01EWR+NvEEKpDHjPIyv3TqXml5OgFOzYLEqYbXolGk1PuZRICuduw3Kmb4LTPMfrRQ+85C1RtQCCX7qmb0F3LWcFWjs76bjdM+GnWEOGKD2dq+81rrqO6XAEcS9DdMZ66u0PBTrHYKEOystOG98dbb5r6spFlfk8hmrGIadORPPYZbpv7gaujD3H2rXBazaG73dJxMBWGFke0nj3WLYC+O4aNNGuw/TC/o7L0W9+827Gzbyn0Jjb6nYAZGmJOCCcYZbDdxcjhuxnWB3TeGCRrCfh/zFw/lTeSLA6KvzAT+HdDFMt8pjgE4vZLVciOplE5xwwJPU2lJ6ygzl73yFZsa0wAGrgZh3VcU5GYCqsycin/z0t+1VfDfeFT2v2VXK4O0nmfB9bVGmoUZiD3D/p4zadOhDFMjBpHKmoziXx1GY/NODMhN5Ir5ZZPwwdM1JeLdfsl9WeCN3aEDmX4GL/tpQymJuXqmvneB3KSeRIiKQZZUev4ZKAwxsJ/hfyCjxHgXlicXP3Pv22UvDOZ0r8mbPIWHNiu1DwOw9CRSeBrvQYUvSaFH1y+mCh3VSLN2mpGtmG1tZybcIJkJmdoA3zk6aljQdQUIf4kXG9UW1XYKrd9TdoU+GlvlfXvwJ6J7w54cC/MooEIUgvMPuL4PMyNBdoVuALGh8HsZt5+Vr5ySOK+Dgp9QRmQVk1F5PggSecL0kDy1/hR/Vparkb1v0loxI1ve7FRglNjraWWioNKHB7DBhoseNNqZSfNLggaZf9VsVnID0BIvUh4UDuOYby7ZVbZrQVZxaxg/P8KYVsvvAWBrXsr6FnkljQ7PWZyQQtreeiEcNbduLxEj5P0jaGjf1KZzI+ZWnwfS3buSHi+3MyjggPkWD8JooCzBUptRzMySVeq2Eb6XD1mRo4K9D4Dm/s/hKgcWEfwjxbWYJgndt+gifbhGNvBUWY+I784upB9xSFq5NLYAy+XcJxj1zILHlNcx8g02o2mo33ZOzQ8orawvB1j1ZChAxAhQasvl8i+k7secIcp/TC7SHe+BMkZWjHBpX26nOkmhdcqvXW6+3Wfr7jdxoytQVjf2jx9wFGrondWpCnf7vuZSk9F1gOj/I4ATV7xRwmgV7wx24cPEtPuG9jfbkFeCHVRi05fPpenjtdEJzco76kDPn9DK19jNqd+BeQCKXbm6XmrmXgmqsqfxZZjeO8ip1TdiKpGFy+JTvhlwS8Li2ra97i12jrWFi/Rg4+Zzac4TwnDaZ8Z17KZsytsjlB163wkRMzlFHWaBSCoRGK+QMvF5KdsCLRlaN2VxAJP6RBftiaKmwW6XgWLEn0nLZj7jyZK7o2moxiA5F8fqZgPZSXYpnUclFJYSPclOTioA6DMu0c3X5IImuHp91QXgH+anXBEAafRSloQMj45gkD2G5L9Ry96KwfLaqIk7uafzm0w8OOoYqgaZ+zDPijhHWvq0RES9O66ipaej/PphSdKNR8qAwy0T0+O2PZX1kGA293uqiNswBIq4ZMV9ssO+p1I4VrdQQerGP9dFkKhiGsTfI9CY2LIMGAVLtX6PvYydG/keXZVQo94iMMYirYuk46gKv+1YFiQCVZLoUwp0BDo85i0C8JDGcr/8xs+Kqklm8rOd7i6YjyRzBh4PXT6Me+5ZH3E1fHwMlYzdkig42ng0S+IslgyKlatb7q6APHOqriHAkGH7m8j2mhkJLBqCmI/TwsJq3ufFZjt/87jV+pRVMJYRM7zh8ZRI9rNh7Ye34Gzp1J2Hl0WNxDICHwV/76mjeaLb0Or1UuXpbJdVnFq41APjHlJ/P19lawn6Mo8onJGnBGSzgFQyf9rufAgLRJ1WUdjzRUa1rdYWxn2kPC5vij/5CTTHp/7OFoWP0xl5oH97XNvDB1PNC/MXYCSCHixvEyyUMW1r4A8E285UqBPkc8eLFUlUxyPl1cV4kC49w/MPxHCIrw/rtGOSLqoWiL0oqM46ij5a26NnC+2D6qK2FOBNMgG6c8mMtrVRoRuKlrPnzPfIPJR15ecehi/0fUqYr2NAn/T4+yCH15KCSGlsHqSD2MvOzvqJupgPIGSKL+z2C++oBTnP9pAAAAA","stories":["Cover","Preface to the Twentieth-anniversary Edition","Contents","Overview","List of Illustrations","Words of Thanks","Part I: GEB","Introduction: A Musico-Logical Offering","Three-Part Invention","I. The MU-puzzle","Two-Part Invention","II. Meaning and Form in Mathematics","Sonata for Unaccompanied Achilles","III. Figure and Ground","Contracrostipunctus","IV. Consistency, Completeness, and Geometry","Little Harmonic Labyrinth","V. Recursive Structures and Processes","Canon by Intervallic Augmentation","VI. The Location of Meaning","Chromatic Fantasy, And Feud","VII. The Propositional Calculus","Crab Canon","VIII. Typographical Number Theory","A Mu Offering","IX. Mumon and Gödel","Part II: EGB","Prelude ...","X. Levels of Description, and Computer Systems","... Ant Fugue","XI. Brains and Thoughts","English French German Suite","XII. Minds and Thoughts","Aria with Diverse Variations","XIII. BlooP and FlooP and GlooP","Air on G's String","XIV. On Formally Undecidable Propositions of TNT and Related Systems","Birthday Cantatatata ...","XV. Jumping out of the System","Edifying Thoughts of a Tobacco Smoker","XVI. Self-Ref and Self-Rep","The Magnificrab, Indeed","XVII. Church, Turing, Tarski, and Others","SHRDLU, Toy of Man's Designing","XVIII. Artificial Intelligence: Retrospects","Contrafactus","XIX. Artificial Intelligence: Prospects","Sloth Canon","XX. Strange Loops, Or Tangled Hierarchies","Six-Part Ricercar","Notes","Bibliography","Credits","Index"],"comic":{"limit":16200000,"sections":[[1,"Cover"],[6,"Preface to the Twentieth-anniversary Edition"],[29,"Contents"],[31,"Overview"],[37,"List of Illustrations"],[42,"Words of Thanks"],[45,"Part I: GEB"],[47,"Introduction: A Musico-Logical Offering"],[73,"Three-Part Invention"],[77,"I. The MU-puzzle"],[87,"Two-Part Invention"],[90,"II. Meaning and Form in Mathematics"],[105,"Sonata for Unaccompanied Achilles"],[108,"III. Figure and Ground"],[119,"Contracrostipunctus"],[126,"IV. Consistency, Completeness, and Geometry"],[147,"Little Harmonic Labyrinth"],[171,"V. Recursive Structures and Processes"],[197,"Canon by Intervallic Augmentation"],[202,"VI. The Location of Meaning"],[221,"Chromatic Fantasy, And Feud"],[225,"VII. The Propositional Calculus"],[243,"Crab Canon"],[248,"VIII. Typographical Number Theory"],[275,"A Mu Offering"],[290,"IX. Mumon and Gödel"],[317,"Part II: EGB"],[318,"Prelude ..."],[328,"X. Levels of Description, and Computer Systems"],[354,"... Ant Fugue"],[380,"XI. Brains and Thoughts"],[409,"English French German Suite"],[412,"XII. Minds and Thoughts"],[434,"Aria with Diverse Variations"],[449,"XIII. BlooP and FlooP and GlooP"],[474,"Air on G's String"],[481,"XIV. On Formally Undecidable Propositions of TNT and Related Systems"],[504,"Birthday Cantatatata ..."],[508,"XV. Jumping out of the System"],[523,"Edifying Thoughts of a Tobacco Smoker"],[538,"XVI. Self-Ref and Self-Rep"],[592,"The Magnificrab, Indeed"],[602,"XVII. Church, Turing, Tarski, and Others"],[629,"SHRDLU, Toy of Man's Designing"],[637,"XVIII. Artificial Intelligence: Retrospects"],[676,"Contrafactus"],[684,"XIX. Artificial Intelligence: Prospects"],[724,"Sloth Canon"],[727,"XX. Strange Loops, Or Tangled Hierarchies"],[763,"Six-Part Ricercar"],[786,"Notes"],[789,"Bibliography"],[800,"Credits"],[802,"Index"]],"pages":[["39b94812f789f70107dedf3422988ac3f794207e9353b5d7335ac599c124dcd6",959376],["39591917fb2466fdf23d8cbf2cc5918dfbbd5d21afc96f419cfc141983f76c8e",4676],["10f99ee972592a8c3d768f540a9abfd5edfb8868eb70552213a8101ce87b59a0",14070],["e08a24bc46aecb0a6d604ac4635e45396333a3e488b5191415aaf2b4d2d35108",16160],["a0752f85515680939802888fd441b97e7a52d90b21908925a2e670eb0c7e0a70",640],["3f34f6fd0cfa66382eaf168291c073e84a1cd6192ad457ff4dae7cb2e5a59063",74882],["20c8d65b88c1c1ee9b507bf746b2ee71b35d3ad64822ff9957b0e26eafb84946",87040],["22d32e8e5b728c3d8d6139e12f8a5bb28888460503f978878c2979137fe3ef8f",81754],["b09fe4df0dc6df955e4e26007f646158022c2d2e951495161232ce40f88b6123",81656],["cb007e90c896524854d276ff27e6c6423336df7e2aadb8c6a0922cbbd44347f9",88670],["b197bea6829c4f7152b1135c8825cf6663930641b6666966a2339e0aa2d9b3bc",82356],["1514a1fa0f6395c696646f4d490108e755958ade9fd17988c5ad0784ffe25093",83488],["1d73f047356c4ca6691e4dcafd676226b86c58199f4403c037fa1bc65de9192b",83080],["3be85ded461a8d78d0138eafd2ba6214498e05c13a04f567a576edc99938233d",79504],["09af4ababdaddd70c27126bde1dcdec2d0b535e07ba0a527852b8106509e630e",80684],["9334374801caec2f1394e2c05f375c248378c19863cbe8e15a46f944e5b639bc",79320],["403c262d48d37862ebdea599e8f2895a2985a761d8646ffae8471e7dc95c965a",79184],["c44f1ada18bfcb9ae5c01cbeb0b6f7d40085385b3b9a09e244c0fb26c006cc3a",80056],["dbc1c5d2908491df134b3a9b34bcec2a043bff5cea15e3204159857a6961d057",78990],["7dfbf1484ba90eadf5e0c031e9becde1dfa0c88e2d2e8507965c8285718b119a",85976],["217a99ff2b34a005e969b4941cce63e7d608df3326f8c53dcba64a086d1af4e6",80196],["15c943bcaa4182f480a74aada1ea44a1c3fea0da244375dce29b0c4f0dcbc32f",80398],["d8ff8a05ed8a42ae435b766faca03d87a7b7c82138f67c4ce998f1863963c36b",81186],["64a98794fddcd648470f798e8235288bccebf01be6d4dfca136b7063992ddfa1",87376],["f98299fceeb6c2d9ed36385d10a29cc1228e002107cd8de990b1922cc331e3cf",84152],["1afdae3f48160b16c0419a77d8ac935058e60b12504b02d862f6253268038802",80618],["7043c613a7988b9111a74b68db7a566db56d371652c7e77b67b95b290186f34b",81418],["27c570d02a3e09c2439952dd5de450e61f80c2c38f6bf7a810bfe23af3449183",76436],["35db7b919e8186a14c761f7f51be5cbb0644334aa105c02a265bbe1d2b7f791f",24906],["8d793b6d469815261c93cce65ab55963856333ecaf07a3d18858c579a9d6c060",28560],["1ec6762d668cf151a64abde3adc04ab914e2d73072728ca0aed3c5c44d207bd2",68936],["810a5adb88f19c9eb6e8b6a6bd96d06a1f1228f8ff6d9034c94969df82755089",75914],["c4d4b0396a5a9162ef1a8771e5d3a5f46b086133437b7ab35ced8eb4d0dda291",71588],["d2960dc2f505795c9d968627fb688180e659c1f5219887485d24e20f0a4e3044",74320],["9a9c35ff432e4e1bd3032b716a61a1873ca3907e7cb01d6da02aa0e5a79eb4b6",75784],["2f05de68dc40c24d03d16921f2ad96902775563afba0529715e7acdb87fc2377",59690],["9846ea2c730985545640daab4dab09c1dbe84d2a54c9c6da4ddde23c51cadabf",45428],["6ac0cbe9d8c3cdd4cd789c77808c72931d9115e85ae89859dae0c4bd737f8ec3",42326],["fbe77631234ae18203886980fee2544489bbd4c1af114c12c4306f3cc45d2d20",43286],["7a2945c29f01cb14c43a0e83a8ba1e6c962d66ce9b18af56a7f950a225de0ba3",44510],["8a52cfebc9ab458f95b5aa2418856cffd30d7ece5b61f0195c8359431ec90e19",19620],["8fc6ac736c2cc424ef3695753509033a5657b5e895114248c6fefa2044c4f006",68508],["07380996969917e2eaad0170b82a764d5bd3042de93484bc3f475b2efeebd27f",77264],["397f41146428311377c02fd8e3176c2c81289684249e4fcb35cbc8cf56e3db65",58298],["7c80c5816371522c6fc2644221f8752135ecb5aacde5dc38aa48c55c56e5ee34",9562],["fb98adf036a454fe65a294ab3267dfbeaa352d6ccd64962944a730bf82bd8d6e",47454],["65ad1fd412ef70e64e666062bad1d6472ef036f1c05c331a0f5b6c5284ce403a",64058],["7a4f1a0300979bb37ce9fab5720d2187966773500a5c78d46047947ed7d0080d",79822],["f696311c37a47532386ff287186e61f54a98287f46776d66c70a3af73bd8bd53",10230],["2633e1daf76011b682e5b6d0cbf21c2d29a5c3f397f183529c2119cac8848d78",59456],["3d05393e0b99c4146850a1d62187e670770edf0b1cd09bb1ad9406e4e228d463",83958],["854cc7cae9df0efcd7fe58eae2b359ab6d3e5c93a7fd83cb7ff545efe0beb537",74516],["9897117eab77ac65096fd9dab6b1e600781f88d744ce31984365324e727ea0f3",79740],["ee9b4539388f45bc1daf69e89de29eb9f414c3230fea0a3688a4f33cadb62dad",71504],["0ece2657bdc9c0acde39a43ddcb4b41c6bb395dedd49a5878f507e4152ff8f76",120116],["f35808ae94c23fbd62234481653c6ede095568f0cb888c573a2831a2505205b7",131392],["fb65294177f45dc7dc81e3c635f0aba294cef372ecfde98dcf5f4837388dbe6d",151158],["76784f0e3f0a7032d5f7b9248674b6ae6ad726bd2bdfb23fe23d34dc754ec4de",116208],["303d1fd471ec0440eb50f46c929777d3243a630ff8ca6786b0301e0e48a3e255",77714],["5f34db70ce00a8f537fdc68358d4c034d49c5d00f1abf8ea617be9af9e37801f",24480],["fd621e61f62dede5831f8a633f033e51f5b5504d0153c70880a2cbe7b3abb6d5",73380],["a6d21e2d207b88efaa7e2dadab488b7e69a56874e4005bdee336408b744f14ca",75344],["76807636bd31ffb0a6e76c1e82026b8ee62e7652650d26e2efd179c4161e6b06",75644],["d393b7a0904541a4e8e78c2695889a3f95581b0fa56b368ee035e303a2630edb",79318],["20a68409a9f0e84be9800088119c9c035b3a9a468371c26d9dd5f26ec2c2c054",71522],["5b211ab1b6ec9ae4065989ac2653403a0766981e4e3dc6d87df1a4b0939a95d0",80062],["3c517ff22eb01499208e0b43b6ad92f44a4edb937a0fa9eacd5a37009ba5645d",74598],["4f74e18b52fff3ce7f6231121a948be350fe995583b6ea5a0c01d4922a4513ba",75256],["52875dc1526ad8520f9726180249d39622bde26d99538ec9f1c4c07e4ed28398",82120],["ae9e44863dfaa484788e6807e2a46f92a2e24c2241687a0f5fdd0c69e4c18ea6",70470],["77576427536d71d11473d1f9f9b1c53a0cf5c0e35a25c36647f5908c191e6884",71778],["e1435411b4fd347ff03856233056ae3866ffc640912219ab920acd562bf54ac6",78000],["51bd7573dcfb21e24751a4a6827d5273f18b48a107551d2265bf94ecbb9d9120",59908],["f66059c64ceaf63c1a818d1c94cfe03a3664e73b2d825cb43a1d08216aa9d121",70776],["d827a2e30f41f862c52e6173554dd96ef8ed5284a24dc300de1d0695257fe924",63102],["1d8f8b5b9bbf7980d567be7342bb67130c1402718be0dfcd3f4d79b932108320",56748],["0ae84262a7cb51c266b183413ed2c7bff7095212bbdb9551f057d4eadf427bde",56542],["daf55847bfe0d6ca91cf8124603a594f9907f818400c626f986bc84dfa8c1b27",51216],["c6c6e034c73b4118ba348dd3a125339e733b797ff9ed88ebd5cf4d6acec6e84a",58060],["36767063a504cbcdafd8dd1e0014d6c63d861b959880dc222fbdaec549f370d5",67118],["8f3b93055c6c902f1d3d4c2972a0bbaeee0f1fe2a4cb0d18a2946deb4322217f",73506],["a33d3fffaedaa93773b7e4e8c0190c4970b59079366f7b0ee84fcc4a91cd3c7d",75470],["996dd06d3232e39dcc5edf36c609a1190a0800563922e2c41a74bebca1107746",68188],["fb27fb74acc1973bd88a55d73901119ea075225edb13991f575a0baf1c0c4ad8",44554],["830d283dd91a55cd14fb3e6f29629ee9ba594441fda46388c4c4668f29ba2fcd",53538],["a9ac6c15db0c72255578a976ef1b0479dce8a36960967f1a3b128b53be52c359",89282],["30a43803433d2dbd1d9374d75db7f182a5830436775a0134b3b273d58c7bf908",54482],["aef9662c63043a52c5ea8e98c746cf6bbea6cf1c2659678dff37aeb7f8a77bec",53432],["eadbecc860b5822356e0d38d88f32498cb77de32bbfe165a8600930dc57d5075",63626],["58e7b746956d7d91e7229e06103657667daf3bc1e24d88bcbfcf6368a1f2418b",52296],["fc349a7df58fcd6c51a1b8d271bc6a4c063bccc53a2ad3d94e17aed4f84e1666",55658],["127c6b2e63599793109af6a62eb89c96c3f58df8ef03a706587adb322811adfd",73720],["57b255bbe2be34474afbc8df747200e0d9df05b7a426d5e4681a0db8c3587e86",61204],["33a8465d15ee6ceb682b7e8d8b953b1aa5e4c2355443aff5b447a6fabe89b44e",66228],["295489a63605a5ff71bf44dbdc47b46f21c049efc0f38a197a8988956c714af8",64718],["ca2f89a7be56e1796885890db1ce8749f831ac8d86969aeb0fb159f37c06cf09",58828],["06669734e9c15b0ed2a5b37e3ccff7581741f0fef87d7c9b44623ab856383090",73708],["3c883eb2d70d013eaed5039d2565bab6119a2f621a1b0da2475d2c0cfe422450",72280],["cad375d0eec0d6c44e68eb3678d3f4476e9e45b8a36b5aef6a9d2065a6472e76",54700],["30dcb31e578a8cda381d4b34d60fd65d932aaeb029241fe7108647654115688d",72894],["55c309491b1fca1597d80fc9cf039c02b55f4a50678bc9dd49d23a36d30f304b",83762],["a866468355f660720c6c45de7590482f63d80bf78527471302169e6df3058b55",59646],["06706664724e4c79d1ea31756abbaf169d7aea2b00da72572c1b19898de2ec0b",71762],["1c77f96344c20d825047d05e14dabc062bc1073e856e9770ec7334abae135e7c",78434],["954ef44a6bb664bbcf67085be5b7e9f0f267377179f206195a2a2f5eacc0f36f",100340],["806296185796c61ee2f2dfaec704afecc741408b31cdb2eb0a7c629abd184136",65248],["4a589d2a43db8c94e8d646f5fa4916ec4b638071e4efdbf570541433dc6d33f6",33586],["54dc77dd9a27f8d6d6d817ef81b01a54d7fcfed440f753d536854139710a5c87",57784],["ec6f5e72bd165bee5c06c2452d4714161580550ea61d691c6cd01b90843d5a72",57568],["67ed3ba2d34bdf85794b48b2b4a152cd1370a9220c1c527c51f15bd8aa1cd2ac",54422],["cd5ecee6c1285cf8fedb9481fa10b06604ed347a9c2a9b8c35e75cb8866f1b3c",60716],["e5b6fc2b703315e6c2ba22f7f22345a35e4a91938ca38282a089319ecfbd5b5c",193344],["7a0535124a3f6a70f0ac4093b9d39c361cd30a9927319300b9957a16c61b56f9",43918],["5a816b90c131c19c340e0ceec75d0d4d6fa2f7723894b8213d7c3e485bf029cd",61476],["e8099373b368d94a8fa1cedd9cf5953c1c6bee7a186d917c0de6dac47006e0b0",60394],["9eb0825b78fd3affc454568e7af17e459262e4f723ced7b35ab78873fbf86b55",68236],["452fbdd30971eebcc118a1fa52ceb8fbc551f7629dc698aa96d9e2552e5ff68b",65682],["8cfe238fb83610ec69726ac67aa8594fb94a2d5a64e1baafed642a1e8e70de0e",47366],["b8d5bf7f475255428eeb260188adaa24c1919fea259a3cd823d0d11a30edadc9",58774],["26087fdb5214b44c5cb7d8ebc7504af7788f9470c2df011034db98ff4350c799",63650],["48cc2272691c277919a934f171ec7991062c7a59f8d32af0eee2a9fb3c02154b",63658],["c39e25d5e167247fb364a0f0e44049b823f803370d5c7a36632a4ec579124a67",64034],["ce4ab6fdab33904a00ced498274becb9aad5b4dba463cd60824a8072b060dd67",69374],["ee97b1521f8747e8552e2827785c83abf5965979323ae7801a82510b5bf51024",37324],["0ab37f77e641a6b3d3a04f9250782d27f11793ed83c04a8b6f636224b374eefb",66868],["59c367329dd25f879f69869c762ace98bef2f75c35ab29d7de9f11f8414d35e8",57046],["3f382fc80a6ef967a81220b049ddd23358b9a045a9ca2365c5a22bdd680dbb67",71506],["94e471a6e131370de64c4214ae90ffa08e5a7adbf6ca9557544d0c2b72f019e4",63916],["f00732c3028432afad96fa8587274da2765870587b42f46baf94adc8cdd5f5f5",57750],["5eacea54807152ee0e0346c0526a9e2abc069923c0e8c6fb3d94154187439c2a",72000],["c6ec21e869d58adcf6cf5a60715a961713e5c347146ec8d3f0c9f15bf2d1f192",72366],["a1a9730f8ed31acf1cd383e924755f9852a42c03824c50fa96fb55ddeb3a13f7",69678],["73dd9dfabccc2ee143582a85a4117d5da52dd8a1f7b57a3e1881f63d784c1a79",124962],["8aa7ae7c047c15551a8efca164daef5fe02ea1329b2516822667f42b12fa08df",68440],["2cb2b64dbfc7f0f637ec3d004df67e23efb8520c0274b89046fd910b7f30275b",77524],["964135b3c46afbc64466b37ab8b2f572e63ba02f053b8cbceaa859157361f950",68494],["faf1effc6324d3e81563dd364fa82a5ec0ba4a03c416e0105422057b82ee6ba5",79946],["b3e86c9dec40aced0442996a12ce95008afa93ddfe0d489ca0b29c9ba778ee0e",73850],["e2b56589a624a5aac8ee2701311dceac7d07110ad3f243cb685b96c62f467475",68888],["9fe2060197c5bf2d3d377fb2be557a0285428e73e5a7137b69e0467d3d1aef15",83034],["29b0c23ce53551075a89097d2284ce6ca3cc60ce7affd7aef805340cff58b0d7",77730],["95f906a3d69bb0e983c6d1ccd486bb61891139ad38da6a77d2558ee07ccf5b0a",162992],["08dd75913d98b7de5b16beb23cc7e59e08845bd132cd006e7738ac67afc63169",74704],["4cfc58693aff7a9c11c1cad55842d83190d9256eae7e07820d59cda02bd739d6",71274],["c0ec6455cd02ce11bc3f5b6eb989397d040fb29311fc9957096756c9a190c32f",70358],["4f6a4230a8b4141356be2e38a5130e22c3e939baac3d036a61086ae2b8428b83",73112],["2de49628bf89d21ed9387b72e638f97096a307025f92ccaae7fdefa647dc9e91",53970],["c25b8debf46443b6d265c276c6434cf9065ef3a7a7951d9a24bf3418f416ec93",63280],["63b5640215b179cfeb2ae8ded7f1c8901864d2ee9ca8b411aad0df3ff539326a",56918],["81e543634b2b4d870f14af38b3ff1dc2565d036cd6a0a9ddda9de432cafebb2d",57116],["aed9fa73352859bfb1f1888292b606a39d953d0222f9214b6d9b80ab0b4da42a",131386],["eb53d6aedc75fa36026232f7e439452deb587149592b6800c47898fd5b05cb22",53516],["013c2e6de413fb5f4f9c30de09a5c1bc8bd99f119fea55592b0777cc4750cffe",59418],["5a3830483a6e2e5140fdd031c34c8b2c7b38de4981d8700c98f01b010a702d2e",51348],["00f7f3fa5ed480b58d2d731704e621811f1e2bbc5f17d3babdc0e9d78c6f9884",53240],["e0629f7f33977d7f09612899f286804768c8333a861d7b280a091c0621e4f1ed",35564],["0b537e080fc81fd9a0f8f989ecc95ab717507a16fb8319589d852b626e4ba2d5",50096],["20ce461d6f8b78ae66bced88337037d8ff6d5b4e17fda91e14755cbd92b74384",51632],["cdb89a885f67722b761620a0dc4bbddb5d0c14ae34771ac9e032fa13bdfdd017",48426],["e8b1643c3b6318055276277afdecaa6ae792f70d54806b1ff668c81f6e1c261a",51688],["c886b5ef99494ff0101c1b2e91f9c2a9d88c56d0d17b78556cfbbe52154765f1",83184],["276ca53e109961b4f5d4987f6cb99868db471976c5079c7b962576d92e4874a7",43488],["6071cdc6f621a8ba3a19efa17427730c58a276549ac0cbc385f07ff48f642346",86238],["126334c9d8244f08a0df69ac83b2a2efb36554746abc1f50f77d15518ec9f145",43990],["5f9966eafc902774c4e272df06397981e9b27a17a3fb3ee929607cc689e7f50e",43870],["5a1f5dc92220903b28a0cb8fa5b2408340cb3ea09daf65e6f0a2f3519c01b643",44072],["361c693e30f0b8bf85f00b6a74502ec0721df33872305759af9a2378508fc71d",45592],["256e53057822ba91fccff9b39700d792e5bad6d11517c721e5add8521ede6e3c",38830],["d955ee6d67948caa438659f6927bc4aa275aeca67efaf92b46a1989d167fecf3",50814],["b4cabf73064278af164261cdd9f5921e7fd658e16bb94420bcaf9f5d8eb07889",7426],["97abb589142194931f14a3966e3024de94a937d0befb6fc547ad927a98830a5f",64024],["db3e39f25b716c26d29f8f3d6ff322727e624a032a966cf4540e5f73ce764ceb",78376],["5f2efccdde85b69514033154318cff17eb08064bd93bb34f2bae06c0c3dbfbb6",60010],["ad59f57e0cef995491fddfcf7da5b8712598354bdb5e0d31747cad41243a1f46",74336],["45a6272d32515932c82b999ccaf56657da9aac2e44a11506f6dd2d20840f3260",76438],["e69d866cfe21fa61825af091b1a9f089717058ac08ba2fc33457cfefde2fd7d0",44808],["253db1864b34bb38851004054e71f43087a58c88561493996e4822fdc0940727",74394],["003eaae817f6f5721f2e939f7ef2b9e8ba80ff8bb040851661d71d4a9a0819ae",54266],["a0931851832a56b189bd29484b6d20b6801a78b9d1ba46bc71394f7602b37eb9",39634],["d3987091fa3d3cc1c04c73aa352496db7b9017729dc522380fb50c3b64e314d0",37282],["79a3186bf8114b889cdea20525b70b168324e589433c8a943bd80dc850ef1484",50418],["64de9485d3ae229d0e8bdb788e5c4db02f7b11f06a2d7fbd1728296b7199ede6",65238],["2d9456e7bc7124b1540789301a21be986ead8a2acb97c96e9562244d13af5d88",31204],["005dd1604a98412bbeb6336028a4f374208d01acd54c18072e3af6bffe05ea62",80164],["4dad103e435d02ec6ba1475f9b396a9574bc7eedd0f85a2c7af2e70f956c72fc",20892],["0205e46cb839d96543bd37cd2b5e7f4e53533e01e0d270f437d55af72475362b",73404],["fb6ed7f54ae5223f688a959f148d4b97b5515693ebf653a317747eba5dd9773a",70744],["b74fbccca8fc4b2d3cb0e59504a9532ecffcd61c23f708a73a8094215d0ca6e7",44418],["bff61fdef200cb4ddc776bebe71b9718ee0861fd6cf89c39bdbd810e1981fed2",52498],["1b1fd5d4470b105b29478b233c0d091331c9a5701465c59d2ba52726b6b4b3e8",70788],["dd3d4039ffc9d8415aebc40b31877efea81bbc62a29a31806bb6458ec56764f2",93320],["0456aaa30e7006648e93f08c4a0d4f18dc066dbaa8d6a6509ed7618b89a42f02",103280],["b618cb8369af146316838dfa8ed69f479c899d1e4a910c02c6fcb0d4dcd81cbb",74192],["50b9cc07027c637ac00157db52cddedbcd3f60c9598b8a42374ea099a65114c8",74828],["15f9cdc3755854889548a2fee669d5f1f2723e35b3f6eeb5fd7a44fef9f1b450",61084],["a99a0e983172936be4e0c127028e55be65f3d1fea07219ad2f70d0762f6fe0cb",53792],["6edffbc831bc5fe2a169247756cd80695b2a68a379f4d6e0c203c1214d81dd5d",50292],["27dabf52a0546803831b19e4d9145ba120e5b8da2411f9cafffc9ee78de6fa80",66006],["39196d8663d40904fb77ac2d40b3dcaf942f5a6b74868bc629bb0be738ae6dbb",56996],["796d63493ce057ac50d662d57f15c89368661749d9d71b46cc4144753f8baf19",55848],["2658cb8b22bf3db279e992895e5ce405e79653bda37dbd5dfffbe18431146607",37752],["6fab984bac5f3c2bff075d3ebeb2f22d8bd63dd9d0775615efa1e24d63d0a542",60814],["3357637ccb5bd7694a2b8f9ee7ef1a1cc3e928f7d0208ac7f3155fbcf241e8ff",69374],["4988447f6b695f9d4e8b797f9359ef297e2ad4a2edeb4d4815759c65be217201",75316],["b693f7663c0ddde2b2d1acb56e2f6f60c2988f361cb97af2bf8fa62fc011979a",65600],["7030abc37c64930aa7a2e5dfbcfe2ba7bb8925140def0056757cf5328f59ea94",71258],["36210597b52aaf49c9af2b42882050378960c6ff114335753c8586605df87943",72336],["b73f57b714246a9e42b041691f5f6ed0feadb12c371e247324fcc8b6fadd60c2",73518],["b8d1bb516f688aa69a1bbb6d0a44c972580f909c1e2ef83f0ed85e990f5c17c9",129900],["91ab849121c8b05baefcd8010758f71c3f61fe942d2612a72dc9cd045c786cd2",63600],["61d173c1f948949711711e5b275943898308f93de699d0b701b9e52f35a95d0f",67596],["84ae128a7549c0d565780d8337eb88c62b975b8ea20cc1fd9af108ed01025c7c",83498],["287082a1487020771c7d385d68dc23f0791ec429ad2c1685893d08c659721bc5",89250],["a6d2368d871488c7155a38147dcd4281b82d54adbcece8ca4c3885b0ec68677f",71712],["84e78e3712a5822f1dbcd493373f9c11d7930fed6076708a9e7fba19eb7a1351",71768],["5b0e133c8ec194533e58b950809c0366e1179c50e87d6658078c291b0fae1dcc",77378],["50717cd5c35eab321d8521b0f4eb847c6fb752dcc1144a65f62e460d866994f8",47632],["f64a56a451c56cf9c3c91e29c2f5d03689a1a100cf6bc069460d7963b0d4be24",71208],["89b2ce940cf928e575044e77c10b1ddd8f542d0a564113c0420677203656192d",73992],["26aceb83dad187f3888c3b58797c8950c86a7fa89f4cfe76607a6e0e5ffaeee4",162522],["56398a2cba47ec4e6058aa7d87c8675f503a87a536a396b7db13547ed7d273c0",55162],["00fcb2d339e9e949ebec09050a98889235cd5f70deca9eaed87c69aa9a39294c",62120],["5cccd7f8ce929b744b061c018d52f6e77910602242b21a5a8d098edd29e69fc9",60730],["4405d8555c0c3d3f606c119cdef939519970243995ca40b482e62092ebd21e93",28796],["85445bab8966d47c1cc60391c73a1670110ada6c3cd6106028deea7f244f25e5",42182],["cd6ec9bd27c8cb3c3562abfaa998c089c884c060cd93a7f2c7847666b2089c25",40306],["f6086a075d0761bfeccb30bd71c9eba7f6edd06ed7bb58917137a3676c97f9c2",53424],["8a1ca319637994bb4660cc60afd9ed1c1457e883ee9359a9d33af4c42739bbc2",48466],["19af2687f54379386c0ad2503167945a8edb4b7e6899a0fa981e4a2861f898e9",54762],["48d19ccfb791935295a400c017fc6c156df0333c66b1a15617a04066034c9497",55294],["a72d6ed6bda462c90f99829ee4fca5c783e45225ba53f9f2348345d99f94fcc2",56284],["c8e1b377487ad3f9beb58be6f13504590419e3aa4808b29e2603f954ea733123",49994],["972e4ad3bfa8740ba17e69e9b8ddf49bd5b28cfbc2c175a52627dcd3173713eb",48274],["aeff80dac99c46602d0db6c0e50ec6934fb6ce67690d0e6e93f2ed2bf766206f",55426],["0ca07fb35fc5427c9bebbf6ad5801c26c170f47b5a2d2dcd78ecceb00ee90df4",67908],["01dde760d7dd33ab3e018bd915dc447ddcc04c3891aaeca4575b4dd3aba23a44",67096],["8549ab065e31a860edcc8bb2aedaa071b0eb6c29ec991e7518205f36ed9f1963",67206],["ce5da9edbb007ff54eda00a92022a97bf41009710a92b84d23489d4dd5dd2e02",72870],["671d4e9cee6f8a09202cccd31c0fdedabfcf5477fb281ebf68ad3e4706b671b7",74336],["f6790264ad5bacecde340740962448107f7381b41e7b5344e4395d6bc679bbb1",51998],["be13686c409a063ac200b103a4c132771f0edced1cf548796f1c1a23034b4586",66412],["09c9af8f16a7fa7b736007f70634739b6eeff47eb68cfd59a7b04f00b1144a0d",111864],["8528ec4b327083f246ed4ab35e853d192f64857581799e1f3ea377a26b76317f",29236],["18481f73ec07827d34160772419d28033deab16c396cb920995526aaf400f915",59008],["8b26fc71df6790bfd93183eea9102e7c8a43152777d3c2bd1ea1d146e14570de",59516],["1fe0f1762e24c0ceda712113afe1b154b03888b2dadcd255accd815b18c6af88",41430],["65e06625b085aa3fde52a905d910a1bed003acab64ec5b49575914887ef8cb2d",10310],["a60bb03cadfcfa9a71c91abdf9b783e42018ccdf3236bbcb90e6684db5f9b0eb",55846],["4c5ca0c0c1cf68994145a3eab675ebcddff66bc11c3111aa98416152781f7615",41502],["30b26963e6be5b8260bfcef1a9b92235b2c963be8deb70fe8fd1ec2b890c80eb",44960],["e0398928b9fa2aba51f783403c380d6a39c78ce65201b43624109768bb645ac2",59474],["1b1b7669f001d85ca79f03d3b07df90c31abc6334891618c43dff54d9fa7730d",50566],["84e4acf4d24ea61b2060c7140a5dd4c799a332d17b048ddeec54f5849efa1d0e",48570],["6e56be91461fe8ba2d8f7ed1bd05896fc1c8628e4b36dca9de13ffc4b1b2a5bc",48652],["a135d85f08e1099138aa0e3406be95da52ebb83e1b1a51cb099900610264e634",57328],["5277c3581bb35daf67210e91755197f551d42899fed27ce3f49a49217b719f8c",49284],["2e811e96fde8064b48c7b4ecbf453d175e81cd2373370f8349943ec88b4f7c19",53006],["24e3161e27e67f20adbb54ef885ea452a57991ff1f38e4991c64e055133fd90f",48004],["4f94a346147024be70b32bd2649a617a19083cd8cb527d5ead7224c3843e3819",51912],["4ca643b56fc9404b957bbc17be1c636bea87bc410d5b7e06c46b8dd1f13b71d2",55172],["128474476c9bbcc12b50d2786aac7db283255f3f7b79232dc0c97b8dae7483ee",58324],["3e882c21d70ace2e81a576f19d17a45ee46ab9a37c090efd1f94660326c9f695",53116],["9d937638049c258566102483f5bcdcbdf62ad7442d86820c51cdf94f439750f6",43716],["9655ad4b97cf6b2d811d4e2fadc792e964db2b71857ef066dc09e9769a8f4fca",42544],["856d0b9808b05646402a6b2d8be23eb0616df5695293080e6e2547f334be1093",50166],["7ef94a289fdd3030a0f718dec97f1674b0bb86c2ee7e3f69f4579d910e3c4aaf",61526],["706e0857f832d604b13f7738361755fae8ed1daacb39f4306b2f0e93eda7b9b6",68334],["783d340ce6e2005aade5093690deaa98a61d17a4cdab94458b8f0289d179509d",55842],["d21968f4fc8bdf5e401016e1a6c0a196cb16008a5e132bd2a8b181f870632fdb",38636],["a3bba9f3e09df7628699b61bf13fd07558e6093c600ba58477ce3295bf7c974b",31666],["98efd86fc3b9c272c0de94741db43d003082452fe86bf87090270dbff5e94848",60184],["d6d46c622b31c8c645fd924d73e07667c446eca79b75970d9fe634989f6382f5",71774],["e6763a79598351e377abaf835fd9dc356338990bc1ad636e5bc69f9209f00218",75580],["d68df844a312dcca05076327bf41db081120b55c3c9cfb78e34b1d8ad9f07e57",32508],["4d9aa98c8731d74bc18955451d778803ba831337bb03089b133756661786abe1",60854],["f70353ba4a63a7fd6acf4ac1f8f148115b8c1265bd2ed29433c1da70d6bff2f2",66116],["3fa078473c677be09a3b29100389b9cc6aa83996e6b0202484fb933aec093580",60186],["fb3ba122790f29e41eef4392d339339bbc497c0860064d25fdb28abf3826e489",57848],["caa240c42f64cb95ff18cb2d1a389d1848f89e7a6714166818fb433a04169734",112982],["d273c0672d4491d029ed82feef5ba741b1e7e9b1f875518ee2aac0b5db8028d3",58478],["efb91ef99a617835678eafd5045c036709e05fb6f37ad0755447bd00ff8e4688",63026],["3e15298e64bcb122ff9f0352d4b154439f3909853950a457ddf4f4195e9adc61",57680],["41bcde7eb7109ecfe0b7ddff5789d364ea5632eeccf4397dfc2447cfb87975a0",60692],["157ebacddd6271a7279ef1f6c1658cced0af0d2a411137b2c0da737a7b4598f1",64358],["02b9393be63d12a7387541d50cd44401b2fe13cd5e1383d45ee95fe941c42496",63364],["9276d60b2e5f5eb3379b24b7ee87de2f494109e3a39069906aaef458b5984c62",63320],["84d2728a46ee214a1b79e1c8cf20707a4593502425202706411ab3b563b24751",62398],["e961cee62b68f7b053031bcc377ecb18294616d5f117c12109420a21596b46c7",61392],["97690fc8b55d76dd7c5aaf92ea711d6d10adf26a65698537cd250ee52a6344cc",10054],["2ed608b1f3fe5f03441fedb510752e44f81e0374c9f631d572c6b62dc86915fe",54176],["7b893089b364e9068f39a6be3e43e4bef8ce7b8e60971e470dcb5da4f388f68b",162464],["671a6ba32a964259694a8f390092520f6201b93463e41a809859e61c82e76302",44370],["d6561c1dfc892618627278e4f6005df173163c269c115eb2d5bc169936c539b6",52210],["32a8b8eec123db41d06b855c17e5ce7db0ef389c00c446cd1bc0d33ab62d801d",124822],["36675880b46efb5a77de3f47a2a4218ab0cc0cd9c1d6582b1ab2c3dbcc57a3c8",63352],["0d1cc227cd5368b0342e71dfd1203a8c663d5bc949ea238c35ef608b4802adc6",82578],["9c31d622404269039d00d9ed23e0b3fd832b0ab15a1f82b2fd9297c5996c940c",80016],["8fc78fe66a91d42c9901d8af4f0035de5d06349e7478562120320a4e99703a5f",62006],["bd38616f198926ac1af83725a11fbb26fd30f52bb9acf616c5ead2eb9df7ebf7",61636],["b7e9b7e69a0308260258db69d0390677be6002637afa9b92d165106c6e471d79",77834],["bd3e91a048655c9df4ae185b5113a2838be9a4932fc6c837c587987ae9e11467",134428],["19b5bf0a4181d8bda18c9ba6e2342694638d67b1b7b98912d7e3adcbce19ce2e",84746],["85643f467d1aea7e8a3b7aee3ebc1ade84146fe302dd573ff4c68c8f41d12d54",58040],["c1362d006ef781f9394a812c0578fc397e4991d6295857ddd6e041a5f3c9aecb",55918],["72049c68d6f2313fde45f7f570e317a378fdb6877595f9d193565445268db5d8",50944],["da774b7e85a630d21a75f391ef877bedeedbb13fbbdd6877b52f7fd8080dc066",48106],["8fab621279016649802f50116f0c936cef6a8fc230a30ea6e2aadc729b9c08dd",58136],["7ccde345079f826419817c64f028da5f62ceaf11b3dd7db70a3c95b5ee7cdb2e",59594],["2bdcb65455101f4f721a71659f0d425b10a716d999d0bd6c285f3a1abd6e1176",70684],["a5ad4cff1c195268aaded5498b6e56cee521774a88f9075af97cac4e7a2d2567",53366],["75016533d82053aad03faa44f6bb7713e52656f98fb2f5290910f6eb999ecf4d",62342],["67806cccb6504572508bc670badba74256f05c2e2b54bda9dfe79c13d0a986f0",48504],["dc91841f720698b10f49926d9e629a44979d5e78132d58257799288f903ee683",67994],["57b0d00b23d88792b010ca56b5447dcf7a45122b1841b6746728874916887e33",58960],["6c8e8f44636277682690d82122805668f0168df4170b8c31ce471ea3e9c7feb6",58788],["26374c6d538e795248788b48086411cd22d5d0e226fe446de630f4216298485c",53324],["afdeff2aedeccbb70d6eb28c60ad7699119d8107e20d90cd85abdd1cdbc4407a",10336],["f90585eaec90d100fedeb2e282a0a2b2e10377107c34338d043ba5d39919c443",55224],["598a5306f7ad97eb17f2aa8b4c1e6ab51fc4433711aff5f8b3a7eccb7b5d01c7",75102],["4dc49517527fd26e60d3c21400e687435fafc48eda61a1aa56f669a4f082facc",58156],["f2a39ea8c5ecb975edbb7ab514b8312be710e40141ea9dc5f53301f9abb002d4",77594],["4b1d07d72b5c818455c528f60a216ea42fcdc89596bb07d7a93bd9cacadb3bfd",57800],["c59a26292276ea80e4f9a42def35a37154c33adc96f204939a8c6ea0aacb4452",65944],["7601a3e87a7a4ee1690bd5f748b0747b44dfbf678675c00190e9879e691640c2",63692],["e85ac5c9870e9124e44b1634e103959c47a95d9cd896d1bacb6a077216017c3f",90758],["3cbb7f926969035d86ac1b6ae3cd3c957b789ff891e5aea5d6b27b19553b1e77",70250],["b6e13cee94b0c1169157733d981630045772a7bea8323fd6298353c0583ba621",19046],["9830508c39f92ac66a1f74c14e830a4ce11c4ae827c528648f202a87934213c6",60220],["fc12b7b9182d0c7231770c037de6d810282a4f26ad14bfd02f8def736f78c446",80848],["f1a3e84a21478a472a0f41c4c7a96478d6087a17925421a54317e0873483cf13",70118],["d74ecf148268008303a84aded977dbc0ee887f2140db0d83c2b92c632cdbd653",51922],["80a7587a3591f2106d43e6d75f55b4875aefcc78c7b437f3809f8e46745f0278",69642],["4529a9aee7bea7e9a638cad13e0e9d24e47ef4d5aeb48d4ea594058ea19e4dc6",68320],["76912f41bfaae19f0600d0195e9f429d7f66f9ba69e443c7b29a98424a811f0c",69688],["9ae2d22d466a86a1db54a156ca2118bfec853528a0675764eefc08ef7319ffd0",80062],["b14b31bde7a4a58984f0ce00b8bcc677220bbcb4f9b52d321a848049794700b9",72554],["26470ffa5c1778ef816416ee827956bc0f72e4593749e444e3664f49f2945900",56642],["e284bfbaf5760faa028a8aa86426d12742ce9a0083775f27b0995e67c8c0598f",64888],["1ffcfab4c360e45f3d8f354b3f32c871075acac1ec89d7b719ca6bfece5cf7ff",72764],["b5af57d2bc523007e19dc903f36aa1e718567730c7d879cbf834c79000422ef2",78440],["1b339eedc28223c0ef20330355d237b5d39ba1d3d75917341eb4b682b9caa1a6",73004],["0e2e8cebdf068b00d4687b73a41b9ac79311919206a3db9114eea0798c8aaf19",74484],["0753011d6823061f6b700eb8e73aea1d76826404bf8dadcdcdd70e44560ff21b",66332],["fdd78ec37b5a079143a177c42a0671732ff295802a2d1dc7ba1705fac7d01c08",72710],["c32e24661e6793b576c63766f28b0651f4fa58c6f17a40626df286f91849dea2",75188],["46381b2b368c0223f2b97765d9d13a3d8ed8c47ec9db1a002e4f07462c7fb3f7",76678],["dc8cadd960f5f20b51442f6c36cbd69204633395e6ac47ebcac1091d8cfcf263",73912],["3b83fbb9cdbccbaeec6dd2d25ac0fa9bac5874f4ce2a84ca9676faf05361ff1a",72360],["ffcda355f1d1138e72c9965f0e2cf81e65de7e286cf3763b0aaa81874253176d",73756],["4bf4de0306dbe0ae48e59ba331fcc40f8c776dd5ad07d9ad92c465c820cb96b1",73850],["712c75fb2f7c23a7def54cd88dc3b70119dcd57017c9a4cb23afcd5df126055e",71154],["5beccddbd1c9e2ce1d0de20d8723de7a353241de10b4d627c5995a04c9cd4319",27050],["6f5536deb5287dee594650de9f624ac0db77c72c8fc755b38fd0750fee69dc8a",58778],["404ec89e6d42fd55434731784481c9aed2832569102224bb250a649efaa56ace",60904],["1e2599ea331f1b30cd7b47ce50e90ca4247ed81bdc6ec429a7098dcf4bb838ef",65848],["905b6d978ef3fde5919f4f64a220f10232fd7ebb2cc30132e27a86d0300ee22d",63584],["b94b9fc85cb844d7c61832b43d43286a9ea8347346f536f923c26bb467a5c99e",58288],["36a7598c0b2540828dc0cf94d014333ef5a211f8f91584d2c9c0698bb653c94d",64478],["a7fc8651d22b831318e21b85a1aa4db9e90a00673e1d2729fc9e66de126de14e",66674],["0120272fc2aa4dee69b31346243845d3922ed0626c15810245dafaa6743ded0c",67618],["340d5bab23509574600778a9e115157b53a035c07fbbb4ef8a1aedccb9afc4f2",71886],["6d5352ac2d3347dfb5764cb549d7ed690e265b1c887c9ca27c36a69727294af9",67070],["4d003af0af7c8fcce03c038df4f4a578196a0776fcee92c497458e71a68a81e6",67204],["e13778eefc85524cdeccdce1981ee493c6c101e21da42281a15d0aa3b74c4972",69018],["af5e3e0e7d6792feae5cff3c381112be150b521fe9b2400207c715716b9f77f0",58074],["c9fd83365eef4421a134664453eea52d5f2f2bad2276930c769f0be04be3f626",64026],["7b8b9dae795665f7bbba711adee9534e974006ae6b48319a9bc9d7db78a862f4",67322],["ddad90ce392e4a2a07b9a681d631693bf89813161ffbca1cbdd0f006be51a786",69996],["3f5a5ce5068abf9bbc1c35b6b7e4d61bbf6302157b0c0fef5802d96ffc2cb3de",67168],["b11fc64e23309f7b4194781d16f2d7f50a60c621f676c10d0fe1fee310ff7ea3",66190],["d621958e0a94d1e3feb20f0c5d2d2f2ce87299794dcafaa896a3c93d73171982",65592],["e4ad8e6ad80af5ab0b169dfc878d454102c9d1948000032e34b21fa0302a7088",67206],["084c7aab71d4b268f37e9f1a613319313f84a07f4654e5b659d1706f2346f200",60496],["fb07ac61352370f10840e834cd24bf7bb06ec6dc4938999f02e1fc50d9ca155b",51606],["ec7129601ef754ea44e217db11e26ff5cc15531fec5c6d11b10bbdab14127f9c",67662],["cc37a8405e0a94d12a2ebe6712246ae773886757d818ba2df93ed7cb2ca70dcc",62020],["705bb5d72b48eeadbfc49ce65d6255fe0031953ca0d79c9f42eda1cd962cc8a0",87032],["06b366adf79ea4324bbf4b2ab7a0b7a2ac44c22354de74fd0a4eed4da1526f88",53690],["f6fde4f872652b3f9805dc8631ab5610c30175884149bd2a2ef9c93ef2b7205b",27292],["ddebdac8892953f4e41e62532e68faeb2ac8869a532b3606f2dd27634fc2b122",59586],["af5a69e90f56c0c115fcb77b24535e67b7ceda13d1f59893779a04f215b16594",68956],["92ddf8605db043675a0cdc9707fad7d16611654d9c1297fa8fe6c6dca60ccc84",90408],["271dfd555ce4dd8f8e13f6bd7a58826f700683ba62a5fd479c0d90388718d78c",74274],["0806e2adf44ebab58d3157e85653c255e553ae955ecc22b58168f9633733e2f1",57910],["e8b7ce0382a4003f40a20a69c85271319864d99c5c9afa3ddab204ce8f4ef0f4",70600],["80c0816cc55d8daf06c81fb67cfde4fd145303c05cd10dc2c0ddb7d3c5d38fff",70770],["8d146c68adb0286a666795ec3298ce455b33a086249c9257579368f41d7f904b",74806],["42439ab382a04c37f41f3103aef6e911022aae5c802e4f95fc6e547d4e4faf19",54534],["f0c6154f8adedd950a7c96009d890994e13922af7ca1a9b8d08cbccab95a85e7",72910],["fdf00d90db39cc8002af9566733d31a017dc03e0f94b33f05e79ef60ca2804ae",75964],["d0ae753cd79c7c5b2cba9edcff48fc90772c8687f86124c9d8dd7529452c75a9",67552],["4adc58483e1f46c969b062b19cb1718ee9acf64cd054049de049e76ab54004dc",68414],["6225b9df8c3921a34027ccfeb03f3c8bf3eed661ce79e08933483d75d666b160",77336],["5985c258a5abb3657f8b82c4b677f5f12605ce74d24c490479abeb74e14a06fa",64122],["2374ee8cb7fa2db1d32de52e9f098b0f88596157504565d3bdc0b2bd47335f3c",67554],["62a0864476b3ae5378fb7cc2773526d9f64e3c5631fc026a4de91dfc5b7af62a",77440],["281c7abeb2452d73f2b7ea9d4f11812589786f8b11e6596145b2c79cccd9e5c2",72758],["2a8f328bc1dd90b76536785a54f92983fed6b0c920ae124511b6c5171352bf2d",67142],["6a99aae9179f47ba49d987a85801251cf5f0e42f53b4b4e33f6ccf3c91035014",72572],["01ff5fbd36ed83b513232fc92733e21b204c8c8ed9416782e2d2d9f1e6606007",137634],["286c74690e7c8c33afa8e9372e8787cdcd41af3364105dea6ea6edca77675d40",100090],["519230fd044b5910e791e0cc6ad127f964cf51dc7c2da16c49d5a675fc1cba6d",72160],["aad40ee8411e98871291dc8d5eab0fd6c299e0e7582aac7e6eef0048aba024f9",71486],["d3beb3a0348221f355ee1f0257714c0a43ba6e77222c36dccc18f15cc68d7a0e",74122],["9957fa1a906ec8e9f36f7418877f4abcde117e4d0e391c9ba1ec26304bf101f0",72924],["efcaa6d7b705784c80bd0033993e8e5609e464c87a3af8828debab083396ddae",74362],["d7ccfab7bd7655536727b369128b0ed01ed0568039e038057e22e38f4b632d3f",73290],["8fcb65e6a13a9b601106223ff46bc6b211a1635dfc78aa6e6d9a8b96b6a2ec8c",53056],["188e48171abaff63932cf41971bf4b2ccb9a07c802a7916354db035480610e62",31684],["8cb092521af36fe27154ded1ed3a12d2cbe9106f92e31adbb4ba0fe7491b7f9b",33674],["6d1cbc61e36b9a8d0af9a52b5b8f90bb17dc635379bfbeab2c7dd3f42ab21aae",11202],["db537fbd99d8fcd86129e718cd9c939cba909bad6404ef7b0f4d70b653251c25",63974],["a02849a2ff4972763b21338815629223c8ceecc9e599a9a48f4f6871e157e624",120064],["79b48cf3b05b74a00784d5e5646c7ff005ff69d43c79f87129eed315cadf26c6",71802],["6504f33c646b1162f27d35823279c607bef2458492582c2685864cccea5b1ee9",72800],["29087df8101ed4b57e492d71eebe55f78635addf05c630f334cfef4ce08a4a63",69474],["f958a5d1f8fa014e3aff910acfbe4c63abc47a9248234ae753c69b03b1d2c663",66578],["bee08534b5e305a989e48c8657d14bc36d9530e0646526f540319372fb5e37e1",76242],["e92412f5a28e640f93430db4f56c0cd1b0d232cb465dacfeeda67498e07e80e2",71266],["94a6a2d19d6d6ac17df821f0056e01eefde4bce99c69b217abe60a74c07b2a13",72416],["5d31735d0b8cee44db912cc8072231bbc2fb3ebb7046089660abdd061cbfe805",74332],["f0a5b2ba44b3600713ac336e2ece9e2433d25fda18e1f96913561d6d0bd52553",70338],["b7c847dafdbcaf0f7918172b8d251023f7138965db739a8ec6ffd5182b540b82",72010],["123dbca792a3b84a9586f4c6e752c7dd126ae7ba43bfc08cf647581947ade874",77456],["ed162b99b742cedb9beb1658e10d805291fe5153ed5b81fa5d57b0d3577f8a92",69564],["40e51bf87057638ed143a69017a399a82539c8c661f4aa6fdffd11efc81ce6e9",76804],["7bca2b2f33a02db512f0e5020aaba856e97b2edf5a70cd2ce37c7c028b978dda",71716],["54cb2f8286b200a56a678e822d31f2f9c66563100d99a848803b6436d5b926f8",72894],["049bd80e327aa72156c717b7a637211e7bacd886fa8299c4859cc2c613659ff9",76136],["a91b11f4fa75c777bd62389af066660a7037c7545aded731dcb5844a8426f9d8",70254],["9392e52920e02bdaa826a511a803f481cba2da4d3633eba6874c06f971a39a12",73838],["c29794c2cb7b526d414594590de702f70ab2eef523df38b0acfeb27385107664",82574],["b71adb4b32a5a021cb6e1a39268182cc7b1a63c647a438e6d53c0606657ab7ad",33214],["70b4938475de811304cc725d21fc286c1fe0ee6c4544146267afd5536728f0c4",61464],["ffa2ad78a2585107aad26b8ea4e6af0199006ed0b9a58418c967c93d0c0fe928",67914],["dd184cda328c96bdf2e435c1f41671a456bec41c40135ee7da76bb378736884b",50080],["caa9b723b79f0fad43d8c5d9606689290c17fd6b0cedfbe3cb7947e4bdf1530b",65848],["bfba1b78c736bcacfbe50fbd85582b2c2c9858f00de35ea28f4cd4d35a71bbce",63928],["5397b459390ce8e4e3a02f2322becb3f3022a50bec6796f717a512f2547c4389",64518],["0305d3fdb8fca15bbbd9a22bf61b2cdbebd5b81d832ac93495284069c1516c1c",65640],["9ee8c5c709d44e3db7f3c158f6439e42935760210be7a4c435075f9224e5ab1a",67924],["579f3f95495b7009918b8dd581c24adeef9195eeeb7896a66525526335a3b608",90782],["44b5c19ec9508ef9c47894548211c7f1a0b5e116eca61f76cf195224c09c16a6",69442],["bc261a03baa802b30e6611826483eb19b63dfb8f0d68bface3ee0ba337ca5855",55414],["fecdea50ca7a918ef6a456d0b09f5ea74effca32e8b5d7df89bc04933faadb95",65528],["91453c2b0e2ee98933c36e74f73c7dc1ea5cf477569ad83c5fe740deb730aa83",71614],["1d5d3a56dbe456d1e9ed6dd418a4cad8211cc724fb3f46f2b66ab22e89e18f38",54354],["f04fbb7f68ac549fb9a8ca6eb5f32c805cd0d829da1474040ec2bb4b34f2e228",35280],["891fda99822177da295a94a57d13c6c9a28897c8e0f6a8c9bacfdaec26c7924e",60762],["a73620666264f297e8caf21d3a207db764d1acbd05f83483874fdbe20b908257",71416],["727a0675483a3006b525a568e2075ba4dce00e309d2d3bb8131f108a2cadbff3",65816],["b5a2cabca96b1abf4030d224ce81ef846c9ef6b348ac1641fa961d01d0c42b92",64200],["4b87491684301543dbd2b90fe969e9769e54d2a14a94bf7521649d84f40474e1",55724],["9bac7ceb42a96722fedc74546e0fe600a4e95795b4bced78019281f2295ac6f6",62978],["5eb0dc5eb03454a80102f3ba033ea851c45f17052699526e56acc61ac1f6e842",59530],["7b68b6c67601545f0dfd22ce997e484108f6c1d1341497037ade129142d994f2",50486],["ccd4c8143333100bd39e4a3e0ba3b094614210ca23c5908fc5c955a5035b6a0f",51676],["b8e68a184f72fff96414984a1d849bf2656b50514f09929d4191dc2250a1ef1a",37700],["d900435924abc696c4b55045822484614c3bc95dff0f97d608a90a9c1697492d",47938],["0d6ff0d3293472bcffc54be4568d461fd71d5dc7e27b4eb288c30747a500dd46",61706],["23884cb37989aa32c1e00a7a1c6d935e9130e24d6899b1fbb6f95a1cdbb143ec",65676],["8381f36c718ad42b71a893d779ee7529b96834c956d46cd8cb096d709929bf59",51808],["7ed5263de17d31a3af5eeafdc7cc6ab894c87048642ae2d0ce5424af17e6fc4b",65668],["cc27d97f9483d9fdb951912f7561ec3c472f947f4ba02d5af036819e86149858",64798],["b97e23ec76f93717de17bd3b207b13f0659c89286675ac2907d04222c05dec3f",54500],["9a42fd6bfd06c78bd1f82570a9294d13a6d4b510d0b964b20ca106f7fe4971a1",52500],["21e2795337b58b8cfdd6a04abb1996822988e97e5f5af33d12fac926482f53fc",61118],["738b52c5301490935af6301a880b25992127e24f56cbcf939b53100b1c64f54d",62122],["5f77941559d010f4bc304813aef785734eb14d2ea5468528b88973200399b777",65004],["2000699e89e279faccf2ee0301c06398c249978e6757f8e0595f124c36a31ef1",58356],["98e6cb6c89b6811240c2ea8b14ac6433e5111156508476b97ea1c1303881a3c5",63036],["55025d08bb16fed001950e8c18e036d72987d728dfaa02d575e307b2f2b5e80b",61400],["f45f8d15275daf13f846b50b178fe67127fd48d6121ef0a6e0b5fa84f8e74255",22846],["9453778bccde950ad7139e8dcf82e159adfdda000168ed1aa937e867b61ec2c0",47278],["839b7536838ef20d9353c82edf3684390cf24cc20509ca4bce6173f68aeb4171",89602],["42c79e5edfa96003fff23084bbc6836936536a354976c0e02a288d5ea5380394",59118],["b4cf941165d9432d3b74c2f3102127ae7b8395b65aa5dafa432a0c96de3532f6",53356],["674990f62a968de8a3673c756b036d7a2603eaf614570bb5960c96383996b7e7",58568],["0d308c3a4c82512ec7158e885c1d3f5d31c6819d457e051fd3b02672d3d3ddf5",59476],["3047e7d80048f1ed6f20563abbe31048659943fc1e4f2d2f5fda43070e0fae47",65676],["0908fe064774471150ad1ccd3ee80072daf7413e703ed8e9c265a672f9e7bebe",57046],["ece9ab187d1d238252aafea6fd6734215bc429fabed345b9dff4ac65ff3c3782",52810],["8828a9c3bbf7120a21762190509cd28534fca2de3a207f170547089ed075d2d4",51592],["1c02d23d43b78470e1c0891980b627a605e47c69e72ccde3baac5302b8737c86",60618],["59af3fd8ad2e018de2af644e8cbece383962ac25871de3a972876ccf23a55589",59658],["17a8a728c3a8f70099df4d004ff036d61fb4006ccf3a7aff9f7862bedbb832a4",52898],["cc2b0fc4895f5c0c9d5458497b2cd92d0e22893009fe52518d860e45e6aab4eb",50442],["22bec4ebf067a9a9efaa2dda0c261e816cea837fd3e0800408370378abd0f1db",55920],["329ef03590e7c68cca9bda5e1f8f53205b93e691b2451d75ccc6c25a9003dfda",45772],["56d5783b47f4c6546a9a52d5f8a47389b276d049a728ab258d38d2421b5c7840",48910],["343db36489a23c109aba3ff7602c90af530c8888cfa366ad948443ca45c652f3",45700],["65a0555ae5095f6382dba57d1d1a0573ee1772cb5d6a50b1d6d602f194a53e44",55800],["4dce842f35bdc4e10e2d5339286318b15d41fce83fb37b93bf294d76c4e7acd3",58696],["c46f1ee372bfe3aefb279d0e23226f9298b8a9d41c81c36b89aac4d68d6d5716",54470],["d93ca9c23993ab6b0cbc0f41fba3ae0a52a3d8426fdcf7a8cf6532f32868f0d3",58612],["09c4da8aaa23247e4fbc119891c2602c876e988906a2e80c96d21be77a831608",57068],["dccda4c2c9e27e0f5923975c18e5136cfd2847c15ad5919bfab938ff9bd4062c",74830],["cfeb09a28017715ebf3137a19aea6c20e9cccd050483c0eb201b967953d8b8b9",63522],["d8971cb2ecd6dee768f05dca557a19902ad5b63ec68fd2143f29c7c45cf76c11",71958],["9b047f7a5ea04f5f5f183ee264c86c2c30710894e407600e6a5d8a657707d2ca",70842],["16c4fd754e5ee0ca2672df23e5f044588ebd17e5b5d537b22138f7ffb261a91d",77874],["8b3cb8ae073e568bbf7923ff02423f9cb223285fa0760fccb0654a0f78cbdfcf",44648],["aad7a21cc1fbe686c442e99fc8067d6182b30e6c591b8eef2d2db3f65191bac4",17376],["f8a802388368cd7e5b4df9db5cee7c7f36261ddd1b9417d5fbddb5780be7d3de",62506],["0c40dc0ce454b6bcb02d07784cf82c6beb12e3b4aab00df20abe2681bbd844c3",66630],["b811fad1f75b5bbe6ea21e771a168187677220f245e461885771622387ee0df3",63164],["36a61754a6c9e9ab78bdfee78b05ee113f560e7206e2842bb14f57694da0bbb1",50806],["578f4ab83b3bf7b95445a26c411c7d76062ed548d6b286d7044c4ad2a425995b",51390],["36aadb2d0cc6ca45bfff54b351b83e144496713adaa546583791d2b8b14f7ca4",50610],["f6aa3546931ae16003d06a4c17e901a62e5bc060c5f23683f64c08a53a975f8b",43740],["a461cb437c03d4cf1a26d0af5f32b8150267a32c612764124062e79d43a99eeb",71038],["ced5b4dc5931b26426078259034b70d56bcf998c368662bcc8eeb521ce7c5012",66270],["f02634d4dab4a4978bb730405a881b4c9fab79311b7eba4b9dbd6c5fdddd79c9",66620],["98cc2c6ba955f82e60e93da7aea730f466ae40acb0718d66e8914ad08a2f015b",68424],["8b0f0429aebd99c8d2dd634d7478df9f6bc4cfc079e82995b63b9050b2bbe739",67990],["15e9e985c07dc0533d43e7f6ace647e5b8cdc04b2b2d8ed366d2e2decfc28a1d",68396],["1dd1b9ec95f8a7b25d4f22512aa40b474c6249b953633a8919960ced9b277e4f",59308],["2741224e477f54fbeb974882cb6538f738d2eb6a3639bd2732b9fcbacc547ebe",67844],["27f2a0f153725def2be51f8b663298c6709274cceae1b56bcbc2b0c392e474f8",70222],["285e8c0462d897ee5aea31f1db41f24a6fcaf58a4d6f58e0e6aaf0f08baf5b59",76886],["1662fa613f3e087a7ee27872bd244234bfce86f98cba432d09b47fe878d22ca1",68788],["fd7e75d38ab39bc7683780ff69d5e11758f3fb70c97d28d9cf0cd56e84d348f6",51276],["ef17ae4e7e5247ce767924f0407e8a045412a3b13abb213c5a98fdfb189d609f",61334],["4cc652bd66e76a88d7796e65a162df970d81833cc063fe3a521ec5946767d897",97564],["0f3b97518abe76e274f501ae13b91a834c77b88a7fa912d42960df0cad7fc44f",37206],["278a17a3395082232949e5ff0bcfd5c463341bfc67e29dbc836150b76d7ea232",58640],["62c4e4a1ddd5c80107d2ea394bbe4282a661075b01ad706c2dbc193c5cb2b4f8",67138],["caa9e2755c5d37f8b99977bd6d8d4c00806b1d23f2ab60675b7f53bc3839ee25",72320],["87251d4a6820ec59d2ebdd5734291bd5d3db87140cd27e73bc73726aa2ba801e",68014],["ed49cfe7e364e60a9c0423216725259f15995a539e1ef1723f8ddb33dcd604f7",60248],["c9148017c3a04d56d9b059ae731704a206ea21a1a2d70bebfcd93b2954389378",69428],["c684e89c25d570173a164c4750aca2f0f8c7875f7b3205cc101a112de99f1529",62838],["dcaea4209936d10017b17efe3b99773137c20b064579f211e2ca655f667c111b",54752],["adebd8f5bcce6d1cf8c7a51c12e19759dc6c2c4c830629f602c61606a4dab221",44748],["7c507cd139a48a2776defaa06257b6e4cfd5ad9251dfc8848b562f6bf87b039b",66678],["144069e61d594ab4e4250a92f3ef79664bd0c419250d53c4f90d7c9fcfd006c0",70848],["1f3fc86084b841e4191d5270f6ea14850014558575d8f3dade4c3829990012c9",43354],["76f7136776e3d49f056588b220be5382dec552e0d6ce654b92db99bbc6e411ae",58212],["747dca5d548bf78bf761addeeab83423e8235d7530f8693abc83ebe48b258538",32252],["f1e4c0bd460a2cd1cdc8990cd9097690917396166b4b4862206947cf8ef7160d",41430],["27e82871566005f0fa08082b5bae73001df0e8c117cfecd297ab9c21f7905ff7",62906],["fde3f4f0bf57813267f56605adcdb5c23cea5f52a3b384dd98389200c20a270b",72288],["f68ed2f737019a0e041a9a2e40671d6b2ccb4754ccbff77dcfe25205a41f7bf5",43994],["3a8d273067ce2fb6cc411a98cb0b71e9b9704048af85a4d3466d04be3b1834b6",68494],["8ecd2c50bb7e940fbd36e969145530f0aa20507131d94d0e4a90202dfa05f21e",73724],["8d2a5598057be23dfde97bfad83df1de710955bde5f0eb00402e499d7013c014",63456],["b2aec52e9143116dfdb6450c780d7c734472601134233727ea29d6c0441b6653",61520],["0d598d950cb2976f3e9c0c4fba07f23224d14d8adf9cb439c318f99bba776e52",58354],["4e38475b111cb5f07528a280429a7a5a662e278462d98049f46b28409f0512e1",50108],["f3c2658bc87e0c8145e0ab5ee572e495976b55523eb97bab1479b64f79b26747",56810],["346cb4d02ddbbd25bede7c52ebbb9e7033fbf6094d2f12efe9f8c487a3d46127",47886],["be47b31fc3295d34ebc79b7b2b918695486476b81821acb516e8071b2f5403cd",49042],["46aeaa8c8630b62a37d1219fc748f6c5b107a64f4db7f5d432ac35f7625fb9da",44178],["627d8c52c75ae4984463e85a9a5951c714efbd92d9462e8899c6370a93fd5376",39348],["7f83f5aaeb1b03ad490d5d316850a360aec8bc5a186d9908931925914f68d92c",55172],["e11e161be403c872a0a246c039505e355508a547e880ae357497880e894a29ce",56920],["ce9dc46c8c308e007a71b50d67db1e724dd22693f64f6907453f84d1dd90260d",62944],["b974ef303667a10d426fc720aa274289210e46debe7fda4aa9940a3da13c42a8",43914],["0779157aee8f9b26856d376bf97d071f3050f0596a884a7c049531ca334fc4b9",75456],["0cd0ef40d9eba40f06bc6a299d42ae3ab34185fdf9bbe29d58568dec39fed477",73062],["d2b0bd121bbaa076806b09464e3dd6d97f0bd4439ad6b8309fdc605036ed1029",41442],["e63749433842ce526440b26bcc6f5f7064a859126a4c1e04ac027d69d4161c06",67474],["ef4e9cde5a68f7266def519f20e5dfca475e74250b650c3207d9767ca88fe5fa",28774],["60e85e2df6a4871526eb3d1928f3be8d5b5434cf8f06c133bd25b3e0df5fa7f7",57924],["bd067431a0ad47bdfd6dfb6f6af7bbd447e3a6b11a992ce18c48b7d294df03b9",75246],["fe5d73246e935184ecaa95f85b0c8ac231edebcde4952c9f0404cab6f4cc9232",51602],["0b63b735ec09d6ada8a2f275adc0d9656128e644d7fe593f27ab8a468641f15b",75592],["6ed62e6930e964e9c74473f9d95c0abce5e64aeb930a6b666b66ab676c77444a",71088],["284a8ac7bd829f62e46732f7bf6968187895320c99934b72f5c90877da8c9efe",21414],["5dbd0010ca4804f89fe19e43e4c831efca192c99812f03877d3aea9d73267582",68756],["1e2fb2890e7ab9e550eaa99e6ae14319c08b691e3cf85188065a2bed4a8a3f91",69670],["900a954bc664ced51e809c8115c18141663527adf50a9a93930d1c683ea5c44a",75062],["e4cd3eaca9756d40fb508438c672680984a40b032e4bd6250fe6391826aa066b",64572],["8d77d5a11d971bf990b23edc7ffdbd5b127713c731421e3ea8924cb2355cb590",73044],["2319a26cfbbb56e64fef10863be55f1faa6eedcfd2bbf66f3c05f9e700139401",49752],["64e2b4b1737040d8941b3956a7423ccbddcd3ba08372ebdc0aa2bcd545e0cbc7",36670],["970fb700db1af9a1fbed3acaf99283e9f5d17d30e07a3f079ad8e7d8aad01c96",58734],["696b28181a3119297b21112a5c391622b1ace309ba2d16cbb60ceb1c9e09f9cd",25384],["10c1bbe4de13a5e4106d01097d9b1a285230b1c92b90c634a9322246a60f597f",46352],["de9074d41d3eefe9802e0c5ad8d64fbe7136832ae0346573c0a35db6f4dc0d29",72956],["4b939fe71cee328b90d263d5752d1d2acbc8ecb40248464296777eed13f8431a",62532],["56ae7371b10b3dc8e0e10ff5450c84aa4aa0fb4451ab7af94b68e336d49f8808",20696],["240e2dbe22d3a0b76dd497809f694a3b54a4099e1012add4da0f5ac2bfb5a6f6",66482],["b7a6ef041c3775fb432a5f2c507ca2eb7f79d651a81caddebf66ec997f681436",64404],["13061ff3a36af30ab38a9d4518ab2b544ae3ae7c4db70b7c3c62f61e801f7dc9",68374],["1bbab3d23ca496352d0357793a1aeed7bcb496beb9125463ee1c9309cb38abad",71948],["e04465fc929674ffe04359c4dbe3593b6ea1cca6458efef9f2e32f543e1c2c70",73058],["a5eb774ec3ac6043a7329fd71efa2e9de14ad11ae2750da2753741f47d7919c5",69150],["611e81bf5ef419b60585b91c5b5beecab51087acc846bbafe4b7c47c6e8f3c83",63352],["2fbd79fd171e68ed911b5facb102e3fd534caec39c16bd407222be5c7ed0ac70",81526],["9cfd10188b6067d88edc827336c3559d63a9f979184f70c7148c568f16b8470c",31864],["5684cbd43090c2d96928664a5a8d0811010ce651655b5b01b9a59f74ea2002c8",59724],["50546f2434bee23447ff3347537b89157ec29a140f805d6651c5c858e271cf35",121432],["325a8c85a1e67dd5b1a693fe67214dc80540834d74e1b5ff1982823d183a2470",63800],["750fc40c1ae9eaead49dbb8c81d96cdec7c3e412e19103f7482e5c72992c4164",64064],["5c05a14be80c9164bc4ce25e54e6a568fbcc852c09343ce65a206905ef33911d",55060],["c74866b939329d81eb079c90a28422820de3e4ce7d80875a84448674f4d25330",62718],["a27899fc1e13d937d662131025e7fe4fbd166a4cc874948421b21bc3be7ddcb7",64174],["7c2708889cb362dc999575340cfbd635d526da683dc1723e9f16e4650ba61b89",58524],["154b362d16df1380e5a2f6673eb84bc752d3c914086756074761e1a18c6fa407",57096],["d78f0c040889eb7383295af6897f8848e46ef5b304c38ecf9a69875ed5d7abbb",55326],["7f114ce18f36d895706e5052b5d6654122f1cd4907de3158ec462476464c4ace",61894],["591e40ae33b0e3de7f76edce96dcd2b1a2e740bb29b45da48aa220ce9db4965f",68672],["66daab0bf3c4cbbf26312bb6c35d1809348fce9b423fed65664079da22530205",63670],["601488053998f226dca51089001f30811d22b0fee3d8bb92b5493cf9723e1655",65174],["39f3c7bfcef636064c25d365a559f95bdc18aa52d701838a34c45322e703a1de",64910],["70a2d60bf368be78b2efce2cefb0d4666070e4c7c996a2a2be4eacee9ed71de1",71434],["5ebb9c65f0d91ab2b6c46660767a38a711fc2b1e563e7a554612a0b074a857c9",56184],["bc5dd78a707821107866c25fed2deb64f35eb39317c965756ef48a1415eb518b",60964],["9b721f8829903690be98841443bc2108b1a8d7cc05befc2981b847fd0bb0f9a9",69524],["be65aa88caa3716f0d49caafdd781317890ec64abf3a87bfd2821410d2cfb9ee",74038],["d08e5df0f463892055b9a3ebf28ca0623310d7d05051e63f181f8dac408a5699",78968],["5b9b9b19b4182ee4dcacc14f11ddfb0b99f6110fbec9bcee8dbbcb230fd0167a",73934],["3e35c9b1aca4362e0307e1ee0b573a3368858f56b5c78fc2b111987d1b0b07a7",56112],["8118c78075749d1dc539d0a16b70b35c82058b130ca12fb5c346d9c6b75a0f72",65376],["f30418e4cb1d8a9c7921f88e5165a0e7c48d2e2f1afaaa273f9052f5c74cfb67",52832],["b9614aa93a661c5d477555dc5e870dfb5a522b6465371c9138a37c257b5cbef0",72504],["b4890f85f78c7101ac1ebe0034ffd4ed078d6862261ed049f1b340144806f362",75014],["9f0e8d9c9bac25dfdf9113ba4cddc2672aab190a9811f74ed5727d6342d60025",36740],["ce8a67e78855ebbc1ade62f7fa7b32ec5913fa8611773cdf32a5ba9ca6bf0619",68820],["825bdcc60831a59c2dac32af22d5319db4182bc910adf9b016e11de79f70326a",65246],["aee36d7a393aa43fe36f9434b565686f1391ade9ac57ee90723e1c2004459d76",66160],["f05118ada80d7b0f7aa7a555ea161c1e011104ff058096464105f876eb1378f4",60026],["583690dcd1a3df5f63e1fb4e310286f293548800615f2801e96aac35b12c29af",59936],["4da933d307fb2fcdf8c3c6cbf91d053a5a16e015f0b7e86f7bad6532305415f3",76032],["d399b8b6f8859cebf07dbdf752552c14341fbd3448e0218682f69f3d88aca50b",71874],["e97b1f493f6be1f0ae327e778a8f8b9024c0aecf402a814d8eea602e5e21fa3c",73432],["d3812dcf1e6b503e5b99e15a338b79e4f836f6e5f0ef6f52bb471cd724b3a3c1",20632],["b957bf1477ffc58a056bf8e330ae7669982b8807f83cfe176ec2622747841f30",50784],["3fbf2e543bc6f9ee0203436c048a8f93a92c14f817da59187612430cc51185b5",40066],["072fb9d0b575d195dad2db95497a5e46214573294fe8df5f248096efb6a56b23",65970],["d0a7ca01ac3d6549e0ddf704b3585a51e882fdd5d272f35230ef4ce0ea7da0eb",41396],["6baa726b57cf439ccce359be4d251037c8b9679e481a901302a5bf1d95c9c4a6",66966],["fa3eb2c6fa2a28bc8f0f05976cb5549480f660d4823bde71e8e8d7ec2765bd18",62916],["22f27bd7d2473b6a38e18d36f9dcc296156c3bc87ee4dce2196e2cbbb8f0da56",64754],["ef6c81cecf2d86ab263b9254ca0e83224354520dbfb1a1671be38ef535ee9bbd",21324],["4e470ed338b59f4e6cb7ac3aae8acb0029e69422f4726d84010b0007200f4cd2",51204],["06bd80ec3952745bbdaa21c49118e9fc6a57ff368d4f3be82a38c6dc3c8298b6",71940],["71255493a01882b9aea33f34c32d2e49c1efb114f4e5c1bf9b9fbe3302d84e5f",57398],["6f0d702bab8c89e41d9276bae6d634467446f768a4e311c73946d6285385515f",68750],["47036a40e606d5ef091b9387af7340a68e5c86b5564ec94b4b9d6774c72bb430",69076],["3f390ae90ef4027d96621e48892aad57a17961d46013bb84d31eba6046af612a",61982],["fe56b736c7ba1d6342b093afed90187b6679443369014e43b156a4f1e5bf4acb",67496],["0e112df157e33deb105f3d46af7f5507d282c0a0d40ee331c7d182a9823cafc0",60218],["76743d5b13087eed0801387165e660fa5c799ebff1cec2b8cb1089793767915b",38376],["f172bdba25c3888c7a6764333a2d80cc935729b6ddc4cc19014a91138eeaf6a4",53078],["4965e5081eb276dbd7761d05320055d2450fa5e0097e155f333e46fb632aaf65",78154],["8db58111f977460d907f16362b9eb68f6dca05535c6b980f05f38f1203bfaa15",73924],["339fb0f4e825c4dc60261d919812f135eca8166960f043be18953171fca8cb19",69930],["687717d298a0aa1608ae6b1a25f620647b5367804ba89bdbab57829f32329bec",69570],["3d1be61435442be0060c1b87e1d3f705a2a0966dca35030595432812edb64252",78510],["7bec330ebcfd7d069043497dc74d55533b1bbdbe313d79c596d1771f41cdb070",76180],["7a6876990c431ef1b53d5aca8e2c6eb03b221c38d50b91d79a3e0e8393534381",48032],["80895b814cd5f12675f2bee1f9f153439ea6b4ac1d4f873c055f476d597dc2fb",67014],["72692cc4a4f9b59b1f8fddb383f51fe93b272917a8036ad3f72de8d23b2a66c0",80826],["de7be18f96957a4424932eeb7622b0d63d1a340b5a0d6019148704b6bd3be7fb",75186],["9579a7588232fe1a4f73c890d0b22df3853608bb701a91126f32069a0d4c4e07",74570],["43af15434ed32d85e927dbfd356625c4e3eb97c53b422e519426e554099d9732",74712],["edad899ccb6a4aacfa71a96d6b0b628e82008e7c58bc175c656b3a428857b778",75934],["a065859294ba70a43bbab982b473ed5805459f0411c36bf5232e9d0d585aec98",74486],["86cd90d680edf76c0f3982fa419d428a854d8e89ee2afdeebc517ee0c0b615fb",77434],["c6e5208c17e359bdd152d27964d29e16dc506232f439f5afc460cdfcd528c163",71560],["9b4097b5da0947229204ec717cd798dd664ba38adec32703800f859b93237433",68634],["407349bf84a93aecef3cfac98b6817f46296ec72bb7b868f2001199e9f9859f1",64890],["a8f0c2e1e9b045aad01c550b7897b34c82126f3f894ba2cf408bbd7687f140d5",56240],["d87aa8f6282abbc729876ae95b97e9b5ef6a95d35569fd92ffd43dbad9e47f4f",74944],["0d8681f5fde6b357ace74b7097164852f8fe3d6fde527356d48fb9ea0368b400",78206],["b468c07b806ac13183013b9d25494ac613ae81269f0cb66f451d211a9b12895b",74084],["de8a406809a56232ab56a3f36a408a3d7d48660e8dc0abb586943ef422de6a1f",72762],["11930984f7fd6a78e3dc494dc6fd5e032abf96a4bab3e864d166e60f569718bc",104348],["b59886a78be3e0043315e292b811e5790d271efd3738d00ddad4706e7ddc2cac",67622],["76bd7c70930b6635c1592bfdd592f9cca3b482169e5bd68fee7e05c9fe7b1931",71494],["711698e07ceb304f7f201cb030b5e790d2e0a5bc6e98e5c5cfb13e70b59a1cf0",75252],["5114d3babb7c8f94515e02e539f408a11ea8e6f2424c46371b626b8959d4e5ee",39808],["c02f7b6b875617a47aabb4357fe435e2a9eb7627e23307bdbe511c362dc49f69",74550],["cd96726d63c7f402e4090fc9ee3b54bd534d257a98f9ffebabbc23bb0de50f7e",53896],["33ce44677cbd98b55f7900199c849f5f86d5b3bd76db392d14ca1c5dadeda5bd",64986],["6717dfa1baf2073e0e4093ac77da6a8b1df0ae453537468e3ba6bd7d80ea8af9",66678],["d9648ba15e27623e1f83170173d9e9ce8d38983e3a722e649b7dd22d30e124fd",66916],["d0e7d56e2edeb26913ac9d3d641564b45b7753758fcac0c1c946e9a8c09da6e2",69382],["6c9c1a943adc17803f4baae5b76d21d039f359613224f8684db3c7c38ae3cc50",71502],["faa01d68903ad356349d4643c51045da0c9648dbd1706b6a6b338a9cf440e3dd",67136],["7bedf8eb7c28381bc8becbd15d3714da7c4090dcd2910f4a06a17ca488338572",47208],["6bdd07d7ea9fbb69cc1f34284ffa2a4689753f33d9d9568afe286d201b31cc80",61958],["201597014bb77dd6b754a10461fb11f3403b282d5b188767d30754fc69e989b2",70296],["833cff0fec94e153f45b35d6f1eda4edc902fca73b65f7dab3ce314e9afb5779",74962],["2d37e6c9af6144c5de3ba13a36e28b735113196c4a37b0f70d9a1ec11c669340",76306],["de2fa6850fbdacc9be03b313eb046fa1acbe0bb0b86a82754fb8dce759577dc0",80104],["9f43e4058f52bff10935d29b4a111e5bfe895a2040e9a6c8ac13ada8b138fc44",47050],["a86aa1ea4aebc5d4178e89e99c0445aafafeac056a0d4f71bd9c79f49b2fda2c",49818],["05735f47c91370d112e84248a9d56b530c04f95fe3f10bd01dd1359741f1b493",39524],["f6635a410784bc3c707d6c27b8f5382523863923bb20c5938df3170fb756d7db",47706],["1c9643de3a48dc70ac89d2504d5029e1b0f817e101af9186962f1f2ec7eb34ea",57834],["281b5769002144f2f77aaa368fd057315a7529cda1b532cc3942bdc84763d33c",48648],["834de385c52f2096de946ae648725de34c0b5c5015b03059d069f77639f71bed",31346],["d871cfc0878ed643d8a27d5076dac219bd1fac3845d9665f38a3245c27279a8b",53224],["075090ff53ced1f6e754db1b1e4cfa12e776b5de223ad5508c1ba85122866674",50180],["b4461cc34dba8ec371fecf16b4039e89bf8d41f1804ff14bd7a054e4e6dd8f6c",36200],["b24459801d6587636efe33f14cccf8e2cdc7356d05c32beb09aaea0bf6e9d1b9",67174],["b531e25b00eb0565b4259a3ba9ff0b539bbf62887a7896b494704ac271bb4996",58994],["a65157de13c3a7b24f5d25dd48e111ad14af344f5dd36ff2e59a380745c21189",45612],["ce1cd798775730402bb3c0fc908022b6491480ac45ea0434803cf2f36ff58b77",35736],["da3cc9bbc78de8a42194af3484088912a9352f7ab99762481968423d6d5af408",52314],["648bb3645c5a6943834a4a60d1a05dc2e6b623f23c8cf3fd2c9df5b17cb0d334",73448],["9fa6ac82382addc1082cd04c98a3c19d52b70b2fd4bcf967c60e8a43cfce73a8",66942],["25a176b8042170ceeebc22cb8b7be88185f12624ef0ae197c5721b0a36eb29c8",78126],["4211eaedb51d9691df4b2e864a5f9e8b6f6245c437d63b3a7880d52c4d6aafd5",74756],["a98e877cdc6e5a4b3747fab89584460c5d6e7b7b329ae9f2b52cc87fd448f564",71534],["3ed88ecc500f6897b73f80b6752a78ba849d4a45f3037144d99376e3da6955ea",70276],["8362f36f2cb2c356c08d1b54f54ef96fac3e5f7bf15a61a4bc644ff2a55010b3",81586],["24bae286230234083f18169502d588f17e358b4abb64ec322e59e794fc267293",54032],["74fae3957c8d2e5e33b50963e40645fe2591eea3a196d889fa6b721611b95cea",69760],["1e09e6136fc7ce610ba36207b6ef8a2be21120a8870d64d8a7b98cee2b1af80a",69360],["823a285c6f88f3b3c4e8f235fc8d3b976ee7868cd08d9bcd4b6bf92838001cee",64792],["456dc32f9fe53118dc53bf2e75e86982a3bf3895a399b7802f1e1e45429c8f90",69594],["18d71f33f119348a7ba943db7c0e8d6c7046a98eab64f1eb4156eca03d8cc781",76458],["79d7f48a0d8adefa97356c5eaae52ee2fcb7754be7d8044afa7713bc470d3f38",69492],["435fcfb3a2a5a526dfb91c739c58280c9e0dea312559736f3fc63d661f0f05b4",64254],["56df7f1f92c1ca658341740c4911a8d4b8112e63b6ceb3d6cd857f42ce9aefc7",63696],["2b12d2913b948b982731a59b034b162e91b7372f2e1f16301359fafc7142200c",68604],["0b8c1a8adc85a9f2e2615deccc838e7c3e1427001f2c1d0c57145c6504a89e5c",71806],["88c458a255117295dd72cd3c6a80cc85f3ef91e132167a60bf49d5f49c9ae00f",70140],["739c9b9221e0c80d1366279e0d746df57ad490ca679af70d1ed5ed01ac47ca34",42520],["3ade9193298c34f9b0908d4f92578a6785fa5a9220363821c2fdb6457c00a9c0",50430],["52f408ed03eac794590eb329f6458a57152f96345a5b3146f53d7cf1178af311",43148],["ec89d94380e3303af35d81f5f0d38bcf0caed1a439e8e792cc3fe80149460619",52390],["52bd41289f690226d602d2ca2f3f5533d610bc0dc03c25f94921c221b366e611",61844],["3dc73497713847ac72248f6cc0c154e086a7f559efeb0f12217bdbe80394a90e",66058],["044c767c10c9f6d6e38bf17bbeeb7ab385c478194c9f62c5ce0c6e42a81c395f",70158],["e5513621b25594967aa5360409f4209ed29d74636b1af05d1f1e703b28e1d1e6",72362],["75c4c0eb15c409339456e4bfc6b9255bed35d4242c3e8c50e42f8f75a8287566",77068],["9d335141040f8b509acc1bfc5af39078256e12ae30f88884d171a7b23460b5c6",54204],["64e023406a232ea94cec35f7e8eab5180336e4716de163ebf00ce1d379983126",147628],["08c10ed1ec5a459af9f1817217a20a2fbe5b1d2974b56d2b93d3f32757e7da35",76942],["085161f5d3b40f680a1db2b649d9205c2abdbd06a1fb25e803354629b0469353",73614],["893c61978d2db12b324a1f0d4fe5fe423549fc6511ef502522c3dbd061c67bad",76290],["f7972dfe9c3f953e6b30c83c05a487e0440fa80f8a8ae00067d7e4d3fdfb2933",74214],["88bbeadd5d8b40e80a711b17c0ab281d32a64dacb6fe3ec1719905f6d349b855",74556],["9e2074b0b3ed28a8a996cce28e83d798d9b4097af0765c79ae285115e8a7f87e",66706],["cd8b3c3cc68d1e630c89c908ed77caa43b547058fec4d18091e6f493dc9437ad",77600],["f5319e29c57a8d303780c76dd555c54eb819f78743fe0b38fef41a65c2465de9",69468],["5aa9df73d1dc71a64b95a38ffbb878f01046a45f257c682e7501d3686002e459",77728],["05a7c6e5683db89114330fb25ebaaeb18d6abe309051c77c500ccfa8632e3de4",77444],["3ef1e566d3b6aa7109d40580899645abede0a77fed50f81889bccc35c0eb9a3c",76478],["8a8bfaa4554e0541aff6670d3d619ac332d0e4462591b09e5598b19bdd97b9c2",44426],["b980cbc8f452cca560670201a96ef073364ed13b40600ae5c0c9de00a432f1f8",38258],["9717399f85d1660139dac6f7029b756a579cfa1b99904ce1399386c0aa9a3df5",68342],["011db4447c7de85490397938dee551a0c878461a9d18650e269f2efe13bccfaa",49368],["42dc2759e32dc6b626eecb76b8ad74ca04b01d213c9f8a1811c4dbd986cea992",73222],["8158fe5bb1d234b136bf2d1a27ac0c00f22c1ff72615ae473409425e9b205a05",74214],["f417ed636ee0da1e0fd1621e400f9440f333c06fb0d960a22f35853684ee3e14",77548],["859a8f1541184d38ae715d54d2405209d27285817ca9be56c76124da64776838",75172],["43ff0ca90bc15bce3787d3d607988955817528cd0680a3ac0307fe4b2e37fa75",71848],["0622044865448d802c81b83ffabb16021c04ee0194b90932e93f7dfe107ea108",80714],["40b0f1fdc0fe154aae418ec798f984012fd4e5a1665f26a6182793b294a30f4f",82280],["ae40b7be902c7c1fb6c3c39b1062e7e63276c8e7823616df832bdf53f1383f0e",79592],["81c8e061aeb5b067e98d7e95328704032477e30f847c97afbeed6f6cbe10a659",162438],["acd8f94cccff887215cb7efdd5080b426207db634f6f71c072359da8f88f8def",49806],["ea55eef49d56bb3ea04b35182253aa90cf865210693651df6a8f4711f4dcc25d",56730],["de287d81c455886a88db8c54f1d6e29dd28715bdcc0aef27d66f86020f44a6ea",47224],["8fde8314c6ee4f3e4f125f3d62a732b19ebe3a75af8e70ed806005e117ca51ea",21904],["8956b29ed73f4f153a24740a91e0ac7c88413ff25802d949a6683795047d7d8a",57698],["cc19c37929db5251916ea1c0369d86aa53b1b0a47340b5bc20b9609be5fc2565",65358],["b622acada454b935772f12ec7cfd368e5a376628c4a6f36f3df8c772788b9d67",68856],["d4d31d12b912fe0679cb306f2051e044b46080d74883f9a9e3248a491838ed29",68694],["256a42ec7500be671ab47e092e59774e9f5454fa99c6dc0e62252773f9cb4bd5",57808],["93387adbff3439fc3c16f03f1d447754afa4db92d595b73f3f4a52f8214d0f0d",63678],["5c7cf11ff5ec3d245a19538aa71e58302ca7ea88fceed1f37794b36a1413b080",66456],["d3235b5ed8dc195c4b1c7b98f41513eff43fe1c4f624732d264a7b39862d066d",71056],["045ad194cc8080c7019b254db6f8c3443cd0053ed8e55c1e7db3da422d13dd9b",69268],["924194857a2e364067ebd0e4242a43522e711be4f08c925cdf05488e0ac18b14",68190],["e87f5b94e8096fabfe3a6ce39eaf070733d112924c08b5839d6fb74f64d38b9e",73914],["d3a56001900040882f149ed46bbf78de8849141c2deeb795a178ee80332c4d79",63752],["9f36356d6514280df7f000d2d14d2c1c79a6658318559b45d505cd0e8bc48f06",72660],["dfd99c9d78155fcdf9e5823646c7eabb65e7190bb97c46c3273ee9814dcc26fe",93084],["e46ee1e8ecae5cab0f1a66ffa61f54fe18418a40ba14d5152532ade20ad158fa",54576],["682feed273a4623161be245a66924a392a1ee4fcd4c1b26eccaf473372c03aeb",69712],["153fa8e3e25c4ca3c1c5632f5a6f3ae865ab1d2c1897358e8f5a31fe58418531",67368],["cae165a48c74de5f335edc7dde894b5d0a7b97ea1a71b8a8cbce61b1c789868d",61046],["410cb6e7077cd31fcee6edc537f42e47333546e2ff729064bcbc8ac4c2a7ec4f",61808],["dae51e89d1b38fe000c6809f85204881f9e092715743c574c1dafed45b2e14d8",65514],["9bf4a9bf869a098fc953d8fd4a964b936fd420e525bdb283bdb87922bb2532a6",64942],["acc0bb66996fc42632f65706ea7c7ff888e8d50610913e513e486c6957c72151",56416],["eaf2b48920cc54e623524521436931b2c6d667e234ab20ba7c759e382df0cb1b",46852],["8c310c7eec7940b1ce40f40c20d71ba0917ebf2b7089059127de656b28f6a80f",55668],["dc6508605d5eaec65d27e153b6acbc8ecbd6ffeac602ebcc0df4022b0046da4f",40062],["0085782f78ea5c8b13eff3f1e5263e07791f7ebd062b67190f390f0ecd6f55c4",51836],["a741f1d2d21ae6593494c0d2d593cdf527932f4abae7a80683c5c5b74badbbd5",39646],["e6b65e8d7962020ea8528e3a6958ef520c03cdf27acefe14773fe7cabd1a4fa8",81684],["26865382aa94a2c2508de666e258b16641cc10742669b9291e0fa99918f257dd",94220],["a4d4325b92204661d10933714bc40b21f087e2a3beffff08d5b6b3bfe9e9d8bb",92718],["762052c8ab38139d34f842972d33851162d91992866fc58e6cf3107df6fb8470",90936],["3b257997a9879fac30f96fd5fb9448f58950884fb70b9c17f427ef974882f6f0",92398],["f9f2689bedf11c9e5d4587adb67210f7b398aa26f4715fe54b5f76323723b3d3",92878],["7145d27fc17476e907e0afb80094965c1257ec5ed11231c64010f4da5a08e84f",91244],["4989ac72cf1259500d601e3491434d3b14dd2930995c6072184ec42e4b039a76",93848],["7d75a59e49e21d343a3fc72f4bf9e1eefd523a7652467e397cccf7009c4bd31b",92638],["e18e36e0e694231967b394a0e564f46874450ebdc773188eb24f23d67598fc20",94474],["eff5c3309a10f11eecd3872731a61d50c443a5b726d38a9326a24845c88b619b",18044],["936fc78134fc4f522178862fd14c81d7e71e3933c50cf28d6baf14d45cf4e4d6",109380],["a98d1f3a0c6934f4e3341db21f2cc07066bc4ae23441939ea46c5de601864fac",41094],["c750470f532e4ccb482f089b8ac5288683b40f3139bf068dae37ae40a9c53a51",85892],["7449a26af2c094d770ae223f23ddffc75dcd78f6e76e4283bd349fd56e35de2a",90658],["aab6b93a8b58620c46f4b9837f92a384ee226abad2fb8b90b37dfb3d4c9358c0",94266],["e8abcef9ecef19f37c540ecd9e9d19c1b22c02cd0c0af4360947824399824667",101056],["b30ca6b0d75f0c68b84a08d51a312045822d09ac4aee3e885d56e7c29712aa46",94878],["91af7d820306befdd883dbbf4ab734e7b538c30fca79a1a8b5e0af8b596e0ee0",90622],["91bbf9e79b439d1c5ed94be5d24fc6858fd05fbfbf27fc9fc9ab90fa022570e1",86910],["a724046cd1cb1ace1741adf9b14246f7304571b92b5af9468380da804a357ad8",95846],["5bc8eecfb23b7a5acfd1cde7f9c622b1a1c096569b41d5229af8b5faa57fcd0c",98940],["a8868ccae1b0d9361998caf4b4c2b7db7fbb6ea0bdddddf3a46c9b180989724c",97482],["8287837797c1c840342d2ff42c9de5dc36562119e5937d4a3648fa991c819a07",87288],["b127ec5be9d6cab2eb74e5f8771070d85c9262c0088b1f8ca69d1b813affb9fd",92508],["3e080904918c0593321fd03258f0658d35f020ee41a0aa096e7528c198176cdf",94298],["d0587af8c08b72188d831382acd5587faf121a2310239d24adb330df06989236",94454],["eeea65c2c5cf85a5d7075c9942848b620e564a14bc9cd670c7e64b2296087ca8",91880],["6c14f998ba14438501eb4e6550ec92c912eb7c73b415a5892e861b7afd35861c",90238],["eba75d9f14103257bd5ae2b0e60da6f1d92de43e93ab2ff176d844d1826c1578",96972],["e5cc78d4ac9734670ea33cfe18dc6a37ef153f78b17b58fc804a5bfa3d6afde2",91576],["bca97cda331cc36e9ce5cf14e49105512aed272b2f954a15c3d474fc55cce642",44932],["a78d159f89c077303f5d7e7fcf77159647938d4201db1cb3f3efb122481c77a5",991506]],"format":"Illustrated","credit":"Douglas R. Hofstadter. Basic Books, 20th-anniversary edition (1999).","index":"f8f00a2075505fb5e6a521d09b91db703e696fa847ca024b2e55c784d528baa8"}}]]){
  if(books.has(slug))throw Error('Duplicate comic');
  books.set(slug,entry);
}
// END image editions
// The old reading-group clocks appear only at the import boundary. The
// Library uses book time everywhere, including newly saved and synced marks.
const groupEditions=new Map([
  ['antimemetics',{legacy:'antimemetics.w01.v1'}],
  ['three-worlds-collide',{legacy:'threeWorlds.audio.v1'}],
  ['metropolitan-man',{legacy:'readalong-metropolitan-man-seven-v1',
    offsets:{'week-01':0,'week-02':3291,'week-03':11275.5,'week-04':17841,'week-05':24052.5}}]
]);
function bookMark(row){
  const [slug,id,packet,ms,...rest]=row;
  const at=groupEditions.get(slug)?.offsets?.[packet];
  if(!Number.isFinite(at)||ms===null)return row;
  return [slug,id,'',ms+at*1000,...rest];
}
function importGroupPlace(slug){
  const group=groupEditions.get(slug);
  if(!group)return;
  const storage=slug+'-web-reader-v1',place='audiobooks:reading-place:v1:'+slug;
  const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
  const block=s=>typeof s!=='string'?s:s.replace(/^(?:c(\d+)-p(\d+)|block-(\d+)-(\d+))$/,
    (_,a,b,c,d)=>'block-'+(Number(a||c)*100000+Number(b||d)));
  try{
    const old=read(place);
    if(old?.block&&block(old.block)!==old.block)
      localStorage.setItem(place,JSON.stringify({...old,block:block(old.block)}));
    const saved=read(storage)||{};
    if(saved.weeks?.book||saved.groupImported)return;
    const {legacy,offsets}=group;
    let seconds,rate,fontSize,theme,anchor;
    if(offsets){
      const prior=read(legacy),week=prior?.lastWeek,packet=prior?.weeks?.[week];
      if(!prior||!Number.isFinite(offsets[week]))return;
      seconds=offsets[week]+(Number(packet?.time)||0);
      anchor=block(packet?.block);
      ({rate,fontSize,theme}=prior);
    }else{
      const key=legacy+'-position',writer=read(key+'-writer');
      seconds=(writer?.id?read(key+'-writer.'+writer.id)??writer.t:null)??read(key);
      rate=Number(localStorage.getItem(legacy+'-playback-rate'))||undefined;
    }
    if(!Number.isFinite(seconds)||seconds<0)return;
    const next={rate,fontSize,theme,...saved,groupImported:true,lastWeek:'book',
      weeks:{...saved.weeks,book:{time:seconds,block:anchor}}};
    localStorage.setItem(storage,JSON.stringify(next));
  }catch{} // Never remove the old clock or block opening a book on storage failure.
}
const publicIds=[...books.keys()];
const chapterList=fetch('/audiobooks/chapters.json?v=fa181e0a88ef',{priority:'high'}).then(r=>r.json()).then(data=>{
  for(const [id,entry] of books)if(entry.stories)data[id]=entry.stories.map(title=>[title,0]);
  // Normalize even the cached pre-migration table of contents.
  for(const [slug,{offsets}] of groupEditions)if(offsets){
    data[slug]=data[slug].map(([label,start,week])=>[label,start+(offsets[week]??0)]);
  }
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
// Compiled from edition metadata, not from profile data or downloaded audio.
const shelfLengths={"lib-000e104c6e39":[162252,69223],"lib-018cd8d38305":[67195,22689],"lib-01d78b72c15e":[294601,126660],"lib-035520058d88":[90096,34608],"lib-041ca11bf966":[161044,53114],"lib-07714085144b":[318013,115551],"lib-09822f7fb4a6":[642790,329058],"lib-0a9c1e94939f":[148545,60306],"lib-0c07d97d083f":[101410,41084],"lib-0c7e8071227d":[17170,53684],"lib-0e5cdf637058":[217682,92398],"lib-0ee2ee5c4e7b":[212698,71117],"lib-0f060ee47c1e":[75962,30075],"lib-11dc15c6884f":[102786,35119],"lib-1236f90d780b":[150280,58993],"lib-12be415a51d7":[134034,53457],"lib-13cc15f0e649":[97245,39679],"lib-1459cfcda12b":[34875,19479],"lib-169d199fe40a":[84185,28986],"lib-18dd79d449f8":[97641,28273],"lib-1c8dde4a6aaf":[20536,8458],"lib-1eb008ff0ac2":[242163,78923],"lib-2023515cce53":[83703,29623],"lib-22f9f490b4b0":[17485,6486],"lib-230930144d5b":[311793,121884],"lib-2781d3ec9391":[133815,52642],"lib-283f9026c861":[149295,59186],"lib-2899684b58ac":[110387,34917],"lib-29712f8646de":[356413,155093],"lib-29e1f9652853":[97331,47787],"lib-2b0e86b097b0":[293229,126924],"lib-2cd674eb2f69":[19548,7667],"lib-2d1e0fb864a5":[265279,98221],"lib-2df2ee9cb01e":[294601,122922],"lib-2e205a226e2b":[68098,27044],"lib-303be2a814c4":[120300,45132],"lib-3071f3fd7648":[68195,26568],"lib-30ad015fc7a9":[76436,27884],"lib-326ceb00474a":[128143,41731],"lib-336b6316f1e1":[110271,48027],"lib-3559bd660ba9":[243704,68197],"lib-35babe589a74":[59233,19930],"lib-35d7626e79a6":[94036,24231],"lib-360dfc9ba42f":[216912,72866],"lib-363835e0e3c8":[44980,13742],"lib-3796cac2f091":[3706,13577],"lib-37c4efae2429":[12000,5079],"lib-3951d298720d":[128619,41522],"lib-3a57921f1aa6":[101034,43040],"lib-3c470b0fae34":[210026,69061],"lib-3d219af0fa65":[113250,41219],"lib-3d8db2662388":[88692,37406],"lib-3dc1a9a78c41":[140471,59465],"lib-41444f14aa84":[142908,55100],"lib-46e22887871d":[4603,1740],"lib-47377953f0d4":[253345,98460],"lib-49a4b14e52d6":[25914,9995],"lib-4d8f03be12f1":[564624,231120],"lib-4df5fc9ad579":[51504,15036],"lib-4e925e560957":[295048,6851],"lib-4f2822e74592":[176521,68917],"lib-53f756902f95":[29791,11392],"lib-572c813f7f15":[203268,73400],"lib-583782bf79cf":[133363,49076],"lib-5f062b55cef8":[141105,51150],"lib-607222aa7f37":[227507,91838],"lib-62d66c3ca6e9":[233432,98609],"lib-64570e05f46b":[105945,29870],"lib-68f95d71b9b7":[160588,53129],"lib-693f1fd6ff06":[192887,69332],"lib-6e72ecd37bc0":[188328,73713],"lib-748ce0bea0aa":[110132,46702],"lib-78ab4d48189b":[174846,58997],"lib-790ad98fbf50":[205837,91251],"lib-7b9bc8955880":[123255,41124],"lib-7c64dea6d524":[81414,33029],"lib-7f79aa277b2b":[26681,8921],"lib-7fe55bbce8e1":[142460,61692],"lib-80aef7864eff":[212271,85955],"lib-814596782e4d":[42324,18780],"lib-88e63126c3b8":[20961,10102],"lib-89013747e45b":[161354,58973],"lib-899a438d7b1b":[198176,75209],"lib-89aa56b77457":[79945,37881],"lib-8c3af554815c":[25549,10067],"lib-90c145fab2d4":[296445,114910],"lib-93296f1d829f":[826976,298407],"lib-93a3da441dd0":[166997,62990],"lib-961cd104d841":[205155,90114],"lib-9671c97a2362":[127313,53827],"lib-97cedf3a87bb":[155741,74105],"lib-9834f70027dd":[142460,56428],"lib-9cbd9999f412":[95753,38302],"lib-9d17ba84e322":[30252,12322],"lib-9f25e4bbf002":[351179,134344],"lib-9f25e4bbf100":[239207,94477],"lib-9f25e4bbf232":[255445,102250],"lib-9f25e4bbf339":[49009,19545],"lib-9f25e4bbf357":[257189,93694],"lib-9f25e4bbf407":[61092,23347],"lib-9f25e4bbf425":[204268,81493],"lib-9f25e4bbf467":[44359,17210],"lib-9f25e4bbf489":[116553,45966],"lib-9f25e4bbf512":[145968,61708],"lib-9f25e4bbf559":[86797,37902],"lib-9f25e4bbf578":[51141,24744],"lib-9f25e4bbf593":[68797,26467],"lib-9f25e4bbf603":[60595,28145],"lib-9f25e4bbf616":[54914,23480],"lib-9f25e4bbf669":[30585,13333],"lib-9f25e4bbf676":[13072,5300],"lib-9f25e4bbf679":[1730,777],"lib-9f25e4bbf684":[4917,1874],"lib-9f25e4bbf694":[15061,5993],"lib-9f25e4bbf697":[17136,7181],"lib-9f25e4bbf700":[6887,2818],"lib-9f25e4bbf702":[2829,1178],"lib-9f25e4bbf704":[20370,8647],"lib-9f25e4bbf710":[15008,5926],"lib-9f25e4bbf713":[6063,2529],"lib-9f25e4bbf714":[21500,8846],"lib-9f25e4bbf718":[13916,5683],"lib-9f25e4bbf723":[6206,2684],"lib-9f25e4bbf724":[2194,920],"lib-9f25e4bbf726":[1844,762],"lib-9f25e4bbf728":[17060,7482],"lib-9f25e4bbf739":[8661,3554],"lib-9f25e4bbf746":[32723,13565],"lib-9f25e4bbf758":[97477,41388],"lib-9f25e4bbf846":[2044,911],"lib-9f25e4bbf847":[4268,1750],"lib-a177519e3cfb":[106890,42449],"lib-a27e97212f74":[162697,61447],"lib-a28445dddbbf":[53826,22788],"lib-a292a323cce8":[486281,186670],"lib-a5b9cbf0a6ce":[87168,57753],"lib-a71b027add7a":[166997,73058],"lib-a88043eaa39e":[130395,49929],"lib-a9b63766b5b8":[833,5316],"lib-aa8c0c7e1a3e":[221353,85641],"lib-aba612770b83":[118887,58332],"lib-ad23e3cdbf46":[569800,226595],"lib-adf387e2b94e":[98268,37511],"lib-b139e1defe8d":[107533,42712],"lib-b50bce1f5b4a":[11199,4602],"lib-b6c051fb690e":[280724,111156],"lib-b8771f8be656":[148860,61420],"lib-beb8d572ee4c":[112637,45530],"lib-bf55808828ef":[171962,52394],"lib-c0f9911d1ac9":[149300,56443],"lib-c171ef067658":[76510,32089],"lib-c3104697efab":[85378,29863],"lib-c4e49b966a6b":[147130,60896],"lib-c64f3837c73e":[181171,73699],"lib-c6fbcb8c68fb":[283813,108455],"lib-c805b4a161a8":[163421,78630],"lib-c959a1cda877":[453809,176238],"lib-c9cec4f1e918":[60668,39734],"lib-cb625f311a74":[114593,39191],"lib-cc502b6b8946":[249566,80086],"lib-d000b288c650":[850657,202670],"lib-d15409a9dc26":[89357,33144],"lib-d1636dbe0409":[105118,44350],"lib-d2dad629f48f":[154655,74701],"lib-d39fb15623e7":[124068,42173],"lib-d41bb1f22cb4":[119459,46309],"lib-d4efb9f27de5":[319050,95434],"lib-d52760898de9":[176431,56919],"lib-d8ae20495833":[25745,10099],"lib-d97efb79139c":[89698,34321],"lib-db89eb292200":[352730,128131],"lib-dd5c7148a074":[204985,69934],"lib-dd7193a842bb":[230898,64135],"lib-ddef77da70ca":[192998,72131],"lib-df45a47494f7":[107183,39143],"lib-e482650720ea":[188379,81456],"lib-e5b01742ce4d":[138121,41181],"lib-e822909a9002":[205140,77989],"lib-e9037c0e0b86":[28174,8529],"lib-ed19a47223fe":[116962,46622],"lib-efdc94553c1f":[64935,22744],"lib-f1bd60687625":[10673,6900],"lib-f3b125998936":[118822,44146],"lib-f43146a82907":[65589,22719],"lib-f70f1617cc78":[27315,11850],"lib-f9fb03767549":[332110,134858],"lib-fa40dd7befe3":[218391,62225],"lib-fb144ef5ae9e":[135240,48373],"lib-fb74f756105d":[46148,19717],"lib-fc049821c0cf":[180606,61689],"lib-fc1959089aa6":[75192,21217],"lib-fe0fb605f3cb":[58003,20383],"lib-fe4bac8825c1":[139953,52722],"lib-fe6b741005ff":[147130,63028],"antimemetics":[58406,26521],"ficciones":[38967,19456],"galapagos":[68214,25573],"slaughterhouse-five":[50100,18713],"metropolitan-man":[77707,27131],"lawful":[1813629,593027],"luminosity":[214727,34077],"radiance":[225272,75669],"three-worlds-collide":[25262,10184],"unsong":[234002,106145],"pokemon":[1322585,478058],"read-2001-a-space-odyssey":[61691,0],"read-a-dolls-house":[23234,0],"read-a-trial-by-jury":[50106,0],"read-aging-thoughtfully":[102859,0],"read-brave-new-world":[64986,0],"read-cats-cradle":[53953,0],"read-cyrano-de-bergerac":[33575,0],"read-dont-be-a-feminist-essays-on-genuine-justice":[45770,0],"read-dracula":[161600,0],"read-dragon-rider":[109364,0],"read-enders-game":[106503,0],"read-it":[443670,0],"read-le-petit-prince":[14239,0],"read-monkey":[128123,0],"read-morning-glory-milking-farm":[61192,0],"read-o-alquimista":[36383,0],"read-the-catcher-in-the-rye":[74102,0],"read-the-devils-arithmetic":[39101,0],"read-the-elephant-in-the-brain":[129937,0],"read-the-great-gatsby":[48482,0],"read-the-little-prince":[14467,0],"read-the-tale-of-despereaux":[32963,0],"read-the-wolf-of-wall-street":[202262,0],"read-theory-of-games-and-economic-behavior":[302854,0],"read-trying-leviathan":[117984,0],"read-under-the-feet-of-jesus":[42460,0],"read-my-life-in-the-bush-of-ghosts":[48346,0],"read-the-palm-wine-drinkard":[42001,0],"read-harry-potter-and-the-philosophers-stone":[77457,0],"read-harry-potter-and-the-chamber-of-secrets":[85143,0],"read-harry-potter-and-the-prisoner-of-azkaban":[107160,0],"read-harry-potter-and-the-goblet-of-fire":[191106,0],"read-harry-potter-and-the-order-of-the-phoenix":[256631,0],"read-harry-potter-and-the-half-blood-prince":[169331,0],"read-harry-potter-and-the-deathly-hallows":[197854,0],"read-swanns-way":[196346,0],"read-within-a-budding-grove":[235997,0],"read-the-guermantes-way":[256020,0],"read-sodom-and-gomorrah":[233912,0],"read-the-captive-and-the-fugitive":[300827,0],"read-time-regained":[173044,0],"read-looking-for-alaska":[72246,0],"read-an-abundance-of-katherines":[68338,0],"read-paper-towns":[82906,0],"read-the-fault-in-our-stars":[67062,0],"read-palm-sunday":[86785,0],"read-the-hunger-games":[99812,0],"read-catching-fire":[101685,0],"read-mockingjay":[100920,0],"read-the-name-of-the-wind":[257148,0],"read-the-wise-mans-fear":[398355,0],"read-the-fairy-tale-detectives":[56727,0],"read-the-unusual-suspects":[60723,0],"read-the-problem-child":[57909,0],"read-once-upon-a-crime":[56074,0],"read-magic-and-other-misdemeanors":[58110,0],"read-tales-from-the-hood":[58436,0],"read-the-everafter-war":[63338,0],"read-the-inside-story":[54427,0],"read-the-council-of-mirrors":[68732,0],"read-bartleby-the-scrivener":[14617,0],"read-the-island":[13180,0],"read-the-machine-stops":[12304,0],"read-the-ones-who-walk-away-from-omelas":[2825,0],"read-roller-ball-murder":[5527,0],"read-seventh-victim":[4880,0],"read-the-last-question":[4654,0],"read-the-most-dangerous-game":[7996,0],"read-the-rime-of-the-ancient-mariner":[3914,0],"read-the-things":[6912,0],"read-the-highwayman":[1011,0],"read-1984-partial":[103984,0],"read-fanged-noumena":[121026,0],"read-collected-fictions":[222136,0],"read-flowers-for-algernon-short-story":[27419,0],"read-the-sonnets":[17976,0],"read-alls-well-that-ends-well":[24458,0],"read-antony-and-cleopatra":[26649,0],"read-as-you-like-it":[22900,0],"read-the-comedy-of-errors":[16292,0],"read-coriolanus":[29346,0],"read-cymbeline":[28909,0],"read-hamlet-prince-of-denmark":[32065,0],"read-henry-iv-part-1":[25782,0],"read-henry-iv-part-2":[27735,0],"read-henry-v":[27510,0],"read-henry-vi-part-1":[22898,0],"read-henry-vi-part-2":[26901,0],"read-henry-vi-part-3":[25959,0],"read-henry-viii":[25903,0],"read-king-john":[21807,0],"read-julius-caesar":[20931,0],"read-king-lear":[27631,0],"read-loves-labours-lost":[22950,0],"read-macbeth":[18361,0],"read-measure-for-measure":[22970,0],"read-the-merchant-of-venice":[22347,0],"read-the-merry-wives-of-windsor":[23482,0],"read-a-midsummer-nights-dream":[17319,0],"read-much-ado-about-nothing":[22596,0],"read-othello-moor-of-venice":[27964,0],"read-richard-ii":[23394,0],"read-richard-iii":[31212,0],"read-romeo-and-juliet":[25906,0],"read-the-taming-of-the-shrew":[22256,0],"read-the-tempest":[17508,0],"read-timon-of-athens":[19736,0],"read-titus-andronicus":[21730,0],"read-troilus-and-cressida":[27629,0],"read-twelfth-night":[21257,0],"read-the-two-gentlemen-of-verona":[18401,0],"read-the-winters-tale":[26037,0],"read-a-lovers-complaint":[2657,0],"read-the-gulag-archipelago-volume-1":[265088,0],"read-the-torah":[168461,0],"read-worm":[1682505,0],"read-glow-worm":[27545,0],"prime-intellect":[58600,0],"sherlock-holmes":[673485,0],"cave":[1906,0],"death-note":[119741,0],"watchmen":[74353,0],"geb":[340230,0]};
const displayKey='audiobooks:library-display:v1';
const displayPanel=document.querySelector('#shelf-display'),displayOpen=document.querySelector('#open-display');
const layout=document.querySelector('#shelf-layout'),currentTitle=document.querySelector('#reading-now');
const defaultDisplay={table:false,gridCover:true,tableCover:false,author:true,words:false,duration:false,
  last:false,sync:true,missing:true,edition:true};
const display={...defaultDisplay};
try{
  const saved=JSON.parse(localStorage.getItem(displayKey));
  for(const field of Object.keys(display))if(typeof saved?.[field]==='boolean')display[field]=saved[field];
}catch{}
const orderBar=document.querySelector('#shelf-order');
const sortKey='audiobooks:library-order:v1';
const byName=new Intl.Collator('en',{sensitivity:'base',numeric:true,ignorePunctuation:true});
let shelfOrder='recent',reverseSort=false;
const orderOptions=()=>Array.from(orderBar.children).filter(b=>display[b.dataset.order]!==false);
try{
  // Sorting is a browsing choice for this tab, not a new default for the shelf.
  const saved=sessionStorage.getItem(sortKey);
  if(orderOptions().some(b=>b.dataset.order===saved)){
    shelfOrder=saved;reverseSort=sessionStorage.getItem(sortKey+':reverse')==='true';
  }
}catch{}
function paintOrder(){
  const visible=orderOptions();
  orderBar.style.setProperty('--n',visible.length);
  orderBar.classList.toggle('dense',visible.length===5);
  for(const b of orderBar.children){
    const i=visible.indexOf(b),name=b.dataset.order;
    const on=name===shelfOrder;
    b.hidden=i<0;b.setAttribute('aria-pressed',String(on));
    const desc=['recent','words','duration'].includes(name)!==reverseSort;
    b.dataset.direction=desc?'down':'up';
    b.title=({recent:'Last listen',author:'By surname',title:'By title',words:'Word count',duration:'Recording length'})[name]+
      (on?(desc?' (descending)':' (ascending)'):'');
    b.setAttribute('aria-label',b.textContent+(on?(desc?', descending':', ascending'):''));
    if(on)orderBar.style.setProperty('--choice',i);
  }
}
function setOrder(order,reverse=false){
  shelfOrder=order;reverseSort=reverse;
  try{sessionStorage.setItem(sortKey,order);sessionStorage.setItem(sortKey+':reverse',String(reverse))}catch{}
  paintOrder();indexChapters();
  shelf.dispatchEvent(new Event('display-dates'));
  titles.scrollTop=matches.scrollTop=0;
}
paintOrder();
const monthYear=new Intl.DateTimeFormat('en-US',{month:'short',year:'2-digit'});
const countFormat=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1});
const lastHeard=new Map();
function relativeListen(then,now,dayOnly=false){
  const past=new Date(then),today=new Date(now),hours=Math.max(0,(now-then)/3600000);
  const unit=(n,u)=>n+' '+u+(n===1?'':'s')+' ago';
  if(!dayOnly&&hours<24)return hours<1?'<1 hour ago':unit(Math.floor(hours),'hour');
  // Calendar-only imports have no reliable time of day. Month rollover
  // clamps to the last day (e.g. a Jan 31 listen reaches a month on Feb 28).
  const date=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());
  const days=dayOnly?Math.round((date(today)-date(past))/86400000):Math.floor(hours/24);
  const next=new Date(past.getFullYear(),past.getMonth()+2,0);
  next.setDate(Math.min(past.getDate(),next.getDate()));
  if(today>=next)return monthYear.format(past).replace(' ','-');
  if(days<1)return 'Today';
  return days<7?unit(days,'day'):unit(Math.floor(days/7),'week');
}
const needsListens=()=>shelf.open&&(display.last||shelfOrder==='recent');
function updateLastHeard(others=[]){
  lastHeard.clear();
  if(!needsListens())return;
  const now=Date.now();
  const put=(id,time,dayOnly=false)=>{
    if(!Number.isFinite(time)||time<=0)return;
    const old=lastHeard.get(id);
    if(old&&(old.time>=time||dayOnly&&listeningLog.day(old.time)===listeningLog.day(time)))return;
    lastHeard.set(id,{time,label:relativeListen(time,now,dayOnly),
      exact:dayOnly?listeningLog.day(time):new Date(time).toLocaleString()});
  };
  // Date-only history follows precisely timed listens on the same day.
  const day=(id,s)=>{if(s)put(id,new Date(s+'T00:00:00').getTime(),true)};
  try{
    for(const r of listeningLog.records())if(!r.sleep)put(r.slug,r.end);
    for(const r of listeningLog.imported())day(r.id,r.last);
  }catch{}
  for(const other of others){
    for(const [id,s] of other.played)day(id,s);
    for(const [id,s] of other.audible)day(id,s);
  }
  if(shelfOrder==='recent')indexChapters(true);
  if(display.last)for(const el of shelf.querySelectorAll('[data-heard]'))paintDate(el);
}
function paintDate(el){
  const entry=lastHeard.get(el.dataset.heard);
  el.textContent=entry?.label||'';
  el.title=entry?.exact||'';
}
function shelfFacts(id){
  const meta=books.get(id),words=lengthValue(id,'words'),seconds=lengthValue(id,'duration');
  const m=Math.max(1,Math.round(seconds/60));
  const runtime=m>=60?Math.floor(m/60)+'h'+(m%60?' '+m%60+'m':''):m+'m';
  const compact=words&&(meta.comic?'~':'')+countFormat.format(words).toLowerCase();
  return {words:compact,duration:seconds>0?runtime:'',exact:words?
    (meta.comic?'OCR estimate: ':'')+words.toLocaleString()+' words':''};
}
function lengthValue(id,field){
  const meta=books.get(id);
  return Number(meta[field]||shelfLengths[id]?.[field==='words'?0:1])||0;
}
function facts(id,target,tag){
  const data=shelfFacts(id);
  for(const field of ['words','duration','last']){
    const el=document.createElement(tag);
    el.dataset.field=field;
    if(field==='last'){
      el.dataset.heard=id;
      paintDate(el);
    }else if(data[field]){
      el.textContent=data[field];
      el.title=field==='words'?data.exact:'Recording length at 1\u00d7';
    }
    target.append(el);
  }
}
function labelBook(id,target){
  const {transcript,coverage,podcast,text,comic}=books.get(id);
  const note=(field,label,icon)=>{
    const span=document.createElement('span');
    span.className='edition';span.dataset.field=field;
    if(icon)span.append(icon);
    span.append(label);target.append(span);
  };
  if(personalId.test(id)&&(transcript||coverage<90))
    note('sync',transcript?'Timed transcript':Math.floor(coverage)+'% word sync');
  if(id==='ficciones')note('edition','Espa\u00f1ol');
  if(podcast)note('edition','AI cast \u00b7 Remastered');
  if(text){
    const film=books.get(id).prose?.film;
    if(film)note('edition','Film \u00b7 '+film.year);
    if(comic||id==='cave')note('edition',comic?(comic.format||'Comic'):'Greek');
    note('missing','Text only',noAudio(comic));
  }
}
function showCovers(){return display.table?display.tableCover:display.gridCover}
function mountJackets(root){
  if(!showCovers())return;
  for(const slot of root.querySelectorAll('.jacket:empty')){
    const id=slot.closest('[data-book]').dataset.book;
    slot.append(jacket(document,id));
  }
}
function paintDisplay(){
  shelf.dataset.layout=display.table?'table':'grid';
  layout.setAttribute('aria-pressed',String(display.table));
  const hidden=[];
  for(const b of displayPanel.querySelectorAll('[data-show-field]')){
    const field=b.dataset.showField,on=field==='cover'?showCovers():display[field];
    b.setAttribute('aria-pressed',String(on));
    if(!on)hidden.push(field);
  }
  shelf.dataset.hide=hidden.join(' ');
  if(shelf.open)mountJackets(shelf);
  document.querySelector('#display-reset').disabled=shelfOrder==='recent'&&!reverseSort&&
    Object.keys(display).every(k=>display[k]===defaultDisplay[k]);
}
function saveDisplay(){
  try{localStorage.setItem(displayKey,JSON.stringify(display))}catch{}
  if(display[shelfOrder]===false)setOrder('recent');
  else paintOrder();
  paintDisplay();
}
paintDisplay();
displayOpen.onclick=()=>displayPanel.showModal();
document.querySelector('#close-display').onclick=()=>displayPanel.close();
displayPanel.addEventListener('click',e=>{
  if(e.target===displayPanel){
    const r=displayPanel.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)displayPanel.close();
    return;
  }
  let field=e.target.closest('[data-show-field]')?.dataset.showField;
  if(!field)return;
  if(field==='cover')field=display.table?'tableCover':'gridCover';
  display[field]=!display[field];
  saveDisplay();
  if(field==='last')shelf.dispatchEvent(new Event('display-dates'));
});
layout.onclick=()=>{display.table=!display.table;saveDisplay()};
document.querySelector('#display-reset').onclick=()=>{
  Object.assign(display,defaultDisplay);
  setOrder('recent');
  saveDisplay();shelf.dispatchEvent(new Event('display-dates'));
};
currentTitle.onclick=()=>shelf.close();
function showCurrentBook(){
  let id=activeSlug;
  if(!id)try{id=localStorage.getItem(key)}catch{}
  const entry=books.get(id);
  currentTitle.hidden=!entry;
  currentTitle.querySelector('span').textContent=entry?.title||'';
  currentTitle.title=entry?'Return to '+entry.title:'';
  currentTitle.querySelector('svg').style.display=entry?.text?'none':'';
}
function recentRank(){
  // Saved local order breaks ties in rounded sessions. It can be empty or
  // stale, and must never exclude imported history or a paired device's plays.
  const ids=new Set([...listeningLog.recent(),...lastHeard.keys()]);
  const recent=[...ids].filter(id=>books.has(id));
  recent.sort((a,b)=>(lastHeard.get(b)?.time||0)-(lastHeard.get(a)?.time||0));
  const order=recent.length?recent:[...books.keys()];
  return new Map(order.map((id,i)=>[id,i]));
}
function orderTiles(){
  const rank=shelfOrder==='recent'?recentRank():new Map();
  const items=Array.from(titles.children,el=>{
    const id=el.dataset.book,{title,author=''}=books.get(id);
    const first=author.split(/\s+(?:&|and)\s+|,\s*/i)[0].trim();
    const surname=first.split(/\s+/).at(-1);
    const rankValue=rank.get(id);
    const metric=shelfOrder==='words'||shelfOrder==='duration'?lengthValue(id,shelfOrder):0;
    return {el,title:title.replace(/^(?:the|an?)\s+/i,''),author,surname,rankValue,metric};
  });
  const direction=reverseSort?-1:1;
  items.sort((a,b)=>{
    const title=byName.compare(a.title,b.title)||byName.compare(a.author,b.author);
    if(shelfOrder==='title')return direction*title;
    if(shelfOrder==='author')return direction*(byName.compare(a.surname,b.surname)||byName.compare(a.author,b.author))||title;
    if(shelfOrder==='recent')return Number(a.rankValue==null)-Number(b.rankValue==null)||
      direction*(a.rankValue-b.rankValue)||title;
    // Unknown or absent recordings always follow books with real lengths.
    return Number(!a.metric)-Number(!b.metric)||direction*(b.metric-a.metric)||title;
  });
  let changed=false;
  for(const [i,{el}] of items.entries()){
    if(titles.children[i]===el)continue;
    titles.insertBefore(el,titles.children[i]);changed=true;
  }
  return changed;
}
orderBar.addEventListener('click',e=>{
  const options=orderOptions();
  const order=options.length===2?options.find(b=>b.dataset.order!==shelfOrder).dataset.order:
    e.target.closest('[data-order]')?.dataset.order;
  if(!order)return;
  setOrder(order,order===shelfOrder&&!reverseSort);
  paintDisplay();
});
function menu(from){
  opener=from;
  requestArtwork();
  loadPersonal();
  if('serviceWorker' in navigator&&(!active||offlineLibrary.enabled()))refreshShelf().catch(()=>{});
  for(const b of titles.children)b.setAttribute('aria-current',String(b.dataset.book===activeSlug));
  const keyboard=matchMedia('(pointer:fine)').matches;
  const dismiss=shelf.querySelector('#close');
  dismiss.autofocus=!keyboard;
  showCurrentBook();
  if(!shelf.open)shelf.showModal();
  mountJackets(shelf);
  shelf.dispatchEvent(new Event('display-dates'));
  const selected=matches.hidden&&(shelfOrder==='recent'?titles.firstChild:titles.querySelector('[aria-current=true]')||titles.firstChild);
  (keyboard?filter:selected||dismiss).focus({preventScroll:true});
  if(selected&&shelfOrder==='recent')titles.scrollTop=0;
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
function indexChapters(onlyIfReordered=false){
  if(!orderTiles()&&onlyIfReordered)return;
  document.querySelector('#title-total').textContent=titles.childElementCount+' titles';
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
  // Keep exact chapter titles ahead of incidental substring matches unless
  // explicitly comparing book lengths, where the numeric order is the point.
  if(shelfOrder!=='words'&&shelfOrder!=='duration')result.sort((a,b)=>score(a)-score(b));
  const list=document.createDocumentFragment();
  for(const r of result){
    const {title,author,aliases}=books.get(r.slug);
    const row=document.createElement('tr'),book=row.insertCell(),by=row.insertCell(),chapter=row.insertCell();
    const button=document.createElement('button'),byline=document.createElement('small');
    button.type='button';button.dataset.book=r.slug;
    markMatches(button,title,tokens,aliases);
    button.setAttribute('aria-label',r.ch?'Open '+r.label+' in '+title+' by '+author:'Open '+title+' by '+author);
    if(books.get(r.slug).text){
      const comic=books.get(r.slug).comic;
      button.setAttribute('aria-label',button.getAttribute('aria-label')+(comic?', '+(comic.format||'Comic')+', no audio':', text only'));
    }
    if(r.ch)button.dataset.chapter=r.ch;
    by.className='result-author';by.dataset.field=byline.dataset.field='author';
    markMatches(by,author,tokens);
    byline.append('by ',...Array.from(by.childNodes,n=>n.cloneNode(true)));
    const art=document.createElement('span');art.className='jacket';art.dataset.field='cover';
    const notes=document.createElement('span');notes.className='book-notes';
    labelBook(r.slug,notes);
    const details=document.createElement('span');details.className='book-stats';
    facts(r.slug,details,'span');
    button.prepend(art);
    book.append(button,byline,notes,details);
    facts(r.slug,row,'td');
    chapter.classList.add('chapter-name');
    if(r.ch)markMatches(chapter,r.label,tokens);
    else{chapter.textContent='Whole book';chapter.classList.add('whole-book')}
    row.onclick=()=>switchBook(r.slug,r.ch?{ch:r.ch}:null,true);
    list.append(row);
  }
  resultRows.append(list);
  if(shelf.open)mountJackets(resultRows);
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
function addTile(id,{title,author,comic},first=false){
  const b=document.createElement('button');b.type='button';b.dataset.book=id;
  if(comic)b.dataset.comic='true';
  const art=document.createElement('span');art.className='jacket';art.dataset.field='cover';
  const name=document.createElement('span');name.className='book-title';name.textContent=title;
  const by=document.createElement('small');by.dataset.field='author';by.textContent=author;
  const notes=document.createElement('span');notes.className='book-notes';labelBook(id,notes);
  const stats=document.createElement('span');stats.className='book-stats';facts(id,stats,'span');
  b.append(art,name,by,notes,stats);
  b.onclick=()=>switchBook(id,null,true);
  if(first)titles.prepend(b);else titles.append(b);
  if(shelf.open&&showCovers())art.append(jacket(document,id));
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
    rows.push({id,title:b.title,author:b.authors,transcript:b.transcript,coverage:b.coverage,words:b.words,duration:b.duration,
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
  if(shelf.open)showCurrentBook();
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
// Shared with the Audiobooks shelf. Lock the first clear axis for any pointer
// so crossing the other axis mid-gesture never changes the adjustment.
function readerDragSteps(drag, event, pixels) {
  const x = event.clientX - drag.x, up = drag.y - event.clientY;
  const distance = Math.hypot(x, up);
  if (distance > 4) drag.moved = true;
  if (!drag.axis) {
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
  control.title='Playback speed: drag right or up to increase, left or down to decrease';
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
// Walk the displayed word order, not the alignment IDs. They can skip
// numbers, and a packet can contain more than one chapter.
function nearestSeekWord(reader,word){
  const d=reader.ownerDocument,filter=d.defaultView.NodeFilter;
  const chapter=word.closest('.book-part,[data-annotation-document]')||reader;
  const interactive='a,button,input,select,textarea,summary,[role="button"],[contenteditable=true]';
  const walk=()=>{
    const walker=d.createTreeWalker(chapter,filter.SHOW_ELEMENT,node=>
      node.matches('[data-w],[id^="section-"]')?filter.FILTER_ACCEPT:filter.FILTER_SKIP);
    walker.currentNode=word;
    return walker;
  };
  const left=walk(),right=walk();
  let earlier=word,later=word;
  while(earlier||later){
    earlier=earlier&&left.previousNode();
    later=later&&right.nextNode();
    if(earlier?.id.startsWith('section-'))earlier=null;
    if(later?.id.startsWith('section-'))later=null;
    for(const node of [earlier,later]){
      if(node?.classList.contains('timed')&&!node.closest(interactive))return node;
    }
  }
  return null;
}
function mountWordFallback(reader){
  const win=reader.ownerDocument.defaultView;
  reader.addEventListener('click',e=>{
    if(e.defaultPrevented||e.button!==0||win.document.documentElement.hasAttribute('data-ab-reading')||
       e.target.closest('.timed,a,button,input,select,textarea,summary,[role="button"],[contenteditable=true]'))return;
    const word=e.target.closest('[data-w]');
    if(!word||!win.getSelection()?.isCollapsed)return;
    const target=nearestSeekWord(reader,word);
    if(!target)return;
    // Preserve the original pointer coordinates for the edition's drag
    // guard. Its timed click already handles audio offsets, play and resume.
    // Don't mark the untimed word as narrated or change the timing map.
    e.stopPropagation();
    target.dispatchEvent(new win.MouseEvent('click',e));
  });
}
function mountNarration(d){
  const win=d.defaultView, api=win.readerApi, audio=d.querySelector('audio');
  const reader=d.getElementById('reader');
  if(!api&&!win.findWord)return;
  // Single-file readerApi editions already have a native nearest-word seek.
  if(!api)mountWordFallback(reader);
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
    size.title='Text size: drag right or up to increase, left or down to decrease';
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

// Only a known text-only tail means an unfinished recording. Unmatched
// timestamps and uncached audio do not reduce the narrated word count.
function narrationCoverage(w,rows){
  const through=rows.findIndex(row=>row[1]===Infinity);
  if(through<1||typeof w.partForBlock!=='function')return;
  let narrated=0,total=0;
  const parts=new Set();
  for(let i=0;i<rows.length;i++){
    const part=w.partForBlock('section-'+(i+1));
    if(!Number.isSafeInteger(part?.words)||part.words<0)return;
    if(i<through ? part.textOnly : !part.textOnly||rows[i][1]!==Infinity)return;
    if(parts.has(part))continue;
    parts.add(part);
    total+=part.words;
    if(!part.textOnly)narrated+=part.words;
  }
  if(!narrated||narrated>=total)return;
  const rounded=Math.round(100*narrated/total);
  const pct=rounded===0?'<1':rounded===100?'>99':rounded;
  return {pct,narrated,total,through};
}
function mountSettings(d,slug,panel,offline,rows){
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
  const coverage=!text&&narrationCoverage(d.defaultView,rows);
  if(coverage){
    const {pct,narrated,total,through}=coverage;
    const label=pct+'% narrated \u00b7 ';
    function caption(el,detail){
      if(!el)return;
      const group=d.createElement('div'),status=d.createElement('small');
      group.className='ab-narration-info';
      status.textContent=label+detail;
      el.replaceWith(group);group.append(el,status);
    }
    caption(example,'Through ch. '+through+' of '+rows.length);
    caption(d.getElementById('contents-heading'),narrated.toLocaleString('en-US')+' of '+total.toLocaleString('en-US')+' words');
  }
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
// Positions have their own merge clock. A history snapshot is not a resume
// position: its last interval can predate a deliberate backward seek.
function createPlaceSync(paired,request,recheck,report){
  const local='audiobooks:bookmarks:v1:';
  const scope=p=>p?.places?'audiobooks:places:v1:'+p.tag+':'+p.epoch:'';
  const id=r=>r[0]+'/'+r[1];
  const key=slug=>slug==='unsong'?'tachylexics-unsong-ten-v1':slug+'-web-reader-v1';
  const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}};
  const state=k=>read(k,{rows:[],pending:[]});
  const matches=(p,s)=>p?.places&&s?.tag===p.tag&&s.epoch===p.epoch;
  let session=null,activeBook=null,running=false,again=false,alarm,lastPull=0,failure='',summary='';
  function save(k,value){
    try{localStorage.setItem(k,JSON.stringify(value));return true}
    catch{failure='Not enough local storage to save places.';report();return false}
  }
  function queue(entries){
    const k=scope(paired());
    if(!k||!entries.length)return false;
    const s=state(k),pending=new Map(s.pending.map(r=>[id(r),r]));
    const current=new Map(s.rows.map(r=>[id(r),r]));
    let changed=false;
    for(const r of entries){
      const old=pending.get(id(r))||current.get(id(r));
      if(old&&old[4]>=r[4])continue;
      pending.set(id(r),r);changed=true;
    }
    return changed&&save(k,{rows:s.rows,pending:[...pending.values()]});
  }
  function all(slug){
    const marks=new Map();
    const add=r=>{if(r[0]===slug&&(!marks.has(r[1])||marks.get(r[1])[4]<=r[4]))marks.set(r[1],bookMark(r))};
    for(const r of nativeMarks(slug))add(r);
    for(const r of read(local+slug,[]))add(r);
    const p=paired();
    if(matches(p,session)||p?.places&&!navigator.onLine){
      const s=state(scope(p));
      for(const r of s.rows)add(r);
      for(const r of s.pending)add(r);
    }
    return marks;
  }
  function nativeMarks(slug,saved=read(key(slug),{})){
    return (Array.isArray(saved.importedPlaces)?saved.importedPlaces:[])
      .filter(m=>typeof m?.id==='string'&&m.id.length&&m.id.length<=180&&!/[\x00-\x1f]/.test(m.id)&&
        typeof m.label==='string'&&m.label.length<=640&&Number.isFinite(m.time)&&m.time>=0&&m.time<=30000000)
      .map(m=>[slug,'i:'+m.id,'',Math.round(m.time*1000),0,m.label]);
  }
  // Migrate only the native clock and imported marks, not the reader's
  // preferences, text selection, search history or other local storage.
  function seed(){
    const recent=new Map(),changes=[];
    for(const r of listeningLog.records())if(!r.sleep&&Number.isSafeInteger(r.end)&&r.end<=Date.now())
      recent.set(r.slug,Math.max(recent.get(r.slug)||0,r.end));
    for(const [slug,b] of books){
      if(b.text)continue;
      importGroupPlace(slug);
      const saved=read(key(slug),{}),seconds=saved.weeks?.book?.time;
      if(Number.isFinite(seconds)&&seconds>0&&seconds<=30000000)
        changes.push([slug,'','',Math.round(seconds*1000),recent.get(slug)||0,'']);
      changes.push(...nativeMarks(slug,saved),...read(local+slug,[]));
    }
    queue(changes);
  }
  async function exchange(force=false){
    const p=paired(),k=scope(p);
    if(!k||!navigator.onLine)return;
    if(!matches(p,session)){recheck();return}
    if(running){again=true;return}
    const pending=state(k).pending;
    if(!force&&!pending.length&&Date.now()-lastPull<3000)return;
    const changes=[];
    let bytes=0;
    for(const r of pending){
      bytes+=new TextEncoder().encode(JSON.stringify(r)).length+1;
      if(bytes>48000)break;
      changes.push(r);
    }
    running=true;
    clearTimeout(alarm);
    try{
      const result=await request(p.device,{action:'places',tag:p.tag,epoch:p.epoch,changes},session.csrf,true);
      if(k!==scope(paired())||!matches(p,session))return;
      if(!result.ok||!Array.isArray(result.places))throw Error('Places unavailable');
      // A pause, marker or rewind may happen while the request is in flight.
      // Acknowledge only the precise edits sent in this batch.
      const sent=new Map(changes.map(r=>[id(r),r[4]]));
      const remaining=state(k).pending.filter(r=>sent.get(id(r))!==r[4]);
      if(!save(k,{rows:result.places,pending:remaining}))return;
      const positions=result.places.filter(r=>!r[1]).length;
      const bookmarks=result.places.filter(r=>r[1]&&r[3]!==null).length;
      summary=positions+' position'+(positions===1?'':'s')+' and '+bookmarks+' bookmark'+(bookmarks===1?'':'s')+' synced.';
      lastPull=Date.now();failure='';report();
      activeBook?.refresh();
      if(remaining.length)again=true;
    }catch(e){
      if(k!==scope(paired()))return;
      failure='Places are not synced yet. Saved changes will retry.';report();
      if([401,403,410].includes(e.status)){session=null;recheck()}
      else if(![413,422].includes(e.status))alarm=setTimeout(()=>exchange(true),30000);
    }finally{
      running=false;
      if(again){again=false;exchange(true)}
    }
  }
  function connected(next){
    if(!next||next.tag!==session?.tag||next.epoch!==session?.epoch){
      lastPull=0;failure='';summary='';
    }
    session=next;
    if(matches(paired(),next))exchange();
    else activeBook?.refresh();
  }
  function checkpoint(slug,packet,ms,at){
    if(scope(paired())&&queue([[slug,'',packet,ms,at,'']]))exchange();
  }
  function bookmark(r){
    const k=local+r[0],own=read(k,[]).filter(b=>b[1]!==r[1]);
    if(!save(k,[...own,r]))return false;
    if(queue([r]))exchange();
    return true;
  }
  window.addEventListener('storage',e=>{
    if(e.key&&[scope(paired()),local+activeSlug].includes(e.key))activeBook?.refresh();
  });
  return {seed,connected,exchange,all,queue,nativeMarks,checkpoint,bookmark,
    summary:()=>summary,error:()=>failure,
    mount(book){activeBook=book;book.refresh();exchange()}};
}
let placeSync;
function mountPlaces(d,slug,rows,spot){
  const w=d.defaultView,api=w.readerApi,audio=d.querySelector('audio');
  const clock=api?.globalCurrentTime||w.bookTime||w.playbackPosition;
  if(!clock||!audio)return;
  const packet=()=>'';
  const here=()=>!closed&&w.frameElement?.isConnected;
  const stamp=ms=>{
    const sec=Math.floor(ms/1000),min=Math.floor(sec/60),two=n=>String(n).padStart(2,'0');
    return (min>=60?Math.floor(min/60)+':'+two(min%60):min)+':'+two(sec%60);
  };
  const point=()=>Math.round(clock()*1000);
  const ready=()=>!audio.error&&!audio.seeking&&audio.readyState>0&&!audio.ended;
  let closed=false,playing=false,explicit=!!spot,restoring=false,seen=-1,anchor=point(),intent=0;
  let lastSent='',busyUntil=0,revisit;
  const chapter=(p,ms)=>p?-1:rows.findLastIndex(([,at])=>at<=ms/1000+.01);
  function checkpoint(chosen=false){
    if(!here()||restoring||(!chosen&&(!playing||!ready())))return;
    const ms=point(),p=packet();
    if(!Number.isSafeInteger(ms)||ms<0||audio.ended)return;
    const value=p+':'+ms;
    if(value===lastSent)return;
    anchor=ms;lastSent=value;explicit=false;seen=Math.max(seen+1,Date.now());
    placeSync.checkpoint(slug,p,ms,seen);
  }
  const manual=()=>{intent=Date.now()+3500};
  d.addEventListener('pointerdown',manual,true);
  d.addEventListener('keydown',manual,true);
  d.querySelector('#ab-chapter-seek')?.addEventListener('change',()=>{
    manual();checkpoint(true);
  });
  audio.addEventListener('playing',()=>{playing=true;anchor=point();explicit=false});
  audio.addEventListener('timeupdate',()=>{
    if(!audio.paused&&playing&&Math.abs(point()-anchor)>=60000)checkpoint();
  });
  audio.addEventListener('seeked',()=>{
    if(!restoring&&Date.now()<intent&&Date.now()>busyUntil&&ready())checkpoint(true);
  });
  audio.addEventListener('pause',()=>{checkpoint();playing=false});
  d.addEventListener('visibilitychange',()=>{if(d.hidden)checkpoint()});
  w.addEventListener('pagehide',()=>checkpoint());
  const tick=w.setInterval(()=>{
    if(!d.hidden&&audio.paused&&!d.documentElement.hasAttribute('data-ab-reading'))placeSync.exchange();
  },60000);
  d.addEventListener('ab:unmount',()=>{checkpoint();closed=true;w.clearInterval(tick);w.clearTimeout(revisit)},{once:true});

  async function jump(entry,chosen){
    const [,,p,ms]=entry,t=ms/1000,n=chapter(p,ms);
    const last=api?.tracks?.at(-1);
    const end=Number(last?.end)||Number(last?.start)+Number(last?.duration)||Number(d.getElementById('seek')?.max);
    if(!here()||n<0||!Number.isFinite(t)||t<0||!(end>0)||t>=end-.1)return false;
    restoring=true;
    try{
      if(api){api.setUserDetached(false);api.seekAudioTo(t,true,chosen?!audio.paused:false)}
      else w.seek(t);
      if(!here())return false;
      anchor=ms;intent=0;busyUntil=Date.now()+500;
      const part=w.sliceAt?.(t);
      if(part&&!part.rows)await w.mount(part);
      if(here()&&Math.abs(point()-ms)<1500)d.dispatchEvent(new w.Event('ab:return'));
      return true;
    }catch{return false}
    finally{restoring=false}
  }
  const list=d.querySelector('#chapter-list');
  const panel=d.createElement('details'),summary=d.createElement('summary'),marks=d.createElement('div');
  panel.className='ab-bookmarks';
  const make=(text,fn)=>{
    const b=d.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;return b;
  };
  const add=make('Bookmark current position',()=>{
    const ms=point();
    if(!Number.isSafeInteger(ms)||ms<0||audio.ended)return;
    const uuid=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    if(placeSync.bookmark([slug,'b:'+uuid,packet(),ms,Date.now(),'']))draw();
  });
  panel.append(summary,add,marks);
  const style=d.createElement('style');
  style.textContent=`
    #saved-places{display:none!important}
    .ab-bookmarks{margin:.35rem 0 .65rem;border-bottom:1px solid currentColor}
    .ab-bookmarks summary{display:list-item;cursor:pointer;line-height:44px;font-weight:600}
    .ab-bookmarks button{color:inherit;background:none;min-height:44px;white-space:normal;overflow-wrap:anywhere;
      border:0;text-align:left;padding:.3rem .55rem;font:inherit;cursor:pointer}
    .ab-bookmarks>button{color:var(--accent,currentColor);font-weight:600}
    .ab-bookmarks div div{display:flex;align-items:center}
    .ab-bookmarks div button:first-child{flex:1;min-width:0}
    .ab-bookmarks div button+button{min-width:44px;text-align:center}
  `;
  if(list){d.head.append(style);(d.querySelector('#saved-places,#chapter-details')||list).before(panel)}
  let lastDraw;
  function draw(items=placeSync.all(slug)){
    const saved=[...items.values()].filter(r=>r[1]&&r[3]!==null)
      .sort((a,b)=>chapter(a[2],a[3])-chapter(b[2],b[3])||a[3]-b[3]);
    const signature=JSON.stringify(saved);
    if(signature===lastDraw)return;
    lastDraw=signature;
    summary.textContent=saved.length?'Bookmarks ('+saved.length+')':'Bookmarks';
    marks.replaceChildren();
    for(const r of saved){
      const line=d.createElement('div'),n=chapter(r[2],r[3]);
      const label=(r[5]||rows[n]?.[0]||'Bookmark')+' · '+stamp(r[3]);
      line.append(make(label,async()=>{
        if(!await jump(r,true))return;
        d.querySelector('#schedule-dialog')?.close();d.querySelector('#menu-close')?.click();
        explicit=false;lastSent='';checkpoint(true);
      }));
      if(r[1].startsWith('b:')){
        const remove=make('\u00d7',()=>{
          if(!remove.dataset.confirm){remove.dataset.confirm='yes';remove.textContent='Remove?';return}
          if(placeSync.bookmark([slug,r[1],'',null,Math.max(Date.now(),r[4]+1),'']))draw();
        });
        remove.setAttribute('aria-label','Remove bookmark '+label);line.append(remove);
      }
      marks.append(line);
    }
  }
  async function refresh(){
    if(!here())return;
    const items=placeSync.all(slug),pos=items.get('');
    draw(items);
    // Incoming updates should never take over a playing tab, a shared
    // chapter/quote, an active scrub or a separate text-only reading place.
    if(!pos||explicit||!audio.paused||playing||api?.wantsPlayback?.()||d.hidden||
        d.documentElement.hasAttribute('data-ab-reading')||pos[4]<=seen)return;
    if(restoring||Date.now()<intent||d.querySelector('#ab-chapter-seek:active')){
      w.clearTimeout(revisit);
      revisit=w.setTimeout(refresh,Math.max(300,intent-Date.now()+20));return;
    }
    if(pos[2]===packet()&&Math.abs(pos[3]-point())<150){seen=pos[4];return}
    if(await jump(pos,false)){seen=pos[4];lastSent=''}
  }
  function importMarks(){
    if(placeSync.queue(placeSync.nativeMarks(slug)))placeSync.exchange();
    draw();
  }
  const imported=d.getElementById('places-list');
  if(imported)new w.MutationObserver(importMarks).observe(imported,{childList:true});
  w.addEventListener('reader:layout',()=>{if(!d.documentElement.hasAttribute('data-ab-reading')){intent=0;refresh()}});
  d.querySelector('#schedule-open,#menu-open')?.addEventListener('click',()=>{draw();placeSync.exchange()});
  placeSync.mount({refresh});
}
function bindHistorySync(panel,repaint){
  const binding='audiobooks:history-sync:v1',identity='audiobooks:history-browser:v1';
  const preference='audiobooks:sync-choice:v1',intent='audiobooks:signing-in';
  const action=document.querySelector('#sync-action'),state=panel.querySelector('#sync-state');
  const toggle=action.querySelector('#sync-toggle'),login=action.querySelector('#sync-login');
  const erase=panel.querySelector('#history-erase');
  let account=null,others=[],linked=false,serial=0,timer,refreshTimer,retry=0,pending=false;
  const read=k=>{
    try{return JSON.parse(localStorage.getItem(k))}catch{return null}
  };
  const paired=()=>read(binding);
  let notice='',problem=false;
  placeSync=createPlaceSync(paired,request,()=>queue(100),()=>render());
  const visible=()=>(panel.open||needsListens())&&!document.hidden;
  function moveControl(){
    const inHistory=panel.open;
    document.getElementById(inHistory?'close-history':'open-history').before(action);
    login.href='/account/login.php?return='+encodeURIComponent('/library/?start=library'+(inHistory?'&history=1':''));
  }
  login.onclick=()=>{
    try{sessionStorage.setItem(intent,String(Date.now()))}catch{}
  };
  function render(){
    const enabled=paired();
    login.hidden=account?.signedIn!==false||!!enabled;
    toggle.hidden=!login.hidden;
    toggle.disabled=!enabled&&(pending||!account?.signedIn&&!problem);
    const warn=problem||!!placeSync.error()||!navigator.onLine;
    const complete=!!placeSync.summary()&&(!visible()||linked);
    const status=notice||placeSync.error()||(!navigator.onLine?'Offline. Changes are saved locally.':
      enabled?(complete?placeSync.summary():'Syncing…'):account?.signedIn?'Sync is off on this browser.':
      account?'Sign in with Google to sync your library.':'Checking sign-in…');
    const description=account?.signedIn?account.label+' · '+status:status;
    toggle.dataset.mode=warn?'warn':enabled?(complete?'on':'checking'):account?'off':'checking';
    toggle.setAttribute('aria-pressed',String(!!enabled));
    toggle.title=(enabled?'Turn off sync':account?.signedIn?'Sync history, positions and bookmarks':problem?'Retry sign-in check':'Checking sign-in')+'\n'+description;
    state.textContent=description;
    erase.hidden=!account?.saved;
    erase.disabled=pending;
  }
  function forget(keepAccount=false){
    clearTimeout(refreshTimer);
    if(!keepAccount)account=null;
    others=[];linked=false;notice='';problem=false;
    updateLastHeard();
    delete erase.dataset.confirm;erase.textContent='Delete synced history and places';
    placeSync.connected(null);
    render();
    if(panel.open)repaint();
  }
  function remember({tag,epoch},enabled){
    localStorage.setItem(preference,JSON.stringify({tag,epoch,enabled}));
  }
  function stop(){
    serial++;clearTimeout(timer);pending=false;
    remember(paired(),false);
    localStorage.removeItem(binding);
    forget(true);queue(0);
  }
  function shouldConnect(session){
    const pref=read(preference);
    if(pref)return pref.enabled&&pref.tag===session.tag&&pref.epoch===session.epoch;
    // A device ID without a pairing was the previous UI's explicit Stop.
    if(localStorage.getItem(identity)||session.epoch!=='initial')return false;
    let loginAt=0;
    try{loginAt=Number(sessionStorage.getItem(intent));sessionStorage.removeItem(intent)}catch{}
    if(loginAt&&Date.now()-loginAt<600000)return true;
    // Do not silently adopt pre-existing local data on someone else's
    // browser just because another app signed in for the first time.
    if(listeningLog.records().length||listeningLog.imported().length)return false;
    return !Object.keys(localStorage).some(k=>{
      if(k.startsWith('audiobooks:bookmarks:v1:'))return !!read(k)?.length;
      if(['antimemetics.w01.v1-position','threeWorlds.audio.v1-position'].includes(k))return read(k)>0||!!read(k+'-writer');
      if(!k.endsWith('-web-reader-v1')&&k!=='tachylexics-unsong-ten-v1'&&k!=='readalong-metropolitan-man-seven-v1')return false;
      const saved=read(k);
      return saved?.importedPlaces?.length||Object.values(saved?.weeks||{}).some(w=>w?.time>0);
    });
  }
  async function request(device,body,csrf,keepalive=false){
    const headers={Accept:'application/json'};
    if(device)headers['X-History-Browser']=device;
    if(body){
      headers['Content-Type']='application/json';
      headers['X-CSRF-Token']=csrf;
    }
    const res=await fetch('/audiobooks/history.php',{credentials:'same-origin',redirect:'error',cache:'no-store',
      referrerPolicy:'no-referrer',method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,keepalive,
      signal:AbortSignal.timeout(12000)});
    if(!res.ok)throw Object.assign(Error('History unavailable'),{status:res.status});
    return res.json();
  }
  function queue(delay=1200){
    clearTimeout(timer);
    timer=setTimeout(()=>run(),delay);
  }
  async function run(action='check'){
    if(pending){if(action==='check')queue(900);return}
    const show=visible(),pair=paired(),previous=account;
    if(!navigator.onLine){
      forget();render();return;
    }
    const ticket=++serial;
    pending=true;notice='';problem=false;render();
    let note='';
    try{
      let device=pair?.device||localStorage.getItem(identity);
      const session=await request(device);
      if(ticket!==serial)return;
      const expected=action==='check'?pair:previous;
      const changed=expected&&(!session.signedIn||expected.tag!==session.tag||expected.epoch!==session.epoch);
      if(changed||!session.signedIn){
        if(pair){
          remember(pair,!session.signedIn&&!!pair.places);
          localStorage.removeItem(binding);
        }
        forget();account=session;
        if(changed&&session.signedIn)note='Account or sync changed. Sync is off.';
        return;
      }
      account=session;
      const {tag,epoch,revision,csrf}=session;
      if(action==='erase'){
        const reply=await request(device,{action:'erase',tag,epoch,confirm:'erase synced listening history'},csrf);
        if(ticket!==serial||!reply.ok)return;
        remember({tag,epoch:reply.epoch},false);localStorage.removeItem(binding);
        forget();account={...session,epoch:reply.epoch,saved:false,revision:''};
        note='Synced copies deleted. Local history kept.';
        return;
      }
      if(pair&&!pair.places){
        remember(pair,false);localStorage.removeItem(binding);forget(true);return;
      }
      if(!pair){
        if(action==='connect' ? !previous?.signedIn : !shouldConnect(session))return;
        if(paired())return;
        if(!device){
          device=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
          localStorage.setItem(identity,device);
        }
      }
      if(!pair){
        remember(session,true);
        localStorage.setItem(binding,JSON.stringify({tag,epoch,device,places:true}));
        placeSync.seed();
        loadPersonal()?.then(()=>{
          const current=paired();
          if(current?.tag===tag&&current.epoch===epoch){placeSync.seed();placeSync.exchange()}
        });
      }
      placeSync.connected(session);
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
          if(panel.open)repaint();
          updateLastHeard(others);
          // Refresh an open dashboard, never poll in a background reader.
          clearTimeout(refreshTimer);
          refreshTimer=setTimeout(()=>{if(panel.open&&visible()&&paired())run()},60000);
        }
      }
      retry=0;
    }catch(e){
      if(ticket!==serial)return;
      forget();problem=true;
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
      if(ticket===serial){
        pending=false;notice=note;render();
        if(!show&&visible()&&paired()&&!problem)queue(0);
      }
    }
  }
  toggle.onclick=()=>{if(paired())stop();else run(account?.signedIn?'connect':'check')};
  erase.onclick=()=>{
    if(!erase.dataset.confirm){erase.dataset.confirm='yes';erase.textContent='Confirm deletion on all devices';return}
    delete erase.dataset.confirm;erase.textContent='Delete synced history and places';run('erase');
  };
  const changed=()=>{if(needsListens())updateLastHeard(others);if(paired())queue()};
  const reset=()=>{
    serial++;pending=false;retry=0;forget();queue(100);
  };
  window.addEventListener('storage',e=>{
    if(!e.key||e.key===binding)reset();
    else if(visible()&&(e.key.startsWith('audiobooks:listening:')||e.key.startsWith('audiobooks:audible-summary:')||
      e.key==='audiobooks:last-played:v1'))changed();
  });
  window.addEventListener('online',reset);
  window.addEventListener('offline',reset);
  window.addEventListener('focus',()=>{if(visible())reset();else queue(100)});
  window.addEventListener('pageshow',e=>{if(e.persisted)reset()});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(panel.open||needsListens())forget();if(paired())queue(0)}
    else reset();
  });
  function dates(){
    updateLastHeard(others);
    if(!visible()){clearTimeout(refreshTimer);others=[];linked=false}
    else if(paired()&&!linked)queue(0);
  }
  shelf.addEventListener('display-dates',dates);
  shelf.addEventListener('close',dates);
  panel.addEventListener('close',()=>{moveControl();clearTimeout(refreshTimer);dates()});
  window.addEventListener('ab:history-changed',changed);
  queue(0);
  return {open(){moveControl();render();queue(0)},changed,rows:()=>combinedHistory(others),linked:()=>linked};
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
  const example=mountSettings(d,slug,panel,offline,rows);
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
const dockReady=fetch('/audiobooks/dock.css?v=0760c790bd25',{priority:'high'})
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
let checkedShelf=0,checkingShelf,usingShelf=false,hiddenSince=0,retriedWorker='';
const loadedWorker=new URL(shelfWorker,location.href).href;
const reloadKey='library:shell-reload:v1';
// Don't tear down a book, search or listening session once someone has
// started using it. Reconsider on a later visit, even to the same Android tab.
function protectSession(d){
  const keep=()=>{usingShelf=true};
  for(const type of ['pointerdown','keydown','wheel','touchstart','input','play'])
    d.addEventListener(type,keep,{capture:true,passive:true});
}
protectSession(document);
async function useInstalledShelf(){
  const controller=navigator.serviceWorker?.controller;
  if(!controller||controller.scriptURL===loadedWorker||usingShelf||document.hidden)return;
  const cached=await caches.match('/library/',{cacheName:'audiobooks:library-shell:v1'});
  const pin=cached&&(await cached.text()).match(/data-worker="([^"]+)"/)?.[1];
  if(!pin||new URL(pin,location.href).href!==controller.scriptURL||
     controller!==navigator.serviceWorker.controller||usingShelf||document.hidden)return;
  const d=active?.contentDocument;
  if(d?.querySelector('dialog[open]')||d?.querySelector('audio')?.paused===false||
     d?.getSelection()?.isCollapsed===false||active&&shelf.open||
     document.querySelector('dialog[open]:not(#library)')||filter.value)return;
  // One automatic handoff per target, even if a browser restores stale HTML.
  if(sessionStorage.getItem(reloadKey)===controller.scriptURL)return;
  sessionStorage.setItem(reloadKey,controller.scriptURL);
  location.reload();
}
if('serviceWorker' in navigator){
  try{
    if(sessionStorage.getItem(reloadKey)===loadedWorker){
      sessionStorage.removeItem(reloadKey);
      checkedShelf=Date.now();
    }
  }catch{}
  navigator.serviceWorker.addEventListener('controllerchange',()=>useInstalledShelf().catch(()=>{}));
}
async function refreshShelf(force=false){
  if(!navigator.serviceWorker||!navigator.onLine)return;
  if(checkingShelf)return checkingShelf;
  if(!force&&Date.now()-checkedShelf<60000)return;
  checkedShelf=Date.now();
  checkingShelf=checkShelf().finally(()=>{checkingShelf=null});
  return checkingShelf;
}
async function checkShelf(){
  const first=!navigator.serviceWorker.controller;
  let worker=shelfWorker;
  if(!first){
    const page=await fetch('/library/?shelf-update='+checkedShelf,{cache:'no-store',priority:'low',signal:AbortSignal.timeout(8000)});
    if(!page.ok||page.redirected)return;
    const html=await page.text();
    const next=html.match(/data-worker="((?:\/library\/|\.\/)?sw\.js\?v=[a-f0-9]+)"/)?.[1];
    if(!next)return;
    const pin=html.match(/data-text-shelf="([a-f0-9:]+)"/)?.[1];
    if(pin)offlineLibrary.offer(pin);
    worker=next;
    const target=new URL(worker,location.href).href;
    if(target===navigator.serviceWorker.controller?.scriptURL)return useInstalledShelf();
    // Registration can resolve before installation fails. Retry one missed
    // handoff per version, not every time a slow connection drops a packet.
    if(retriedWorker!==target){
      retriedWorker=target;
      setTimeout(async()=>{
        if(target===navigator.serviceWorker.controller?.scriptURL)return;
        if(document.hidden||!navigator.onLine){checkedShelf=0;return}
        const reg=await navigator.serviceWorker.getRegistration().catch(()=>null);
        if(reg?.installing?.scriptURL!==target&&reg?.waiting?.scriptURL!==target)
          refreshShelf(true).catch(()=>{});
      },6000);
    }
  }
  await navigator.serviceWorker.register(worker,{updateViaCache:'none'});
  // Refresh only our old navigation worker, never an edition or another app.
  if(first){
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
    fallback.hidden=true;if(fromShelf)shelf.close();placeSync.exchange(true);return;
  }
  const rows=chapters?.[slug]||[];
  const {title}=books.get(slug);
  importGroupPlace(slug);
  const route=(groupEditions.has(slug)?'/audiobooks/editions/':
    books.get(slug).podcast?'/audiobooks/':personalId.test(slug)?privateBase:'/')+slug+'/';
  const force=spot?.player;
  if(force)spot=null;
  // Film text and cues are one immutable file. Use the same full reader on
  // both paths so an offline search never downgrades it to unadorned prose.
  const film=books.get(slug).prose?.film;
  let offline=!film&&!!spot?.saved;
  if(!film&&!force&&!offline&&!navigator.onLine){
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
    if(!film&&!offline&&!force&&offlineLibrary.volume(slug)){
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
      protectSession(d);
      decorate(d,slug,mountedRows,offline);
      if(offline)offlineLibrary.mount(d,slug,edition,spot);
      else if(comic)comicReader.mount(d,slug,spot);
      else if(text)bookText.prepare(d,slug,edition,spot);
      if(books.get(slug).prose){
        const ink=d.createElement('style');
        ink.textContent='.ab-text #reader p{white-space:pre-line;overflow-wrap:anywhere}';d.head.append(ink);
      }
      if(!offline&&history.state?.savedText)history.replaceState({...history.state,savedText:null},'');
      // A script search has its own exact paragraph target, not the chapter heading.
      const headingSpot=film&&spot?.hit?null:spot;
      if(!offline&&!comic)bookSpots.mount(d,slug,mountedRows,headingSpot,books.get(slug),()=>{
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
      if(!text)mountPlaces(d,slug,mountedRows,spot);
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
        if(url.searchParams.get('collection')==='films')url.searchParams.delete('collection');
        history.replaceState(history.state,'',url);
        if(!active)navigate();
      },{once:true});
      if(new URLSearchParams(location.search).get('collection')==='films'){
        filter.value='movie script';search();
      }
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
            let cue;
            if(e.filmAt){
              volume.film??=JSON.parse(utf.decode(await decode(volume.blob.slice(e.filmAt))));
              cue=volume.film[ch][first+idx][1]?.find(r=>r[1]>a&&r[0]<b);
            }
            yield {v,ch:ch+1,p:first+idx,a,b,cue,before:(a>66?'\u2026':'')+line.slice(Math.max(0,a-66),a),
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
  // GEB's page files are independent of the immutable text catalogue.
  const illustrated=comicReader.archive;
  let illustratedReady=false,illustratedProgress='',removing=false;
  const complete=()=>state.active===version&&illustratedReady;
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
    const pagesReady=enabled()&&await illustrated.ready().catch(()=>false);
    if(state!==current)return;
    illustratedReady=pagesReady;
    illustratedProgress='';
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
    if(clear){removing=true;received=0;illustratedReady=false;illustratedProgress='';activate(null)}
    channel?.postMessage(action);
    if(clear){
      const remove=async()=>{
        if((await get('state'))?.generation===generation)await illustrated.remove();
      };
      try{
        if(navigator.locks)await navigator.locks.request(name,remove);else await remove();
      }finally{removing=false}
    }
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
    for(const url of ['/library/',privateBase+publishedIndex,'/audiobooks/chapters.json?v=fa181e0a88ef','/audiobooks/dock.css?v=0760c790bd25']){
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
  }
  function start(){
    if(download||!enabled()||state.paused||complete()||!navigator.onLine)return;
    clearTimeout(retry);
    const next=target,generation=state.generation;
    const task=download=new AbortController();
    error='';update();
    const run=async()=>{
      const current=await get('state');
      task.signal.throwIfAborted();
      if(current?.generation!==generation||current?.active!==state.active||current?.target?.revision>next.revision)return restore();
      // Persist the newest observed revision before any transfer, including
      // a failed attempt. An older tab must resume it, never roll it back.
      if(!current.target||current.target.revision<next.revision){
        await write(generation,(_,s)=>{s.target=next;delete s.enabled;s.automatic=true});
      }
      if(current.active!==next.version){
        await save(generation,task.signal,next);
        channel?.postMessage('text-saved');
      }
      task.signal.throwIfAborted();
      if(!illustratedReady){
        illustratedProgress='Checking GEB';update();
        await illustrated.save(task.signal,(saved,count)=>{
          if(!task.signal.aborted){illustratedProgress='GEB '+saved+' / '+count;redraw?.()}
        });
        task.signal.throwIfAborted();
        if((await get('state'))?.generation!==generation)return restore();
        illustratedReady=true;illustratedProgress='';backoff=4000;
        channel?.postMessage('saved');
      }
    };
    const work=navigator.locks?navigator.locks.request(name,{signal:task.signal},run):run();
    work.catch(e=>{if(download===task){task.abort();failed(e)}})
      .finally(()=>{if(download===task){download=null;update()}});
  }
  function recheck(force=false){
    // UI revisions are independent of the optional offline text archive.
    if(!navigator.onLine)return;
    if(navigator.serviceWorker?.controller||enabled()||active||shelf.open)
      refreshShelf(force).catch(retryLater);
    start();
  }
  // Firefox may change navigator.onLine without delivering an online event
  // to a document restored from a service worker. Only sample the local flag
  // while visible. The network check runs at most every 15 minutes at idle.
  function monitorConnection(){
    if(!navigator.serviceWorker||document.hidden){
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
  ready.then(()=>{monitorConnection();recheck()});
  window.addEventListener('offline',connection);
  window.addEventListener('online',connection);
  document.addEventListener('visibilitychange',()=>{
    monitorConnection();
    if(document.hidden)hiddenSince=Date.now();
    else{
      if(hiddenSince&&Date.now()-hiddenSince>=60000&&!pending)usingShelf=false;
      hiddenSince=0;
      useInstalledShelf().catch(()=>{});
      if(online!==navigator.onLine)connection();
      else recheck();
    }
  });
  window.addEventListener('pageshow',e=>{
    if(!e.persisted)return;
    useInstalledShelf().catch(()=>{});
    if(db)restore().then(()=>recheck()).catch(failed);
    else recheck();
  });
  function settings(d,panel,slug,offline){
    const group=d.createElement('div'),toggle=d.createElement('button'),status=d.createElement('span');
    const remove=d.createElement('button'),open=d.createElement('button');
    group.className='ab-library-save';toggle.id='save-library';status.setAttribute('role','status');
    remove.textContent='Remove';remove.setAttribute('aria-label','Remove offline library including GEB');
    open.textContent=offline?'Open player':'Read saved text';
    open.onclick=()=>switchBook(slug,offline?{player:true}:{saved:true});
    remove.onclick=()=>choose('remove').catch(failed);
    toggle.onclick=()=>choose(download?'pause':complete()?'remove':'save').catch(failed);
    group.append(toggle,status,remove,open);
    (panel.querySelector('.ab-reserve')||panel.querySelector('.ab-display')).after(group);
    const style=d.createElement('style');
    style.textContent='.ab-library-save{display:flex;align-items:center;gap:0 10px;flex-wrap:wrap;border-top:1px solid var(--ab-edge);font:14px/1.4 "Avenir Next",sans-serif}.ab-library-save button{border:0;background:none;color:inherit;padding:0;min-height:44px;font:inherit;cursor:pointer}.ab-library-save button[hidden]{display:none}.ab-library-save button:first-child{font-weight:600;margin-right:auto;display:flex;align-items:center;gap:.45em}.ab-library-save button:first-child:before{content:"";width:.95em;height:.95em;border-radius:4px;border:1px solid currentColor}.ab-library-save button[aria-pressed=true]:before{background:var(--accent,currentColor);box-shadow:inset 0 0 0 3px var(--bg,Canvas)}.ab-library-save span{opacity:.78;font-size:.9em}.ab-library-save button:not(:first-child){text-decoration:underline;text-underline-offset:3px}';
    d.head.append(style);
    function render(){
      toggle.disabled=!db||removing;
      toggle.textContent=download?(info?'Pause update':'Pause saving'):enabled()&&!complete()?(info?'Resume update':'Resume saving'):'Offline library';
      toggle.setAttribute('aria-pressed',String(enabled()&&!state.paused));
      toggle.setAttribute('aria-label',toggle.textContent+' (all book text and illustrated GEB, no audio)');
      status.textContent=removing?'Removing...':!available?'Unavailable':error||(!enabled()?'Text + GEB \u00b7 '+mb(total+illustrated.bytes()):
        complete()?info?.editions.filter(e=>!e.lang).length+' books + GEB saved':
        (state.paused?'Paused \u00b7 ':'')+(state.active===version?illustratedProgress||'GEB pending':
          Math.min(99,Math.floor(received*100/total))+'% of '+mb(total)+' text'));
      remove.hidden=!enabled()||complete();
      const pages=slug==='geb'&&d.getElementById('page-reserve');
      if(pages)pages.hidden=enabled()||removing;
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
        if(book.prose?.film){
          heading.textContent+=' \u00b7 '+movieCues.label(book.prose,hit.cue);
          if(hit.cue)button.dataset.filmMs=hit.cue[2];
        }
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
    if(entry.film){
      if(start!==entry.filmAt)throw Error('Incomplete script');
      const tags=await decode(file.slice(start));
      for(const [i,section] of sections.entries()){
        if(tags[i].length!==section.blocks.length)throw Error('Incomplete captions');
        section.blocks=section.blocks.map((block,j)=>{
          const [tag,...cue]=tags[i][j];
          return [tag,block[1],...cue];
        });
      }
      return {format:'reading-prose/1',title,author,work:note,language,film:entry.film,sections,
        links:[['Caption edition',entry.film.source]],attribution:entry.film.attribution};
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
