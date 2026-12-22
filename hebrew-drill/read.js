// Modern Israeli reading, in keyboard-friendly Latin letters. Run: node read.js שָׁלוֹם
// Text is already in reading order in memory. Never reverse it.
const Hebrew = (() => {
  const sounds = {
    א:"'", ב:"v", ג:"g", ד:"d", ה:"h", ו:"v", ז:"z", ח:"kh", ט:"t", י:"y", כ:"kh", ך:"kh",
    ל:"l", מ:"m", ם:"m", נ:"n", ן:"n", ס:"s", ע:"'", פ:"f", ף:"f", צ:"ts", ץ:"ts", ק:"k", ר:"r", ת:"t"
  };
  const stops = {ב:"b", כ:"k", ך:"k", פ:"p", ף:"p"};
  const marks = {"ְ":"(e)", "ֱ":"e", "ֲ":"a", "ֳ":"o", "ִ":"i", "ֵ":"e", "ֶ":"e",
                 "ַ":"a", "ָ":"a", "ֹ":"o", "ֺ":"o", "ֻ":"u", "ׇ":"o"};
  const clean = s => s.trim().normalize("NFD").replace(/[\u0591-\u05af\u05bd\u05bf\u200e\u200f]/gu,"");
  function consonant(group) {
    const letter = group[0];
    if (letter === "ש") return group.includes("ׁ") ? "sh" : group.includes("ׂ") ? "s" : "?";
    if (group.includes("ּ") && stops[letter]) return stops[letter];
    return sounds[letter] ?? "?";
  }
  // A point belongs to the preceding letter. Keep alternatives where spelling falls short.
  function parts(input) {
    const text = clean(input);
    const groups = text.match(/[א-ת][\u05b0-\u05bc\u05c1\u05c2\u05c7]*/gu) ?? [];
    if (!groups.length || groups.join("") !== text) return [];
    return groups.map((group,i) => {
      const mark = [...group].find(ch => ch in marks);
      let c = consonant(group), v = marks[mark] ?? "";
      if (group === "וֹ" || group === "וּ") return [group,group === "וֹ" ? "o" : "u"];
      if (group === "י" && /[ִֵ]/u.test(groups[i-1] ?? "")) return [group,""];
      if ((c === "'" && (mark || groups.length > 1)) || (group === "ה" && groups.length > 1 && i === groups.length-1)) c = "";
      if (i === groups.length-1 && i > 0 && /[חע]/u.test(group) && mark === "ַ") return [group,"a"+c];
      if (mark === "ְ") return [group,c,c+"e"];
      if (mark === "ָ") return [group,c+"a",c+"o"];
      return [group,c+v];
    });
  }
  // Align against a separately recorded dictionary answer, never derive a grading key by guessing.
  function align(parts,answer) {
    function step(i,rest) {
      if (i === parts.length) return rest === "" ? [] : null;
      const [glyph,...sounds] = parts[i];
      for (const sound of sounds) if (rest.startsWith(sound)) {
        const tail = step(i+1,rest.slice(sound.length));
        if (tail) return [[glyph,sound],...tail];
      }
      return null;
    }
    return step(0,answer);
  }
  const key = s => clean(s).replaceAll("ׇ","ָ");
  const entries = typeof require === "function" && typeof module !== "undefined" ? require("./words.js") : ISRAELI_WORDS;
  const dictionary = new Map(entries.map(row=>[key(row[0]),row]));
  function read(input) {
    const text = clean(input), groups = parts(text);
    if (!groups.length) return {error:"Enter one Hebrew letter or pointed word."};
    const row = dictionary.get(key(text));
    if (row && (!text.includes("ׇ") || align(groups,row[1]))) {
      return {sound:row[1], source:"dictionary", row, trace:align(groups,row[1])};
    }
    if (groups.length > 1 && !/[\u05b0-\u05bb\u05c7]|וּ/u.test(text)) return {error:"This word needs vowel marks."};
    if (groups.some(p=>p[1].includes("?"))) return {error:"Add the shin or sin dot to ש."};
    const sound = groups.map(([g,a,b])=> b == null ? a : g.includes("ְ") ? a+"(e)" : a.slice(0,-1)+"[a/o]").join("");
    return {sound, source:groups.length===1 && !/[\u05b0-\u05bb\u05c7]|וּ/u.test(text) ? "letter" : "estimate"};
  }
  return {consonant, parts, align, read, clean, key, dictionary};
})();
if (typeof module !== "undefined") {
  module.exports = Hebrew;
  if (require.main === module) for (const text of process.argv.slice(2)) {
    const result = Hebrew.read(text);
    console.log(text, "→", result.error || result.sound+"  ("+result.source+")");
  }
}
