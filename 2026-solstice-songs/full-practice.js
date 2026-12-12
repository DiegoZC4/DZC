/* Full-song practice shares the audition UI controls, capture store and DSP modules. */
(function(){
'use strict';
const Book=SolsticeBook;
const $=id=>document.getElementById(id),KEY='melete-full-song-mix-v1',PREF=KEY+'-controls';
let resetTimer,resetApplying=false;
const notice=$('resetNotice');
function clearResetNotice(){clearTimeout(resetTimer);notice.hidden=true;notice.querySelector('button').onclick=null;}
function resettable(el,read,write,initial,hasHold=false){
 let touch=null,timer,swallowTouchClickUntil=0;
 const cancel=()=>{clearTimeout(timer);touch=null;};
 const disabled=()=>el.disabled||el.getAttribute('aria-disabled')==='true';
 function apply(value){resetApplying=true;try{write(value);}finally{resetApplying=false;}}
 function reset(){
  if(disabled())return;
  const before=read(),value=typeof initial==='function'?initial():initial;
  if(before===value)return;
  apply(value);if(read()!==value)return;
  clearResetNotice();
  const label=el.getAttribute('aria-label')||$(el.getAttribute('aria-labelledby'))?.textContent||el.labels?.[0]?.textContent||el.textContent.trim()||'Setting';
  const shown=el.getAttribute('aria-valuetext')||(typeof value==='boolean'?(value?'on':'off'):String(value));
  notice.querySelector('span').textContent=label+' reset to '+shown+'.';
  const token=revision;
  notice.querySelector('button').onclick=()=>{if(el.isConnected&&revision===token&&!disabled()&&read()===value)apply(before);clearResetNotice();};
  (reader.open?$('readerPanel'):document.body).append(notice);notice.hidden=false;
  resetTimer=setTimeout(clearResetNotice,5000);
 }
 el.addEventListener('contextmenu',e=>{if(disabled())return;e.preventDefault();
  if(!touch&&e.pointerType!=='touch'&&e.pointerType!=='pen')reset();
 });
 el.addEventListener('keydown',e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){e.preventDefault();if(!e.repeat)reset();}});
 // Track-volume holds already solo. Give otherwise unused touch holds the same leaf reset.
 if(!hasHold){
  el.addEventListener('pointerdown',e=>{cancel();if(!e.isPrimary||e.pointerType!=='touch'||disabled())return;
   touch={id:e.pointerId,x:e.clientX,y:e.clientY};timer=setTimeout(()=>{
    if(!touch)return;
    swallowTouchClickUntil=performance.now()+1000;
    el.dispatchEvent(new PointerEvent('pointercancel',{pointerId:touch.id,pointerType:'touch'}));reset();
   },600);
  });
  el.addEventListener('pointermove',e=>{if(touch?.id===e.pointerId&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>8)cancel();});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,cancel);
  el.addEventListener('click',e=>{if(e.isTrusted&&e.detail&&performance.now()<swallowTouchClickUntil){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
 }
 el.dataset.help=((el.dataset.help||el.title||'').trim()+' Right-click to reset.').trim();
}
function practiceNumber(el,options){
 const ctl=MeleteDragNumber(el,options);
 resettable(el,ctl.value,ctl.setValue,options.defaultValue,!!options.onHold);
 return ctl;
}
function setPressed(id,on){$(id).setAttribute('aria-pressed',String(!!on));}
function bindToggle(id,change){$(id).onclick=()=>{const on=$(id).getAttribute('aria-pressed')!=='true';setPressed(id,on);return change(on);};}
let catalog,song,ctx,master,deck,buffers=[],peaks=[],mix=[],current=0,started=0,playing=false,playRate=1,playEnd=0,playLoop=false;
let streamEntry,streamUnlisten,waitingPlay,transportBus,retryAudio,previewDuration=0;
let editBook={},form=null,edit=null,formKey='',fullPeaks=null;
const waveTime=(t,left=false)=>edit?edit.toSource(t,left):t;
const playTime=t=>edit?edit.toPlay(t):t;
const scoreToPlay=t=>edit&&!edit.rendered?edit.toPlay(t):t;
const playToScore=t=>edit&&!edit.rendered?edit.toSource(t):t;
const waveDuration=()=>form?.full??duration();
const streamBooks=new Map();
let selectedKeyPath=null,deliveredShift=0;
async function concertKeyIndex(path,signal){
 if(streamBooks.has(path))return streamBooks.get(path);
 const index=await MeleteFullPracticeLoader.bounded(signal,12000,async token=>{
  const r=await Book.read(path,{signal:token});if(!r.ok)throw Error('Concert-key audio unavailable.');return r.json();
 });streamBooks.set(path,index);return index;
}
async function waveformIndex(s,signal){
 const key=s.id+'/'+(s.referenceId||'playlist');if(streamBooks.has(key))return streamBooks.get(key);
 try{const raw=await MeleteFullPracticeLoader.bounded(signal,6000,async s=>{const r=await Book.read('stream-index/'+key+'.json',{signal:s});return r.ok?r.json():null;});
  const book=MeleteFullPracticeAudio.splitIndex(raw,s);
  if(!MeletePracticeStream.match(s,book))return null;streamBooks.set(key,book);return book;
 }catch(e){if(e.name==='AbortError')throw e;return null;}
}
let recordEndAt=0,clickTrack=null,beatCatalog,rangeCueBook={},leadIn=null,cueGain=null,normalListeningEnd=0;
let recorder=null;
let bars=[],chartPulse=null,loopState={},playLoopStart=0;
let harmonyRequest,harmonyReady,pitchJob,singInput=null,singGeneration=0;
const openingPitchLink=new URL(location.href);
let linkedBandKey=openingPitchLink.searchParams.get('key')==='band'?openingPitchLink.hash.slice(1):null;
let firstPitchEntry=openingPitchLink.searchParams.get('entry')==='first'?openingPitchLink.hash.slice(1):null;
let pitchPartSong=null,pitchPart='harmony';
const hasHarmony=s=>s?.id==='here-comes-the-sun';
function clearLinkedBandKey(){
 if(!linkedBandKey)return;
 linkedBandKey=null;const u=new URL(location.href);u.searchParams.delete('key');Book.writeHistory('replaceState',history.state,'',u);
}
const P=MeleteFullPracticePitch,I=MeleteFullPracticeInput;
const L=MeleteFullPracticeLoop;
const T=MeleteFullPracticeTracks;
let loading=false,busy=false,recording=false,finishing=false,revision=0,playToken=0,abort,checkInput=null;
let timingRun=null,timingDevices=[];
let lanes=[],layerAudio=null,targetId=null,libraryReady=false,libraryError='',loadEpoch=0,undoTimer=null,downloadSelection=null;
const soloIds=new Set();
let recordingEdits={},finishingPunch=null,queuedPunchUndo=null;
let pendingTrackEdits=0;
let lyricRequest,referenceCueRequest,pendingLyric=null,leadHasHarmony=false;
const readerIndex=JSON.parse($('readerSongIndex')?.textContent||'null'),pages=new Map();
let selectionTicket=0,recordRequest=0;
function pageFor(id){
 const stub=readerIndex?.songs.find(s=>s.id===id);
 if(!stub)return null;
 if(!pages.has(id)){
  const inline=readerIndex.inlinePages?.[stub.page];
  const read=async opts=>{
   const r=await Book.read(stub.page,opts);if(!r.ok)throw Error('Song download failed');
   const p=await r.json();if(p?.song?.id!==id)throw Error('Wrong song download');return p;
  };
  const fetchPage=cache=>MeleteFullPracticeLoader.bounded(null,6000,signal=>read({cache,signal}));
  const request=inline?.song?.id===id?Promise.resolve(inline):Book.portable?read({}):
   fetchPage('force-cache').catch(()=>fetchPage('reload'));
  pages.set(id,request.catch(e=>{pages.delete(id);throw e;}));
 }
 return pages.get(id);
}
let leadGuitarGrips=null;
const C=MeleteFullPracticeChart;
const Program=MeleteFullPracticeProgram;
const taylorShapes=()=>song?.id==='auld-lang-syne'&&song.referenceId==='james-taylor';
const shapeFormatter=concert=>taylorShapes()&&!concert?MeleteFullPracticeVoicings.taylorDisplaySymbol:undefined;
const guitarScore=()=>song?.id==='timber-hearth';
const guitarSide=view=>view==='guitar1'?'left':view==='guitar2'?'right':null;
// Pitch overrides belong to this visit, including a switch between the concert edit and its source.
let visitPitch={};
function concertChoice(){
 if(!song)return;
 if(visitPitch.previewShapes)return false;
 const cfg=config();
 // An explicit reset (null) restores automatic spelling for this song, even on an older tablet.
 if(Object.hasOwn(cfg,'concertPitch'))return cfg.concertPitch??undefined;
 return guitarScore()?undefined:prefs.concertPitch;
}
function saveConcert(on){delete visitPitch.previewShapes;if(song)(prefs.songs[song.id]??={}).concertPitch=on??null;}
function pitchDisplay(key,concert=concertChoice()??(guitarScore()?false:undefined),at=shift()){
 const p=visitPitch.capo,capo=p&&{fret:p.fret,keepShapes:p.keepShapes,atShift:C.recordingShift(p.anchor,song)};
 return C.pitchDisplay(song.id,key,at,concert,capo,song.referenceId,song.bandPitch);
}
const chordShapes=()=>taylorShapes()||!!leadGuitarGrips&&pitchDisplay($('leadBody').dataset.key,false).shapeKey===leadGuitarGrips.key;
function guitarTabPosition(){
 if(!guitarScore()||!config().interlinearTab)return null;
 const {shift,fret}=pitchDisplay('Eb',false);return {shift,capo:fret};
}
const voicings=MeleteFullPracticeVoicings.bind({tip:$('chordShapeTip'),enabled:chordShapes,shapeFor(raw){
 const key=$('leadBody').dataset.key||'D',d=pitchDisplay(key,false);
 return {symbol:C.transposeChord(raw,d.shift,key),capo:d.fret,shapes:leadGuitarGrips?.shapes};
}});
const leadFollow=new MeleteFullPracticeLyricFollow.Follower($('leadBody'),$('leadReturn'));
const Singer=MeleteFullPracticeSinger,singerBody=$('lyricBody');
const singerFollow=new MeleteFullPracticeLyricFollow.Follower(singerBody,$('singerReturn'));
for(const f of [leadFollow,singerFollow])f.pages=new MeleteReaderPages.Pages(f.body,()=>{
 if(f.active){f.detached=!!f.direction();f.updateReturn();}
});
let singerRequest,singerBook,singerEdition,singerRun=0;
const entrances=MeleteFullPracticeEntrances.bind({body:$('leadBody'),position:()=>playToScore(position()),fit:refitLead});
let leadRequest,leadMaterial,leadRun=0;
const circleStore='solstice-circle-verse-chords-v1';
let circleEditor=null,linkedCircleVerse=location.hash==='#the-circle'?Number(new URL(location.href).searchParams.get('reharm')):0;
function hasCircleDraft(){try{return !!localStorage.getItem(circleStore);}catch{return false;}}
async function circleFor(material){
 await Book.feature('circleChords');
 if(material.token!==revision||song?.id!=='the-circle')return null;
 return circleEditor??=MeleteCircleChords.bind({...material,chart:C,body:$('leadBody'),store:circleStore,
  display:()=>pitchDisplay(material.sheet.key),onChord:transposeLead,
  onMode:()=>{if(leadMaterial?.token===revision){syncLyricDisplay();drawLead(leadMaterial,true);}}});
}
$('editCircleChords').onclick=async()=>{
 try{
  if(!leadMaterial)return;
  const editor=await circleFor(leadMaterial);
  if(editor?.active){
   editor.close();const url=new URL(location.href);
   if(url.searchParams.has('reharm')){url.searchParams.delete('reharm');Book.writeHistory('replaceState',history.state,'',url);}
  }else editor?.open();
 }catch(e){setError(e);}
};
let band,bandClock,bandHere,bandMark,bandLane;
const leadBook=selected=>pageFor(selected.id)?.then(p=>({version:1,recordings:p.sheets}))??(leadRequest??=Book.read('full-practice-lead-sheets.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Lead sheet unavailable.');return r.json();}).catch(e=>{leadRequest=null;throw e;}));
function scoreTone(p,tail){if(p==null||!locked())void previewPitch(p==null?null:{pitch:p},false,tail);}
let piano;
const cancelTabPreview=MeleteFullPracticeTab.bindPreview($('tabBody'),scoreTone);
const combinedKeys=()=>song?.id==='losing-it'&&lyricView==='keys';
const inScoreView=()=>combinedKeys()||lyricView==='piano'||lyricView===staffPart?.view;
async function showInstrumentScore(){
 const token=revision,view=lyricView;
 try{await Book.feature('piano');if(token!==revision||lyricView!==view)return;
 const P=MeleteFullPracticePiano;piano??=P.bind($('pianoBody'),$('pianoNotation'),$('pianoKey'),$('pianoState'),scoreTone,scheduleTabArrival);
 piano.show(song,shift(),combinedKeys()?P.keysPart(song,!!edit):lyricView===staffPart?.view?staffPart:null);
 }catch(e){if(token===revision)setError(e);}
}
let melodies;
document.body.classList.add('has-singer-edition');
async function showMelodies(){
 const token=revision;try{await Book.feature('melodies');}catch(e){if(token===revision)setError(e);return;}
 if(token!==revision||lyricView!=='melodies')return;
 const melodyModule=MeleteSingerMelodies;
 melodies??=melodyModule.bind({body:$('melodyBody'),mode:$('melodyMode'),harmony:$('melodyHarmony'),part:$('melodyPart'),
  prefs,save:persist,lyrics:lyricsFor,pulseFor:recordingPulse,keepLyric:inConcertLyrics,keepBar:t=>!edit||edit.rendered||edit.contains(t),
  printedLyrics:async s=>Singer.songText(Singer.editionFor(await singerRow(s.id),s.referenceId||'playlist'),'plain'),
  shift:()=>song?.pitchCue?0:shift(),jump:t=>lyricJump(t,revision,{preload:!reader.open}),
  onMode:pitch=>{const url=new URL(location.href);url.searchParams.set('notation',pitch?'pitchbar':'staff');Book.writeHistory('replaceState',history.state,'',url);},
  preview:scoreTone});
 $('melodyChoirPlayer').hidden=!song?.pitchCue;
 if(song?.pitchCue)$('melodyChoirPlayer').href=$('melodyChoirPlayer').dataset.base+'#'+song.id;
 return melodies.show(song);
}
function displayedChartKey(){
 return lyricView==='lead'?($('leadBody').dataset.key||transposeKey):guitarSide(lyricView)?'Eb':lyricView==='tabs'?(tabPart?.recordingKeys?.[song?.referenceId||'playlist']||tabPart?.key):null;
}
function writtenTabPitch(){
 const key=tabPart.recordingKeys?.[song.referenceId||'playlist']||tabPart.key;
 return C.tabPitch(key,tabPart.key,shift(),pitchDisplay(key).concert);
}
function syncCapo(){
 const key=displayedChartKey(),d=song&&key?pitchDisplay(key):null,keep=$('keepShapes');
 // A fixed fingering can require a different fret from the revoiceable lead sheet.
 const playing=song&&!song.pitchCue&&(lyricView==='tabs'&&tabPart?writtenTabPitch():d||(transposeKey&&pitchDisplay(transposeKey)));
 $('readerCapo').hidden=!playing;
 $('readerCapo').textContent=playing?'Capo '+playing.fret:'';
 setPressed('concertPitch',d?.concert??concertChoice()??false);
 $('interlinearTab').hidden=!guitarSide(lyricView);
 setPressed('interlinearTab',!!guitarTabPosition());
 if(guitarSide(lyricView))setPressed('guitarStacks',config().guitarStacks!==false);
 $('capoChoice').hidden=!d||lyricView==='tabs';
 $('capoFret').disabled=keep.disabled=!d;
 keep.setAttribute('aria-pressed',String(!!d?.keepShapes));
 if(d){capo.setValue(d.fret,false);
  const fret=song.bandPitch?.capo??C.pitchDisplay(song.id,key,C.recordingShift({},song),true,undefined,song.referenceId).fret;
  $('capoFret').dataset.help=$('capoFret').title='Click +1 or drag. Right-click or hold to restore rehearsal capo '+fret+'.';}
 const info=d?.keepShapes?'On: transposing moves the capo to keep your guitar shapes.':'Off: transposing changes the guitar chords and leaves the capo in place.';
 keep.dataset.help=keep.title=info+(d?.atLimit?' At the fret limit, chord shapes change instead.':'');
}
function transposeLyrics(){
 voicings.hide();
 transposeLead();syncCapo();if(lyricView==='tabs'&&tabPart)drawTab();
 if(lyricView==='melodies')melodies?.transpose();
 if(inScoreView())showInstrumentScore();
 if(guitarSide(lyricView))void showGuitarSets();
}
function transposeLead(){const body=$('leadBody');if(body.dataset.key){const key=body.dataset.key,d=pitchDisplay(key),from=body.dataset.symbolKey||key;
 const grips=taylorShapes()&&(!d.concert||d.fret===0)?MeleteFullPracticeVoicings.taylorInlineGrips:null;
 (body.dataset.format==='chords'?C.transpose:C.sheetTranspose)(body,d.shift-(from===key?0:C.nearestShift(key,from)),from,d.label,shapeFormatter(d.concert),grips);circleEditor?.sync();refitLead();
 document.body.toggleAttribute('data-chord-shapes',chordShapes());voicings.focusable(body);}}
function syncHarmonyColors(){
 const singer=lyricView==='lyrics',on=layoutValue('lyricHarmony')!==false,button=$('leadHarmony');
 const next=$(singer?'copySongLyrics':'leadInstruments');
 if(button.nextElementSibling!==next)next.before(button);
 button.hidden=!(singer?Singer.hasRoles(singerEdition):leadHasHarmony);
 button.disabled=!singer&&layoutValue('leadLyrics')===false;
 setPressed('leadHarmony',on);$('leadBody').dataset.harmony=String(on);
 Singer.displayHarmony(singerBody,on);
}
function syncLyricDisplay(){
 const chords=circleEditor?.active||layoutValue('lyricChords')!==false;
 const lead=$('leadBody');
 const lyrics=circleEditor?.active||layoutValue('leadLyrics')!==false,numbers=layoutValue('leadNumbers')!==false,instruments=!stageOmits('leadInstruments')&&layoutValue('leadInstruments')===true;
 setPressed('leadNumbers',numbers);setPressed('leadLyrics',lyrics);setPressed('leadChords',chords);
 setPressed('leadInstruments',instruments);
 $('leadInstruments').title=(instruments?'Hide':'Show')+' the instrument table above each section';
 $('leadChordSize').disabled=!chords;$('leadLyricSize').disabled=!lyrics;
 syncHarmonyColors();
 Object.assign(lead.dataset,{chords:String(chords),lyrics:String(lyrics),numbers:String(numbers),instruments:String(instruments)});
 refitLead();
}
let lyricView=null,preferredView=null;
const reader=$('chartReader');
// Native iPad fullscreen treats downward pans as an exit, including in scrollable music.
// Desktop-site mode reports a Mac, but still exposes the iPad's multitouch screen.
const iPadReader=/\biPad\b/i.test(navigator.userAgent)||
 (navigator.maxTouchPoints>1&&(/\bMacintosh\b/i.test(navigator.userAgent)||navigator.platform==='MacIntel'));
const nativeStageAvailable=()=>document.fullscreenEnabled&&!iPadReader;
// Remove a control (or a shared wrapper) from this set to restore it in performance fullscreen.
const fullscreenOmit=new Set(['leadAnnotate','editCircleChords','circleChordTools','leadInstruments',
 'metronome','clickLevel','countInControls','concertEdit','liveClick','bandDock','capoChoice']);
