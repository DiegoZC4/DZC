/* Paginate the existing music nodes; their audio targets, selection and highlights stay attached. */
(function(root){
'use strict';
const content='.singer-columns,.prose-flow', anchors='.singer-line,.prose-measure,summary,.prose-insert';
function rhythmRuler(flow){
 const rows=[...flow.querySelectorAll('.singer-slide>:is(.singer-rhythm,.singer-rhythm-ending)')];
 if(!rows.length)return null;
 const lengths=rows.map(e=>Number(e.style.getPropertyValue('--system-eighths'))),eighths=Math.max(...lengths);
 const font=parseFloat(getComputedStyle(flow).fontSize),pad=parseFloat(getComputedStyle(rows[0].parentElement).paddingInlineStart)||0;
 const gap=font*.16,phrases=rows.map(row=>[...row.querySelectorAll('.singer-rhythm-slot')].map(el=>({
  el,at:Number(el.dataset.eighth),ink:el.firstElementChild.offsetWidth+1,clap:el.hasAttribute('data-on-clap')
 })));
 const inkWidth=words=>words.reduce((n,w,i)=>n+w.ink+(i?gap:0),0);
 const min=Math.max(font*.48,...phrases.map((words,i)=>inkWidth(words)/lengths[i]));
 let ideal=min;
 for(const words of phrases)words.slice(0,-1).forEach(({at,ink},i)=>{ideal=Math.max(ideal,(ink+gap)/(words[i+1].at-at));});
 let previous;
 return (width,fraction=1)=>{
  const room=Math.max(1,width-pad-2),step=Math.min(room/eighths,min+(ideal-min)*fraction);
  if(previous===step)return;previous=step;flow.style.setProperty('--rhythm-step',step+'px');
  for(const [i,words] of phrases.entries()){
   if(!words.length)continue;
   const span=lengths[i]*step,total=inkWidth(words),scale=Math.min(1,span/total);
   const prefix=[0];for(const w of words)prefix.push(prefix.at(-1)+(w.ink+gap)*scale);
   // Keep the clap-coincident word at its attack if the adjacent printed words fit.
   // Reserve their cumulative ink widths; never change the musical ruler to fit text.
   const pivot=Math.max(0,words.findIndex(w=>w.clap)),xs=[],attack=j=>words[j].at*step;
   const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
   xs[pivot]=clamp(attack(pivot),prefix[pivot],span-total*scale+prefix[pivot]);
   for(let j=pivot-1;j>=0;j--)xs[j]=clamp(attack(j),prefix[j],xs[j+1]-(prefix[j+1]-prefix[j]));
   for(let j=pivot+1;j<words.length;j++)xs[j]=clamp(attack(j),xs[j-1]+prefix[j]-prefix[j-1],span-total*scale+prefix[j]);
   const shifted=xs.some((x,j)=>Math.abs(x-attack(j))>1),rise=shifted?font*.4:0;
   rows[i].style.setProperty('--lyric-link-height',rise+'px');
   rows[i].style.setProperty('--rhythm-label-scale',scale);
   for(const [j,{el}] of words.entries()){
    const dx=xs[j]-attack(j);el.style.setProperty('--word-shift',dx+'px');
    el.toggleAttribute('data-displaced',Math.abs(dx)>1);
    if(Math.abs(dx)<=1)continue;
    el.style.setProperty('--link-length',Math.hypot(dx,rise)+'px');
    el.style.setProperty('--link-angle',Math.atan2(rise,dx)+'rad');
   }
  }
 };
}
function fitSingerColumns(flow){
 // Measure the actual ink boxes together, respecting bold runs and authored line breaks.
 flow.setAttribute('data-measure-lines','');
 let width=0;
 for(const line of flow.querySelectorAll('.singer-slide>:is(.singer-line,.singer-phrase,.singer-rhythm-ending,.singer-stage-cue)'))width=Math.max(width,line.getBoundingClientRect().width);
 flow.removeAttribute('data-measure-lines');
 if(width){
  const gutter=parseFloat(getComputedStyle(flow.querySelector('.singer-slide')).paddingInlineStart)||0;
  flow.style.setProperty('--singer-line-width',Math.ceil(width+gutter)+'px');
 }
}
function singerLayout(flow,paper,width,height,gap){
 const items=[...flow.children,...[...paper.children].filter(e=>e!==flow&&e.getClientRects().length)];
 paper.dataset.singerLayout='';
 const clear=()=>{
  delete paper.dataset.singerLayout;
  for(const el of items)for(const k of ['x','y','width'])el.style.removeProperty('--stanza-'+k);
 };
 const columns=[];let column=[],y=0;
 for(const el of items){
  const r=el.getBoundingClientRect(),slide=el.matches('.singer-slide');
  // Native fragmentation remains useful for an individual stanza taller than a page.
  if(!r.height||r.height>height+1){delete paper.dataset.singerLayout;return null;}
  if(column.length&&y+r.height>height+1){columns.push(column);column=[];y=0;}
  let bands=[];
  if(slide)for(const child of el.children){
   if(child.tagName==='BR')continue;
   for(const b of child.getClientRects())if(b.width&&b.height)
    bands.push({top:y+b.top-r.top,bottom:y+b.bottom-r.top,right:b.right-r.left});
  }
  if(!bands.length)bands=[{top:y,bottom:y+r.height,right:r.width}];
  column.push({el,y,bands,width:Math.min(width,Math.ceil(Math.max(...bands.map(b=>b.right))+.1))});
  y+=r.height+(parseFloat(getComputedStyle(el).marginBottom)||0);
 }
 if(column.length)columns.push(column);
 let page=0,ink=[],previousX=0;const places=[];
 for(const col of columns){
  let x=ink.length?previousX+gap:0;
  const bands=col.flatMap(item=>item.bands);
  // Only ink at the same height blocks the next column. A wide bridge can use the empty space below it.
  for(const a of ink)if(bands.some(b=>b.top<a.bottom+1&&b.bottom>a.top-1))x=Math.max(x,a.right+gap);
  x=Math.ceil(x);
  if(ink.length&&x+Math.max(...col.map(item=>item.width))>width+1){page++;ink=[];x=0;}
  for(const item of col)places.push({...item,left:x+page*(width+gap)});
  for(const b of bands)ink.push({...b,right:x+b.right});
  previousX=x;
 }
 return {count:page+1,apply(){
  paper.style.height=Math.floor(height)+'px';
  for(const {el,left,y,width} of places){
   el.style.setProperty('--stanza-x',left+'px');el.style.setProperty('--stanza-y',y+'px');
   el.style.setProperty('--stanza-width',width+'px');
  }
 },reset:clear};
}
function stackedLyricsHeight(body){
 const pane=body.closest('main')?.getBoundingClientRect(),sheet=body.closest('#lyricSheet');
 if(!pane||!sheet)return innerHeight;
 // Once the inline sheet is scrolled into view, its own controls still sit above the words.
 const controls=body.getBoundingClientRect().top-sheet.getBoundingClientRect().top;
 return Math.floor(Math.min(innerHeight,pane.bottom)-Math.max(0,pane.top)-Math.max(0,controls));
}
class Pages{
 constructor(body,manual){
  this.body=body;this.manual=manual;this.count=0;this.index=0;
  this.nav=body.ownerDocument.getElementById('readerPageNav').content.firstElementChild.cloneNode(true);
  const buttons=this.nav.querySelectorAll('button');
  for(const [i,b] of buttons.entries()){
   b.setAttribute('aria-controls',body.id);
   const icon=i?root.lucide?.ChevronRight:root.lucide?.ChevronLeft;
   b.append(icon?root.lucide.createElement(icon,{'aria-hidden':'true'}):document.createTextNode(i?'›':'‹'));
   b.onclick=()=>this.step(i?1:-1);
  }
  const schedule=()=>this.schedule();
  new ResizeObserver(schedule).observe(body);
  new MutationObserver(()=>{if(this.flow!==body.querySelector(content))schedule();}).observe(body,{childList:true});
  window.addEventListener('resize',schedule);
  document.fonts?.addEventListener('loadingdone',()=>this.schedule(true));
  body.addEventListener('toggle',()=>this.schedule(true),true);
  body.addEventListener('focusin',e=>{
   if(this.paper?.contains(e.target)&&this.pageOf(e.target)!==this.index)this.show(e.target,true);
   if(e.target.matches(anchors)&&this.flow?.contains(e.target))this.anchor=e.target;
  });
  this.gestures();
 }
 schedule(force=false){
  this.dirty||=force;
  if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.fit();});
 }
 release(){
  this.spreads?.reset();this.spreads=null;
  if(this.clip?.parentNode===this.body)this.clip.replaceWith(...this.paper.childNodes);
  this.nav.remove();this.clip=this.paper=null;this.count=0;this.index=0;
  delete this.body.dataset.readerPaged;this.body.style.removeProperty('--read-pane-height');
 }
 fit(){
  const b=this.body,flow=b.querySelector(content);
  if(!flow){if(this.flow)this.release();this.flow=this.key=this.anchor=null;return;}
  if(!b.clientWidth||!b.clientHeight)return;
  const reader=b.closest('#readerContent'),focus=!!b.closest('#readerPanel[data-focus]');
  const bounded=!!reader||getComputedStyle(b.parentElement).display==='flex';
  const singer=flow.matches('.singer-columns');
  const height=bounded?b.clientHeight:singer?stackedLyricsHeight(b):Math.floor(innerHeight*.85);
  const key=[b.offsetWidth,height,focus,bounded].join(':');
  if(flow===this.flow&&key===this.key&&!this.dirty)return;
  const anchor=flow===this.flow&&this.anchor;
  this.release();this.flow=flow;this.key=key;this.dirty=false;this.anchor=null;
  const ruler=singer&&rhythmRuler(flow);
  if(singer){ruler?.(flow.clientWidth);fitSingerColumns(flow);}else root.MeleteChordLyrics.fit(b);
  if(!(singer&&focus)&&b.scrollHeight<=height+1){this.anchor=anchor;return;}
  const css=getComputedStyle(flow),gap=parseFloat(css.columnGap)||12,col=parseFloat(css.columnWidth)||230;
  const pad=getComputedStyle(b);
  let usable=height-parseFloat(pad.paddingTop)-parseFloat(pad.paddingBottom);
  if(usable<64)return;
  const clip=document.createElement('div'),paper=document.createElement('div');
  clip.className='reader-page-window';paper.className='reader-paper';
  paper.append(...b.childNodes);clip.append(paper);b.append(clip);
  b.dataset.readerPaged=bounded?'bounded':'inline';b.style.setProperty('--read-pane-height',height+'px');
  this.clip=clip;this.paper=paper;
  // A permanent side gutter must not force an otherwise full-width lyric to wrap.
  if(focus&&singer&&clip.clientWidth<col){
   clip.dataset.lyricClearance='';
   const exit=b.closest('#readerPanel').querySelector('#readerFocusExit').getBoundingClientRect();
   const top=Math.max(0,Math.ceil(exit.bottom+2-clip.getBoundingClientRect().top));
   clip.style.paddingTop=top+'px';usable=Math.max(48,usable-top);
  }
  const width=clip.clientWidth;
  const limit=Math.max(1,Math.floor((width+gap)/(col+gap)));
  this.stride=width+gap;
  const placeSinger=h=>{
   ruler?.(width);
   let plan=singerLayout(flow,paper,width,h,gap);
   if(ruler&&(!plan||plan.count>1)){
    ruler(width,0);
    const compact=singerLayout(flow,paper,width,h,gap);
    if(compact&&(!plan||compact.count<plan.count)){
     // Keep the widest readable beat ruler that still fits the best page count.
     plan=compact;let lo=0,hi=1;
     for(let i=0;i<5;i++){
      const mid=(lo+hi)/2;ruler(width,mid);
      const tryPlan=singerLayout(flow,paper,width,h,gap);
      if(tryPlan&&tryPlan.count<=plan.count){plan=tryPlan;lo=mid;}else hi=mid;
     }
     ruler(width,lo);paper.dataset.singerLayout='';
    }
    else{ruler(width);paper.toggleAttribute('data-singer-layout',!!plan);}
   }
   return plan;
  };
  let layout=singer&&placeSinger(usable);
  if(layout&&layout.count>1&&!focus){b.append(this.nav);layout=placeSinger(Math.max(48,usable-this.nav.offsetHeight-3));this.nav.remove();}
  if(layout){
   this.spreads=layout;layout.apply();this.count=layout.count;
   if(this.count>1)b.append(this.nav);
  }else{
   paper.style.columnCount=String(singer?1:limit);
   paper.style.columnGap=gap+'px';
   const measure=h=>{
    paper.style.height=Math.floor(h)+'px';
    return Math.max(1,Math.ceil((paper.scrollWidth+gap-1)/this.stride));
   };
   this.count=measure(usable);
   if(singer)for(let n=2;this.count>1&&n<=limit;n++){
    paper.style.columnCount=String(n);this.count=measure(usable);
   }
   if(this.count>1){
    b.append(this.nav);
    if(!focus)this.count=measure(Math.max(48,usable-this.nav.offsetHeight-3));
    if(paper.childElementCount===1&&flow.matches('.prose-flow[data-packed]')&&
       flow.children.length>Number(paper.style.columnCount)){
     this.spreads=root.MeleteChordLyrics.spreads(flow,paper,parseFloat(paper.style.height));
     if(this.spreads)this.count=this.spreads.count;
    }
    if(this.count===1)this.nav.remove();
   }
  }
  const passage=anchor&&paper.contains(anchor)?anchor:paper.querySelector('[data-band-current],.is-recording-line');
  this.turn(passage?this.pageOf(passage):0);
  if(passage)this.anchor=passage;
  b.scrollTop=b.scrollLeft=0;
 }
 pageOf(el){
  const rect=el?.getClientRects()[0];
  if(!this.paper||!rect)return 0;
  return Math.min(this.count-1,Math.max(0,Math.floor((rect.left-this.paper.getBoundingClientRect().left+1)/this.stride)));
 }
 turn(n,manual=false,behavior='instant'){
  if(!this.paper)return;
  const index=Math.max(0,Math.min(this.count-1,n));
  this.paper.toggleAttribute('data-glide',behavior==='smooth'&&Math.abs(index-this.index)===1);
  this.index=index;
  this.paper.style.transform='translateX('+(-this.index*this.stride)+'px)';
  this.anchor=[...this.paper.querySelectorAll(anchors)].find(e=>e.getClientRects().length&&this.pageOf(e)===this.index);
  const [prev,next]=this.nav.querySelectorAll('button');prev.disabled=!this.index;next.disabled=this.index+1>=this.count;
  this.nav.querySelector('output').textContent=(this.index+1)+' / '+this.count;
  if(manual)this.manual();
 }
 step(d){if(this.count<2)return false;this.turn(this.index+d,true,'smooth');return true;}
 show(el,manual=false){
  if(!this.paper?.contains(el))return false;
  const n=this.pageOf(el);if(n!==this.index){this.turn(n,manual);this.anchor=el;}return true;
 }
 gestures(){
  const b=this.body;let drag=null,suppress=0,wheelAt=0,turned=false,total=0;
  b.addEventListener('pointerdown',e=>{
   suppress=0;drag=null;
   if(this.count>1&&e.isPrimary&&['touch','pen'].includes(e.pointerType)&&!document.body.hasAttribute('data-band-leading')&&
     !e.target.closest('nav,summary,a,input,select')&&e.clientX>18&&e.clientX<innerWidth-18)drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  },{passive:true});
  b.addEventListener('pointercancel',()=>{drag=null;});
  b.addEventListener('pointerup',e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag=null;
   if(Math.abs(dx)<48||Math.abs(dx)<1.5*Math.abs(dy)||document.getSelection()?.isCollapsed===false)return;
   suppress=performance.now()+450;e.preventDefault();this.step(dx<0?1:-1);
  });
  b.addEventListener('click',e=>{if(e.detail&&performance.now()<suppress){e.preventDefault();e.stopImmediatePropagation();}},true);
  b.addEventListener('wheel',e=>{
   if(this.count<2||!b.closest('#readerContent')||e.ctrlKey||!e.deltaX&&!e.deltaY)return;
   e.preventDefault();const now=performance.now();
   if(now-wheelAt>180){total=0;turned=false;}wheelAt=now;
   total+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*(e.deltaMode===1?16:e.deltaMode===2?b.clientHeight:1);
   if(!turned&&Math.abs(total)>=36){this.step(Math.sign(total));turned=true;}
  },{passive:false});
 }
}
root.MeleteReaderPages={Pages};
})(globalThis);
