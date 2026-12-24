(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls)=>{
    const n=document.createElement(tag);
    if(text!=null) n.textContent=text;
    if(cls) n.className=cls;
    return n;
  };
  function icon(name) {
    const n=document.createElementNS("http://www.w3.org/2000/svg","svg");
    n.setAttribute("viewBox","0 0 24 24");
    n.setAttribute("aria-hidden","true");
    n.setAttribute("focusable","false");
    n.innerHTML=icons[name];
    return n;
  }
  document.querySelectorAll("[data-icon]").forEach(n=>n.append(icon(n.dataset.icon)));
  const D=Drill, field=$("answer"), select=$("scope"), panel=$("panel");
  const percent=(hits,n)=>n?Math.round(100*hits/n)+"%":"–";
  const storageWarning=()=>{$("notice").textContent="Browser storage unavailable. Progress is temporary.";};
  let state=D.fresh();
  function restore(){
    try {
      const saved=JSON.parse(localStorage.getItem(D.key));
      if(saved && Object.hasOwn(Scripts,saved.script) && saved.lessons) state=saved;
    } catch {storageWarning();}
  }
  function save(){
    try {localStorage.setItem(D.key,JSON.stringify(state));} catch {storageWarning();}
  }
  restore();
  let set,l,active,previous;
  const morse=()=>state.script==="morse";
  const touch=matchMedia("(pointer:coarse)");
  const focus=()=>field.focus({preventScroll:true});
  const isQuiz=()=>active.status==="open";
  const asDots=s=>s.replaceAll(".","·").replaceAll("-","−");
  const title=q=>morse()?q.blocks.map(b=>asDots(b.glyph)).join("  "):q.text;
  const label=s=>s==="-"?"silent":s;

  // JoeDeRose's recorded E and T include a one-unit trailing gap. Schedule the
  // clips on one clock to preserve spacing even when the page is busy.
  let audio,buffers,queue=[],generation=0;
  function stop() {
    generation++;
    for(const src of queue) src.stop();
    queue=[];
    $("play").classList.remove("playing");
  }
  async function play(){
    stop();
    const tag=generation;
    try {
      audio??=new AudioContext();
      await audio.resume();
      buffers??=Promise.all(["dit","dah"].map(async stem=>{
        const response=await fetch(stem+".ogg");
        if(!response.ok) throw Error("Morse recording unavailable");
        return audio.decodeAudioData(await response.arrayBuffer());
      }));
      const [dit,dah]=await buffers;
      if(tag!==generation||!morse()||document.hidden) return;
      $("play").classList.add("playing");
      let time=audio.currentTime+.03;
      for(const b of active.q.blocks){
        for(const mark of b.glyph){
          const src=audio.createBufferSource();
          src.buffer=mark==="."?dit:dah;
          src.connect(audio.destination);
          src.start(time);
          queue.push(src);
          time+=src.buffer.duration;
        }
        time+=.2;
      }
      queue.at(-1).onended=()=>{
        if(tag===generation){queue=[];$("play").classList.remove("playing");}
      };
    }catch{
      buffers=null;
      if(tag===generation) {
        $("notice").textContent="Audio unavailable. Visual Morse is still available.";
        l.hear=false;
        showQuestion();
      }
    }
  }
  $("play").onclick=play;
  $("ear").onclick=()=>{
    l.hear=!l.hear;
    showQuestion();
    if(l.hear) play(); else stop();
  };
  function scope(){
    const basics=({ja:["Basic 46"],ko:["Basic 24"]})[state.script]||[];
    const opts=l.mode==="symbols"?["Guided",...basics,"All",...new Set(set.symbols.map(p=>p.group))]:
      l.mode==="blends"?[1,2,3,4]:["Short","All"];
    const current=l.mode==="symbols"?l.range:l.mode==="blends"?l.size:l.length;
    select.replaceChildren(...opts.map(o=>{
      const text=l.mode==="blends"?o+" "+(o===1?"unit":"units"):l.mode==="words"?o+" words":o;
      return new Option(text,o,false,o===current);
    }));
    select.title=select.selectedOptions[0].textContent;
    $("modes").querySelector('[data-mode="blends"]').textContent=morse()?"Groups":"Blends";
  }
  function slide(){
    const btn=$("modes").querySelector("[aria-pressed=true]");
    Object.assign($("thumb").style,{transform:"translate("+btn.offsetLeft+"px,"+btn.offsetTop+"px)",
      width:btn.offsetWidth+"px",height:btn.offsetHeight+"px"});
  }
  function switchTo(){
    stop();
    previous=null;
    set=Scripts[state.script];
    l=D.lesson(state);
    for(const b of $("scripts").children) b.setAttribute("aria-pressed",b.dataset.id===state.script);
    for(const b of $("modes").querySelectorAll("button")) b.setAttribute("aria-pressed",b.dataset.mode===l.mode);
    scope();
    slide();
    window.requestAnimationFrame(()=>$("modes").classList.add("ready"));
    showQuestion();
    if(!touch.matches&&!panel.open) focus();
  }
  $("scripts").onclick=e=>{
    const id=e.target.closest("button")?.dataset.id;
    if(id && id!==state.script){state.script=id;switchTo();}
  };
  $("modes").onclick=e=>{
    const mode=e.target.dataset.mode;
    if(mode && mode!==l.mode){l.mode=mode;switchTo();}
  };
  select.onchange=()=>{
    if(l.mode==="symbols") l.range=select.value;
    if(l.mode==="blends") l.size=Number(select.value);
    if(l.mode==="words") l.length=select.value;
    switchTo();
  };
  function fit() {
    const node=$("glyph");
    const box=$("sheet");
    const height=box.clientHeight;
    const maxWidth=box.clientWidth-12-(morse()&&height<144?128:0);
    const size=morse()?88:Math.min(174,height*.69);
    node.style.fontSize=size+"px";
    const scale=Math.min(1,maxWidth/Math.max(1,node.offsetWidth),(height-5)/Math.max(1,node.offsetHeight));
    node.style.fontSize=Math.max(10,size*scale)+"px";
  }
  function sizeScreen(){
    const height=Math.round(window.visualViewport?.height||innerHeight);
    document.documentElement.style.setProperty("--height",height+"px");
    document.documentElement.classList.toggle("compact",height<490||touch.matches&&height<545);
    slide();
    fit();
    if(document.activeElement===field && field.getBoundingClientRect().bottom>height)
      field.scrollIntoView({block:"nearest"});
  }
  function scores(){
    const s=l.daily[D.day()]||{},n=s.done||0, streak=D.streak(state);
    $("days").textContent=streak+(streak===1?" day":" days");
    $("count").textContent=n>=30?n:n+" / 30";
    $("fill").style.width=Math.min(100,n/30*100)+"%";
    $("rate").textContent=percent(s.hits,s.tries);
    $("today").title=set.name+" today: "+(s.hits||0)+" of "+(s.tries||0)+" unassisted first tries";
  }
  function wikiLink(part,compact=false){
    const ref=pronunciation(state.script,part);
    if(!ref) return null;
    const link=el("a",null,"wiki");
    link.href=ref.url;
    link.referrerPolicy="no-referrer";
    link.dir="ltr";
    const sample=ref.example?" in "+ref.example:"";
    link.title="Hear "+part.sound+" ["+ref.symbol+"]"+sample+" on "+ref.site;
    link.setAttribute("aria-label",(part.glyph||"")+" "+link.title);
    if(compact) return link;
    const phonetic=el("span","["+ref.symbol+"]","ipa");
    phonetic.append(icon("external-link"));
    link.append(phonetic);
    if(ref.example){
      const word=el("small",null,"example");
      word.lang="ko";
      const index=part.sound==="we"?2:0;
      word.append(ref.example.slice(0,index),el("mark",ref.example[index]),ref.example.slice(index+1));
      link.append(word);
    }
    return link;
  }
  // Stay in one tab. A history entry also survives a Back navigation where
  // Firefox has evicted the document instead of keeping the dialog alive.
  panel.addEventListener("click",e=>{
    const link=e.target.closest("a.wiki");
    if(!link||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey) return;
    const soundKey={script:state.script,top:panel.scrollTop,id:link.dataset.id};
    history.replaceState({...history.state,soundKey},"");
  });
  window.addEventListener("pageshow",()=>{
    if(!history.state?.soundKey) return;
    const {soundKey,...rest}=history.state;
    history.replaceState(rest,"");
    if(soundKey.script!==state.script) return;
    if(!panel.open) showPanel("guide");
    const link=[...panel.querySelectorAll("a.wiki")].find(n=>n.dataset.id===soundKey.id);
    link?.focus({preventScroll:true});
    panel.scrollTop=soundKey.top;
  });
  function feedback(){
    const f=$("feedback");
    const {status,q,marks}=active;
    f.replaceChildren();
    f.className=status;
    if(status==="open"){
      if(previous){
        const last=el("span",null,"last");
        const text=el("b",title(previous.q));text.lang=set.lang;
        last.append(icon("check"),text,el("span",label(D.answer(previous.q))));
        f.append(last);
      }
      return;
    }
    f.append(el("span",({new:"First look",miss:"Try again",shown:"Reading"})[status],"badge"));
    if(q.blocks.length===1){
      f.append(el("strong",label(D.answer(q))));
      for(const part of q.blocks[0].parts){
        const link=wikiLink(part);
        if(link) f.append(link);
      }
    } else {
      const row=el("div",null,"breakdown");
      row.dir=state.script==="he"?"rtl":"ltr";
      let index=0;
      for(const b of q.blocks){
        const part=b.parts.find(p=>pronunciation(state.script,p));
        const pair=part?wikiLink(part,true):el("span");
        pair.classList.add("pair");
        if(marks?.slice(index,index+b.parts.length).includes(false)) pair.classList.add("missed");
        index+=b.parts.length;
        const g=el("b",morse()?asDots(b.glyph):b.glyph);
        g.lang=set.lang;
        const reading=el("small",b.parts.map(p=>p.sound).join("")||"–");
        reading.dir="ltr";
        pair.append(g,reading);
        row.append(pair);
      }
      f.append(row);
    }
  }
  function showQuestion(){
    active=D.next(set,l);
    const {q}=active;
    const final=q.blocks[0].parts[0]?.group==="Finals";
    $("position").hidden=state.script!=="ko"||l.mode!=="symbols"||!["Initials","Finals","Tense"].includes(q.blocks[0].parts[0]?.group);
    $("position").textContent=final?"Final":"Initial";
    const glyph=$("glyph");
    glyph.lang=set.lang;
    glyph.dir=state.script==="he"?"rtl":"ltr";
    glyph.replaceChildren();
    glyph.removeAttribute("aria-label");
    if(morse()){
      if(l.hear&&isQuiz()){
        glyph.append(icon("audio-lines"));
        glyph.setAttribute("aria-label","Morse audio");
      } else {
        for(const b of q.blocks){
          const group=el("span",null,"code");
          for(const m of b.glyph) group.append(el("b",null,m==="-"?"dash":"dot"));
          glyph.append(group);
        }
        glyph.setAttribute("aria-label",title(q));
      }
    } else glyph.textContent=q.text;
    $("audio").hidden=!morse();
    $("ear").setAttribute("aria-pressed",!!l.hear);
    $("reveal").disabled=!isQuiz();
    field.placeholder=morse()?"Decode":"Type the sound";
    field.value=active.typed;
    feedback();
    scores();
    fit();
    save();
  }
  function respond(value){
    const done=D.submit(l,value);
    if(done){
      stop();
      previous=done;
    }else{
      active.typed="";
      previous=null;
    }
    showQuestion();
    focus();
    if(done&&morse()&&l.hear) play();
  }
  field.oninput=e=>{
    if(e.isComposing) return;
    active.typed=field.value;
    if(D.matches(active.q,field.value)) respond(field.value);
    else save();
  };
  field.oncompositionend=()=>field.oninput({});
  $("drill").onsubmit=e=>{
    e.preventDefault();
    if(field.value.trim()) respond(field.value); else focus();
  };
  $("reveal").onclick=()=>respond(null);
  // Keep the on-screen keyboard open between trials and after a hint.
  for(const button of [$("check"),$("reveal"),$("play"),$("ear")]){
    button.onpointerdown=e=>{if(document.activeElement===field) e.preventDefault();};
  }
  function showPanel(kind){
    stop();
    const progress=kind==="progress";
    const content=$("content");
    $("panelTitle").textContent=set.name+" · "+(progress?"Progress":"Sound key");
    content.replaceChildren();
    if(progress){
      const scores=Object.values(l.scores);
      const sum=key=>scores.reduce((n,s)=>n+s[key],0);
      const summary=el("div",null,"summary");
      for(const [label,value] of [
        ["Practiced",scores.filter(s=>s.seen).length+" / "+set.symbols.length],
        ["Symbol recall",percent(sum("hits"),sum("tries"))],
        ["Completed",Object.values(l.daily).reduce((n,s)=>n+s.done,0)]]){
        const cell=el("div",label);cell.append(el("strong",value));summary.append(cell);
      }
      const week=el("div",null,"week");
      for(let i=6;i>=0;i--){
        const d=new Date();
        d.setDate(d.getDate()-i);
        const entry=el("div",i?d.toLocaleDateString("en",{weekday:"short"}):"Today");
        const count=l.daily[D.day(d)]?.done||0;
        entry.title=D.day(d);
        entry.append(el("b",count,count?"done":""));
        week.append(entry);
      }
      content.append(summary,el("h3","Last seven days"),week,el("p","First tries only. First looks, reveals and corrections are unscored. Progress stays in this browser."));
    } else {
      for(const para of set.guide) content.append(el("p",para));
    }
    const groups=new Map();
    for(const p of set.symbols){
      if(!groups.has(p.group)){
        const chart=el("div",null,"chart "+state.script);
        content.append(el("h3",p.group),chart);
        groups.set(p.group,chart);
      }
      const {tries,hits}=D.stat(l,p.id);
      const link=progress?null:wikiLink(p);
      const cell=link||el("div");
      cell.classList.add("entry");
      const glyph=el("b",morse()?asDots(p.glyph):p.glyph);
      glyph.lang=set.lang;
      cell.prepend(glyph);
      if(progress){
        cell.append(el("strong",percent(hits,tries)),el("small",hits+" / "+tries));
        if(tries) cell.classList.add(hits/tries<.8?"bad":"good");
      } else {
        const reading=el("strong",label(p.sound));
        glyph.after(reading);
        const more=p.alts.filter(a=>a!==label(p.sound));
        if(more.length) reading.after(el("small",more.join(" / ")));
        if(link) link.dataset.id=p.id;
      }
      groups.get(p.group).append(cell);
    }
    if(!progress) content.append($("credits").content.cloneNode(true));
    panel.showModal();
    panel.scrollTop=0;
  }
  $("progress").onclick=$("streak").onclick=$("today").onclick=()=>showPanel("progress");
  $("guide").onclick=()=>showPanel("guide");
  $("close").onclick=()=>panel.close();
  panel.onclick=e=>{
    const r=panel.getBoundingClientRect();
    if(e.target===panel&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)) panel.close();
  };
  panel.onclose=()=>{if(!touch.matches)focus();};
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden) stop();
    else {restore();switchTo();}
  });
  window.addEventListener("storage",e=>{if(e.key===D.key&&!document.hidden){restore();switchTo();}});
  switchTo();
  sizeScreen();
  window.addEventListener("resize",sizeScreen);
  window.visualViewport?.addEventListener("resize",sizeScreen);
  document.fonts.ready.then(sizeScreen);
  new ResizeObserver(fit).observe($("sheet"));
})();
