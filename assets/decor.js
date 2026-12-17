// Vánoční kulisy: zasněžená krajina, sníh, světýlka a odpočet do Štědrého dne.
// Samostatný soubor: kdyby tu něco selhalo, přehrávání to neovlivní.
// Nic tu neběží v každém snímku. Obrázky se nakreslí jednou a pohyb obstará grafická karta přes CSS.
(() => {
  const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; d.setAttribute('aria-hidden', 'true'); return d; };
  const part = f => { try { f(); } catch (e) { console.warn('kulisy:', e); } };
  const COL = ['#ff5d52', '#ffc857', '#5fdc95', '#62b5ff', '#ff8bd0'];

  // ---- žárovky na drátu ----
  // base = zhasnuté žárovky a drát, glow = tři skupiny rozsvícených, které se střídají v blikání
  const bulb = (x, y, s, c, on) => {
    const shape = `M${x - 3.4 * s} ${y}C${x - 6 * s} ${y + 7 * s} ${x - 3 * s} ${y + 13 * s} ${x} ${y + 16 * s}C${x + 3 * s} ${y + 13 * s} ${x + 6 * s} ${y + 7 * s} ${x + 3.4 * s} ${y}Z`;
    return on
      ? `<circle cx="${x}" cy="${y + 7 * s}" r="${19 * s}" fill="url(#z${c.slice(1)})"/><path d="${shape}" fill="${c}"/><ellipse cx="${x - 1.4 * s}" cy="${y + 6 * s}" rx="${1.2 * s}" ry="${3 * s}" fill="#fff" opacity=".75"/>`
      : `<path d="${shape}" fill="${c}" opacity=".32"/><rect x="${x - 2.8 * s}" y="${y - 3.5 * s}" width="${5.6 * s}" height="${4.5 * s}" rx="1" fill="#1f5138"/>`;
  };
  const defs = '<defs>' + COL.map(c => `<radialGradient id="z${c.slice(1)}"><stop offset="0" stop-color="${c}" stop-opacity=".62"/><stop offset=".5" stop-color="${c}" stop-opacity=".2"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('') + '</defs>';
  function string(w, h, { swag, dip, top, gap, size }) {
    const n = Math.max(1, Math.round(w / swag)), sw = w / n, at = x => { const u = (x % sw) / sw; return top + dip * 4 * u * (1 - u); };
    let wire = `M0 ${top}`;
    for (let k = 0; k < n; k++) wire += `Q${(k + .5) * sw} ${top + 2 * dip} ${(k + 1) * sw} ${top}`;
    const m = Math.max(3, Math.round(w / gap)), g = ['', '', '']; let off = '';
    for (let k = 0; k < m; k++) {
      const x = +((k + .5) * w / m).toFixed(1), y = +(at(x) + 3 * size).toFixed(1), c = COL[k % 5];
      off += bulb(x, y, size, c); g[k % 3] += bulb(x, y, size, c, true);
    }
    const svg = (inner, cls = '', st = '') => `<svg class="${cls}" style="${st}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
    return { base: svg(defs + `<path d="${wire}" fill="none" stroke="#2c6b4b" stroke-width="2"/>` + off), glow: g.map((x, k) => svg(x, 'zar', `--g:${k}`)).join('') };
  }

  const top = el('girlanda');
  let lastW = 0;
  const draw = () => {
    if (innerWidth === lastW) return; // schování adresního řádku na telefonu mění jen výšku
    lastW = innerWidth;
    const a = string(document.documentElement.clientWidth, 64, { swag: 260, dip: 15, top: 4, gap: 44, size: 1 });
    top.innerHTML = a.base + a.glow;
  };
  part(() => { document.body.prepend(top); draw(); addEventListener('resize', draw); });

  // ---- krajina ----
  part(() => {
    const house = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0h46v-26H0z" fill="#22304a"/><path d="M-6-24 23-50l29 26z" fill="#e8f0fa"/><path d="M34-40v-12h7v18z" fill="#22304a"/><path d="M33-52h9v-3h-9z" fill="#e8f0fa"/><path d="M8-18h10v10H8zM28-18h10v10H28z" fill="#ffc857"/><circle cx="13" cy="-13" r="20" fill="url(#okno)"/><circle cx="33" cy="-13" r="20" fill="url(#okno)"/></g>`;
    const tree = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0-58 13-36H7l12 18h-7L26 0h-52l14-18h-7l12-18h-6z" fill="#0f2438"/><path transform="translate(${x} ${y}) scale(${s})" d="M0-58 9-43Q4-39 0-43-4-39-9-43z" fill="#dfe9f6"/>`;
    let trees = '';
    [[60, 238, 1.1], [110, 246, .8], [330, 232, .9], [372, 236, 1.25], [780, 226, 1.1], [826, 230, .8], [1080, 222, 1.3], [1130, 226, .95]].forEach(t => { trees += tree(...t); });
    document.body.prepend(el('nebe', `<svg viewBox="0 0 1200 330"><defs><radialGradient id="okno"><stop offset="0" stop-color="#ffc857" stop-opacity=".45"/><stop offset="1" stop-color="#ffc857" stop-opacity="0"/></radialGradient></defs>
      <path d="M0 190Q160 120 340 170T700 150T1200 130V330H0z" fill="#1c3552"/><path d="M0 240Q220 190 470 228T900 214T1200 222V330H0z" fill="#284562"/>${trees}${house(190, 232, 1)}${house(252, 236, .8)}${house(905, 222, 1.1)}
      <path d="M0 276Q260 232 560 268T1200 252V330H0z" fill="#35536f"/></svg>`));
  });

  // ---- sníh: jedna dlaždice drobných vloček, která jen klouže dolů, a pár velkých vloček navíc ----
  // Víc celoplošných vrstev nepřidávat: bez silné grafiky pak posouvání klesne ze 60 na 30 snímků.
  part(() => {
    const box = el('snih'), c = document.createElement('canvas'), q = 2; c.width = 400 * q; c.height = 600 * q;
    const g = c.getContext('2d'); g.scale(q, q); g.fillStyle = '#fff';
    for (let i = 0; i < 38; i++) {
      g.globalAlpha = .25 + Math.random() * .45; g.beginPath();
      g.arc(6 + Math.random() * 388, 6 + Math.random() * 588, .7 + Math.random() * 1.3, 0, 7); g.fill();
    }
    const tile = document.createElement('i'); tile.style.backgroundImage = `url(${c.toDataURL()})`; box.append(tile);
    for (let i = 0, n = innerWidth < 700 ? 9 : 16; i < n; i++) {
      const f = document.createElement('b'), t = 11 + Math.random() * 9;
      f.style.cssText = `--l:${((i + Math.random()) / n * 100).toFixed(1)}%;--r:${(4 + Math.random() * 3.5).toFixed(1)}px;--t:${t.toFixed(1)}s;--z:-${(Math.random() * t).toFixed(1)}s`;
      box.append(f);
    }
    document.body.prepend(box);
  });

  // ---- závěj na přehrávači ----
  part(() => document.querySelector('.player')?.insertAdjacentHTML('afterbegin', '<svg class="zavej" viewBox="0 0 600 30" preserveAspectRatio="none" aria-hidden="true"><path d="M3 27C-2 12 18 8 46 11 92 2 130 6 170 11c44-9 84-8 122-1 40-9 92-10 136 0 34-8 70-8 104 0 34-6 72-2 65 17-12-8-30-7-44-3-26 8-38-6-66-2-30 4-34 9-62 3-32-7-50 5-84 2-30-3-46-9-78-4-34 5-44 7-72 1-36-7-52 5-88 2C70 24 40 14 3 27z" fill="#f3f8ff"/></svg>'));

  // ---- odpočet ----
  part(() => {
    const cd = document.getElementById('countdown'); if (!cd) return;
    const d = new Date(), y = d.getMonth() === 11 && d.getDate() > 26 ? d.getFullYear() + 1 : d.getFullYear();
    const days = Math.round((new Date(y, 11, 24) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    cd.textContent = days > 1 ? `🎁 Do Štědrého dne ${days < 5 ? `zbývají ${days} dny` : `zbývá ${days} dní`}` : days === 1 ? '🎁 Zítra je Štědrý den!' : days === 0 ? '🎄 Veselé Vánoce! Dnes je Štědrý den' : '🎄 Krásné svátky!';
    cd.hidden = false;
  });

  // ---- při hraní světýlka ožijí a na všech zařízeních blikají stejně ----
  part(() => {
    const disc = document.getElementById('disc'); if (!disc) return;
    const phase = () => { if (typeof now === 'function') document.body.style.setProperty('--faze', -(now() % 3600) + 'ms'); };
    new MutationObserver(() => {
      const on = disc.classList.contains('playing');
      if (on !== document.body.classList.contains('hraje')) { phase(); document.body.classList.toggle('hraje', on); }
    }).observe(disc, { attributeFilter: ['class'] });
  });

  // ---- dlouhý text bez časů se sbalí, ať se stránka neposouvá donekonečna ----
  part(() => {
    const box = document.getElementById('lyrics'); if (!box) return;
    const btn = document.createElement('button'); btn.className = 'vic'; btn.hidden = true; box.after(btn);
    const set = open => { box.classList.toggle('sbaleny', !open); btn.textContent = open ? 'Sbalit text' : 'Zobrazit celý text'; };
    btn.onclick = () => set(box.classList.contains('sbaleny'));
    new MutationObserver(() => { const long = !box.hidden && box.classList.contains('static') && box.children.length > 13; btn.hidden = !long; box.classList.remove('sbaleny'); if (long) set(false); }).observe(box, { childList: true, attributeFilter: ['hidden'] });
  });
})();