for(const id of fullscreenOmit)$(id).dataset.fullscreenOmit='';
const stageOpen=()=>reader.open||document.fullscreenElement===document.documentElement;
const stageOmits=id=>fullscreenOmit.has(id)&&stageOpen();
const pulsePair=document.createElement('span'),bpmHome=document.createComment('practice tempo');
pulsePair.id='pulseTempo';pulsePair.setAttribute('role','group');pulsePair.setAttribute('aria-label','Visual pulse and tempo');
$('liveBpm').before(bpmHome);
function syncStageMode(){
 const on=stageOpen();
 if(on===document.body.hasAttribute('data-stage-reader'))return;
 document.body.toggleAttribute('data-stage-reader',on);
 if(stageOmits('editCircleChords')&&circleEditor?.active)circleEditor.close();
 if(stageOmits('liveClick')&&liveArmed)stopLiveClick();
 syncLyricDisplay();placeSongPulse();
 if(on&&stageOmits('concertEdit')&&form&&!edit&&!locked()){
  void choose(song.id,{linkedEdit:'1',transition:{at:waveTime(presentationPosition()),resume:!!(playing||waitingPlay)}});
 }
}
const openingCue=SolsticeOpening.attach($('hearOpening'),Book.read);
const keysLevelGroup=$('keysLevelGroup');
function placeKeysLevel(){
 const cue=reader.open&&song?.pitchCue&&$('leadBody').querySelector('.choir-cue');
 if(cue){if(keysLevelGroup.parentNode!==cue)cue.append(keysLevelGroup);}
 else if(keysLevelGroup.previousElementSibling!==$('keysPreview'))$('keysPreview').after(keysLevelGroup);
}
// The same controls and music move into the reader so their settings and listeners stay shared.
const readerHomes=new Map(['lyricView','singerReading','songSoloist','markHarmonyCue','leadDisplay','tabDisplay','singerTools','melodyTools','melodyBody','leadBody','leadReturn','lyricBody','singerReturn','kronosBody','pianoBody','clapsBody','guitarParts','bassBody','guitarTab',
 'loopDock','countInControls','metronome','livePulseControls','vocalEdges','chordPitchControls','soundKeyControl','bandDock','hearOpening','chartAutoScroll'].map(id=>{
 const home=document.createComment(id);$(id).before(home);return [id,home];
}));
function placePianoKey(){
 const control=$('soundKeyControl'),home=readerHomes.get('soundKeyControl');
 if(reader.open&&inScoreView())$('pianoKey').after(control);
 else if(reader.open&&lyricView==='melodies'&&!song?.pitchCue)$('melodyTools').append(control);
 else if(home.nextSibling!==control)home.after(control);
}
let readerNative=false,deferredAudio=null,audioDemand=null,libraryLoad=null,readerExitUrl=null;
const pendingReaderSteps=[];
const sheetKey=s=>s.id+'/'+(s.referenceId||'playlist');
async function getBandChart(){
 const token=revision,selected=song;
 if(bandClock?.token===token)return bandClock;
 let plan;
 if(selected.pitchCue)plan={bars:[{n:0,label:'Starting pitches',t:null}],signature:'00000000'};
 else{
  const [book,entry]=await Promise.all([leadBook(selected),lyricsFor(selected).catch(()=>null)]);
  const raw=book.recordings?.[sheetKey(selected)];
  if(token!==revision)return null;
  if(!raw||raw.sourceVersion!==selected.tracks.map(t=>t.sha256).join(':'))throw Error('No matching measure map for this recording.');
  plan=MeleteBandSync.chart(performanceSheet(raw),edit,entry);
  if(!plan.bars.length)throw Error('This recording has no mapped measures.');
 }
 return bandClock={...plan,token,song:selected.id,ref:formKey||'playlist',edited:!!edit};
}
function clearBandCue(){bandHere=null;bandMark?.removeAttribute('data-band-current');bandLane?.removeAttribute('data-band-stanza');bandMark=bandLane=null;}
function paintBandCue(){
 if(!bandHere||bandHere.plan.token!==revision)return;
 const b=bandHere.plan.bars[bandHere.index],body=$('leadBody'),selector='[data-measures~="'+b.n+'"]';
 const at=(rows)=>b.t==null?null:MeleteFullPracticeLyricFollow.activeRow(rows,b.t+.001)?.el;
 let next=null,lane=null;
 if(lyricView==='lead'){
  const timeRow=b.t==null?null:leadFollow.rows.find(r=>Number.isFinite(r.number)&&Math.abs(r.at-b.t)<.015);
  next=song.pitchCue?body.querySelector('.choir-cue'):body.dataset.format==='chords'?
   body.querySelector('.prose-measure[data-bar="'+b.n+'"]')||at(leadFollow.rows):
   body.querySelector(selector)||timeRow?.el||leadFollow.rows.find(r=>r.number===b.n)?.el;
  if(next?.querySelectorAll('.lead-lyrics[data-passes]').length>1)
   lane=next.querySelector('.lead-lyrics[data-passes="'+b.n+'"]')||next.querySelector('.lead-lyrics[data-passes~="'+b.n+'"]');
 }else if(lyricView==='lyrics'){
  const end=bandHere.plan.bars.slice(bandHere.index+1).find(bar=>bar.t!=null)?.t??Infinity;
  next=b.t==null?null:singerFollow.rows.find(r=>r.el&&r.at>=b.t-.001&&r.at<end)?.el||at(singerFollow.rows);
 }
 if(lane!==bandLane){bandLane?.removeAttribute('data-band-stanza');bandLane=lane;if(lane)lane.dataset.bandStanza='';}
 if(next===bandMark)return;
 bandMark?.removeAttribute('data-band-current');bandMark=next;
 if(next){next.dataset.bandCurrent='';if(!(lyricView==='lyrics'?singerFollow:leadFollow).pages.show(next))
  next.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});}
}
function applyBandBar(plan,index,broadcast){
 const b=plan?.bars[index];if(!b||plan.token!==revision||locked())return false;
 bandHere={plan,index};band.label(/^\d/.test(b.label)?'m. '+b.label:b.label);
 if(b.t!=null){
  lyricJump(b.t,revision,{preload:false});
  if(deferredAudio||loading){current=scoreToPlay(b.t);drawCursor();}
  if(reader.open){const t=waveTime(scoreToPlay(b.t));$('readerSeek').value=String(t);$('readerTime').textContent=clock(t);}
 }
 paintBandCue();
 if(broadcast)band.session.send({song:plan.song,ref:plan.ref,edited:plan.edited,n:b.n,signature:plan.signature});
 return true;
}
async function leaderHere(first){
 const plan=await getBandChart();if(!plan||band.session.role!=='lead')return;
 applyBandBar(plan,first?0:MeleteBandSync.nearest(plan.bars,pendingLyric?.token===revision?pendingLyric.t:playToScore(position())),true);
}
async function stepBand(delta,byVerse=false){
 if(band?.session.role!=='lead'||locked())return;
 const plan=await getBandChart();if(!plan||band.session.role!=='lead')return;
 const i=bandHere?.plan===plan?bandHere.index:MeleteBandSync.nearest(plan.bars,playToScore(position()));
 const to=byVerse?MeleteBandSync.verseStep(plan,i,delta):Math.min(plan.bars.length-1,Math.max(0,i+delta));
 if(!byVerse||to!==i)applyBandBar(plan,to,true);
}
function pointBand(target,pane){
 const plan=bandClock;if(plan?.token!==revision)return false;
 let n,time;
 if(pane===$('lyricBody')){
  time=target.closest('[data-time]')?.dataset.time;
 }else{
  const cell=target.closest('.lead-bar'),lane=target.closest('.lead-lyrics[data-passes]');
  const pass=target.closest('[data-performance-measure]')?.dataset.performanceMeasure;
  const lanes=lane?.dataset.passes.split(' ');
  if(cell)n=pass??(lanes&&!lanes.includes(cell.dataset.currentMeasure)?lanes[0]:cell.dataset.currentMeasure)??cell.dataset.measure;
  else n=target.closest('.prose-measure')?.dataset.bar??target.closest('.lead-form-step')?.dataset.bandMeasure??
   target.closest('.lead-counted-rest')?.dataset.measures.split(' ')[0];
  if(n==null&&target.closest('h3.lead-section'))n=target.closest('.prose-opening')?.querySelector('.prose-measure')?.dataset.bar;
  if(n==null)time=target.closest('.lead-form-step')?.dataset.time;
 }
 const i=n!=null?plan.bars.findIndex(b=>b.n===Number(n)):time!=null&&Number.isFinite(Number(time))?MeleteBandSync.nearest(plan.bars,Number(time)):-1;
 return i>=0&&applyBandBar(plan,i,true);
}
async function followBand(c,active){
 if(!active()||!catalog||locked()||playing||waitingPlay)return false;
 const base=catalog.songs.find(s=>s.id===c.song);
 if(!base)return false;
 if(c.song!==song?.id||c.edited!==!!edit)await choose(c.song,{bandEdit:c.edited});
 if(!active())return false;
 const plan=await getBandChart();
 return !!plan&&active()&&c.song===plan.song&&c.ref===plan.ref&&c.edited===plan.edited&&c.signature===plan.signature&&
  applyBandBar(plan,plan.bars.findIndex(b=>b.n===c.n),false);
}
async function singerRow(id){
 if(readerIndex)return readerIndex.choirSlides[id]||(await pageFor(id))?.slides;
 singerRequest??=Book.read('full-practice-slide-lyrics.json',{cache:'no-store'}).then(r=>{
  if(!r.ok)throw Error('Lyrics download unavailable');return r.json();
 }).catch(e=>{singerRequest=null;throw e;});
 return (await singerRequest).songs.find(s=>s.id===id);
}
async function showSinger(selected,token){
 const run=++singerRun;
 singerBody.dataset.for=sheetKey(selected);singerBody.setAttribute('aria-busy','true');singerBody.textContent='Loading lyrics…';
 try{
  const row=await singerRow(selected.id);
  if(run!==singerRun||token!==revision)return;
  const edition=Singer.editionFor(row,selected.referenceId||'playlist');
  if(!edition)throw Error();
  singerEdition=edition;
  const matched=edition.vocal===selected.tracks.find(t=>t.id==='vocals')?.playback?.sha256;
  singerFollow.reset(Singer.render(singerBody,edition,(t,exact=false)=>lyricJump(Math.max(0,exact?t:t-.15),token,{preload:!reader.open}),matched,edit?.tail?.entrances?.[0]));
  syncHarmonyColors();
  $('audienceCue').textContent=Singer.audience[edition.mode];
  $('singerBeatKey').hidden=!edition.slides.some(slide=>slide.some(row=>row[4]?.beat));
  $('downloadAllLyrics').disabled=false;$('copySongLyrics').disabled=!!edition.externalLyrics;
  singerBody.setAttribute('aria-label',selected.title+' lyrics');
  highlightLyrics(position());
  paintBandCue();
  scheduleTabArrival();
 }catch{
  if(run===singerRun){singerBody.textContent='Lyrics unavailable for this recording.';delete singerBody.dataset.for;}
 }finally{if(run===singerRun)singerBody.removeAttribute('aria-busy');}
}
let copyTimer;
function copyState(done){
 const b=$('copySongLyrics');b.innerHTML='<i data-lucide="'+(done?'check':'copy')+'"></i>';icons();
 $('singerFeedback').textContent=done?'Formatted lyrics copied.':'';
}
$('copySongLyrics').onclick=async()=>{
 if(!singerEdition)return;
 const edition=singerEdition;
 try{
  if(!await Singer.copyLyrics(edition,document))throw Error();
  if(edition===singerEdition){clearTimeout(copyTimer);copyState(true);copyTimer=setTimeout(()=>copyState(false),1600);}
 }catch{status('Could not copy lyrics. Select the text to copy, or download the Markdown.',true);}
};
$('downloadAllLyrics').onclick=async()=>{
 try{const text=readerIndex?await Book.read('2026-solstice-lyrics.md').then(r=>{if(!r.ok)throw Error('Lyrics download unavailable');return r.text();}):Singer.setMarkdown(await singerRequest);
 download(new Blob([text],{type:'text/markdown;charset=utf-8'}),'2026-solstice-lyrics.md');}catch(e){setError(e);}
};
$('downloadSlides').onclick=async function(){
 const feedback=$('slideFeedback');
 this.disabled=true;this.setAttribute('aria-busy','true');feedback.textContent='Preparing PowerPoint…';
 try{
  await Book.feature('projector');
  download(await MeleteFullPracticeProjector.exportDeck(singerRow,Singer),'2026-solstice-slides.pptx');
  feedback.textContent='PowerPoint ready.';
 }catch(e){feedback.textContent='PowerPoint export failed. Try again.';setError(e);}
 finally{this.disabled=false;this.removeAttribute('aria-busy');}
};
// A screen offset alone cannot survive folding. Anchor to the performed bar,
// using the current pass when several performances share the same printed bar.
function leadReadingAnchor(){
 const body=$('leadBody'),scroll=leadFollow.nested()?body:leadFollow.outer(),pane=body.getBoundingClientRect();
 const port=scroll===window?null:scroll.getBoundingClientRect();
 const top=Math.max(0,pane.top,port?.top??0),bottom=Math.min(innerHeight,pane.bottom,port?.bottom??innerHeight);
 if(bottom<=top)return null;
 const visible=b=>{const r=b.getBoundingClientRect();return r.right>pane.left&&r.left<pane.right&&r.bottom>top+1&&r.top<bottom-1;};
 const t=pendingLyric?.token===revision?pendingLyric.t:playToScore(position());
 const row=MeleteFullPracticeLyricFollow.activeRow(leadFollow.rows,t);
 if(row&&row!==leadFollow.rows[0]&&visible(row.el))return {at:row.at,y:row.el.getBoundingClientRect().top,scroll};
 const overview=body.querySelector('.lead-overview');
 if(overview&&overview.getBoundingClientRect().top>=top-1)return null;
 if(!overview){
  const line=leadFollow.rows.find(r=>visible(r.el));
  return line?{at:line.at,y:line.el.getBoundingClientRect().top,scroll}:null;
 }
 const cell=[...body.querySelectorAll('.lead-bar:has(.lead-number[data-time])')].find(visible);
 return cell?{at:Number(cell.querySelector('.lead-number').dataset.time),y:cell.getBoundingClientRect().top,scroll}:null;
}
function inConcertLyrics(at){return !form?.rendered||!!edit||form.contains(at);}
function performanceSheet(source){return form&&!form.rendered&&!edit?source:MeleteFullPracticeLead.displaySheet(source,false);}
function drawLead({sheet,entry,token},reflow=false){
 const body=$('leadBody'),anchor=reflow&&leadReadingAnchor();
 const editing=!!circleEditor?.active,prose=!editing&&layoutValue('leadChordLyrics')===true&&!song.instrumental;
 const wasProse=body.dataset.format==='chords',base=performanceSheet(sheet);
 const view=circleEditor?.project(base)??base,edition=view.id||'';
 leadHasHarmony=C.hasRoles(entry.performance)||Object.values(view.songbook?.spans||{}).some(spans=>spans.length);
 syncHarmonyColors();
 if(view.chordKey)body.dataset.symbolKey=view.chordKey;else delete body.dataset.symbolKey;
 $('leadDisplay').dataset.format=prose?'chords':'grid';setPressed('leadChordLyrics',prose);
 voicings.hide();
 const rows=MeleteFullPracticeLead.render(body,view,entry,t=>lyricJump(t,token,{preload:!reader.open}),
  t=>lyricJump(t,token,{preload:false}),false,prose,inConcertLyrics);
 leadGuitarGrips=view.guitarGrips||null;
 if(reflow)leadFollow.rows=rows;else leadFollow.reset(rows);
 if(prose)entrances.clear();
 else if(reflow&&!wasProse&&body.dataset.edition===edition)entrances.redraw();
 else entrances.mount(view,sheetKey(song)+(edition?'#'+edition:''));
 body.dataset.edition=edition;
 body.setAttribute('aria-label',song.title+' lead sheet, '+sheet.status);
 circleEditor?.mount();
 transposeLead();syncCapo();
 if(anchor){
  const target=(MeleteFullPracticeLyricFollow.activeRow(rows,anchor.at+.00001)||rows[0])?.el;
  if(target){if(prose)leadFollow.pages.fit();
   if(!leadFollow.pages.show(target))anchor.scroll.scrollBy({top:target.getBoundingClientRect().top-anchor.y,behavior:'instant'});}
 }
 highlightLyrics(position());
 paintBandCue();
 scheduleTabArrival();
}
const choirControls='.cue-ink,.choir-chord,#readerPlay,#keysPreview';
function cueNote(ink,e,target=e.target){
 const hit=target?.closest('[data-midi]');if(hit&&ink.contains(hit))return hit;
 if(!e.type.startsWith('pointer'))return null;
 let best=null,distance=Infinity;
 for(const g of ink.querySelectorAll('[data-midi]')){
  const r=g.querySelector('.notehead').getBoundingClientRect(),d=Math.hypot(e.clientX-r.x-r.width/2,e.clientY-r.y-r.height/2);
  if(d<distance){distance=d;best=g;}
 }
 return best;
}
function bindChoirHolds(){
 const inputs=new Map();
 const target=e=>song?.pitchCue&&e.target.closest?.(choirControls);
 function paint(){
  for(const note of $('leadBody').querySelectorAll('.cue-ink [data-midi]')){
   const on=[...inputs.values()].some(h=>!h.note||h.note===note);
   note.classList.toggle('is-playing',on);note.setAttribute('aria-pressed',String(on));
  }
 }
 function start(id,el,note){
  if(inputs.has(id)||el.disabled)return;
  const c=new AbortController();inputs.set(id,{c,el,note});paint();
  c.signal.addEventListener('abort',()=>{inputs.delete(id);paint();},{once:true});
  void keys.holdCue(note?Number(note.dataset.midi):null,c).then(()=>{
   const error=$('leadBody').querySelector('.cue-error');if(error&&song?.pitchCue)error.textContent=$('keysStatus').textContent;
  });
 }
 const end=id=>inputs.get(id)?.c.abort();
 document.addEventListener('pointerdown',e=>{
  end('assistive');
  const el=target(e);if(!el||e.button!==0)return;
  const ink=el.matches('.cue-ink'),note=ink?cueNote(el,e):null;if(ink&&!note)return;
  el.setPointerCapture(e.pointerId);start(e.pointerId,el,note);
 });
 document.addEventListener('pointermove',e=>{
  const held=inputs.get(e.pointerId);if(!held?.note)return;
  const target=document.elementFromPoint(e.clientX,e.clientY);
  if(!target||!held.el.contains(target)){end(e.pointerId);return;}
  const note=cueNote(held.el,e,target);
  if(note&&note!==held.note){end(e.pointerId);start(e.pointerId,held.el,note);}
 });
 for(const name of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(name,e=>end(e.pointerId),true);
 document.addEventListener('contextmenu',e=>{if(target(e))e.preventDefault();});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape')keys.cancelCues();
  const el=target(e);if(!el||![' ','Enter'].includes(e.key)||e.ctrlKey||e.metaKey||e.altKey)return;
  const ink=el.matches('.cue-ink'),note=ink?cueNote(el,e):null;if(ink&&!note)return;
  e.preventDefault();if(!e.repeat)start(e.code||e.key,el,note);
 });
 window.addEventListener('keyup',e=>{const id=e.code||e.key;if(inputs.has(id)){e.preventDefault();end(id);}},true);
 document.addEventListener('focusout',e=>{
  for(const [id,h] of inputs)if(typeof id==='string'&&(h.el===e.target||h.note===e.target))end(id);
 });
 document.addEventListener('click',e=>{
  const el=target(e);if(!el)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.detail!==0)return; // A real press already sounded, and has been released.
  const note=el.matches('.cue-ink')?e.target.closest('[data-midi]'):null;
  if(el.matches('.cue-ink')&&!note)return;
  const old=inputs.get('assistive');end('assistive');
  if(!old||old.el!==el||old.note!==note)start('assistive',el,note);
 },true);
 window.addEventListener('blur',keys.cancelCues);
 window.addEventListener('resize',keys.cancelCues);
 return e=>{if(!e.repeat)start(e.code||e.key,$('readerPlay'),null);};
}
async function showLead(selected,token){
 const body=$('leadBody'),run=++leadRun;
 if(selected.pitchCue){
  const cue=selected.pitchCue,fragment=$('choirCueTemplate').content.cloneNode(true),button=fragment.querySelector('button');
  fragment.querySelector('h2').textContent=selected.title;
  fragment.querySelector('.reference-duration').textContent='Ref '+Program.clock(Program.seconds(selected));
  const ink=fragment.querySelector('.cue-ink');
  ink.innerHTML=cue.svg; // Local, pre-engraved choir score.
  fragment.querySelector('.cue-notes').textContent=cue.notes.join('  ');
  const label='Play starting pitches: '+cue.notes.join(', ');button.title='Hold to hear '+cue.notes.join(', ');button.setAttribute('aria-label',label);
  const notes=[...ink.querySelectorAll('[data-midi]')];
  const hover=g=>notes.forEach(n=>n.classList.toggle('is-nearest',n===g));
  ink.onpointermove=e=>hover(cueNote(ink,e));ink.onpointerleave=()=>hover(null);
  body.dataset.for=sheetKey(selected);body.setAttribute('aria-label',selected.title+' choir starting pitches');
  body.replaceChildren(fragment);placeKeysLevel();icons();paintBandCue();return;
 }
 body.dataset.for=sheetKey(selected);body.setAttribute('aria-busy','true');body.textContent='Loading lead sheet…';
 try{
  const [book,entry]=await Promise.all([leadBook(selected),lyricsFor(selected)]);
  if(run!==leadRun||token!==revision)return;
  syncLyricDisplay();
  let sheet=book.version===1&&book.recordings?.[sheetKey(selected)];
  if(!MeleteFullPracticeLead.matches(sheet,selected,entry))throw Error();
  if(staffPart?.cueEdits&&sheet.band){
   const byBeat=c=>c.measure+':'+c.beat,cues=new Map(sheet.band.cues.map(c=>[byBeat(c),c]));
   for(const c of staffPart.cueEdits){const k=byBeat(c);if(c.omit)cues.delete(k);else cues.set(k,{...cues.get(k),...c});}
   sheet={...sheet,band:{...sheet.band,cues:[...cues.values()].sort((a,b)=>a.measure-b.measure||a.beat-b.beat)}};
  }
  const material={sheet,entry,token},circle=selected.id==='the-circle',openVerse=circle&&!stageOmits('editCircleChords')&&[4,5,6].includes(linkedCircleVerse);
  if(circle&&(openVerse||hasCircleDraft())){
   try{await circleFor(material);}catch(e){setError(e);}
   if(run!==leadRun||token!==revision)return;
  }
  drawLead(material);leadMaterial=material;$('editCircleChords').disabled=!circle;
  if(openVerse){const v=linkedCircleVerse;linkedCircleVerse=0;circleEditor?.open(v);}
 }catch{if(run===leadRun){body.textContent='No matching lead sheet for this recording.';delete body.dataset.for;}}
 finally{if(run===leadRun)body.removeAttribute('aria-busy');}
}
function resetChart(selected,token){
 circleEditor?.dispose();circleEditor=null;$('editCircleChords').disabled=true;
 pendingLyric=null;pendingReaderSteps.length=0;leadHasHarmony=false;leadMaterial=null;leadGuitarGrips=null;
 melodies?.clear();piano?.clear();
 singerRun++;singerEdition=null;singerFollow.reset();singerBody.replaceChildren();delete singerBody.dataset.for;singerBody.removeAttribute('aria-busy');
 $('copySongLyrics').disabled=$('downloadAllLyrics').disabled=true;$('audienceCue').textContent='';
 const lead=$('leadBody');leadRun++;entrances.clear();leadFollow.reset();lead.replaceChildren();delete lead.dataset.for;delete lead.dataset.key;lead.removeAttribute('aria-busy');
 restoreReaderLayout(selected.id);
 const params=new URL(location.href).searchParams;
 if(token===1){
  preferredView=params.get('view')||(params.get('part')==='guitar'?'tabs':null);
  if(preferredView==='melodies'&&['pitchbar','staff'].includes(params.get('notation')))prefs.melodyPitchbar=params.get('notation')==='pitchbar';
 }
 setLyricView(preferredView||prefs.lyricView||(prefs.tabSongs?.[selected.id]?'tabs':'lead'));
 if(token===1&&params.get('reader')==='1')openReader(false);
}
function referencePitch(s){
 const ref=s?.referencePitch;
 return ref&&ref.vocalSha256===s.tracks.find(t=>t.id==='vocals')?.playback?.sha256?ref:null;
}
function viewOptions(){
 const vocal=!song?.instrumental,views=['lead'];
 if(vocal)views.push('melodies');
 if(!song?.pitchCue&&staffPart?.view==='trio')views.push('trio');
 if(vocal)views.push('lyrics');
 if(MeleteFullPracticeKronos.available(song))views.push('keys');
 if(song?.pitchCue)return views;
 if(guitarScore())views.push('guitar1','guitar2');else if(song?.id==='auld-lang-syne'&&['playlist','james-taylor'].includes(song.referenceId||'playlist'))views.push('piano');
 if(staffPart&&staffPart.view!=='trio')views.push(staffPart.view);
 if(clapPart)views.push('claps');
 if(hasHarmony(song)||referencePitch(song))views.push('pitch');
 if(bassPart)views.push('bass');
 if(tabPart)views.push('tabs');
 return views;
}
let tabArrival=null;
const scoreClock=()=>pendingLyric?.token===revision?pendingLyric.t:playToScore(position());
for(const type of ['pointerdown','wheel','focusin','keydown'])document.addEventListener(type,e=>{
 if(tabArrival&&e.target.closest?.('#guitarParts,#leadBody,#lyricBody,#melodyBody,#pianoBody,#guitarTab,#clapsBody'))tabArrival=null;
},{capture:true,passive:true});
function scheduleTabArrival(){
 const req=tabArrival;
 if(!req||req.frame||req.token!==revision||req.view!==lyricView)return;
 req.frame=requestAnimationFrame(async()=>{
  req.frame=0;
  const current=()=>req===tabArrival&&req.token===revision&&req.view===lyricView;
  if(!current())return;
  const view=req.view,follow=view==='lead'?leadFollow:view==='lyrics'?singerFollow:null;
  let pane,target;
  if(follow){
   pane=follow.body;target=bandMark&&pane.contains(bandMark)?bandMark:MeleteFullPracticeLyricFollow.activeRow(follow.rows,scoreClock())?.el;
  }else if(guitarSide(view)){
   pane=$('guitarParts');
   if(guitarInk?.side!==guitarSide(view))return;
   target=guitarInk.mark(scoreClock());
  }else if(view==='melodies'){
   pane=$('melodyBody');target=melodies?.mark(scoreClock(),playing);
  }else if(view==='claps'){
   pane=$('clapsBody');const row=clapPart.jumps.findLastIndex(j=>j.time<=scoreClock());
   target=pane.querySelectorAll('figure')[Math.max(0,row)]?.querySelector('figcaption');
  }else if(view==='tabs'||inScoreView()){
   pane=view==='tabs'?tabBody:$('pianoBody');
   if(view!=='tabs'&&!pane.dataset.renderedKey)return;
   let plan;try{plan=await getBandChart();}catch{return;}
   if(!current()||!plan)return;
   const part=view==='tabs'?tabPart:staffPart?.view===view?staffPart:null;
   const n=MeleteFullPracticeLyricFollow.notationMeasure(part,plan,MeleteBandSync.nearest(plan.bars,scoreClock()));
   if(n!=null)target=pane.querySelector(view==='tabs'?'svg[data-bar="'+n+'"]':'[data-notation-bar="'+n+'"],[data-score-measure="'+n+'"]');
  }
  if(current()&&(!pane||MeleteFullPracticeLyricFollow.revealInPane(pane,target,follow?.pages)))tabArrival=null;
 });
}
function setLyricView(view,remember=false){
 voicings.hide();
 queueMicrotask(paintBandCue);
 const was=lyricView;
 if(guitarScore()&&['score','guitars','piano'].includes(view))view='guitar1';
 if(song?.id==='losing-it'&&view==='piano')view='keys';
 if(staffPart?.view==='trio'&&view==='duet')view='trio';
 const options=viewOptions();
 lyricView=options.includes(view)?view:'lead';
 const cue=lyricView==='lead'&&song&&!song.pitchCue&&song.season!=='Reserve'&&(song.hasTracks||song.tracks?.length);
 void openingCue.select(cue?song.id:null,song?.title);
 if(was!==lyricView)stopChartScroll();
 $('chartAutoScroll').hidden=!!song?.pitchCue||!['lead','lyrics'].includes(lyricView);
 if(was==='lead'&&lyricView!==was&&circleEditor?.active)circleEditor.close();
 if(was!==lyricView||tabArrival?.token!==revision)tabArrival=remember&&was!==lyricView?{view:lyricView,token:revision}:null;
 if(was!==lyricView&&song?.pitchCue)keys.cancelCues();
 if(was==='melodies'&&lyricView!==was)melodies?.cancelPreview();
 if(lyricView!==was){piano?.cancelPreview();cancelTabPreview();}
 if(guitarSide(was)&&lyricView!==was)cancelGuitarPreview?.();
 const hardware=lyricView==='keys'&&!combinedKeys();
 const claps=lyricView==='claps';
 $('clapsBody').hidden=!claps;
 const tabs=lyricView==='tabs',lyrics=lyricView==='lyrics',bass=lyricView==='bass',pitch=lyricView==='pitch',music=lyricView==='melodies',guitars=guitarSide(lyricView),keysView=inScoreView(),name=$('lyricView').querySelector('[data-view="'+lyricView+'"]').textContent;
 $('guitarParts').hidden=!guitars;
 if(guitars){
  $('guitarParts').setAttribute('aria-labelledby',lyricView+'Tab');
  $('guitarParts').querySelector('.part-xml').hidden=guitars!=='left';
 }
 $('lyricSheet').dataset.view=reader.dataset.view=lyricView;
 $('leadBody').hidden=lyricView!=='lead';$('leadDisplay').hidden=lyricView!=='lead'||!!song?.pitchCue;$('guitarTab').hidden=$('tabDisplay').hidden=!tabs;
 $('leadChordLyrics').hidden=!!song?.instrumental||!!song?.pitchCue;
 $('editCircleChords').hidden=song?.id!=='the-circle';
 $('lyricView').hidden=options.length<2;$('chordPitchControls').hidden=hardware||lyrics||bass||pitch||music||keysView||claps||!!song?.pitchCue;singerBody.hidden=$('singerTools').hidden=$('singerReading').hidden=!lyrics;
 syncSingerTheme();
 $('kronosBody').hidden=!hardware;
 $('kronosTab').setAttribute('aria-controls',combinedKeys()?'pianoBody':'kronosBody');
 $('losingKeysPatch').hidden=!combinedKeys();
 if(combinedKeys())MeleteFullPracticeKronos.show($('losingKeysInstructions'),song,keys.catalog);
 $('pianoBody').hidden=!keysView;
 $('songRehearsalCue').hidden=lyricView!==staffPart?.view||!$('songRehearsalCue').childElementCount;
 syncPianoLoop();
 placePianoKey();
 $('melodyBody').hidden=$('melodyTools').hidden=!music;
 $('bassBody').hidden=!bass&&!pitch;
 syncPitchMode();
 if(was==='lead'&&was!==lyricView)leadFollow.update(0,false);
 if(was==='lyrics'&&!lyrics)singerFollow.update(0,false);
 $('lyricHeading').textContent=name;$('lyricHeading').classList.add('sr-only');
 document.querySelectorAll('[data-panel="display"]').forEach(b=>{b.hidden=hardware||bass||pitch||keysView||claps||!!song?.pitchCue&&lyricView==='lead';});
 for(const button of $('lyricView').querySelectorAll('button')){
  const on=button.dataset.view===lyricView;
  button.hidden=!options.includes(button.dataset.view);
  button.setAttribute('aria-selected',String(on));button.classList.toggle('is-active',on);button.tabIndex=on?0:-1;
 }
 syncHarmonyColors();syncViewPill();
 const jump=$('jumpLyrics'),label=[...jump.childNodes].find(n=>n.nodeType===3&&n.textContent.trim());
 if(label)label.textContent=name;jump.title='Jump to '+name.toLowerCase();
 if(hardware)MeleteFullPracticeKronos.show($('kronosBody'),song,keys.catalog);
 else if(tabs)drawTab();
 else if(guitars)void showGuitarSets();
 else if(claps)showClaps();
 else if(keysView)showInstrumentScore();
 else if(music)void showMelodies().then(scheduleTabArrival);
 else if(bass||pitch){if(pitchView.available)pitchView.move(pendingLyric?.token===revision?scoreToPlay(pendingLyric.t):presentationPosition(),playing,true);}
 else if(lyrics){if(song&&singerBody.dataset.for!==sheetKey(song))void showSinger(song,revision);else highlightLyrics(position());}
 else if(song&&$('leadBody').dataset.for!==sheetKey(song))void showLead(song,revision);
 else{refitLead();highlightLyrics(position());}
 syncCapo();
 if(remember){preferredView=prefs.lyricView=lyricView;persist();}
 const url=new URL(location.href);
 url.searchParams.delete('part');url.searchParams.set('view',lyricView);
 if(pitch&&hasHarmony(song)&&pitchPart==='reference')url.searchParams.set('pitch','reference');else url.searchParams.delete('pitch');
 if(!pitch||!hasHarmony(song)||pitchPart!=='harmony')url.searchParams.delete('entry');
 if(url.href!==location.href)Book.writeHistory('replaceState',history.state,'',url);
 scheduleTabArrival();
}
function syncViewPill(){
 const pill=$('lyricView'),active=pill.querySelector('[aria-selected="true"]'),thumb=pill.querySelector('.pill-thumb');
 if(!active||!pill.offsetParent)return;
 thumb.style.width=`${active.offsetWidth}px`;thumb.style.transform=`translateX(${active.offsetLeft}px)`;
}
$('lyricView').onclick=e=>{
 const views=viewOptions(),next=views.length===2?views[1-views.indexOf(lyricView)]:e.target.closest('button')?.dataset.view;
 if(views.includes(next))setLyricView(next,true);
};
$('lyricView').onkeydown=e=>{
 if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
 e.preventDefault();const views=viewOptions(),i=views.indexOf(lyricView);
 setLyricView(e.key==='End'?views.at(-1):e.key==='Home'?views[0]:views[(i+(e.key==='ArrowRight'?1:-1)+views.length)%views.length],true);
 $('lyricView').querySelector('[aria-selected="true"]').focus({preventScroll:true});
};
new ResizeObserver(syncViewPill).observe($('lyricView'));
const leadBody=$('leadBody');
let syncLeadSpacing;
function spacingRequest(){const n=layoutValue('leadBeatSpacing');return Number.isInteger(n)&&n>=1&&n<=300?n:100;}
function refitLead(){const metrics=MeleteFullPracticeLead.fit(leadBody,spacingRequest());syncLeadSpacing?.(metrics);
 if(leadBody.dataset.format==='chords')leadFollow.pages.schedule(true);}
