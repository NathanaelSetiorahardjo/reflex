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
let backTo = null;

function go(id){
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  const home = id === 'home';
  $('brand').style.display = home ? 'flex' : 'none'; $('themeBtn').style.display = home ? '' : 'none';
  $('title').style.display = home ? 'none' : ''; $('title').textContent = TITLES[id] || '';
  backTo = BACK[id] || null; $('backBtn').style.display = backTo ? '' : 'none';
  const st = cur.baselineRun ? 0 : (STEP[id] || 0);
  $('progressWrap').style.display = st ? '' : 'none';
  if(st){ [...$('progress').children].forEach((b, i) => b.classList.toggle('on', i < st)); $('progressLabel').textContent = STEP_NAMES[st] }
  // dim the whole phone while the athlete uses it
  document.querySelector('.phone').classList.toggle('calm', id === 'game' || id === 'gamePrep' || id === 'eyeTest');
  if(id !== 'eyeTest') R.camera.close();
  if(id === 'home') renderHome();
  if(id === 'pick') renderPick();
  document.querySelector('main').scrollTop = 0;
}
function toast(msg){ const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2400) }
const statusLabel = s => s === 'REMOVE' ? 'REMOVE FROM PLAY' : s;

// ---------------------------------------------------------------- home / athletes
function renderHome(){
  $('athleteList').innerHTML = D.athletes.map(a => `
    <div class="item" data-athlete="${a.id}"><div class="row"><div class="avatar">${esc(a.name[0])}</div><div><b>${esc(a.name)}</b><div class="muted">${esc(a.sport)}${a.pos ? ' · ' + esc(a.pos) : ''}</div></div></div>
    <span class="pill ${a.baseline ? 'tag' : ''}">${a.baseline ? 'Baseline ✓' : 'No baseline'}</span></div>`).join('') || '<p class="muted">No athletes yet. Add your team first.</p>';
  $('logCount').textContent = D.logs.length ? D.logs.length + ' total' : '';
  $('logList').innerHTML = D.logs.slice().reverse().slice(0, 8).map(l => `
    <div class="item"><div><b>${esc(l.name)}</b><div class="muted">${new Date(l.time).toLocaleString([], { dateStyle:'medium', timeStyle:'short' })} · ${esc(l.mode)}${l.simulated ? ' · demo' : ''}</div></div><span class="pill ${l.status}">${statusLabel(l.status)}</span></div>`).join('') || '<p class="muted">No assessments yet.</p>';
  $('serverStatus').textContent = R.api.available ? 'Online · pupil model: ' + (R.api.model ? R.api.model.name : '?') : 'Offline demo · pupil curve is simulated';
}
function renderPick(){
  $('pickList').innerHTML = D.athletes.map(a => `<div class="item" data-athlete="${a.id}"><div class="row"><div class="avatar">${esc(a.name[0])}</div><b>${esc(a.name)}</b></div><span class="muted">›</span></div>`).join('');
}
function saveAthlete(){
  const name = $('aName').value.trim(); if(!name){ toast('Enter a name'); return }
  const a = { id:Date.now(), name, age:+$('aAge').value || null, sport:$('aSport').value, pos:$('aPos').value.trim(), baseline:null };
  D.athletes.push(a); D.save(); $('aName').value = ''; $('aPos').value = ''; toast('Athlete saved'); pickAthlete(a.id);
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
  if(m === 'personal' && !cur.athlete.baseline){ toast('No baseline yet for ' + cur.athlete.name); return }
  cur.mode = m; $('mPop').classList.toggle('sel', m === 'population'); $('mPer').classList.toggle('sel', m === 'personal');
}

// ---------------------------------------------------------------- danger signs
let flagsOn = new Set();
function renderFlags(){
  $('flagList').innerHTML = R.RED_FLAGS.map((f, i) => `<button class="flag ${flagsOn.has(i) ? 'on' : ''}" data-flag="${i}"><span class="box"></span>${esc(f)}</button>`).join('');
  $('flagsNone').style.display = flagsOn.size ? 'none' : ''; $('flagsYes').style.display = flagsOn.size ? '' : 'none';
}
function logEmergency(){
  const entry = { time:Date.now(), name:cur.athlete.name, athleteId:cur.athlete.id, mode:'danger signs', status:'REMOVE',
    flags:[...flagsOn].map(i => R.RED_FLAGS[i]), metrics:{} };
  D.logs.push(entry); D.save(); toast('Saved. Stay with the athlete.'); go('home');
}

