// Soundout spellings are answer keys, not IPA. Resolve these at display time
// so a saved drill from an older build can use the same pronunciation links.
const pronunciation = (() => {
  const ipa = (symbol,article) => ({
    symbol, site:"Wikipedia", url:"https://en.wikipedia.org/wiki/"+article+"#:~:text=Audio%20sample"
  });
  // A glide + vowel needs a recording of the combination, not just its nucleus.
  // The example identifies the recorded word, not a vocabulary prompt.
  const korean = (symbol,file) => ({
    symbol, site:"Wikimedia Commons", url:"https://commons.wikimedia.org/wiki/File:"+file,
    example:file.slice(file.lastIndexOf("-")+1,file.lastIndexOf("."))
  });
  const shared = {
    e:ipa("e","Close-mid_front_unrounded_vowel"),
    i:ipa("i","Close_front_unrounded_vowel"),
    u:ipa("u","Close_back_rounded_vowel")
  };
  // Reference values: en.wikipedia.org/wiki/Help:IPA/Hebrew (modern column)
  // and en.wikipedia.org/wiki/Help:IPA/Korean. Examples vary by speaker.
  const he = {
    ...shared,
    a:ipa("ä","Open_central_unrounded_vowel"),
    o:ipa("o̞","Mid_back_rounded_vowel"),
    "'":ipa("ʔ","Glottal_stop"),
    b:ipa("b","Voiced_bilabial_plosive"),
    v:ipa("v","Voiced_labiodental_fricative"),
    g:ipa("ɡ","Voiced_velar_plosive"),
    d:ipa("d","Voiced_alveolar_plosive"),
    h:ipa("h","Voiceless_glottal_fricative"),
    z:ipa("z","Voiced_alveolar_fricative"),
    kh:ipa("χ","Voiceless_uvular_fricative"),
    t:ipa("t","Voiceless_alveolar_plosive"),
    y:ipa("j","Voiced_palatal_approximant"),
    k:ipa("k","Voiceless_velar_plosive"),
    l:ipa("l","Voiced_alveolar_lateral_approximant"),
    m:ipa("m","Voiced_bilabial_nasal"),
    n:ipa("n","Voiced_alveolar_nasal"),
    s:ipa("s","Voiceless_alveolar_fricative"),
    p:ipa("p","Voiceless_bilabial_plosive"),
    f:ipa("f","Voiceless_labiodental_fricative"),
    ts:ipa("t͡s","Voiceless_alveolar_affricate"),
    r:ipa("ʁ","Voiced_uvular_fricative"),
    sh:ipa("ʃ","Voiceless_postalveolar_fricative")
  };
  const ko = {
    ...shared,
    a:ipa("ɐ","Near-open_central_vowel"),
    eo:ipa("ʌ","Open-mid_back_unrounded_vowel"),
    o:ipa("o","Close-mid_back_rounded_vowel"),
    eu:ipa("ɯ","Close_back_unrounded_vowel"),
    ae:ipa("ɛ","Open-mid_front_unrounded_vowel"),
    ya:korean("ja","LL-Q9176_(kor)-CHK2605-야구.wav"),
    yeo:korean("jʌ","Ko-여자.oga"),
    yo:korean("jo","LL-Q9176_(kor)-CHK2605-요구르트.wav"),
    yu:korean("ju","LL-Q9176_(kor)-CHK2605-유리.wav"),
    yae:korean("jɛ","Ko-얘기.ogg"),
    ye:korean("je","LL-Q9176_(kor)-CHK2605-예.wav"),
    wa:korean("wa","LL-Q9176_(kor)-CHK2605-와.wav"),
    wae:korean("wɛ","Ko-왜.ogg"),
    oe:korean("we","LL-Q9176_(kor)-호로조-외우다.wav"),
    wo:korean("wʌ","Ko-원.oga"),
    we:korean("we","LL-Q9176_(kor)-호로조-노르웨이.wav"),
    wi:korean("wi","Ko-위.ogg"),
    ui:korean("ɰi","Ko-의자.ogg")
  };
  return (script,part) => {
    const sounds=script==="ko"?ko:script==="he"?he:null;
    return sounds && Object.hasOwn(sounds,part.sound) ? sounds[part.sound] : null;
  };
})();
if(typeof module!=="undefined") module.exports=pronunciation;