let leadPaneWidth=-1;
new ResizeObserver(([entry])=>{
 const width=entry.contentRect.width;if(width===leadPaneWidth)return;
 leadPaneWidth=width;if(width>0)refitLead();
}).observe(leadBody);
document.fonts?.addEventListener('loadingdone',refitLead);
function placeSongArrows(){
 const prev=$('readerPrev'),next=$('readerNext'),pick=$('readerSongPicker'),badge=$('readerCapo');
 if(!reader.open&&document.fullscreenElement===document.documentElement){
  if(badge.nextElementSibling!==$('capoChoice'))$('capoChoice').before(badge);
 }else if(badge.parentElement!==pick)pick.append(badge);
 if(!Book.portable&&!reader.open&&document.fullscreenElement===document.documentElement){
  const anchor=$('pocketNav').offsetWidth?$('pickSong'):$('programList').querySelector('.play-set-link');
  if(anchor.nextElementSibling!==prev)anchor.after(prev,next);
 }else if(pick.previousElementSibling!==prev){pick.before(prev);pick.after(next);}
}
let programOrder=[],readingCue=null;
function neighbor(step){
 const order=reader.open?programOrder:catalog.songs;
 const i=order.findIndex(s=>s.id===(readingCue||song).id);
 return order[(i+step+order.length)%order.length];
}
function readerControls(){
 for(const id of ['readerPrev','readerNext'])$(id).disabled=!song||locked();
 if(!song)return;
 for(const [id,step,dir] of [['readerPrev',-1,'Previous'],['readerNext',1,'Next']]){
  const b=$(id),item=neighbor(step),label=dir+' '+(item.kind==='Spoken'?'speech':item.kind?'pause':'song')+': '+item.title;
  if(b.title===label)continue;
  b.title=label;b.setAttribute('aria-label',label);
  const name=b.querySelector('span');name.textContent=item.title;
  if(item.kind){
   const icon=document.createElement('i');icon.dataset.lucide=item.kind==='Spoken'?'book-open':'pause';
   name.prepend(icon);window.lucide?.createIcons({root:name});
  }
 }
 if(!reader.open)return;
 const pick=$('readerSong');
 if(!pick.length)for(const s of programOrder){
  const label=s.kind?(s.kind==='Spoken'?'Speech: ':'')+s.title+' ('+Program.duration(s)+')':s.title;
  pick.add(new Option(label,s.id));
 }
 pick.value=(readingCue||song).id;
 pick.disabled=locked();
 if(readingCue)return;
 const b=$('readerPlay'),cue=!!song.pitchCue,cancel=!!waitingPlay||!!leadIn&&!recording;
 const label=cue?'Play starting pitches':waitingPlay?'Cancel buffering':cancel?'Cancel count-in':playing?'Pause recording':retryAudio?'Retry playback':'Play recording';
 b.disabled=locked()||!cue&&(loading||!deferredAudio&&!retryAudio&&!buffers.length);
 b.title=cue?'Hold to hear the starting chord':label;b.setAttribute('aria-label',label);b.setAttribute('aria-busy',String(!cue&&loading));
 b.dataset.playing=String(!cue&&(playing||cancel));
 $('readerTransport').hidden=cue;$('readerTransport').classList.toggle('count-only',!buffers.length||loading);
 const bar=$('readerSeek'),length=waveDuration()||Program.seconds(song);
 bar.hidden=$('readerTime').hidden=cue;bar.max=length||1;bar.disabled=cue||locked()||!length||!!retryAudio;
}
function setReaderFocus(on,focusButton=true){
 if(song?.pitchCue)keys.cancelCues();
 const panel=$('readerPanel'),url=new URL(location.href);
 panel.toggleAttribute('data-focus',on);$('readerFocusExit').hidden=!on;
 syncVisualPulse();
 for(const f of [leadFollow,singerFollow])f.pages.schedule();
 if(on)url.searchParams.set('focus','1');else url.searchParams.delete('focus');
 if(url.href!==location.href)Book.writeHistory('replaceState',history.state,'',url);
 if(focusButton)$(on?'readerFocusExit':'readerFocus').focus({preventScroll:true});
 if(!on)syncViewPill();
}
$('readerFocus').onclick=()=>setReaderFocus(true);
$('readerFocusExit').onclick=()=>setReaderFocus(false);
function openReader(userInitiated){
 if(reader.open||!song)return;
 if(song.pitchCue)keys.cancelCues();
 rangeControl.cancel();
 if(userInitiated)Book.writeHistory('pushState',{...history.state,chartReaderEntry:true},'',location.href);
 $('readerViewTools').append($('lyricView'),$('hearOpening'),$('chartAutoScroll'),$('songSoloist'),$('markHarmonyCue'),$('leadDisplay'),$('tabDisplay'),$('singerTools'),$('melodyTools'));
 $('readerContent').append($('leadBody'),$('leadReturn'),singerBody,$('singerReturn'),$('melodyBody'),$('kronosBody'),$('pianoBody'),$('clapsBody'),$('guitarParts'),$('bassBody'),$('guitarTab'));
 $('readerTransport').append($('livePulseControls'),$('loopDock'),$('countInControls'),$('vocalEdges'));$('readerOptions').append($('chordPitchControls'));
 $('readerPlay').after($('metronome'));
 $('readerFooter').querySelector('.reader-scrub').append($('bandDock'));
 reader.showModal();placeSingerReading();syncSingerTheme();syncStageMode();placeSongArrows();placeSongPulse();placeKeysLevel();placePianoKey();readerControls();syncViewPill();piano?.refresh();
 $('readerError').textContent=$('status').classList.contains('error')?$('status').textContent:'';
 $('readerError').hidden=!$('readerError').textContent;
 const url=new URL(location.href);url.searchParams.set('reader','1');Book.writeHistory('replaceState',history.state,'',url);
 const cue=programOrder.find(c=>c.kind&&c.id===url.searchParams.get('speech'));
 if(cue)selectProgram(cue.id);
 if(url.searchParams.get('focus')==='1')setReaderFocus(true);else $('readerClose').focus({preventScroll:true});
 if(lyricView==='lead')refitLead();else if(lyricView==='bass')pitchView.move(presentationPosition(),playing,true);else fitTab();
 if(userInitiated&&nativeStageAvailable()&&!document.fullscreenElement)
  $('readerPanel').requestFullscreen?.().catch(()=>{});
}
function resumeAudioLoad(){
 if(deferredAudio){const load=deferredAudio;deferredAudio=null;audioDemand=load();update();}
 return audioDemand;
}
async function readerPlayback(){
 if($('readerPlay').disabled||song?.pitchCue)return;
 await play({countIn:true});
}
$('openChartReader').onclick=()=>openReader(true);
function closeReader(){if(reader.open)reader.close();finishReaderClose();}
$('readerClose').onclick=closeReader;
reader.oncancel=e=>{
 e.preventDefault();
 if($('readerPanel').hasAttribute('data-focus')){setReaderFocus(false);return;}
 closeReader();
};
reader.onclose=()=>{if(!reader.open)finishReaderClose();};
function finishReaderClose(){
 if(!$('readerContent').childElementCount)return;
 clearSpeech();
 stopChartScroll();
 if(song?.pitchCue)keys.cancelCues();
 if(document.fullscreenElement===$('readerPanel'))void document.exitFullscreen().catch(()=>{});
 readerNative=false;pendingReaderSteps.length=0;
 $('readerPanel').removeAttribute('data-focus');$('readerFocusExit').hidden=true;
 for(const [id,home] of readerHomes)home.after($(id));
 placeSingerReading();
 syncSingerTheme();
 syncStageMode();placeSongArrows();placeSongPulse();syncVisualPulse();
 piano?.refresh();clearResetNotice();
 placeKeysLevel();
 if(lyricView==='lead')refitLead();else if(lyricView==='bass')pitchView.move(presentationPosition(),playing,true);else fitTab();
 syncViewPill();$('openChartReader').focus({preventScroll:true});
 const url=new URL(location.href),pop=history.state?.chartReaderEntry&&url.searchParams.has('reader');
 url.searchParams.delete('reader');url.searchParams.delete('focus');url.searchParams.set('view',lyricView);url.hash=song.id;
 if(pop){readerExitUrl=url.href;history.back();}else Book.writeHistory('replaceState',history.state,'',url);
 requestRangeArt();
}
function followSongUrl(url){
 const id=url.hash.slice(1),linkedEdit=url.searchParams.get('edit');
 if(!song||!catalog.songs.some(s=>s.id===id))return;
 if(id!==song.id||url.searchParams.has('ref')||form&&!!edit!==(stageOmits('concertEdit')||linkedEdit!=='0'))void choose(id,{linkedEdit});
}
window.addEventListener('hashchange',()=>followSongUrl(new URL(location.href)));
window.addEventListener('popstate',()=>{
 if(readerExitUrl){Book.writeHistory('replaceState',history.state,'',readerExitUrl);readerExitUrl=null;return;}
 const url=new URL(location.href);
 if(reader.open&&!url.searchParams.has('reader'))closeReader();
 else if(reader.open)setReaderFocus(url.searchParams.get('focus')==='1',false);
 else if(!reader.open&&url.searchParams.get('reader')==='1'&&song){
  preferredView=url.searchParams.get('view')||preferredView;
  setLyricView(preferredView||lyricView);
  openReader(false);
 }
 followSongUrl(url);
});
document.addEventListener('fullscreenchange',()=>{
 syncStageMode();placeSongArrows();readerControls();
 if(document.fullscreenElement===$('readerPanel'))readerNative=true;
 else if(readerNative&&reader.open){
  readerNative=false;
  if($('readerPanel').hasAttribute('data-focus'))setReaderFocus(false);else closeReader();
 }
});
function clearSpeech(){
 if(!readingCue)return;
 readingCue=null;
 $('readerPanel').removeAttribute('data-speech');
 $('readerSpeech').hidden=true;$('readerSpeech').replaceChildren();
 const url=new URL(location.href);url.searchParams.delete('speech');
 Book.writeHistory('replaceState',history.state,'',url);
}
function selectProgram(id){
 if(!song||locked())return;
 const cue=programOrder.find(c=>c.id===id);
 if(!cue)return;
 if(!cue.kind){void choose(id);return;}
 if(programDialog.open)closeProgram();
 if(!reader.open)openReader(true);
 // Keep the loaded song separate from the reader's place in the program.
 ++selectionTicket;pendingReaderSteps.length=0;
 stopChartScroll();stopLiveClick();keys.cancelCues();void openingCue.select(null);
 if(playing||waitingPlay||leadIn)stop();
 readingCue=cue;
 $('readerPanel').setAttribute('data-speech',id);
 const article=$('readerSpeech');article.hidden=false;
 void Program.showReading(article,cue,Book.read);
 readerControls();
 const url=new URL(location.href);url.searchParams.set('speech',id);
 Book.writeHistory('replaceState',history.state,'',url);
 article.focus({preventScroll:true});
}
function stepReader(d){selectProgram(neighbor(d).id);}
$('readerPrev').onclick=()=>stepReader(-1);$('readerNext').onclick=()=>stepReader(1);
{
 const pick=$('readerSong');pick.onchange=e=>selectProgram(e.target.value);
 let pointerPick=false;
 pick.addEventListener('pointerdown',()=>{pointerPick=true;});
 pick.addEventListener('keydown',()=>{pointerPick=false;});
 pick.addEventListener('blur',()=>{pointerPick=false;});
 pick.addEventListener('change',()=>{if(pointerPick)pick.blur();});
}
$('readerPlay').onclick=()=>void readerPlayback();
$('readerSeek').oninput=e=>{$('readerTime').textContent=clock(Number(e.target.value));};
$('readerSeek').onchange=e=>lyricJump(playToScore(playTime(Number(e.target.value))),revision);
function lyricJump(t,token,{preload=true}={}){
 if(token!==revision||locked())return;
 pendingReaderSteps.length=0;
 if(deferredAudio&&!playing||loading){
  pendingLyric={token,t};
  if(lyricView==='lead')MeleteFullPracticeLead.markForm($('leadBody'),t);
  if(lyricView==='melodies')melodies?.mark(t,false);
  if(guitarSide(lyricView))guitarInk?.mark(t);
  if((lyricView==='bass'||lyricView==='pitch')&&pitchView.available){
   current=scoreToPlay(t);pitchView.move(current,false,true);
  }
  current=scoreToPlay(t);drawCursor();highlightLyrics(current);
  return;
 }
 if(duration())seek(scoreToPlay(t));
}
function highlightLyrics(t){
 t=playToScore(t);
 if(lyricView==='melodies'){melodies?.mark(pendingLyric?.token===revision?pendingLyric.t:t,playing);return;}
 if(lyricView==='lyrics'){singerFollow.update(t,playing,!recording);return;}
 if(guitarSide(lyricView)){guitarInk?.mark(pendingLyric?.token===revision?pendingLyric.t:t);return;}
 if(lyricView==='lead'){
  MeleteFullPracticeLead.markForm($('leadBody'),pendingLyric?.token===revision?pendingLyric.t:t);
  leadFollow.update(t,playing,!recording);return;
 }
}
function referenceCues(selected){
 if(readerIndex)return pageFor(selected.id).then(p=>p.cues[sheetKey(selected)]);
 referenceCueRequest??=Book.read('full-practice-reference-cues.json').then(r=>{
  if(!r.ok)throw Error('Recording cues unavailable');return r.json();
 }).catch(e=>{referenceCueRequest=null;throw e;});
 return referenceCueRequest.then(rows=>{
  const cues=rows[selected.id+'/'+selected.referenceId];
  if(!cues)throw Error('No cues for the selected recording');return cues;
 });
}
function lyricsFor(selected){
 if(selected.referenceId)return referenceCues(selected).then(c=>c.lyrics);
 if(readerIndex)return pageFor(selected.id).then(p=>p.lyrics);
 lyricRequest??=Book.read('full-practice-lyrics.json').then(r=>{
  if(!r.ok)throw Error('Lyrics unavailable');return r.json();
 }).catch(e=>{lyricRequest=null;throw e;});
 return lyricRequest.then(rows=>rows[selected.id]);
}
function recordingPulse(selected){
 if(selected.rehearsalPulse)return selected.rehearsalPulse;
 if(selected.referenceId)return referenceCues(selected).then(c=>c.beats);
 if(readerIndex)return pageFor(selected.id).then(p=>p.beats);
 beatCatalog??=readBook('full-practice-beats.json',6000).catch(()=>{beatCatalog=null;return {};});
 return beatCatalog.then(b=>b.songs?.[selected.id]);
}
$('jumpLyrics').onclick=()=>{$('lyricSheet').scrollIntoView({block:'start'});$(lyricView==='claps'?'clapsBody':inScoreView()?'pianoBody':lyricView==='keys'?'kronosBody':lyricView==='tabs'?'tabBody':lyricView==='lyrics'?'lyricBody':lyricView==='melodies'?'melodyBody':guitarSide(lyricView)?'guitarParts':'leadBody').focus({preventScroll:true});};
const localRows=new Map();
let guitarSetsRequest,guitarInk,cancelGuitarPreview;
const audibleStems=()=>T.soloMix(mix,soloIds,'stem:');
async function showGuitarSets(){
 const selected=song,token=revision,side=guitarSide(lyricView),body=$('guitarPartScores'),state=$('guitarSetsState');
 if(!side)return;
 try{
  await Promise.all([Book.feature('melodies'),Book.feature('guitar')]);if(token!==revision||side!==guitarSide(lyricView))return;
  guitarSetsRequest??=Promise.all(['timber-hearth-guitars','timber-hearth-left'].map(name=>readBook('scores/'+name+'.json',10000)))
   .then(([sets,picking])=>({...sets,picking})).catch(e=>{guitarSetsRequest=null;throw e;});
  const [book,engine]=await Promise.all([guitarSetsRequest,MeleteSingerMelodies.engraver(),Book.assetUrl(body.dataset.notation).then(src=>import(new URL(src,document.baseURI).href))]);
  if(token!==revision||guitarSide(lyricView)!==side)return;
  if(book.source!==selected.tracks.find(t=>t.id==='guitar')?.sha256)throw Error('Wrong recording');
  const display=pitchDisplay('Eb'),audioShift=shift(),width=body.clientWidth,tab=guitarTabPosition(),compact=config().guitarStacks!==false,stamp=[token,side,display.shift,audioShift,width,tab?.shift,tab?.capo,compact].join(':');
  $('guitarSetKey').textContent=display.label;
  if(!width||guitarInk?.stamp===stamp)return;
  cancelGuitarPreview??=MeleteGuitarParts.bindPreview(body,scoreTone,t=>lyricJump(t,revision,{preload:!reader.open}));
  cancelGuitarPreview();
  const mark=MeleteGuitarParts.render(body,book,side,engine,display.shift,width,t=>lyricJump(t,token,{preload:!reader.open}),tab,audioShift,compact);
  guitarInk={stamp,width,side,mark};state.textContent='';highlightLyrics(position());scheduleTabArrival();
 }catch(e){if(token===revision&&guitarSide(lyricView)===side){guitarInk=null;state.textContent=e.message||'Guitar score unavailable.';body.replaceChildren();}}
}
new ResizeObserver(()=>{if(guitarSide(lyricView)&&$('guitarPartScores').clientWidth!==guitarInk?.width)void showGuitarSets();}).observe($('guitarPartScores'));
const audibleLanes=()=>T.soloMix(lanes,soloIds);
const recordingVersion=()=>song?.tracks.map(t=>t.sha256||t.file).join(':')||'';
const sourceVersion=()=>(song?.overdubClock||recordingVersion())+(edit&&!edit.rendered?'#edit:'+edit.id:'');
const recordingTuning=()=>song?.tuning?.sourceVersion===recordingVersion()?song.tuning:null;
const activeLane=()=>lanes.find(l=>l.id===targetId);
const locked=()=>busy||recording||finishing||!!recorder?.recovery();
const canAddTrack=()=>!!song?.tracks?.length&&!song.pitchCue&&!Book.portable&&!document.body.hasAttribute('data-cached-reader')&&!locked();
const setError=e=>status(e.message||String(e),true);
let saved={},prefs={songs:{},device:'',deviceExplicit:false,sing:false,loop:false,click:true,clickLevel:50,visualPulse:false,countInBeats:4,scale:100,stretch:100,lyricHarmony:true,lyricChords:true};
Book.seed();
try{saved=JSON.parse(localStorage.getItem(KEY)||'{}');prefs={...prefs,...JSON.parse(localStorage.getItem(PREF)||'{}')};}catch{}
function readBandKeyReset(raw){
 try{
  const fresh=MeleteBandKeyReset.prefs(raw===undefined?localStorage.getItem(PREF):raw);
  MeleteBandKeyReset.sync(prefs,fresh); // Preserve legacy reset/export data without changing the open song.
 }catch{}
}
window.addEventListener('storage',e=>{if(e.key===PREF)readBandKeyReset(e.newValue);});
window.addEventListener('pageshow',()=>readBandKeyReset());
// The old length menu stored Off as zero. Keep that choice on upgrade.
if(typeof prefs.countIn!=='boolean')prefs.countIn=prefs.countInBeats!==0;
delete prefs.countInBeats;
// A shared rehearsal link overrides this session, not the recipient's stored defaults.
const pulseParams={countIn:'countin',click:'metronome'},linkedPulse={};
for(const [key,param] of Object.entries(pulseParams)){
 const value=new URL(location.href).searchParams.get(param);
 if(value==='0'||value==='1')linkedPulse[key]=value==='1';
}
const pulseOn=key=>linkedPulse[key]??prefs[key];
function changePulse(key,on){
 prefs[key]=on;
 if(Object.hasOwn(linkedPulse,key)){
  linkedPulse[key]=on;const url=new URL(location.href);url.searchParams.set(pulseParams[key],on?'1':'0');Book.writeHistory('replaceState',history.state,'',url);
 }
}
let layoutSong=null,linkedLayout={};
const restoreReaderNumbers=[];
// Older browsers stored these at the root. Keep those values as defaults for uncustomized songs.
function layoutValue(key){return linkedLayout[key]??prefs.songs[layoutSong]?.layout?.[key]??prefs[key];}
function saveLayout(key,value){
 if(!layoutSong)return;
 delete linkedLayout[key];
 const cfg=prefs.songs[layoutSong]??={};cfg.layout??={};cfg.layout[key]=value;
 persist();
}
function restoreReaderLayout(id){
 if(layoutSong!==id){
  const url=new URL(location.href),p=url.searchParams;
  linkedLayout={};
  if(layoutSong===null&&['grid','chords'].includes(p.get('format')))linkedLayout.leadChordLyrics=p.get('format')==='chords';
  if(layoutSong!==null)p.delete('format');
  p.delete('compact');
  if(url.href!==location.href)Book.writeHistory('replaceState',history.state,'',url);
  layoutSong=id;
 }
 for(const restore of restoreReaderNumbers)restore();
 syncLyricDisplay();
}
function readerNumber(id,options,apply,afterChange){
 const el=$(id),ctl=practiceNumber(el,options);
 restoreReaderNumbers.push(()=>{ctl.setValue(layoutValue(id)??options.defaultValue,false);apply?.(ctl.value());});
 el.oninput=()=>{const value=ctl.value();saveLayout(id,value);apply?.(value);afterChange?.();};
 return ctl;
}
setPressed('countIn',pulseOn('countIn'));
const defaultCount=()=>song?.id==='auld-lang-syne'?2:4;
const beatLabel=n=>n+(n===1?' beat':' beats');
const beatCount=practiceNumber($('countInBeats'),{values:[1,2,3,4,5,6,7,8],defaultValue:defaultCount,clickStep:1,pixelsPerStep:10,format:beatLabel,aria:beatLabel});
const audioLoader=new MeleteFullPracticeLoader.Loader();
const icons=()=>window.lucide?.createIcons(),clock=t=>`${Math.floor(Math.max(0,t)/60)}:${String(Math.floor(Math.max(0,t)%60)).padStart(2,'0')}`;
const duration=()=>buffers.length?Math.min(...buffers.map(b=>b.duration)):previewDuration;
const config=()=>prefs.songs[song?.id]||{};
const pulseApi=MeleteFullPracticeClick,dial=window.MeletePulseDial&&new MeletePulseDial.Dial($('songPulse'));
function syncVisualPulse(){
 const on=prefs.visualPulse===true;
 setPressed('visualPulse',on);$('visualPulse').title=on?'Hide visual pulse':'Show visual pulse';
 dial?.setEnabled(on&&!document.hidden&&!$('readerPanel').hasAttribute('data-focus'));
}
bindToggle('visualPulse',on=>{prefs.visualPulse=on;syncVisualPulse();persist();});
document.addEventListener('visibilitychange',syncVisualPulse);
syncVisualPulse();
function livePreset(){
 const opening=window.MeleteOpeningMeters?.[song?.id],measured=pulseApi.liveTempos[song?.id];
 if(!measured||opening?.openingOverride)return opening;
 return {...opening,bpm:measured.bpm,unit:measured.unit,source:'Band rehearsal.'+(measured.note?' '+measured.note:'')};
}
let liveClock=null,liveArmed=false,liveGeneration=0;
const liveBpm=practiceNumber($('liveBpm'),{
 values:Array.from({length:pulseApi.liveMax-pulseApi.liveMin+1},(_,i)=>i+pulseApi.liveMin),
 defaultValue:()=>livePreset()?.bpm??pulseApi.liveMin,clickStep:1,pixelsPerStep:4,
 format:v=>v+' BPM',aria:v=>v+' beats per minute ('+(livePreset()?.unit??'quarter')+' note)'
});
function selectLiveTempo(){
 const spec=livePreset(),saved=config().liveBpm,bpm=pulseApi.validLiveBpm(saved)?saved:spec?.bpm;
 dial?.select(song?.id,spec?.meter?spec:null,bpm);
 $('visualPulse').hidden=!dial||!spec?.meter;placeSongPulse();
 $('livePulseControls').hidden=!spec;if(!spec)return;
 liveBpm.setValue(bpm,false);
 const title='Opening: '+spec.unit+' note = '+spec.bpm+' BPM. '+spec.source;
 $('liveBpm').dataset.help=$('liveBpm').title=title+' Right-click to reset.';
 $('liveClick').title='Play a steady click without the recording. '+title;
}
function stopLiveClick(){
 ++liveGeneration;liveArmed=false;liveClock?.stop();setPressed('liveClick',false);
}
function alignLiveClick(){
 if(!dial?.frame){liveClock.start(liveBpm.value(),clickLevel.value()/100);return;}
 const now=performance.now(),heard=P.outputTime(ctx,now);
 const next=dial.nextClick(now+1000*(ctx.currentTime-heard+.02));
 liveClock.start(liveBpm.value(),clickLevel.value()/100,heard+(next-now)/1000);
}
$('liveClick').onclick=async()=>{
 if(liveArmed){stopLiveClick();return;}
 if(!livePreset()||playing||waitingPlay||locked())return;
 const token=++liveGeneration;liveArmed=true;setPressed('liveClick',true);
 try{
  await ensureAudio();if(token!==liveGeneration)return;
  liveClock??=new pulseApi.LiveClick(ctx,master);
  alignLiveClick();
 }catch(e){if(token===liveGeneration){stopLiveClick();setError(e);}}
};
$('liveBpm').oninput=()=>{
 const spec=livePreset();if(!spec)return;
 const cfg=prefs.songs[song.id]??={},bpm=liveBpm.value();
 if(bpm===spec.bpm)delete cfg.liveBpm;else cfg.liveBpm=bpm;
 if(dial?.spec)dial.tempo(bpm);if(liveArmed&&liveClock)alignLiveClick();persist();
};
const keysLevel=practiceNumber($('keysLevel'),{values:Array.from({length:41},(_,i)=>i*5),defaultValue:100,clickStep:10,pixelsPerStep:5,format:v=>v+'%',aria:v=>v+'%'});
if(Number.isFinite(prefs.keysLevel))keysLevel.setValue(prefs.keysLevel,false);
const keys=MeleteFullPracticeKeys.bind({route:$('keysRoute'),patch:$('keysPatch'),preview:$('keysPreview'),connect:$('keysConnect'),input:$('keysInput'),message:$('keysStatus'),
 level:keysLevel.value(),saved:id=>prefs.songs[id]?.keyboardPatch,save:(id,n)=>{prefs.songs[id]={...prefs.songs[id],keyboardPatch:n};persist();}});
