// The drill scores a sound spelling, not a reversible transliteration or letter name.
const Practice = ((H) => {
  const alphabet = "א בּ ב ג גּ ד דּ ה ו ז ח ט י כּ כ ך ךּ ל מ ם נ ן ס ע פּ פ ף ףּ צ ץ ק ר שׁ שׂ ת תּ".split(" ");
  const pairs = "בּ ב כּ כ פּ פ שׁ שׂ".split(" ");
  const names = "alef bet bet gimel gimel dalet dalet he vav zayin khet tet yod kaf kaf final-kaf final-kaf lamed mem final-mem nun final-nun samekh ayin pe pe final-pe final-pe tsadi final-tsadi qof resh shin sin tav tav".split(" ");
  const quick = "שָׁלוֹם שָׁם שֵׁם סֵפֶר דָּג גַּן בַּת לֵב יוֹם יָם כֶּלֶב תּוֹדָה נְשָׁמָה מַלְכָּה חָכְמָה כַּף שַׁבָּת בֹּקֶר כְּלָבִים תַּפּוּחַ רוּחַ דֶּגֶל שָׂפָה עֵץ דָּבָר שֶׁמֶשׁ לֶחֶם צִפּוֹר כַּדּוּר מַיִם כֶּסֶף קָטָן סוּס מִכְתָּב בֵּן טַל יָד לַיְלָה סַפָּר כֹּל".split(" ").map(H.key);
  function letter(glyph) {
    const name = names[alphabet.indexOf(glyph)].replace("-", " ");
    let tip = "Consonant sound";
    if (/[בכפךף]/u.test(glyph)) tip = glyph.includes("ּ") ? "Inside dot: stop" : "No inside dot: friction";
    if (glyph[0]==="ש") tip = glyph.includes("ׁ") ? "Upper right dot" : "Upper left dot";
    if (/[גדת]/u.test(glyph)) tip = "Same sound with or without the dot";
    if (/[אע]/u.test(glyph)) tip = "Glottal stop or silent · type ' or silent";
    if (/[וי]/u.test(glyph)) tip = "As a consonant here, not a vowel letter";
    if (/[ךף]/u.test(glyph) && glyph.includes("ּ")) tip += " (rare final form)";
    return {glyph,sound:H.consonant(glyph),detail:name+" · "+tip};
  }
  const vowels = [
    ["ַ","a","pataḥ"],["ָ","a","qamats in an open syllable"],["ֶ","e","segol"],
    ["ֵ","e","tsere"],["ִ","i","ḥiriq"],["ֹ","o","ḥolam"],
    ["ֻ","u","qubuts"],["וֹ","o","ḥolam with vav"],["וּ","u","shuruq"]
  ];
  const syllables = alphabet.filter(g=>!/[אעוךםןףץ]/u.test(g)).flatMap(c=>
    vowels.map(([v,s,name])=>({glyph:(c+v).normalize("NFC"),sound:H.consonant(c)+s,
      detail:H.consonant(c)+" + "+s+" · "+name})));
  const words = [];
  for (const row of H.dictionary.values()) {
    const [glyph,sound,ipa,roman,entry] = row;
    const trace = H.align(H.parts(glyph),sound);
    if (trace) words.push({glyph,sound,trace,entry,detail:ipa+" · "+roman});
  }
  const front = quick.map(k=>words.find(c=>H.key(c.glyph)===k)).filter(Boolean);
  const decks = {pairs:pairs.map(letter), letters:alphabet.map(letter), syllables,
    words:front.concat(words.filter(c=>!front.includes(c)))};

  function matches(input,target) {
    let value = input.trim().toLowerCase().replace(/[’‘ʔ]/gu,"'");
    if (target==="'") return ["'","silent","ʾ","ʿ"].includes(value);
    if (!/^[a-záéíóúàèìòù]+(?:[-' .][a-záéíóúàèìòù]+)*$/u.test(value)) return false;
    value = value.normalize("NFD").replace(/[\p{M}\s.'-]/gu,"");
    return value === target || value.replaceAll("ch","kh").replaceAll("x","kh").replaceAll("tz","ts") === target;
  }
  // Each cycle is shuffled without replacement. The first word round starts with
  // short familiar examples. Only misses or reveals are inserted for early review.
  function order(mode,cycle,seed) {
    const list=decks[mode].map((_,i)=>i);
    let n=(seed+Math.imul(cycle,0x9e3779b9))>>>0;
    const shuffle=(a,b)=>{
      for(let i=b-1;i>a;i--){
        n=(Math.imul(1664525,n)+1013904223)>>>0;
        const j=a+Math.floor(n/4294967296*(i-a+1));
        [list[i],list[j]]=[list[j],list[i]];
      }
    };
    if(mode==="words" && !cycle) {shuffle(1,front.length);shuffle(front.length,list.length);}
    else shuffle(!cycle && mode==="pairs" ? 1 : 0,list.length);
    return list;
  }
  function create(mode) {
    const seed=Math.floor(Math.random()*4294967296);
    return {seed,index:1,current:order(mode,0,seed)[0],due:[],seen:0,correct:0,attempts:0,result:""};
  }
  function next(mode,s) {
    if(!s.result) return;
    if(s.result!=="hit" && !s.review) s.due.push([s.current,s.seen+4]);
    s.seen++;
    const n=decks[mode].length;
    s.review=Boolean(s.due.length && s.due[0][1]<=s.seen);
    if(s.review) s.current=s.due.shift()[0];
    else {
      const previous=s.current;
      do {
        s.current=order(mode,Math.floor(s.index/n),s.seed)[s.index%n]; s.index++;
      } while(s.current===previous || s.due.some(([card])=>card===s.current));
    }
    s.result="";
  }
  function grade(mode,s,answer) {
    if(s.result || (answer!==null && !answer.trim())) return;
    if(answer===null) {s.result="shown";return;}
    s.attempts++;
    s.result=matches(answer,decks[mode][s.current].sound)?"hit":"miss";
    if(s.result==="hit") s.correct++;
  }
  return {decks,create,next,grade,matches,starterCount:front.length};
})(typeof module!=="undefined" ? require("./read.js") : Hebrew);
if (typeof module!=="undefined") module.exports=Practice;
