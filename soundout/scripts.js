// A block is a visible grapheme. Its sounds are graded separately when possible.
const Scripts = ((H) => {
  const list = s => s.trim().split(/\s+/u);
  const block = (glyph,...parts) => ({glyph, parts:parts.filter(Boolean)});
  const card = blocks => ({blocks, text:blocks.map(b=>b.glyph).join("")});
  const sound = b => b.parts.map(p=>p.sound).join("");
  const pick = a => a[Math.floor(Math.random()*a.length)];
  function script(name,lang,guide) {
    const symbols = [], byId = new Map(), words = [];
    function add(group,glyph,reading,id=glyph) {
      if (byId.has(id)) throw Error("Duplicate symbol: "+id);
      const [sound,...alts] = reading.split("/");
      const part = {id,glyph,sound,alts,group};
      symbols.push(part);
      byId.set(id,part);
      return part;
    }
    function row(group,glyphs,readings) {
      const letters = typeof glyphs==="string" ? [...glyphs] : glyphs;
      const values = list(readings);
      if (letters.length!==values.length) throw Error(group);
      return letters.map((g,i)=>add(group,g,values[i]));
    }
    function get(id) {
      if (!byId.has(id)) throw Error(name+": missing "+id);
      return byId.get(id);
    }
    const single = p => block(p.glyph,p);
    return {name,lang,guide,symbols,words,add,row,get,single,combine:()=>single(pick(symbols))};
  }

  const ja = script("Hiragana","ja",[
    "Each basic kana is one beat. Vowels are a, i, u, e, o, as in Spanish. Read し as shi, ち as chi, つ as tsu, ふ as fu. Japanese r is a light tap.",
    "Dots change the sound: か ka becomes が ga. A small や, ゆ or よ joins the preceding kana: きゃ is kya, not kiya. For を, o and wo both work.",
    "These are standalone readings, not sentence particles. Spell out each vowel, including repeats. Spaces and hyphens are optional."
  ]);
  ja.row("Vowels","あいうえお","a i u e o");
  ja.row("K · S · T","かきくけこさしすせそたちつてと","ka ki ku ke ko sa shi/si su se so ta chi/ti tsu/tu te to");
  ja.row("N · H · M","なにぬねのはひふへほまみむめも","na ni nu ne no ha hi fu/hu he ho ma mi mu me mo");
  ja.row("Y · R · W · N","やゆよらりるれろわをん","ya yu yo ra ri ru re ro wa o/wo n");
  ja.row("Voiced","がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ",
    "ga gi gu ge go za ji/zi zu ze zo da ji/di zu/du de do ba bi bu be bo pa pi pu pe po");
  for (const root of list("き:ky し:sh ち:ch に:ny ひ:hy み:my り:ry ぎ:gy じ:j び:by ぴ:py")) {
    const [glyph,prefix]=root.split(":");
    [..."ゃゅょ"].forEach((y,i)=>ja.add("Combinations",glyph+y,prefix+"auo"[i]));
  }
  for (const word of list(`
    あい あお あさ あき あめ あし あたま いぬ いえ いす いし いけ いろ いと うみ うた うし うま うえ えき えがお おと おか おに
    かさ かお かに かみ かぜ きく きた くま くも くち くるま けむり こえ こころ さかな さくら しお しま しろ すし すな せかい そら
    たこ たまご たな ちず つき つめ てがみ とり なつ なまえ にく ねこ のり はな はる ひと ひる ふね ふゆ ほし ほん まち みず むし
    めがね もり やま ゆき ゆめ よる りす わに りんご みかん でんわ げんき ごはん てんき だいがく かばん とけい にほん うさぎ すずめ
    じかん おちゃ じしょ でんしゃ しゃしん きゃく やさい ぎんこう だんご ひゃく あした きのう はし いちご ふく えんぴつ
  `)) ja.words.push(card(word.match(/.[ゃゅょ]?/gu).map(g=>ja.single(ja.get(g)))));

  const ko = script("Hangul","ko",[
    "A syllable block has an initial and a vowel, sometimes a final below. Read left to right or top to bottom: ㄴ + ㅏ = 나 (na), ㄴ + ㅜ = 누 (nu).",
    "Initial ㅇ is silent (type - or silent). At the bottom ㅇ is ng. Initial ㄹ is a tap, written r; final ㄹ is l. The basic g, d, b sounds can sound closer to k, t, p at the start.",
    "Use Korean romanization: eo for ㅓ, eu for ㅡ, ae for ㅐ. Double letters mark tense consonants. 시 is written si (shi also works). Words avoid complex sound changes."
  ]);
  // Hangul composition uses the standard Unicode L, V and T indices, not lesson order.
  const initials=[..."ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"], vowels=[..."ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"];
  const finals=[..." ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"];
  const ki=ko.row("Initials","ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ","g/k n d/t r/l m b/p s -/silent j ch k t p h");
  const kv=ko.row("Vowels","ㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ","a ya eo yeo o yo u yu eu i");
  ko.row("Tense","ㄲㄸㅃㅆㅉ","kk tt pp ss jj");
  ko.row("More vowels","ㅐㅒㅔㅖㅘㅙㅚㅝㅞㅟㅢ","ae yae e ye wa wae oe/we wo we wi ui");
  for(const [i,g] of [..."ㄱㄴㄷㄹㅁㅂㅇ"].entries()) ko.add("Finals",g,list("k n t l m p ng")[i],"end"+g);
  function korean(glyph) {
    const n=glyph.charCodeAt(0)-0xac00, l=initials[Math.floor(n/588)], v=vowels[Math.floor(n/28)%21], t=n%28;
    let initial=l==="ㅇ"?null:ko.get(l);
    if(l==="ㅅ" && v==="ㅣ") initial={...initial,alts:["sh"]};
    return block(glyph,initial,ko.get(v),t && ko.get("end"+finals[t]));
  }
  ko.combine=()=>korean(String.fromCharCode(0xac00+28*(21*initials.indexOf(pick(ki).glyph)+vowels.indexOf(pick(kv).glyph))));
  for (const word of list(`
    나 너 소 비 눈 산 강 문 물 달 밤 별 봄 말 손 발 길 김 방 밥 공 빵 곰
    나무 바다 하늘 구름 바람 고기 가수 가방 고구마 고모 나라 누나 다리 도시 라디오 마리 머리 모자 미소 바지 보리 부모 사과 사람 사랑 서리 소리 수박 우유 오이 우리 유리 이름 아이 오리 여우 야구 여름 겨울 지도 지구 치마 친구 코 피아노 하루 하나 한글 한국 한강 서울 우산 구두 기차 아기 아빠 엄마 토끼 바나나 포도 이마 나비 고양이
  `)) ko.words.push(card([...word].map(korean)));

  const hi=script("Hindi","hi",[
    "Devanagari is an abugida. A consonant carries a short a, like the first a in about: क ka. A mark replaces it: का kaa, कि ki, कु ku. The i mark appears to the left but sounds after the consonant.",
    "Use aa, ii, uu for long vowels (ee and oo also work for ii and uu). The h in kh, gh, th, dh, ph, bh marks a puff of air. च is ch. ट and ड curl the tongue back; त and द touch the teeth. The keyboard accepts t and d for both pairs.",
    "The dotted circle holds a vowel sign in isolation. Words use spoken forms: मन is man, not mana. The last inherent a often drops. Roman spellings here are reading aids, not translations."
  ]);
  const hv=hi.row("Vowels","अआइईउऊएऐओऔऋ","a aa i ii/ee u uu/oo e ai o au ri");
  const hc=hi.row("Stops","कखगघङचछजझञटठडढणतथदधनपफबभम",
    "ka kha ga gha nga cha chha ja jha nya ta tha da dha na ta tha da dha na pa pha ba bha ma");
  hc.push(...hi.row("More consonants","यरलवशषसह","ya ra la va/wa sha sha sa ha"));
  const marks=[..."ािीुूेैोौृ"];
  for (let i=0;i<marks.length;i++) hi.add("Vowel signs","◌"+marks[i],[hv[i+1].sound,...hv[i+1].alts].join("/"),marks[i]);
  function hindi(g,drop=false) {
    if(hv.some(v=>v.glyph===g)) return hi.single(hi.get(g));
    const c=hi.get(g[0]);
    if(!drop && !g[1]) return hi.single(c);
    const stem={...c,sound:c.sound.slice(0,-1),alts:c.alts.map(a=>a.slice(0,-1))};
    return block(g,stem,g[1] && hi.get(g[1]));
  }
  hi.combine=()=>hindi(pick(hc.filter(c=>!"ङञण".includes(c.glyph))).glyph+pick(["",...marks.slice(0,-1)]));
  // Explicitly marked spoken readings keep schwa deletion out of the generator.
  for (const row of list(`
    जल:jal मन:man घर:ghar वन:van कम:kam बस:bas दस:das हम:ham फल:phal कल:kal हल:hal नल:nal सब:sab
    नाम:naam रात:raat दिन:din दिल:dil आग:aag आम:aam आप:aap आज:aaj आठ:aath एक:ek और:aur साथ:saath हाथ:haath
    लाल:laal बाल:baal बात:baat काम:kaam कान:kaan दाल:daal दूध:duudh धूप:dhuup फूल:phuul साल:saal नीला:niilaa
    काला:kaalaa माला:maalaa खाना:khaanaa गाना:gaanaa जाना:jaanaa पानी:paanii रानी:raanii नानी:naanii राजा:raajaa
    माता:maataa पिता:pitaa नदी:nadii हवा:havaa चाय:chaay खेल:khel मेल:mel रेल:rel देश:desh खूब:khuub ठीक:thiik
    किताब:kitaab कमल:kamal नमक:namak नगर:nagar गगन:gagan कलम:kalam कदम:kadam गरम:garam
    समय:samay आदमी:aadmii सपना:sapnaa कमरा:kamraa भारत:bhaarat बादल:baadal बाग:baag दुकान:dukaan साबुन:saabun
    केला:kelaa मेरा:meraa दो:do तीन:tiin चार:chaar सात:saat नौ:nau सौ:sau सोना:sonaa मोर:mor रोटी:rotii
    दही:dahii बकरी:bakrii धन:dhan
  `)) {
    const [word,reading]=row.split(":");
    const glyphs=word.match(/.[ािीुूेैोौृ]?/gu);
    function match(i,rest) {
      if(i===glyphs.length) return rest==="" ? [] : null;
      for(const drop of [false,true]) {
        const b=hindi(glyphs[i],drop), s=sound(b);
        if(!rest.startsWith(s)) continue;
        const tail=match(i+1,rest.slice(s.length));
        if(tail) return [b,...tail];
      }
    }
    const blocks=match(0,reading);
    if(!blocks) throw Error("Hindi reading: "+word);
    hi.words.push(card(blocks));
  }

  const he=script("Hebrew","he",[
    "Read from right to left, then type from left to right. Use a, e, i, o, u as in Spanish. ח כ ך share x, צ ץ share c, שׁ is sh and שׂ is s.",
    "A dot changes ב כ פ from v x f to b k p. Alef and ayin can be silent or a glottal stop: use ' or silent in isolation. Vav and yod can help spell a vowel.",
    "An accent marks the stressed vowel: שָׁלוֹם is shalóm. Accents and glottal stops are optional when typing words.",
    "Words have vowel points and a Modern Israeli dictionary reading. A sheva can be silent or e, a qamats can be a or o. Silent letters in words are not graded separately."
  ]);
  for (const [group,str] of [
    ["Dot pairs","בּ ב כּ כ פּ פ שׁ שׂ"],["Consonants","א ג ד ה ו ז ח ט י ל מ נ ס ע צ ק ר ת"],
    ["Final forms","ך ם ן ף ץ"],["Other forms","גּ דּ תּ ךּ ףּ"]
  ]) for (const g of list(str)) {
    const s=H.consonant(g);
    he.add(group,g,({"'":"'/silent",kh:"x/kh/ch",ts:"c/ts/tz"})[s]||s);
  }
  const points=list("ַ ָ ֶ ֵ ִ ֹ ֻ וֹ וּ");
  points.forEach((m,i)=>he.add("Vowels",m.length===1?"◌"+m:m,"aaeeiouou"[i],m));
  for(const [m,s] of [["ֱ","e"],["ֲ","a"],["ֳ","o"],["ׇ","o"]]) he.add("More vowels","◌"+m,s,m);
  function hebrew(g,s) {
    if(!s) return block(g);
    if(g==="וֹ"||g==="וּ") return block(g,he.get(g));
    let c=g.replace(/[\u05b0-\u05bb\u05c7]/gu,"");
    if(!/[בכפךףגדת]/u.test(c)) c=c.replace("ּ","");
    const consonant=he.get(c), mark=g.match(/[\u05b0-\u05bb\u05c7]/u)?.[0];
    const part=consonant.sound==="'"?null:consonant;
    if(!mark||s===part?.sound) return block(g,part);
    const vowelSound=s.replace(part?.sound||"","");
    // Sheva and qamats in context are not a test of an isolated vowel.
    const vowel=mark==="ְ" || he.get(mark).sound!==vowelSound ? {sound:vowelSound,alts:[]} : he.get(mark);
    return part && s.startsWith(part.sound) ? block(g,part,vowel) : block(g,vowel,part);
  }
  const onsets=list("בּ ב ג ד ה ז ח ט י כּ כ ל מ נ ס פּ פ צ ק ר שׁ שׂ ת");
  he.combine=()=>{
    const c=he.get(pick(onsets)),v=he.get(pick(points));
    return block((c.glyph+v.id).normalize("NFC"),c,v);
  };
  // Fill gaps in the source IPA and resolve stress conflicts for these pointed
  // forms. The source dictionary and its alignment spellings stay untouched.
  const ipaCorrections={
    "אוֹרֵז":"oˈʁez", "בְּמוֹ":"beˈmo", "בָּתַר":"baˈtaʁ", "בּוֹרֵא":"boˈʁe",
    "בִּשְׁגָגָה":"biʃɡaˈɡa", "גְּלִידָה":"ɡliˈda", "הִתְלַקֵּחַ":"hit.laˈke.aχ",
    "הֶלְחֵם":"helˈχem", "הַשֵּׁם":"haˈʃem", "זָחַל":"zaˈχal", "זָכַר":"zaˈχaʁ",
    "כָּחַל":"kaˈχal", "לִבִּי":"liˈbi", "לִשְׁמֹר":"liʃˈmoʁ", "מָחַק":"maˈχak",
    "סִילַבּוּס":"ˈsilabus", "פְּרָטִי":"pʁaˈti", "קְשִׁישָׁה":"kʃiˈʃa"
  };
  function annotateHebrew(q,source){
    let ipa=(ipaCorrections[q.text]||source.slice(1,-1)).replaceAll("r","ʁ").replaceAll("x","χ").replaceAll("y","j");
    if(/[צץ]/u.test(q.text)) ipa=ipa.replaceAll("ts","t͡s");
    q.ipa="/"+ipa+"/";
    // Vowels correspond in order even when sh spans two keys, a letter
    // is silent, or a final vowel is pronounced before its consonant.
    const vowels=[...ipa.matchAll(/[aeiou]/g)];
    const stress=ipa.indexOf("ˈ");
    const stressed=stress<0?null:vowels.find(v=>v.index>stress);
    if(!stressed&&vowels.length>1) throw Error("Missing Hebrew stress: "+q.text);
    let index=0;
    for(const b of q.blocks){
      b.reading=sound(b).replace(/[aeiou]/g,v=>{
        const match=vowels[index++];
        if(match?.[0]!==v) throw Error("Hebrew vowel mismatch: "+q.text);
        const stop=ipa[match.index-1]==="ʔ"?"'":"";
        return stop+(vowels.length>1&&match===stressed?(v+"\u0301").normalize("NFC"):v);
      });
    }
    // Internal apostrophes are optional separators in the drill engine.
    // Accept an initial one too, without changing the shared vowel symbol.
    if(ipa.startsWith("ʔ")){
      const parts=q.blocks.find(b=>b.parts.length).parts;
      const first=parts[0];
      parts[0]={...first,alts:[...first.alts,"'"+first.sound]};
    }
  }
  for(const [word,reading,ipa] of H.dictionary.values()){
    const trace=H.align(H.parts(word),reading);
    if(!trace) continue;
    // Convert only within a single Hebrew letter: ת followed by שׂ is t+s, not צ.
    const question=card(trace.map(([g,s])=>{
      const latin=s.replace("kh","x").replace("ts","c");
      const b=hebrew(g,latin);
      if(sound(b)!==latin) throw Error("Hebrew reading: "+word);
      return b;
    }));
    annotateHebrew(question,ipa);
    he.words.push(question);
  }

  const morse=script("Morse","en",[
    "A dot lasts one unit, a dash three. Leave one unit inside a letter and three between letters. Listen for the rhythm of each whole character.",
    "The answer is the decoded letter, digit or word. E is a single dot; T is a single dash. The headphones switch hides the written pattern for listening practice."
  ]);
  const codes=list(".- -... -.-. -.. . ..-. --. .... .. .--- -.- .-.. -- -. --- .--. --.- .-. ... - ..- ...- .-- -..- -.-- --.. ----- .---- ..--- ...-- ....- ..... -.... --... ---.. ----.");
  for(const c of "etianmsurwdkgohvfblpjxcyzq1234567890"){
    const code=codes["abcdefghijklmnopqrstuvwxyz0123456789".indexOf(c)];
    morse.add(/\d/.test(c)?"Digits":code.length<=2?"Short signals":code.length===3?"Three marks":"Four marks",code,c,c);
  }
  for(const w of list(`
    go up to it me on no so us hi we my in do is an as at if by be ok
    sos red sun day sea sky win out top map key pen box fox zip tin car cat van run end fly air oak jam one two six ten
    test wave rock code ship line land home star moon rain snow five time call lamp blue word fish kite west east next rose jump
    radio sunny light water north south space quick music zebra quiet hello world morse train green night stone paper field
  `)){
    const blocks=[...w].map(c=>morse.single(morse.get(c)));
    morse.words.push({blocks,text:blocks.map(b=>b.glyph).join(" ")});
  }
  return {ja,ko,he,hi,morse};
})(typeof module!=="undefined" ? require("./read.js") : Hebrew);
if(typeof module!=="undefined") module.exports=Scripts;
