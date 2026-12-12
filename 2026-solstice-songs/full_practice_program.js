/* Reference lengths use the recording clock, never the practice speed or trim. */
(function(root){
'use strict';
const wpm=130;
const markHarmonies=Object.freeze({
 'songs-stay-sung':'Bass part in the trio',
 'here-comes-the-sun':'Unison and harmony as marked in the lyrics',
 'brighter-than-today':'End of each chorus and the following Oh'
});
// Master script, Dec 12. Count spoken words only, never speaker names or partials.
const breaks={
 'the-circle':[['Spoken','Welcome',{id:'welcome',words:415}],
  ['Spoken','The Roman Oration',{id:'roman-oration',words:1005}]],
 'autumn':[['Spoken','Recessional',{id:'recessional',words:306}]],
 'hymn-to-breaking-strain':[['Spoken','Managed Decline',{id:'managed-decline',personal:true,words:516}]],
 'who-by-fire':[['Spoken','How the Enlightenment Ends',{id:'enlightenment',words:345}]],
 'no-one-survives':[['Spoken','Daughter',{id:'daughter',personal:true,words:417}],
  ['Silence','Moment of Silence',{id:'silence',seconds:60}]],
 'songs-stay-sung':[['Spoken','Mother',{id:'mother',personal:true,partial:'Introduction only'}]],
 'the-seed':[['Spoken','500 Million, but Not a Single One More',{id:'500-million',words:719}]],
 'a-toast-for-unknown-heroes':[['Spoken','Rise to the Occasion',{id:'rise',personal:true,partial:'Introduction only'}]],
 'brighter-than-today':[['Spoken','Gratitude',{id:'gratitude',partial:'Closing line only'}]]
};
function items(songs){
 return songs.flatMap(s=>[s,...(breaks[s.id]||[]).map(([kind,title,cue])=>({...cue,kind,title,after:s.id}))]);
}
function duration(cue){
 const seconds=cueSeconds(cue);
 return seconds==null?'TBD':(cue.words?'≈':'')+clock(seconds);
}
// Only fetch a personal reading on explicit selection. Never put it in the songbook.
async function showReading(article,cue,read){
 const heading=document.createElement('h2'),detail=document.createElement('small'),body=document.createElement('div');
 heading.textContent=cue.title;
 detail.textContent=[duration(cue),cue.words?cue.words+' words at '+wpm+' wpm':cue.partial].filter(Boolean).join(' · ');
 article.replaceChildren(heading,detail,body);article.scrollTop=0;
 if(cue.kind==='Silence')return;
 body.textContent='Loading…';
 try{
  const path=cue.personal?'solstice-speech.php?item='+encodeURIComponent(cue.id):'full-practice-readings.json';
  const result=await read(path,{cache:'no-store'});
  if(!result.ok)throw Error();
  const data=await result.json(),paragraphs=cue.personal?data:data[cue.id];
  if(!Array.isArray(paragraphs)||!paragraphs.length)throw Error();
  body.replaceChildren();
  for(const text of paragraphs){
   const p=document.createElement('p'),prefix=text.match(/^(Vaniver|Jennifer|Julia|Ross|Vlad|Dave):\s*/)?.[0]||'';
   if(prefix){
    const speaker=document.createElement('strong');speaker.textContent=prefix;p.append(speaker);
   }
   p.append(text.slice(prefix.length));body.append(p);
  }
 }catch{
  body.textContent=cue.personal?'Personal script unavailable.':'Could not load this reading.';
 }
}
function reference(base,group,choice){
 const id=choice??group?.preferredReference;
 return group?.alternatives&&Object.hasOwn(group.alternatives,id)?group.alternatives[id]:base;
}
function rehearsalRecording(catalog,id){
 return catalog.showRecordings?.[id]??catalog.references?.[id]?.preferredReference??'playlist';
}
function seconds(rec){
 const p=rec.tracks?.find(t=>t.id==='vocals')?.playback;
 if(p?.frames>0&&p.sampleRate>0)return p.frames/p.sampleRate;
 return rec.referenceSeconds>0?rec.referenceSeconds:null;
}
const cueSeconds=cue=>cue?.words>0?60*cue.words/wpm:cue?.seconds??null;
function clock(s){
 if(!Number.isFinite(s))return 'TBD';
 const t=Math.round(s),h=Math.floor(t/3600),m=Math.floor(t/60)%60,ss=String(t%60).padStart(2,'0');
 return h?h+':'+String(m).padStart(2,'0')+':'+ss:m+':'+ss;
}
function timing(catalog){
 let music=0,spoken=0,unknownSongs=0,unknownSpeeches=0;
 const songs=new Map();
 for(const s of catalog.songs){
  const duration=seconds(reference(s,catalog.references?.[s.id],rehearsalRecording(catalog,s.id)));
  songs.set(s.id,duration);
  if(s.season==='Reserve'||s.season==='Walk-out')continue;
  if(duration==null)unknownSongs++;else music+=duration;
  for(const [,,cue] of breaks[s.id]||[]){
   const d=cueSeconds(cue);if(d==null)unknownSpeeches++;else spoken+=d;
  }
 }
 return {songs,music,spoken,total:music+spoken,unknownSongs,unknownSpeeches};
}
const api={wpm,breaks,items,duration,showReading,markHarmonies,reference,rehearsalRecording,seconds,cueSeconds,clock,timing};
root.MeleteFullPracticeProgram=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
