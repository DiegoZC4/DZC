const common=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const naturals=[0,2,4,5,7,9,11],letters='CDEFGAB';
export const majorScale=root=>naturals.map(n=>(root+n)%12);
const signs=['','♯','♭'];
const signatures=new Map();
// Relative majors and minors share a collection. Prefer the signature with
// fewer accidentals when the pitch-class set alone is ambiguous.
for(const fifths of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6]){
  const root=((7*fifths)%12+12)%12,letter=((4*fifths)%7+7)%7;
  const pcs=majorScale(root),names=common.slice();
  pcs.forEach((pc,i)=>{
    const n=(letter+i)%7,difference=(pc-naturals[n]+12)%12;
    names[pc]=letters[n]+signs[difference===1?1:difference===11?2:0];
  });
  const key=[...pcs].sort((a,b)=>a-b).join(',');
  if(!signatures.has(key))signatures.set(key,names);
}
export function pitchLabels(scale){
  return (signatures.get([...scale].sort((a,b)=>a-b).join(','))||common).slice();
}
const svgNS='http://www.w3.org/2000/svg';
function point(radius,angle){
  return [110+radius*Math.sin(angle),110-radius*Math.cos(angle)].map(v=>v.toFixed(3)).join(' ');
}
export function setupWheel(svg,getScale,setScale,feedback){
  function selectMajor(pc){
    const scale=majorScale(pc);setScale(scale);feedback(pitchLabels(scale)[pc]+' major');
  }
  let press=null,skipClick=null;
  function finish(cancel=false){
    if(!press)return;
    clearTimeout(press.timer);press.group.removeAttribute('data-holding');
    if(cancel||press.held)skipClick=press.group;
    press=null;
  }
  document.addEventListener('pointerdown',e=>{
    if(press){finish(true);return;}
    if(!e.isPrimary||e.button!==0)return;
    skipClick=null;
    const group=e.target.closest?.('.note-choice');if(!svg.contains(group)||!group)return;
    press={group,id:e.pointerId,x:e.clientX,y:e.clientY,held:false};group.setAttribute('data-holding','');
    press.timer=setTimeout(()=>{
      if(!group.getClientRects().length){finish(true);return;}
      press.held=true;selectMajor(Number(group.dataset.pc));
    },600);
  });
  const moved=e=>Math.hypot(e.clientX-press.x,e.clientY-press.y)>8;
  document.addEventListener('pointermove',e=>{if(press?.id===e.pointerId&&moved(e))finish(true);});
  document.addEventListener('pointerup',e=>{if(press?.id===e.pointerId)finish(moved(e));});
  document.addEventListener('pointercancel',e=>{if(press?.id===e.pointerId)finish(true);});
  svg.addEventListener('pointerout',e=>{if(press&&!press.group.contains(e.relatedTarget))finish(true);});
  svg.addEventListener('contextmenu',e=>{if(press&&press.group.contains(e.target))e.preventDefault();});
  document.addEventListener('scroll',()=>finish(true),true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finish(true);});
  window.addEventListener('blur',()=>finish(true));
  const choices=Array.from({length:12},(_,pc)=>{
    const group=document.createElementNS(svgNS,'g'),path=document.createElementNS(svgNS,'path'),label=document.createElementNS(svgNS,'text');
    const mid=pc*Math.PI/6,a=mid-Math.PI/12,b=mid+Math.PI/12,seg=(r,q)=>point(r,q);
    path.setAttribute('d','M '+seg(106,a)+' A 106 106 0 0 1 '+seg(106,b)+' L '+seg(48,b)+' A 48 48 0 0 0 '+seg(48,a)+' Z');
    const [x,y]=point(77,mid).split(' ');label.setAttribute('x',x);label.setAttribute('y',y);
    group.setAttribute('role','button');group.setAttribute('tabindex','0');group.classList.add('note-choice');group.dataset.pc=pc;
    group.append(path,label);svg.append(group);
    function activate(){
      const scale=getScale();if(scale.includes(pc)&&scale.length===1)return;
      setScale(scale.includes(pc)?scale.filter(v=>v!==pc):[...scale,pc].sort((a,b)=>a-b));
    }
    group.setAttribute('aria-keyshortcuts','Shift+Enter');
    group.addEventListener('click',e=>{
      // Touch and mouse can both synthesize a click after the hold has fired.
      if(e.detail!==0&&skipClick===group){skipClick=null;return;}
      activate();
    });group.addEventListener('keydown',e=>{
      if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat){if(e.shiftKey&&e.key==='Enter')selectMajor(pc);else activate();}}
      else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();choices[(pc+(e.key==='ArrowLeft'?11:1))%12].group.focus();
      }
    });
    return {pc,group,label};
  });
  function sync(){
    const scale=getScale(),names=pitchLabels(scale);
    for(const {pc,group,label} of choices){
      const selected=scale.includes(pc),last=selected&&scale.length===1;
      label.textContent=names[pc];group.setAttribute('aria-label',names[pc]);
      group.setAttribute('aria-pressed',String(selected));
      const tap=last?'Keep at least one target pitch.':'Tap to '+(selected?'remove ':'add ')+names[pc]+'.';
      group.dataset.help=tap+' Hold or press Shift+Enter for '+pitchLabels(majorScale(pc))[pc]+' major.';
      group.setAttribute('aria-description',group.dataset.help);
    }
  }
  sync();return sync;
}

