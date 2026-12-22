// Screens, navigation and the assessment flow. Markup lives in index.html, styling in css/.
(function(){
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const D = R.data;
const TITLES = { newAthlete:'Athletes', pick:'Assessment', mode:'Assessment', flags:'Assessment', emergency:'Emergency', eyePrep:'Assessment', eyeTest:'Pupil reflex',
  gamePrep:'Assessment', game:'Reflex game', gameSum:'Assessment', analyzing:'Assessment', problem:'Assessment', result:'Result' };
const BACK = { newAthlete:'home', pick:'home', mode:'pick', flags:'mode', emergency:'flags', eyePrep:'flags', eyeTest:'eyePrep', gamePrep:'home', gameSum:'home', problem:'home', result:'home' };
// which step of the 4-step assessment each screen belongs to
const STEP = { flags:1, emergency:1, eyePrep:2, eyeTest:2, problem:2, gamePrep:3, game:3, gameSum:3, analyzing:4, result:4 };
const STEP_NAMES = ['', 'Step 1 of 4 · Danger signs', 'Step 2 of 4 · Pupil reflex', 'Step 3 of 4 · Reflex game', 'Step 4 of 4 · Result'];

// one assessment in progress
let cur = { athlete:null, mode:'population', baselineRun:false, video:null, cog:null, plr:null };
let backTo = null, curId = null;
const fx = R.fx, sleep = ms => new Promise(r => setTimeout(r, ms));

// dir 'back' slides the new screen in from the left, anything else from the right
function go(id, dir){
  const back = dir === 'back' || (dir !== 'fwd' && curId && BACK[curId] === id);
  document.querySelectorAll('.screen').forEach(s => { const on = s.id === id; s.classList.toggle('active', on); if(on) s.classList.toggle('from-back', back) });
  curId = id;
  const home = id === 'home';
  $('brand').style.display = home ? 'flex' : 'none'; $('themeBtn').style.display = home ? '' : 'none';
  $('title').style.display = home ? 'none' : ''; $('title').textContent = TITLES[id] || '';
  backTo = BACK[id] || null; $('backBtn').style.display = backTo ? '' : 'none';
  const st = cur.baselineRun ? 0 : (STEP[id] || 0);
  $('progressWrap').style.display = st ? '' : 'none';
  if(st){ [...$('progress').children].forEach((b, i) => b.classList.toggle('on', i < st)); $('progressLabel').textContent = STEP_NAMES[st] }
  // dim the whole phone while the athlete uses it
  document.querySelector('.phone').classList.toggle('calm', id === 'game' || id === 'gamePrep' || id === 'eyeTest');
  document.querySelector('.phone').classList.toggle('vf-on', id === 'eyeTest');   // full-screen camera: hide header and steps
  if(id !== 'eyeTest') R.camera.close();
  if(id === 'home') renderHome();
  if(id === 'pick') renderPick();
  if(id === 'emergency') fx.play('remove');
  if(id === 'problem') fx.play('error');
  document.querySelector('main').scrollTop = 0;
}
function toast(msg, sound){ const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2400); if(sound) fx.play(sound) }
function syncSound(){ const on = !fx.muted, b = $('soundBtn');
  b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Sound on. Tap to mute' : 'Sound off. Tap to turn on');
  b.querySelector('use').setAttribute('href', on ? '#i-sound' : '#i-mute') }
// numbers count up quickly instead of popping in (skipped with reduced motion)
function countUp(el, to, fmt, ms){
  if(fx.reduced() || !isFinite(to)){ el.textContent = fmt(to); return }
  const t0 = performance.now(), dur = ms || 700;
  const step = now => { const k = Math.min(1, (now - t0) / dur); el.textContent = fmt(to * (1 - Math.pow(1 - k, 3))); if(k < 1) requestAnimationFrame(step) };
  el.textContent = fmt(0); requestAnimationFrame(step);
}
const statusLabel = s => s === 'REMOVE' ? 'REMOVE FROM PLAY' : s;

// ---------------------------------------------------------------- home / athletes
function renderHome(){
  $('athleteList').innerHTML = D.athletes.map(a => `
    <div class="item" data-athlete="${a.id}"><div class="row"><div class="avatar">${esc(a.name[0])}</div><div><b>${esc(a.name)}</b><div class="muted">${esc(a.sport)}${a.pos ? ' · ' + esc(a.pos) : ''}</div></div></div>
    <span class="pill ${a.baseline ? 'tag' : ''}">${a.baseline ? 'Baseline ✓' : 'No baseline'}</span></div>`).join('') || '<p class="muted">No athletes yet. Add your team first.</p>';
  $('logCount').textContent = D.logs.length ? D.logs.length + ' total · tap one to share' : '';
  $('logList').innerHTML = D.logs.slice().reverse().slice(0, 8).map(l => `
    <div class="item" data-log="${l.time}" role="button" tabindex="0" aria-label="Share this report"><div><b>${esc(l.name)}</b><div class="muted">${new Date(l.time).toLocaleString([], { dateStyle:'medium', timeStyle:'short' })} · ${esc(l.mode)}${l.simulated ? ' · demo' : ''}</div></div><span class="pill ${l.status}">${statusLabel(l.status)}</span></div>`).join('') || '<p class="muted">No assessments yet.</p>';
  $('serverStatus').textContent = R.api.available ? 'Online · pupil model: ' + (R.api.model ? R.api.model.name : '?') : 'Offline demo · pupil curve is simulated';
}
function renderPick(){
  $('pickList').innerHTML = D.athletes.map(a => `<div class="item" data-athlete="${a.id}"><div class="row"><div class="avatar">${esc(a.name[0])}</div><b>${esc(a.name)}</b></div><span class="muted">›</span></div>`).join('');
}
function saveAthlete(){
  const name = $('aName').value.trim(); if(!name){ toast('Enter a name', 'error'); $('aName').focus(); return }
  const a = { id:Date.now(), name, age:+$('aAge').value || null, sport:$('aSport').value, pos:$('aPos').value.trim(), baseline:null };
  D.athletes.push(a); D.save(); $('aName').value = ''; $('aPos').value = ''; toast('Athlete saved', 'saved'); pickAthlete(a.id);
}
function pickAthlete(id){
  const a = cur.athlete = D.athletes.find(x => x.id === id);
  $('modeAvatar').textContent = a.name[0]; $('modeName').textContent = a.name;
  $('modeSub').textContent = a.sport + (a.age ? ' · ' + a.age + ' y' : '');
  $('perDesc').textContent = a.baseline ? `Compares against ${a.name}'s own healthy baseline.` : 'Needs a healthy baseline first. Record one before the season.';
  $('mPer').classList.toggle('disabled', !a.baseline);
  selectMode(a.baseline ? 'personal' : 'population'); go('mode');
}
function selectMode(m){
  if(m === 'personal' && !cur.athlete.baseline){ toast('No baseline yet for ' + cur.athlete.name, 'error'); return false }
  const changed = cur.mode !== m || !$(m === 'personal' ? 'mPer' : 'mPop').classList.contains('sel');
  cur.mode = m; $('mPop').classList.toggle('sel', m === 'population'); $('mPer').classList.toggle('sel', m === 'personal');
  return changed;
}

// ---------------------------------------------------------------- danger signs
let flagsOn = new Set();
function renderFlags(){
  $('flagList').innerHTML = R.RED_FLAGS.map((f, i) => `<button class="flag ${flagsOn.has(i) ? 'on' : ''}" data-flag="${i}" aria-pressed="${flagsOn.has(i)}"><span class="box"></span>${esc(f)}</button>`).join('');
  syncFlagButtons();
}
function syncFlagButtons(){ $('flagsNone').style.display = flagsOn.size ? 'none' : ''; $('flagsYes').style.display = flagsOn.size ? '' : 'none' }
// toggle in place (no re-render) so only the tapped box animates
function toggleFlag(btn){
  const i = +btn.dataset.flag, on = !flagsOn.has(i); on ? flagsOn.add(i) : flagsOn.delete(i);
  btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); syncFlagButtons(); fx.play(on ? 'on' : 'off');
}
function logEmergency(){
  const entry = { time:Date.now(), name:cur.athlete.name, athleteId:cur.athlete.id, mode:'danger signs', status:'REMOVE',
    flags:[...flagsOn].map(i => R.RED_FLAGS[i]), metrics:{} };
  D.logs.push(entry); D.save(); toast('Saved. Stay with the athlete.', 'saved'); go('home');
}

