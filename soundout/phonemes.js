// Resolve at playback time, not when saving a question. See clips/credits.html
// for the unmodified Wikimedia recordings and their individual licenses.
const pronunciation = (() => {
  const clip=(symbol,file,example="",highlight=0)=>({symbol,src:"clips/"+file,example,highlight});
  const shared={
    u:clip("u","u.ogg"),
    i:clip("i","i.ogg"),
    e:clip("e","e.ogg")
  };
  const he={
    ...shared,
    b:clip("b","he-b.ogg"),
    v:clip("v","he-v.ogg"),
    k:clip("k","he-k.ogg"),
    kh:clip("χ","he-kh.ogg"),
    p:clip("p","he-p.ogg"),
    f:clip("f","he-f.ogg"),
    sh:clip("ʃ","he-sh.ogg"),
    s:clip("s","he-s.ogg"),
    "'":clip("ʔ","he-glottal.ogg"),
    g:clip("ɡ","he-g.ogg"),
    d:clip("d","he-d.ogg"),
    h:clip("h","he-h.ogg"),
    z:clip("z","he-z.ogg"),
    t:clip("t","he-t.ogg"),
    y:clip("j","he-y.ogg"),
    l:clip("l","he-l.ogg"),
    m:clip("m","he-m.ogg"),
    n:clip("n","he-n.ogg"),
    ts:clip("t͡s","he-ts.ogg"),
    r:clip("ʁ","he-r.ogg"),
    a:clip("ä","he-a.ogg"),
    o:clip("o̞","he-o.ogg")
  };
  // Compound vowels use examples containing the glide, not the nucleus alone.
  const ko={
    ...shared,
    a:clip("ɐ","ko-a.ogg"),
    ya:clip("ja","ko-ya.wav","야구"),
    eo:clip("ʌ","ko-eo.ogg"),
    yeo:clip("jʌ","ko-yeo.ogg","여자"),
    o:clip("o","ko-o.ogg"),
    yo:clip("jo","ko-yo.wav","요구르트"),
    yu:clip("ju","ko-yu.wav","유리"),
    eu:clip("ɯ","ko-eu.ogg"),
    ae:clip("ɛ","ko-ae.ogg"),
    yae:clip("jɛ","ko-yae.ogg","얘기"),
    ye:clip("je","ko-ye.wav","예"),
    wa:clip("wa","ko-wa.wav","와"),
    wae:clip("wɛ","ko-wae.ogg","왜"),
    oe:clip("we","ko-oe.wav","외우다"),
    wo:clip("wʌ","ko-wo.ogg","원"),
    we:clip("we","ko-we.wav","노르웨이",2),
    wi:clip("wi","ko-wi.ogg","위"),
    ui:clip("ɰi","ko-ui.ogg","의자")
  };
  return (script,part) => {
    const sounds=script==="ko"?ko:script==="he"?he:null;
    return sounds && Object.hasOwn(sounds,part.sound) ? sounds[part.sound] : null;
  };
})();
if(typeof module!=="undefined") module.exports=pronunciation;
