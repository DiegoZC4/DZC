/* Guitar pitches here are sounding MIDI with the capo removed; fret zero is the capo. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.MeleteGuitarFrets=factory();
})(globalThis,function(){
'use strict';
const open=[64,59,55,50,45,40]; // Tab order: high E at the top.
function positions(midi,capo){
 return open.map((pitch,line)=>({line,fret:midi-pitch})).filter(p=>p.fret>=0&&p.fret+capo<=22)
  .sort((a,b)=>a.fret-b.fret);
}
function grip(pitches,capo){
 const choices=pitches.map(n=>positions(n,capo));let best=null,cost=Infinity;
 function visit(stack,strings){
  if(stack.length===choices.length){
   const frets=stack.map(p=>p.fret),held=frets.filter(Boolean),span=held.length?Math.max(...held)-Math.min(...held):0;
   const value=12*Math.max(0,span-3)**2+frets.reduce((s,f)=>s+f*f,0);
   if(value<cost){best=stack;cost=value;}
   return;
  }
  for(const p of choices[stack.length])if(!(strings&(1<<p.line)))visit([...stack,p],strings|(1<<p.line));
 }
 visit([],0);return best;
}
function pool(pitches,capo){
 const lines=open.map(()=>[]),outside=[];
 for(const midi of pitches){
  const p=positions(midi,capo)[0];
  if(p)lines[p.line].push(p.fret);else outside.push(midi);
 }
 return {lines:lines.map(fs=>[...new Set(fs)].sort((a,b)=>a-b)),outside};
}
return {open,grip,pool};
});