// ---------------------------------------------------------------- eye test
async function openCamera(){
  go('eyeTest'); $('noCam').style.display = 'none'; $('eyeStart').disabled = false;
  try{
    const torch = await R.camera.open($('video'));
    $('eyeHud').textContent = torch ? 'Fit the eye inside the circle · flashlight ready' : 'Fit the eye inside the circle · screen will flash';
  }catch(e){
    $('noCam').style.display = 'grid';
    $('noCam').innerHTML = 'Camera not available (' + esc(e.name || 'blocked') + ').<br><br>Go back and upload a video, or tap Start to continue with a simulated recording.';
  }
}
async function recordEye(){
  $('eyeStart').disabled = true; $('eyeHud').textContent = "Hold still · don't blink";
  cur.video = await R.camera.record(s => $('eyeCount').textContent = s || '');
  $('eyeCount').textContent = ''; R.camera.close(); toast(cur.video ? 'Eye recorded ✓' : 'No video recorded, demo curve will be used');
  go('gamePrep');
}
function onVideoFile(e){ const f = e.target.files[0]; if(!f) return; cur.video = f; e.target.value = ''; toast('Video loaded ✓'); go('gamePrep') }

// ---------------------------------------------------------------- game
async function startGame(){
  go('game');
  cur.cog = await R.game.run($('arena'), { title:t => $('gameTitle').textContent = t, progress:p => $('gameProg').textContent = p });
  $('sRT').textContent = Math.round(cur.cog.rtMean) + ' ms'; $('sSD').textContent = '±' + Math.round(cur.cog.rtSD) + ' ms';
  $('sAcc').textContent = Math.round(cur.cog.acc) + '%'; $('sFA').textContent = cur.cog.fa;
  go('gameSum');
}

// ---------------------------------------------------------------- analysis
const sleep = ms => new Promise(r => setTimeout(r, ms));
function anaSteps(names, now){ $('anaList').innerHTML = names.map((n, i) => `<div class="${i < now ? 'done' : i === now ? 'now' : ''}"><i></i>${n}</div>`).join('') }
async function analyze(){
  const names = ['Tracking the pupil in every frame', 'Measuring the light reflex', 'Scoring the reflex game',
    'Comparing with ' + (cur.mode === 'personal' && !cur.baselineRun ? 'their baseline' : 'typical values')];
  go('analyzing'); anaSteps(names, 0);
  if(cur.video && R.api.available){
    const r = await R.api.analyze(cur.video);
    if(!r.ok){ $('problemMsg').textContent = r.message; go('problem'); return }
    cur.plr = R.fromApi(r.result);
  }else{ await sleep(700); cur.plr = R.simulatePLR() }
  for(let i = 1; i <= names.length; i++){ anaSteps(names, i); await sleep(350) }
  finish();
}
function finish(){
  const m = { rtMean:cur.cog.rtMean, rtSD:cur.cog.rtSD, acc:cur.cog.acc, ...(cur.plr ? cur.plr.features : {}) };
  if(cur.baselineRun){
    cur.athlete.baseline = m; D.save(); toast('Baseline saved for ' + cur.athlete.name); go('home'); return;
  }
  showResult(m);
}
function showResult(m){
  const { rows, status } = R.score(m, cur.mode, cur.athlete.baseline);
  $('statusBox').className = 'status ' + status;
  $('resWho').textContent = cur.athlete.name + ' · ' + (cur.mode === 'personal' ? 'vs personal baseline' : 'vs reference ranges');
  $('resStatus').textContent = statusLabel(status); $('resRec').textContent = R.REC[status];
  $('resWarnings').innerHTML = (cur.plr ? cur.plr.warnings : ['No eye video: result is based on the reflex game only.']).map(w => `<div class="warn">${esc(w)}</div>`).join('');
  const tbl = keys => '<tr><th>Metric</th><th>Now</th><th>' + (cur.mode === 'personal' ? 'Baseline' : 'Typical') + '</th><th></th></tr>' +
    rows.filter(r => keys.includes(r.k)).map(r => `<tr><td>${R.LABEL[r.k][0]}</td><td>${Math.round(r.v)} ${R.LABEL[r.k][1]}</td><td class="muted">${Math.round(r.ref)}</td><td class="${r.z > 1.5 ? 'flag' : 'ok'}">${r.z > 2 ? '▲▲' : r.z > 1.5 ? '▲' : '✓'}</td></tr>`).join('');
  $('plrCard').style.display = cur.plr ? '' : 'none';
  if(cur.plr){
    $('plrTag').textContent = cur.plr.simulated ? 'SIMULATED · offline demo' : 'MEASURED · ' + (cur.plr.model ? cur.plr.model.name : '');
    $('plrTable').innerHTML = tbl(R.PUPIL_KEYS); drawPLR(cur.plr);
  }
  $('cogTable').innerHTML = tbl(R.GAME_KEYS);
  const entry = { time:Date.now(), name:cur.athlete.name, athleteId:cur.athlete.id, mode:cur.mode, status, metrics:m, simulated:!!(cur.plr && cur.plr.simulated) };
  D.logs.push(entry); D.save(); cur.last = entry;
  go('result');
}
function drawPLR(p){
  const c = $('plrChart'), g = c.getContext('2d'), W = c.width, H = c.height, pad = 40, css = getComputedStyle(document.documentElement);
  const col = n => css.getPropertyValue(n).trim();
  const T = Math.max(4, p.t[p.t.length - 1] || 4), lo = Math.min(55, ...p.d) - 3;
  const x = t => pad + (t / T) * (W - pad - 10), y = v => 10 + (105 - v) / (105 - lo) * (H - pad - 10);
  g.clearRect(0, 0, W, H); g.font = '20px ' + col('--font');
  if(p.onset != null){ g.fillStyle = col('--panel-2'); g.fillRect(x(p.onset), 10, x(p.offset != null ? p.offset : T) - x(p.onset), H - pad - 10);
    g.fillStyle = col('--muted'); g.fillText('light on', x(p.onset) + 8, 34) }
  g.strokeStyle = col('--line'); g.lineWidth = 1; g.fillStyle = col('--muted');
  [100, 80, 60].filter(v => v > lo).forEach(v => { g.beginPath(); g.moveTo(pad, y(v)); g.lineTo(W - 10, y(v)); g.stroke(); g.fillText(v + '%', 0, y(v) + 6) });
  for(let t = 0; t <= T; t++) g.fillText(t + 's', x(t) - 8, H - 10);
  g.strokeStyle = col('--chart'); g.lineWidth = 4; g.beginPath();
  p.t.forEach((t, i) => i ? g.lineTo(x(t), y(p.d[i])) : g.moveTo(x(t), y(p.d[i]))); g.stroke();
}
async function share(){
  const e = cur.last; if(!e) return; const M = e.metrics, r = v => v == null ? '–' : Math.round(v);
  const txt = `REFLEX screening report\nAthlete: ${e.name}\nTime: ${new Date(e.time).toLocaleString()}\nMode: ${e.mode}\nResult: ${statusLabel(e.status)}\n` +
    (M.latency != null ? `Pupil latency ${r(M.latency)} ms, constriction ${r(M.amplitude)}%${e.simulated ? ' (simulated)' : ''}\n` : '') +
    `Avg reaction ${r(M.rtMean)} ms, focus accuracy ${r(M.acc)}%\nRecommendation: ${R.REC[e.status]}\nNote: screening aid only, not a medical diagnosis.`;
  try{ if(navigator.share){ await navigator.share({ title:'REFLEX report', text:txt }); return } }catch(err){}
  try{ await navigator.clipboard.writeText(txt); toast('Report copied') }catch(err){ toast('Could not share') }
}