const holdReaderChord=bindChoirHolds();
$('keysLevel').oninput=()=>{prefs.keysLevel=keysLevel.value();keys.setLevel(prefs.keysLevel);persist();};
const rate=()=>speed.value(),shift=()=>transpose.value();
const position=()=>playing?(phoneOutput?.position()??L.position(Math.min(deck?.job&&!deck.job.finished?deck.job.next:Infinity,current+Math.max(0,ctx.currentTime-started)*playRate),playLoopStart,playEnd,playLoop)):current;
const phoneOutput=(navigator.maxTouchPoints>0||/Android|iPhone|iPad/i.test(navigator.userAgent))?new MeleteFullPracticeListen.Output({
 pause:()=>{if(!recording)stop();},end:()=>{if(playing)stop();}
}):null;
function listenSnapshot(transport){
 if(!playing&&!transport||recording||!song||!buffers.length&&!deferredAudio)return null;
 if(!transport&&prefs.sing&&pitchView.available&&!document.hidden)return null;
 const tracks=audibleLanes().filter(l=>l.on&&l.level>0&&l.clips.length),stems=audibleStems(),t=recordingTuning(),edges=edgeSettings();
 const {loop,start,end,speed}=transport??{loop:playLoop,start:playLoopStart,end:playEnd,speed:playRate};
 const p={from:loop?start:0,end,loop,rate:speed,shift:shift()-deliveredShift,
  laneShift:shift(),tuning:t?.correctionCents??0,tuningUntil:t?.untilSeconds,edges:edges&&{intro:edges.intro,outro:edges.outro},
  version:sourceVersion(),click:pulseOn('click')&&!clickTrack?.unavailable&&clickTrack?.times.length?clickLevel.value()/100:0};
 // Everything that changes audible samples, including trims and recording edits.
 const key=JSON.stringify([song.id,formKey,selectedKeyPath,deck.ids,stems.map(m=>[m.on,m.level,m.channel]),tracks,p]);
 // A playlist mix is only interchangeable with an unmodified, complete band mix.
 // In particular a split lead vocal with its harmony muted is not the original vocal.
 const original=song.tracks.map(t=>t.id),guides=(song.guides||[]).map(t=>t.id);
 const band=(!form||!!edit)&&!tracks.length&&edges?.intro==null&&
  stems.every(m=>original.includes(m.id)?m.on&&m.level===1&&!m.channel:guides.includes(m.id)&&(!m.on||!m.level))&&
  original.every(id=>stems.some(m=>m.id===id))?
  {id:song.id,ref:song.referenceId||'playlist',shift:shift(),end:listeningEnd(null)}:null;
 return {...p,key,band,buffers,stream:streamEntry,ids:deck.ids,concertIds:[...(deck.concertIds||[])],mix:stems,
  grid:clickTrack.grid,times:clickTrack.times,lanes:tracks,wav:id=>recorder.wav(id)};
}
function restoreLiveListen(){
 if(!phoneOutput?.file||!playing)return;
 const t=position(),bypassLoop=!playLoop;stop();current=t;void play({bypassLoop,interactive:true});
}
const systemMedia=navigator.mediaSession;
function mediaState(state){
 if(!systemMedia||!song)return;
 try{
  if(state==='playing')systemMedia.metadata=new MediaMetadata({title:song.title,artist:song.referenceLabel||'Solstice rehearsal',album:'2026 Solstice'});
  systemMedia.playbackState=state;
  if(playEnd>0)systemMedia.setPositionState?.({duration:playEnd,playbackRate:rate(),position:Math.min(playEnd,Math.max(0,position()))});
 }catch{}
}
if(systemMedia)for(const [action,handler] of Object.entries({
 play:()=>{if(!playing&&!waitingPlay&&!locked())void play();},pause:()=>{if(!recording&&(playing||waitingPlay||phoneOutput?.active))stop();},
 stop:()=>{if(!recording)stop();},seekto:e=>{if(Number.isFinite(e.seekTime))seek(e.seekTime);},
 seekbackward:e=>seek(position()-(e.seekOffset||10)),seekforward:e=>seek(position()+(e.seekOffset||10))
}))try{systemMedia.setActionHandler(action,handler);}catch{}
const loopRange=()=>L.range(loopState,bars,duration());
const activeLoop=()=>loopState.enabled?loopRange():null;
function edgeSettings(){
 let cues=MeleteFullPracticeAudio.vocalEdges(song);
 if(!cues)return null;
 if(form?.tail)cues=edit?{...cues,outro:form.tail.end/form.rate,cutOutro:false,basis:'end'}:{...cues,cutOutro:false};
 if(edit&&!edit.rendered)cues={...cues,onset:scoreToPlay(cues.onset),entry:scoreToPlay(cues.entry),outro:scoreToPlay(cues.outro)};
 const saved=config().edges?.[C.recordingKey(song)],options=saved?.vocalSha256===cues.vocalSha256?saved:{};
 return {cues,intro:options.muteIntro&&cues.onset>0?cues.onset:null,
  outro:(options.cutOutro??cues.cutOutro)&&cues.basis!=='end'?cues.outro:null};
}
function listeningEnd(region){
 const cut=edgeSettings()?.outro,d=duration();
 if(cut==null)return region?.end??d;
 const whole=!!region&&region.end>=d-.002&&region.start<=(bars[0]?.start??0)+.002;
 const lastDub=audibleLanes().reduce((end,l)=>l.on&&l.level>0?Math.max(end,T.segments(l,sourceVersion(),d).at(-1)?.to??0):end,0);
 return MeleteFullPracticeAudio.listenEnd(d,cut,region,whole,lastDub);
}
function syncEdges(disabled){
 const e=edgeSettings(),el=$('vocalEdges'),ref=form?.full??Program.seconds(song||{}),b=$('concertEdit');
 el.hidden=!e&&ref==null&&!form;
 b.hidden=!form;b.disabled=locked()||loading;setPressed('concertEdit',!!edit);
 b.title=b.dataset.help=(edit?'Turn off to hear the full recording.':'Turn on to skip the concert cuts.')+
  (form?' Cut: '+form.cuts.map(([a,z])=>clock(a)+'–'+clock(z)).join(', ')+'.':'');
 $('includeIntro').hidden=$('includeOutro').hidden=!e;
 $('referenceDuration').hidden=ref==null;
 $('referenceDuration').textContent=ref==null?'':(edit?'Edit '+Program.clock(edit.seconds)+' · ':'')+'Ref '+Program.clock(ref);
 const d=waveDuration(),style=$('mixer').style;
 normalListeningEnd=duration()?listeningEnd(null):0;
 style.setProperty('--intro-mask',d&&e?.intro!=null?100*waveTime(e.intro)/d+'%':'0%');
 style.setProperty('--outro-mask',d&&e?.outro!=null?100*waveTime(e.outro)/d+'%':'100%');
 if(!e)return;
 const {cues}=e;
 for(const [id,t,exists,included,description] of [
  ['includeIntro',cues.onset,cues.onset>0,e.intro==null,e.intro==null?'Mute the reference band until the first sung syllable.':'Play the reference band before the first sung syllable.'],
  ['includeOutro',cues.outro,cues.basis!=='end',e.outro==null,e.outro==null?'Skip the reference outro, keeping any later overdub.':'Play the full reference outro.']]){
  const b=$(id);b.textContent=(id==='includeIntro'?'Intro ':'Outro ')+clock(t);b.disabled=disabled||!exists;
  setPressed(id,exists&&included);b.dataset.help=b.title=exists?description:(id==='includeIntro'?'Singing starts at the beginning.':'Singing continues to the end.');
 }
}
function setConcertEdit(on,at){
 if(!form||locked()||loading)return;
 const resume=playing||!!waitingPlay;
 void choose(song.id,{linkedEdit:on?'1':'0',transition:{at,resume}});
}
$('concertEdit').onclick=()=>setConcertEdit(!edit,waveTime(presentationPosition()));
for(const [button,setting] of [['includeIntro','muteIntro'],['includeOutro','cutOutro']])bindToggle(button,include=>{
 const e=edgeSettings();if(!e||locked()||loading)return;
 const resume=playing;stop();
 const cfg=config(),value={vocalSha256:e.cues.vocalSha256,muteIntro:e.intro!=null,cutOutro:e.outro!=null,[setting]:!include};
 prefs.songs[song.id]={...cfg,edges:{...cfg.edges,[C.recordingKey(song)]:value}};persist();update();renderRuler();
 if(resume){const end=listeningEnd(activeLoop());if(current>=end)seek(end,{startPlayback:false});else void play();}
});
function saveLoop(){
 if(song){const c=config(),loop={...loopState,sourceVersion:sourceVersion()};
  if(taylorShapes())loop.barRevision=2;
  prefs.songs[song.id]=edit&&!edit.rendered?{...c,editLoops:{...c.editLoops,[formKey]:loop}}:
   song.referenceId?{...c,referenceLoops:{...c.referenceLoops,[song.referenceId]:loop}}:{...c,loop};
 }
 persist();
}
const introLoopOn=()=>loopState.enabled&&L.mode(loopState,bars)==='bars'&&(loopState.start??1)===1&&loopState.end===10;
function syncPianoLoop(){
 const b=$('pianoLoop');b.hidden=!combinedKeys();
 if(!b.hidden){b.disabled=locked()||loading||(!deferredAudio&&bars.length<10);setPressed('pianoLoop',introLoopOn());}
}
$('pianoLoop').onclick=async()=>{
 const token=revision;
 if(deferredAudio&&!bars.length)await resumeAudioLoad();
 if(token!==revision||song?.id!=='losing-it'||bars.length<10||locked()||loading)return;
 const off=introLoopOn();
 editLoop(s=>{
  if(off)return {...s,enabled:false};
  current=bars[0].start;
  return {...s,mode:'bars',start:1,end:10,enabled:true};
 });
 drawCursor();pitchView.move(current,playing,true);
};
function syncLoop(){
 const selected=loopRange(),active=!!activeLoop();
 const unit=L.mode(loopState,bars),timed=unit==='time';
 $('loopControls').dataset.unit=unit;$('loopUnit').hidden=!bars.length;
 $('loopUnit').setAttribute('aria-checked',String(timed));
 for(const side of ['start','end']){
  const button=$('loop'+(side==='start'?'Start':'End')),n=loopState[side];
  const value=Number.isFinite(n)?(timed?L.timeLabel(n):String(n)):'';
  button.textContent=value||(side==='start'?'Start':'End');
  button.classList.toggle('is-set',!!value);
  const text=`Set loop ${side} to ${timed?'playhead time':'selected measure'+(side==='end'?' (inclusive)':'')}${value?`; currently ${value}`:''}. Hold to clear; ${side==='start'?'[':']'} sets this endpoint.`;
  button.title=text;button.dataset.help=text;button.setAttribute('aria-label',text);
  button.disabled=locked()||loading||!duration();
 }
 $('loop').setAttribute('aria-pressed',String(active));
 syncPianoLoop();
 $('loop').setAttribute('aria-label',active?'Disable loop; keep endpoints':'Enable loop');
 pitchView.setLoop(selected,active);renderRuler();
}
function editLoop(edit){
 if(locked()||loading||!duration())return;
 const resume=playing,t=presentationPosition();stop();loopState=edit(loopState,t);saveLoop();syncLoop();
 if(resume)void play();
}
function setLoopPoint(side){editLoop((s,t)=>L.mode(s,bars)==='time'?L.timePoint(s,side,t,duration()):L.point(s,side,L.at(bars,t).number));}
function clearLoop(){editLoop(s=>({mode:L.mode(s,bars),start:null,end:null,enabled:false}));}
function toggleLoop(){editLoop(s=>loopRange()?{...s,enabled:!s.enabled}:L.whole(s,bars,duration()));}
$('loopUnit').onclick=()=>editLoop(s=>L.switchMode(s,bars,duration()));
function renderRuler(){
 const row=$('measureRulerRow'),svg=$('measureRuler'),d=duration();row.hidden=!d;
 if(!d){svg.replaceChildren();return;}
 const timed=L.mode(loopState,bars)==='time';row.firstElementChild.textContent=timed?'Time':'Measures';
 svg.setAttribute('aria-label',timed?'Recording time in minutes and seconds':'Recording measure map');
 row.style.minWidth=`${Math.max(100,prefs.stretch)}%`;
 const width=svg.clientWidth||600,ns='http://www.w3.org/2000/svg',frag=document.createDocumentFragment(),x=t=>t/waveDuration()*width;
 svg.setAttribute('viewBox',`0 0 ${width} 24`);
 const add=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;frag.append(e);};
 for(const [a,z] of edit?.cuts||[])add('rect',{x:x(a),y:0,width:x(z-a),height:24,class:'form-cut'});
 const selected=loopRange();if(selected)add('rect',{x:x(waveTime(selected.start)),y:0,width:x(waveTime(selected.end,true)-waveTime(selected.start)),height:24,class:'practice-loop-band'+(loopState.enabled?'':' is-disabled')});
 let previous=-Infinity;
 if(timed){
  const step=[1,2,5,10,15,30,60,120,300].find(s=>x(s)>=48)||600;
  for(let t=0;t<waveDuration();t+=step){const left=x(t);add('line',{x1:left,x2:left,y1:18,y2:24});if(left+36<width)add('text',{x:left+2,y:13},clock(t));}
 }else for(const b of bars){const left=x(waveTime(b.start));add('line',{x1:left,x2:left,y1:18,y2:24});if(left-previous>=30&&left+4+String(b.number).length*7<width){add('text',{x:left+2,y:13},b.number);previous=left;}}
 const e=edgeSettings();if(e){
  for(const at of [e.cues.onset,e.cues.outro])add('line',{x1:x(waveTime(at)),x2:x(waveTime(at)),y1:15,y2:24,class:'vocal-edge'});
 }
 svg.replaceChildren(frag);
}
function status(text='',error=false){$('status').textContent=text;$('status').classList.toggle('error',error);
 $('readerError').textContent=error?text:'';$('readerError').hidden=!error;}
function persist(){if(song)saved[song.id]=[...mix,...(saved[song.id]||[]).filter(s=>!mix.some(v=>v.id===s.id))];try{readBandKeyReset();localStorage.setItem(KEY,JSON.stringify(saved));localStorage.setItem(PREF,JSON.stringify(prefs));}catch{}}
bindToggle('leadChordLyrics',on=>{
 saveLayout('leadChordLyrics',on);
 const url=new URL(location.href);url.searchParams.set('format',on?'chords':'grid');
 Book.writeHistory('replaceState',history.state,'',url);
 if(leadMaterial?.token===revision)drawLead(leadMaterial,true);
});
for(const [id,key] of Object.entries({leadNumbers:'leadNumbers',leadChords:'lyricChords',leadLyrics:'leadLyrics',leadHarmony:'lyricHarmony',leadInstruments:'leadInstruments'}))
 bindToggle(id,on=>{saveLayout(key,on);syncLyricDisplay();});
for(const [id,css,initial] of [['leadChordSize','--lead-chord-size',16],['leadLyricSize','--lead-lyric-size',13]]){
 readerNumber(id,{values:Array.from({length:31},(_,i)=>10+i),defaultValue:initial,clickStep:1,pixelsPerStep:6,format:v=>v+' px',aria:v=>v+' pixels'},
  v=>leadBody.style.setProperty(css,v+'px'),refitLead);
}
{
 const el=$('leadBeatSpacing'),tip=$('beatSpacingTip'),stops=[100];
 const manual=v=>v!==100||spacingRequest()!==100,format=v=>manual(v)?v+'%':'Auto';
 const help='Drag or scroll to change beat spacing. Click +10%. Right-click to reset to Auto.';
 const number=MeleteDragNumber(el,{values:stops,stepValues:()=>stops.slice(),defaultValue:100,clickStep:10,pixelsPerStep:4,
  format,aria:v=>manual(v)?v+' percent of automatic spacing':'Auto',resetOnDoubleClick:false});
 const commit=v=>{saveLayout('leadBeatSpacing',v);refitLead();};
 el.oninput=()=>commit(number.value());resettable(el,spacingRequest,commit,100);
 el.ondblclick=()=>commit(100);
 let atFloor=false,interacting=false,pointerOver=false,timer;
 function showLimit(){
  if(!atFloor||el.disabled||!el.getClientRects().length){hideLimit();return;}
  tip.hidden=false;
  const r=el.getBoundingClientRect(),b=tip.getBoundingClientRect();
  tip.style.left=Math.max(8,Math.min(r.left+(r.width-b.width)/2,innerWidth-b.width-8))+'px';
  tip.style.top=(r.bottom+b.height+6<=innerHeight?r.bottom+5:Math.max(4,r.top-b.height-5))+'px';
 }
 function hideLimit(){tip.hidden=true;}
 function peek(){if(atFloor){showLimit();clearTimeout(timer);timer=setTimeout(()=>{if(!pointerOver&&!el.matches(':focus-visible'))hideLimit();},1400);}}
 el.addEventListener('pointerenter',e=>{pointerOver=e.pointerType!=='touch';if(pointerOver)showLimit();});
 el.addEventListener('pointerleave',()=>{pointerOver=false;if(!interacting)hideLimit();});
 el.addEventListener('pointerdown',()=>{interacting=true;peek();});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,()=>{interacting=false;if(!pointerOver)peek();});
 el.addEventListener('focus',showLimit);el.addEventListener('blur',hideLimit);
 el.addEventListener('wheel',peek,{passive:true});
 syncLeadSpacing=metrics=>{
  el.disabled=!metrics;
  if(!metrics){atFloor=false;hideLimit();tip.textContent='';el.title=el.dataset.help=help;return;}
  const {min,max,percent,limit,auto}=metrics;
  if(stops[0]!==min||stops.at(-1)!==max)stops.splice(0,stops.length,...Array.from({length:max-min+1},(_,i)=>min+i));
  number.setValue(percent,false);
  const where=limit.layer==='grid'?'minimum beat grid (no limiting measure)':
   limit.layer+' in m'+limit.measure+(limit.printed===limit.measure?'':' (printed with m'+limit.printed+')');
  tip.textContent='Minimum '+min+'%: '+where+'.';
  atFloor=percent===min;
  const fullBar=percent===max&&max<300?' A full measure already spans this view.':'';
  el.dataset.help=el.title=tip.textContent+fullBar+' Auto: '+Number(auto.toFixed(1))+' px per quarter note. '+help;
  if(atFloor&&(pointerOver||interacting||el.matches(':focus-visible')))showLimit();else hideLimit();
 };
}
readerNumber('singerSize',{values:Array.from({length:39},(_,i)=>14+i),defaultValue:20,clickStep:1,pixelsPerStep:6,resetOnDoubleClick:false,format:v=>v+' px',aria:v=>v+' pixels'},
 v=>singerBody.style.setProperty('--singer-size',v+'px'),()=>singerFollow.pages.schedule(true));
const narrowReader=matchMedia('(max-width:650px)'),darkDevice=matchMedia('(prefers-color-scheme:dark)');
function placeSingerReading(){
 const controls=$('singerReading'),nav=$('pocketNav');
 if(reader.open){
  if(narrowReader.matches)$('lyricView').after(controls);
  else $('readerFocus').before(controls);
 }else if(!narrowReader.matches&&nav.offsetWidth){
  if(controls.parentElement!==nav)nav.append(controls);
 }else if(controls.parentElement===nav)readerHomes.get('singerReading').after(controls);
}
function syncSingerTheme(){
 // Preserve the stage's black default and the inline device theme until the singer chooses.
 const theme=prefs.singerTheme;
 if(lyricView==='lyrics'&&(theme==='light'||theme==='dark'))document.body.dataset.singerTheme=theme;
 else delete document.body.dataset.singerTheme;
 const light=theme?theme==='light':!reader.open&&!darkDevice.matches;
 setPressed('singerTheme',light);
 $('singerTheme').title='Switch lyrics to '+(light?'dark':'light')+' mode';
}
narrowReader.addEventListener('change',placeSingerReading);
darkDevice.addEventListener('change',syncSingerTheme);
bindToggle('singerTheme',light=>{prefs.singerTheme=light?'light':'dark';syncSingerTheme();persist();});
bindToggle('concertPitch',on=>{saveConcert(on);persist();transposeLyrics();});
resettable($('concertPitch'),()=>concertChoice()??'auto',v=>{saveConcert(v==='auto'?undefined:v);persist();transposeLyrics();},'auto');
bindToggle('interlinearTab',on=>{
 if(!guitarScore())return;
 prefs.songs[song.id]={...config(),interlinearTab:on};persist();
 if(guitarSide(lyricView))void showGuitarSets();
});
bindToggle('guitarStacks',on=>{
 if(!guitarSide(lyricView))return;
 prefs.songs[song.id]={...config(),guitarStacks:on};persist();void showGuitarSets();
});
const capo=practiceNumber($('capoFret'),{values:Array.from({length:12},(_,i)=>i),clickStep:1,pixelsPerStep:12,format:String,
 defaultValue:()=>song?.bandPitch?.capo??(song&&displayedChartKey()?C.pitchDisplay(song.id,displayedChartKey(),C.recordingShift({},song),true,undefined,song.referenceId).fret:0),aria:v=>v?'Fret '+v:'No capo'});
function setVisitCapo(fret,keepShapes,at=shift()){
 visitPitch.capo={fret,keepShapes,anchor:C.setSongShift({},song,at)};
}
$('capoFret').oninput=()=>{
 const key=displayedChartKey();if(!song||!key)return;
 setVisitCapo(capo.value(),pitchDisplay(key).keepShapes);
 if(!resetApplying)visitPitch.previewShapes=true;
 transposeLyrics();
};
$('keepShapes').onclick=()=>{
 const key=displayedChartKey();if(!song||!key)return;
 const d=pitchDisplay(key);setVisitCapo(d.fret,!d.keepShapes);syncCapo();
};
const speed=practiceNumber($('speed'),{values:Array.from({length:31},(_,i)=>(50+i*5)/100),defaultValue:1,clickStep:.05,wrapOnClick:true,pixelsPerStep:8,format:v=>`${Math.round(v*100)}%`,aria:v=>`${Math.round(v*100)}%`});
let transposeKey=null;
const transpose=new MeleteInfinitePager($('transpose'),{options:Array.from({length:25},(_,i)=>{
 const value=12-i,offset=value>0?'+'+value:String(value);
 return {value,get label(){return transposeKey?C.transposeChord(transposeKey,value,transposeKey)+' ('+offset+')':offset;}};
}),value:0});
resettable($('transpose'),()=>transpose.value(),v=>{transpose.setValue(v);$('transpose').dispatchEvent(new Event('input',{bubbles:true}));},()=>song?C.recordingShift({},song):0);
const axes=Object.fromEntries(['scale','stretch'].map(id=>[id,practiceNumber($(id),{values:Array.from({length:21},(_,i)=>50+i*10),defaultValue:100,clickStep:10,pixelsPerStep:8,format:v=>`${v}%`,aria:v=>`${v}%`})]));
axes.scale.setValue(prefs.scale,false);axes.stretch.setValue(prefs.stretch,false);
const clickLevel=practiceNumber($('clickLevel'),{values:Array.from({length:21},(_,i)=>i*5),defaultValue:50,clickStep:5,pixelsPerStep:8,format:v=>`${v}%`,aria:v=>`${v}%`});
clickLevel.setValue(prefs.clickLevel,false);
let notePreview=null,pendingPreview=null;
const rangeControl=MeleteFullPracticeRange.bind($('soloRange'),{
 transposeChord:C.transposeChord,openAudio:async()=>{await ensureAudio();return {ctx,output:master};},onError:setError,playFromCue,
 clockForCue:t=>MeleteFullPracticeRange.cueClock(t,edit)
});
async function previewPitch(note,interrupt=true,minimum=0){
 if(!note&&minimum&&pendingPreview){
  // Some touch browsers unlock audio on finger-up. Only finish a recent, deliberate tap.
  pendingPreview.tap={minimum,until:performance.now()+150};
  if(ctx?.state==='suspended')void ctx.resume().catch(()=>{});
  return;
 }
 const req=pendingPreview=note?{revision,view:lyricView}:null;
 notePreview?.stop(note?0:minimum);notePreview=null;
 if(!note)return;
 rangeControl.cancel();if(interrupt)stop();
 try{await ensureAudio();if(req!==pendingPreview||req.revision!==revision||req.view!==lyricView||document.hidden||
   (req.tap&&performance.now()>req.tap.until))return;
  notePreview=MeleteFullPracticeRange.tone(ctx,master,note.pitch);
  if(req.tap){notePreview.stop(req.tap.minimum);notePreview=null;}
 }catch(e){if(pendingPreview===req)setError(e);}
 finally{if(pendingPreview===req)pendingPreview=null;}
}
const pitchView=new P.View({root:$('harmonyPractice'),viewport:$('harmonyViewport'),stage:$('harmonyStage'),score:$('harmonyScore'),canvas:$('harmonyTrace'),cursor:$('harmonyCursor'),phrases:$('harmonyPhrase'),stats:$('harmonyStats'),seek:t=>lyricJump(playToScore(t),revision,{preload:!reader.open}),preview:previewPitch,canPreview:()=>!locked(),chordName:C.transposeChord});
const sampler=new P.Sampler({observe:f=>pitchView.observe(f),wrap:()=>pitchView.begin(playLoopStart),fail:e=>{stopPitch();micCheck.fail(e.message);setError(e);}});
setPressed('harmonySing',prefs.sing);
function syncReferenceContour(){
 const on=(prefs.referenceContour??prefs.peteContour)!==false;
 const name=referencePitch(song)?.label||'Reference',button=$('referenceContour');
 setPressed('referenceContour',on);
 button.setAttribute('aria-label',name+"'s pitch contour");
 button.title=(on?'Hide ':'Show ')+name+"'s pitch contour";
 for(const el of $('harmonyStats').querySelectorAll('[data-f0-name]'))el.textContent=name;
}
bindToggle('referenceContour',on=>{prefs.referenceContour=on;syncReferenceContour();persist();});
$('harmonySing').dataset.help='Trace your microphone against your harmony while playing. No microphone monitoring. Record saves audio to the selected track; Sing alone does not.';
$('harmonyStats').dataset.help='Current pass only, excluding gaps between targets. Mean and median absolute error in cents; octaves count as the same pitch class. Tracked is separate from accuracy. Attack times are approximate, so transitions can contribute error.';
function syncPitchMode(forVocalTake=false){
 if(!song)return;
 if(pitchPartSong!==song.id){
  pitchPartSong=song.id;
  pitchPart=revision===1&&hasHarmony(song)&&openingPitchLink.searchParams.get('pitch')==='reference'?'reference':'harmony';
  if(linkedBandKey!==song.id)clearLinkedBandKey();
  if(firstPitchEntry!==song.id)firstPitchEntry=null;
 }
 const keepLoaded=pitchJob?.revision===revision&&pitchJob.mode==='reference';
 const needPitch=lyricView==='pitch'||lyricView==='bass'||forVocalTake||prefs.sing||
  (pitchJob?.revision===revision&&pitchJob.mode!=='none');
 const useReference=hasHarmony(song)?pitchPart==='reference':lyricView==='pitch'||!bassPart&&
  (forVocalTake||prefs.sing||keepLoaded||song.id==='old-devil-time');
 const mode=!needPitch?'none':referencePitch(song)&&useReference?'reference':
  bassPart?'bass':hasHarmony(song)?'harmony':'none';
 if(pitchJob?.revision===revision&&pitchJob.mode===mode)return;
 const job=pitchJob={revision,mode};
 sampler.stop();placePitch(mode);syncReferenceContour();
 harmonyReady=loadHarmony(song,job);
}
$('pitchPart').onchange=e=>{
 pitchPart=e.target.value;firstPitchEntry=null;setLyricView('pitch');
};
async function loadHarmony(selected,job){
 pitchView.setData(null);$('harmonySing').disabled=true;
 const active=()=>pitchJob===job&&job.revision===revision;
 if(job.mode==='none')return;
 const part=job.mode==='bass'&&bassPart,ref=job.mode==='reference'&&referencePitch(selected);
 try{
  await Book.feature('pitchDisplay');if(!active())return;
  P.dependencies(MeleteTakePitch,MeleteFullPracticePitchRows,MeleteRecordingF0);
  let data,core;
  if(ref){
   [data,core]=await Promise.all([
    Book.read(ref.href+'?v='+ref.version).then(r=>{if(!r.ok)throw Error('Vocal contour unavailable.');return r.json();}),
    Book.assetUrl($('harmonyPractice').dataset.intonation).then(src=>import(new URL(src,document.baseURI).href))
   ]);
  }else if(part){
   const r=await Book.read(part.href,{cache:'no-cache'});if(!r.ok)throw Error('Bass part unavailable.');
   data=await r.json();if(data.kind!=='bass')throw Error('Wrong bass part.');
  }else{
   harmonyRequest??=Book.read('full-practice-harmonies.json').then(r=>{if(!r.ok)throw Error('Harmony targets unavailable');return r.json();}).catch(e=>{harmonyRequest=null;throw e;});
   data=(await harmonyRequest).songs?.[selected.id];
  }
  if(!data||!active())return;
  const lyrics=part||ref?null:await lyricsFor(selected);if(!active())return;
  if(edit&&!edit.rendered&&data.phrases&&!part&&!ref){
   const ix=data.phrases.flatMap((p,i)=>p.times.every(t=>edit.contains(t))?[i]:[]);
   data={...data,seconds:edit.seconds,phrases:ix.map(i=>({...data.phrases[i],times:data.phrases[i].times.map(scoreToPlay)})),
    phraseCues:data.phraseCues&&ix.map(i=>data.phraseCues[i])};
  }
  if(ref){
   const tuning=recordingTuning();
   if(selected.tuning&&!tuning)throw Error('Vocal pitch tuning does not match this recording.');
   data={...data,shortLabel:ref.label,tuning:tuning||{correctionCents:0}};
   const note=$('harmonyStats').querySelector('[data-f0-source]');
   note.hidden=!data.sourceType;
   note.textContent=data.analysis?.splitCheck?.withinSemitonePct<60?'Layered voices; this trace cannot identify a single singer.':
    data.sourceType==='neural lead'||data.sourceType==='lead stem'?'Separated lead estimate; some harmony may remain.':
    data.sourceType==='stereo consensus'?'Stereo vocal estimate; harmonies may overlap.':data.sourceType==='vocal stem'?'Predominant voice; harmonies may overlap.':'';
  }
  pitchView.setData(data,selected.tracks.find(t=>t.id==='vocals')?.playback?.sha256,lyrics?.performance,core,ref?edit:null);
  if(job.mode==='harmony'&&!pitchView.notes.length)throw Error('Harmony targets do not match this recording.');
  if(!$('pitchPart').hidden)$('harmonyHeading').after($('pitchPart'));
  if(ref||job.mode==='harmony')$('bassState').textContent='';
  if(part){if(!pitchView.notes.length)throw Error('Bass part does not match this recording.');$('bassState').textContent='';}
  if(pitchView.available)$('note').textContent=(selected.note||'').replace(' No full-song notation or pitch scoring.','');
  pitchView.settings(prefs.scale,prefs.stretch,shift());pitchView.move(current,false,true);syncLoop();update();
  if(firstPitchEntry===selected.id&&job.mode==='harmony'&&lyricView==='pitch'){
   firstPitchEntry=null;
   if(!playing&&!current&&!pendingLyric)lyricJump(playToScore(Math.max(0,pitchView.notes[0].start-.8)),revision,{preload:false});
  }
  if(playing&&(prefs.sing||recording&&sampler.input)){
   if(!sampler.input&&!singInput&&!recording){try{await preparePitch();}catch{return;}}
   if(active()&&sampler.input&&playing){pitchView.begin(Math.max(leadIn?.target??0,presentationPosition()));sampler.start(pitchTransport());}
  }
 }catch(e){if(active()){$('bassState').textContent=e.message;pitchJob=null;}}
}
function pitchTransport(){return {anchor:started,from:current,rate:playRate,end:playEnd,loop:playLoop,loopStart:playLoopStart};}
function presentationPosition(){return phoneOutput?.position()??(playing&&ctx?P.sourceTime(P.outputTime(ctx),pitchTransport()):current);}
function stopPitch(){
 ++singGeneration;
 if(singInput||sampler.input||checkInput?.borrowed)micCheck.close();
 sampler.detach();pitchView.saveComp();
 if(pitchView.comp){pitchView.paintStats();if(pitchView.dirty&&pitchView.viewport.clientWidth)pitchView.paintTrace();}
 const input=singInput;singInput=null;
 input?.source?.disconnect();input?.stream?.getTracks().forEach(t=>t.stop());
 if(input?.context&&input.context.state!=='closed')void input.context.close().catch(()=>{});
}
async function selectedInput(constraints){
 try{return await I.acquire(navigator.mediaDevices,constraints,{device:prefs.device,explicit:prefs.deviceExplicit,allowOther:catalog?.microphone==='auto',selected:id=>{prefs.device=id;persist();}});}
 finally{void refreshMicrophones().catch(()=>{});}
}
async function preparePitch(borrowed=null,voiceDub=false){
 if((!prefs.sing&&!voiceDub)||!pitchView.available)return;
 const token=++singGeneration;
 try{
  let input=borrowed;
  if(!input){
   micCheck.close();input={context:new AudioContext({latencyHint:'interactive',sampleRate:48000})};singInput=input;
   await input.context.resume();if(token!==singGeneration)return;input.stream=await selectedInput(MeleteMicrophoneCheck.rawAudioConstraints(prefs.device));
   if(token!==singGeneration){input.stream.getTracks().forEach(t=>t.stop());return;}
   MeleteMicrophoneCheck.verifyRawInput(input.stream);input.source=input.context.createMediaStreamSource(input.stream);input.track=input.stream.getAudioTracks()[0];input.track.contentHint='music';
   await ensureRecorder();if(token!==singGeneration)return;
   input.latency=recorder.routes.read(await recorder.route({...input,playbackContext:ctx},prefs.device))?.seconds;
   if(token!==singGeneration)return;
  }
  await Book.feature('pitch');if(token!==singGeneration)return;
  await sampler.prepare(input,ctx);if(token!==singGeneration)return;
  await micCheck.start();
 }catch(e){if(token===singGeneration){stopPitch();micCheck.fail(e.message);setError(e);}throw e;}
}
bindToggle('harmonySing',async on=>{
 prefs.sing=on;persist();
 if(!prefs.sing){stopPitch();update();return;}
 if(phoneOutput?.file){restoreLiveListen();return;}
 if(playing){try{const o=recorder?.owned;await preparePitch(o?{source:o.source,context:o.context,track:o.track,latency:o.monitorLatency??o.latency}:null);
  if(playing&&prefs.sing){pitchView.begin(Math.max(leadIn?.target??0,presentationPosition()));sampler.start(pitchTransport());}
 }catch{}update();}
});
$('clearHarmony').onclick=()=>{
 if(pitchView.comp?.stats().mean!=null&&!confirm('Erase your saved pitch contour for this recording? Your audio tracks will stay.'))return;
 sampler.channel?.invalidate();pitchView.clear(presentationPosition());
};
$('followHarmony').onclick=()=>pitchView.move(presentationPosition(),playing,true);
function update(){
 openingCue.block(!!(playing||waitingPlay||leadIn||busy||recording||finishing));
 const ready=buffers.length>0,available=ready||!!deferredAudio,blocked=loading||busy||finishing,hold=blocked||recording||!!recorder?.recovery();
 syncEdges(hold||!available);
 rangeControl.setDisabled(locked(),!available&&!retryAudio&&!(loading&&audioDemand));
 syncPianoLoop();
 $('play').disabled=(!available&&!retryAudio)||blocked;$('play').setAttribute('aria-label',waitingPlay?'Cancel buffering':leadIn&&!recording?'Cancel count-in':playing?'Pause':retryAudio?'Retry playback':'Play');$('play').innerHTML=`<i data-lucide="${playing||waitingPlay?'pause':'play'}"></i>`;
 const recDisabled=!available||!!libraryError&&!libraryReady||blocked||!!recorder?.recovery();
 $('record').disabled=recDisabled;$('record').classList.toggle('recording',recording);$('record').innerHTML=`<i data-lucide="${recording?'square':'circle'}"></i><span>${recording?(leadIn?'Cancel':'Stop'):'Record'}</span>`;
 $('record').title=(recording?(leadIn?'Cancel count-in':'Stop recording'):'Record '+(activeLane()?.name||T.spec[$('trackKind').value].name))+' (R)';
 if(!recordBuffered())$('record').title='Buffering the backing for an uninterrupted recording';
 $('player').classList.toggle('counting-in',!!leadIn);$('countIn').disabled=busy||recording||finishing||!!leadIn;$('countInBeats').disabled=$('countIn').disabled||!pulseOn('countIn');
 $('countIn').title=(pulseOn('countIn')?'Disable':'Enable')+' preparatory beats before Play and Record';
 $('addTrack').disabled=$('trackKind').disabled=!canAddTrack();
 $('rewind').disabled=hold||!available;$('speed').disabled=hold;$('transpose').setAttribute('aria-disabled',String(hold));$('loop').disabled=hold||!available;$('micDevice').disabled=hold;
 for(const id of ['loopStart','loopEnd','loopUnit'])$(id).disabled=hold||!available;
 readerControls();
 $('checkMicrophone').disabled=hold;document.querySelectorAll('#songList button').forEach(b=>b.disabled=locked());
 $('openTimingCheck').disabled=locked()||playing||!!waitingPlay||!!leadIn;
 const chartSeek=reader.open&&pitchView.available&&(lyricView==='pitch'||lyricView==='bass');
 $('harmonySing').disabled=!pitchView.available||busy||finishing||(!ready||loading)&&!chartSeek||recording&&!!pitchView.comp;
 $('pitchPart').disabled=locked();
 $('harmonyPhrase').disabled=locked()||(!ready||loading)&&!chartSeek;$('micDevice').disabled=hold||!!singInput;
 for(const id of ['all','reharm','noVocals','playReharm'])$(id).disabled=loading||!ready;
 $('metronome').disabled=loading||!(chartPulse?.times.length||clickTrack?.times.length)||clickTrack?.unavailable;$('metronome').setAttribute('aria-pressed',String(pulseOn('click')));$('clickLevel').disabled=loading||!available;
 $('liveClick').disabled=!!(playing||waitingPlay||locked());
 $('undoDelete').disabled=hold;$('recovery').hidden=!recorder?.recovery();
 for(const dir of ['undo','redo']){
  const button=$(dir+'Recording'),clip=recordingEdits[dir],verb=dir==='undo'?'Undo':'Redo';
  const name=clip&&lanes.find(l=>l.id===(clip.trackId||'legacy:'+clip.id))?.name;
  button.disabled=hold||!libraryReady||!clip;
  button.title=clip?verb+' '+(name||'recording')+' #'+clip.number:verb+' recording';
  button.dataset.help=button.title+' ('+(dir==='undo'?'Ctrl/Cmd+Z':'Ctrl/Cmd+Shift+Z')+'). Original WAVs are retained.';
 }
 for(const [id,row] of localRows){
  const target=id===targetId,rolling=recording&&target;
  row.classList.toggle('is-target',target);row.classList.toggle('is-recording',rolling);
  const rec=row.querySelector('.lane-record');rec.disabled=recDisabled||(recording&&!target);
  const name=row.querySelector('.track-name');name.disabled=hold;
  rec.title=rolling?(leadIn?'Cancel count-in':'Stop recording'):'Record '+name.value;rec.setAttribute('aria-label',rec.title);
  if(rec.dataset.rolling!==String(rolling)){rec.dataset.rolling=String(rolling);rec.innerHTML=`<i data-lucide="${rolling?'square':'circle'}"></i>`;}
  row.querySelector('.delete-track').disabled=hold;row.querySelector('.track-timing').disabled=row.querySelector('.clip-gain').disabled=hold||!lanes.find(l=>l.id===id)?.clips.length;row.querySelector('.solo').disabled=loading||!ready;
 }
 icons();
}
function clearLead(cancel=true){const lead=leadIn;leadIn=null;if(cancel)lead?.cue?.cancel();$('count').textContent='';}
function recordBuffered(){return !streamEntry||streamEntry.complete||streamEntry.available/streamEntry.rate>=(activeLoop()?.end??duration())+.5;}
function beforeEntry(){return leadIn&&(leadIn.media?phoneOutput.file===leadIn.media&&phoneOutput.audio.currentTime<leadIn.media.plan.duration:ctx.currentTime<leadIn.punchAt);}
function stop(){playToken++;if(waitingPlay){waitingPlay.abort();waitingPlay=null;status(libraryError,!!libraryError);}current=beforeEntry()?leadIn.target:position();clearLead();const wasPlaying=playing;playing=false;playLoop=false;phoneOutput?.stop();if(wasPlaying)mediaState('paused');stopPitch();deck?.stop();layerAudio?.stop();clickTrack?.stop();update();drawCursor();}
function syncStemMix(){
 const out=audibleStems();deck?.mix(out);
 document.querySelectorAll('.mixer-stem').forEach((row,i)=>{
  const m=mix[i];if(!m||row.dataset.stem!==m.id)return;
  syncMixRow(row,m,'stem:'+m.id,out[i].on);
 });
}
function volumes(){syncStemMix();persist();}
async function ensureAudio(resume=true){if(!ctx){ctx=new AudioContext({sampleRate:24000});master=MeleteFullPracticeListen.limiter(ctx);master.connect(ctx.destination);
 ctx.addEventListener('sinkchange',()=>recorder?.routes.changed());
 transportBus=ctx.createGain();transportBus.connect(master);deck=new MeleteFullPracticeAudio.Deck(ctx,transportBus);
 deck.onHorizon=when=>{const g=transportBus.gain,now=ctx.currentTime;g.cancelScheduledValues(now);g.setValueAtTime(1,now);if(Number.isFinite(when))g.setValueAtTime(0,Math.max(now,when));};
 deck.onStarve=t=>{if(!playing)return;const bypassLoop=!playLoop;stop();current=t;drawCursor();void play({bypassLoop});};
 deck.onStreamError=e=>{stop();setError(e);};
 clickTrack=new MeleteFullPracticeClick.Click(ctx,transportBus);cueGain=ctx.createGain();cueGain.connect(transportBus);layerAudio=new T.Mixer(ctx,transportBus,id=>recorder.wav(id),setError);}if(resume)await ctx.resume();}
