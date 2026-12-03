export const DIGITS = '0123456789ab';
export const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const DEFAULT_KEY = '024579b';
export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const HISTORY = 120;
export const METRICS = ['mean', 'median', 'within'];

export function parseKey(value) {
  if (typeof value !== 'string' || !/^[0-9ab]+$/i.test(value)) {
    throw new Error('Use a scale code containing 0-9, a, or b.');
  }
  return [...new Set(value.toLowerCase())].map(v => DIGITS.indexOf(v)).sort((a, b) => a - b);
}
export const keyCode = notes => [...new Set(notes)].sort((a, b) => a - b).map(n => DIGITS[n]).join('');
export const noteName = midi => NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
export const frequencyCents = hz => (69 + 12 * Math.log2(hz / 440)) * 100;

export function nearestNote(cents, scale) {
  if (!Number.isFinite(cents) || !scale.length) return null;
  const midi = cents / 100;
  let best = null, distance = Infinity;
  for (const pc of scale) {
    const below = Math.floor((midi - pc) / 12) * 12 + pc;
    for (const note of [below, below + 12]) {
      const error = Math.abs(cents - note * 100);
      if (error < distance || error === distance && note < best) { best = note; distance = error; }
    }
  }
  return {midi: best, error: cents - best * 100};
}

// Same grading ramp as Melete: green through 10 cents, red at 50.
export function errorColor(error) {
  const mix = clamp((Math.abs(error) - 10) / 40, 0, 1);
  return `rgb(${Math.round(32 + 223 * mix)},${Math.round(216 - 163 * mix)},${Math.round(70 - 17 * mix)})`;
}

export function readSettings(search, saved = {}) {
  const params = new URLSearchParams(search);
  const key = params.has('key') ? params.get('key') : saved.key || DEFAULT_KEY;
  let scale, error = '';
  try { scale = parseKey(key); } catch (e) { error = e.message; scale = parseKey(DEFAULT_KEY); }
  const speed = Number(params.has('speed') ? params.get('speed') : saved.speed ?? 100);
  const integer = (v, fallback, a, b) => Number.isFinite(v) ? clamp(Math.round(v), a, b) : fallback;
  return {key: error ? key : keyCode(scale), scale, error,
    speed: Number.isFinite(speed) ? clamp(Math.round(speed / 25) * 25, 25, 300) : 100,
    axis: saved.axis === 'density' ? 'density' : 'span',
    span: integer(saved.span, 24, 2, 96), density: integer(saved.density, 24, 4, 192),
    window: integer(saved.window, 10, 1, HISTORY), metrics: METRICS.filter(k => Array.isArray(saved.metrics)&&saved.metrics.includes(k)),
    click: saved.click === true, bpm: integer(saved.bpm, 90, 30, 240),
    device: typeof saved.device === 'string' ? saved.device : '',
    follow: saved.follow !== false};
}

export function shareURL(input, scale, speed) {
  const url = new URL(input);
  url.searchParams.set('key', keyCode(scale));
  if (speed !== 100) url.searchParams.set('speed', String(speed));
  else url.searchParams.delete('speed');
  return url.href;
}

