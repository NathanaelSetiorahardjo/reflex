// Reflex game: Part 1 simple reaction time, Part 2 go/no-go (tap green only).
// Scores: rtMean (ms, warm-up taps excluded), rtSD (ms), acc (% correct over all part-2 shapes), fa (wrong taps).
R.game = {
  run(arena, ui){ // ui: {title(text), progress(text)} ; resolves the scores
    const g = R.config.game, rand = (a, b) => a + Math.random() * (b - a);
    const S = { rts:[], misses:0, hits:0, go:0, nogo:0, fa:0 };
    const countdown = () => new Promise(res => { let k = 3; arena.innerHTML = '<div class="center count-big">3</div>';
      const iv = setInterval(() => { k--; if(k > 0) arena.querySelector('.center').textContent = k; else { clearInterval(iv); arena.innerHTML = ''; res() } }, 600) });
    // go = teal circle, no-go = red square: color AND shape differ, so it works for color-blind athletes
    const target = (isGo, size) => { const el = document.createElement('div'); el.className = 'target'; const s = size || 68;
      Object.assign(el.style, { width:s + 'px', height:s + 'px', left:rand(15, 85) + '%', top:rand(12, 88) + '%', background:isGo ? 'var(--go)' : 'var(--nogo)', borderRadius:isGo ? '50%' : '12px' });
      el.dataset.go = isGo ? '1' : '0'; return el };
    const part1 = () => new Promise(res => { let i = 0;
      arena.onpointerdown = e => { if(e.target === arena) S.misses++ };
      const next = () => { ui.progress((i + 1) + ' / ' + g.speedTargets); arena.querySelectorAll('.target').forEach(t => t.remove());
        setTimeout(() => { const el = target(true, rand(56, 72)); const shown = performance.now();
          el.onpointerdown = e => { e.stopPropagation(); S.rts.push(performance.now() - shown); i++; i < g.speedTargets ? next() : res() };
          arena.appendChild(el) }, rand(g.minWait, g.maxWait)) };
      next() });
    const part2 = () => new Promise(res => { let j = 0; arena.onpointerdown = null;
      const next = () => { arena.innerHTML = ''; ui.progress((j + 1) + ' / ' + g.focusShapes);
        const isGo = Math.random() < g.goShare; isGo ? S.go++ : S.nogo++;
        const el = target(isGo);
        let done = false; const finish = () => { if(done) return; done = true; j++; j < g.focusShapes ? setTimeout(next, rand(300, 700)) : res() };
        el.onpointerdown = e => { e.stopPropagation(); if(isGo) S.hits++; else S.fa++; el.remove(); finish() };
        arena.appendChild(el); setTimeout(() => { el.remove(); finish() }, g.shapeTimeout) };
      next() });
    return (async () => {
      ui.title('Part 1 · Speed'); await countdown(); await part1();
      ui.title('Part 2 · Focus (green only)'); await countdown(); await part2();
      const rts = S.rts.slice(g.warmup), mean = a => a.reduce((s, x) => s + x, 0) / Math.max(a.length, 1);
      const m = mean(rts), sd = Math.sqrt(mean(rts.map(x => (x - m) ** 2)));
      return { rtMean:m, rtSD:sd, acc:100 * (S.hits + (S.nogo - S.fa)) / (S.go + S.nogo), fa:S.fa, misses:S.misses };
    })();
  },
};
