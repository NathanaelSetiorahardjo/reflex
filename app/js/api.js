// Pupil analysis servers, tried in this order:
//   1. the team pupil API on Hugging Face (R.config.pupilApi): real U-Net model, Kelvin's input rules
//   2. our own Python backend (backend/main.py, R.config.apiBase): classical detector fallback
//   3. neither reachable: the app uses its offline demo curve (clearly labeled)
R.api = {
  available:false, model:null, source:null, space:false, local:false,

  async health(){
    const c = R.config;
    const space = c.pupilApi ? getJson(c.pupilApi + '/health', 20000) : Promise.resolve(null);   // also wakes a sleeping Space
    const local = c.apiBase !== null ? getJson(c.apiBase + '/api/health', 5000) : Promise.resolve(null);
    const [s, l] = await Promise.all([space, local]);
    this.space = !!(s && s.ok); this.local = !!(l && l.ok);
    this.available = this.space || this.local;
    this.source = this.space ? 'space' : this.local ? 'local' : null;
    this.model = this.space ? { name:s.model } : this.local ? l.model : null;
    return this.available;
  },

  // opts: { roi:{cx,cy,iris_d}, flashOnMs } (both optional). Returns {ok:true, result} or {ok:false, code, message}
  async analyze(blob, opts = {}){
    const c = R.config;
    const ext = (blob.type || '').includes('mp4') ? 'mp4' : (blob.type || '').includes('quicktime') ? 'mov' : 'webm';
    if(c.pupilApi){
      const fd = new FormData();
      fd.append('video', blob, 'eye.' + ext);
      if(opts.roi) fd.append('roi', JSON.stringify(opts.roi));
      if(opts.flashOnMs != null) fd.append('flash_on_ms', String(opts.flashOnMs));
      const r = await post(c.pupilApi + '/analyze', fd, 120000);
      if(r.ok || r.code !== 'network') return r.ok ? { ok:true, result:{ ...r.json, _source:'space' } } : r;
      // Space unreachable: fall through to our own backend
    }
    if(c.apiBase !== null && this.local){
      const fd = new FormData(); fd.append('video', blob, 'eye.' + ext);
      const r = await post(c.apiBase + '/api/analyze', fd, 120000);
      return r.ok ? { ok:true, result:{ ...r.json, _source:'local' } } : r;
    }
    return { ok:false, code:'network', message:'Could not reach the pupil server. Check the internet connection.' };
  },
};

async function getJson(url, ms){
  try{ const r = await fetch(url, { cache:'no-store', signal:timeout(ms) }); return r.ok ? await r.json() : null }catch(e){ return null }
}
async function post(url, body, ms){
  try{
    const r = await fetch(url, { method:'POST', body, signal:timeout(ms) });
    let j = null; try{ j = await r.json() }catch(e){}
    if(!r.ok || !j || j.ok === false || j.error){
      const e = (j && j.error) || {};
      return { ok:false, code:e.code || 'server', message:R.API_ERRORS[e.code] || e.message || 'The pupil server had a problem (' + r.status + ').' };
    }
    return { ok:true, json:j };
  }catch(e){ return { ok:false, code:'network', message:'Could not reach the pupil server. Check the internet connection.' } }
}
function timeout(ms){ try{ return AbortSignal.timeout(ms) }catch(e){ return undefined } }

// Plain-English versions of the API's error and warning codes (the API's own texts are Indonesian)
R.API_ERRORS = {
  file_too_large:'The video file is too large. Record a shorter clip.',
  video_unreadable:'The video could not be read. Record again or pick another MP4/WebM video.',
  video_too_long:'The video is too long. Keep it under 12 seconds.',
  too_few_frames:'The video is too short. Record at least 2 seconds.',
  video_too_dark:'The video is too dark. Turn on the flashlight or move to better light, then try again.',
  no_pupil_found:'No pupil was found. Keep the eye open, in focus and inside the guide circle.',
  bad_roi:'The guide circle position was not valid.',
};
R.API_WARNINGS = {
  low_fps:'Frame rate below 25 fps, so the reflex latency is less accurate.',
  flash_not_detected:'The flash was not seen in the video, so the light-reflex numbers could not be measured.',
  few_usable_frames:'Less than half of the frames were usable (too dark or pupil not visible).',
  pupil_jumpy:'The pupil size jumped between frames. Hold the phone steadier.',
  no_baseline:'The pupil size before the reflex could not be measured.',
  too_few_frames_after_flash:'Too few usable frames after the flash.',
  no_clear_constriction:'The pupil did not clearly get smaller after the flash.',
};
