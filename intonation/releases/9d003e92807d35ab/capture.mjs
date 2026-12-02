import {clamp, frequencyCents} from './core.mjs';

let runtime;
export class Capture {
  constructor({sample, level, failed, changed,skipSilentWindows=false}) {
    Object.assign(this, {sample, level, failed, changed,skipSilentWindows}); this.generation = 0; this.active = false;
  }
  async createWorker() {
    runtime ??= fetch(new URL('./assets/pitchy.js', import.meta.url)).then(r => {
      if (!r.ok) throw Error('Could not load the pitch detector. Reload and retry.');
      return r.text();
    }).catch(e => { runtime = null; throw e; });
    const url = URL.createObjectURL(new Blob([MeleteLivePitch.workerSource(await runtime)], {type: 'text/javascript'}));
    try { return new Worker(url); } finally { URL.revokeObjectURL(url); }
  }
  async start(device, offset) {
    this.stop(); const generation = ++this.generation;
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access needs HTTPS or localhost. Use the secure phone preview.');
    }
    try {
      // Ask for the microphone first: resume() can wait indefinitely for a
      // gesture, which would otherwise prevent the permission prompt itself.
      const stream = await navigator.mediaDevices.getUserMedia(MeleteMicrophoneCheck.rawAudioConstraints(device));
      if (generation !== this.generation) { stream.getTracks().forEach(t => t.stop()); return false; }
      this.stream = stream;
      MeleteMicrophoneCheck.verifyRawInput(stream);
      const context = this.context = new AudioContext({latencyHint: 'interactive'});
      const worker = await this.createWorker();
      if (generation !== this.generation) { worker.terminate(); return false; }
      this.channel = new MeleteLivePitch.Channel(worker,
        (r,m,c)=>{if(generation===this.generation)this.accept(r,m,c);},
        e=>{if(generation===this.generation)this.fail(e);});
      this.input = context.createMediaStreamSource(stream);
      this.analyser = context.createAnalyser(); this.analyser.fftSize = 4096;
      this.input.connect(this.analyser);
      this.buffer = new Float32Array(4096);
      this.meter = new MeleteMicrophoneCheck.Level(performance.now());
      this.track = stream.getAudioTracks()[0];
      this.track.addEventListener('ended', () => { if (generation === this.generation) this.fail(Error('Microphone disconnected. Select an input and retry.')); });
      if (this.track.readyState !== 'live') throw Error('Microphone disconnected. Select an input and retry.');
      this.interval = 10;
      const sync = () => {
        if (generation !== this.generation) return;
        if (context.state === 'running' && !this.active) {
          this.anchor=context.currentTime; this.offset=typeof offset==='function'?offset():offset;
          this.active=true; this.last=null; this.previous=null; this.poll();
        } else if (context.state !== 'running' && this.active) {
          this.offset=this.time(); this.active=false; clearTimeout(this.timer); this.channel.invalidate();
        }
        this.changed?.();
      };
      this.syncState=sync;context.onstatechange=sync;
      sync(); this.resume();
      return true;
    } catch (error) {
      if (generation !== this.generation) return false;
      this.stop(); throw error;
    }
  }
  resume() {
    const ctx=this.context;
    if(!ctx)return;
    if(ctx.state==='running'){if(!this.active)this.syncState?.();return;}
    void ctx.resume().then(()=>{if(this.context===ctx&&!this.active)this.syncState?.();})
      .catch(()=>{if(this.context===ctx)this.changed?.();});
  }
  time() { return this.active ? this.offset + Math.max(0, this.context.currentTime - this.anchor) : this.offset || 0; }
  poll() {
    if (!this.active) return;
    const context = this.context, now = context.currentTime, rate = context.sampleRate;
    if (context.state !== 'running') return;
    if (this.track.readyState !== 'live') { this.fail(Error('Microphone disconnected. Select an input and retry.')); return; }
    if (!this.channel.pending && (this.last === null || now - this.last >= 128 / rate)) {
      this.analyser.getFloatTimeDomainData(this.buffer);
      this.level(this.meter.sample(this.buffer, performance.now(), {muted: this.track.muted}));
      const duration = clamp(this.last === null ? .01 : now - this.last, .002, .06);
      const time = this.offset + now - this.anchor - this.buffer.length / (2 * rate);
      this.last = now;
      if (time >= this.offset) {
        let power = 0; for (const value of this.buffer) power += value * value;
        const frame={time,duration,audioTime:now-this.buffer.length/(2*rate),
          voiced:!this.track.muted && Math.sqrt(power/this.buffer.length)>=.001};
        if(!frame.voiced && this.skipSilentWindows)this.accept([0,0],frame,0);
        else this.channel.submit(this.buffer,{sampleRate:rate,previous:this.previous,minimum:55,maximum:4000},frame);
      }
    }
    this.timer = setTimeout(() => this.poll(), this.interval);
  }
  accept([hz, clarity], frame, cost) {
    if (!this.active) return;
    this.interval = clamp(Math.max(cost * 2, this.interval * .97), 10, 60);
    const cents = frame.voiced && clarity >= .85 && hz >= 55 && hz <= 4000 ? frequencyCents(hz) : null;
    this.previous = cents;
    this.sample({time: frame.time, duration: frame.duration, cents, signal: frame.voiced, audioTime: frame.audioTime});
  }
  fail(error) { this.failed(error); }
  stop() {
    const time = this.time(); this.offset = time;
    this.active = false; this.generation++;
    clearTimeout(this.timer); this.channel?.close(); this.channel = null;
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null;
    this.input?.disconnect(); this.input = null;
    this.analyser=null;this.buffer=null;this.meter=null;this.previous=null;
    if(this.context){this.context.onstatechange=null;void this.context.close().catch(()=>{});this.context=null;}
    this.track=null;this.syncState=null;
    return time;
  }
}

