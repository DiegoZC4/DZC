const Drill = ((sets)=>{
  const key="soundout.progress.1";
  const parts=q=>q.blocks.flatMap(b=>b.parts);
  const answer=q=>parts(q).map(p=>p.sound).join("");
  const draw=arr=>arr[Math.floor(Math.random()*arr.length)];
  const day=(date=new Date())=>[date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,"0")).join("-");
  const fresh=()=>({script:"ja",lessons:{}});
  function lesson(state,id=state.script){
    return state.lessons[id]??={mode:"symbols",range:"Guided",size:2,length:"Short",hear:false,
      daily:{},scores:{},runs:{}};
  }
  const stat=(l,id)=>l.scores[id]||{seen:0,hits:0,tries:0};
  const modeKey=l=>l.mode+"."+(l.mode==="symbols"?l.range:l.mode==="blends"?l.size:l.length);
  const run=l=>l.runs[modeKey(l)]??={count:0,retries:[],recent:[]};
  function total(state,date){
    return Object.values(state.lessons).reduce((sum,l)=>sum+(l.daily[date]?.done||0),0);
  }
  function streak(state){
    const d=new Date();
    if(!total(state,day(d))) d.setDate(d.getDate()-1);
    let n=0;
    while(total(state,day(d))){n++;d.setDate(d.getDate()-1);}
    return n;
  }
  function pool(set,l) {
    if(l.range==="All") return set.symbols;
    if(l.range==="Basic 46"&&set===sets.ja) return set.symbols.slice(0,46);
    if(l.range==="Basic 24"&&set===sets.ko) return set.symbols.slice(0,24);
    if(l.range!=="Guided") return set.symbols.filter(s=>s.group===l.range);
    const first=set.symbols.findIndex(p=>stat(l,p.id).hits<2);
    return first<0?set.symbols:set.symbols.slice(0,first+4);
  }
  function chooseSymbol(set,l,exclude) {
    const options=pool(set,l), available=options.filter(p=>!exclude.includes(p.glyph));
    const items=available.length?available:options;
    const newOne=items.find(p=>!stat(l,p.id).seen);
    if(l.range==="Guided"&&newOne&&items.filter(p=>stat(l,p.id).seen).length<3) return newOne;
    let sum=0;
    const weights=items.map(p=>{
      const {hits,tries}=stat(l,p.id);
      sum+=(1+(tries-hits)*2/(tries+1))/Math.pow(1+hits,1.25);
      return sum;
    });
    const r=Math.random()*sum;
    return items[weights.findIndex(w=>r<w)]||items[0];
  }
  function next(set,l) {
    const r=run(l);
    if(r.active) return r.active;
    let q;
    if(r.retries[0]?.when<=r.count) q=r.retries.shift().q;
    else if(l.mode==="symbols"){
      const ban=r.retries.map(item=>item.q.text);
      const p=chooseSymbol(set,l,[...ban,...r.recent.slice(-1)]);
      q={text:p.glyph,blocks:[set.single(p)]};
    } else if(l.mode==="blends"){
      for(let i=0;i<10;i++){
        const blocks=Array.from({length:l.size},set.combine);
        q={text:blocks.map(b=>b.glyph).join(set===sets.morse?" ":""),blocks};
        if(!r.recent.includes(q.text)) break;
      }
    } else {
      const options=set.words.filter(c=>(l.length==="All"||c.blocks.length<=3)
        && !r.recent.includes(c.text) && !r.retries.some(item=>item.q.text===c.text));
      q=draw(options.length?options:set.words);
    }
    const intro=l.mode==="symbols"&&!stat(l,q.blocks[0].parts[0].id).seen;
    return r.active={q,status:intro?"new":"open",typed:""};
  }
  function normalize(value) {
    return value.trim().toLowerCase().replace(/[‘’ʔ]/gu,"'").normalize("NFD")
      .replace(/[\u0300\u0301]/gu,"")
      .replace(/(?<=[a-z0-9])[-.'\s]+(?=[a-z0-9])/gu,"");
  }
  function matches(q,value){
    const str=normalize(value);
    if(!str) return false;
    let offsets=new Set([0]);
    for(const p of parts(q)){
      const next=new Set();
      for(const start of offsets)
        for(const a of [p.sound,...p.alts]) if(str.startsWith(a,start)) next.add(start+a.length);
      if(!next.size) return false;
      offsets=next;
    }
    return offsets.has(str.length);
  }
  function distance(a,b) {
    let row=Array.from({length:b.length+1},(_,i)=>i);
    for(let i=0;i<a.length;i++){
      const prev=row;
      row=[i+1];
      for(let j=0;j<b.length;j++) row.push(Math.min(prev[j]+(a[i]!==b[j]?1:0),row[j]+1,prev[j+1]+1));
    }
    return row[b.length];
  }
  // Find the lowest-edit segmentation. Break ties in favor of intact sounds,
  // so an omitted syllable doesn't shift credit for everything to its right.
  function align(q,input) {
    const value=normalize(input).slice(0,48);
    let row=[{cost:0,marks:[]}];
    for(const part of parts(q)){
      const next=[];
      for(let i=0;i<row.length;i++){
        const prev=row[i];
        for(let j=i;j<=value.length;j++){
          const frag=value.slice(i,j);
          const edits=Math.min(...[part.sound,...part.alts].map(a=>distance(a,frag)));
          const cost=prev.cost+edits*100+(edits?1:0);
          if(!next[j]||next[j].cost>cost) next[j]={cost,marks:[...prev.marks,edits===0]};
        }
      }
      row=next;
    }
    return row[value.length].marks;
  }
  function submit(l,value,date=day()) {
    const r=run(l),a=r.active;
    if(!a || (value!==null&&!value.trim())) return;
    const right=value!==null && matches(a.q,value);
    const stats=l.daily[date]??={done:0,tries:0,hits:0};
    if(a.status==="open"){
      a.status=value===null?"shown":!right?"miss":a.assisted?"assisted":"hit";
      if(value!==null) a.marks=right?parts(a.q).map(()=>true):align(a.q,value);
      if(value!==null&&!a.assisted){
        stats.tries++;
        if(right) stats.hits++;
        parts(a.q).forEach((p,i)=>{
          if(!p.id) return;
          const score=l.scores[p.id]=stat(l,p.id);
          score.tries++;
          if(a.marks[i]) score.hits++;
        });
      }
    }
    if(!right) return;
    for(const p of parts(a.q)) if(p.id) (l.scores[p.id]=stat(l,p.id)).seen++;
    if(a.status!=="hit"&&a.status!=="new"&&!r.retries.some(item=>item.q.text===a.q.text))
      r.retries.push({q:a.q,when:r.count+4});
    stats.done++;
    r.count++;
    r.recent=r.recent.concat(a.q.text).slice(-12);
    delete r.active;
    return a;
  }
  return {key,sets,parts,answer,day,fresh,lesson,stat,run,total,streak,next,normalize,matches,align,submit,pool};
})(typeof module!=="undefined" ? require("./scripts.js") : Scripts);
if(typeof module!=="undefined") module.exports=Drill;
