import {names,moves,fresh,dateKey,clock,dayOf,credited,streak,nextSession,
  goal,plan,phaseAt,elapsedMs,prepare,schedule,begin,fixedHolds,updateSetting,
  reconcile,manual,validate} from './routine.js';
import {Mini} from './mini.js';
import {carePage,checkMove,circuit,defaultDays} from './care.js';
import {widgetsChanged,sendWidgets} from './widgets.js';

const $ = selector=>document.querySelector(selector);
const content = $('#content'), dialog = $('dialog');
// A previous installed shell may still contain the two-mode button during an update.
if ($('#mode').tagName==='BUTTON') $('#mode').outerHTML='<nav id="mode" aria-label="Training"><button data-action="mode:grip">Grip</button><button data-action="mode:stretch">Stretch</button><button data-action="mode:plan">PT Plan</button></nav>';
const mode = $('#mode');
const key = 'stretch:local:1';
const icon = name=>`<svg aria-hidden="true" focusable="false"><use href="icons.svg#${name}"/></svg>`;
const button = (action,glyph,label,style='',text='')=>
  `<button class="${style}" data-action="${action}" title="${label}" aria-label="${label}">${icon(glyph)}${text}</button>`;
const fmtTime = ms=>new Date(ms).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
const fmtDate = date=>new Date(date+'T12:00:00').toLocaleDateString([],{weekday:'short',month:'short',day:'numeric',year:'numeric'});
const waitText = min => min<60 ? min+' min' : (min/60)+' hr';
const mini = new Mini($('#clock'),notify);
let raw, book, date, selected, pendingInstall, sound, lock, pausedUndo, noticeTimeout, lastPhase;
let livePlan, offline = false;
function widgetHint() {
  const header=$('main > header');
  const changed=book.run?.started==null && widgetsChanged(book,Date.now());
  if (changed && !header.querySelector('.sync'))
    header.querySelector('[data-action="history"]').insertAdjacentHTML('beforebegin',button('sync','Smartphone','Sync widgets','sync'));
  if (!changed) header.querySelector('.sync')?.remove();
}
function notify(message,alternate=false) {
  const notice = $('#notice');
  clearTimeout(noticeTimeout);
  notice.textContent = message;
  if (alternate && document.fullscreenEnabled && book.run?.started!=null)
    notice.insertAdjacentHTML('beforeend',button('full','Maximize','Full screen','','Full screen'));
  notice.hidden=false;
  noticeTimeout=setTimeout(()=>notice.hidden=true,7000);
}
function load() {
  try {
    raw=localStorage.getItem(key);
    book=raw ? validate(JSON.parse(raw)) : fresh();
  } catch {
    $('#content').textContent='Local history is unavailable. Check browser storage before starting.';
    mode.inert=true;
    throw Error('Stretch could not load its log');
  }
  selected=book.run?.id;
  pausedUndo=null;
}
function save() {
  try {
    if (localStorage.getItem(key)!==raw) {
      load();
      draw();
      notify('Updated from another window. Please retry.');
      return false;
    }
    const value=JSON.stringify(book);
    localStorage.setItem(key,value);
    raw=value;
    return true;
  } catch {
    notify('Could not save. Export your log before closing this window.');
    draw();
    return false;
  }
}
function openDialog(title,body) {
  dialog.innerHTML=`<header><h2 id="dialogTitle">${title}</h2>${button('close','X','Close')}</header>${body}`;
  if (!dialog.open) dialog.showModal();
}
function week(now) {
  const all=book.mode, n=streak(book,all,now);
  const days=Array.from({length:7},(_,i)=>{
    const day=dateKey(now,i-6);
    const iso = new Date(day+'T12:00:00');
    const done=credited(dayOf(book,day),all);
    return `<div class="day ${done?'done':''} ${i===6?'today':''}" aria-label="${fmtDate(day)}${done?', complete':''}">
      <small>${iso.toLocaleDateString([],{weekday:'narrow'})}</small>
      <span>${done?icon('Check'):iso.getDate()}</span></div>`;
  });
  return `<div class="week"><div class="streak">${icon('Flame')}<strong>${n}</strong><small>day streak</small></div>${days.join('')}</div>`;
}

