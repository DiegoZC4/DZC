import {summary} from './care.js';

const tokenKey='stretch:widget-link';
const sentKey='stretch:widget-last-request';

export function snapshot(book,now) {
  const s=summary(book,now);
  return [1,s.date,s.count,s.grip,s.until,s.wait,s.stretch,s.moves,s.days,s.care,s.goal,+s.due].join(',');
}

export function widgetRequest(data,token,pin='none') {
  if (!/^[0-9a-f]{32}$/.test(token) || !['none','grip','stretch','plan'].includes(pin)) throw Error('Invalid widget link');
  // Intent extras, not HTTP query parameters. No browser fallback to a public URL.
  return 'intent://stretch/status#Intent;scheme=diegoroutines;package=com.diego.routinewidgets;'+
    'S.snapshot='+encodeURIComponent(data)+';S.token='+token+';S.pin='+pin+';end';
}

export function widgetsChanged(book,now) {
  return !!localStorage.getItem(tokenKey) && localStorage.getItem(sentKey)!==snapshot(book,now);
}

export function sendWidgets(book,now,pin) {
  let token=localStorage.getItem(tokenKey);
  if (!token) {
    token=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
    localStorage.setItem(tokenKey,token);
  }
  const data=snapshot(book,now);
  const url=widgetRequest(data,token,pin);
  localStorage.setItem(sentKey,data);
  location.href=url;
}
