/* Audience-only cues from the projector running order. The words live in the reader. */
(function(root){
'use strict';
const show=[
 ['the-circle','I. Summer'],
 ['old-devil-time','','Welcome','','The Roman Oration','II. Fall',''],
 ['autumn',''],
 ['hymn-to-breaking-strain','','Recessional',''],
 ['losing-it','','Managed Decline',''],
 ['bold-orion',''],
 ['who-by-fire','III. Winter'],
 ['no-one-survives','','How the Enlightenment Ends',''],
 ['auld-lang-syne','','Daughter','',''],
 ['songs-stay-sung',''],
 ['the-seed','','IV. Spring','Mother','[ You can applaud again ]',''],
 ['ballad-of-smallpox-gone','','500 Million, but Not a Single One More',''],
 ['here-comes-the-sun','','V. Summer'],
 ['a-toast-for-unknown-heroes',''],
 ['brighter-than-today','','Rise to the Occasion','']
];
const breaksAfter={'hymn-to-breaking-strain':[4],'losing-it':[3,6,9],'no-one-survives':[2]};
function cards(songs,singer){
 const pages=[];
 const cue=text=>pages.push({lines:text?text.split('\n').map(t=>[[t,false]]):[],cue:true});
 for(const [id,...before] of show){
  const song=songs.get(id),edition=song&&singer.editionFor(song,song.default);
  if(!edition?.slides?.length)throw Error('Missing projector lyrics: '+id);
  before.forEach(cue);
  pages.push({lines:[[[song.title,true]]],title:true,songId:id,hidden:id==='who-by-fire'});
  for(const [i,slide] of edition.slides.entries()){
   const instruction=slide[0][4]?.before;
   if(instruction&&(id==='auld-lang-syne'||id==='songs-stay-sung'))cue(instruction);
   pages.push({id,lines:singer.slideLines(slide)});
   if(breaksAfter[id]?.includes(i+1))cue('[ Instrumental ]');
  }
 }
 ['','Gratitude','Afterparty\n2740 Telegraph Ave\nBuses for the next hour',''].forEach(cue);
 return pages;
}
function layout(page,ctx){
  // One editable, transparent text box. Fit authored lines in a 16:9 safe area
  // measured at a fixed font size, never using the tablet's current wrapping.
  const runs=[];
  let widest=0;
  for(const [i,line] of page.lines.entries()){
   let width=0;
   for(const [j,[piece,bold]] of line.entries()){
    const text=(j?' ':'')+piece;
    ctx.font=(bold?'bold ':'')+'100px Arial';
    width+=ctx.measureText(text).width;
    runs.push({text,options:{bold,breakLine:j===line.length-1&&i<page.lines.length-1}});
   }
   widest=Math.max(width,widest);
  }
  const fontSize=Math.floor(Math.min(page.title?54:page.cue?42:36,84000/widest,335/page.lines.length));
  return {runs,fontSize};
}
async function exportDeck(read,singer){
 const songs=new Map(await Promise.all(show.map(async([id])=>[id,await read(id)])));
 const deck=new root.PptxGenJS();
 deck.layout='LAYOUT_WIDE';deck.title='2026 Solstice';deck.author='Bay Solstice';
 const ctx=document.createElement('canvas').getContext('2d');
 for(const page of cards(songs,singer)){
  const slide=deck.addSlide();
  slide.background={color:'000000'};
  if(page.hidden)slide.hidden=true;
  if(!page.lines.length)continue;
  const {runs,fontSize}=layout(page,ctx);
  slide.addText(runs,{x:0.5,y:0.45,w:12.333,h:6.6,margin:0,fontFace:'Arial',fontSize,
   color:'FFFFFF',align:'center',valign:'middle',paraSpaceBefore:0,paraSpaceAfter:0,wrap:false});
 }
 return deck.write({outputType:'blob',compression:true});
}
const api={cards,layout,exportDeck};
root.MeleteFullPracticeProjector=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
