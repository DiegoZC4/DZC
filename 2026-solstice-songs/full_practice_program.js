/* Reference lengths use the recording clock, never the practice speed or trim. */
(function(root){
'use strict';
const wpm=130;
const markHarmonies=Object.freeze({
 'songs-stay-sung':'Bass part in the trio',
 'here-comes-the-sun':'Unison and harmony as marked in the lyrics',
 'brighter-than-today':'End of each chorus and the following Oh'
});
// Final v5 order; spoken word counts from the most recent scripts (v3).
const breaks={
 'the-circle':[['Spoken','The Roman Oration',{words:1752}]],
 'old-devil-time':[['Spoken','Recessional',{words:303}]],
 'hymn-to-breaking-strain':[['Spoken','My Decline Story']],
 'who-by-fire':[['Spoken','How the Enlightenment Ends',{words:342}]],
 'no-one-survives':[['Spoken','Mother’s Death Story'],['Silence','Moment of Silence',{seconds:60}]],
 'songs-stay-sung':[['Spoken','Someone’s Birth Story']],
 'the-seed':[['Spoken','Smallpox Eradication']],
 'a-toast-for-unknown-heroes':[['Spoken','Someone’s Career Story']]
};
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
const api={wpm,breaks,markHarmonies,reference,rehearsalRecording,seconds,cueSeconds,clock,timing};
root.MeleteFullPracticeProgram=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
