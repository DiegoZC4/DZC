// Resolve at playback time, not when saving a question. See clips/credits.html
// for sources, edits and the individual recording licenses.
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
  // Several letters share an accepted spelling but have distinct recordings.
  const ja={
    "あ":clip("a","ja-a.ogg"), "い":clip("i","ja-i.ogg"), "う":clip("ɯ","ja-u.ogg"),
    "え":clip("e","ja-e.ogg"), "お":clip("o","ja-o.ogg"),
    "か":clip("ka","ja-ka.ogg"), "き":clip("kʲi","ja-ki.ogg"), "く":clip("kɯ","ja-ku.ogg"),
    "け":clip("ke","ja-ke.ogg"), "こ":clip("ko","ja-ko.ogg"), "さ":clip("sa","ja-sa.ogg"),
    "し":clip("ɕi","ja-shi.ogg"), "す":clip("sɯ","ja-su.ogg"), "せ":clip("se","ja-se.ogg"),
    "そ":clip("so","ja-so.ogg"), "た":clip("ta","ja-ta.ogg"), "ち":clip("tɕi","ja-ti.ogg"),
    "つ":clip("tsɯ","ja-tsu.ogg"), "て":clip("te","ja-te.ogg"), "と":clip("to","ja-to.ogg"),
    "な":clip("na","ja-na.ogg"), "に":clip("ɲi","ja-ni.ogg"), "ぬ":clip("nɯ","ja-nu.ogg"),
    "ね":clip("ne","ja-ne.ogg"), "の":clip("no","ja-no.ogg"), "は":clip("ha","ja-ha.ogg"),
    "ひ":clip("çi","ja-hi.ogg"), "ふ":clip("ɸɯ","ja-hu.ogg"), "へ":clip("he","ja-he.ogg"),
    "ほ":clip("ho","ja-ho.ogg"), "ま":clip("ma","ja-ma.ogg"), "み":clip("mʲi","ja-mi.ogg"),
    "む":clip("mɯ","ja-mu.ogg"), "め":clip("me","ja-me.ogg"), "も":clip("mo","ja-mo.ogg"),
    "や":clip("ja","ja-ya.ogg"), "ゆ":clip("jɯ","ja-yu.ogg"), "よ":clip("jo","ja-yo.ogg"),
    "ら":clip("ɾa","ja-ra.ogg"), "り":clip("ɾʲi","ja-ri.ogg"), "る":clip("ɾɯ","ja-ru.ogg"),
    "れ":clip("ɾe","ja-re.ogg"), "ろ":clip("ɾo","ja-ro.ogg"), "わ":clip("wa","ja-wa.ogg"),
    "を":clip("o","ja-wo.ogg"), "ん":clip("ɴ","ja-n.ogg"),
    "が":clip("ɡa","ja-ga.ogg"), "ぎ":clip("ɡʲi","ja-gi.ogg"), "ぐ":clip("ɡɯ","ja-gu.ogg"),
    "げ":clip("ɡe","ja-ge.ogg"), "ご":clip("ɡo","ja-go.ogg"), "ざ":clip("dza","ja-za.ogg"),
    "じ":clip("dʑi","ja-zi.ogg"), "ず":clip("dzɯ","ja-zu.ogg"), "ぜ":clip("dze","ja-ze.ogg"),
    "ぞ":clip("dzo","ja-zo.ogg"), "だ":clip("da","ja-da.ogg"), "ぢ":clip("dʑi","ja-di.ogg"),
    "づ":clip("dzɯ","ja-du.ogg"), "で":clip("de","ja-de.ogg"), "ど":clip("do","ja-do.ogg"),
    "ば":clip("ba","ja-ba.ogg"), "び":clip("bʲi","ja-bi.ogg"), "ぶ":clip("bɯ","ja-bu.ogg"),
    "べ":clip("be","ja-be.ogg"), "ぼ":clip("bo","ja-bo.ogg"), "ぱ":clip("pa","ja-pa.ogg"),
    "ぴ":clip("pʲi","ja-pi.ogg"), "ぷ":clip("pɯ","ja-pu.ogg"), "ぺ":clip("pe","ja-pe.ogg"),
    "ぽ":clip("po","ja-po.ogg"),
    "きゃ":clip("kʲa","ja-kya.ogg"), "きゅ":clip("kʲɯ","ja-kyu.ogg"), "きょ":clip("kʲo","ja-kyo.ogg"),
    "しゃ":clip("ɕa","ja-sha.ogg"), "しゅ":clip("ɕɯ","ja-shu.ogg"), "しょ":clip("ɕo","ja-sho.ogg"),
    "ちゃ":clip("tɕa","ja-cha.ogg"), "ちゅ":clip("tɕɯ","ja-chu.ogg"), "ちょ":clip("tɕo","ja-cho.ogg"),
    "にゃ":clip("ɲa","ja-nya.ogg"), "にゅ":clip("ɲɯ","ja-nyu.ogg"), "にょ":clip("ɲo","ja-nyo.ogg"),
    "ひゃ":clip("ça","ja-hya.ogg"), "ひゅ":clip("çɯ","ja-hyu.ogg"), "ひょ":clip("ço","ja-hyo.ogg"),
    "みゃ":clip("mʲa","ja-mya.ogg"), "みゅ":clip("mʲɯ","ja-myu.ogg"), "みょ":clip("mʲo","ja-myo.ogg"),
    "りゃ":clip("ɾʲa","ja-rya.ogg"), "りゅ":clip("ɾʲɯ","ja-ryu.ogg"), "りょ":clip("ɾʲo","ja-ryo.ogg"),
    "ぎゃ":clip("ɡʲa","ja-gya.ogg"), "ぎゅ":clip("ɡʲɯ","ja-gyu.ogg"), "ぎょ":clip("ɡʲo","ja-gyo.ogg"),
    "じゃ":clip("dʑa","ja-ja.ogg"), "じゅ":clip("dʑɯ","ja-ju.ogg"), "じょ":clip("dʑo","ja-jo.ogg"),
    "びゃ":clip("bʲa","ja-bya.ogg"), "びゅ":clip("bʲɯ","ja-byu.ogg"), "びょ":clip("bʲo","ja-byo.ogg"),
    "ぴゃ":clip("pʲa","ja-pya.ogg"), "ぴゅ":clip("pʲɯ","ja-pyu.ogg"), "ぴょ":clip("pʲo","ja-pyo.ogg")
  };
  const hi={
    "अ":clip("ə","hi-a.ogg"), "आ":clip("aː","hi-aa.ogg"), "इ":clip("ɪ","hi-i.ogg"),
    "ई":clip("iː","hi-ii.ogg"), "उ":clip("ʊ","hi-u.ogg"), "ऊ":clip("uː","hi-uu.ogg"),
    "ए":clip("eː","hi-e.ogg"), "ऐ":clip("ɛː","hi-ai.ogg"), "ओ":clip("oː","hi-o.ogg"),
    "औ":clip("ɔː","hi-au.ogg"), "ऋ":clip("ɾɪ","hi-ri.ogg"),
    "क":clip("kə","hi-ka.ogg"), "ख":clip("kʰə","hi-kha.ogg"), "ग":clip("ɡə","hi-ga.ogg"),
    "घ":clip("ɡʱə","hi-gha.ogg"), "ङ":clip("ŋə","hi-nga.ogg"), "च":clip("tʃə","hi-cha.ogg"),
    "छ":clip("tʃʰə","hi-chha.ogg"), "ज":clip("dʒə","hi-ja.ogg"), "झ":clip("dʒʱə","hi-jha.ogg"),
    "ञ":clip("ɲə","hi-nya.ogg"), "ट":clip("ʈə","hi-retro-ta.ogg"), "ठ":clip("ʈʰə","hi-retro-tha.ogg"),
    "ड":clip("ɖə","hi-retro-da.ogg"), "ढ":clip("ɖʱə","hi-retro-dha.ogg"), "ण":clip("ɳə","hi-retro-na.ogg"),
    "त":clip("t̪ə","hi-ta.ogg"), "थ":clip("t̪ʰə","hi-tha.ogg"), "द":clip("d̪ə","hi-da.ogg"),
    "ध":clip("d̪ʱə","hi-dha.ogg"), "न":clip("nə","hi-na.ogg"), "प":clip("pə","hi-pa.ogg"),
    "फ":clip("pʰə","hi-pha.ogg"), "ब":clip("bə","hi-ba.ogg"), "भ":clip("bʱə","hi-bha.ogg"),
    "म":clip("mə","hi-ma.ogg"),
    "य":clip("jə","hi-ya.ogg"), "र":clip("ɾə","hi-ra.ogg"), "ल":clip("lə","hi-la.ogg"),
    "व":clip("ʋə","hi-va.ogg"), "श":clip("ʃə","hi-sha.ogg"), "ष":clip("ʃə","hi-ssha.ogg"),
    "स":clip("sə","hi-sa.ogg"), "ह":clip("ɦə","hi-ha.ogg")
  };
  const koConsonants={
    "ㄱ":clip("k","ko-g.ogg","가"), "ㄴ":clip("n","ko-n.ogg","나"),
    "ㄷ":clip("t","ko-d.ogg","다"), "ㄹ":clip("ɾ","ko-r.ogg","라디오"),
    "ㅁ":clip("m","ko-m.ogg","말"), "ㅂ":clip("p","ko-b.ogg","발"),
    "ㅅ":clip("s","ko-s.ogg","사"), "ㅇ":clip("∅","ko-silent.ogg","아"),
    "ㅈ":clip("tɕ","ko-j.ogg","저"), "ㅊ":clip("tɕʰ","ko-ch.ogg","차"),
    "ㅋ":clip("kʰ","ko-k.ogg","칼"), "ㅌ":clip("tʰ","ko-t.ogg","터"),
    "ㅍ":clip("pʰ","ko-p.ogg","피"), "ㅎ":clip("h","ko-h.ogg","한"),
    "ㄲ":clip("k͈","ko-kk.ogg","꿀"), "ㄸ":clip("t͈","ko-tt.ogg","땀"),
    "ㅃ":clip("p͈","ko-pp.ogg","빵"), "ㅆ":clip("s͈","ko-ss.ogg","쌀"),
    "ㅉ":clip("tɕ͈","ko-jj.ogg","쪽"),
    "endㄱ":clip("k̚","ko-end-k.ogg","책"), "endㄴ":clip("n","ko-end-n.ogg","안"),
    "endㄷ":clip("t̚","ko-end-t.ogg","곧"), "endㄹ":clip("l","ko-end-l.ogg","물"),
    "endㅁ":clip("m","ko-end-m.ogg","몸"), "endㅂ":clip("p̚","ko-end-p.ogg","입"),
    "endㅇ":clip("ŋ","ko-end-ng.ogg","공")
  };
  const vowelSigns={"ा":"आ","ि":"इ","ी":"ई","ु":"उ","ू":"ऊ","े":"ए","ै":"ऐ","ो":"ओ","ौ":"औ","ृ":"ऋ"};
  return (script,part) => {
    const {id,sound}=part;
    switch(script){
      case "ja": return ja[id]??null;
      case "hi": return hi[vowelSigns[id]??id]??null;
      case "ko": return koConsonants[id]??ko[sound]??null;
      case "he": return he[sound]??null;
      default: return null;
    }
  };
})();
if(typeof module!=="undefined") module.exports=pronunciation;
