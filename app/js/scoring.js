// Turns measurements into CLEAR / MONITOR / REMOVE.
// Each metric -> z-score vs the reference (personal baseline or population), oriented so + = worse.
// REMOVE: 2+ metrics beyond 2 SD, or both tests show a >2 SD problem, or any metric beyond 3.5 SD.
// MONITOR: 1 metric beyond 2 SD, or 2+ metrics beyond 1.5 SD.
R.score = function(m, mode, baseline){
  const rows = [];
  for(const k of Object.keys(R.LABEL)){
    if(m[k] == null || isNaN(m[k])) continue;
    const personal = mode === 'personal' && baseline && baseline[k] != null;
    const ref = personal ? baseline[k] : R.POP[k][0];
    const spread = personal ? R.POP[k][1] * 0.6 : R.POP[k][1];   // one baseline session has no spread of its own
    let z = (m[k] - ref) / spread; if(!R.HIGHER_IS_WORSE[k]) z = -z;
    rows.push({ k, v:m[k], ref, z });
  }
  const worst = keys => Math.max(-9, ...rows.filter(r => keys.includes(r.k)).map(r => r.z));
  const flags = rows.filter(r => r.z > 2).length, warns = rows.filter(r => r.z > 1.5).length;
  let status = 'CLEAR';
  if(flags >= 2 || (worst(R.PUPIL_KEYS) > 2 && worst(R.GAME_KEYS) > 2) || Math.max(...rows.map(r => r.z)) > 3.5) status = 'REMOVE';
  else if(flags >= 1 || warns >= 2) status = 'MONITOR';
  return { rows, status };
};
// Offline demo: a realistic simulated pupil curve, clearly labeled in the UI.
R.simulatePLR = function(){
  const rand = (a, b) => a + Math.random() * (b - a), fps = 60, lat = rand(0.2, 0.26), amp = rand(0.30, 0.38), tau = rand(0.2, 0.3), t = [], d = [];
  for(let i = 0; i < 4 * fps; i++){ const s = i / fps; let v = 100;
    if(s >= 1 + lat && s < 2) v = 100 * (1 - amp * (1 - Math.exp(-(s - 1 - lat) / tau)));
    else if(s >= 2){ const dmin = 100 * (1 - amp * (1 - Math.exp(-(1 - lat) / tau))); v = 100 - (100 - dmin) * Math.exp(-(s - 2) / 0.6) }
    t.push(s); d.push(v + rand(-0.6, 0.6)) }
  return { t, d, onset:1, offset:2, simulated:true, warnings:[],
    features:{ latency:lat * 1000 + rand(-8, 8), amplitude:amp * 97, mcv:amp * 100 / tau * rand(0.85, 1), mdv:rand(40, 60) } };
};
// Backend result -> the same shape as simulatePLR
R.fromApi = function(j){
  if(j._source === 'space' || j.plr !== undefined) return R.fromSpace(j);
  const f = j.features;
  return { t:j.curve.t, d:j.curve.diameter_rel, onset:j.stimulus_onset_s, offset:j.stimulus_offset_s, simulated:false, warnings:j.warnings || [], model:j.model,
    features:{ latency:f.latency_ms, amplitude:f.amplitude_pct, mcv:f.max_constr_vel_pct_s, mdv:f.max_dil_vel_pct_s } };
};
// Team pupil API (Hugging Face) result -> same shape. The API works in mm; the app scores relative sizes,
// so diameters become % of the pre-flash size and speeds %/s. null = gap (closed eye, too dark, no pupil).
R.fromSpace = function(j){
  const p = j.plr || {}, c = j.curve || { t_s:[], diameter_mm:[] }, fl = j.flash || {};
  const firstUsable = c.diameter_mm.find(v => v != null);
  const base = p.baseline_mm || firstUsable || 1;
  const rel = v => v == null ? null : 100 * v / base;
  const pct = v => v == null ? null : 100 * v / base;
  const warnings = ((j.quality && j.quality.warnings) || []).map(w => R.API_WARNINGS[w.code] || w.message_id || w.code);
  if(!j.plr && !warnings.length) warnings.push(R.API_WARNINGS.flash_not_detected);
  return { t:c.t_s, d:c.diameter_mm.map(rel), onset:fl.onset_s != null ? fl.onset_s : null, offset:fl.offset_s != null ? fl.offset_s : null,
    simulated:false, warnings, model:j.model, quality:j.quality, flashSource:fl.source || 'none',
    features: j.plr ? { latency:p.latency_ms, amplitude:p.constriction_pct, mcv:pct(p.max_constriction_velocity_mm_s), mdv:pct(p.max_dilation_velocity_mm_s) } : {} };
};
