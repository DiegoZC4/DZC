import {dateKey,dayOf,streak,moves,nextSession} from './routine.js';

export const circuit=[
  ['step','Low step-ups','6–10 per side or a comfortable squat session'],
  ['curl','Hamstring curls','8–12 reps · band or machine'],
  ['calf','Supported calf raises','10–15 reps · straight or bent knee'],
  ['balance','Single-leg balance','20–30 s per side · near a support'],
  ['shoulder','Band external rotation','10–15 per side · elbow at your side']
];
export const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
export const defaultDays=(1<<1)|(1<<4);

export function todayPlan(book,now) {
  const day=dayOf(book,dateKey(now));
  const mask=book.settings.ptDays ?? defaultDays;
  const filled=circuit.filter(([id])=>day.care?.includes(id)).length;
  const weekday=new Date(now).getDay();
  const scheduled=i=>!!(mask & (1<<((weekday+i)%7)));
  const recovering=!!dayOf(book,dateKey(now,-1)).care?.length;
  const due=filled>0 || (scheduled(0) && !recovering);
  const next=[1,2,3,4,5,6,7,8].find(i=>scheduled(i) && !(filled && i===1));
  return {mask,filled,due,recovering,day,next:next ? weekdays[(weekday+next)%7] : 'Off',
    stretch:moves.filter(id=>day.moves[id]?.done).length};
}

export function checkMove(book,now,id) {
  if (!circuit.some(([key])=>id===key)) throw Error('Unknown exercise');
  const date=dateKey(now);
  const day=book.days[date] ??= dayOf(book,date);
  const checked=new Set(day.care);
  if (checked.has(id)) checked.delete(id);
  else checked.add(id);
  day.care=[...checked];
}

// The widget never needs exercises, loads, personal details, or individual logs.
export function summary(book,now) {
  const p=todayPlan(book,now);
  return {date:dateKey(now),count:p.day.grip.length,grip:streak(book,'grip',now),
    until:nextSession(book,now)?.at || 0,wait:book.settings.wait,
    stretch:streak(book,'stretch',now),moves:p.stretch,days:p.mask,
    care:p.filled,goal:circuit.length,due:p.due};
}

export function carePage(book,now,icon) {
  const p=todayPlan(book,now);
  const done=p.filled===circuit.length;
  const title=done?'Circuit complete':p.due?'Strength today':p.recovering?'Recovery day':'Next strength day';
  const schedule=p.due && !done ? p.filled+' of '+circuit.length : p.next;
  const buttons=[1,2,3,4,5,6,0].map(i=>
    `<button data-action="weekday:${i}" aria-pressed="${!!(p.mask & (1<<i))}" title="${weekdays[i]}">${weekdays[i]}</button>`).join('');
  const rows=circuit.map(([id,name,reps])=>{
    const checked=!!p.day.care?.includes(id);
    return `<button class="care-row" data-action="check:${id}" aria-pressed="${checked}">
       <span class="check">${checked?icon('Check'):''}</span><span>${name}<small>${reps}</small></span></button>`;
  }).join('');
  const cue=nextSession(book,now);
  const interval=cue && cue.at>now ? ' · '+new Date(cue.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}) : '';
  return `<div class="summary"><h2>${title}</h2><strong>${schedule}</strong></div>
    <div class="days" role="group" aria-label="Strength days">${buttons}</div>
    <div class="care-links">
      <button data-action="mode:stretch"><span>Daily stretches</span>${p.stretch} / 3 ${icon('ChevronRight')}</button>
      <button data-action="mode:grip"><span>Grip · optional</span>${p.day.grip.length} today${interval} ${icon('ChevronRight')}</button>
    </div>
    <details class="circuit" ${p.due?'open':''}>
      <summary>Strength &amp; balance <small>1–2 rounds · 10–15 min</small></summary>
      <p>Warm up first. Easy walking or light sled drags are optional.</p>
      ${rows}
      <p>Start with one round. Leave 2–3 reps in reserve. Add a second round only if comfortable during and the next day.</p>
      <p>Stop for joint pain, swelling or slipping. Missed days do not carry over.</p>
    </details>`;
}
