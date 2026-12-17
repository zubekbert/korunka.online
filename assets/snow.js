// Vánoční ozdoby: sněžení, světýlka a odpočet do Štědrého dne.
// Je to samostatný soubor – když by tu něco selhalo, přehrávání to neovlivní.
(() => {
  try {
    // ---- světýlka nahoře ----
    const lights = document.createElement('div');
    lights.className = 'lights'; lights.setAttribute('aria-hidden', 'true');
    const colors = ['#ff5a4e', '#ffd36b', '#6fe39a', '#6ab8ff', '#ff8be0'];
    const n = Math.max(8, Math.round(innerWidth / 70));
    let path = 'M0 6';
    for (let k = 0; k < n; k++) {
      const x = (k + 0.5) / n * 100, y = 14 + (k % 2 ? 6 : 0);
      path += ` Q${(k + 0.25) / n * 100} ${y + 10} ${x} ${y}`;
      const b = document.createElement('i');
      b.style.cssText = `--x:calc(${x}% - 4px);--y:${y + 2}px;--c:${colors[k % colors.length]};--d:${(k * 0.37) % 2.4}s`;
      lights.append(b);
    }
    lights.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 100 46" preserveAspectRatio="none"><path d="${path} L100 6" fill="none" stroke="#2b3b33" stroke-width=".35" vector-effect="non-scaling-stroke" style="stroke-width:1.5px"/></svg>`);
    document.body.prepend(lights);

    // ---- odpočet ----
    const cd = document.getElementById('countdown');
    if (cd) {
      const now = new Date(), y = now.getMonth() === 11 && now.getDate() > 26 ? now.getFullYear() + 1 : now.getFullYear();
      const eve = new Date(y, 11, 24), days = Math.ceil((eve - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
      cd.textContent = days > 1 ? `🎁 Do Štědrého dne zbývá ${days} ${days < 5 ? 'dny' : 'dní'}` : days === 1 ? '🎁 Zítra je Štědrý den!' : days === 0 ? '🎄 Veselé Vánoce! Dnes je Štědrý den' : '🎄 Krásné svátky!';
      cd.hidden = false;
    }

    // ---- sníh ----
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = document.createElement('canvas'); c.id = 'snow'; c.setAttribute('aria-hidden', 'true');
    document.body.prepend(c);
    const ctx = c.getContext('2d');
    let W, H, flakes = [], last = 0;
    const resize = () => {
      const r = Math.min(devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight; c.width = W * r; c.height = H * r; ctx.setTransform(r, 0, 0, r, 0, 0);
      const want = Math.round(Math.min(90, W * H / 14000));
      while (flakes.length < want) flakes.push(make(true));
      flakes.length = want;
    };
    const make = any => ({ x: Math.random() * W, y: any ? Math.random() * H : -10, r: 1 + Math.random() * 2.6, s: 0.3 + Math.random() * 0.9, w: Math.random() * 6.28, o: 0.35 + Math.random() * 0.55 });
    addEventListener('resize', resize); resize();
    const frame = ts => {
      const dt = Math.min(50, ts - last) / 16.7; last = ts;
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.s * dt; f.w += 0.02 * dt; f.x += Math.sin(f.w) * 0.4 * dt;
        if (f.y > H + 10) Object.assign(f, make(false));
        ctx.globalAlpha = f.o; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fillStyle = '#fff'; ctx.fill();
      }
      if (!document.hidden) requestAnimationFrame(frame);
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); requestAnimationFrame(frame); } });
    requestAnimationFrame(t => { last = t; frame(t); });
  } catch (e) { /* ozdoby nejsou důležité */ }
})();
