// Use a real, silent video so Android can decode the countdown even when it
// throttles animation frames. A blob makes seeking work offline without ranges.
export class Mini {
  constructor(video,notify) {
    this.video = video;
    this.notify = notify;
    this.state = 'idle';
    this.pending = null;
    video.muted = true;
    video.addEventListener('leavepictureinpicture',()=>this.stop());
    document.addEventListener('fullscreenchange',()=>{
      if (this.state==='fullscreen' && !document.fullscreenElement && !document.pictureInPictureElement) this.stop();
    });
    video.addEventListener('enterpictureinpicture',()=>{this.state='pip';});
    video.addEventListener('playing',()=>this.sync());
    video.addEventListener('ended',()=>this.stop());
  }
  get available() {
    return !!(document.pictureInPictureEnabled && this.video.requestPictureInPicture);
  }
  async load() {
    if (!this.pending) {
      this.pending = (async()=>{
        const response = await fetch('clock.mp4');
        if (!response.ok) throw Error('Video unavailable');
        const blob = await response.blob();
        const v = this.video;
        return new Promise((resolve,reject)=>{
          v.onloadedmetadata = resolve;
          v.onerror = ()=>reject(Error('Cannot load countdown'));
          v.preload = 'auto';
          v.src = URL.createObjectURL(blob);
        });
      })().catch(error=>{this.pending=null;throw error;});
    }
    return this.pending;
  }
  sync(force=false) {
    const v = this.video;
    if (!this.deadline || !Number.isFinite(v.duration)) return;
    const t = v.duration-(this.deadline-Date.now())/1000;
    if (t>=v.duration) {this.stop();return;}
    if (force || (!v.seeking && Math.abs(t-v.currentTime)>.6)) v.currentTime = Math.max(0,t);
  }
  async show(deadline, fullscreen=false) {
    const v = this.video;
    this.deadline = deadline;
    this.state = 'opening';
    try {
      await this.load();
      if (this.deadline!==deadline) return;
      this.sync(true);
      if (!this.deadline) return;
      const playing = v.play();
      playing.catch(()=>{});
      if (!fullscreen && this.available) {
        await v.requestPictureInPicture();
        this.state='pip';
      } else if (v.requestFullscreen) {
        await v.requestFullscreen();
        this.state='fullscreen';
      } else throw Error('No floating player');
      await playing;
      if (this.deadline!==deadline) this.stop();
      else this.sync();
    } catch {
      if (this.deadline!==deadline) return;
      this.stop();
      this.notify(v.readyState ? 'Mini player unavailable. The main timer is still running.' :
        'Countdown video unavailable. Reconnect to cache it, then try Mini again.',true);
    }
  }
  stop() {
    this.state='idle';
    this.deadline=0;
    const v = this.video;
    v.pause();
    if (document.pictureInPictureElement===v) document.exitPictureInPicture().catch(()=>{});
    if (document.fullscreenElement===v) document.exitFullscreen().catch(()=>{});
  }
}