async function prepareClick(){if(!clickTrack?.times.length)return;try{await clickTrack.prepare();clickTrack.unavailable=false;}catch(e){clickTrack.unavailable=true;$('clickQuality').textContent='Click unavailable';$('clickQuality').title=e.message;update();}}
async function prepareMix(loop,exclude=null,end=duration(),loopStart=0){
 const tuning=recordingTuning();
 await deck.prepare(rate(),shift()-deliveredShift,false,tuning?.correctionCents??0,tuning?.untilSeconds);await prepareClick();
 await layerAudio.prepare(audibleLanes(),{version:sourceVersion(),rate:rate(),shift:shift(),end,loop,loopStart,exclude});
}
function startMix(at,loop,from=current,clickAt=at,clickFrom=from,end=duration(),loopStart=0){
 current=from;started=at;playRate=rate();playEnd=end;playLoop=loop;playLoopStart=loopStart;
 deck.start(at,current,playEnd,audibleStems(),loop,loopStart,edgeSettings());clickTrack.mix(pulseOn('click'),clickLevel.value()/100);clickTrack.start(clickAt,clickFrom,playEnd,playRate,loop,loopStart);
 layerAudio.start(at,current,audibleLanes());playing=true;
 pitchView.begin(pitchView.comp?clickFrom:current);if(sampler.input)sampler.start(pitchTransport());
}
function entryTiming(target,countIn,lookahead){
 const plan=MeleteFullPracticeClick.countPlan(clickTrack.grid,target,rate(),countIn&&pulseOn('countIn')?beatCount.value():0);
 const leadAt=ctx.currentTime+lookahead,from=Math.max(0,plan.from);
 return {target,plan,leadAt,from,mixAt:leadAt+(from-plan.from)/rate(),punchAt:leadAt+plan.duration};
}
function startWithEntry(entry,loop,end,loopStart=0){
 const {target,plan,leadAt,from,mixAt,punchAt}=entry;
 // Only the first pass has prep beats. The regular click starts at the target;
 // the stems can already be playing when counting into an interior measure.
 startMix(mixAt,loop,from,punchAt,target,end,loopStart);
 if(!plan.beats.length)return;
 const lead={target,punchAt};leadIn=lead;cueGain.gain.value=2*clickLevel.value()/100;
 $('count').textContent='Count-in';
 lead.cue=new MeleteRecording.CountIn(ctx,cueGain,plan,b=>{if(leadIn===lead)$('count').textContent=b.label+' / '+plan.beats.length;},globalThis,leadAt);
 void lead.cue.done.then(ok=>{
  if(leadIn!==lead)return;
  if(!ok){if(recording)void finishRecord(false);else stop();return;}
  clearLead(false);if(recording)status('Recording '+activeLane().name);update();
 });
}
// Only deliberate transport starts request a count. Seeks and mix/speed edits resume directly.
async function play({bypassLoop=false,countIn=false,interactive=false,from=null}={}){
 stopChartScroll();
 openingCue.stop();
 if(Book.portable)return;
 stopLiveClick();
 if(!catalog){if(!booting){const resumed=ensureAudio();await Promise.all([resumed,boot()]).catch(setError);if(song&&!loading&&buffers.length)await play({bypassLoop,countIn,interactive,from});}return;}
 if(recording){await finishRecord(false);return;}if(playing||waitingPlay){stop();return;}if(busy||finishing)return;
 const seekIntent=playToken,coldNative=!!(deferredAudio&&phoneOutput&&!interactive&&(!prefs.sing||!pitchView.available));
 if(!coldNative&&(deferredAudio||loading&&audioDemand)){
  const token=revision;try{const audio=ensureAudio();phoneOutput?.arm(ctx);await Promise.all([audio,resumeAudioLoad()]);}
  catch(e){if(token===revision)setError(e);return;}if(token!==revision||!buffers.length)return;
 }
 if(loading)return;
 if(retryAudio){const token=revision,reload=retryAudio;try{await Promise.all([ensureAudio(),reload()]);}catch(e){if(token===revision)setError(e);return;}if(token!==revision||retryAudio)return;}
 if(!buffers.length&&!coldNative)return;
 if(seekIntent!==playToken)return;
 pitchView.cancelPreview();
 const token=revision,intent=++playToken,pending=waitingPlay=new AbortController();let ownsBusy=false;update();
 try{
  if(coldNative){
   const resume=ensureAudio();phoneOutput.arm(ctx);
   // A saved overdub must disqualify the stereo shortcut even on the first tap after reload.
   const [map,,empty]=await Promise.all([chartPulse?null:Promise.resolve(recordingPulse(song)).catch(()=>null),resume,restoreExistingTracks(token)]);pending.signal.throwIfAborted();
   if(!chartPulse&&map?.sourceVersion===recordingVersion())chartPulse=edit&&!edit.rendered?edit.projectMap(map):map;
   clickTrack.setMap(chartPulse,duration());
   if(!empty&&!libraryReady){await ensureTrackLibrary();pending.signal.throwIfAborted();}
   if(!empty&&!libraryReady)throw Object.assign(Error('Load the mix'),{code:'NEED_STEMS'});
  }
  // Loading the mixer restores its saved loop. An explicit seek still owns the start position.
  if(from!==null)current=Math.max(0,Math.min(from,duration()));
  const region=bypassLoop?null:activeLoop(),end=listeningEnd(region),start=region?.start??0;
  phoneOutput?.arm(ctx);
  if(phoneOutput&&(document.hidden||!interactive&&(!prefs.sing||!pitchView.available))){
   const transport={loop:!!region,start,end,speed:rate()},target=current>=end-.01?start:Math.max(start,current);
   const plan=countIn&&pulseOn('countIn')?MeleteFullPracticeClick.countPlan(clickTrack.grid,target,rate(),beatCount.value()):null;
   status('Buffering audio…');
   // No scheduling or wall-clock transport while buffering. The OS owns even the count-in.
   let file;
   while(!pending.signal.aborted){
    const p=listenSnapshot(transport);
    file=await phoneOutput.buffered(p,target,plan,clickLevel.value()/100,pending.signal,()=>!document.hidden);
    if(listenSnapshot(transport)?.key!==p.key||pending.signal.aborted){
     if(file.intro&&!file.nativeStream)URL.revokeObjectURL(file.url);pending.signal.throwIfAborted();continue;}
    break;
   }
   pending.signal.throwIfAborted();
   current=target;playEnd=end;playLoop=!!region;playLoopStart=start;playRate=rate();started=ctx.currentTime;playing=true;
   if(file.intro)leadIn={media:file,target};
   const ok=await phoneOutput.playFile(file,playLoop,file.intro?file.from:target);
   if(!ok||intent!==playToken||token!==revision)return;
   waitingPlay=null;pendingLyric=null;mediaState('playing');status(libraryError,!!libraryError);return;
  }
  await ensureAudio();
  if(countIn&&pulseOn('countIn'))await Book.feature('count');
  const need=Math.min(duration(),Math.min(end,(current>=end-.01?start:current)+1.25)+.5);
  if(streamEntry&&!streamEntry.complete&&streamEntry.available/streamEntry.rate<need){
   status('Buffering audio…');await streamEntry.wait(need,pending.signal);
  }
  if(pending.signal.aborted||token!==revision||intent!==playToken)return;
  waitingPlay=null;ownsBusy=busy=true;update();await prepareMix(!!region,null,end,start);if(token!==revision||intent!==playToken)return;
  if(current>=end-.01)current=start;
  startWithEntry(entryTiming(current,countIn,.15),!!region,end,start);mediaState('playing');status(libraryError,!!libraryError);
  if(phoneOutput&&document.hidden){queueMicrotask(bufferLiveAtLock);return;}
  // Listening must not wait for a microphone permission prompt or a missing input.
  if(!document.hidden&&prefs.sing&&pitchView.available)void preparePitch().then(()=>{
   if(intent===playToken&&playing&&prefs.sing&&sampler.input)sampler.start(pitchTransport());
  }).catch(()=>{}); // preparePitch reports the input error, without stopping playback.
 }catch(e){if(token===revision&&intent===playToken){
  stop();
  if(e.code==='STREAM_STEMS')return play({bypassLoop,countIn,interactive:true,from});
  if(e.code==='RETRY_LISTEN')return play({bypassLoop,countIn,interactive:!document.hidden,from});
  if(e.code==='NEED_STEMS'&&coldNative){const retryIntent=playToken;await resumeAudioLoad();if(token===revision&&buffers.length&&retryIntent===playToken)return play({bypassLoop,countIn,interactive,from});}
  else if(e.name!=='AbortError')status(e.message+(retryAudio?' Press Play to retry.':''),true);
 }}finally{if(waitingPlay===pending)waitingPlay=null;if(token===revision){if(ownsBusy)busy=false;update();}}
}
function parkCursor(t){current=Math.max(0,Math.min(t,duration()));playEnd=duration();drawCursor();pitchView.move(current,false,true);}
function seek(t,{startPlayback=playing||!!waitingPlay,bypassLoop=false}={}){
 if(recording||busy||finishing||loading&&!(startPlayback&&audioDemand))return;
 stop();parkCursor(t);if(startPlayback)void play({bypassLoop,from:current});
}
function rewindSong(){
 if(!song||song.pitchCue||locked())return;
 stopChartScroll();
 pendingReaderSteps.length=0;pendingLyric=null;
 // Replace any deferred chart seek too, so loading the stems cannot restore the old measure.
 if(loading||deferredAudio&&!playing&&!waitingPlay)lyricJump(playToScore(0),revision);
 else seek(0,{bypassLoop:activeLoop()?.start>0});
 const pages=readingFollow()?.pages;
 if(pages?.count>1)pages.turn(0);
 else readingPane()?.scrollTo({top:0,behavior:'instant'});
}
function playFromCue(seconds){
 if(locked()||loading&&!audioDemand||!duration())return;
 pendingLyric=null;pendingReaderSteps.length=0;
 const cue=MeleteFullPracticeRange.cueClock(seconds,edit);
 if(cue.original){
  void ensureAudio().catch(setError);phoneOutput?.arm(ctx);
  void choose(song.id,{bandEdit:false,transition:{at:seconds,rangeCue:true}});return;
 }
 const region=activeLoop(),inside=region&&cue.seconds>=region.start&&cue.seconds<region.end;
 // Audition outside the practice loop without changing either saved endpoint.
 seek(Math.max(inside?region.start:0,cue.seconds-1.25),{startPlayback:true,bypassLoop:!inside});
}
function seekBeats(amount){
 if(locked())return;
 if(deferredAudio&&chartPulse){
  const end=duration(),grid=MeleteFullPracticeClick.pulseGrid(chartPulse,end);
  lyricJump(playToScore(MeleteFullPracticeClick.stepBeats(grid,position(),amount,end)),revision);return;
 }
 if(reader.open&&(deferredAudio||loading)){
  pendingReaderSteps.push(amount);if(deferredAudio)void resumeAudioLoad();return;
 }
 applyBeatSteps([amount]);
}
function applyBeatSteps(steps){
 const end=duration(),grid=clickTrack?.grid;
 if(!steps.length||locked()||loading||!end||!grid)return;
 seek(steps.reduce((at,n)=>MeleteFullPracticeClick.stepBeats(grid,at,n,end),position()));
}
function showSoloRange(){rangeControl.show(song.url,shift(),rangeCueBook[sheetKey(song)]??rangeCueBook[song.url],song.tracks.find(t=>t.id==='vocals'));}
let rangeAssets=null,rangeCues=null;
function requestRangeArt(){
 if(!song||reader.open||!$('soloRange').getClientRects().length)return;
 const refresh=()=>{if(song&&!song.pitchCue)showSoloRange();};
 rangeCues??=readBook('full-practice-range-cues.json',6000).then(r=>{
  rangeCueBook=r.version===1?r.recordings||{}:{};refresh();
 }).catch(()=>{rangeCues=null;});
 rangeAssets??=Book.afterPaint().then(async()=>{
  if(reader.open){rangeAssets=null;return;}
  await Book.feature('range');rangeControl.refreshArt();
 }).catch(()=>{rangeAssets=null;});
}
new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))requestRangeArt();}).observe($('soloRange'));
function restoreControls(){speed.setValue(config().rate??song.bandPitch?.tempo??1,false);transpose.setValue(C.recordingShift(visitPitch,song));beatCount.setValue(config().countInBeats??defaultCount(),false);showSoloRange();}
function changed(e){if(recording||busy||finishing||!song){if(song)restoreControls();return;}const resume=playing||!!waitingPlay;stop();const cfg=config();
 if(e?.target.id==='transpose')clearLinkedBandKey();
 if(e?.target.id==='transpose'){
  // A leaf reset restores the concert key alone, even when ordinary transposition follows the capo.
  if(resetApplying&&transposeKey){
   const d=pitchDisplay(transposeKey,false,C.recordingShift(visitPitch,song));
   if(d.keepShapes)setVisitCapo(d.fret,true,transpose.value());
  }
  visitPitch=C.setSongShift(visitPitch,song,transpose.value());
 }else{prefs.songs[song.id]={...cfg,rate:speed.value()};persist();}
 if(e?.target.id==='transpose')showSoloRange();
 if(e?.target.id==='transpose'&&selectedKeyPath!==MeleteFullPracticeAudio.keyAudioPath(song,shift())){
  void choose(song.id,{transition:{at:waveTime(current),resume,target:targetId}});return;
 }
 transposeLyrics();pitchView.settings(prefs.scale,prefs.stretch,shift());if(resume)void play();}
