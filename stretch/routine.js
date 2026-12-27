export const defaults = {duration:360, hand:10, weight:35, wait:180, sets:1, hold:90, reps:6, chime:true};
export const moves = ['front','middle','overhead'];
export const names = {grip:'Rolling Thunder', front:'Front splits', middle:'Middle split',
  overhead:'Overhead wall slide', warm:'Warm-up'};
export const fresh = () => ({version:1, settings:{...defaults}, days:{}, run:null, mode:'grip'});
export const clock = seconds => {
  const s = Math.max(0, Math.ceil(seconds));
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
};
export function dateKey(ms = Date.now(), offset = 0) {
  const d = new Date(ms);
  d.setDate(d.getDate()+offset);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
export function dayOf(book, date) {
  return book.days[date] ?? {grip:[], moves:{}};
}
export function credited(day, mode) {
  if (mode === 'grip') return !!day.grip.length;
  if (mode === 'stretch') return moves.every(id => day.moves[id]?.done);
  return !!day.moves[mode]?.done;
}
export function streak(book, mode, now) {
  let n = 0, i = credited(dayOf(book,dateKey(now)),mode) ? 0 : -1;
  while (credited(dayOf(book,dateKey(now,i--)),mode)) n++;
  return n;
}
export function nextSession(book, now) {
  const last = dayOf(book,dateKey(now)).grip.at(-1) ?? dayOf(book,dateKey(now,-1)).grip.at(-1);
  if (!last?.at) return null;
  const interval = book.settings.wait * 60000;
  return {at:last.at+interval, fraction:Math.max(0,Math.min(1,(now-last.at)/interval))};
}

// The two split timers share today's goal. Edits after a completed hold only
// affect future days; a partial first hold can be retimed without losing work.
export function goal(book, date) {
  const {front,middle,overhead} = dayOf(book,date).moves;
  const split = front || middle;
  const lockedHold = !!split && [front,middle].some(m => m && m.elapsed >= 1000*m.hold);
  const lockedSets = !!(front?.done || middle?.done);
  const hold = lockedHold ? split.hold : book.settings.hold;
  const sets = lockedSets ? split.sets : book.settings.sets;
  const reps = overhead?.reps ?? book.settings.reps;
  let minSets = 1;
  if (!lockedSets) for (const id of ['front','middle']) {
    const m = dayOf(book,date).moves[id];
    if (m) minSets = Math.max(minSets, phaseAt(plan(id,{hold,sets}),m.elapsed).phase.round);
  }
  const first = Math.max(front?.elapsed || 0,middle?.elapsed || 0);
  return {hold,sets,reps,lockedHold,lockedSets,lockedReps:!!overhead,minSets,
    minHold:lockedHold ? 5 : 5*(1+Math.floor(first/5000))};
}

export function plan(id, s, fixed = []) {
  const phases = [];
  let duration = 0;
  function add(name,seconds,round,pose,detail='',rest=false) {
    const start = duration;
    duration += seconds*1000;
    phases.push({name,start,end:duration,round,pose,detail,rest});
  }
  switch (id) {
    case 'grip': {
      let left = s.duration/2, n = 0;
      while (left > 0) {
        const hold = Math.min(left,fixed[n] || s.hand);
        left -= hold;
        add('Left hand',hold,++n,'grip');
        add('Right hand',hold,n,'grip');
      }
      break;
    }
    case 'front':
      for (let i=1; i<=s.sets; i++) for (const side of ['Left','Right']) {
        if (phases.length) add('Switch sides',10,i,'rest',side+' foot forward',true);
        add('Low lunge',s.hold,i,'lunge',side+' foot forward');
        add('Change position',15,i,'half',side+' foot forward',true);
        add('Half split',s.hold,i,'half',side+' foot forward');
      }
      break;
    case 'middle':
      for (let i=1; i<=s.sets; i++) {
        if (i>1) add('Rest',10,i,'rest','',true);
        add('Middle split',s.hold,i,'straddle');
      }
      break;
    case 'overhead':
      for (let i=1; i<=s.reps; i++) {
        add('Slide up',2,i,'wall');
        add('Slide down',2,i,'wall');
      }
      break;
    case 'warm': add('Walk or march',300,1,'warm'); break;
    default: throw Error('Unknown exercise');
  }
  return {id, duration, phases};
}
export function phaseAt(p, elapsed) {
  const index = p.phases.findIndex(step => step.end > elapsed);
  return {index, phase:p.phases[index], left:p.duration-elapsed};
}
export function elapsedMs(run, now) {
  return run.started == null ? run.elapsed : run.elapsed + (now-run.started);
}
export function prepare(book,id,now) {
  const date = dateKey(now);
  const progress = dayOf(book,date).moves[id];
  const {sets,hold,reps} = goal(book,date);
  const settings = id === 'grip' ? {...book.settings} : {sets,hold,reps};
  return {id, date, settings, fixed:[], started:null,
    elapsed:progress && !progress.done ? progress.elapsed : 0};
}
export const schedule = run => plan(run.id, run.settings, run.fixed);
export function begin(book, id, now) {
  if (book.run?.started != null) return;
  const run = book.run = book.run || prepare(book,id,now);
  run.started = now + (run.id === 'grip' ? 5000 : 0);
}
export function fixedHolds(run) {
  const seconds = [];
  for (const phase of schedule(run).phases) {
    if (phase.start >= run.elapsed) break;
    if (phase.name === 'Left hand') seconds.push((phase.end-phase.start)/1000);
  }
  return seconds;
}
export function updateSetting(book,key,value,now) {
  const run = book.run;
  if (run?.started != null) return;
  if (run?.id === 'grip') {
    if (key === 'hand' || key === 'duration') run.fixed = fixedHolds(run);
    run.settings[key] = value;
  }
  book.settings[key] = value;
  if (key !== 'sets' && key !== 'hold') return;
  const date = dateKey(now);
  const g = goal(book,date);
  for (const id of ['front','middle']) {
    const m = dayOf(book,date).moves[id];
    if (m) Object.assign(m,{hold:g.hold,sets:g.sets});
  }
}

// Only the persisted clock, never decoded video time or a JS tick count,
// earns credit. Delayed wakeups log the actual deadline on the start day.
export function record(book, run, elapsed, now) {
  const {id,date,settings:s} = run;
  const p = schedule(run);
  const done = elapsed >= p.duration;
  if (elapsed > 0 && (id !== 'grip' || done)) {
    const day = book.days[date] ??= dayOf(book,date);
    if (id === 'grip') {
      const {duration,hand,weight} = s;
      day.grip.push({duration,hand,weight,at:now, fixed:run.fixed});
    } else {
      const goal = id==='overhead' ? {reps:s.reps} : id==='warm' ? {} : {sets:s.sets,hold:s.hold};
      day.moves[id] = {...goal,elapsed:Math.min(elapsed,p.duration),done};
    }
  }
  book.run = null;
  if (!done && id==='grip' && elapsed>0) book.run = {...run,elapsed,started:null};
  return done;
}
export function reconcile(book, now, pause=false) {
  const run = book.run;
  if (!run || run.started == null) return false;
  const elapsed = Math.max(run.elapsed, elapsedMs(run,now));
  const duration = schedule(run).duration;
  if (!pause && elapsed < duration) return false;
  return record(book,run,elapsed,now-Math.max(0,elapsed-duration));
}
export function manual(book,id,now) {
  const r = book.run ?? prepare(book,id,now);
  const p = schedule(r);
  const stop = p.phases.find(step => step.end>r.elapsed && (step.pose==='half' || step.pose==='straddle') && !step.rest);
  return record(book,r,stop?.end ?? p.duration,now);
}
export function validate(book) {
  if (book.version!==1 || !['stretch','grip','plan'].includes(book.mode) || !book.days ||
      Array.isArray(book.days) || typeof book.days!=='object') throw Error('Not a Stretch backup');
  const valid = (n,min,max,step=1) => Number.isFinite(n) && n>=min && n<=max && !(n%step);
  const split = s => valid(s?.sets,1,6) && valid(s?.hold,5,120,5);
  const load = s => valid(s?.hand,5,60,5) && Number.isFinite(s.weight) && s.weight>=0 && s.weight<10000;
  const grip = s => load(s) && valid(s.duration,30,3600,30) &&
    (s.fixed===undefined || (Array.isArray(s.fixed) && s.fixed.every(n=>valid(n,5,60,5)) &&
      s.fixed.reduce((a,b)=>a+2*b,0)<=s.duration));
  const s = book.settings;
  if (s?.ptDays!==undefined && !valid(s.ptDays,0,127)) throw Error('Invalid schedule');
  if (!split(s) || !grip(s) || !valid(s.reps,6,12) || !valid(s.wait,30,1440,30) ||
      typeof s.chime!=='boolean') throw Error('Invalid settings');
  const isDate = key => typeof key==='string' && /^\d{4}-\d\d-\d\d$/.test(key) &&
    dateKey(Date.parse(key+'T12:00:00'))===key;
  for (const [key,d] of Object.entries(book.days)) {
    if (d.care!==undefined && (!Array.isArray(d.care) ||
        !d.care.every(id=>['step','curl','calf','balance','shoulder'].includes(id))))
      throw Error('Invalid exercise checklist');
    if (!isDate(key) || !Array.isArray(d.grip) || !d.grip.every(x=>grip(x) && (x.at===null || valid(x.at,1,8e15))) ||
        !d.moves || Array.isArray(d.moves) || typeof d.moves!=='object') throw Error('Invalid day');
    if (d.incomplete && (!load(d.incomplete) || !valid(d.incomplete.remaining,1,3600)))
      throw Error('Invalid partial session');
    for (const [id,m] of Object.entries(d.moves)) {
      if (![...moves,'warm'].includes(id) || (id==='overhead' && !valid(m.reps,6,12)) ||
          (['middle','front'].includes(id) && !split(m))) throw Error('Invalid exercise');
      const duration = plan(id,m).duration;
      if (!valid(m.elapsed,0,duration) || m.done!==(m.elapsed===duration)) throw Error('Invalid progress');
    }
    const {front,middle} = d.moves;
    if (front && middle && (front.hold!==middle.hold || front.sets!==middle.sets)) throw Error('Conflicting goals');
  }
  if (book.pausedGrip && (book.mode==='grip' || book.pausedGrip.id!=='grip' || book.pausedGrip.started!==null))
    throw Error('Invalid paused timer');
  if (book.run && book.mode!==(book.run.id==='grip'?'grip':'stretch')) throw Error('Wrong routine');
  for (const r of [book.run,book.pausedGrip]) {
    if (r==null) continue;
    if (!isDate(r.date) || ![...moves,'warm','grip'].includes(r.id) || !Array.isArray(r.fixed) ||
        (r.id==='grip' ? !grip({...r.settings,fixed:r.fixed}) : !split(r.settings) || !valid(r.settings.reps,6,12)) ||
        !valid(r.elapsed,0,schedule(r).duration-1) || !(r.started===null || valid(r.started,1,8e15)))
      throw Error('Invalid timer');
  }
  return book;
}