// ---------------------------------------------------------------- eye test
// HUD: one short line with a colored dot. kind: good | warn | rec | '' (neutral)
function hud(text, kind){ $('eyeHudText').textContent = text; $('eyeHud').dataset.kind = kind || '' }
const AIM = {   // live aiming feedback from R.camera.startMeter
  good:['Looks good · tap the button to record', 'good'],
  dark:['Too dark · move to better light', 'warn'],
  bright:['Too bright · move out of direct sun', 'warn'],
  shaky:['Hold the phone steady', 'warn'],
  flat:['Bring the phone closer · fill the circle with the eye', 'warn'],
};
function resetEyeUi(){
  $('eyeRing').classList.remove('ready', 'run', 'done', 'good', 'warn'); $('eyeArc').style.strokeDashoffset = 100;
  $('eyePre').textContent = ''; $('eyePre').classList.remove('on'); $('eyeRec').classList.remove('on'); $('eyeCount').textContent = '';
  $('vf').classList.remove('recording', 'counting');
}
async function openCamera(){
  if(curId !== 'eyeTest') go('eyeTest');
  resetEyeUi(); $('noCam').style.display = 'none'; $('eyeStart').disabled = false; hud('Starting camera…');
  try{
    const torch = await R.camera.open($('video'));
    $('video').classList.toggle('mirror', R.camera.mirrored());
    $('vfLight').textContent = torch ? 'Flashlight ready' : 'Screen will flash';
    $('flipBtn').hidden = !(await R.camera.canFlip());
    hud('Fit the eye inside the circle');
    R.camera.startMeter($('video'), $('eyeRing'), m => {
      if($('vf').classList.contains('counting') || $('vf').classList.contains('recording')) return;
      const [text, kind] = AIM[m.state]; hud(text, kind);
      $('eyeRing').classList.toggle('good', kind === 'good'); $('eyeRing').classList.toggle('warn', kind === 'warn');
    });
  }catch(e){
    $('noCam').style.display = 'grid'; $('flipBtn').hidden = true; $('vfLight').textContent = '';
    const why = e.name === 'NotAllowedError' ? 'Camera permission was blocked. Allow the camera for this site in the browser settings, then try again.'
      : e.name === 'InsecureContext' ? 'The camera only works on a secure (https) link. Open REFLEX from its https address.'
      : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'No camera was found on this device.'
      : 'The camera could not start (' + esc(e.name || 'error') + ').';
    $('noCam').innerHTML = `<div><b>Camera not available</b><p>${why}</p><p>You can upload a video with the button on the left, or tap the record button to continue with a simulated recording.</p></div>`;
    hud('No camera', 'warn');
  }
}
async function flipCamera(){
  if($('vf').classList.contains('recording') || $('vf').classList.contains('counting')) return;
  $('vf').classList.add('flipping'); R.camera.stopMeter();
  try{ R.camera.facing = R.camera.facing === 'user' ? 'environment' : 'user'; R.store.set('facing', R.camera.facing) }catch(e){}
  await openCamera(); setTimeout(() => $('vf').classList.remove('flipping'), 250);
}
// 3-2-1 get-ready, then 4 silent seconds of recording with a ring that fills up.
// The countdown is visual + vibration only: a sound before the flash would change pupil size.
async function recordEye(){
  const ring = $('eyeRing'), arc = $('eyeArc'), pre = $('eyePre');
  $('eyeStart').disabled = true; resetEyeUi(); ring.classList.add('ready'); $('vf').classList.add('counting');
  hud('Get ready · eye wide open, look far away');
  for(const k of [3, 2, 1]){
    pre.textContent = k; pre.classList.remove('on'); void pre.offsetWidth; pre.classList.add('on');
    fx.buzz('tick'); await sleep(800);
    if(curId !== 'eyeTest') return;                         // coach went back
  }
  pre.classList.remove('on'); pre.textContent = ''; ring.classList.remove('ready');
  ring.classList.add('run'); $('eyeRec').classList.add('on'); $('vf').classList.replace('counting', 'recording'); hud("Recording · don't blink", 'rec');
  fx.quiet(true);                                           // no sound, no vibration while recording
  R.camera.stopMeter();                                     // keep the phone's full attention on recording
  cur.videoOpts = { roi:R.camera.roi($('video'), ring), flashOnMs:R.config.flashOnMs };
  try{
    cur.video = await R.camera.record((s, f, lit) => {
      $('eyeCount').textContent = s; arc.style.strokeDashoffset = 100 - 100 * f;
      hud(lit ? 'Light on · keep the eye open' : "Recording · don't blink", 'rec');
    });
  }finally{ fx.quiet(false) }
  $('eyeRec').classList.remove('on'); $('vf').classList.remove('recording'); ring.classList.replace('run', 'done'); hud(cur.video ? 'Got it' : 'Done', 'good');
  fx.play('done'); await sleep(fx.reduced() ? 300 : 800);
  R.camera.close(); toast(cur.video ? 'Eye recorded ✓' : 'No video recorded, demo curve will be used');
  go('gamePrep');
}
function onVideoFile(e){ const f = e.target.files[0]; if(!f) return; cur.video = f; cur.videoOpts = {}; e.target.value = ''; toast('Video loaded ✓', 'saved'); go('gamePrep') }

