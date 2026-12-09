/* Physical KRONOS instructions. This view deliberately has no MIDI or audio controls. */
window.MeleteFullPracticeKronos=(()=>{
 'use strict';
 const voices={
  grand:['I-C','000','KRONOS German Grand'], dark:['I-A','002','Berlin Dark Grand SW2 UC'],
  wurli:['I-C','036','F.McComb Reed EP 200A'], clav:['I-C','057','Clav 1 STR-1'],
  brass:['I-A','073','OB Four Voice Brass'], hymn:['I-E','013','Quiet Hymn V2'],
  nova:['I-D','030','Harmonium'], bells:['U-B','010','Crystal Bells SW1'],
  strings:['GM','050','Slow Strings'], vibes:['GM','012','Vibraphone'],
  sine:['g(2)','081','Simple Sine'], reed:['GM','021','Reed Organ'],
  accordion:['GM','022','Accordion 1'], violin:['GM','041','Violin'],
  clarinet:['GM','072','Clarinet'], steel:['g(1)','027','Pedal Steel Gtr.'],
  tine:['GM','005','Electric Piano 1'], marimba:['GM','013','Marimba'],
  flute:['GM','074','Flute'], trumpet:['GM','060','Muted Trumpet 1'],
  concertina:['GM','024','Bandoneon'], tack:['GM','004','Honkey-Tonk'],
  harmonica:['GM','023','Harmonica'], tubeGuitar:['U-E','078','Tube Sat SemiDist Guitar']
 };
 // IDs are the browser rehearsal palette's keys, never KRONOS program numbers.
 const recipes={
  0:{name:'No keyboard'},
  1:{name:'Wurli',one:'wurli'},3:{name:'Solo clarinet',one:'clarinet'},
  4:{name:'Muted piano / vibes',low:'dark',high:'vibes',at:72,
     check:'Keep the lower piano soft under the violin. Hold the upper note: aim for a steady bell decay, not a pulsing motor.'},
  5:{name:'Mellow piano / accordion',low:'dark',high:'accordion',at:72},
  6:{name:'Reed organ',one:'reed'},7:{name:'Dry clavinet',one:'clav',
     extra:'For a dry attack, open Common → IFX → Insert FX and bypass any wah, chorus or delay in use. Under Common → MFX/TFX, set Return 1 and Return 2 to 0. Check that a short chord stops cleanly.'},
  8:{name:'Soft organ / sine lead',low:'hymn',high:'sine',at:72,mono:true,
     check:'Bring the lower organ down until the dyad sits behind the voices; the upper lead should be a plain, round note.'},
  9:{name:'Drawbar / muted trumpet',low:'hymn',high:'trumpet',at:72},
  10:{name:'Grand / warm organ',low:'grand',high:'hymn',at:76,
     check:'Keep the upper organ a little quieter than the piano. Stay below the split for the solo piano intro.'},
  11:{name:'Tack piano / harmonica',low:'tack',high:'harmonica',at:72},
  16:{name:'Fiddle guide',one:'violin'},18:{name:'Steel guitar swell',one:'steel'},
  20:{name:'Vibes only',one:'vibes'},21:{name:'Grand piano',one:'grand'},
  22:{name:'Tine piano',one:'tine'},23:{name:'Wood marimba',one:'marimba'},
  24:{name:'Flute',one:'flute'},25:{name:'Concertina-style reed',one:'concertina'},
  26:{name:'Soft strings',one:'strings'},27:{name:'Crystal bells',one:'bells'},
  28:{name:'Analog polysynth',one:'brass',extra:'If it is too bright, select RT KNOBS/KARMA and ease knob 1 (filter cutoff) just left of center. If the preload lacks OB Four Voice Brass, find “Power Ana Brass” by name for a substitute.'},
  29:{name:'Choir pitch cue',one:'hymn',cue:true},30:{name:'Novachord-style harmonium',one:'nova'},
  31:{name:'Pump reed organ',one:'reed'},32:{name:'Quiet drawbar organ',one:'hymn'},
  33:{name:'OB synth / lightly driven guitar',low:'brass',high:'tubeGuitar',at:60,lowerOctave:1,upperOctave:-1,
      balance:'Start at lower Volume 100, upper 80. Play without sustain; leave KARMA and DRUM TRACK off.',
      saveAs:'Losing It',
      check:'In concert A minor, play A2 C3 E3 D3 G3 with the left hand: it sounds A3 C4 E4 D4 G4. The score shows physical keys. Leave master and Set List transpose at zero.'}
 };
 const songs={
  'the-circle':[0,'Diego plays violin; Mark plays steel-string guitar.'],
  autumn:[29,'Buck gives the pitches. Release before the choir breathes; no accompaniment.'],
  'old-devil-time':[0,'Zach sings. Guitar (player TBD): fingerpick verses 1 through 3 and strum verse 4.'],
  'hymn-to-breaking-strain':[0,'Diego stays on violin. Mark plays steel-string guitar.'],
  'losing-it':[33,'Concert A minor. Left hand: synth (+1 octave). Right hand: electric guitar (−1 octave). Middle C is the first guitar key.'],
  'bold-orion':[0,'Diego starts on guitar and switches to fiddle for the chorus.'],
  'who-by-fire':[0,'Mark picks the intro. Diego stays on violin from Orion, returns at the first refrain, and plays the outro alone. No concert keyboard part.'],
  'no-one-survives':[4,'Mark plays keys; Diego is on violin. Play one opening piano chord, release, and come back at m9. Use the upper vibes for the answers.'],
  'auld-lang-syne':[21,'Diego: four-bar James Taylor intro in C, then accompany Leila on grand piano through the final tag. Use the full keyboard; no split.'],
  'songs-stay-sung':[26,'No concert keyboard part. Diego plays the fingerstyle guitar intro and accompanies the trio.'],
  'the-seed':[29,'Buck gives the pitches. Release before the choir breathes; no accompaniment.'],
  'ballad-of-smallpox-gone':[0,'Diego plays steel-string guitar; fingerpick verse 3. No concert keyboard part.'],
  'here-comes-the-sun':[8,'Diego: guitar for the opening riff, high synth answers in the bridge, keys out in verse 3, then a low organ dyad in the last chorus.'],
  'a-toast-for-unknown-heroes':[27,'Diego: high bell answers in the choruses. Let each answer ring; leave the verses to the storyteller and guitar.'],
  'brighter-than-today':[10,'Diego opens on grand piano alone; bring in the upper organ in chorus 3.'],
  'timber-hearth':[0,'Walkout for two guitars; no keyboard patch to load.'],
  'song-of-the-artesian-water':[11,'Archive arrangement: tack piano for the pump rhythm; upper harmonica for the whistle answers.']
 };
 const voiceList='https://www.korg.com/download/global/kronos2/KRONOS_VNL_EFGSJ3.pdf';
 const params='https://cdn.korg.com/us/support/download/files/74a6c3cb0399c4d733d5730cd4c4e7f8.pdf';
 const operation='https://cdn.korg.com/us/support/download/files/2fd1d54ad1f6f5e32caa8f5cd622e565.pdf';
 const format=([bank,no,name])=>bank+' '+no+' · '+name;
 const keyName=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
 function dial([bank,no,name]){
  const b=bank.startsWith('I-')||bank.startsWith('U-')?'press BANK '+bank:'press BANK I-G until the display reads '+bank;
  return b+', type '+no+' on the numeric keypad, then press ENTER. Confirm “'+name+'”.';
 }
 function steps(r){
  const main=voices[r.one||r.low];
  if(!main)return [];
  const a=['Press PROG. On Play → Main, touch the program number/name field; '+dial(main)];
  if(r.cue)a.push(
   'Open EXi 1 → Basic. Set Wheel Type and Gate Type to Clean, Noise Level to 0 and both Key-On and Key-Off Click Level to 0. Clean wheels have no leakage.',
   'EXi 1 → Split & Drawbars: on Keyboard Split turn Split Enable off; on Drawbars set the nine Upper values from left to right to 0 0 8 6 4 2 1 0 0.',
   'On Percussion turn Percussion off. On Amp & V/C set Upper Drawbars V/C off and Amp Type to Pre Amp to bypass the rotary speaker.',
   'Common → MFX/TFX: set Return 1 and Return 2 to 0. Bypass any delay or reverb in IFX/TFX. Hold the cue for about one second, then release: listen for a steady center and a clean cutoff.',
   'Page menu → Write Program. Name it “Choir cue”, choose an owner-approved empty EXi program slot, check the destination, then OK. Reuse that one program for both choir songs.'
  );
  if(r.low){
   const pt=[keyName(r.at),keyName(r.at-1)];
   a.push('On Program Play, tap Quick Split. Select Main / Upper: the current sound stays on the left.',
    'Touch the program field under UPPER PROG; '+dial(voices[r.high]),
    'Touch Split Point; hold ENTER and play '+(r.at===60?'middle C, ':'')+pt[0]+' (MIDI '+r.at+'). '+(r.upperOctave?'Set lower Octave to +'+(r.lowerOctave||0)+' and upper Octave to '+r.upperOctave+'.':'Leave both Octave settings at +0.')+' Play '+pt[1]+' then '+pt[0]+': only the second key should switch sounds.',
    ...(r.balance?[r.balance]:[]),
    r.saveAs?'Tap Write Combination. Use the T (text) button to name it “'+r.saveAs+'”. In the destination field, choose a free USER Combination that Mark says you can use. Note its bank and number, tap OK and confirm. Leave the factory Programs alone.':'Tap Write Combination. Name it for the song, choose an owner-approved empty USER combination, verify the destination, then OK.');
   if(r.mono)a.push('In the saved COMBI open P2 Timbre Parameters → OSC. Set Force OSC Mode on the upper Simple Sine timbre (T02) to Mono; leave the organ on PRG. Page menu → Write Combination back to your new slot.');
  }
  if(r.extra)a.push(r.extra);
  return a;
 }
 function element(tag,txt,cls){
  const e=document.createElement(tag);if(txt)e.textContent=txt;if(cls)e.className=cls;return e;
 }
 function fold(summary){const d=element('details');d.append(element('summary',summary));return d;}
 function source(label,href){const a=element('a',label);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}
 function concertSetList(){
  const box=fold('Save the three show presets');
  const survives=recipes[songs['no-one-survives'][0]];
  const list=element('ol');
  const step=(action,detail)=>{const li=element('li');li.append(element('strong',action+' '),detail);list.append(li);};
  step('Prepare Mark’s sound.', 'If it is already saved, note its Program or Combination bank and number. Otherwise the Survives chart calls for '+format(voices[survives.low])+' below '+keyName(survives.at)+' and '+format(voices[survives.high])+' from '+keyName(survives.at)+' up. Use the same Quick Split procedure, both Octave fields at 0; write this to a second free Combination named “Survives”.');
  step('Choose a free Set List.', 'Press the physical SET LIST button. Tap the arrow beside the list name and select a list that Mark says is free. Tap Edit at the bottom of the screen. The pad numbers below are slots in this list, not Program numbers.');
  step('000 · Piano.', 'Tap slot 000. Above the pads, choose Type: Program. Tap Bank & Number and select '+format(voices.grand)+'. Tap the T beside Slot Name, enter “Piano” and confirm.');
  step('001 · Losing It.', 'Tap slot 001. Choose Type: Combination, then Bank & Number. Select the USER bank and number you wrote down for “Losing It”. Name the slot “Losing It”.');
  step('002 · Survives.', 'Tap slot 002. Select Mark’s saved sound by its Type and Bank & Number; name the slot “Survives”. If Mark chooses a Wurli instead of piano/vibes, use Type: Program and '+format(voices.wurli)+' here. Leave slot Transpose at +0 on all three.');
  step('Write the Set List.', 'Tap the top-right page menu → Write Set List. Name it “Solstice”, verify the destination is your chosen list, then OK and confirm. This saves the three shortcuts; it does not save edits to their sounds.');
  box.append(list,element('p','Soundcheck: open Solstice → Play. Tap Piano and play middle C; tap Losing It and play B3 then C4 to hear the split; tap Survives and play either side of C5 if using piano/vibes. Switch back to Piano and check middle C is piano again.'));
  return box;
 }
 function recipe(node,r,withTitle=true){
  node.replaceChildren();if(withTitle)node.append(element('h3',r.name));
  if(r.low||r.one){
   const dl=element('dl',null,'kronos-banks'),row=(label,key)=>dl.append(element('dt',label),element('dd',format(voices[key])));
   if(r.low){row('Through '+keyName(r.at-1),r.low);row('From '+keyName(r.at),r.high);}
   else row(r.cue?'Start from':'Program',r.one);
   node.append(dl);
   const list=element('ol');for(const s of steps(r))list.append(element('li',s));node.append(list);
   if(r.check)node.append(element('p',r.check,'kronos-check'));
  }
 }
 function available(song){return !!songs[song?.id]?.[0];}
 function show(panel,song,catalog){
  if(!available(song)||panel.dataset.song===song.id)return;
  panel.dataset.song=song.id;panel.replaceChildren();panel.scrollTop=0;
  const entry=songs[song.id],body=element('div',null,'kronos-guide');panel.append(body);
  const [main,use]=entry,showRig=song.id==='losing-it';
  body.append(element('div',showRig?'KRONOS 88 · OS 3.1.3':'KRONOS 88 · Concert','kronos-kicker'));
  body.append(element('h2',recipes[main].name),element('p',use,'kronos-role'));
  if(showRig){
   body.append(element('h3','Switch on stage'),element('p','Press SET LIST → select Solstice → Play → 4 Slots. Tap 000 Piano, 001 Losing It or 002 Survives. All three stay in view; no bank changes or laptop.'),
    element('h3','Build the Losing It split'),element('p','Start from Program mode, not Combi mode. The addresses below assume the 2014 factory sounds. If a number brings up a different name, use the magnifying glass in the Program selector and find the name instead.'));
  }
  if(song.pitchCue?.notes?.length)body.append(element('p','Starting pitches: '+song.pitchCue.notes.join(' · '),'kronos-pitches'));
  if(recipes[main].cue)body.append(element('p','Short on soundcheck time? Step 1 gives a usable stock cue. Do the remaining steps once for the drier Melete-like sound.'));
  const primary=element('div');recipe(primary,recipes[main],false);body.append(primary);
  if(showRig){
   body.append(element('h3','Soundcheck the split'),
    element('p','Lower synth (T01): COMBI → Play → Control Surface → TONE ADJ/EQ → Tone Adjust. Select T01. Start Attack, Release and Cutoff offsets at 0. If notes swell late, try Filter/Amp EG Attack Time −8. If they stop too abruptly, try Release +6. If the PA is buzzy, try Cutoff −4. These are relative offsets, not milliseconds. Let the phrase grow without slowing each attack.'),
    element('p','Upper guitar (T02): keep the pick attack, with a little grit on accents. If 078 is too dirty, try U-E 077 · Elec Guitar + Twin. For width, optional chorus on T02 only: about 0.6 Hz and 20% wet. No added tempo delay. Write Combination again to your own slot after soundcheck.'),
    concertSetList());
  }
  const alt=fold('Rehearsal alternatives');alt.hidden=true;body.append(alt);
  Promise.resolve(catalog).then(book=>{
   if(!body.isConnected)return;
   const ids=(book?.songs[song.id]||[]).filter(id=>id!==main&&id!==0&&recipes[id]);if(!ids.length)return;
   alt.hidden=false;
   const choice=element('select'),out=element('div');choice.setAttribute('aria-label','Rehearsal patch instructions');
   ids.forEach(id=>choice.add(new Option(book.patches[id].label,id)));
   choice.onchange=()=>recipe(out,recipes[choice.value]);alt.querySelector('summary').after(choice,out);choice.onchange();
  });
  if(!showRig){
   const recall=fold('Save for the show / recall on stage');
   recall.append(element('p','From the desired Program or saved Combination, go to Play → top-right page menu → Add to Set List. Choose your own Set List and Insert Slot, then OK. In SET LIST, use the page menu → Write Set List. On stage, press SET LIST, choose that list, then tap the song slot. A slot points to a sound; it does not save edits to the sound itself.'),
    element('p','On a borrowed board, confirm free destinations with its owner before writing. If none are available, audition the setup without saving. Do not reload the factory preload.'));
   body.append(recall);
  }
  const help=fold('Bank numbers and manuals');
  help.append(element('p','These are hardware matches for the concert sounds, not copies of the browser instruments. Locations use the 2014 KRONOS factory preload. If a name does not match, tap the magnifying glass on Program Play, enter part of the name, then Find. Step through matches with Next and press OK. User banks can be rearranged.'),
   source('Korg factory voice list',voiceList),' · ',source('Quick Split',params+'#page=24'),' · ',source('CX-3 controls',params+'#page=249'),' · ',source('Add to Set List',params+'#page=168'));
  if(showRig)help.append(' · ',source('Tone Adjust in a Combi',operation+'#page=88'),' · ',source('Set List slot controls',operation+'#page=139'),' · ',source('Write Set List',operation+'#page=142'),
   ' · ',source('Rush: Signals tour rig','https://cygnus-x1.net/links/rush/tourbook-signals.php'));
  body.append(help);
 }
 return {available,show};
})();