export class Metronome {
  constructor(){this.epoch=0;this.modules=new WeakMap();}
  stop(){
    this.epoch++;this.bpm=null;this.ctx=null;
    if(this.node){this.node.port.postMessage('stop');this.node.disconnect();this.node.port.close();this.node=null;}
  }
  async set(ctx,bpm){
    if(!ctx||!bpm){if(this.ctx)this.stop();return;}
    if(ctx===this.ctx&&bpm===this.bpm)return;
    const phase=this.node&&this.ctx===ctx?((ctx.currentTime-this.start)*this.bpm/60)%1:0;
    this.stop();const epoch=this.epoch;this.ctx=ctx;this.bpm=bpm;
    let module=this.modules.get(ctx);
    if(!module){module=ctx.audioWorklet.addModule(new URL('./assets/click-worklet.js',import.meta.url));this.modules.set(ctx,module);}
    try {await module;} catch(e){this.modules.delete(ctx);if(this.epoch===epoch){this.stop();throw e;}return;}
    if(this.epoch!==epoch||ctx.state!=='running')return;
    const period=60/bpm,at=ctx.currentTime+.008,offset=Math.max(0,phase)*period;
    this.start=at-offset;
    this.firstBeat=offset>1e-8?at+period-offset:at;
    this.node=new AudioWorkletNode(ctx,'recording-click',{numberOfInputs:0,numberOfOutputs:1,
      outputChannelCount:[1],processorOptions:{times:[0],accents:[false],at,offset,end:period,rate:1,loop:true}});
    this.node.connect(ctx.destination);
  }
}

export function microphoneMessage(error) {
  if (error.name === 'NotAllowedError') return 'Microphone permission denied. Allow microphone access in the browser, then retry.';
  if (error.name === 'NotFoundError') return 'No microphone found. Connect an input and retry.';
  if (error.name === 'OverconstrainedError') return 'This input is unavailable or cannot disable voice processing. Choose another microphone.';
  if (error.name === 'NotReadableError') return 'Microphone unavailable. Check its connection or whether another app is using it.';
  return error.message || 'Microphone unavailable. Choose an input and retry.';
}