// ---------------------------------------------------------------- game
async function startGame(){
  go('game'); $('toast').classList.remove('on'); $('arena').innerHTML = ''; $('gameProg').textContent = '';
  cur.cog = await R.game.run($('arena'), { title:t => $('gameTitle').textContent = t, progress:p => $('gameProg').textContent = p,
    bar:f => $('gameBar').style.transform = `scaleX(${f})` });
  go('gameSum');
  countUp($('sRT'), cur.cog.rtMean, v => Math.round(v) + ' ms'); countUp($('sSD'), cur.cog.rtSD, v => '±' + Math.round(v) + ' ms');
  countUp($('sAcc'), cur.cog.acc, v => Math.round(v) + '%'); countUp($('sFA'), cur.cog.fa, v => Math.round(v));
}

// ---------------------------------------------------------------- analysis
// update classes in place so only the step that just finished animates
function anaSteps(names, now){
  const L = $('anaList'), key = names.join('|');
  if(L.dataset.key !== key){ L.innerHTML = names.map(n => `<div><i></i>${esc(n)}</div>`).join(''); L.dataset.key = key }
  [...L.children].forEach((d, i) => { d.className = i < now ? 'done' : i === now ? 'now' : '' });
}
async function analyze(){
  const names = ['Tracking the pupil in every frame', 'Measuring the light reflex', 'Scoring the reflex game',
    'Comparing with ' + (cur.mode === 'personal' && !cur.baselineRun ? 'their baseline' : 'typical values')];
  go('analyzing'); anaSteps(names, 0);
  if(cur.video && (R.api.available || R.config.pupilApi)){
    const r = await R.api.analyze(cur.video, cur.videoOpts || {});
    if(!r.ok){ $('problemMsg').textContent = r.message; go('problem'); return }
    cur.plr = R.fromApi(r.result);
    // No reaction found AND the flash was never seen in the video: the light missed the eye, so there is nothing to score.
    // (If the flash was seen and the pupil still did not react, that is scored: it can be a real sign.)
    if(cur.plr.features.latency == null && cur.plr.flashSource && cur.plr.flashSource !== 'detected'){
      cur.plr = null; $('problemMsg').textContent = 'The flash was not seen on the eye, so the pupil reflex could not be measured. Move to a dimmer place, check that the light turns on, and record again.';
      go('problem'); return;
    }
    // A pupil needs roughly 200 ms to react. A near-zero latency means the eye was misread, so never score it.
    // The other way round: real pupils change by roughly 100-200 %/s at most, and start reacting while the light is still on.
    // Far beyond that, the tracker jumped between frames (blink, refocus, movement), so there is no reflex to score.
    const { latency:lat, mcv, mdv } = cur.plr.features, MAX_SPEED = 500;
    if(mcv > MAX_SPEED || mdv > MAX_SPEED || lat > 1000 * (R.config.flashOff - R.config.flashOn)){
      cur.plr = null; $('problemMsg').textContent = 'The pupil numbers from this video are not possible for a real eye, usually because of a blink, the camera refocusing or a shaky phone. This is a recording problem, not a result. Hold still and record again.';
      go('problem'); return;
    }
    if(lat != null && lat < 100){
      cur.plr = null; $('problemMsg').textContent = 'The pupil reading was not reliable. Fit the whole eye inside the circle, hold still, and record again.';
      go('problem'); return;
    }
  }else{ await sleep(700); cur.plr = R.simulatePLR() }
  for(let i = 1; i <= names.length; i++){ anaSteps(names, i); fx.play('step'); await sleep(380) }
  finish();
}
function finish(){
  const m = { rtMean:cur.cog.rtMean, rtSD:cur.cog.rtSD, acc:cur.cog.acc, ...(cur.plr ? cur.plr.features : {}) };
  if(cur.baselineRun){
    cur.athlete.baseline = m; D.save(); toast('Baseline saved for ' + cur.athlete.name, 'done'); go('home'); return;
  }
  showResult(m);
}
// status icon marks: check = clear, clock hands = keep watching, cross = remove from play
const MARKS = { CLEAR:'M15 24.5l6.5 6.5L33.5 18', MONITOR:'M24 13.5V25l7.5 4.5', REMOVE:'M17 17l14 14M31 17L17 31' };
function showResult(m){
  const { rows, status } = R.score(m, cur.mode, cur.athlete.baseline);
  $('statusBox').className = 'status ' + status; $('resMark').setAttribute('d', MARKS[status]);
  $('resWho').textContent = cur.athlete.name + ' · ' + (cur.mode === 'personal' ? 'vs personal baseline' : 'vs reference ranges');
  $('resStatus').textContent = statusLabel(status); $('resRec').textContent = R.REC[status];
  $('resWarnings').innerHTML = (cur.plr ? cur.plr.warnings : ['No eye video: result is based on the reflex game only.']).map(w => `<div class="warn">${esc(w)}</div>`).join('');
  const tbl = keys => '<tr><th>Metric</th><th>Now</th><th>' + (cur.mode === 'personal' ? 'Baseline' : 'Typical') + '</th><th></th></tr>' +
    rows.filter(r => keys.includes(r.k)).map(r => `<tr><td>${R.LABEL[r.k][0]}</td><td>${Math.round(r.v)} ${R.LABEL[r.k][1]}</td><td class="muted">${Math.round(r.ref)}</td><td class="${r.z > 1.5 ? 'flag-cell' : 'ok'}">${r.z > 2 ? '▲▲' : r.z > 1.5 ? '▲' : '✓'}</td></tr>`).join('');
  $('plrCard').style.display = cur.plr ? '' : 'none';
  if(cur.plr){
    $('plrTag').textContent = cur.plr.simulated ? 'SIMULATED · offline demo' : 'MEASURED · ' + (cur.plr.model ? (/U-Net/.test(cur.plr.model.name) ? 'U-Net model' : cur.plr.model.name) : '');
    $('plrTable').innerHTML = tbl(R.PUPIL_KEYS);
  }
  $('cogTable').innerHTML = tbl(R.GAME_KEYS);
  const entry = { time:Date.now(), name:cur.athlete.name, athleteId:cur.athlete.id, mode:cur.mode, status, metrics:m, simulated:!!(cur.plr && cur.plr.simulated),
    eye:!!cur.plr, over:rows.filter(r => r.z > 1.5).map(r => r.k) };
  D.logs.push(entry); D.save(); cur.last = entry;
  go('result');
  // the verdict sounds when its ring has finished drawing; the pupil curve then traces itself
  const r = fx.reduced();
  setTimeout(() => { if(curId === 'result') fx.play(status.toLowerCase()) }, r ? 0 : 520);
  if(cur.plr) animatePLR(cur.plr, r ? 0 : 650, r ? 0 : 1100);
}
function animatePLR(p, delay, ms){
  const id = animatePLR.id = (animatePLR.id || 0) + 1;
  if(!ms){ drawPLR(p, 1); return }
  drawPLR(p, 0); const t0 = performance.now() + delay;
  const step = now => { if(id !== animatePLR.id) return; const k = Math.max(0, Math.min(1, (now - t0) / ms));
    drawPLR(p, k); if(k < 1) requestAnimationFrame(step) };
  requestAnimationFrame(step);
}
// frac (0-1): how much of the curve to draw, left to right
function drawPLR(p, frac){
  const c = $('plrChart'), g = c.getContext('2d'), W = c.width, H = c.height, pad = 40, css = getComputedStyle(document.documentElement);
  const col = n => css.getPropertyValue(n).trim();
  const T = Math.max(4, p.t[p.t.length - 1] || 4), lo = Math.min(55, ...p.d.filter(v => v != null)) - 3;
  const x = t => pad + (t / T) * (W - pad - 10), y = v => 10 + (105 - v) / (105 - lo) * (H - pad - 10);
  g.clearRect(0, 0, W, H); g.font = '20px ' + col('--font');
  if(p.onset != null){ g.fillStyle = col('--panel-2'); g.fillRect(x(p.onset), 10, x(p.offset != null ? p.offset : T) - x(p.onset), H - pad - 10);
    g.fillStyle = col('--muted'); g.fillText('light on', x(p.onset) + 8, 34) }
  g.strokeStyle = col('--line'); g.lineWidth = 1; g.fillStyle = col('--muted');
  [100, 80, 60].filter(v => v > lo).forEach(v => { g.beginPath(); g.moveTo(pad, y(v)); g.lineTo(W - 10, y(v)); g.stroke(); g.fillText(v + '%', 0, y(v) + 6) });
  for(let t = 0; t <= T; t++) g.fillText(t + 's', x(t) - 8, H - 10);
  const tEnd = (frac == null ? 1 : frac) * p.t[p.t.length - 1];
  g.strokeStyle = col('--chart'); g.lineWidth = 4; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath();
  let hx = null, hy = null, pen = false;              // null = gap (no usable frame): lift the pen, never draw 0
  for(let i = 0; i < p.t.length && p.t[i] <= tEnd; i++){
    if(p.d[i] == null){ pen = false; continue }
    hx = x(p.t[i]); hy = y(p.d[i]); pen ? g.lineTo(hx, hy) : g.moveTo(hx, hy); pen = true;
  }
  g.stroke();
  if(frac < 1 && hx != null){ g.fillStyle = col('--chart'); g.beginPath(); g.arc(hx, hy, 7, 0, 7); g.fill() }
}
function reportText(e){
  const M = e.metrics || {}, val = k => M[k] == null ? 'not measured' : Math.round(M[k]) + ' ' + R.LABEL[k][1];
  const lines = keys => keys.map(k => `- ${R.LABEL[k][0]}: ${val(k)}${over.includes(k) ? '  <-- flagged' : ''}`).join('\n');
  const over = e.over || (e.mode === 'population' ? R.score(M, 'population').rows.filter(r => r.z > 1.5).map(r => r.k) : []);
  const eye = R.PUPIL_KEYS.some(k => M[k] != null);
  return `REFLEX screening report\nAthlete: ${e.name}\nTime: ${new Date(e.time).toLocaleString()}\nMode: ${e.mode}\nResult: ${statusLabel(e.status)}\n` +
    (e.mode === 'danger signs' ? `Danger signs: ${(e.flags || []).join(', ')}\n`
      : `Eye test${e.simulated ? ' (simulated)' : ''}:\n${eye ? lines(R.PUPIL_KEYS) : '- not measured'}\nReflex game:\n${lines(R.GAME_KEYS)}\n`) +
    `Recommendation: ${R.REC[e.status]}\nNote: screening aid only, not a medical diagnosis.`;
}
async function share(entry){
  const e = entry || cur.last; if(!e) return; const txt = reportText(e);
  try{ if(navigator.share){ await navigator.share({ title:'REFLEX report', text:txt }); return } }catch(err){}
  try{ await navigator.clipboard.writeText(txt); toast('Report copied') }catch(err){ toast('Could not share') }
}

