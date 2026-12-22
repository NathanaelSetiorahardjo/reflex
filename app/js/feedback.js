// Sound and vibration feedback. Tones are synthesized with the Web Audio API (no audio files).
// Kept quiet and short on purpose: athletes after a head hit can be sensitive to light and noise.
// Rules: no sound while the eye is being recorded (a sudden sound changes pupil size and causes blinks),
// and no sound when a game target appears (a sound cue would shorten the measured reaction time).
// Vibration works on Android browsers; iPhones ignore navigator.vibrate, so it is optional everywhere.
R.fx = (() => {
  const motionQuery = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let ctx = null, out = null, muted = R.store.get('muted', false), quiet = false;

  function audio(){
    if(!ctx){
      const C = window.AudioContext || window.webkitAudioContext; if(!C) return null;
      ctx = new C(); out = ctx.createGain(); out.gain.value = 1;
      const soften = ctx.createBiquadFilter(); soften.type = 'lowpass'; soften.frequency.value = 3600;   // takes the edge off
      out.connect(soften); soften.connect(ctx.destination);
    }
    if(ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // one soft note: frequency (Hz), start delay (s), length (s), peak volume, wave, optional glide target (Hz)
  function note(f, at, len, vol, wave, glide){
    const c = audio(); if(!c) return;
    const t = c.currentTime + (at || 0) + 0.01, o = c.createOscillator(), g = c.createGain();
    o.type = wave || 'sine'; o.frequency.setValueAtTime(f, t);
    if(glide) o.frequency.exponentialRampToValueAtTime(glide, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);          // fast but click-free attack
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);         // natural decay
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.03);
  }
  const chord = (fs, gap, len, vol, wave) => fs.forEach((f, i) => note(f, i * gap, len, vol, wave));

  // C major pentatonic, so every combination sounds consonant
  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  const SOUNDS = {
    tap:     () => note(900, 0, 0.05, 0.035, 'sine', 520),                 // soft "pop" on press
    select:  () => { note(659.25, 0, 0.09, 0.04); note(987.77, 0.05, 0.12, 0.035) },
    on:      () => note(523.25, 0, 0.12, 0.05, 'triangle', 659.25),
    off:     () => note(523.25, 0, 0.1, 0.04, 'triangle', 392),
    tick:    () => note(784, 0, 0.07, 0.04),
    go:      () => note(1046.5, 0, 0.18, 0.05),
    step:    () => note(1318.5, 0, 0.06, 0.02),
    hit:     rt => {                                                     // faster tap = higher note
      const k = Math.max(0, Math.min(SCALE.length - 1, Math.round((650 - (rt || 400)) / 70)));
      note(SCALE[k], 0, 0.11, 0.045);
    },
    wrong:   () => note(233, 0, 0.2, 0.06, 'triangle', 196),
    done:    () => chord([659.25, 783.99, 1046.5], 0.07, 0.25, 0.04),
    saved:   () => chord([783.99, 1046.5], 0.08, 0.22, 0.04),
    clear:   () => chord([523.25, 659.25, 783.99, 1046.5], 0.09, 0.45, 0.045),
    monitor: () => { note(783.99, 0, 0.35, 0.05); note(659.25, 0.2, 0.5, 0.045) },
    remove:  () => { note(392, 0, 0.45, 0.06, 'triangle'); note(293.66, 0.28, 0.7, 0.06, 'triangle') },
    error:   () => note(330, 0, 0.22, 0.05, 'triangle', 262),
  };
  // vibration in ms; arrays are vibrate / pause / vibrate
  const BUZZ = { tap:6, select:10, on:12, off:6, tick:10, go:20, hit:10, wrong:[25, 50, 25], done:18, saved:15,
    clear:[15, 70, 15], monitor:[30, 90, 30], remove:[70, 100, 70], error:[30, 60, 30] };

  function buzz(name){ if(!quiet && BUZZ[name] && navigator.vibrate){ try{ navigator.vibrate(BUZZ[name]) }catch(e){} } }
  function play(name, arg){
    if(quiet) return;
    if(!muted && SOUNDS[name]){ try{ SOUNDS[name](arg) }catch(e){} }
    buzz(name);
  }

  // Browsers only allow audio after a user gesture: create/resume the context on the first touch.
  const unlock = () => { if(!muted) audio() };
  document.addEventListener('pointerdown', unlock, { capture:true });
  // iOS Safari only applies :active (press feedback) when a touch listener exists
  document.addEventListener('touchstart', () => {}, { passive:true });

  return {
    play,           // sound + vibration
    buzz,           // vibration only
    get muted(){ return muted },
    setMuted(m){ muted = !!m; R.store.set('muted', muted); if(!muted){ audio(); play('select') } },
    // quiet(true) silences sound AND vibration, e.g. while recording the eye (vibration shakes the camera)
    quiet(q){ quiet = !!q },
    reduced(){ return !!(motionQuery && motionQuery.matches) },
  };
})();
