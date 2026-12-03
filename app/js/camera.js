// Camera, flashlight and recording of the 4-second eye video.
R.camera = {
  stream:null, track:null, chunks:[], recorder:null,
  async open(videoEl){
    this.stream = await navigator.mediaDevices.getUserMedia({ video:{ facingMode:{ ideal:'environment' }, frameRate:{ ideal:60 }, width:{ ideal:1280 } }, audio:false });
    videoEl.srcObject = this.stream; this.track = this.stream.getVideoTracks()[0];
    return this.hasTorch();
  },
  hasTorch(){ try{ return !!(this.track && this.track.getCapabilities && this.track.getCapabilities().torch) }catch(e){ return false } },
  async light(on){
    if(this.hasTorch()){ try{ await this.track.applyConstraints({ advanced:[{ torch:on }] }); return }catch(e){} }
    document.getElementById('flashOverlay').style.opacity = on ? 1 : 0;   // fallback: screen flash
  },
  // Records cfg.recordSeconds; flash between flashOn and flashOff. onTick(secondsLeft). Resolves a Blob or null.
  async record(onTick){
    const c = R.config; this.chunks = [];
    try{
      if(this.stream && window.MediaRecorder){
        this.recorder = new MediaRecorder(this.stream);
        this.recorder.ondataavailable = e => { if(e.data && e.data.size) this.chunks.push(e.data) };
        this.recorder.start(250);
      }
    }catch(e){ this.recorder = null }
    const t0 = performance.now(); let lit = false;
    await new Promise(res => { const tick = () => {
      const t = (performance.now() - t0) / 1000; onTick(Math.max(0, Math.ceil(c.recordSeconds - t)));
      const want = t >= c.flashOn && t < c.flashOff; if(want !== lit){ lit = want; this.light(want) }
      t < c.recordSeconds ? requestAnimationFrame(tick) : res();
    }; tick() });
    await this.light(false);
    if(this.recorder && this.recorder.state === 'recording') await new Promise(r => { this.recorder.onstop = r; this.recorder.stop() });
    return this.chunks.length ? new Blob(this.chunks, { type:this.chunks[0].type || 'video/webm' }) : null;
  },
  close(){ if(this.stream){ this.stream.getTracks().forEach(t => t.stop()); this.stream = null; this.track = null } document.getElementById('flashOverlay').style.opacity = 0 },
};