export function setupAxis(pill,onChange,initial='span'){
  const buttons=[...pill.querySelectorAll('[data-axis]')],thumb=pill.querySelector('.pill-thumb');
  let mode=initial;
  function sync(next=mode){
    mode=next;
    for(const b of buttons){
      const active=b.dataset.axis===mode;b.setAttribute('aria-pressed',String(active));
      if(active && b.offsetWidth){
        thumb.style.width=b.offsetWidth+'px';thumb.style.transform='translateX('+b.offsetLeft+'px)';
        if(!pill.hasAttribute('data-placed')){
          thumb.getBoundingClientRect();pill.setAttribute('data-placed','');
        }
      }
    }
  }
  function choose(next){if(next!==mode){sync(next);onChange(next);}}
  pill.addEventListener('click',()=>choose(buttons.find(b=>b.dataset.axis!==mode).dataset.axis));
  pill.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();const b=buttons[e.key==='ArrowLeft'||e.key==='Home'?0:1];
    choose(b.dataset.axis);b.focus();
  });
  new ResizeObserver(()=>sync()).observe(pill);sync();return sync;
}

export function guardNumberTouches(root){
  let prior=null,touch=false,same=false;
  root.addEventListener('pointerdown',e=>{
    touch=e.pointerType==='touch';const b=e.target.closest?.('.number');
    same=touch&&b&&prior===b;prior=touch?b:null;
  },true);
  root.addEventListener('scroll',()=>{prior=null;same=false;},true);
  // On a scrolled mobile panel Chromium can dispatch dblclick to the second
  // of two different buttons at the same screen coordinates.
  root.addEventListener('dblclick',e=>{
    if(touch&&!same&&e.target.closest?.('.number')){e.preventDefault();e.stopPropagation();}
  },true);
}

export function setupTips(root, tip) {
  const desktop=matchMedia('(hover:hover) and (pointer:fine)');
  let target=null,timer=null,description=null;
  function hide(){
    clearTimeout(timer);timer=null;
    if(target && description!==null){
      if(description)target.setAttribute('aria-describedby',description);else target.removeAttribute('aria-describedby');
    }
    target=null;description=null;tip.hidden=true;
  }
  function arm(control){
    if(control===target)return;
    hide();if(!control||!desktop.matches)return;
    target=control;timer=setTimeout(()=>{
      const rect=control.getBoundingClientRect();
      if(!rect.width||!rect.height){hide();return;}
      tip.textContent=control.dataset.help;tip.hidden=false;
      description=control.getAttribute('aria-describedby')||'';
      control.setAttribute('aria-describedby',[description,tip.id].filter(Boolean).join(' '));
      const w=tip.offsetWidth,h=tip.offsetHeight;
      tip.style.left=Math.max(8,Math.min(innerWidth-w-8,rect.left+(rect.width-w)/2))+'px';
      tip.style.top=Math.max(8,rect.bottom+8+h<=innerHeight-8?rect.bottom+8:rect.top-h-8)+'px';
    },300);
  }
  const control=e=>e.target.closest?.('[data-help]');
  root.addEventListener('pointerover',e=>{if(e.pointerType!=='touch')arm(control(e));});
  root.addEventListener('pointerout',e=>{if(target&&!target.contains(e.relatedTarget))hide();});
  root.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))arm(control(e));});
  root.addEventListener('focusout',hide);root.addEventListener('pointerdown',hide);
  root.addEventListener('scroll',hide,true);window.addEventListener('blur',hide);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});
  return hide;
}

export function setupFullscreen(button,onEnter,onUnavailable) {
  const doc=document,root=doc.documentElement;
  const active=()=>!!(doc.fullscreenElement||doc.webkitFullscreenElement);
  function sync(){
    const on=active(),name=on?'Exit fullscreen':'Enter fullscreen';
    button.setAttribute('aria-label',name);button.setAttribute('aria-pressed',String(on));button.dataset.help=name;
    const icon=doc.createElement('i');icon.dataset.lucide=on?'minimize':'maximize';button.replaceChildren(icon);lucide.createIcons();
    if(on)onEnter();
  }
  button.addEventListener('click',async()=>{
    const on=active(),owner=on?doc:root;
    const fn=on?(doc.exitFullscreen||doc.webkitExitFullscreen):(root.requestFullscreen||root.webkitRequestFullscreen);
    try{if(!fn)throw Error();await fn.call(owner);sync();}catch{onUnavailable();}
  });
  doc.addEventListener('fullscreenchange',sync);doc.addEventListener('webkitfullscreenchange',sync);
  doc.addEventListener('fullscreenerror',onUnavailable);doc.addEventListener('webkitfullscreenerror',onUnavailable);sync();
}