const fields={
  duration:['Duration',30,3600,30,clock], hand:['Per hand',5,60,5,n=>n+' s'],
  weight:['Plate weight',0,300,5,n=>n+' lb'], wait:['Between sessions',30,1440,30,waitText],
  sets:['Split sets',1,6,1,String],hold:['Hold',5,120,5,n=>n+' s'],reps:['Wall reps',6,12,1,String]
};
const clickSteps={duration:30,hand:5,weight:5,wait:30,sets:1,hold:5,reps:1};
function settings(keys) {
  const g=goal(book,date);
  return `<div class="fields ${keys.length===3?'thirds':''}">`+keys.map(k=>{
    const [name,,,,fmt]=fields[k];
    const value=book.settings[k];
    const later=k==='hold'&&g.lockedHold || k==='sets'&&g.lockedSets || k==='reps'&&g.lockedReps;
    const label=name+(later?' tomorrow':'');
    return `<button type="button" class="number" data-key="${k}" aria-label="${label}: ${fmt(value)}" title="${label}">
      <small>${label}</small><b>${fmt(value)}</b></button>`;
  }).join('')+'</div>';
}
function limits(k) {
  let [,lo,hi,step]=fields[k];
  const g=goal(book,date);
  if (k==='duration' && book.run) {
    const used=fixedHolds(book.run).reduce((sum,s)=>sum+2*s,0);
    lo=Math.max(lo,30*Math.ceil(Math.max(used,book.run.elapsed/1000+.001)/30));
  }
  if (k==='weight') hi=Math.max(hi,book.settings.weight);
  if (k==='hold') lo=g.minHold;
  if (k==='sets') lo=g.minSets;
  return {lo,hi,step};
}
function setNumber(el,n) {
  const k=el.dataset.key, {lo,hi}=limits(k);
  const value=Math.min(hi,Math.max(lo,n));
  if (book.run?.started!=null || book.settings[k]===value) return;
  pausedUndo=null;
  $('.undo')?.remove();
  updateSetting(book,k,value,Date.now());
  if (!save()) return;
  const label=fields[k][4](value);
  el.querySelector('b').textContent=label;
  el.setAttribute('aria-label',el.querySelector('small').textContent+': '+label);
  if (book.mode==='grip') refreshGrip();
  else $('#movements').innerHTML=movementList();
  if (k==='wait') widgetHint();
}
let drag=null;
content.addEventListener('pointerdown',event=>{
  const el=event.target.closest('.number');
  if (!el || drag || event.button!==0) return;
  drag={el,id:event.pointerId,y:event.clientY,value:book.settings[el.dataset.key],moved:false};
  el.setPointerCapture(event.pointerId);
});
content.addEventListener('pointermove',event=>{
  if (!drag || drag.id!==event.pointerId) return;
  const dy=drag.y-event.clientY;
  if (Math.abs(dy)>5) drag.moved=true;
  if (drag.moved) setNumber(drag.el,drag.value+Math.round(dy/18)*fields[drag.el.dataset.key][3]);
});
function endDrag(event) {
  if (!drag || event.pointerId!==drag.id) return;
  const {el,value,moved}=drag;
  drag=null;
  if (event.type==='pointerup' && !moved) setNumber(el,value+clickSteps[el.dataset.key]);
}
for (const event of ['pointerup','pointercancel','lostpointercapture']) content.addEventListener(event,endDrag);
const wheelState=new WeakMap();
content.addEventListener('wheel',event=>{
  const el=event.target.closest('.number');
  if (!el || drag || event.ctrlKey || event.metaKey || Math.abs(event.deltaX)>Math.abs(event.deltaY)) return;
  event.preventDefault();
  const k=el.dataset.key, previous=wheelState.get(el);
  const dy=-event.deltaY*([1,20,100][event.deltaMode]||1);
  let delta=previous && event.timeStamp-previous.at<300 && previous.delta*dy>0 ? previous.delta+dy : dy;
  const count=Math.trunc(delta/55);
  wheelState.set(el,{delta:delta-count*55,at:event.timeStamp});
  if (count) setNumber(el,book.settings[k]+count*fields[k][3]);
},{passive:false});
content.addEventListener('keydown',event=>{
  const k=event.target.dataset.key;
  if (!k || drag) return;
  const {lo,hi,step}=limits(k);
  const targets={ArrowUp:book.settings[k]+step,ArrowDown:book.settings[k]-step,Home:lo,End:hi};
  if (Object.hasOwn(targets,event.key)) {
    event.preventDefault();
    setNumber(event.target,targets[event.key]);
  }
});

