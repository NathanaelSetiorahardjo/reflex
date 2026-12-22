// Camera, flashlight and recording of the 4-second eye video.
R.camera = {
  stream:null, track:null, chunks:[], recorder:null, meterId:0,
  facing:R.store.get('facing', 'environment'),     // 'environment' = back camera (coach holds the phone), 'user' = selfie
  async open(videoEl){
    if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
      const e = new Error('insecure'); e.name = window.isSecureContext ? 'NotSupportedError' : 'InsecureContext'; throw e;
    }
    this.close();
    this.stream = await navigator.mediaDevices.getUserMedia({ video:{ facingMode:{ ideal:this.facing }, frameRate:{ ideal:60 }, width:{ ideal:1280 } }, audio:false });
    videoEl.srcObject = this.stream; this.track = this.stream.getVideoTracks()[0];
    // what the browser actually gave us (laptops only have a front camera)
    const s = this.track.getSettings ? this.track.getSettings() : {};
    this.actualFacing = s.facingMode || (this.facing === 'user' ? 'user' : 'unknown');
    try{ await videoEl.play() }catch(e){}
    return this.hasTorch();
  },
  async canFlip(){
    try{ const d = await navigator.mediaDevices.enumerateDevices(); return d.filter(x => x.kind === 'videoinput').length > 1 }catch(e){ return false }
  },
  mirrored(){ return this.actualFacing === 'user' || (this.actualFacing === 'unknown' && this.facing === 'user') },
  hasTorch(){ try{ return !!(this.track && this.track.getCapabilities && this.track.getCapabilities().torch) }catch(e){ return false } },
  async light(on){
    if(this.hasTorch()){ try{ await this.track.applyConstraints({ advanced:[{ torch:on }] }); return }catch(e){} }
    document.getElementById('flashOverlay').style.opacity = on ? 1 : 0;   // fallback: screen flash
  },
  // Records cfg.recordSeconds; flash between flashOn and flashOff.
  // onTick(secondsLeft, fractionDone, lightOn) runs every frame. Resolves a Blob or null.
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
      const t = (performance.now() - t0) / 1000;
      const want = t >= c.flashOn && t < c.flashOff; if(want !== lit){ lit = want; this.light(want) }
      onTick(Math.max(0, Math.ceil(c.recordSeconds - t)), Math.min(1, t / c.recordSeconds), lit);
      t < c.recordSeconds ? requestAnimationFrame(tick) : res();
    }; tick() });
    await this.light(false);
    if(this.recorder && this.recorder.state === 'recording') await new Promise(r => { this.recorder.onstop = r; this.recorder.stop() });
    return this.chunks.length ? new Blob(this.chunks, { type:this.chunks[0].type || 'video/webm' }) : null;
  },
  // Where the guide circle sits in the recorded video, in the API's units: centre as a fraction of width/height,
  // iris diameter as a fraction of the shorter side. The coach fits the whole eye in the circle, and the iris
  // is about 40% of the eye's width, so iris_d ≈ 0.4 × circle diameter.
  roi(videoEl, ringEl){
    const r = this.ringInVideo(videoEl, ringEl); if(!r) return null;
    const clamp = (v, a, b) => Math.round(Math.min(b, Math.max(a, v)) * 1000) / 1000;
    let cx = r.cx / r.vw; if(this.mirrored()) cx = 1 - cx;                   // preview is mirrored, the recording is not
    return { cx:clamp(cx, 0, 1), cy:clamp(r.cy / r.vh, 0, 1), iris_d:clamp(0.4 * r.d / Math.min(r.vw, r.vh), 0.05, 1) };
  },
  // The guide circle in video pixels: centre (cx, cy) and diameter d, undoing object-fit: cover.
  ringInVideo(videoEl, ringEl){
    const vw = videoEl.videoWidth, vh = videoEl.videoHeight; if(!vw || !vh) return null;
    const box = videoEl.getBoundingClientRect(), ring = ringEl.getBoundingClientRect();
    const s = Math.max(box.width / vw, box.height / vh);                    // object-fit: cover scale
    const ox = (box.width - vw * s) / 2, oy = (box.height - vh * s) / 2;    // cropped-off margins (negative)
    return { vw, vh, cx:((ring.left + ring.width / 2 - box.left) - ox) / s, cy:((ring.top + ring.height / 2 - box.top) - oy) / s, d:ring.width / s };
  },
  // Live aiming help while the coach lines up the eye: samples the inside of the circle ~5 times a second
  // and reports brightness, contrast and movement. Stops on stopMeter() or when the camera closes.
  // Only reads pixels on this phone; nothing is sent anywhere.
  startMeter(videoEl, ringEl, cb){
    const id = ++this.meterId, N = 48, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d', { willReadFrequently:true }); let prev = null;
    const tick = () => {
      if(id !== this.meterId || !this.stream) return;
      const r = this.ringInVideo(videoEl, ringEl);
      if(r && videoEl.readyState >= 2){
        const side = r.d * 0.8;
        g.drawImage(videoEl, r.cx - side / 2, r.cy - side / 2, side, side, 0, 0, N, N);
        const px = g.getImageData(0, 0, N, N).data, lum = new Float32Array(N * N);
        let sum = 0; for(let i = 0; i < N * N; i++){ const v = 0.299 * px[4*i] + 0.587 * px[4*i+1] + 0.114 * px[4*i+2]; lum[i] = v; sum += v }
        const mean = sum / (N * N); let sq = 0, mv = 0;
        for(let i = 0; i < N * N; i++){ sq += (lum[i] - mean) ** 2; if(prev) mv += Math.abs(lum[i] - prev[i]) }
        const contrast = Math.sqrt(sq / (N * N)), motion = prev ? mv / (N * N) : 0; prev = lum;
        let state = 'good';
        if(mean < 45) state = 'dark'; else if(mean > 215) state = 'bright';
        else if(motion > 14) state = 'shaky'; else if(contrast < 14) state = 'flat';
        cb({ state, mean, contrast, motion });
      }
      setTimeout(tick, 200);
    };
    tick();
  },
  stopMeter(){ this.meterId++ },
  close(){ this.stopMeter(); if(this.stream){ this.stream.getTracks().forEach(t => t.stop()); this.stream = null; this.track = null } document.getElementById('flashOverlay').style.opacity = 0 },
};
