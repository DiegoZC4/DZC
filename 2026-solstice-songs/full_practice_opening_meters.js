/* First counted bar, not a tempo map. BPM counts unit; grouping counts denominator notes.
 * The UI overlays MeleteFullPracticeClick.liveTempos unless openingOverride is true. */
(function(root){
'use strict';
const openings={
 'the-circle':{meter:[4,4],bpm:116,unit:'quarter',
  source:"Taylor's banjo reference opens with four beats from 0.67 to 2.74 s. Live, let the violin play freely until the shuffle bow cues the band."},
 'autumn':{meter:[3,4],bpm:48,unit:'quarter',
  source:'The Autumn choir score marks quarter = 48 in bar 1. The starting chord is a pitch cue; follow the conductor into three.'},
 'old-devil-time':{meter:[12,8],bpm:71,unit:'dotted quarter',grouping:[3,3,3,3],ticksPerBar:4,
  source:"Pete Seeger's opening guitar bar has four dotted beats in 3.37 s. The live chart fits three picked eighth notes into each beat."},
 'hymn-to-breaking-strain':{meter:[4,4],bpm:72,unit:'quarter',
  source:'Leave the violin and clipped guitar chords free. Count four from verse 1; that bar takes 3.34 s in the 2019 Solstice reference.'},
 'losing-it':{meter:[5,8],bpm:258,unit:'eighth',grouping:[3,2],
  source:'Rush studio intro: five even eighth notes from 0.268 to 1.4304 s. Count three, then two, on the opening synth figure.'},
 'bold-orion':{meter:[4,4],bpm:73,unit:'quarter',
  source:"Leo Kretzner's picked intro is in four. The reference pace uses its first full bar at the show's 75% playback speed."},
 'who-by-fire':{meter:[4,4],bpm:62,unit:'quarter',openingOverride:true,
  source:'Follow the guitar after the free violin handoff. In the Dec 4 rehearsal the picking takes 7.72 s for eight quarter beats; the verse is faster.'},
 'no-one-survives':{meter:[4,4],bpm:76,unit:'quarter',
  source:"Release the lone piano chord. Bass and violin start the first charted bar (m3); it runs from 8.46 to 11.60 s in the Daniel Kahn reference."},
 'auld-lang-syne':{meter:[6,8],bpm:40,unit:'dotted quarter',grouping:[3,3],
  source:"James Taylor's piano intro is in two: beats at 0.40 and 1.90 s, then the next downbeat at 3.40 s."},
 'songs-stay-sung':{meter:[3,2],bpm:67,unit:'half',
  source:"After the fingerstyle intro, cue the trio's sung pickup. Count three half notes in the first full bar; Windborne's rubato opening is a tempo guide."},
 'the-seed':{meter:[7,4],bpm:60,unit:'quarter',grouping:[3,4],
  source:'The Seed choir score marks quarter = 60 in bar 1. The choir practice grouping is three quarters, then four.'},
 'ballad-of-smallpox-gone':{meter:[4,4],bpm:121,unit:'quarter',
  source:'Play the two-bar turnaround as the live intro. The Bay 2024 reference opens with four quarters in 1.99 s.'},
 'here-comes-the-sun':{meter:[4,4],bpm:129,unit:'quarter',
  source:'The Beatles guitar intro is in four, with the first note on beat two. The opening quarters are about 0.466 s apart.'},
 'a-toast-for-unknown-heroes':{meter:[4,4],bpm:101,unit:'quarter',
  source:"Cue the singer's pickup with Mark on fingerstyle guitar. Solar Sailors' first full verse bar has four quarters in about 2.38 s."},
 'brighter-than-today':{meter:[4,4],bpm:53,unit:'quarter',
  source:'The Bay 2025 reference gives one piano bar of about 4.54 s. Use it as a starting pace for the four-bar live vamp.'},
 'timber-hearth':{meter:[6,8],bpm:64,unit:'dotted quarter',grouping:[3,3],
  source:'The guitar score marks the solo 4/4 intro freely. At the first band entrance (m9), it marks dotted quarter = 64; count two beats per bar.'}
};
root.MeleteOpeningMeters=openings;
if(typeof module!=='undefined')module.exports=openings;
})(globalThis);