const poses={
  lunge:[55,14,'M42 31 54 25 69 38 77 38M54 25 48 49 72 48 78 71 89 71','M48 49 34 71 15 71'],
  half:[82,23,'M30 72H52L58 49 76 32 83 47 90 51','M58 49 77 60 99 69 102 62'],
  straddle:[60,16,'M59 47 60 27M40 46 48 33 60 27 72 33 80 46','M13 71 27 68 54 47 64 47 92 68 106 71'],
  wall:[60,20,'M62 70H52L54 46 58 30','M58 31 75 24 80 8'],
  warm:[64,14,'M63 25 54 43 69 54 71 70M43 31 54 35 63 25 72 34 82 31','M54 43 39 58 25 55']
};
function pose(key,flip=false) {
  if (key==='rest') return icon('Pause');
  const [x,y,line,accent]=poses[key];
  return `<svg class="pose ${flip?'flip':''}" aria-hidden="true" viewBox="0 0 120 82">
    <path class="floor" d="M6 76H114${key==='wall'?'M85 5V74':''}"/>
    <circle cx="${x}" cy="${y}" r="6"/><path d="${line}"/><path class="limb" d="${accent}"/></svg>`;
}
function dial() {
  return `<div class="dial">
    <svg viewBox="0 0 260 260" class="ring" aria-hidden="true">
      <circle class="track" r="122" cx="130" cy="130"/>
      <circle class="progress" id="progress" r="122" cx="130" cy="130" pathLength="1" stroke-dasharray="1"/>
      <circle class="ticks" r="109" cx="130" cy="130" pathLength="60" stroke-dasharray=".08 .92"/>
    </svg>
    <div id="phase"></div><output id="digits" role="timer" aria-live="off"></output><div id="detail"></div>
  </div>`;
}
function actions(active,paused) {
  const label = active?'Pause':paused?'Resume':'Start';
  return `<div class="actions">${paused?button('reset','RotateCcw','Reset timer','reset'):''}
    ${button(active?'pause':'start',active?'Pause':'Play',label,'primary',label)}
    ${button('mini','PictureInPicture2',active?'Mini player':'Start in mini player','mini','Mini')}</div>`;
}
function gripPage(now) {
  const day=dayOf(book,date);
  const paused=!!book.run;
  return week(now)+dial()+actions(false,paused)+settings(['duration','hand','weight','wait'])+
    `<div class="log-line"><div><strong>${day.grip.length} today</strong><span id="wait"></span></div>
    ${button('manual','Plus','Log session','subtle','Log session')}</div>`+
    day.grip.map(entry=>`<div class="result">${gripResult(entry)}</div>`).reverse().join('');
}
function refreshGrip() {
  const r=book.run ?? prepare(book,'grip',Date.now());
  const p=schedule(r);
  const {left,phase}=phaseAt(p,r.elapsed);
  $('#digits').textContent=clock(left/1000);
  $('#phase').textContent=book.run?'Paused':'Rolling Thunder';
  $('#detail').textContent=book.run?phase.name:`${p.phases.length/2} rounds · 1:1`;
  $('#progress').style.strokeDashoffset=r.elapsed/p.duration;
  updateWait(Date.now());
}
function updateWait(now) {
  const el=$('#wait');
  if (!el) return;
  const cue=nextSession(book,now);
  el.textContent=!cue?'':cue.fraction>=1?'Interval elapsed':`${Math.ceil((cue.at-now)/60000)} min to ${fmtTime(cue.at)}`;
  if (cue) el.style.setProperty('--wait',cue.fraction);
}
function movementList() {
  const g=goal(book,date);
  const day=dayOf(book,date);
  let total=0, done=0;
  const list=moves.map(id=>{
    const p=plan(id,g), m=day.moves[id];
    total+=p.duration;
    if (m?.done) done++;
    const dose=id==='overhead'?g.reps+' reps':`${g.sets} × ${g.hold} s`+(id==='front'?' per position':'');
    return `<button class="movement ${m?.done?'complete':''}" data-action="move:${id}">
      ${pose(p.phases[0].pose)}<span><b>${names[id]}</b><small>${dose}</small></span>
      <strong>${m?.done?'Done':(m?'Resume · ':'')+clock((p.duration-(m?.elapsed||0))/1000)}</strong>
      ${icon(m?.done?'CircleCheck':'ChevronRight')}</button>`;
  }).join('');
  return `<div class="summary"><b>${done} of 3 complete</b><small>${clock(5*g.hold*g.sets)} holds · ${clock(total/1000)} total</small></div>`+list;
}
function stretchPage(now) {
  return week(now)+`<div id="movements">${movementList()}</div>`+settings(['sets','hold','reps'])+
    `<div class="log-line">${button('move:warm','Footprints','Warm-up','subtle','Warm-up · 5:00')}
    ${chimeButton()}</div>`;
}
function chimeButton() {
  return button('chime',book.settings.chime?'Volume2':'VolumeX','Stretch chime','subtle','Chime '+(book.settings.chime?'on':'off'));
}
function exercisePage(run,active) {
  const grip=run.id==='grip';
  const current=dayOf(book,run.date).moves[run.id];
  const paused=!active && run.elapsed>0;
  const finished=!active && current?.done;
  const text=run.id==='front'?'Log '+(phaseAt(livePlan,run.elapsed).phase.detail.startsWith('Right')?'right':'left')+' side':'Log completed set';
  return `<div class="exercise"><div class="exercise-header">
    ${active?'':button('back','ArrowLeft','Back to routine')}<h2>${names[run.id]}</h2></div>
    ${finished?`<div class="finished">${icon('CircleCheck')}<b>Complete today</b><p>${clock(livePlan.duration/1000)} · ${streak(book,run.id,Date.now())}-day streak</p></div>`:
      `<div id="art"></div>${dial()}<div id="cue" aria-live="polite"></div>${actions(active,paused)}
       ${!active && !grip?button('manual','Check',text,'subtle',text):''}`}
    </div>`;
}
function draw() {
  const now=Date.now();
  date=dateKey(now);
  $('#date').textContent=fmtDate(date);
  widgetHint();
  const active=book.run?.started!=null;
  const grip=book.mode==='grip';
  mode.dataset.mode=book.mode;
  for (const el of mode.children) el.setAttribute('aria-pressed',el.dataset.action==='mode:'+book.mode);
  mode.hidden=active || !!selected && !grip;
  const run=book.run ?? (selected ? prepare(book,selected,now) : null);
  livePlan=run ? schedule(run) : null;
  lastPhase=null;
  if (active || selected && !grip) {
    content.innerHTML=exercisePage(run,active);
    if ($('#digits')) updateClock(run,now);
  } else if (book.mode==='plan') {
    content.innerHTML=carePage(book,now,icon);
  } else {
    content.innerHTML=grip ? gripPage(now) : stretchPage(now);
    if (grip) refreshGrip();
  }
  if (pausedUndo && !active) content.insertAdjacentHTML('beforeend',button('undo','Undo2','Undo last log','subtle undo','Undo last log'));
  if (!active) mini.stop();
  scheduleTick();
  keepAwake();
}