// ---------------------------------------------------------------- wiring
const actions = {
  back: () => go(backTo || 'home'),
  start: () => go('pick'),
  saveAthlete, openCamera, recordEye, startGame, analyze, share,
  beginTests: () => { cur.baselineRun = false; cur.video = null; cur.plr = null; flagsOn = new Set(); renderFlags(); go('flags') },
  flagsNone: () => go('eyePrep'),
  flagsYes: () => go('emergency'),
  logEmergency,
  toggleTheme: () => { const root = document.documentElement, dark = getComputedStyle(root).getPropertyValue('--bg').trim().toLowerCase() === '#0a161b';
    root.dataset.theme = dark ? 'light' : 'dark'; R.store.set('theme', root.dataset.theme) },
  beginBaseline: () => { cur.baselineRun = true; cur.video = null; cur.plr = null; toast('Baseline: athlete must be healthy and rested'); go('eyePrep') },
  retryEye: () => { cur.video = null; go('eyePrep') },
  continueWithout: () => { cur.plr = null; finish() },
};
document.addEventListener('click', e => {
  const a = e.target.closest('[data-action]'); if(a){ actions[a.dataset.action](); return }
  const g = e.target.closest('[data-go]'); if(g){ go(g.dataset.go); return }
  const m = e.target.closest('[data-mode]'); if(m){ selectMode(m.dataset.mode); return }
  const at = e.target.closest('[data-athlete]'); if(at){ pickAthlete(+at.dataset.athlete); return }
  const fl = e.target.closest('[data-flag]'); if(fl){ const i = +fl.dataset.flag; flagsOn.has(i) ? flagsOn.delete(i) : flagsOn.add(i); renderFlags(); return }
});
$('videoFile').addEventListener('change', onVideoFile);
go('home');
R.api.health().then(() => renderHome());
})();
