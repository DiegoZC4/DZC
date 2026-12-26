'use strict';
const el=id=>document.getElementById(id);
const fmt=n=>Number(n).toLocaleString('en-US');
const titles={braid:'Braid',order:'Sinking Star',witness:'The Witness',channel:'Streams & demos',clip:'Clips',talk:'Talks & interviews',games:'Game recordings',videos:'YouTube',text:'Braid · Text appendix'};
const valid=new Set(Array.from(el('source').options,o=>o.value));
const box=el('query'),source=el('source'),chapter=el('chapter'),results=el('results');
let state={},controller,debounce;
function params(changes={}){
  const next={...state,...changes};
  return new URLSearchParams(Object.entries(next).filter(([,v])=>v));
}
function link(changes){return '?'+params(changes)}
function stamp(t){
  const h=Math.floor(t/3600);
  const m=Math.floor(t/60)%60;
  const pad=n=>String(n).padStart(2,'0');
  return (h?h+':'+pad(m):m)+':'+pad(Math.floor(t)%60);
}
function node(type,text,cls){
  const n=document.createElement(type);
  if(text)n.textContent=text;
  if(cls)n.className=cls;
  return n;
}
function target(a,href){
  a.href=href;
  if(href.startsWith('https://www.youtube.com/')){
    a.target='_blank';a.rel='noopener noreferrer';
  }
  return a;
}
function row(doc){
  const item=node('article');
  const line=node('div','','row'),title=node('h3');
  const video=!doc.ch;
  const dest=doc.found[0]?.url||doc.url;
  title.append(target(node('a',doc.title),dest));
  line.append(title,target(node('a',video?'YouTube ↗':'Read →','kind'),dest));
  const note=[doc.credit,doc.year||'',doc.seconds?stamp(doc.seconds):'',doc.mode];
  if(doc.hits)note.push(fmt(doc.hits)+(doc.hits===1?' match':' matches'));
  else if(state.q&&doc.mode!=='Title only')note.push('Title or source match');
  item.append(line,node('p',note.filter(Boolean).join(' · '),'meta'));
  for(const hit of doc.found){
    const a=target(node('a','','line'),hit.url);
    const span=node('span');
    if(hit.speaker)span.append(node('small',hit.speaker));
    const [left,mid,right]=hit.snippet;
    span.append(left,node('mark',mid),right);
    const t=node('time',hit.ms===null?'Read':stamp(hit.elapsed/1000));
    t.title=hit.ms===null?'Show passage':video?'Video time':'Time in this recording · '+stamp(hit.ms/1000)+' in chapter '+doc.ch;
    a.append(t,span);item.append(a);
  }
  if(!state.item&&doc.hits>doc.found.length){
    const a=target(node('a','View all '+fmt(doc.hits)+' matches →','more'),link({item:doc.uid,page:0}));
    a.dataset.next='';item.append(a);
  }
  return item;
}
function pager(total,size){
  const n=state.page,pages=Math.ceil(total/size);
  el('pager').hidden=pages<=1;
  el('page').textContent=fmt(n+1)+' / '+fmt(pages);
  for(const [name,to]of [['next',n+1],['prev',n-1]]){
    const a=el(name);
    a.dataset.next='';
    if(to<0||to>=pages){a.removeAttribute('href');a.setAttribute('aria-disabled','true')}
    else{a.href=link({page:to});a.removeAttribute('aria-disabled')}
  }
}
function update(data){
  const {items,total,size,counts,chapters}=data;
  const videos=counts.filter(t=>['clip','talk','channel'].includes(t.kind));
  const n=videos.reduce((v,t)=>v+Number(t.n),0),indexed=videos.reduce((v,t)=>v+Number(t.indexed),0);
  el('counts').textContent=fmt(indexed)+' captioned YouTube recordings and '+fmt(n-indexed)+' additional titles, plus 347 commentary tracks, 56 audio logs and 588 story scenes. This collection is a work in progress.';
  el('about').querySelector('summary').textContent=fmt(indexed)+' video transcripts · 3 games · Collection notes';
  el('chapterLabel').hidden=!chapters.length;
  chapter.replaceChildren(new Option('All chapters',''),...chapters.map((name,i)=>new Option((i+1)+'. '+name,String(i+1))));
  chapter.value=state.chapter;
  const selected=state.item;
  const count=selected?(items[0]?.hits||0):total;
  el('status').textContent=selected?fmt(count)+' matches':
    state.q?fmt(count)+(count===1?' result':' results'):
    (titles[state.source]||'All sources')+' · '+fmt(count);
  el('return').hidden=!selected;
  el('return').href=link({item:'',page:0});
  el('return').dataset.next='';
  if(items.length)results.replaceChildren(...items.map(row));
  else results.replaceChildren(node('p','No matches. Try a shorter phrase or choose a different source.'));
  pager(count,selected?10:size);
}
async function loadState(scroll=false){
  clearTimeout(debounce);
  if(controller)controller.abort();
  const local=controller=new AbortController();
  const q=new URLSearchParams(location.search);
  const group=valid.has(q.get('source'))?q.get('source'):'';
  state={q:(q.get('q')||'').trim().slice(0,100),source:group,
    chapter:['braid','order','witness'].includes(group)&&/^[1-9]\d?$/.test(q.get('chapter'))?q.get('chapter'):'',
    page:Math.min(9999,Math.max(0,parseInt(q.get('page'),10)||0)),item:q.get('item')||''};
  if(document.activeElement!==box||box.value.trim()!==state.q)box.value=state.q;
  source.value=state.source;
  el('back').href='/transcripts/'+(state.q?'?'+new URLSearchParams({q:state.q}):'');
  el('clear').hidden=!state.q&&!state.source&&!state.item&&!state.page;
  if(!['braid','order','witness'].includes(group))el('chapterLabel').hidden=true;
  el('status').textContent='Searching…';
  results.setAttribute('aria-busy','true');
  try{
    const res=await fetch('api.php?'+params(),{signal:local.signal});
    const data=await res.json();
    if(local!==controller)return;
    if(!res.ok)throw Error(data.error||'Search unavailable.');
    update(data);
  }catch(e){
    if(local!==controller||e.name==='AbortError')return;
    el('pager').hidden=el('return').hidden=true;
    el('status').textContent='Search unavailable';
    results.replaceChildren(node('p',e.message||'Please try again.'));
  }finally{if(local===controller)results.removeAttribute('aria-busy')}
  if(scroll&&local===controller)el('search').scrollIntoView({block:'start'});
}
function go(href,scroll=false,replace=false){
  if(replace)history.replaceState(null,'',href);
  else if(new URL(href,location.href).href!==location.href)history.pushState(null,'',href);
  loadState(scroll);
}
function search(replace=false){
  go(link({q:box.value.trim(),source:source.value,chapter:source.value===state.source?chapter.value:'',page:0,item:''}),false,replace);
}
el('search').addEventListener('submit',e=>{e.preventDefault();box.blur();search()});
box.addEventListener('input',e=>{
  clearTimeout(debounce);
  if(!e.isComposing)debounce=setTimeout(()=>search(true),430);
});
source.addEventListener('change',()=>search());
chapter.addEventListener('change',()=>search());
el('clear').onclick=()=>{go(location.pathname);box.focus()};
document.addEventListener('click',e=>{
  const a=e.target.closest('a[data-next][href]');
  if(a&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&e.button===0){e.preventDefault();go(a.href,true)}
});
window.addEventListener('popstate',()=>loadState());
loadState();