// ---------------------------------------------------------------- wiring
const actions = {
  back: () => go(backTo || 'home', 'back'),
  start: () => go('pick'),
  saveAthlete, openCamera, recordEye, flipCamera, startGame, analyze, share,
  beginTests: () => { cur.baselineRun = false; cur.video = null; cur.plr = null; flagsOn = new Set(); renderFlags(); go('flags') },
  flagsNone: () => go('eyePrep'),
  flagsYes: () => go('emergency'),
  logEmergency,
  toggleSound: () => { fx.setMuted(!fx.muted); syncSound(); toast(fx.muted ? 'Sound off' : 'Sound on') },
  toggleTheme: () => { const root = document.documentElement, dark = getComputedStyle(root).getPropertyValue('--bg').trim().toLowerCase() === '#0a161b';
    root.dataset.theme = dark ? 'light' : 'dark'; R.store.set('theme', root.dataset.theme) },
  beginBaseline: () => { cur.baselineRun = true; cur.video = null; cur.plr = null; toast('Baseline: athlete must be healthy and rested'); go('eyePrep') },
  retryEye: () => { cur.video = null; go('eyePrep') },
  continueWithout: () => { cur.plr = null; finish() },
  tour: () => R.onboard.open(),
};
document.addEventListener('click', e => {
  // soft press sound for plain buttons; choices, flags and the sound toggle have their own
  const pressed = e.target.tagName !== 'INPUT' && e.target.closest('button, a.btn, label.btn, .item[data-athlete]');
  if(pressed && !pressed.disabled && !pressed.matches('[data-flag], [data-mode], #soundBtn, .choice.disabled')) fx.play('tap');
  const a = e.target.closest('[data-action]'); if(a){ actions[a.dataset.action](); return }
  const g = e.target.closest('[data-go]'); if(g){ go(g.dataset.go); return }
  const m = e.target.closest('[data-mode]'); if(m){ if(selectMode(m.dataset.mode)) fx.play('select'); return }
  const at = e.target.closest('[data-athlete]'); if(at){ pickAthlete(+at.dataset.athlete); return }
  const lg = e.target.closest('[data-log]'); if(lg){ share(D.logs.find(l => l.time === +lg.dataset.log)); return }
  const fl = e.target.closest('[data-flag]'); if(fl){ toggleFlag(fl); return }
});
document.querySelectorAll('.video-pick').forEach(i => i.addEventListener('change', onVideoFile));
syncSound();
go('home');
R.onboard.open();                               // every launch starts with the walkthrough; Skip / Get started goes home
R.api.health().then(() => renderHome());
})();
