(() => {
'use strict';
const $=id=>document.getElementById(id),Program=MeleteFullPracticeProgram,Deck=MeleteFullPracticeProjector;
const stage=$('stage'),slide=$('slide'),script=$('script'),jump=$('jump');
const ctx=document.createElement('canvas').getContext('2d');
const read=(name,options)=>fetch('../'+name,options);
const links=new Map();
let songs,pages,index=-1,selected,gesture;
const presenting=()=>document.body.classList.contains('presenting');
function fit(){
 const scale=Math.min(stage.clientWidth/960,stage.clientHeight/540);
 slide.style.setProperty('--scale',scale);
}
new ResizeObserver(fit).observe(stage);
function addLink(i,title,kind='',cue=null){
 const b=document.createElement('button'),small=document.createElement('small'),name=document.createElement('span');
 b.className=kind;name.textContent=title;
 if(cue){
  const icon=document.createElement('i');icon.dataset.lucide=cue.kind==='Silence'?'pause':'book-open';b.append(icon);
 }
 small.textContent=cue?Program.duration(cue):String(i+1);
 b.append(name,small);b.title=title+' · Slide '+(i+1);
 b.onclick=()=>go(i,true);
 $('order').append(b);
 jump.add(new Option(title+(cue?' · '+small.textContent:''),i));
 links.set(i,{button:b,title,cue,index:i});
}
function buildOrder(){
 const speeches=Program.items([...songs.values()]).filter(c=>c.kind);
 for(const [i,page] of pages.entries()){
  if(page.title){
   addLink(page.hidden?i+1:i,songs.get(page.songId).title);
   continue;
  }
  if(!page.cue)continue;
  const title=page.lines[0]?.[0][0];
  if(!title)continue;
  if(/^[IV]+\. /.test(title)){addLink(i,title,'season');continue;}
  const cue=speeches.find(c=>c.title===title);
  if(cue){
   addLink(i,cue.title,'break',cue);
   const silence=speeches.find(c=>c.after===cue.after&&c.kind==='Silence');
   if(silence&&!pages[i+1].lines.length)addLink(i+1,silence.title,'break',silence);
  }else if(title==='Afterparty')addLink(i,title);
 }
 lucide.createIcons();
}
function preview(on){
 const cue=selected?.cue;
 const visible=!!cue&&on&&!presenting();
 const page=pages[index];
 $('title').textContent=visible?'Speech preview':selected.title+(page.hidden?' · Hidden':!page.lines.length?' · Blackout':'');
 script.hidden=!visible;
 $('read').hidden=!cue||cue.kind==='Silence';
 $('read').setAttribute('aria-pressed',String(visible));
 if(cue)$('read').querySelector('span').textContent=visible?'Show slide':'Read · '+Program.duration(cue);
 if(visible){
  void Program.showReading(script,cue,read);
  script.focus({preventScroll:true});
 }else script.replaceChildren();
}
function go(i,openReading=false){
 if(!pages||!Number.isInteger(i)||!pages[i])return;
 index=i;
 const page=pages[i],{runs,fontSize}=Deck.layout(page,ctx);
 slide.style.fontSize=fontSize+'px';
 slide.replaceChildren();
 let line=document.createElement('div');
 for(const run of runs){
  const el=document.createElement(run.options.bold?'strong':'span');el.textContent=run.text;
  line.append(el);
  if(run.options.breakLine){slide.append(line);line=document.createElement('div');}
 }
 if(line.hasChildNodes())slide.append(line);
 const active=[...links.values()].reverse().find(link=>link.index<=index);
 if(selected!==active){
  selected?.button.removeAttribute('aria-current');
  selected=active;selected.button.setAttribute('aria-current','true');
  if(!presenting())selected.button.scrollIntoView({block:'nearest'});
 }
 jump.value=selected.index;
 $('prev').disabled=!index;$('next').disabled=index===pages.length-1;
 $('number').value=index+1;
 document.title=(index+1)+' · '+selected.title+' | Solstice slides';
 if(location.hash!=='#'+(index+1))history.replaceState(null,'','#'+(index+1));
 preview(openReading&&selected.cue?.kind==='Spoken');
 fit();
}
function step(d){
 if(!pages)return;
 let next=index+d;
 while(pages[next]?.hidden)next+=d;
 go(next);
}
function fromHash(){
 const i=Number(location.hash.slice(1))-1;
 go(Number.isInteger(i)&&pages[i]?i:0);
}
function exit(){
 document.body.classList.remove('presenting');
 if(document.fullscreenElement===stage)void document.exitFullscreen().catch(()=>{});
 selected?.button.scrollIntoView({block:'nearest'});
 $('present').focus({preventScroll:true});fit();
}
$('present').onclick=()=>{
 preview(false);
 if(pages[index].hidden)step(1);
 document.body.classList.add('presenting');
 stage.focus({preventScroll:true});fit();
 // iPhone and embedded browsers can use the same edge-to-edge layout without the fullscreen API.
 stage.requestFullscreen?.().catch(()=>{});
};
document.addEventListener('fullscreenchange',()=>{if(presenting()&&!document.fullscreenElement)exit();});
$('read').onclick=()=>preview(script.hidden);
jump.onchange=()=>{go(Number(jump.value),true);jump.blur();};
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('number').onfocus=e=>e.target.select();
$('number').onchange=e=>{
 const n=Number(e.target.value);if(Number.isInteger(n)&&pages[n-1])go(n-1);
 e.target.value=index+1;
};
$('number').onkeydown=e=>{if(e.key==='Enter')e.target.blur();};
window.addEventListener('hashchange',()=>{if(pages)fromHash();});
window.addEventListener('pagehide',()=>{if(selected?.cue?.personal)preview(false);});
document.addEventListener('keydown',e=>{
 if(!pages||e.metaKey||e.altKey||e.ctrlKey||e.target.closest('select,input'))return;
 if(e.key==='Escape'){
  if(presenting())exit();else if(!script.hidden)preview(false);
  return;
 }
 if(!script.hidden&&!['ArrowRight','ArrowLeft'].includes(e.key))return;
 if(e.key===' '&&e.target.closest('button'))return;
 switch(e.key){
  case 'ArrowRight':case 'PageDown':case ' ':step(1);break;
  case 'ArrowLeft':case 'PageUp':step(-1);break;
  case 'Home':go(0);break;
  case 'End':go(pages.length-1);break;
  default:return;
 }
 e.preventDefault();
});
stage.onpointerdown=e=>{if(e.isPrimary&&e.button===0){gesture=e;stage.setPointerCapture(e.pointerId);}};
stage.onpointercancel=()=>{gesture=null;};
stage.onpointerup=e=>{
 if(!gesture||gesture.pointerId!==e.pointerId)return;
 const dx=e.clientX-gesture.clientX,dy=e.clientY-gesture.clientY;
 gesture=null;
 if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.4){step(dx<0?1:-1);return;}
 if(Math.hypot(dx,dy)>12||!presenting())return;
 const x=e.clientX/stage.clientWidth;
 if(x>.42&&x<.58)exit();else step(x<.5?-1:1);
};
$('downloadSlides').onclick=async function(){
 this.disabled=true;$('status').textContent='Preparing PowerPoint…';
 try{
  const blob=await Deck.exportDeck(id=>songs.get(id),MeleteFullPracticeSinger);
  const a=document.createElement('a');
  a.download='2026-solstice-slides.pptx';a.href=URL.createObjectURL(blob);
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);$('status').textContent='';
 }catch{$('status').textContent='PowerPoint unavailable. Reload to try again.';}
 finally{this.disabled=false;}
};
async function start(){
 const r=await read('full-practice-slide-lyrics.json',{cache:'no-store'});
 if(!r.ok)throw Error('Lyrics unavailable');
 songs=new Map((await r.json()).songs.map(s=>[s.id,s]));
 pages=Deck.cards(songs,MeleteFullPracticeSinger);
 buildOrder();$('total').textContent=pages.length;
 $('number').disabled=$('present').disabled=false;
 $('status').textContent='';fromHash();
}
document.addEventListener('DOMContentLoaded',()=>{
 $('downloadSlides').disabled=!window.PptxGenJS;
});
start().catch(()=>{$('status').textContent='Could not load the deck. Reconnect and reload.';});
})();
