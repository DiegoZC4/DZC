(() => {
  const $=id=>document.getElementById(id);
  const buttons=[...document.querySelectorAll("[data-mode]")];
  const field=$("answer"), storageKey="ivrit-reading.v1";
  const hints={
    pairs:"Inside dots and upper dots · no vowels",
    letters:"Isolated consonants · type ' for a glottal stop",
    syllables:"Open, stressed syllables · read qamats as a",
    words:"Dictionary readings · stress is optional"
  };
  const state={mode:"pairs",runs:{}};
  try {
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if(saved && Object.hasOwn(Practice.decks,saved.mode) && saved.runs) {
      state.mode=saved.mode;
      for(const [mode,d] of Object.entries(Practice.decks)) {
        const run=saved.runs[mode];
        if(run && d[run.current]?.glyph===run.glyph && Array.isArray(run.due)) state.runs[mode]=run;
      }
    }
  } catch {}
  const session=()=>state.runs[state.mode]??=Practice.create(state.mode);
  function save() {
    const s=session();
    s.glyph=Practice.decks[state.mode][s.current].glyph;
    try{localStorage.setItem(storageKey,JSON.stringify(state));}
    catch{$("storage").textContent="Browser storage unavailable. Scores last until you close this page.";}
  }
  function piece([glyph,sound]) {
    const item=document.createElement("span"), he=document.createElement("bdi");
    he.lang="he";he.dir="rtl";he.textContent=glyph;
    item.className="piece";item.append(he,sound||"–");
    return item;
  }
  function explain(box,label,detail,card={},status="") {
    const head=document.createElement("strong"), p=document.createElement("p");
    head.className=status;head.textContent=label;p.textContent=detail;
    box.replaceChildren(head,p);
    if(card.entry) {
      const link=document.createElement("a");
      link.href="https://en.wiktionary.org/wiki/"+encodeURIComponent(card.entry)+"#Hebrew";
      link.target="_blank";link.rel="noopener";link.textContent="Source";
      p.append(" · ",link);
    }
    if(card.trace) {
      const trace=document.createElement("div");trace.className="trace";
      trace.append(...card.trace.map(piece));box.append(trace);
    }
  }
  function position() {
    const b=buttons.find(b=>b.dataset.mode===state.mode);
    $("thumb").style.width=b.offsetWidth+"px";
    $("thumb").style.transform="translateX("+b.offsetLeft+"px)";
  }
  function render() {
    const s=session(), deck=Practice.decks[state.mode], card=deck[s.current];
    buttons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mode===state.mode)));
    position();
    $("hint").textContent=deck.length.toLocaleString("en-US")+" · "+hints[state.mode];
    $("prompt").textContent=card.glyph;
    const count=card.glyph.replace(/\p{M}/gu,"").length;
    $("prompt").style.setProperty("--size",Math.min(28,89/count)+"vw");
    $("score").textContent=s.correct+" / "+s.attempts+" correct";
    field.readOnly=!!s.result;
    $("check").textContent=s.result?"Next ↵":"Check ↵";
    $("show").disabled=!!s.result;
    if(!s.result) {
      field.value="";
      const help=document.createElement("p");
      help.textContent="Enter to check · Enter again to advance";
      $("response").replaceChildren(help);
    } else {
      const label={hit:"Correct",miss:"Target",shown:"Answer"}[s.result];
      explain($("response"),label+" · "+card.sound,card.detail,card,s.result);
    }
  }
  function commit() {
    save();render();
    field.focus({preventScroll:true});
  }
  $("drill").addEventListener("submit",e=>{
    e.preventDefault();
    if(session().result) Practice.next(state.mode,session());
    else Practice.grade(state.mode,session(),field.value);
    commit();
  });
  $("show").addEventListener("click",()=>{
    Practice.grade(state.mode,session(),null);commit();
  });
  buttons.forEach(b=>b.addEventListener("click",()=>{
    if(state.mode!==b.dataset.mode){state.mode=b.dataset.mode;field.value="";}
    commit();
  }));
  $("lookup").addEventListener("submit",e=>{
    e.preventDefault();
    const r=Hebrew.read($("text").value);
    if(r.error) return $("reading").textContent=r.error;
    const label=r.row?"Dictionary · "+r.row[2]+" · "+r.row[3]:
      r.source==="letter"?"Consonant":"Rule estimate · ungraded";
    explain($("reading"),r.sound,label,{entry:r.row?.[4],trace:r.trace});
  });
  $("key").append(...Practice.decks.letters.map(c=>piece([c.glyph,c.sound])));
  window.addEventListener("resize",position);
  render();
  requestAnimationFrame(()=>requestAnimationFrame(()=>$("thumb").classList.add("slide")));
  if(matchMedia("(pointer:fine)").matches) field.focus({preventScroll:true});
})();
