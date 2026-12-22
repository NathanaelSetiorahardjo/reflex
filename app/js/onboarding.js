// First-launch walkthrough: five short animated cards, story style.
// Tap or swipe to move, hold to pause, Skip any time. Replay it from "How REFLEX works" on home.
// Motion is soft on purpose (light-sensitive users): no flashing, low-contrast glow only.
// With reduced motion the cards are static pictures and do not advance by themselves.
R.onboard = (() => {
  const SLIDES = [
    { art:`<div class="ob-art a-hello"><span class="rip"></span><span class="rip r2"></span><img class="mark" src="assets/logo-mark.png" alt=""></div>`,
      h:'Check a head hit<br>in 3 minutes', p:'REFLEX walks you through four quick steps on the sideline. Here is how it goes.' },
    { art:`<div class="ob-art"><div class="a-flags">
        <div class="fl" style="--i:0"><i></i><span style="width:78%"></span></div>
        <div class="fl" style="--i:1"><i></i><span style="width:58%"></span></div>
        <div class="fl" style="--i:2"><i></i><span style="width:70%"></span></div>
        <div class="fl" style="--i:3"><i></i><span style="width:50%"></span></div>
        <span class="scan"></span><div class="ok">None of these · Continue</div></div></div>`,
      n:1, h:'Rule out danger signs', p:'Ask and look. Any red flag means stop and call for help.' },
    { art:`<div class="ob-art a-eye"><span class="glow"></span><svg viewBox="0 0 200 200" aria-hidden="true">
        <circle class="trk" cx="100" cy="100" r="86"/><circle class="arc" cx="100" cy="100" r="86" pathLength="100"/>
        <path class="lid" d="M36 100Q100 46 164 100Q100 154 36 100Z"/><circle class="iris" cx="100" cy="100" r="27"/>
        <circle class="pupil" cx="100" cy="100" r="15"/><circle class="glint" cx="109" cy="91" r="3.5"/></svg>
        <span class="secs">4 s</span></div>`,
      n:2, h:'Record the pupil reflex', p:'Hold the phone close to one eye. One soft flash, 4 seconds, no blinking.' },
    { art:`<div class="ob-art"><div class="a-game">
        <span class="t c1"></span><span class="rp p1"></span><span class="ms m1">298 ms</span>
        <span class="t sq"></span><span class="ms m2">don't tap</span>
        <span class="t c2"></span><span class="rp p2"></span><span class="ms m3">276 ms</span></div></div>`,
      n:3, h:'Play the reflex game', p:'The athlete taps the teal circles fast and ignores the red squares. About a minute.' },
    { art:`<div class="ob-art a-res"><svg viewBox="0 0 48 48" aria-hidden="true"><circle class="halo" cx="24" cy="24" r="21" pathLength="100"/>
        <path class="mark" pathLength="100" d="M15 24.5l6.5 6.5L33.5 18"/></svg>
        <div class="pills"><span class="pill CLEAR">CLEAR</span><span class="pill MONITOR">MONITOR</span><span class="pill REMOVE">REMOVE</span></div></div>`,
      n:4, h:'Get a clear call', p:'Compared with their own baseline or typical values. A screening aid, not a diagnosis.' },
  ];
  const DUR = [3000, 3600, 4200, 4200, 3600];   // ms each card stays before moving on

  let el, slides, bars, nextBtn, i = 0, k = 0, paused = false, raf = 0, last = 0, lastFocus = null, hideTimer = 0;
  const fx = R.fx;

  function build(){
    el = document.createElement('div');
    el.className = 'ob'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'How REFLEX works');
    el.innerHTML = `
      <div class="ob-top"><div class="ob-bars">${SLIDES.map(() => '<i><b></b></i>').join('')}</div>
        <button class="ob-skip" type="button">Skip</button></div>
      <div class="ob-stage">${SLIDES.map((s, n) => `
        <section class="ob-slide" aria-hidden="true">${s.art}
          <div class="ob-copy">${s.n ? `<span class="ob-step">Step ${s.n} of 4</span>` : ''}<h2>${s.h}</h2><p>${s.p}</p></div></section>`).join('')}</div>
      <div class="ob-foot"><button class="btn primary ob-next" type="button">Next</button></div>`;
    document.querySelector('.phone').appendChild(el);
    slides = [...el.querySelectorAll('.ob-slide')]; bars = [...el.querySelectorAll('.ob-bars b')]; nextBtn = el.querySelector('.ob-next');

    el.querySelector('.ob-skip').addEventListener('click', () => close(false));
    nextBtn.addEventListener('click', () => i < SLIDES.length - 1 ? show(i + 1) : close(true));

    // stage: tap right = next, tap left = back, swipe either way, press and hold = pause
    const stage = el.querySelector('.ob-stage'); let x0 = 0, y0 = 0, t0 = 0, down = false;
    stage.addEventListener('pointerdown', e => { down = true; x0 = e.clientX; y0 = e.clientY; t0 = performance.now(); paused = true; el.classList.add('held') });
    const up = e => {
      if(!down) return; down = false; paused = false; el.classList.remove('held');
      const dx = e.clientX - x0, dy = e.clientY - y0, quick = performance.now() - t0 < 280;
      if(Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)){ dx < 0 ? step(1) : step(-1); return }
      if(quick && Math.abs(dx) < 10){ const r = stage.getBoundingClientRect(); step(e.clientX - r.left < r.width * .3 ? -1 : 1) }
    };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', () => { down = false; paused = false; el.classList.remove('held') });
    el.addEventListener('keydown', e => {
      if(e.key === 'Escape') close(false);
      else if(e.key === 'ArrowRight') step(1);
      else if(e.key === 'ArrowLeft') step(-1);
    });
    document.addEventListener('visibilitychange', () => { if(document.hidden) paused = true; else if(el) paused = false });
  }

  function step(d){
    const n = i + d;
    if(n < 0) return show(0);                       // replay the first card
    if(n >= SLIDES.length) return close(true);
    fx.play('tap'); show(n);
  }

  function show(n){
    const fwd = n >= i; i = n; k = 0;
    slides.forEach((s, j) => {
      s.classList.toggle('past', j < n); s.classList.toggle('from-back', !fwd);
      s.setAttribute('aria-hidden', j !== n);
      if(j === n){ s.classList.remove('on'); void s.offsetWidth; s.classList.add('on') }   // restart its animation
      else s.classList.remove('on');
    });
    nextBtn.textContent = n === SLIDES.length - 1 ? 'Get started' : 'Next';
    nextBtn.classList.toggle('last', n === SLIDES.length - 1);
    paint();
  }

  function paint(){ bars.forEach((b, j) => b.style.transform = `scaleX(${j < i ? 1 : j === i ? k : 0})`) }

  function tick(now){
    const dt = Math.min(250, now - (last || now)); last = now;
    if(fx.reduced()) k = 1;                         // no auto-advance: user moves on when ready
    else if(!paused){
      k = Math.min(1, k + dt / DUR[i]);
      if(k >= 1 && i < SLIDES.length - 1){ show(i + 1); }
    }
    paint();
    raf = requestAnimationFrame(tick);
  }

  function open(){
    if(!el) build();
    clearTimeout(hideTimer); lastFocus = document.activeElement;
    el.classList.remove('out'); el.hidden = false; paused = false; last = 0; i = 0;
    slides.forEach(s => s.classList.remove('on', 'past'));
    show(0);
    cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    setTimeout(() => nextBtn.focus({ preventScroll:true }), 50);
  }

  function close(finished){
    if(!el || el.hidden || el.classList.contains('out')) return;
    R.store.set('onboarded', true);
    if(finished) fx.play('done');
    el.classList.add('out'); cancelAnimationFrame(raf);
    hideTimer = setTimeout(() => { el.hidden = true; el.classList.remove('out'); if(lastFocus && lastFocus.focus) lastFocus.focus() }, fx.reduced() ? 0 : 380);
  }

  return { open, close, get seen(){ return R.store.get('onboarded', false) } };
})();