$('speed').oninput=changed;$('transpose').oninput=changed;
for(const id of ['scale','stretch'])$(id).oninput=()=>{prefs[id]=axes[id].value();persist();draw();pitchView.settings(prefs.scale,prefs.stretch,shift());};
function waveBed(canvas){const bed=document.createElement('div');bed.className='wave-bed';bed.append(canvas);return bed;}
function sizeWave(row,canvas){row.style.minWidth=`${Math.max(100,prefs.stretch)}%`;canvas.style.height=`${40*prefs.scale/100}px`;}
function drawCursor(){
 const d=waveDuration(),heard=playing&&ctx?P.outputTime(ctx):null,t=presentationPosition();
 if(dial?.enabled){
  if(playing)dial.playback(heard!==null&&!phoneOutput?.file&&heard<started?current+(heard-started)*playRate:t,playRate);
  else dial.stopped();
 }
 const nativeBeat=phoneOutput?.file&&!beforeEntry()&&pulseOn('click')&&clickTrack.times.some((s,i)=>clickTrack.grid.accents[i]&&s<=t&&t-s<.14*playRate);
 $('metronome').toggleAttribute('data-downbeat',!!nativeBeat||heard!==null&&ctx.state==='running'&&clickTrack.downbeatLit(heard));
 $('mixer').style.setProperty('--cursor',`${d?waveTime(t)/d*100:0}%`);highlightLyrics(t);pitchView.move(t,playing);
}
function drawLane(l,live=false){
 const row=localRows.get(l.id);if(!row)return;
 const canvas=row.querySelector('canvas'),c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 if(!live)sizeWave(row,canvas);
 c.clearRect(0,0,w,h);c.fillStyle=getComputedStyle(row).getPropertyValue('--lane').trim()||'#4c897d';
 let spans=row.spans||[];const writer=recording&&l.id===targetId&&recorder.owned?.writer;
 if(writer){const clip={...writer.record,frames:writer.frames,envelope:writer.envelope};spans=T.punch(spans,clip,duration(),l.latencyOverrideMs);}
 T.wave(c,edit?edit.laneSpans(spans):spans,waveDuration(),w,h);
}
function draw(){
 renderRuler();
 document.querySelectorAll('.mixer-stem').forEach((row,i)=>{
  const canvas=row.querySelector('canvas'),c=canvas.getContext('2d'),w=canvas.width,h=canvas.height,data=fullPeaks?.[i]||peaks[i];sizeWave(row,canvas);
  const guide=row.classList.contains('arrangement-stem');c.clearRect(0,0,w,h);
  const cuts=edit?.cuts||[],ink=guide?'#69a587':'#7795ad';
  c.fillStyle='rgba(120,120,120,.16)';for(const [a,z] of cuts)c.fillRect(a/edit.full*w,0,(z-a)/edit.full*w,h);
  c.fillStyle=ink;
  if(data)for(let x=0;x<w;x++){const t=(x+.5)/w*waveDuration(),cut=cuts.some(([a,z])=>t>=a&&t<z);
   // Baked arrangements can mute or replace music in kept bars; only omitted bars use studio peaks.
   const rendered=edit?.rendered&&!cut&&peaks[i],p=rendered?rendered[Math.min(rendered.length-1,Math.floor(edit.toPlay(t)/edit.seconds*rendered.length))]:data[x];
   if(cuts.length)c.fillStyle=cut?'#777':ink;
   if(p||!guide)c.fillRect(x,h/2-p*h/2,1,Math.max(1,p*h));}
 });
 lanes.forEach(l=>drawLane(l));drawCursor();
}
const rehearsalNames={
 'the-circle':'Circle','autumn':'Autumn','the-seed':'Seed','hymn-to-breaking-strain':'Strain','bold-orion':'Orion','who-by-fire':'Fire',
 'no-one-survives':'Survives','auld-lang-syne':'Auld','songs-stay-sung':'Stay','ballad-of-smallpox-gone':'Smallpox',
 'here-comes-the-sun':'Sun','a-toast-for-unknown-heroes':'Heroes','brighter-than-today':'Brighter','old-devil-time':'Devil','losing-it':'Losing',
 'timber-hearth':'Hearth'
};
// These follow a song in the live program; they are not playable catalog entries.
const stageBreaks=Program.breaks;
function programCue(kind,title,meta){
 const cue=document.createElement(meta?'button':'span'),icon=document.createElement('i'),label=document.createElement('span');
 cue.className='program-cue';cue.dataset.kind=kind;cue.title=kind;
 if(meta){
  cue.type='button';cue.dataset.id=meta.id;cue.onclick=()=>selectProgram(meta.id);
  cue.title=title+' · '+Program.duration(meta);
 }
 icon.dataset.lucide={Spoken:'book-open',Silence:'pause','Next song':'arrow-right'}[kind];icon.setAttribute('aria-hidden','true');
 label.className='sr-only';label.textContent=kind+': ';cue.append(icon,label,document.createTextNode(title));return cue;
}
// A third field proposes a reserve song after that cue; it does not schedule it.
function proposedSlot(item){
 if(item.season!=='Reserve')return null;
 for(const [i,scheduled] of catalog.songs.entries()){
  const cue=stageBreaks[scheduled.id]?.find(row=>row[2]===item.id);
  if(!cue)continue;
  const next=catalog.songs[i+1];
  return {season:scheduled.season,after:cue[1],before:next&&next.season!=='Reserve'?next.title:null};
 }
 return null;
}
function showRunningOrder(item,next,slot){
 const strip=$('readerRunningOrder');
 strip.replaceChildren();strip.hidden=item.season==='Reserve'&&!slot;if(strip.hidden)return;
 if(slot){
  const label=document.createElement('strong');label.textContent='If accepted:';
  strip.append(label,document.createTextNode(slot.season+', after '+slot.after+(slot.before?', before '+slot.before:'')));return;
 }
 const breaks=stageBreaks[item.id]||[];
 const label=document.createElement('strong');label.textContent=breaks.length?'After this song:':next?'Next song:':'End of program';
 strip.append(label,...breaks.map(([k,t])=>programCue(k,t)));
 if(next)strip.append(breaks.length?programCue('Next song',next.title):document.createTextNode(next.title));
}
function songListTitle({id,title}){
 const name=document.createElement('span');name.className='song-name';
 const cue=rehearsalNames[id],at=cue?title.indexOf(cue):-1;
 if(at<0){name.textContent=title;return name;}
 const strong=document.createElement('strong');strong.textContent=cue;
 name.append(title.slice(0,at),strong,title.slice(at+cue.length));return name;
}
const programDialog=$('programDialog'),programList=$('programList');
function placeSongPulse(){
 const toggle=$('visualPulse'),bpm=$('liveBpm');
 let before;
 if(reader.open)before=Book.portable?$('readerFooter').querySelector('.reader-scrub'):$('readerSeek');
 else if(song?.pitchCue||Book.portable)before=$('openChartReader');
 else before=$('pocketNav').offsetWidth?$('time').parentElement:$('liveClick');
 if(stageOpen()){
  if(toggle.parentNode!==pulsePair)pulsePair.append(toggle,bpm);
  pulsePair.hidden=toggle.hidden;
  if(pulsePair.nextElementSibling!==before)before.before(pulsePair);
 }else{
  if(bpmHome.nextSibling!==bpm)bpmHome.after(bpm);
  if(toggle.nextElementSibling!==before)before.before(toggle);
  pulsePair.remove();
 }
}
function dockProgram(){
 if($('pocketNav').offsetWidth){
  if(programList.parentNode!==programDialog)programDialog.append(programList);
 }else if(programList.parentNode===programDialog)$('pocketNav').after(programList);
 placeSongArrows();placeSongPulse();placeSingerReading();
}
function closeProgram(){
 if(programDialog.open)programDialog.close();
 dockProgram();
 $('pickSong').setAttribute('aria-expanded','false');
 if($('pickSong').offsetWidth)$('pickSong').focus({preventScroll:true});
 else programList.querySelector('.selected')?.focus({preventScroll:true});
}
$('pickSong').onclick=()=>{
 if(!catalog||programDialog.open)return;
 dockProgram();programDialog.showModal();
 $('pickSong').setAttribute('aria-expanded','true');
 const active=programList.querySelector('.selected:not(:disabled)')||$('closeProgram');
 active.focus({preventScroll:true});active.scrollIntoView({block:'nearest'});
};
$('closeProgram').onclick=closeProgram;
programDialog.oncancel=e=>{e.preventDefault();closeProgram();};
programDialog.onclick=e=>{if(e.target===programDialog)closeProgram();};
dockProgram();
new ResizeObserver(()=>{
 if(programDialog.open&&!$('pocketNav').offsetWidth)closeProgram();
 else if(!programDialog.open)dockProgram();
}).observe($('pocketNav'));
const panelButtons=[...document.querySelectorAll('button[data-panel]')];
function showPanelState(){
 for(const b of panelButtons){
  const key=b.dataset.panel,on=prefs.pocketPanels?.[key]===true;
  document.body.toggleAttribute('data-open-'+key,on);b.setAttribute('aria-expanded',String(on));
 }
}
for(const b of panelButtons)b.onclick=()=>{
 const key=b.dataset.panel;
 prefs.pocketPanels={...prefs.pocketPanels,[key]:b.getAttribute('aria-expanded')!=='true'};
 showPanelState();persist();
 if(key==='mix'&&prefs.pocketPanels.mix){void resumeAudioLoad();draw();}
};
$('loadStems').onclick=()=>void resumeAudioLoad();
showPanelState();
function renderSongs(){
 let group,lastSeason;$('songList').replaceChildren();
 if(song){
  $('pocketTitle').replaceChildren(songListTitle(song));
  $('phoneSongTitle').textContent=rehearsalNames[song.id]||song.title;
  $('pickSong').setAttribute('aria-label','Open setlist: '+song.title);
 }
 const show=prefs.showRuntimes!==false,timing=Program.timing(catalog);
 const toggle=$('showRuntimes');toggle.disabled=false;setPressed('showRuntimes',show);
 toggle.title=show?'Hide program runtimes':'Show program runtimes';toggle.setAttribute('aria-label',toggle.title);
 $('programTotals').hidden=!show;
 $('programMusic').textContent=Program.clock(timing.music);
 $('programTimed').textContent='≈'+Program.clock(timing.total);
 $('programTotals').title='Full selected references, scripted speeches at '+Program.wpm+' words per minute, and silence. Excludes untimed items, applause and changeovers.';
 const pending=[[timing.unknownSpeeches,'speech','speeches'],[timing.unknownSongs,'song','songs']].filter(([n])=>n);
 $('programUnknown').textContent=pending.length?'+ '+pending.map(([n,one,many])=>n+' untimed '+(n===1?one:many)).join(', '):'';
 function stamp(text,hint){
  const el=document.createElement('span');el.className='program-duration';el.textContent=text;el.title=hint;return el;
 }
 for(const [i,item] of catalog.songs.entries()){
  const season=item.season||'Other';
  if(lastSeason!==season){
   group=document.createElement('section');const h=document.createElement('h2');group.className='season-group';
   group.dataset.season=season.toLowerCase();group.setAttribute('aria-label',season);h.className='season-heading';
   h.textContent=season;group.append(h);$('songList').append(group);lastSeason=season;
  }
  const b=document.createElement('button');b.className='song-choice';b.dataset.id=item.id;b.dataset.season=season.toLowerCase();
  b.toggleAttribute('data-pitch-cue',!!item.pitchCue);
  b.classList.toggle('selected',item.id===song?.id);b.classList.toggle('pending',!item.pitchCue&&!item.hasTracks&&!item.tracks.length);
  b.setAttribute('aria-pressed',String(item.id===song?.id));b.setAttribute('aria-label',`${item.title} (${season})`);
  const name=songListTitle(item),slot=proposedSlot(item);
  if(slot){
   const note=document.createElement('small');note.className='reserve-slot';note.id='reserve-slot-'+item.id;
   note.textContent='If accepted: after '+slot.after;name.append(note);b.setAttribute('aria-describedby',note.id);
  }
  b.append(name);
  if(show){const value=Program.clock(timing.songs.get(item.id));b.append(stamp(value,'Full reference recording'));
   b.setAttribute('aria-label',item.title+' ('+season+'), reference '+value);}
  b.onclick=()=>{if(programDialog.open){closeProgram();if(item.id===song?.id)return;}void choose(item.id);};group.append(b);
  for(const [kind,title,meta] of stageBreaks[item.id]||[]){
   const cue=programCue(kind,title,meta),d=Program.cueSeconds(meta);
   if(show)cue.append(stamp((meta?.words?'≈':'')+Program.clock(d),meta?.words?meta.words+' spoken words at '+Program.wpm+' words per minute':d==null?'Script incomplete or not provided':'Scripted silence'));
   group.append(cue);
  }
  if(item.id===song?.id){
   const next=catalog.songs[i+1];showRunningOrder(item,next?.season==='Reserve'?null:next,slot);
  }
 }
}
bindToggle('showRuntimes',show=>{prefs.showRuntimes=show;persist();renderSongs();icons();});
function rehearsalSource(base){
 const alts=catalog.references?.[base.id]?.alternatives||{},canonical=Program.rehearsalRecording(catalog,base.id);
 const pair=editBook[base.id+'/playlist'];
 // A rendered ending is another form of the same performance, not a second artist.
 const rendered=pair?.rendered===canonical&&base.tracks[0]?.playback?.sha256===pair.vocal&&
  alts[canonical]?.tracks[0]?.playback?.sha256===pair.editedVocal;
 return {alts,canonical,key:rendered?'playlist':canonical};
}
function selectRecording(base,linkedEdit,bandEdit){
 const {alts,canonical,key}=rehearsalSource(base);formKey=key;
 const row=editBook[base.id+'/'+formKey],src=alts[formKey]||base;
 const valid=row&&src.tracks[0]?.playback?.sha256===row.vocal&&(!row.rendered||alts[row.rendered]?.tracks[0]?.playback?.sha256===row.editedVocal);
 form=valid?new MeleteConcertEdits.Edit(row):null;
 const url=new URL(location.href);
 const legacyRef=url.searchParams.get('ref');
 if(legacyRef&&legacyRef!==canonical&&legacyRef!==formKey)linkedEdit=null;
 // Uncut is a listening link, not the band's default on the next visit.
 const stageEdit=fullscreenOmit.has('concertEdit')&&(stageOpen()||url.searchParams.get('reader')==='1');
 const enabled=stageEdit||(bandEdit??(linkedEdit!=='0'));
 edit=enabled?form:null;fullPeaks=null;
 const ref=form?.rendered?(edit?form.rendered:formKey):canonical;
 const alt=Object.hasOwn(alts,ref)?alts[ref]:null;
 const selected=alt?{id:base.id,title:base.title,season:base.season,soloistKey:base.soloistKey,...alt,referenceId:ref}:{...base};
 // The edit can share a source video but still needs an independent trim setting.
 if(alt&&alt.url===base.url)selected.preferenceKey=base.id+'/'+ref;
 const pitchId=sheetKey(selected),bandPitch=catalog.bandPitchDefaults?.[pitchId];
 if(bandPitch&&bandPitch.native===catalog.recordingKeys?.[pitchId])selected.bandPitch=bandPitch;
 url.hash=base.id;
 if(form&&!edit)url.searchParams.set('edit','0');else url.searchParams.delete('edit');
 url.searchParams.delete('ref');
 Book.writeHistory('replaceState',history.state,'',url);
 return selected;
}
let tabPart=null,bassPart=null,staffPart=null,clapPart=null;
function showClaps(){
 const body=$('clapsBody'),id=sheetKey(song);
 if(body.dataset.for===id)return;
 const title=document.createElement('strong');title.textContent='Bridge handclaps';
 const header=document.createElement('header'),file=document.createElement('a');
 file.href=Book.url(clapPart.download);file.download='handclaps.musicxml';file.title='Download handclaps for MuseScore';file.setAttribute('aria-label',file.title);
 const icon=document.createElement('i');icon.dataset.lucide='download';file.append(icon);
 header.append(title,file);
 const jumps=document.createElement('nav');jumps.setAttribute('aria-label','Jump to sung bridge line');
 for(const {label,time,measure} of clapPart.jumps){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.title='Jump to measure '+measure;
  b.onclick=()=>lyricJump(time,revision);jumps.append(b);
 }
 body.replaceChildren(header,jumps);
 for(const row of clapPart.rows){
  const figure=document.createElement('figure'),caption=document.createElement('figcaption'),img=document.createElement('img');
  caption.textContent=row.title;img.src=Book.url(row.src);img.alt=row.alt;figure.append(caption,img);body.append(figure);
 }
 body.dataset.for=id;icons();
}
$('bassBody').append($('harmonyPractice'));
const tabBody=$('tabBody'),tabSize=readerNumber('tabSize',{values:Array.from({length:23},(_,i)=>10+i),
 defaultValue:15,clickStep:1,pixelsPerStep:6,format:v=>v+' px',aria:v=>v+' pixels'},null,fitTab);