export class Session {
  constructor(scale, voices=1) {
    this.histogram = new Float64Array(6001);
    this.beats = new Float64Array(8192);
    this.first=0;this.length=0;this.upper=null;this.reserveVoices(voices);
    this.reset(scale);
  }
  reserveVoices(n){
    if(n!==1&&n!==2)throw RangeError('Choose one note or double stops.');
    if(this.capacity&&(n===1||this.upper))return;
    const fixed=this.histogram.byteLength+this.beats.byteLength,stride=33+(n-1)*4;
    const cap=Math.floor((1024*1024-fixed)/stride),keep=Math.min(cap,this.length);
    // Widen the shared ring on first use, keeping the newest history even
    // across a wrapped buffer. A mono-only visit pays no extra memory cost.
    const copy=(src,Type)=>{
      const next=new Type(cap);
      if(src)for(let i=0;i<keep;i++)next[i]=src[this.index(this.length-keep+i)];
      else if(Type===Float32Array)next.fill(NaN);
      return next;
    };
    for(const name of ['times','starts','ends'])this[name]=copy(this[name],Float64Array);
    for(const name of ['pitches','errors'])this[name]=copy(this[name],Float32Array);
    this.flags=copy(this.flags,Uint8Array);
    this.upper=n===2?copy(null,Float32Array):null;
    this.first=0;this.length=keep;this.capacity=cap;this.bytes=fixed+cap*stride;
  }
  reset(scale = this.scale) {
    this.scale = scale.slice(); this.first = 0; this.length = 0; this.seconds = 0;
    this.beatHead=0;this.beatCount=0;
    this.interrupt();
  }
  setScale(scale) {
    this.scale=scale.slice();
    for(let i=0;i<this.length;i++){
      const j=this.index(i);
      this.errors[j]=nearestNote(this.pitches[j],this.scale)?.error ?? NaN;
    }
  }
  interrupt() {
    this.rawEnd = null; this.rawTime = -Infinity; this.quietStart = null;
    this.beatEpoch=null;this.lastBeat=-1;this.breakNext = true;this.newSegment=true;
  }
  get earliest() { return this.length ? this.starts[this.first] : 0; }
  index(i) { return (this.first + i) % this.capacity; }
  at(i) {
    if (i < 0 || i >= this.length) return null;
    const j = this.index(i);
    return {time:this.times[j], start:this.starts[j], end:this.ends[j],
      cents:Number.isNaN(this.pitches[j]) ? null : this.pitches[j],
      error:Number.isNaN(this.errors[j]) ? null : this.errors[j],
      breakBefore:!!(this.flags[j]&1)};
  }
  voicesAt(i){
    if(i<0||i>=this.length)return [null,null];
    const j=this.index(i),a=this.pitches[j],b=this.upper?.[j];
    return [Number.isFinite(a)?a:null,Number.isFinite(b)?b:null];
  }
  lowerBound(value, column=this.times) {
    let lo=0, hi=this.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(column[this.index(mid)]<value)lo=mid+1;else hi=mid;}
    return lo;
  }
  append({time, cents, voices, duration, signal=Number.isFinite(cents)||!!voices?.some(Number.isFinite)}, {metronome=false}={}) {
    if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0 || time < this.rawTime) return null;
    const end = time+duration/2, start = Math.max(0,this.rawEnd ?? 0,time-duration/2);
    if(end<=start)return null;
    const prevEnd=this.rawEnd, quiet=this.quietStart;
    this.rawEnd=end; this.rawTime=time;
    const gapOrigin=prevEnd ?? (this.length ? start : 0);
    // The microphone clock runs during rests. Only advance the practice clock
    // through the first half-second, including gaps between detector frames.
    const gap=Math.max(0,(quiet===null||metronome ? start : Math.min(start,quiet+.5))-gapOrigin);
    this.quietStart=signal||metronome ? null : quiet ?? start;
    const keepEnd=this.quietStart===null ? end : Math.min(end,this.quietStart+.5);
    if(keepEnd<=start+1e-10){this.breakNext=true;return null;}
    const logicalStart=this.seconds+gap, logicalEnd=logicalStart+keepEnd-start;
    const t=clamp(logicalStart+time-start,logicalStart,logicalEnd);
    const target = nearestNote(cents, this.scale);
    const sounding=!!target||!!voices?.some(Number.isFinite);
    // A rest has duration but no pitch samples. Keep its first location for
    // historical lookups; beat scheduling still receives the current time.
    if(!sounding && !this.newSegment && this.length){
      const prior=this.index(this.length-1);
      if(!(this.flags[prior]&2)){
        this.ends[prior]=logicalEnd;this.seconds=logicalEnd;this.breakNext=true;
        return {time:t,start:logicalStart,end:logicalEnd,cents:null,error:null,breakBefore:true};
      }
    }
    this.newSegment=false;
    const j=this.index(this.length);
    if(this.length===this.capacity)this.first=(this.first+1)%this.capacity;else this.length++;
    this.times[j]=t;this.starts[j]=logicalStart;this.ends[j]=logicalEnd;
    this.pitches[j]=target?cents:NaN;this.errors[j]=target?.error ?? NaN;
    if(this.upper)this.upper[j]=voices?.[1]??NaN;
    this.flags[j]=(this.breakNext?1:0)|(sounding?2:0);
    this.breakNext=!sounding||keepEnd<end;this.seconds=logicalEnd;
    return this.at(this.length-1);
  }
  recordBeats(t,audioTime,firstBeat,period,epoch){
    if(!(period>0)||!Number.isFinite(audioTime)||audioTime<firstBeat)return;
    if(this.beatEpoch!==epoch){this.beatEpoch=epoch;this.lastBeat=-1;}
    const end=Math.floor((audioTime-firstBeat)/period+1e-9),n=this.beats.length;
    // Multiple clicks can sound before the next detector callback. Map their
    // scheduled audio times, not the callback time, onto the practice clock.
    for(let i=Math.max(this.lastBeat+1,end-n+1);i<=end;i++){
      const stamp=t-(audioTime-(firstBeat+i*period)),last=this.beatCount?this.beats[(this.beatHead+this.beatCount-1)%n]:-Infinity;
      if(stamp<this.earliest||stamp<=last+1e-8)continue;
      this.beats[(this.beatHead+this.beatCount)%n]=stamp;
      if(this.beatCount===n)this.beatHead=(this.beatHead+1)%n;else this.beatCount++;
    }
    this.lastBeat=end;
  }
  *beatsBetween(from,to){
    const n=this.beats.length;let lo=0,hi=this.beatCount;from=Math.max(from,this.earliest);
    while(lo<hi){const m=(lo+hi)>>>1;if(this.beats[(this.beatHead+m)%n]<from)lo=m+1;else hi=m;}
    for(let i=lo;i<this.beatCount;i++){const t=this.beats[(this.beatHead+i)%n];if(t>to)break;yield t;}
  }
  statistics(seconds = this.seconds, windowSeconds = 10) {
    const from = seconds - clamp(windowSeconds, 1, HISTORY);
    let duration = 0, sum = 0, within = 0, median = null;
    this.histogram.fill(0);
    for (let i=this.lowerBound(from,this.ends);i<this.length;i++) {
      const j=this.index(i);
      if(this.starts[j]>=seconds)break;
      const weight=Math.min(seconds,this.ends[j])-Math.max(from,this.starts[j]);
      if(Number.isNaN(this.errors[j]) || weight<=0)continue;
      const error=Math.abs(this.errors[j]);
      duration += weight; sum += error * weight;
      if (error <= 50) within += weight;
      this.histogram[Math.min(6000, Math.round(error * 10))] += weight;
    }
    if (duration > 0) {
      let cumulative = 0;
      for (let i = 0; i < this.histogram.length; i++) {
        cumulative += this.histogram[i];
        if (cumulative >= duration / 2) { median = i / 10; break; }
      }
    }
    return {mean: duration ? sum / duration : null, median, within: duration ? 100 * within / duration : null};
  }
}

