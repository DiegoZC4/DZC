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
  // Saved runs contain copies of the old spellings, including pending retries.
  function refreshHebrew(lesson){
    for(const [mode,run] of Object.entries(lesson?.runs||{})){
      for(const item of [run.active,...run.retries]){
        if(!item) continue;
        if(mode.startsWith("words.")){
          item.q=Scripts.he.words.find(w=>w.text===item.q.text)??item.q;
        } else {
          for(const b of item.q.blocks) b.parts=b.parts.map(p=>Scripts.he.get(p.id));
        }
      }
    }
  }
  function restore(){
    try {
      const saved=JSON.parse(localStorage.getItem(D.key));
      if(saved && Object.hasOwn(Scripts,saved.script) && saved.lessons){
        refreshHebrew(saved.lessons.he);
        state=saved;
      }
    } catch {storageWarning();}
  }
  function save(){
    try {localStorage.setItem(D.key,JSON.stringify(state));} catch {storageWarning();}
  }
  restore();
  let set,l,active,previous;
  const morse=()=>state.script==="morse";
  const touch=matchMedia("(pointer:coarse)");
  const mobile=matchMedia("(pointer:coarse), (max-width:670px)");
  const menu=$("menu"),pickers=$("pickers");
  const menuOpen=()=>menu.getAttribute("aria-expanded")==="true";
  const focus=()=>field.focus({preventScroll:true});
  const isQuiz=()=>active.status==="open";
  const asDots=s=>s.replaceAll(".","·").replaceAll("-","−");
  const title=q=>morse()?q.blocks.map(b=>asDots(b.glyph)).join("  "):q.text;
  const label=s=>s==="-"?"silent":s;
  const sample=$("sample"),speaker=$("play");
  const keepKeyboard=e=>{if(document.activeElement===field) e.preventDefault();};
  function soundPart(block){
    if(morse()) return block.parts[0];
    // A vowel mark changes the Hindi consonant's inherent "a". Favor that mark
    // and keep the vowel shortcut for composed Hangul syllables.
    const vowel=block.parts.find(p=>p.group==="Vowel signs"||
      (state.script==="ko"&&p.group?.endsWith("owels")));
    return vowel||block.parts.find(p=>pronunciation(state.script,p));
  }
  let playingButton,blockedPart;

  // JoeDeRose's recorded E and T include a one-unit trailing gap. Schedule the
  // clips on one clock to preserve spacing even when the page is busy.
  let audio,buffers,queue=[],generation=0;
  function stop() {
    generation++;
    blockedPart=null;
    sample.onended=null;
    sample.pause();
    playingButton?.classList.remove("playing");
    playingButton=null;
    for(const src of queue) src.stop();
    queue=[];
    speaker.classList.remove("playing","blocked");
  }
  function started(button,part){
    playingButton=button;
    button.classList.add("playing");
    speaker.classList.remove("blocked");
    if(!panel.open) speaker.classList.add("playing");
    // Only actual playback counts. A blocked attempt must not consume a first look.
    if(!D.parts(active.q).some(p=>p.id===part.id && p.sound===part.sound)) return;
    if(active.status==="new") (l.heard??={})[part.id]=true;
    else if(isQuiz()&&!morse()) active.assisted=true;
    else return;
    save();
  }
  async function playClip(part,button=speaker){
    const ref=pronunciation(state.script,part);
    stop();
    const tag=generation;
    const errorText="Recording unavailable. Tap to retry.";
    if($("notice").textContent===errorText) $("notice").textContent="";
    try {
      if(sample.getAttribute("src")!==ref.src||sample.error) sample.src=ref.src;
      else sample.currentTime=0;
      await sample.play();
    } catch(error) {
      if(tag!==generation) return;
      if(error.name==="NotAllowedError"&&!panel.open){
        blockedPart=part;
        speaker.classList.add("blocked");
      } else $("notice").textContent=errorText;
      return;
    }
    if(tag!==generation) return;
    started(button,part);
    sample.onended=()=>{if(tag===generation) stop();};
  }
  function retryBlocked(){
    if(blockedPart) playClip(blockedPart);
    else if(morse()&&speaker.classList.contains("blocked")) playMorse();
  }
  field.addEventListener("click",retryBlocked);
  field.addEventListener("keydown",retryBlocked);
  async function playMorse(blocks=active.q.blocks,button=speaker){
    stop();
    const tag=generation;
    try {
      audio??=new AudioContext();
      if(audio.state==="suspended") speaker.classList.add("blocked");
      await audio.resume();
      if(tag!==generation) return;
      buffers??=Promise.all(["dit","dah"].map(async stem=>{
        const response=await fetch(stem+".ogg");
        if(!response.ok) throw Error("Morse recording unavailable");
        return audio.decodeAudioData(await response.arrayBuffer());
      }));
      const [dit,dah]=await buffers;
      if(tag!==generation||!morse()||document.hidden) return;
      let time=audio.currentTime+.03;
      for(const b of blocks){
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
      started(button,blocks[0].parts[0]);
      queue.at(-1).onended=()=>{if(tag===generation) stop();};
    }catch{
      if(tag===generation) {
        stop();
        buffers=null;
        $("notice").textContent="Audio unavailable. Visual Morse is still available.";
        l.hear=false;
        showQuestion();
      }
    }
  }
  function cue(advanced=false){
    if(document.hidden||panel.open) return;
    const part=soundPart(active.q.blocks[0]);
    const intro=part&&active.status==="new"&&!l.heard?.[part.id]&&!D.stat(l,part.id).seen;
    if(morse()){
      if(intro||advanced&&l.hear) playMorse();
    } else if(intro) playClip(part);
  }
  $("ear").onclick=()=>{
    l.hear=!l.hear;
    showQuestion();
    if(l.hear) playMorse(); else stop();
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
    if(!btn.offsetWidth) return;
    Object.assign($("thumb").style,{transform:"translate("+btn.offsetLeft+"px,"+btn.offsetTop+"px)",
      width:btn.offsetWidth+"px",height:btn.offsetHeight+"px"});
  }
  function closeMenu(){
    if(!menuOpen()) return;
    menu.setAttribute("aria-expanded","false");
    focus();
  }
  menu.onpointerdown=keepKeyboard;
  menu.onclick=()=>{
    if(menuOpen()) return closeMenu();
    menu.setAttribute("aria-expanded","true");
    slide();
  };
  pickers.onpointerdown=e=>{
    if(menuOpen()&&!e.target.closest(".select")) keepKeyboard(e);
  };
  pickers.onclick=e=>{
    if(e.target===pickers||e.target.closest("[data-id],[data-mode]")) closeMenu();
  };
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&menuOpen()){
      e.preventDefault();
      closeMenu();
    }
  });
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
    cue();
    if(!mobile.matches&&!panel.open) focus();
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
    closeMenu();
  };
  function fit() {
    const node=$("glyph");
    const box=$("sheet");
    const height=box.clientHeight;
    const typing=document.documentElement.classList.contains("typing");
    // Single symbols sit between the menu and speaker. Longer prompts
    // sit below the buttons and can use the full width.
    const flanked=typing?!morse():height<144;
    const maxWidth=box.clientWidth-12-($("audio").hidden||!flanked?0:morse()?128:80);
    const size=morse()?88:Math.min(typing?220:174,height*.69);
    node.style.fontSize=size+"px";
    const scale=Math.min(1,maxWidth/Math.max(1,node.offsetWidth),(height-5)/Math.max(1,node.offsetHeight));
    node.style.fontSize=Math.max(10,size*scale)+"px";
  }
  function sizeScreen(){
    const height=Math.round(window.visualViewport?.height||innerHeight);
    if(!mobile.matches) menu.setAttribute("aria-expanded","false");
    document.documentElement.classList.toggle("typing",mobile.matches&&(document.activeElement===field||menuOpen()));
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
  function sampleButton(part,compact=false){
    const ref=pronunciation(state.script,part);
    if(!ref&&!morse()) return null;
    const button=el("button",null,"sample");
    button.type="button";
    button.dir="ltr";
    button.title="Play pronunciation";
    button.setAttribute("aria-label","Play "+(part.glyph||"pronunciation"));
    button.onpointerdown=keepKeyboard;
    if(morse()){
      button.title="Play Morse";
      button.onclick=()=>playMorse([set.single(part)],button);
      if(!compact) button.append(icon("volume-2"));
      return button;
    }
    button.onclick=()=>playClip(part,button);
    if(compact) return button;
    const position=part.group==="Finals"?"final ":part.group==="Initials"?"initial ":"";
    button.title="Hear "+position+label(part.sound)+" ["+ref.symbol+"]"+(ref.example?" in "+ref.example:"");
    button.setAttribute("aria-label",(part.glyph||"")+" "+button.title);
    const phonetic=el("span","["+ref.symbol+"]","ipa");
    phonetic.append(icon("volume-2"));
    button.append(phonetic);
    if(ref.example){
      const word=el("small",null,"example");
      word.lang="ko";
      const {highlight:i,example}=ref;
      word.append(example.slice(0,i),el("mark",example[i]),example.slice(i+1));
      button.append(word);
    }
    return button;
  }
  function showSameSound(part){
    const ref=pronunciation(state.script,part);
    if(!ref) return;
    // Match the taught IPA, not a shared keyboard spelling or recording file.
    const others=set.symbols.filter(p=>p.glyph!==part.glyph &&
      pronunciation(state.script,p)?.symbol===ref.symbol);
    if(!others.length) return;
    const row=el("div","Same sound","same-sound");
    for(const p of others){
      const button=sampleButton(p,true);
      button.lang=set.lang;
      button.dir="auto";
      button.textContent=p.glyph;
      row.append(button);
    }
    $("feedback").append(row);
  }
  const blockReading=b=>b.reading??b.parts.map(p=>p.sound).join("");
  function transcription(q){
    const line=el("span",null,"transcription");
    line.dir="ltr";
    line.append(el("span",label(q.blocks.map(blockReading).join("")),"roman"));
    const ipa=q.ipa||"/"+D.parts(q).map(p=>pronunciation("he",p).symbol).join("")+"/";
    line.append(el("span",ipa,"word-ipa"));
    return line;
  }
  function feedback(){
    const f=$("feedback");
    const {status,q,marks}=active;
    f.replaceChildren();
    f.className=status;
    if(status==="open"){
      if(previous){
        const last=el("span",null,"last");
        const text=el("b",title(previous.q));text.lang=set.lang;
        last.append(icon("check"),text,state.script==="he"?transcription(previous.q):el("span",label(D.answer(previous.q))));
        f.append(last);
      }
      return;
    }
    f.append(el("span",({new:"First look",miss:"Try again",shown:"Reading"})[status],"badge"));
    if(state.script==="he"&&q.blocks.length>1) f.append(transcription(q));
    if(q.blocks.length===1){
      f.append(el("strong",label(D.answer(q))));
      for(const part of q.blocks[0].parts){
        const button=sampleButton(part);
        if(button) f.append(button);
      }
      if(status==="new") showSameSound(q.blocks[0].parts[0]);
    } else {
      const row=el("div",null,"breakdown");
      row.dir=state.script==="he"?"rtl":"ltr";
      let index=0;
      for(const b of q.blocks){
        const part=soundPart(b);
        const pair=part?sampleButton(part,true):el("span");
        pair.classList.add("pair");
        if(marks?.slice(index,index+b.parts.length).includes(false)) pair.classList.add("missed");
        index+=b.parts.length;
        const g=el("b",morse()?asDots(b.glyph):b.glyph);
        g.lang=set.lang;
        const reading=el("small",blockReading(b)||"–");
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
    if(morse()){
      const signal=el("button",null,"signal");
      signal.type="button";
      signal.onpointerdown=keepKeyboard;
      signal.onclick=()=>playMorse(q.blocks,signal);
      signal.title="Play Morse";
      glyph.append(signal);
      if(l.hear&&isQuiz()){
        signal.append(icon("audio-lines"));
        signal.setAttribute("aria-label","Play Morse");
      } else {
        for(const b of q.blocks){
          const group=el("span",null,"code");
          for(const m of b.glyph) group.append(el("b",null,m==="-"?"dash":"dot"));
          signal.append(group);
        }
        signal.setAttribute("aria-label","Play "+title(q));
      }
    } else {
      for(const b of q.blocks){
        const part=soundPart(b);
        if(!part){glyph.append(b.glyph);continue;}
        const button=sampleButton(part,true);
        button.textContent=b.glyph;
        button.dir=glyph.dir;
        glyph.append(button);
      }
    }
    const single=l.mode==="symbols"&&soundPart(q.blocks[0]);
    $("audio").hidden=!morse()&&!single;
    $("ear").hidden=!morse();
    $("ear").setAttribute("aria-pressed",!!l.hear);
    speaker.title=morse()?"Play Morse":"Play pronunciation";
    speaker.setAttribute("aria-label",speaker.title);
    speaker.onclick=morse()?()=>playMorse():single?()=>playClip(single):null;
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
    if(done) cue(true);
  }
  // Phone keyboards can keep a whole reading in composition until Space or Enter.
  function checkReading(){
    closeMenu();
    const value=field.value;
    if(value===active.typed) return;
    active.typed=value;
    if(D.matches(active.q,value)) respond(value);
    else save();
  }
  field.oninput=checkReading;
  field.oncompositionend=checkReading;
  $("drill").onsubmit=e=>{
    e.preventDefault();
    if(field.value.trim()) respond(field.value); else focus();
  };
  $("reveal").onclick=()=>respond(null);
  // Keep the on-screen keyboard open between trials and after a hint.
  for(const button of [$("check"),$("reveal"),speaker,$("ear")]) button.onpointerdown=keepKeyboard;
  function showPanel(kind){
    closeMenu();
    stop();
    const progress=kind==="progress";
    const content=$("content");
    $("panelTitle").textContent=set.name+" · "+(progress?"Progress":"Sound key");
    content.replaceChildren();
    if(progress){
      const sync=el("button",null,"tool");
      sync.hidden=true;
      sync.style.cssText="width:auto;margin:0 0 10px;padding:0 10px;color:var(--accent);background:var(--soft)";
      window.PracticeSync?.mount(sync,"soundout",()=>{
        const saved=JSON.parse(localStorage.getItem(D.key));
        const counts={};
        for(const lesson of Object.values(saved?.lessons || {})){
          for(const [date,stats] of Object.entries(lesson.daily || {}))
            counts[date]=(counts[date]||0)+(stats.done||0);
        }
        return counts;
      });
      if(!sync.hidden) content.append(sync);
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
      content.append(summary,el("h3","Last seven days"),week,el("p","First tries only. First looks, pronunciation hints, reveals and corrections are unscored. Progress stays in this browser."));
    } else {
      for(const para of set.guide) content.append(el("p",para));
    }
    const groups=new Map();
    for(const p of set.symbols){
      if(!groups.has(p.group)){
        const chart=el("div",null,"chart "+state.script);
        if(p.group==="Combinations") chart.classList.add("combinations");
        content.append(el("h3",p.group),chart);
        groups.set(p.group,chart);
      }
      const {tries,hits}=D.stat(l,p.id);
      const cell=sampleButton(p,progress)||el("div");
      cell.dataset.symbol=p.id;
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
        const more=state.script==="he"&&["x","c"].includes(p.sound)?[]:p.alts.filter(a=>a!==label(p.sound));
        if(more.length) reading.after(el("small",more.join(" / ")));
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
  panel.onclose=()=>{stop();if(!mobile.matches)focus();};
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden) stop();
    else {restore();switchTo();}
  });
  window.addEventListener("storage",e=>{if(e.key===D.key&&!document.hidden){restore();switchTo();}});
  switchTo();
  sizeScreen();
  field.addEventListener("focus",sizeScreen);
  field.addEventListener("blur",sizeScreen);
  window.addEventListener("resize",sizeScreen);
  window.visualViewport?.addEventListener("resize",sizeScreen);
  document.fonts.ready.then(sizeScreen);
  new ResizeObserver(fit).observe($("sheet"));
})();