function fitTab(){if(lyricView==='tabs'&&tabPart)MeleteFullPracticeTab.fit(tabBody,tabSize.value());}
new ResizeObserver(fitTab).observe(tabBody);
async function drawTab(){
 if(!tabPart)return;
 const token=revision;try{await Book.feature('guitar');}catch(e){if(token===revision)setError(e);return;}
 if(token!==revision||lyricView!=='tabs')return;
 const fingers=layoutValue('tabFingers')!==false;
 setPressed('tabFingers',fingers);
 $('tabFingers').hidden=tabPart.hasFingers===false;
 // This tab is an authored fingering, not a chord sheet that can be revoiced for another capo.
 const d=writtenTabPitch();
 $('tabTuning').textContent=d.label;
 MeleteFullPracticeTab.render(tabBody,tabPart,fingers&&tabPart.hasFingers!==false,name=>C.transposeChord(name,d.shift,tabPart.key),tabSize.value(),d.fret);
}
bindToggle('tabFingers',on=>{
 if(!tabPart)return;saveLayout('tabFingers',on);drawTab();
});
function placePitch(mode){
 const ref=mode==='reference',bass=mode==='bass',pick=$('pitchPart');
 $('bassState').before(pick);pick.hidden=!hasHarmony(song)||!referencePitch(song);pick.value=ref?'reference':'harmony';
 $('harmonyHeading').classList.toggle('sr-only',!pick.hidden);
 $('bassState').textContent=bass?'Loading bass part…':ref?'Loading vocal pitch…':mode==='harmony'?'Loading harmony…':'';
 $('bassBody').setAttribute('aria-label',bass?'Bass vocal and concert-pitch strings chords':'Vocal pitch');
 $('harmonyViewport').setAttribute('aria-label',ref?'Vocal pitch against the selected key':'Harmony pitchbar; numbered recording measures');
 $('harmonyPhrase').setAttribute('aria-label',ref?'Jump to vocal entry':'Jump to harmony phrase');
 $('harmonyHeading').textContent=bass?(bassPart.heading||'Choir bass'):ref?'Vocal pitch':'Your part';
 $('harmonyStats').setAttribute('aria-label',ref?'Whole-song scale intonation':'Current pass intonation');
 for(const [id,help] of [['harmonyStats','Each row uses its own voiced time. Mean and median are absolute distances to the nearest scale note, not to the melody. Borrowed notes, bends and vibrato count. The matched difference compares only where both have pitch.'],['harmonySing','Overdub your pitch as you play. Only the passage you sing through is replaced, including breaths. Saved on this device; no audio is recorded by Sing.'],['clearHarmony','Erase your saved pitch contour for this recording. Audio tracks stay untouched.']]){
  const el=$(id);el.dataset.standardHelp??=el.dataset.help;el.dataset.help=ref?help:el.dataset.standardHelp;
 }
}
function showParts(){
 const box=$('songParts'),parts=catalog.parts?.[song.id]||[];
 const ref=song.referenceId||'playlist';
 clapPart=parts.find(p=>p.kind==='clap-chart'&&p.ref===ref)||null;
 staffPart=parts.find(p=>p.kind==='staff-score'&&Object.hasOwn(p.offset,ref))||null;
 const cue=staffPart&&parts.find(p=>p.kind==='rehearsal-cue'&&p.ref===ref&&p.view===staffPart.view),aside=$('songRehearsalCue');aside.replaceChildren();
 if(cue){
  const note=document.createElement('span');note.textContent=cue.text;aside.append(note);
  for(const point of cue.points){
   const link=document.createElement('button');link.type='button';link.textContent=point.label;
   const cut=edit&&!edit.contains(point.time);
   if(cut)link.title='Switch to the full recording at '+point.label;
   link.onclick=()=>cut?setConcertEdit(false,point.time):lyricJump(point.time,revision);
   aside.append(link);
  }
 }
 tabPart=parts.find(p=>p.kind==='guitar-tab'&&p.sections?.some(s=>s.bars?.length))||null;
 bassPart=parts.find(p=>p.kind==='vocal-pitchbar'&&p.view==='bass'&&p.ref===(song.referenceId||'playlist'))||null;
 $('harmonyScore').setAttribute('aria-label',bassPart?'Written bass notes and concert-pitch strings chords':'User-supplied harmony notes');
 $('tabBody').replaceChildren();$('tabBody').scrollTop=0;
 const pdf=$('tabPdf');pdf.hidden=!tabPart?.href;pdf.removeAttribute('href');if(tabPart?.href)pdf.href=Book.url(tabPart.href);if(Book.portable)pdf.download='bold-orion-tabs.pdf';
 box.replaceChildren();
 for(const part of parts){
  if(part.kind==='vocal-pitchbar')continue;
  if(part.kind==='guitar-tab'||!part.href)continue;
  const link=document.createElement('a'),icon=document.createElement('i');
  link.href=part.href;link.target='_blank';link.rel='noopener';icon.dataset.lucide='file-text';
  link.append(icon,document.createTextNode(part.label));box.append(link);
 }
 box.hidden=!box.childElementCount;
}
function showSongbook(id,title){
 const directory=catalog.songbook,page=directory?.pages?.[id],other=directory?.otherSources?.[id];
 const history=$('performanceHistory'),items=directory?.performances?.[id]||[];
 history.replaceChildren();history.hidden=!items.length;
 if(items.length){
  const link=item=>{
   const a=document.createElement('a'),credit=item.credit||'Soloist uncredited';
   a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';
   a.textContent=(item.canonical?'Canonical: ':'')+item.year+' · '+credit;
   a.title=(item.canonical?'Canonical rehearsal reference: ':'')+item.event+' Solstice '+item.year+': '+title+' · '+credit+(item.unindexed?' (full concert; song not indexed)':'');
   a.setAttribute('aria-label',a.title);return a;
  };
  history.append(link(items[0]));
  if(items.length>1){
   const more=document.createElement('details'),label=document.createElement('summary'),list=document.createElement('ul');
   label.textContent='Earlier ('+(items.length-1)+')';label.setAttribute('aria-label','Earlier Solstice performances of '+title);
   for(const item of items.slice(1)){const li=document.createElement('li');li.append(link(item));
    if(item.event!=='Bay Area'){const place=document.createElement('small');place.textContent=item.event;li.append(place);}
    list.append(li);}
   more.append(label,list);more.onkeydown=e=>{if(e.key==='Escape'&&more.open){e.stopPropagation();more.open=false;label.focus();}};
   history.append(more);
  }
 }
 const book=$('songbook'),fallback=$('songReference');
 book.hidden=!directory;
 if(directory){
  book.href=page||directory.index;
  book.querySelector('span').textContent=page?'Solstice songbook':'Solstice index';
  book.setAttribute('aria-label',page?'Secular Solstice songbook: '+title:'Secular Solstice song index');
 }else book.removeAttribute('href');
 fallback.hidden=!other;fallback.textContent=other?.label||'';
 if(other){fallback.href=other.url;fallback.setAttribute('aria-label',other.label+': '+title);}
 else {fallback.removeAttribute('href');fallback.removeAttribute('aria-label');}
}
function renderStemRows(mixerTracks){
 $('stems').replaceChildren();
 mixerTracks.forEach((t,i)=>{
  const row=document.createElement('div');row.className='mixer-stem '+(t.audioUrl?'arrangement-stem':'full-stem');row.dataset.stem=t.id;
  row.classList.toggle('reference-band',!MeleteFullPracticeAudio.isVocal(t.id));
  row.setAttribute('role','group');row.setAttribute('aria-label',t.label+' stem');
  const controls=document.createElement('div');controls.className='track-controls';
  const label=document.createElement('span');label.className='stem-name';label.textContent=t.label;
  if(t.description)label.title=t.description;
  const mute=mixButton('mute',t.label,()=>{mix[i].on=!mix[i].on;volumes();});
  const solo=mixButton('solo',t.label,()=>soloStem(i));
  const level=document.createElement('button');level.className='track-level';level.setAttribute('aria-label',t.label+' volume');
  const number=practiceNumber(level,{values:Array.from({length:41},(_,i)=>i*5),defaultValue:100,clickStep:10,pixelsPerStep:5,format:v=>`${v}%`,aria:v=>`${v}%`,onHold:()=>{soloStem(i);}});
  number.setValue(mix[i].level*100,false);level.oninput=()=>{mix[i].level=number.value()/100;volumes();};
  const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=50;canvas.tabIndex=0;canvas.setAttribute('role','slider');canvas.setAttribute('aria-label',t.label+' position');canvas.setAttribute('aria-valuemin','0');canvas.setAttribute('aria-valuemax',String(waveDuration()));
  canvas.onclick=e=>{const b=canvas.getBoundingClientRect();seek(playTime((e.clientX-b.left)/b.width*waveDuration()));};
  controls.append(label,mute,solo,level);row.append(controls,waveBed(canvas));$('stems').append(row);
 });
 syncStemMix();
}
async function choose(id,{transition=null,bandEdit,freshVisit=false,linkedEdit=id===song?.id&&form&&!edit?'0':null}={}){
 stopChartScroll();
 if(locked())return;
 const ticket=++selectionTicket,stub=catalog.songs.find(s=>s.id===id);
 void openingCue.select(null);
 ++recordRequest;
 if(stub?.page){
  if(playing||waitingPlay)stop();
  try{
   if(!pages.has(id)&&!readerIndex.inlinePages?.[stub.page])status('Opening '+stub.title+'…');
   const p=await pageFor(id);if(ticket!==selectionTicket||locked())return;
   Object.assign(stub,p.song);Object.assign(editBook,p.edits);(catalog.parts??={})[id]=p.parts;
   if(Object.keys(p.refs).length)(catalog.references??={})[id]=p.refs;
   Object.assign(catalog.vocalParts??={},p.vocalParts);
  }catch(e){if(ticket===selectionTicket){status('Could not load '+stub.title+'. Select the song to retry.',true);$('play').disabled=false;}return;}
 }
 clearSpeech();stopLiveClick();
 clearResetNotice();
 deferredAudio=audioDemand=libraryLoad=null;retryAudio=null;$('loadStems').hidden=true;++loadEpoch;
 const token=++revision;streamUnlisten?.();streamUnlisten=null;streamEntry=null;abort?.abort();const controller=abort=new AbortController();
 stop();phoneOutput?.invalidate();micCheck.close();current=0;playEnd=0;lanes=[];localRows.clear();targetId=null;
 if(!transition||id!==song?.id)soloIds.clear();
 libraryReady=false;libraryError='';recordingEdits={};clearTimeout(undoTimer);$('undoDelete').hidden=true;
 buffers=[];peaks=[];previewDuration=0;$('mixer').classList.remove('streaming');deck?.clear();layerAudio?.clear();clickTrack?.setMap(null,0);$('clickQuality').textContent='';
 const base=stub||catalog.songs[0];
 if(freshVisit||base.id!==song?.id)visitPitch={};
 const selected=song=selectRecording(base,linkedEdit,bandEdit);
 selectLiveTempo();
 const cachedReader=!Book.portable&&!navigator.onLine&&!!navigator.serviceWorker?.controller;
 const practiceMix=!Book.portable&&!cachedReader&&selected.reharmPractice;
 const downloads=$('reharmDownloads');downloads.replaceChildren();
 $('playReharm').hidden=downloads.hidden=!practiceMix;
 if(practiceMix)for(const d of practiceMix.downloads){
  const link=document.createElement('a'),icon=document.createElement('i');icon.dataset.lucide='download';
  link.href=d.href+'?v='+d.sha256.slice(0,16);link.download='Old Devil Time - Pete and guitar in '+d.key+'.mp3';
  link.title='Download Pete + guitar in '+d.key+' (through m'+practiceMix.finalBar+')';link.setAttribute('aria-label',link.title);
  link.append(icon,d.key);downloads.append(link);
 }
 document.body.toggleAttribute('data-cached-reader',cachedReader);
 transposeKey=catalog.recordingKeys?.[sheetKey(selected)]??null;
 transpose.refreshLabels();transpose.syncAccessibility();
 bandClock=null;clearBandCue();
 if(band?.session.role==='lead')void leaderHere(true).catch(e=>band.label(e.message));
 const credit=catalog.soloists?.[song.id],byline=$('songSoloist');
 byline.textContent=credit?.names.length
  ? (credit.names.length===1?'Soloist: ':'Soloists: ')+credit.names.join(' and ')+(credit.tentative?' (tentative)':'') : '';
 byline.hidden=!byline.textContent;
 const harmony=Program.markHarmonies[song.id],cue=$('markHarmonyCue');
 cue.hidden=!harmony;cue.title=harmony||'';
 if(transition)targetId=transition.target??null;
 const targetKey=transposeKey?C.transposeChord(transposeKey,C.recordingShift({},song),transposeKey):null;
 $('soloistKey').textContent=song.pitchCue?'':song.soloistKey===null?'Soloist key: TBD':song.bandPitch?'Band key: '+targetKey:'Soloist key: '+(song.soloistKey||'TBD')+(song.soloistKeyTrial?' (trial)':'');
 $('transpose').dataset.help=$('transpose').title='Change concert key by semitone.'+(targetKey?' Right-click or hold to restore '+targetKey+'.':'');
 if(!song.pitchCue&&keysLevelGroup.closest('.choir-cue'))placeKeysLevel();
 rangeControl.cancel();pitchView.cancelPreview();keys.choose(song.id,song.pitchCue?.midi);
 document.body.toggleAttribute('data-pitch-cue',!!song.pitchCue);
 voicings.hide();document.body.toggleAttribute('data-chord-shapes',taylorShapes());
 const vocalSplit=MeleteFullPracticeAudio.vocalSplit(song,catalog.vocalParts),instrumentSplit=MeleteFullPracticeAudio.instrumentSplit(song,catalog.parts);
 const mixerTracks=MeleteFullPracticeAudio.mixerTracks(song,vocalSplit,instrumentSplit);
 if(form?.waves)fullPeaks=mixerTracks.map(t=>form.waves[t.id]
  ?Float32Array.from(atob(form.waves[t.id]),c=>c.charCodeAt(0)/255):new Float32Array(1000));
 mix=mixerTracks.map(t=>{const prior=saved[song.id],old=prior?.find(m=>m.id===t.id)??prior?.find(m=>m.id===t.inheritMix);
  return{id:t.id,on:old?.on??(!t.defaultMuted&&t.id!=='harmony-vocals'),level:Number.isFinite(old?.level)?Math.min(2,Math.max(0,old.level)):1};});
 if(bandEdit==null&&catalog.references?.[song.id]){prefs.songs[song.id]={...config(),referenceId:song.referenceId||'playlist'};persist();}
 $('excerpts').href=(catalog.auditionBase||'./')+'#'+song.id;$('excerpts').hidden=song.season==='Reserve';showParts();document.title=song.title+' - '+(catalog.title||'Solstice practice');
 const source=$('source');source.href=song.url;source.hidden=!song.url;
 source.title=song.label||catalog.references?.[song.id]?.defaultLabel||song.title;
 source.setAttribute('aria-label','Open recording source: '+source.title);
 showSongbook(song.id,song.title);
 source.classList.toggle('youtube',/^(?:https?:\/\/)(?:www\.)?(?:youtube\.com|youtu\.be)\//.test(song.url));
 const note=song.note||'';
 $('note').textContent=referencePitch(song)?note.replace(' No full-song notation or pitch scoring.',''):note;
 $('stems').replaceChildren();$('layers').replaceChildren();
 renderSongs();
 bars=[];chartPulse=null;loopState={};pitchView.setMeasures([]);syncLoop();
 if(song.pitchCue){
  pitchView.setData(null);loading=false;normalListeningEnd=0;status();resetChart(song,token);update();return;
 }
 restoreControls();const assetShift=shift(),keyPath=selectedKeyPath=MeleteFullPracticeAudio.keyAudioPath(song,assetShift);
 if(Book.portable||cachedReader){
  loading=false;previewDuration=edit?.seconds||Program.seconds(song)||0;normalListeningEnd=previewDuration;
  resetChart(song,token);status(cachedReader?'Offline · charts and parts':'');update();
  const pulse=await recordingPulse(selected);
  if(token===revision&&pulse?.sourceVersion===recordingVersion()){
   const map=edit&&!edit.rendered?edit.projectMap(pulse):pulse;
   bars=L.measures(map,duration());pitchView.setMeasures(bars,MeleteFullPracticeClick.pulseGrid(map,duration()).times);
  }
  return;
 }
 deliveredShift=0;loading=false;previewDuration=edit?.seconds||Program.seconds(selected)||0;
 resetChart(song,token);
 if(!song.tracks.length){loading=false;status('No intended full recording found yet.');update();return;}
 // A musician browsing charts need not download six stems on every swipe through the songs.
 deferredAudio=loadChosenAudio;if(transition)current=playTime(transition.at);
 $('loadStems').hidden=false;status();update();
 void restoreExistingTracks(token);
 if(transition?.rangeCue){playFromCue(transition.at);return;}
 if(transition?.resume)return resumeAudioLoad();
 const pulse=await Promise.resolve(recordingPulse(selected)).catch(()=>null);
 if(token===revision&&deferredAudio&&pulse?.sourceVersion===recordingVersion()){
  const map=chartPulse=edit&&!edit.rendered?edit.projectMap(pulse):pulse;
  bars=L.measures(map,duration());pitchView.setMeasures(bars,MeleteFullPracticeClick.pulseGrid(map,duration()).times);
  if(clickTrack)clickTrack.setMap(map,duration());dial?.setRecording(map,duration());restoreLoop(map);syncLoop();update();
 }
 return;
 function restoreLoop(map){
  const version=sourceVersion(),stored=edit&&!edit.rendered?config().editLoops?.[formKey]:selected.referenceId?(config().referenceLoops?.[selected.referenceId]??(config().loop?.sourceVersion===version?config().loop:null)):config().loop;
  const compatible=taylorShapes()&&stored?.sourceVersion===version&&map?L.pairLegacyBars(stored,map.times,duration()):stored;
  loopState=L.restore(compatible,bars,duration(),version)||(!stored&&prefs.loop?L.whole({},bars,duration()):{});
 }
 function failed(e){
  retryAudio=()=>loadChosenAudio(true);status(e.message+' Press Play to retry.',true);update();
 }
 async function loadChosenAudio(completeFile=false){
 if(token!==revision)return;retryAudio=null;loading=true;$('loadStems').hidden=true;status('Loading '+source.title+'…');update();
 void ensureTrackLibrary();
 try{await Promise.all([ensureAudio(false),Book.feature('mixer')]);if(token!==revision)return;
 const virtual=edit&&!edit.rendered?edit:null;
 const keyIndex=keyPath?await concertKeyIndex(keyPath,controller.signal):null;
 if(virtual?.tail||virtual?.overdubs)await virtual.prepareTail(ctx,file=>MeleteFullPracticeLoader.bounded(controller.signal,12000,async signal=>{
  const r=await Book.read(file,{signal});if(!r.ok)throw Error('Rehearsal audio guide unavailable.');return r.arrayBuffer();
 }),keyIndex?assetShift:0);
 const original={...selected,tracks:mixerTracks,vocalSplit,instrumentSplit,audioEdit:virtual};
 const withGuides=keyIndex?MeleteFullPracticeAudio.keyedAudio(original,keyIndex,assetShift):original;
 const index=completeFile?null:(keyIndex??await waveformIndex(withGuides,controller.signal));
 if(token!==revision)return;
 const early=audioLoader.open(withGuides,ctx,index,controller.signal);
 const meta=MeletePracticeStream.match(withGuides,index),earlyDraw=!!meta;
 if(earlyDraw){previewDuration=edit?.seconds??meta.frames/meta.rate;peaks=early?.peaks||MeletePracticeStream.previews(meta);renderStemRows(mixerTracks);draw();}
 const [entry,beatMap]=await Promise.all([
  early||audioLoader.load(withGuides,ctx,{signal:controller.signal,onProgress:(n,cached)=>{if(token===revision&&!cached)status(`Loading ${n}/${mixerTracks.length}…`);}}),
  recordingPulse(selected),
 ]);
 if(token!==revision)return;streamUnlisten?.();buffers=entry.buffers;peaks=entry.peaks;streamEntry=entry.listen?entry:null;
 deliveredShift=keyIndex?assetShift:0;
 playEnd=duration();deck.setBuffers(buffers,mixerTracks.map(t=>t.id),mixerTracks.filter(t=>t.concertPitch).map(t=>t.id),streamEntry);
 const bufferMark=()=>{const s=streamEntry,el=$('mixer');el.classList.toggle('streaming',!!s&&!s.complete&&!s.error);
  if(s&&!s.complete)el.style.setProperty('--buffered',(100*waveTime(s.available/s.rate,true)/waveDuration())+'%');};
 bufferMark();let lastReady=recordBuffered();streamUnlisten=streamEntry?.listen(()=>{
  if(token!==revision)return;if(streamEntry.error&&streamEntry.error.name!=='AbortError')failed(streamEntry.error);
  bufferMark();
  if(recordBuffered()!==lastReady){lastReady=recordBuffered();update();}
 });
 const matchedMap=beatMap?.sourceVersion===recordingVersion()?(virtual?virtual.projectMap(beatMap):beatMap):null;
 clickTrack.setMap(matchedMap,duration());bars=L.measures(matchedMap,duration());pitchView.setMeasures(bars,clickTrack.grid.times);
 dial?.setRecording(matchedMap,duration());
 restoreLoop(matchedMap);
 if(activeLoop())current=activeLoop().start;
 if(transition)current=Math.min(duration(),Math.max(0,playTime(transition.at)));
 syncLoop();pitchView.move(current,false,true);
 $('clickQuality').textContent=clickTrack.grid.aligned?(beatMap.label||'Estimated recording pulse'):'Count-in only';$('clickQuality').title=clickTrack.grid.aligned?beatMap.notes||'':'No matching beat map for this recording.';
 if(!earlyDraw)renderStemRows(mixerTracks);volumes();renderTracks();draw();status(libraryError,!!libraryError);
 }catch(e){if(token===revision&&e.name!=='AbortError'){buffers=[];failed(e);}}finally{
  if(token===revision){loading=false;update();if(pendingLyric?.token===token&&buffers.length){
    const t=scoreToPlay(pendingLyric.t);if(playing||waitingPlay)seek(t);else parkCursor(t);
   }pendingLyric=null;
   if(reader.open&&buffers.length)applyBeatSteps(pendingReaderSteps);pendingReaderSteps.length=0;
   if(transition?.resume&&buffers.length&&current<duration()-.01){transition.resume=false;void play();}}
 }
 }
}
async function ensureRecorder(){
 if(recorder)return recorder;
 await Book.feature('recording');
 if(recorder)return recorder;
 void refreshMicrophones().catch(()=>{});
 return recorder=new MeleteFullPracticeRecording.Recorder({
 mediaDevices:{getUserMedia:selectedInput,enumerateDevices:()=>navigator.mediaDevices.enumerateDevices()},
 onState:state=>queueMicrotask(()=>{if(recording&&!finishing&&['saving','idle','recovery'].includes(state))void finishRecord(false);update();}),
 onError:e=>{lastRecordError=e.message;setError(e);}
 });
}
let lastRecordError='';
function ensureTrackLibrary(){
 if(libraryReady)return Promise.resolve();
 if(!libraryLoad){
  const pending=loadTracks().finally(()=>{if(libraryLoad===pending)libraryLoad=null;});
  libraryLoad=pending;
 }
 return libraryLoad;
}
async function restoreExistingTracks(token){
 // Restore existing takes without fetching recorder code for a first-time chart reader.
 try{
  if(!recorder&&!libraryLoad&&indexedDB.databases&&!(await indexedDB.databases()).some(db=>db.name==='melete-full-song-takes-v1'))return true;
 }catch{return;} // An explicit Add/Record will report any storage error.
 if(token===revision)await ensureTrackLibrary();
}
async function addTrack(){
 const token=revision,id=song.id,kind=$('trackKind').value;
 await ensureTrackLibrary();if(token!==revision)return null;
 if(!libraryReady)throw Error(libraryError||'Local tracks unavailable.');
 const lane=T.createTrack(id,kind,lanes);
 await recorder.saveTrack(lane);if(token!==revision)return null;
 lanes.push(lane);targetId=lane.id;renderTracks();return lane;
}
async function startRecord(id=null){
 openingCue.stop();
 if(Book.portable||document.body.hasAttribute('data-cached-reader'))return;
 if(recording){if(!id||id===targetId)await finishRecord(false);return;}
 if(locked())return;
 const selectedRevision=revision,request=++recordRequest;
 if(playing||waitingPlay)stop();
 try{
  await Promise.all([ensureAudio(),resumeAudioLoad(),ensureTrackLibrary()]);
  if(selectedRevision!==revision||request!==recordRequest||locked()||!buffers.length||!libraryReady)return;
  if(!recordBuffered()){status('Buffering backing for recording…');await streamEntry.wait(activeLoop()?.end??duration(),abort.signal);}
 }catch(e){if(selectedRevision===revision&&e.name!=='AbortError')setError(e);return;}
 if(selectedRevision!==revision||request!==recordRequest||locked())return;
 stopLiveClick();
 pitchView.cancelPreview();
 if(id)targetId=id;
 stop();micCheck.close();busy=true;lastRecordError='';update();const token=revision,intent=playToken;
 try{
  // Resume on the gesture, before IDB and the device prompt.
  await ensureAudio();const lane=activeLane()||await addTrack();if(!lane)return;
  if(lane.instrument==='voice'&&pitchJob?.mode==='none')syncPitchMode(true);
  const region=activeLoop(),end=region?.end??duration();
  await prepareMix(false,lane.id,end);if(current>=end-.1)current=region?.start??0;
  const sourcePosition=current,options={songId:song.id,sourceVersion:sourceVersion(),sourcePosition,rate:rate(),shift:shift(),
   trackId:lane.id,trackName:lane.name,instrument:lane.instrument,mix:audibleStems().map(m=>({...m})),deviceId:prefs.device,playbackContext:ctx};
  const prepared=await recorder.prepare(options);if(token!==revision||intent!==playToken||document.hidden){await recorder.cancel();return;}
  const trackTimingMs=lane.latencyOverrideMs,monitorLatency=MeleteFullPracticeTiming.validTrackMs(trackTimingMs)?trackTimingMs/1000:prepared.latency;
  const ref=pitchJob?.mode==='reference',voiceDub=ref&&lane.instrument==='voice';
  if(voiceDub)await harmonyReady;
  if(voiceDub||prefs.sing&&!ref)await preparePitch({...prepared,latency:monitorLatency},voiceDub);
  if(token!==revision||intent!==playToken||document.hidden){stopPitch();await recorder.cancel();return;}
  const entry=entryTiming(sourcePosition,true,.2),{plan,punchAt}=entry;
  const maxSeconds=(end-sourcePosition)/rate()+Math.max(prepared.latency,monitorLatency);
  recorder.startAt({playbackAt:punchAt,sourcePosition,maxSeconds,trackTimingMs,pickupSeconds:Math.min(.18,plan.duration)});
  recordEndAt=punchAt+maxSeconds;
  startWithEntry(entry,false,end);
  recording=true;status(leadIn?'Count-in: '+lane.name:'Recording '+lane.name);
  void refreshMicrophones().catch(()=>{});
 }catch(e){stop();await recorder.cancel();if(e.name!=='AbortError')setError(e);}finally{busy=false;update();}
}
async function finishRecord(complete){
 if(!recording||finishing)return;finishing=true;
 const stoppedAt=ctx.currentTime,cancel=leadIn&&stoppedAt<leadIn.punchAt?leadIn:null;stop();
 finishingPunch=cancel?null:recorder.owned?.writer?.record.id;let saved=null;
 const captureThrough=!complete&&!lastRecordError&&!document.hidden&&ctx.state==='running'?stoppedAt:undefined;
 try{saved=await recorder.stop({complete,cancelLead:!!cancel,captureThrough});status(lastRecordError,!!lastRecordError);}
 catch(e){setError(e);}finally{
  recording=false;layerAudio.forget(targetId);await loadTracks();finishing=false;update();
  const pending=queuedPunchUndo;finishingPunch=queuedPunchUndo=null;
  if(pending&&saved?.id===pending&&recordingEdits.undo?.id===pending)await moveRecording('undo');
 }
}
async function loadTracks(snapshot){
 if(!song)return;const id=song.id,version=sourceVersion(),epoch=++loadEpoch;
 try{
  let historyWarning='';
  await ensureRecorder();if(epoch!==loadEpoch||id!==song.id)return;
  if(!snapshot){
   await recorder.store.purgeDeleted(id);
   try{snapshot=await recorder.trackLibrary(id,version);}
   catch(e){snapshot={rows:await recorder.store.list(id),history:{}};historyWarning='Recording history unavailable: '+e.message;}
  }
  if(epoch!==loadEpoch||id!==song.id||version!==sourceVersion())return;
  const {rows,history}=snapshot;recordingEdits=history;
  lanes=T.collect(rows);libraryReady=true;libraryError=historyWarning;if(historyWarning)status(historyWarning,true);
  if(!activeLane())targetId=null;
  if(soloIds.size){
   const available=new Set([...lanes.map(l=>l.id),...mix.map(m=>'stem:'+m.id)]);
   for(const id of soloIds)if(!available.has(id))soloIds.delete(id);
   syncStemMix();
  }
  const until=Math.max(0,...rows.map(t=>t.deleteAfter||0));clearTimeout(undoTimer);$('undoDelete').hidden=until<=Date.now();
  $('undoDelete').dataset.at=String(until-MeleteRecording.DELETE_UNDO_MS);
  if(until>Date.now())undoTimer=setTimeout(()=>{$('undoDelete').hidden=true;void recorder.store.purgeDeleted(id).catch(setError);},until-Date.now()+5);
  renderTracks();
  // Old takes have no envelope. Read them one at a time without acquiring an input or blocking the transport.
  void (async()=>{for(const l of lanes)for(const c of l.clips){if(epoch!==loadEpoch||song.id!==id)return;
   if(!c.envelope){c.envelope=await recorder.readEnvelope(c);if(epoch===loadEpoch)drawLane(l);}
  }})().catch(e=>{if(epoch===loadEpoch)setError(e);});
 }catch(e){if(epoch===loadEpoch){recordingEdits={};libraryReady=false;libraryError='Local tracks unavailable: '+e.message;status(libraryError,true);}}
 update();
}
async function moveRecording(direction){
 const clip=recordingEdits[direction];if(!clip||locked()||loading||!libraryReady)return;
 if(playing||waitingPlay)stop();busy=true;update();
 try{
  const result=await recorder.trackLibrary(song.id,sourceVersion(),{direction,expected:clip.id});
  const laneId=clip.trackId||'legacy:'+clip.id;layerAudio?.forget(laneId);
  await loadTracks(result);
  status((direction==='undo'?'Undid ':'Restored ')+(lanes.find(l=>l.id===laneId)?.name||'recording')+' #'+clip.number);
 }catch(e){await loadTracks();setError(e);}finally{busy=false;update();}
}
function saveLane(l,patch){
 const before=Object.fromEntries(Object.keys(patch).map(k=>[k,l[k]]));Object.assign(l,patch);pendingTrackEdits++;
 return recorder.saveTrack(l,patch).then(()=>true,error=>{
  for(const key of Object.keys(patch))if(l[key]===patch[key])l[key]=before[key];
  if(lanes.includes(l))renderTracks();setError(error);return false;
 }).finally(()=>{pendingTrackEdits--;});
}
function soloStem(i){
 toggleSolo('stem:'+mix[i].id);
}
function soloLane(id){
 toggleSolo(id);
}
function toggleSolo(id){if(!soloIds.delete(id))soloIds.add(id);syncStemMix();updateLaneMix();}
function mixButton(mode,name,fn){
 const b=document.createElement('button');b.type='button';b.className=mode;b.textContent=mode==='mute'?'M':'S';
 b.setAttribute('aria-label',(mode==='mute'?'Mute ':'Solo ')+name);b.setAttribute('aria-pressed','false');
 b.dataset.help=mode==='mute'?'Mute this track, even when soloed.':'Add or remove this track from the solo group.';
 b.onclick=fn;return b;
}
function syncMixRow(row,track,id,audible){
 const muted=!track.on,soloed=soloIds.has(id);
 row.classList.toggle('track-muted',muted);row.classList.toggle('solo-muted',!muted&&!audible);
 const m=row.querySelector('.mute'),s=row.querySelector('.solo'),name=track.name??row.querySelector('.stem-name').textContent;
 m.setAttribute('aria-pressed',String(muted));s.setAttribute('aria-pressed',String(soloed));
 m.title=(muted?'Unmute ':'Mute ')+name;s.title=(soloed?'Remove '+name+' from':'Add '+name+' to')+' solo mix';
}
function updateLaneMix(){
 const out=audibleLanes();lanes.forEach((l,i)=>{const r=localRows.get(l.id);if(r)syncMixRow(r,l,l.id,out[i].on);});
 layerAudio?.mix(out);
 if(!duration()||edgeSettings()?.outro==null)return;
 normalListeningEnd=listeningEnd(null);
 if(!playing||locked()||loading)return;
 const region=playLoop?activeLoop():null,end=region?listeningEnd(region):normalListeningEnd;
 if(Math.abs(end-playEnd)<.002)return;
 const pos=position(),past=pos>=end-.01;
 seek(past?(region?.start??end):pos,{startPlayback:!past||!!region,bypassLoop:!region});
}
function iconButton(cls,icon,title,fn){
 const b=document.createElement('button');b.type='button';b.className=cls;b.title=title;b.setAttribute('aria-label',title);
 b.innerHTML=`<i data-lucide="${icon}"></i>`;b.onclick=()=>{void Promise.resolve(fn()).catch(setError);};return b;
}
function selectTarget(l){if(!locked()){targetId=l.id;update();}}
// Keep 5% resolution for saved settings and 10-point taps; coarser drag stops
// above the original ceiling make a quiet mic reachable in one phone gesture.
const takeGainPercents=Array.from({length:321},(_,i)=>i*5);
const takeGainDragStops=takeGainPercents.filter(v=>v<=200||v%(v<=400?25:v<=800?50:100)===0);
function renderTracks(){
 $('layers').replaceChildren();localRows.clear();
 for(const l of lanes){
  const row=document.createElement('div');row.className='local-track';row.dataset.id=l.id;row.dataset.kind=l.instrument;
  row.setAttribute('role','group');row.setAttribute('aria-label',l.name+' track');localRows.set(l.id,row);
  const controls=document.createElement('div');controls.className='local-controls';
  const mute=mixButton('mute',l.name,()=>{saveLane(l,{on:!l.on});updateLaneMix();});
  const solo=mixButton('solo',l.name,()=>soloLane(l.id));
  const name=document.createElement('input');name.className='track-name';name.value=l.name;name.maxLength=48;name.setAttribute('aria-label','Track name');name.title='Rename or select track';
  name.onfocus=()=>selectTarget(l);name.onchange=async()=>{
   const val=name.value.trim();if(!val||val===l.name){name.value=l.name;return;}
   if(!await saveLane(l,{name:val})||l.name!==val||!row.isConnected)return;
   name.value=val;row.setAttribute('aria-label',val+' track');
   for(const [button,label] of [[mute,'Mute '+val],[solo,'Solo '+val],[dl,'Download '+val+' recording'],[trim,'Adjust '+val+' clip gain'],[timing,'Adjust '+val+' timing'],[del,'Delete '+val+' track']]){
    button.title=label;button.setAttribute('aria-label',label);
   }
   level.setAttribute('aria-label',val+' volume');canvas.setAttribute('aria-label',val+' position');updateLaneMix();update();
  };
  name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();name.blur();}else if(e.key==='Escape'){name.value=l.name;name.blur();}};
  const level=document.createElement('button');level.className='track-level';level.setAttribute('aria-label',l.name+' volume');
  level.dataset.help='Playback gain for this recorded track, up to 1600% (+24 dB). The original WAV is unchanged.';
  const num=practiceNumber(level,{values:takeGainPercents,stepValues:()=>takeGainDragStops,defaultValue:100,clickStep:10,pixelsPerStep:4,format:v=>v+'%',aria:v=>v+'%',onHold:()=>soloLane(l.id)});
  num.setValue(l.level*100,false);level.oninput=()=>{saveLane(l,{level:num.value()/100});updateLaneMix();};
  const actions=document.createElement('div');actions.className='track-actions';
  const rec=iconButton('lane-record','circle','Record '+l.name,()=>startRecord(l.id));
  rec.dataset.help='Count in, then record from the cursor. A new pass replaces only the overlapping audio on this track.';
  const dl=iconButton('download-track','download','Download '+l.name+' recording',()=>downloadLane(l));dl.disabled=!l.clips.length;
  const trim=iconButton('clip-gain','sliders-horizontal','Adjust '+l.name+' clip gain',()=>openClips(l,true));
  trim.dataset.help='Set playback gain for one saved take. Its original WAV is unchanged.';
  const timing=iconButton('track-timing','timer','Adjust '+l.name+' timing',()=>openTrackTiming(l));
  timing.setAttribute('aria-haspopup','dialog');timing.setAttribute('aria-controls','trackTiming');
  trackTimingButton(timing,l.latencyOverrideMs);
  const del=iconButton('delete-track','trash-2','Delete '+l.name+' track',async()=>{
   if(locked())return;if(playing)stop();busy=true;update();
   try{await recorder.deleteTrack(song.id,l.id);layerAudio?.forget(l.id);await loadTracks();}finally{busy=false;update();}
  });
  actions.append(rec,timing,trim,dl,del);controls.append(name,mute,solo,level,actions);
  const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=50;canvas.tabIndex=0;canvas.setAttribute('role','slider');
  canvas.setAttribute('aria-label',l.name+' position');canvas.setAttribute('aria-valuemin','0');canvas.setAttribute('aria-valuemax',String(waveDuration()));
  canvas.onclick=e=>{if(locked())return;selectTarget(l);const b=canvas.getBoundingClientRect();seek(playTime((e.clientX-b.left)/b.width*waveDuration()));};
  row.spans=T.segments(l,sourceVersion(),duration());
  const older=l.clips.some(c=>c.sourceVersion!==sourceVersion());
  if(older){const warn=document.createElement('span');warn.className='clip-warning';warn.textContent='Other source';warn.title='Clips made with a different recording stay available to download. Switch back to their recording to play them in sync.';actions.insertBefore(warn,del);}
  row.append(controls,waveBed(canvas));$('layers').append(row);drawLane(l);
 }
 updateLaneMix();update();
}
function downloadClip(l,c){return recorder.wav(c.id).then(w=>download(w,`${l.song}-${l.name.replace(/[^\w-]+/g,'-')}-${c.number||c.createdAt}.wav`));}
function downloadLane(l){
 if(l.clips.length===1)return downloadClip(l,l.clips[0]);
 openClips(l,false);
}
function openClips(l,editing){
 if(!l.clips.length||editing&&locked())return;
 if(editing&&playing)stop();
 downloadSelection=l;
 const refs=catalog.references?.[song.id],base=catalog.songs.find(s=>s.id===song.id);
 const versions=new Map([[base.tracks.map(t=>t.sha256||t.file).join(':'),refs?.defaultLabel||'']]);
 for(const r of Object.values(refs?.alternatives||{}))versions.set(r.overdubClock||r.tracks.map(t=>t.sha256||t.file).join(':'),r.label);
 $('clipFile').replaceChildren(...l.clips.map(c=>{
  const label=versions.get(c.sourceVersion)??'Other source';
  return new Option(`#${c.number} · ${clock(c.sourcePosition)} · ${clock(c.frames/c.sampleRate)}${label?' · '+label:''}${c.recordingUndone?' · Undone':''}`,c.id);
 }));
 $('clipFile').value=(l.clips.findLast(c=>c.sourceVersion===sourceVersion())||l.clips.at(-1)).id;
 $('clipDialogLabel').textContent=editing?'Recording to adjust':'Original recording';
 $('clipGainField').hidden=$('applyClipGain').hidden=!editing;$('rawClipWav').hidden=editing;$('clipGain').disabled=!editing;
 $('clipFile').onchange();$('clipDownload').returnValue='';$('clipDownload').showModal();
}
$('clipFile').onchange=()=>{$('clipGain').value=String(downloadSelection?.clips.find(c=>c.id===$('clipFile').value)?.gainDb??0);};
$('clipDownload').onclose=async()=>{
 const l=downloadSelection,c=l?.clips.find(c=>c.id===$('clipFile').value),action=$('clipDownload').returnValue;downloadSelection=null;
 if(!c)return;
 if(action==='download'){void downloadClip(l,c).catch(setError);return;}
 if(action!=='apply'||locked()||!lanes.includes(l))return;
 const db=$('clipGain').valueAsNumber;busy=true;update();
 try{
  await recorder.setClipGain(c,db);c.gainDb=db;layerAudio?.forget(l.id);drawLane(l);
  status(l.name+' #'+c.number+': '+(db>0?'+':'')+db+' dB');
 }catch(e){setError(e);}finally{busy=false;update();}
};
$('addTrack').onclick=async()=>{if(!canAddTrack())return;busy=true;update();try{await addTrack();}catch(e){setError(e);}finally{busy=false;update();}};
$('trackKind').onchange=()=>update();
for(const direction of ['undo','redo'])$(direction+'Recording').onclick=()=>moveRecording(direction);
bindToggle('countIn',on=>{changePulse('countIn',on);persist();update();});
$('countIn').dataset.help='Count before Play or Record, even with the metronome off. Loops repeat without another count.';
$('countInBeats').oninput=()=>{if(!song||locked()||leadIn)return;prefs.songs[song.id]={...config(),countInBeats:beatCount.value()};persist();};
$('countInBeats').dataset.help='Preparatory beats for this song. Click to add one, or drag to adjust.';
$('metronome').dataset.help='Clicks on each beat and lights on beat one. Set click volume to zero for the light alone.';
$('undoDelete').onclick=async()=>{if(locked())return;if(playing)stop();busy=true;update();try{await recorder.undo(song.id);await loadTracks();}catch(e){setError(e);}finally{busy=false;update();}};
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);}
let deviceRead=0;
async function refreshMicrophones(){
 if(!navigator.mediaDevices)return;const request=++deviceRead,ds=await navigator.mediaDevices.enumerateDevices();if(request!==deviceRead)return;
 timingDevices=ds;
 const allowOther=catalog?.microphone==='auto',preferred=I.preferred(ds,prefs.device,prefs.deviceExplicit,allowOther);
 if(!prefs.deviceExplicit&&preferred?.deviceId)prefs.device=preferred.deviceId;
 const sel=$('micDevice');sel.replaceChildren(new Option(allowOther?'Automatic microphone':'Samson / G-Track (preferred)',''));
 ds.filter(d=>d.kind==='audioinput'&&d.deviceId).forEach((d,i)=>sel.append(new Option(d.label||`Input ${i+1}`,d.deviceId)));
 if(prefs.device&&!Array.from(sel.options).some(o=>o.value===prefs.device))sel.append(new Option('Unavailable input',prefs.device));
 sel.value=prefs.device;
 if(trackTimingDialog.open)paintTrackTiming();
}
navigator.mediaDevices?.addEventListener?.('devicechange',()=>{recorder?.routes.changed();void refreshMicrophones().catch(()=>{});});
function releaseCheck(){const o=checkInput;checkInput=null;if(o?.borrowed)return;o?.source?.disconnect();o?.stream?.getTracks().forEach(t=>t.stop());void o?.context?.close().catch(()=>{});}
async function acquireCheck(){
 const shared=singInput?.source?singInput:recorder?.owned?.source?recorder.owned:null;
 if(shared){checkInput={borrowed:true};return{source:shared.source,context:shared.context,track:shared.track||shared.stream.getAudioTracks()[0]};}
 const o={context:new AudioContext()};checkInput=o;await o.context.resume();try{o.stream=await selectedInput(MeleteMicrophoneCheck.rawAudioConstraints(prefs.device));if(checkInput!==o){o.stream.getTracks().forEach(t=>t.stop());throw new DOMException('Canceled','AbortError');}o.source=o.context.createMediaStreamSource(o.stream);await refreshMicrophones();return{source:o.source,context:o.context,track:o.stream.getAudioTracks()[0]};}catch(e){releaseCheck();throw e;}
}
const micCheck=new MeleteMicrophoneCheck.Check({dialog:$('microphoneCheck'),trigger:$('checkMicrophone'),select:$('micDevice'),inline:true,acquire:acquireCheck,release:releaseCheck,refresh:refreshMicrophones,busy:()=>recording||busy||!!singInput,choose:id=>{prefs.device=id;prefs.deviceExplicit=!!id;persist();},failureMessage:e=>e.message});
const timingDialog=$('timingCheck'),timingStatus=$('timingStatus');
function selectedMeasurement(){
 if(!recorder)return null;
 const selected=timingDevices.find(d=>d.kind==='audioinput'&&d.deviceId===(prefs.device||'default'));
 if(prefs.device&&!selected)return null;
 const route=ctx&&recorder.routes.describe(timingDevices,{groupId:selected?.groupId},{sampleRate:48000},ctx,prefs.device,selected?.label);
 return recorder.routes.read(route,false);
}
$('openTimingCheck').onclick=async()=>{
 if(locked()||playing||waitingPlay||leadIn)return;
 micCheck.close();
 try{await ensureRecorder();}catch(e){setError(e);return;}
 const previous=selectedMeasurement();
 timingStatus.dataset.result='';
 timingStatus.textContent=previous?'Last measured: '+Math.round(previous.seconds*1000)+' ms. The setup is checked again when you record.':'No measurement for this setup yet. New recordings use the browser estimate until you measure.';
 timingDialog.showModal();
};
$('measureTiming').onclick=async()=>{
 if(timingRun||locked()||playing)return;
 const run=timingRun=new AbortController();busy=true;$('measureTiming').disabled=true;$('closeTimingCheck').textContent='Cancel';
 timingStatus.dataset.result='';timingStatus.textContent='Listening for four chirps…';update();
 try{
  await ensureAudio();run.signal.throwIfAborted();
  const result=await recorder.calibrate({deviceId:prefs.device,playbackContext:ctx,master,signal:run.signal});
  timingStatus.textContent='Measured '+Math.round(result.seconds*1000)+' ms. Check chirp: '+Math.abs(result.residualMs)+' ms from expected. '+
   (result.persistent?'Saved for this input and output.':'This tab only; measure again after a reload or device change.');
 }catch(e){if(e.name!=='AbortError'){timingStatus.dataset.result='error';timingStatus.textContent=(e.message||'Measurement failed.')+' No calibration was changed.';}}
 finally{timingRun=null;busy=false;$('measureTiming').disabled=false;$('closeTimingCheck').textContent='Close';update();}
};
$('closeTimingCheck').onclick=()=>timingDialog.close();
timingDialog.addEventListener('close',()=>timingRun?.abort());
document.addEventListener('visibilitychange',()=>{if(document.hidden&&timingRun)timingDialog.close();});
window.addEventListener('pagehide',()=>timingRun?.abort());
const trackTimingDialog=$('trackTiming'),trackTimingMode=$('trackTimingMode'),trackMs=$('trackTimingMs'),trackTimingBounds=MeleteFullPracticeTiming;
let timingDraft=null;
const msText=v=>Math.round(v)+' ms';
function trackTimingButton(button,ms){
 const label=ms==null?'As recorded':'Override: '+msText(ms);
 button.classList.toggle('timing-override',ms!=null);button.setAttribute('aria-description',label);
 button.dataset.help=label+'. Adjust this track’s timing.';
}
const timingNumber=MeleteDragNumber(trackMs,{
 values:Array.from({length:trackTimingBounds.trackMaxMs-trackTimingBounds.trackMinMs+1},(_,i)=>trackTimingBounds.trackMinMs+i),
 defaultValue:()=>Math.round(timingDraft?.original??0),clickStep:5,pixelsPerStep:1,format:msText,aria:msText
});
function draftTiming(){return timingDraft?.enabled?timingDraft.custom:null;}
function paintTrackTiming(){
 const d=timingDraft;if(!d)return;
 trackTimingMode.setAttribute('aria-checked',String(d.enabled));
 timingNumber.setValue(d.enabled?d.custom:d.original,false);
 $('applyTrackTiming').disabled=draftTiming()===d.before;
 const result=selectedMeasurement(),use=$('useMeasuredTiming');use.disabled=!result;
 use.querySelector('span').textContent=result?'Use measured: '+msText(result.seconds*1000):'Use measured';
 $('trackTimingHint').textContent=result?'Use the measurement only if this track used the same mic and output.':'No measurement for this setup. Use the stopwatch beside the mic selector, or adjust the number by ear.';
}
function setDraftTiming(value){
 if(!timingDraft)return;
 timingDraft.enabled=value!==null;timingDraft.measuredAt=null;
 if(value!==null)timingDraft.custom=value;
 paintTrackTiming();
}
trackMs.oninput=()=>setDraftTiming(timingNumber.value());
resettable(trackMs,draftTiming,setDraftTiming,null);
trackMs.addEventListener('keydown',e=>{if(e.key==='0')setDraftTiming(null);});
trackTimingMode.onclick=()=>setDraftTiming(timingDraft.enabled?null:timingDraft.custom);
trackTimingMode.onkeydown=e=>{
 if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
 e.preventDefault();setDraftTiming(e.key==='ArrowLeft'?null:timingDraft.custom);
};
$('useMeasuredTiming').onclick=()=>{
 const r=selectedMeasurement();if(!r||!timingDraft){paintTrackTiming();return;}
 setDraftTiming(r.seconds*1000);timingDraft.measuredAt=r.measuredAt;
};
function openTrackTiming(lane){
 if(locked()||!lane.clips.length)return;
 const values=lane.clips.map(c=>(c.latency||0)*1000),low=Math.min(...values),high=Math.max(...values);
 const original=values.at(-1),before=lane.latencyOverrideMs??null;
 timingDraft={lane,before,original,custom:before??original,enabled:before!==null,measuredAt:null};
 $('trackTimingTitle').textContent=lane.name+' timing';
 $('trackTimingOriginal').textContent='As recorded: '+(Math.round(low)===Math.round(high)?msText(low):Math.round(low)+'–'+msText(high)+' across takes')+'. Higher compensation plays this track earlier.';
 paintTrackTiming();trackTimingDialog.returnValue='';trackTimingDialog.showModal();
 void refreshMicrophones().catch(()=>{});
}
trackTimingDialog.onclose=async()=>{
 const d=timingDraft,value=draftTiming();timingDraft=null;
 if(!d||trackTimingDialog.returnValue!=='apply'||value===d.before||locked()||!lanes.includes(d.lane))return;
 if(d.measuredAt!==null&&d.measuredAt!==selectedMeasurement()?.measuredAt){setError(Error('Audio setup changed. Reopen track timing and choose the measurement again.'));return;}
 const l=d.lane;busy=true;update();
 try{
  await recorder.saveTrack(l,{latencyOverrideMs:value},d.before);l.latencyOverrideMs=value;
  const row=localRows.get(l.id);
  if(row){row.spans=T.segments(l,sourceVersion(),duration());trackTimingButton(row.querySelector('.track-timing'),value);drawLane(l);}
  layerAudio?.forget(l.id);
 }catch(e){setError(e);await loadTracks();}
 finally{busy=false;update();updateLaneMix();}
};
$('play').onclick=()=>void play({countIn:true});$('record').onclick=()=>void startRecord();$('rewind').onclick=rewindSong;$('loop').onclick=toggleLoop;
for(const side of ['start','end'])L.bindPoint($('loop'+(side==='start'?'Start':'End')),()=>setLoopPoint(side),clearLoop);
$('measureRuler').onclick=e=>{const r=e.currentTarget.getBoundingClientRect(),t=playTime((e.clientX-r.left)/r.width*waveDuration());seek(L.mode(loopState,bars)==='time'?t:L.at(bars,t).start);};
new ResizeObserver(renderRuler).observe($('measureRuler'));
function preset(kind){
 if(loading)return;soloIds.clear();
 mix.forEach(m=>m.on=kind==='all'||(kind==='reharm'?MeleteFullPracticeAudio.isVocal(m.id)||m.id==='drums':!MeleteFullPracticeAudio.isVocal(m.id)));
 volumes();updateLaneMix();
}
$('metronome').onclick=()=>{changePulse('click',!pulseOn('click'));clickTrack?.mix(pulseOn('click'),clickLevel.value()/100);persist();update();};$('clickLevel').oninput=()=>{prefs.clickLevel=clickLevel.value();clickTrack?.mix(pulseOn('click'),prefs.clickLevel/100);if(cueGain)cueGain.gain.setTargetAtTime(2*prefs.clickLevel/100,ctx.currentTime,.005);persist();};
$('clickLevel').addEventListener('input',()=>liveClock?.setLevel(clickLevel.value()/100));
window.addEventListener('pagehide',stopLiveClick);
for(const [id,initial] of Object.entries({countIn:true,metronome:true,leadChordLyrics:false,leadNumbers:true,leadChords:true,
 leadLyrics:true,leadHarmony:true,leadInstruments:false,tabFingers:true,referenceContour:true,showRuntimes:true,includeIntro:true,includeOutro:()=>!song?.vocalBoundaries?.cutOutro,
 keepShapes:()=>!!(displayedChartKey()&&C.pitchDisplay(song.id,displayedChartKey(),shift(),true,undefined,song.referenceId).keepShapes)})){
 const el=$(id),read=()=>el.getAttribute('aria-pressed')==='true';
 resettable(el,read,v=>{if(v!==read())el.click();},initial);
}
$('all').onclick=()=>preset('all');$('reharm').onclick=()=>preset('reharm');$('noVocals').onclick=()=>preset('band');
$('playReharm').onclick=()=>{
 if(loading||!song?.reharmPractice)return;
 soloIds.clear();
 for(const m of mix)if(m.id==='vocals'||m.id===song.reharmPractice.guide){m.on=true;soloIds.add('stem:'+m.id);}
 volumes();updateLaneMix();
};
$('fullscreen').onclick=()=>{
 if(!document.fullscreenElement&&!nativeStageAvailable())return openReader(true);
 void(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(e=>status(e.message,true));
};
$('record').setAttribute('aria-keyshortcuts','R');$('rewind').setAttribute('aria-keyshortcuts','ArrowUp Home');$('rewind').title='Return to beginning (Up / Home)';
const help={speed:'Change tempo without changing pitch. Click +5%; drag vertically.',transpose:'Change key by semitone; vocals retain formants. Drums retain their pitch.',record:'R: start or stop recording to the selected track. Captures one pass through the selected loop or to the song end. Headphones keep the backing out.',rewind:'Up or Home: return to the beginning.',loop:'Repeat the selected bars or time range. Turning off keeps endpoints. Without a range, selects the whole recording.',scale:'Resize waveform and pitchbar height; lyrics keep their size.',stretch:'Change waveform and pitchbar horizontal scale.',play:'Space/K: play or pause. Left/Right: four estimated beats.',source:'Open the selected full recording source.'};for(const [id,text]of Object.entries(help))$(id).dataset.help=text;MeleteSettingsHelp($('player'),$('settingsHelp'),$('settingsTooltip'));
$('downloadRecovery').onclick=async()=>{const r=recorder.recovery();if(r)download(await recorder.recoveryWav(),`${song.id}-recovery.wav`);};$('retryRecovery').onclick=async()=>{try{await recorder.retry();await loadTracks();update();}catch(e){status(e.message,true);}};
let chartScroll=null,chartFrame=0;
const scrollButton=$('chartAutoScroll'),reading=MeleteFullPracticeLyricFollow;
function readingPane(){
 if(lyricView==='lead')return leadFollow.body;
 if(lyricView==='lyrics')return singerFollow.body;
 if(lyricView==='tabs')return $('tabBody');
 if(guitarSide(lyricView))return $('guitarParts');
 if(inScoreView())return $('pianoBody');
 if(lyricView==='melodies')return $('melodyBody');
 if(lyricView==='claps')return $('clapsBody');
 if(lyricView==='bass'||lyricView==='pitch')return $('bassBody').querySelector('.harmony-viewport')||$('bassBody');
 return null;
}
function readingFollow(){return lyricView==='lead'?leadFollow:lyricView==='lyrics'?singerFollow:null;}
function stopChartScroll(){
 cancelAnimationFrame(chartFrame);chartScroll=null;chartFrame=0;
 scrollButton.setAttribute('aria-pressed','false');scrollButton.title='Start silent scrolling on the first written bar';
}
function timedReadingRows(f){
 if(f===singerFollow)return {rows:f.rows.filter(r=>r.el&&inConcertLyrics(r.at)).map(r=>({at:scoreToPlay(r.at),el:r.el})),
  end:duration()||Program.seconds(song)};
 if(leadMaterial?.token!==revision)return null;
 const sheet=performanceSheet(leadMaterial.sheet);
 const cells=new Map();
 for(const el of f.body.querySelectorAll('.lead-bar[data-measures],.lead-counted-rest[data-measures],.prose-measure[data-bar]')){
  for(const n of (el.dataset.measures??el.dataset.bar).split(' '))if(!cells.has(+n))cells.set(+n,el);
 }
 const rows=[];let at=0,secondsPerBeat=.5;
 for(const b of sheet.bars){
  const el=cells.get(b.number);
  if(el)rows.push({el,at});
  // Live-only tags have no source timestamp; carry the previous pulse through them.
  if(b.end>b.start&&b.beats>0)secondsPerBeat=(b.end-b.start)/b.beats;
  at+=secondsPerBeat*b.beats;
 }
 return {rows,end:at};
}
function chartGeometry(f,initial=true){
 const pages=f.pages,paged=pages?.count>1;
 const pane=f.body,port=paged?pane:reading.scrollPort(pane);if(!port)return null;
 const clock=timedReadingRows(f);if(!clock?.rows.length)return null;
 const height=Math.min(port.clientHeight,innerHeight),box=port.getBoundingClientRect();
 const origin=port===document.scrollingElement?0:box.top,top=paged?pages.index:port.scrollTop;
 const maxScroll=port.scrollHeight-port.clientHeight;
 const limit=paged?pages.count-1:port===pane?maxScroll:Math.min(maxScroll,pane.getBoundingClientRect().bottom-origin+top-height);
 if(limit<1)return null;
 const points=[];
 for(const {at,el} of clock.rows){
  if(!el.getClientRects().length)continue;
  points.push({at,pos:paged?pages.pageOf(el):el.getBoundingClientRect().top-origin+port.scrollTop});
 }
 const plan=reading.readingPlan(points,initial?top:0,height,limit,paged);
 return plan&&{plan,port,pages,paged,end:clock.end,height:port.clientHeight,width:port.clientWidth,count:pages?.count};
}
function timedFrame(now){
 const t=chartScroll;if(!t)return;
 if(document.hidden||playing||recording||revision!==t.revision||t.follow!==readingFollow()){stopChartScroll();return;}
 let g=t.geom;
 if(!g.port.isConnected||g.port.clientHeight!==g.height||g.port.clientWidth!==g.width||t.follow.pages?.count!==g.count){
  g=t.geom=chartGeometry(t.follow,false);if(!g){stopChartScroll();return;}
 }
 const at=t.from+(now-t.start)*t.speed/1000,value=g.plan.position(at);
 if(g.paged){if(g.pages.index!==value)g.pages.turn(value,false,'smooth');}else if(Math.abs(g.port.scrollTop-value)>=.5)g.port.scrollTop=value;
 if(at>=g.end){stopChartScroll();return;}
 chartFrame=requestAnimationFrame(timedFrame);
}
scrollButton.onclick=()=>{
 if(chartScroll){stopChartScroll();return;}
 const f=readingFollow();
 if(!f||playing||recording||busy||song?.pitchCue)return;
 f.pages?.fit();
 const g=chartGeometry(f);if(!g){scrollButton.title=f.rows.length?'The chart fits on one screen':'The chart is not ready yet';return;}
 const preset=livePreset(),factor=preset?.bpm&&config().liveBpm?config().liveBpm/preset.bpm:1;
 chartScroll={revision,follow:f,geom:g,from:g.plan.from,start:performance.now(),speed:rate()*factor};
 scrollButton.setAttribute('aria-pressed','true');scrollButton.title='Stop silent chart scrolling';
 chartFrame=requestAnimationFrame(timedFrame);
};
for(const kind of ['pointerdown','wheel'])document.addEventListener(kind,e=>{
 if(chartScroll&&(chartScroll.follow.body.contains(e.target)||e.target.closest('#leadDisplay,#singerTools,#singerSize,#readerPageNav,#bandOpen')))stopChartScroll();
},{capture:true,passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopChartScroll();});
function pagePedal(e){
 // Desktop Up is transport. Touch readers still accept arrow-emulating pedals.
 if(e.key==='ArrowUp'&&song&&!song.pitchCue&&!Book.portable&&!document.body.hasAttribute('data-cached-reader')&&
    !iPadReader&&!matchMedia('(pointer:coarse)').matches)return false;
 const keys={PageDown:1,ArrowDown:1,PageUp:-1,ArrowUp:-1};
 const direction=keys[e.key]||keys[e.code]||({33:-1,34:1,38:-1,40:1})[e.keyCode];
 if(!direction||e.defaultPrevented||e.isComposing||e.shiftKey||e.metaKey||e.ctrlKey||e.altKey||e.target.isContentEditable||
    e.target.closest('input,textarea,select,[contenteditable=true],[role=spinbutton],[role=listbox]')||
    [...document.querySelectorAll('dialog[open]')].some(d=>d!==reader))return false;
 const pane=readingPane();if(!pane||pane.hidden||!pane.getClientRects().length)return false;
 if(!reader.open&&!$('lyricSheet').contains(e.target)){
  const box=pane.getBoundingClientRect(),neutral=e.target===document.body||e.target===document.documentElement||
   e.target.closest('#songList,#pickSong,#pocketNav')||e.key==='PageDown'||e.key==='PageUp';
  if(!neutral||Math.min(innerHeight,box.bottom)-Math.max(0,box.top)<Math.min(120,innerHeight*.3))return false;
 }
 const f=readingFollow(),pages=f?.pages;
 if(!(pages?.count>1)&&!reading.scrollPort(pane))return false;
 e.preventDefault();e.stopPropagation();
 if(!e.repeat){stopChartScroll();f?.intent();reading.pedalPage(pane,pages,direction);}
 return true;
}
function playbackKey(e){
 if(readingCue){
  if(!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.target.closest('select,input')){
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();if(!e.repeat)stepReader(e.key==='ArrowLeft'?-1:1);}
   if(e.key==='PageDown'||e.key==='PageUp'){
    e.preventDefault();const pane=$('readerSpeech');
    pane.scrollBy({top:(e.key==='PageUp'?-1:1)*pane.clientHeight*.85,behavior:'smooth'});
   }
  }
  return;
 }
 if(e.code==='Space'&&e.target.closest('#hearOpening'))return;
 if($('bandDialog').open||$('layoutDialog').open||e.target.closest('.circle-inline-chord'))return;
 if(e.code==='Space'&&e.target.closest('#kronosBody summary,#losingKeysPatch summary'))return;
 if(band?.session.role==='lead'&&![...document.querySelectorAll('dialog[open]')].some(d=>d!==reader)){
  const delta=band.stepKey(e);if(delta){e.preventDefault();e.stopPropagation();if(!e.repeat)void stepBand(delta).catch(e=>status(e.message,true));return;}
 }
 if(pagePedal(e))return;
 const target=e.target,key=e.key.toLowerCase(),choice=target.matches('input[type=checkbox],input[type=radio]');
 const consume=()=>{e.preventDefault();e.stopPropagation();},scrub=target.id==='readerSeek';
 if(key==='z'&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.isComposing&&!e.defaultPrevented&&!song?.pitchCue){
  if(target.isContentEditable||target.closest('textarea,select,input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button])')||
     [...document.querySelectorAll('dialog[open]')].some(d=>d!==reader))return;
  const dir=e.shiftKey?'redo':'undo',del=$('undoDelete');
  if(dir==='undo'&&finishing&&finishingPunch){consume();if(!e.repeat)queuedPunchUndo=finishingPunch;return;}
  if(dir==='undo'&&!del.hidden&&!del.disabled&&Number(del.dataset.at)>=(recordingEdits.undo?.updatedAt||0)){
   consume();if(!e.repeat)del.click();return;
  }
  if(!$(dir+'Recording').disabled){consume();if(!e.repeat)void moveRecording(dir);}
  return;
 }
 if(reader.open&&(e.code==='Space'||key==='k')&&!e.isComposing&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&
    !e.defaultPrevented&&!target.isContentEditable&&(scrub||!target.closest('input,textarea,select,[contenteditable=true],#entranceEditor,#programDialog'))&&
    !(song?.pitchCue&&e.code==='Space'&&target.closest(choirControls))){
  // Space is transport even after using a chart button. Enter still activates that button.
  consume();if(song?.pitchCue)holdReaderChord(e);else if(!e.repeat)void readerPlayback();return;
 }
 if(song?.pitchCue)return; // Let Space and Enter activate the chord and navigation buttons natively.
 if(target.closest('[role=spinbutton]')&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','0'].includes(e.key))return;
 if(trackTimingDialog.open||timingDialog.open||programDialog.open||$('entranceEditor').open||target.closest('.lead-pass-detail')||(e.code==='Space'&&target.closest('.lead-entrance,.lead-pass-grid,.lead-prelude summary,.lead-route,.track-timing,#pickSong,#openTimingCheck,[data-panel]')))return;
 if(target.closest('#soloRange,.singer-line,#singerTools,#singerReading')&&(e.key===' '||e.key==='Enter'))return;
 if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||$('clipDownload').open||target.isContentEditable||
    ['SELECT','TEXTAREA'].includes(target.tagName)||(target.tagName==='INPUT'&&!(reader.open?scrub:choice)))return;
 if((e.key==='ArrowUp'||e.key==='Home')&&!e.shiftKey&&!target.closest('#transpose,#speed,.track-level,.scale-number,[role=tablist]')){
  consume();if(!e.repeat)rewindSong();return;
 }
 if(reader.open){
  if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&!e.shiftKey&&!target.closest('[role=tablist]')){
   consume();seekBeats(e.key==='ArrowLeft'?-4:4);return;
  }
  if(e.key==='['||e.key===']'){e.preventDefault();if(!e.repeat)setLoopPoint(e.key==='['?'start':'end');return;}
  return; // Keep dialog buttons and scrolling native; never record behind the chart.
 }
 if(e.code==='Space'||key==='k'){
  if((choice||target.closest('.setting-toggle,.scale-number,#lyricView,#countInBeats,#keepShapes,#leadDisplay,.lead-form-step,.full-mixer .mute,.full-mixer .solo'))&&e.code==='Space')return;
  consume();if(!e.repeat)void play({countIn:true});return;
 }
 if(key==='r'){consume();if(!e.repeat&&!$('record').disabled)void startRecord();return;}
 if(e.key==='['||e.key===']'){consume();if(!e.repeat)setLoopPoint(e.key==='['?'start':'end');return;}
 // Deliberately keyboard-focused numeric controls retain their own arrow keys.
 if(target.closest('#transpose,#speed,.track-level,.scale-number,#lyricView'))return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){consume();seekBeats(e.key==='ArrowLeft'?-4:4);return;}
 if(e.key==='<'||e.key==='>'){
  if(!recording&&!busy&&!finishing){consume();speed.setValue(Math.max(.5,Math.min(2,rate()+(e.key==='<'?-.25:.25))),false);changed();}return;
 }
 const jump={j:-10,l:10}[key];
 if(jump!==undefined){consume();seek(position()+jump);}
 else if(/^[0-9]$/.test(key)){consume();seek(duration()*Number(key)/10);}
 else if(e.key==='End'){consume();seek(duration());}
 else if(key==='f')$('fullscreen').click();
}
document.addEventListener('keydown',playbackKey,true);
document.addEventListener('pointerup',e=>{
 const control=e.target.closest('button,[role=spinbutton]');
 if(control)queueMicrotask(()=>{if(control.contains(document.activeElement))document.activeElement.blur();});
},true);
window.addEventListener('beforeunload',e=>{if(recording||finishing||pendingTrackEdits||recorder?.recovery()){e.preventDefault();e.returnValue='';}});
function bufferLiveAtLock(){
 if(!phoneOutput||!playing||phoneOutput.file||recording)return;
 const bypassLoop=!playLoop;stop();void play({bypassLoop});
}
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)return;
 stopPitch();micCheck.close();
 if(recording)void finishRecord(false);else if(recorder?.state==='preparing')void recorder.cancel();else bufferLiveAtLock();
});
// Faders and solo/mute remain live. Replace a stale listening copy only after
// the gesture, so a phone never keeps playing yesterday's mix settings.
for(const event of ['click','input','change'])document.addEventListener(event,()=>{
 if(!playing||!phoneOutput?.active||recording)return;
 queueMicrotask(()=>{if(phoneOutput.file&&listenSnapshot()?.key!==phoneOutput.file.key)restoreLiveListen();});
});
window.addEventListener('pagehide',()=>{revision++;abort?.abort();stop();phoneOutput?.invalidate();micCheck.close();});
function showClockText(el,text){if(el.textContent!==text)el.textContent=text;}
let frames=0;function tick(){const pos=position(),displayEnd=recording||playLoop||pos>normalListeningEnd+.02?duration():normalListeningEnd;
 const file=phoneOutput?.file;
 if(leadIn?.media){
  if(beforeEntry()){
   const elapsed=phoneOutput.audio.currentTime,beats=file.plan.beats;
   showClockText($('count'),(beats.findLastIndex(b=>b.seconds<=elapsed)+1)+' / '+beats.length);
  }else{clearLead(false);update();}
 }
 showClockText($('time'),`${clock(pos)} / ${clock(displayEnd)}`);
 if(reader.open&&!$('readerSeek').hidden&&!$('readerSeek').matches(':active')){
  const t=waveTime(pendingLyric?.token===revision?scoreToPlay(pendingLyric.t):pos),seek=$('readerSeek');
  if(seek.valueAsNumber!==t)seek.value=String(t);
  showClockText($('readerTime'),leadIn?$('count').textContent:clock(t));
 }
 if(playing){drawCursor();if(recording&&frames++%6===0&&activeLane())drawLane(activeLane(),true);}if(playing&&!playLoop&&position()>=playEnd){if(recording){if(ctx.currentTime>=recordEndAt)void finishRecord(true);}else stop();}requestAnimationFrame(tick);}tick();