function updateClock(run,now) {
  const elapsed=elapsedMs(run,now);
  const {phase,index,left}=phaseAt(livePlan,elapsed);
  if (!phase) return;
  const grip=run.id==='grip', ready=elapsed<run.elapsed;
  const id=ready?-1:index;
  if (id!==lastPhase) {
    if (lastPhase!==null && !grip && run.id!=='overhead') chime();
    lastPhase=id;
    $('#phase').textContent=ready?'Get ready':phase.name;
    $('#art').innerHTML=grip?'':pose(phase.pose,phase.detail.startsWith('Right'));
    $('#cue').textContent=grip ? `${run.settings.weight} lb · Round ${phase.round} of ${livePlan.phases.length/2}` :
      run.id==='overhead'?`Rep ${phase.round} of ${run.settings.reps}`:
      run.id==='warm'?'':`${phase.detail ? phase.detail+' · ' : ''}Set ${phase.round} of ${run.settings.sets}`;
    $('.dial').classList.toggle('rest',phase.rest||ready);
  }
  const display=ready? run.elapsed-elapsed : grip ? left : phase.end-elapsed;
  $('#digits').textContent=clock(display/1000);
  $('#detail').textContent=ready ? 'Starting '+(phase.name==='Left hand'?'left':'right') :
    grip ? clock((phase.end-elapsed)/1000)+' this hand':clock(left/1000)+' total left';
  $('#progress').style.strokeDashoffset=ready?1-display/5000:grip?elapsed/livePlan.duration:
    (elapsed-phase.start)/(phase.end-phase.start);
}
function chime() {
  if (!book.settings.chime || !sound || sound.state!=='running') return;
  const tone=sound.createOscillator(), amp=sound.createGain(), t=sound.currentTime;
  tone.frequency.value=740;
  amp.gain.setValueAtTime(.04,t);
  amp.gain.exponentialRampToValueAtTime(.001,t+.13);
  tone.connect(amp).connect(sound.destination);
  tone.start(t);
  tone.stop(t+.14);
}
async function keepAwake() {
  if (!navigator.wakeLock) return;
  if (book.run?.started==null || document.hidden) {
    lock?.release().catch(()=>{});
    lock=null;
  } else if (!lock || lock.released) {
    try {lock=await navigator.wakeLock.request('screen');} catch {}
  }
}
function changeMode(target) {
  if (book.run?.started!=null || book.mode===target) return;
  if (book.run?.id==='grip') {
    book.pausedGrip=book.run;
    book.run=null;
  } else if (target==='grip' && book.pausedGrip) {
    book.run=book.pausedGrip;
    delete book.pausedGrip;
  }
  book.mode=target;
  selected=null;
  pausedUndo=null;
  save();
}
function logUpdate(edit) {
  const before=structuredClone(book);
  if (before.run?.started!=null) before.run=null;
  const done=edit();
  if (!save()) return;
  pausedUndo=before;
  if (done) selected=null;
  draw();
}
function tick() {
  const now=Date.now();
  if (book.run?.started!=null) {
    if (elapsedMs(book.run,now)>=livePlan.duration) {
      if (book.run.id!=='grip') chime();
      logUpdate(()=>reconcile(book,now));
      return;
    }
    updateClock(book.run,now);
    if (mini.deadline) mini.sync();
  } else if (date!==dateKey(now)) {
    selected=null;
    pausedUndo=null;
    draw();
  } else if (!document.hidden) updateWait(now);
}
function start(floating=false,full=false) {
  const id=book.run?.id || selected || 'grip';
  if (book.run?.started==null) {
    if (id!=='grip' && book.settings.chime && window.AudioContext) {
      sound??=new AudioContext();
      sound.resume().catch(()=>{});
    }
    pausedUndo=null;
    begin(book,id,Date.now());
    selected=id;
    if (!save()) return;
    draw();
  }
  if (floating) mini.show(book.run.started+livePlan.duration-book.run.elapsed,full);
}
function confirmAction(title,question,label,action) {
  openDialog(title,`<p>${question}</p><button id="confirm" class="primary">${label}</button>`);
  $('#confirm').onclick=()=>{dialog.close();action();};
}
function gripResult(g) {
  return [g.at?fmtTime(g.at):'',g.weight+' lb',clock(g.duration),
    g.fixed?.some(t=>t!==g.hand)?'Mixed holds':g.hand+' s holds'].filter(Boolean).join(' · ');
}
function history() {
  const items=Object.keys(book.days).sort().reverse().map(date=>{
    const d=book.days[date];
    const rows=d.grip.map(g=>`<div class="entry"><b>Rolling Thunder</b><span>${gripResult(g)}</span></div>`);
    if (d.care?.length) {
      const checked=circuit.filter(([id])=>d.care.includes(id)).map(([,name])=>name);
      rows.push(`<div class="entry"><b>Strength · ${checked.length}/${circuit.length}</b><span>${checked.join(', ')}</span></div>`);
    }
    if (d.incomplete) {
      const {weight,hand,remaining}=d.incomplete;
      rows.push(`<div class="entry"><b>Rolling Thunder · Incomplete</b><span>${weight} lb · ${clock(remaining)} left · ${hand} s holds</span></div>`);
    }
    for (const id of [...moves,'warm']) {
      const m=d.moves[id];
      if (!m) continue;
      const dose=id==='overhead'?m.reps+' reps':id==='warm'?'5 min':m.sets+' × '+m.hold+' s';
      rows.push(`<div class="entry"><b>${names[id]}</b><span>${dose} · ${m.done?'Done':clock(m.elapsed/1000)+' logged'}</span></div>`);
    }
    return rows.length?`<section class="day-log"><h3>${fmtDate(date)}</h3>${rows.join('')}</section>`:'';
  }).join('');
  openDialog('History',items || '<p>No sessions logged yet.</p>');
}
function menu() {
  openDialog('More',`<div class="options">
    ${pendingInstall?button('install','Smartphone','Install Stretch','','Install Stretch'):''}
    ${book.run?.started==null?button('widgets','Smartphone','Android widgets','','Android widgets'):''}
    ${chimeButton()}
    ${button('export','Download','Export backup','','Export backup')}
    ${book.run?.started!=null?'':button('import','Upload','Restore backup','','Restore backup')}
    </div><small>Stored on this device · ${offline?'Available offline':'Online only'}</small>`);
}
function widgets() {
  openDialog('Android widgets',`<div class="options">
    ${button('sync','Smartphone','Sync widgets','','Sync widgets')}
    ${['grip','stretch','plan'].map((id,i)=>{
      const title='Add '+['Rolling Thunder','Stretch','PT Plan'][i];
      return button('sync:'+id,'Plus',title,'',title);
    }).join('')}
    </div><small>Requires Routine widgets on Android. Sync after logging to update counts and streaks. The ring and weekday schedule advance locally.</small>`);
}
function download() {
  const url=URL.createObjectURL(new Blob([JSON.stringify(book)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='stretch-'+date+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
$('#import').onchange=async event=>{
  const file=event.target.files[0];
  if (!file) return;
  event.target.value='';
  try {
    if (file.size>4e6) throw Error();
    const data=validate(JSON.parse(await file.text()));
    confirmAction('Restore backup?',`Replace this browser’s Stretch history and settings with ${Object.keys(data.days).length} days from the file?`,'Restore',()=>{
      book=data;
      selected=data.run?.id;
      pausedUndo=null;
      if (reconcile(book,Date.now())) selected=null;
      save();
      draw();
    });
  } catch {notify('Invalid Stretch backup. Nothing changed.');}
};
document.addEventListener('click',async event=>{
  const el=event.target.closest('button');
  if (!el) return;
  const k=el.dataset.key;
  if (k) {
    if (event.detail===0 && !drag) setNumber(el,book.settings[k]+clickSteps[k]);
    return;
  }
  const [action,id]=(el.dataset.action || '').split(':');
  const now=Date.now();
  if (date!==dateKey(now) && book.run?.started==null) {tick();return;}
  switch (action) {
    case 'mode': changeMode(id); draw(); break;
    case 'weekday':
    case 'check': {
      if (action==='check') checkMove(book,now,id);
      else book.settings.ptDays=(book.settings.ptDays ?? defaultDays) ^ (1<<Number(id));
      const open=$('.circuit').open;
      if (!save()) break;
      draw();
      if (open) $('.circuit').open=true;
      content.querySelector(`[data-action="${el.dataset.action}"]`).focus({preventScroll:true});
      break;
    }
    case 'move': selected=id; draw(); break;
    case 'back': selected=null; draw(); break;
    case 'start': start(); break;
    case 'mini': start(true); break;
    case 'full': $('#notice').hidden=true; start(true,true); break;
    case 'pause':
      if (reconcile(book,now,true)) selected=null;
      save(); draw(); break;
    case 'reset':
      confirmAction('Reset timer?','Discard progress for this timer only? Completed sessions stay in History.','Reset timer',()=>{
        if (book.run) book.run=null;
        else if (selected) delete dayOf(book,date).moves[selected];
        pausedUndo=null;
        save(); draw();
      }); break;
    case 'manual': {
      const move=book.mode==='grip'?'grip':selected;
      const run=book.run ?? prepare(book,move,now);
      const question=move==='grip'?`${clock(run.settings.duration)} at ${run.settings.weight} lb of plates.`:names[move]+'.';
      confirmAction(el.getAttribute('aria-label')+'?',question,'Log',()=>{
        logUpdate(()=>manual(book,move,Date.now()));
      }); break;
    }
    case 'undo':
      if (pausedUndo) {
        book=pausedUndo; pausedUndo=null; selected=book.run?.id;
        save(); draw();
      }
      break;
    case 'chime':
      book.settings.chime=!book.settings.chime;
      save();
      for (const control of document.querySelectorAll('[data-action="chime"]')) control.outerHTML=chimeButton();
      break;
    case 'history': history(); break;
    case 'menu': menu(); break;
    case 'widgets': widgets(); break;
    case 'sync':
      dialog.close();
      try {sendWidgets(book,now,id);widgetHint();}
      catch {notify('Could not open Routine widgets. Check the companion is installed.');}
      break;
    case 'close': dialog.close(); break;
    case 'export': dialog.close(); download(); break;
    case 'import': dialog.close(); $('#import').click(); break;
    case 'install': dialog.close(); await pendingInstall?.prompt(); pendingInstall=null; break;
  }
});
dialog.addEventListener('click',e=>{
  if (e.target!==dialog) return;
  const r=dialog.getBoundingClientRect();
  if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();pendingInstall=event;});
window.addEventListener('appinstalled',()=>{pendingInstall=null;});
function restore() {
  load();
  if (reconcile(book,Date.now())) {save();selected=null;}
  draw();
}
window.addEventListener('storage',e=>{
  if (e.key===key || e.key===null) {
    dialog.close();
    restore();
  }
});
window.addEventListener('pageshow',e=>{if (e.persisted) restore();});
document.addEventListener('visibilitychange',()=>{
  if (document.hidden && book.run?.started!=null && book.run.id!=='grip' && mini.state==='idle') {
    if (reconcile(book,Date.now(),true)) selected=null;
    save();
    draw();
  } else if (!document.hidden) {
    if (localStorage.getItem(key)!==raw) restore();
    tick();
    scheduleTick();
    keepAwake();
  }
});

let timeout;
function scheduleTick() {
  clearTimeout(timeout);
  timeout=setTimeout(()=>{tick();scheduleTick();},book.run?.started!=null ? 200 : document.hidden?60000:2000);
}

load();
if (reconcile(book,Date.now())) {save();selected=null;}
function openShortcut(url) {
  const target=url.searchParams.get('mode');
  if (url.origin!==location.origin || url.pathname!==location.pathname ||
      !['stretch','grip','plan'].includes(target) || book.run?.started!=null) return;
  dialog.close();
  if (url.searchParams.get('widgets')==='1') widgets();
  if (target===book.mode) {
    if (selected && !book.run) {selected=null;draw();}
    return;
  }
  changeMode(target);
}
openShortcut(new URL(location.href));
draw();

// A focus-existing launch delivers a URL without navigating the running page.
window.launchQueue?.setConsumer(({targetURL})=>{
  if (!targetURL) return;
  const before=book.mode;
  openShortcut(new URL(targetURL));
  if (book.mode!==before) draw();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(async()=>{
    await navigator.serviceWorker.ready;
    offline=true;
    return mini.load();
  }).catch(()=>{offline=false;});
} else mini.load().catch(()=>{});