export function geometry(pixels, prefs) {
  const h = Math.max(1, pixels);
  return prefs.axis === 'density' ? {span:h / prefs.density, density:prefs.density}
    : {span:prefs.span, density:h / prefs.span};
}

// Follow the recent pitch envelope with a fixed zoom. Short octave glitches
// never become landmarks, and notes inside the guard band need no camera motion.
export class PitchCamera {
  constructor(){ this.reset(); }
  reset(){ this.center=60; this.target=60; this.first=true; this.bin=[]; this.trail=[]; }
  observe(p,t,span,lookback){
    if (!Number.isFinite(p)) { this.bin=[]; return; }
    if (this.bin.length && t-this.bin.at(-1).t>.12) this.bin=[];
    this.bin.push({p,t});
    if (t-this.bin[0].t<.14) return;
    const pitches=this.bin.map(b=>b.p).sort((a,b)=>a-b);
    const pitch=pitches[pitches.length>>1]; this.bin=[];
    this.trail.push({pitch,t});
    while(this.trail[0].t<t-Math.min(HISTORY,lookback))this.trail.shift();
    if(this.first){this.center=this.target=pitch;this.first=false;}
    const half=span*.38, low=Math.min(...this.trail.map(b=>b.pitch)), high=Math.max(...this.trail.map(b=>b.pitch));
    this.target=high-low<=2*half ? clamp(this.target,high-half,low+half)
      : clamp(this.target,pitch-half*.8,pitch+half*.8);
  }
  advance(dt,span){
    const diff=this.target-this.center;
    if(Math.abs(diff)<.005){this.center=this.target;return false;}
    const max=Math.max(16,span)*dt;
    this.center+=clamp(diff*(1-Math.exp(-dt/.48)),-max,max);
    return true;
  }
}