const readBook=(name,ms)=>MeleteFullPracticeLoader.bounded(null,ms,async signal=>{
 const r=await Book.read(name,{cache:'no-store',signal});if(!r.ok)throw Error('Could not load '+name);return r.json();
});
let booting=false;
async function boot(){
 booting=true;$('play').disabled=true;
 try{
  // Every current recording carries its own pulse. Neither range art nor legacy maps should delay audio.
  const [data,forms]=readerIndex?[structuredClone(readerIndex),{}]:await Promise.all([readBook('full-practice.json',12000),readBook('full-practice-edits.json',12000)]);editBook=forms;
  if(!data.songs?.length)throw Error('No practice songs available.');
  // Choir cues are program entries, not recordings; they have no stem, lyric or click assets.
  catalog={...data,songs:data.songs.flatMap(s=>[s,...window.MeleteChoirCues.filter(c=>c.after===s.id).map(c=>({...c,url:'',tracks:[]}))])};
  programOrder=Program.items(catalog.songs);
  const id=location.hash.slice(1);await choose(catalog.songs.some(s=>s.id===id)?id:catalog.songs[0].id,{linkedEdit:new URLSearchParams(location.search).get('edit')});
 }catch(e){status(e.message+' Press Play to retry.',true);$('play').disabled=false;}
 finally{booting=false;if(song){if(!Book.portable)band.ready();$('layoutOpen').disabled=false;layoutTransfer.ready();}}
}
window.addEventListener('pageshow',e=>{
 if(e.persisted&&readingCue?.personal)void Program.showReading($('readerSpeech'),readingCue,Book.read);
 if(e.persisted&&song&&!readingCue&&!recording&&!finishing&&!recorder?.recovery()){busy=false;void choose(song.id,{freshVisit:true});}
});
window.addEventListener('pagehide',()=>{if(readingCue?.personal)$('readerSpeech').replaceChildren();});
const layoutTransfer=MeleteReaderLayouts.bind({$,ids:()=>catalog.songs.map(s=>s.id),active:()=>song?.id,read:()=>prefs,commit(result){
 localStorage.setItem(PREF,JSON.stringify(result.prefs));prefs=result.prefs;
 if(!result.matched.includes(song.id))return;
 linkedLayout={};const url=new URL(location.href);url.searchParams.delete('compact');url.searchParams.delete('format');
 Book.writeHistory('replaceState',history.state,'',url);restoreReaderLayout(song.id);
 if(lyricView==='lead'&&leadMaterial?.token===revision)drawLead(leadMaterial,true);
 else if(lyricView==='lyrics')singerFollow.pages.schedule(true);
 else if(lyricView==='tabs')drawTab();
}});
band=MeleteBandControls.bind({canLead:()=>!!song&&!locked()&&!playing&&!waitingPlay,start:()=>leaderHere(false),step:stepBand,receive:followBand,leave:clearBandCue});
MeleteBandControls.bindChartGestures({panes:[$('leadBody'),$('lyricBody')],enabled:()=>band.session.role==='lead'&&!locked()&&!$('bandDialog').open&&!circleEditor?.active,
 point:pointBand,verse:d=>void stepBand(d,true).catch(e=>status(e.message,true))});
window.addEventListener('online',()=>{if(song&&!readingCue&&document.body.hasAttribute('data-cached-reader')&&!locked())void choose(song.id);});
void boot();
})();
