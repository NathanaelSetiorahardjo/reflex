// Talks to the Python backend (backend/main.py).
R.api = {
  available: false, model: null,
  async health(){
    if(R.config.apiBase === null) return false;
    try{
      const r = await fetch(R.config.apiBase + '/api/health', { cache:'no-store' });
      const j = await r.json(); this.available = !!j.ok; this.model = j.model; return this.available;
    }catch(e){ this.available = false; return false }
  },
  // Returns {ok:true, result} or {ok:false, code, message}
  async analyze(blob){
    const fd = new FormData();
    const ext = (blob.type || '').includes('mp4') ? 'mp4' : (blob.type || '').includes('quicktime') ? 'mov' : 'webm';
    fd.append('video', blob, 'eye.' + ext);
    try{
      const r = await fetch(R.config.apiBase + '/api/analyze', { method:'POST', body:fd });
      const j = await r.json();
      if(!r.ok || j.error) return { ok:false, code:(j.error || {}).code || 'server', message:(j.error || {}).message || 'Server error' };
      return { ok:true, result:j };
    }catch(e){ return { ok:false, code:'network', message:'Could not reach the REFLEX server. Check the internet connection.' } }
  },
};
