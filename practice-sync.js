// Local Android handoff. One explicit tap, a fixed package, no server or profile data.
(() => {
  "use strict";
  const tools = new Set(["soundout", "doomsday", "weightup"]);
  const day = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  function summary(days, now = new Date()) {
    const cursor = new Date(now);
    cursor.setHours(12,0,0,0);
    const today = day(cursor);
    const count = key => Number.isSafeInteger(days[key]) && days[key]>0 ? Math.min(99999,days[key]) : 0;
    const done = count(today);
    if (!done) cursor.setDate(cursor.getDate()-1);
    let streak = 0;
    while (count(day(cursor)) && streak<99999) {
      streak++;
      cursor.setDate(cursor.getDate()-1);
    }
    return [2,today,done,streak].join(",");
  }
  function handoff(kind, days) {
    if (!tools.has(kind)) throw Error("Unknown practice widget");
    const key = "practice.widget."+kind+".link";
    let token = localStorage.getItem(key);
    if (!/^[a-f0-9]{32}$/.test(token)) {
      token = Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,"0")).join("");
      localStorage.setItem(key,token);
    }
    return "intent://practice/status#Intent;scheme=diegoroutines;package=com.diego.routinewidgets;"+
      "S.kind="+kind+";S.snapshot="+encodeURIComponent(summary(days))+";S.token="+token+";end";
  }
  function mount(button, kind, daily) {
    if (!button || !/Android/i.test(navigator.userAgent)) return;
    button.type="button";
    button.title="Sync "+kind+" streak with phone widget";
    button.setAttribute("aria-label",button.title);
    // Lucide Smartphone, ISC.
    button.innerHTML='<svg aria-hidden="true" focusable="false" width="19" height="19" viewBox="0 0 24 24" style="fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><rect x="6" y="2" width="12" height="20" rx="2" ry="2"/><path d="M12 18h.01"/></svg><span>Sync</span>';
    button.hidden=false;
    button.style.display="inline-flex";
    button.style.alignItems="center";
    button.style.justifyContent="center";
    button.style.minHeight="44px";
    button.style.gap="4px";
    button.onclick=()=>{
      try {
        const url=handoff(kind,daily());
        location.href=url;
      } catch {
        button.querySelector("span").textContent="Retry";
      }
    };
  }
  window.PracticeSync = Object.freeze({mount,summary,day});
})();
