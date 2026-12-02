export const intervals = [
  {step: 3, name: 'Minor third', ratio: [6, 5]}, {step: 4, name: 'Major third', ratio: [5, 4]},
  {step: 5, name: 'Perfect fourth', ratio: [4, 3]}, {step: 7, name: 'Perfect fifth', ratio: [3, 2]},
  {step: 8, name: 'Minor sixth', ratio: [8, 5]}, {step: 9, name: 'Major sixth', ratio: [5, 3]},
];
const names = ['C','C\u266f','D','E\u266d','E','F','F\u266f','G','A\u266d','A','B\u266d','B'];
function pitch(hz, a4, target) {
  const midi = 69 + 12 * Math.log2(hz / a4);
  const key = target ?? Math.round(midi);
  return {label: names[(key % 12 + 12) % 12] + (Math.floor(key / 12) - 1), key, hz, cents: (midi-key)*100};
}
export function readings(frequencies, {mode = 'pure', interval = 'auto', a4 = 440} = {}) {
  const [lo, hi] = frequencies;
  const lower = lo ? pitch(lo, a4) : null, upper = hi ? pitch(hi, a4) : null;
  if (!upper) return {lower, upper: null, relation: lower ? 'One note' : '', ratio: ''};
  const heard = 1200 * Math.log2(hi / lo);
  const steps = Math.round(heard / 100);
  const chosen = mode === 'notes' || interval === 'auto' ? steps : Number(interval);
  const spec = intervals.find(s => s.step === chosen % 12);
  const octaves = Math.floor(chosen / 12);
  const name = spec ? (octaves ? spec.name + ' + octave' : spec.name) : 'Two notes';
  if (mode === 'notes') return {lower, upper, relation: name, ratio: ''};
  const ratio = spec ? [spec.ratio[0] * 2**octaves, spec.ratio[1]] : null;
  const error = ratio ? heard - 1200 * Math.log2(ratio[0] / ratio[1]) : null;
  const lockedMismatch = interval !== 'auto' && Math.abs(error) > 80;
  if (!ratio || lockedMismatch) {
    return {lower, upper: {...upper, cents: null}, relation: lockedMismatch ? 'Different interval' : 'No pure target', ratio: ''};
  }
  return {lower, upper: {...pitch(hi, a4, lower.key + chosen), cents: error}, relation: name, ratio: ratio.join(':')};
}

export function pairFrom(result) {
  if (!result?.primary) return [];
  const pitches = [result.primary, result.secondary].filter(Boolean);
  // A sub-G phantom in a reported pair is not a played lower violin string.
  if (pitches.some(p => !Number.isFinite(p.frequency) || !Number.isFinite(p.confidence) ||
    p.frequency < 185 || p.frequency > 4200 || p.confidence < (pitches.length === 2 ? .68 : .82))) return [];
  return pitches.map(p => p.frequency).sort((a,b) => a-b);
}
const same = (a,b) => a.length === b.length && a.every((f,i) => Math.abs(1200*Math.log2(f/b[i])) < 70);
export class PairTracker {
  reset() { this.notes=[]; this.candidate=[]; this.last=-Infinity; this.hits=0; }
  constructor() { this.reset(); }
  push(result, time) {
    const incoming = pairFrom(result);
    if (time-this.last > .16) this.notes=[];
    if (incoming.length && same(incoming,this.notes)) {
      this.notes=this.notes.map((f,i) => Math.exp(.45*Math.log(f)+.55*Math.log(incoming[i])));
      this.last=time; this.hits=0;
    } else if (incoming.length) {
      this.hits = same(incoming,this.candidate) ? this.hits+1 : 1;
      if (this.hits>=2) { this.notes=incoming; this.last=time; this.hits=0; }
    } else { this.hits=0; }
    this.candidate=incoming;
    return this.notes;
  }
}
