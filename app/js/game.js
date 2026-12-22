// Reflex game: Part 1 simple reaction time, Part 2 go/no-go (tap teal circles only).
// Scores: rtMean (ms, warm-up taps excluded), rtSD (ms), acc (% correct over all part-2 shapes), fa (wrong taps).
// Feedback (sound, ripple, time label) comes only AFTER a tap. Targets appear silently and at full color,
// so the feedback never changes what is being measured.
R.game = {
  run(arena, ui){ // ui: {title(text), progress(text), bar(fraction 0-1)} ; resolves the scores
    const g = R.config.game, fx = R.fx, rand = (a, b) => a + Math.random() * (b - a);
    const S = { rts:[], misses:0, hits:0, go:0, nogo:0, fa:0 };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const clearCenter = () => arena.querySelectorAll('.center').forEach(n => n.remove());
    const center = html => { clearCenter(); const d = document.createElement('div'); d.className = 'center'; d.innerHTML = html; arena.appendChild(d) };
    // short-lived effect elements that remove themselves
    const spawn = d => { arena.appendChild(d); const kill = () => d.remove(); d.addEventListener('animationend', kill); setTimeout(kill, 1000) };
    const ripple = (el, wrong) => { const d = document.createElement('div'); d.className = 'ripple' + (wrong ? ' wrong' : '');
      Object.assign(d.style, { left:el.style.left, top:el.style.top, width:el.style.width, height:el.style.height, borderRadius:el.style.borderRadius }); spawn(d) };
    const label = (el, text) => { const d = document.createElement('div'); d.className = 'float-ms'; d.textContent = text;
      Object.assign(d.style, { left:el.style.left, top:el.style.top }); spawn(d) };
    const fade = el => { el.classList.add('gone'); setTimeout(() => el.remove(), 220) };

    const countdown = async () => {
      for(const k of [3, 2, 1]){ center(`<span class="count-big">${k}</span>`); fx.play('tick'); await wait(600) }
      clearCenter(); fx.play('go');
    };
    // go = teal circle, no-go = red square: color AND shape differ, so it works for color-blind athletes
    const target = (isGo, size) => { const el = document.createElement('div'); el.className = 'target'; const s = size || 68;
      Object.assign(el.style, { width:s + 'px', height:s + 'px', left:rand(15, 85) + '%', top:rand(12, 88) + '%', background:isGo ? 'var(--go)' : 'var(--nogo)', borderRadius:isGo ? '50%' : '12px' });
      el.dataset.go = isGo ? '1' : '0'; return el };

    const part1 = () => new Promise(res => { let i = 0;
      arena.onpointerdown = e => { if(e.target === arena) S.misses++ };
      const next = () => { ui.progress((i + 1) + ' / ' + g.speedTargets); ui.bar(i / g.speedTargets);
        setTimeout(() => { const el = target(true, rand(56, 72)); const shown = performance.now();
          el.onpointerdown = e => { e.stopPropagation(); const rt = performance.now() - shown; S.rts.push(rt); i++;
            el.remove(); ripple(el); label(el, Math.round(rt) + ' ms'); fx.play('hit', rt);
            if(i < g.speedTargets) next(); else { ui.bar(1); res() } };
          arena.appendChild(el) }, rand(g.minWait, g.maxWait)) };
      next() });

    const part2 = () => new Promise(res => { let j = 0; arena.onpointerdown = null;
      const next = () => { ui.progress((j + 1) + ' / ' + g.focusShapes); ui.bar(j / g.focusShapes);
        const isGo = Math.random() < g.goShare; isGo ? S.go++ : S.nogo++;
        const el = target(isGo), shown = performance.now();
        let done = false; const finish = () => { if(done) return; done = true; j++;
          if(j < g.focusShapes) setTimeout(next, rand(300, 700)); else { ui.bar(1); setTimeout(res, 250) } };
        el.onpointerdown = e => { e.stopPropagation(); if(done) return;
          if(isGo){ S.hits++; ripple(el); fx.play('hit', performance.now() - shown) } else { S.fa++; ripple(el, true); fx.play('wrong') }
          el.remove(); finish() };
        arena.appendChild(el); setTimeout(() => { if(!done){ fade(el); finish() } }, g.shapeTimeout) };
      next() });

    return (async () => {
      ui.title('Part 1 · Speed'); ui.bar(0); await countdown(); await part1();
      fx.play('done');
      center('<div class="intro"><b>Nice. Now part 2.</b><span>Tap only the teal circles.<br>Leave the red squares alone.</span></div>');
      ui.title('Part 2 · Focus'); ui.progress(''); ui.bar(0); await wait(2200);
      await countdown(); await part2();
      fx.play('done');
      const rts = S.rts.slice(g.warmup), mean = a => a.reduce((s, x) => s + x, 0) / Math.max(a.length, 1);
      const m = mean(rts), sd = Math.sqrt(mean(rts.map(x => (x - m) ** 2)));
      return { rtMean:m, rtSD:sd, acc:100 * (S.hits + (S.nogo - S.fa)) / (S.go + S.nogo), fa:S.fa, misses:S.misses };
    })();
  },
};
