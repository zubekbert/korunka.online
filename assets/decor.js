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

  // ---- sníh: každá vločka je vlastní malinká vrstva ----
  // Celoplošný obrázek vloček vypadá stejně, ale bez silné grafiky s ním posouvání klesne z 58 na 36 snímků.
  part(() => {
    const box = el('snih'), n = innerWidth < 700 ? 34 : 64; let s = '';
    for (let i = 0; i < n; i++) {
      const velka = i % 5 === 0, t = velka ? 11 + Math.random() * 8 : 20 + Math.random() * 18;
      s += `<b style="--l:${(Math.random() * 100).toFixed(1)}%;--r:${(velka ? 4 + Math.random() * 3 : 1.6 + Math.random() * 1.8).toFixed(1)}px;--o:${(velka ? .8 : .35 + Math.random() * .4).toFixed(2)};--t:${t.toFixed(1)}s;--z:-${(Math.random() * t).toFixed(1)}s"></b>`;
    }
    box.innerHTML = s; document.body.prepend(box);
  });

  // ---- závěj na přehrávači ----
  part(() => document.querySelector('.player')?.insertAdjacentHTML('afterbegin', '<svg class="zavej" viewBox="0 0 600 30" preserveAspectRatio="none" aria-hidden="true"><path d="M3 27C-2 12 18 8 46 11 92 2 130 6 170 11c44-9 84-8 122-1 40-9 92-10 136 0 34-8 70-8 104 0 34-6 72-2 65 17-12-8-30-7-44-3-26 8-38-6-66-2-30 4-34 9-62 3-32-7-50 5-84 2-30-3-46-9-78-4-34 5-44 7-72 1-36-7-52 5-88 2C70 24 40 14 3 27z" fill="#f3f8ff"/></svg>'));

  // ---- vesnička na zasněžené zemi ----
  // Kreslí se 2000 bodů široká a vystředěná: telefon ukáže střed, široká obrazovka i okraje.
  function vesnice() {
    const at = (x, y, s, k) => `<g transform="translate(${x} ${y}) scale(${s})">${k}</g>`;
    const stin = (w, o = .5) => `<ellipse cy="2" rx="${w}" ry="${w / 9}" fill="#8fa9c9" opacity="${o}"/>`;
    const okno = (x, y) => `<circle cx="${x + 7}" cy="${y + 8}" r="20" fill="url(#zffc857)"/><path d="M${x} ${y}h14v16h-14z" fill="#ffd67f"/><path d="M${x + 7} ${y}v16M${x} ${y + 8}h14" stroke="#22304a" stroke-width="1.6"/><path d="M${x - 2} ${y + 16}h18v3h-18z" fill="#e8f0fa"/>`;
    const dum = stin(62) + '<ellipse cx="-26" cy="9" rx="26" ry="6" fill="#ffc857" opacity=".35"/><path d="M28-72h13v38H28z" fill="#7a4242"/><path d="M25-74h19v7H25z" fill="#f4f8ff"/><path d="M-48 0v-44h96V0z" fill="#22304a"/><path d="M-48-44 0-84l48 40z" fill="#2a3a57"/>'
      + '<path d="M-60-38Q-58-45-52-49L-6-88Q0-92 6-88L52-49Q58-45 60-38 52-33 45-39 38-33 30-40 18-50 0-66-18-50-30-40-38-33-45-39-52-33-60-38z" fill="#f4f8ff"/>'
      + '<path d="M8 0v-27q0-9 9-9t9 9V0z" fill="#8a3030"/><circle cx="17" cy="-22" r="5" fill="none" stroke="#31a96b" stroke-width="3"/><circle cx="17" cy="-17" r="1.800" fill="#e0453f"/>' + okno(-34, -32) + '<circle cy="-58" r="5.500" fill="#ffd67f"/>';
    const kostel = stin(60) + '<path d="M-10 0v-42h62V0z" fill="#22304a"/><path d="M-14-40 4-64h40l14 24z" fill="#f4f8ff"/><path d="M-40 0v-78h30V0z" fill="#2a3a57"/><path d="M-45-76-25-124-5-76q-5 5-10 0-5 5-10 0-5 5-10 0-5 5-10 0z" fill="#f4f8ff"/><path d="M-25-140v18M-31-134h12" stroke="#ffc857" stroke-width="2.500"/><circle cx="-25" cy="-58" r="6" fill="#ffd67f"/>' + [4, 22, 40].map(x => `<path d="M${x - 5}-12v-13q0-6 5-6t5 6v13z" fill="#ffd67f"/>`).join('') + '<path d="M-32 0v-17q0-7 7-7t7 7V0z" fill="#14253f"/>';
    const smrk = stin(30) + '<path d="M-5 0v-12H5V0z" fill="#4a2f20"/><path d="M0-58 34-10Q0 0-34-10z" fill="#12334a"/><path d="M0-82 27-36Q0-27-27-36z" fill="#173d57"/><path d="M0-104 20-62Q0-54-20-62z" fill="#1d4965"/>'
      + '<path d="M34-10Q26-17 20-12 12-20 3-12-6-20-14-12-24-18-34-10 0 0 34-10zM27-36Q20-42 14-37 7-44 0-37-8-44-14-37-20-42-27-36 0-27 27-36zM0-104 9-85Q4-81 0-86-4-81-9-85z" fill="#e8f0fa"/>';
    const snehulak = stin(26, .7) + '<circle cy="-17" r="20" fill="#fff"/><path d="M-19-11a20 20 0 0 0 39-5A24 24 0 0 1-19-11z" fill="#c3d4ea"/><circle cy="-46" r="14" fill="#fff"/><path d="M-13-42a14 14 0 0 0 27-4A18 18 0 0 1-13-42z" fill="#c3d4ea"/>'
      + '<path d="M-13-37q13 8 26 0l1 6q-14 8-28 0z" fill="#e0453f"/><path d="M6-32l7 1 1 17-8 1z" fill="#b92d2d"/><path d="M-11-57q11-5 22 0l-2-19q-9-4-18 0z" fill="#14253f"/><path d="M-16-56q16-8 32 0-16 5-32 0z" fill="#14253f"/><path d="M-10.500-61q10.500-4 21 0v4q-10.500-4-21 0z" fill="#ffc857"/><circle cx="-5" cy="-49" r="1.900" fill="#14253f"/><circle cx="5" cy="-49" r="1.900" fill="#14253f"/><path d="M0-46l-13 3.500L0-42z" fill="#ff9a3d"/><circle cy="-22" r="2" fill="#14253f"/><circle cy="-13" r="2" fill="#14253f"/><path d="M19-26 34-40M30-36l7 0M-19-26-34-36M-30-34l-3-7" stroke="#5d3a24" stroke-width="2.500" stroke-linecap="round"/>';
    const lampa = stin(12) + '<circle cy="-80" r="46" fill="url(#zffc857)"/><ellipse cy="4" rx="38" ry="7" fill="#ffc857" opacity=".3"/><path d="M-2-68h4V0h-4zM-6-4H6v5H-6z" fill="#14253f"/><path d="M-8-90H8L5-68H-5z" fill="#ffd67f"/><path d="M-8-90 0-99 8-90zM-6-68H6v3H-6z" fill="#14253f"/><path d="M-10-90Q0-104 10-90z" fill="#f4f8ff"/>';
    const plot = n => { let p = `<path d="M0-20h${n * 16}M0-9h${n * 16}" stroke="#4a3325" stroke-width="4"/>`; for (let k = 0; k <= n; k++) p += `<path d="M${k * 16 - 3} 0v-28h6V0z" fill="#5d4030"/><path d="M${k * 16 - 5}-26q5-9 10 0z" fill="#f4f8ff"/>`; return p; };
    const darek = (c, m) => `<path d="M-13 0v-19h26V0z" fill="${c}"/><path d="M-15-24h30v7h-30z" fill="${c}"/><path d="M-15-19h30v2h-30z" fill="#000" opacity=".15"/><path d="M-3-24h6V0h-6z" fill="${m}"/><path d="M0-24q-12-1-9-8t9 8q6-15 9-8t-9 8z" fill="none" stroke="${m}" stroke-width="3"/>`;
    return `<svg viewBox="0 0 2000 300">${defs}<defs><linearGradient id="snih" x2="0" y2="1"><stop stop-color="#f4f8ff"/><stop offset="1" stop-color="#b4c7e0"/></linearGradient></defs>
      <path d="M0 196Q210 150 470 182T980 172 1500 184 2000 160V300H0z" fill="#93acca"/>`
      + [[130, 176, .62], [172, 174, .8], [468, 186, .7], [508, 186, .55], [832, 190, .5], [1262, 186, .66], [1300, 188, .5], [1700, 184, .75], [1742, 180, .55]].map(([x, y, s]) => at(x, y, s, smrk)).join('')
      + at(300, 178, .8, kostel) + at(590, 190, .62, dum) + at(1400, 190, .66, dum) + at(1860, 176, .7, dum)
      + `<path d="M0 232Q260 190 600 222T1180 214 1660 226 2000 206V300H0z" fill="url(#snih)"/>`
      + at(60, 252, 1.15, smrk) + at(420, 238, 1, smrk) + at(470, 252, .75, smrk) + at(200, 250, 1.1, dum) + at(300, 258, 1, plot(5))
      + at(560, 262, 1, lampa) + at(690, 250, 1.25, smrk) + at(755, 262, .85, smrk) + at(890, 252, 1.05, dum) + at(610, 270, 1, plot(4))
      + at(978, 272, .95, snehulak) + at(1300, 256, 1.2, smrk) + at(1362, 266, .85, smrk) + at(1250, 270, 1, lampa) + at(1500, 252, 1.15, dum) + at(1590, 262, 1, plot(4)) + at(1720, 254, 1.25, smrk) + at(1790, 264, .9, smrk) + at(1910, 250, 1, dum)
      + at(1022, 282, .9, darek('#e0453f', '#ffc857')) + at(1162, 280, 1, darek('#3f7fd0', '#f4f7fc')) + at(1186, 286, .75, darek('#ffc857', '#b92d2d')) + '</svg>';
  }

  // ---- velký stromeček se stejnými žárovkami jako řetěz nahoře ----
  part(() => {
    const zeme = document.getElementById('zeme'); if (!zeme) return;
    zeme.innerHTML = vesnice(); const box = el('velky'); zeme.append(box);
    const X = 150, f = n => +n.toFixed(1);
    // patro: špička v y0, spodní okraj v y1 z obloučků, šířka na obě strany w
    const tier = (y0, y1, w, n, c) => {
      const st = 2 * w / n, dole = (o, d) => { let p = ''; for (let k = 0; k < n; k++) p += `Q${f(X + w - (k + .5) * st)} ${f(o + d)} ${f(X + w - (k + 1) * st)} ${f(o + (k === n - 1 ? 0 : 5))}`; return p; };
      const tvar = `M${X} ${y0}Q${f(X + w * .42)} ${f(y0 + (y1 - y0) * .62)} ${X + w} ${y1}${dole(y1, 26)}Q${f(X - w * .42)} ${f(y0 + (y1 - y0) * .62)} ${X} ${y0}Z`;
      let snih = `M${X + w} ${y1}${dole(y1, 26)}`; // sníh na koncích větví
      for (let k = 0; k < n; k++) snih += `Q${f(X - w + (k + .5) * st)} ${f(y1 + (k % 2 ? -10 : -3))} ${f(X - w + (k + 1) * st)} ${f(y1 + (k === n - 1 ? 0 : 1))}`;
      return `<path d="${tvar}" fill="${c}"/><path d="${snih}Z" fill="#e8f0fa"/>`;
    };
    const tiers = [[188, 296, 122, 7, '#14513c'], [132, 232, 99, 6, '#19634a'], [82, 172, 75, 5, '#1f7556'], [38, 116, 50, 4, '#268865']];
    const g = ['', '', '']; let off = '', wires = '', k = 0;
    [[266, 92, 6], [205, 72, 5], [148, 52, 4], [96, 29, 2]].forEach(([y, w, n]) => {
      wires += `<path d="M${X - w} ${y - 9}Q${X} ${y + 17} ${X + w} ${y - 9}" fill="none" stroke="#0c3527" stroke-width="2"/>`;
      for (let m = 0; m < n; m++, k++) {
        const u = (m + .5) / n, x = f(X - w + 2 * w * u), yy = f(y - 9 + 52 * u * (1 - u) + 2), c = COL[(k * 2) % 5];
        off += bulb(x, yy, .95, c); g[k % 3] += bulb(x, yy, .95, c, true);
      }
    });
    const star = 'M150 4l8 17.500 19 2.300-14 13 3.700 18.800L150 46.500l-16.700 9.100 3.700-18.800-14-13 19-2.300z';
    const svg = (inner, cls = '', st = '') => `<svg class="${cls}" style="${st}" viewBox="0 0 300 352">${inner}</svg>`;
    box.innerHTML = svg(defs + '<path d="M136 300h28v42h-28z" fill="#5d3a24"/>' + tiers.map(t => tier(...t)).join('') + wires + off
      + '<circle cx="150" cy="31" r="46" fill="url(#zffc857)"/><path d="' + star + '" fill="#ffc857"/>'
      + '<path d="M92 350Q112 336 150 337 190 335 208 350 150 362 92 350z" fill="#dde8f6"/>')
      + g.map((x, n) => svg(x, 'zar', `--g:${n}`)).join('');
  });

  // ---- odpočet ----
  part(() => {
    const cd = document.getElementById('countdown'); if (!cd) return;
    const set = (...x) => [...cd.children].forEach((e, i) => { e.textContent = x[i]; });
    const go = () => {
      const d = new Date(), den = d.getMonth() === 11 ? d.getDate() : 0, y = d.getFullYear() + (den > 26 ? 1 : 0);
      if (den >= 24 && den <= 26) return set(den + '.', 'dnes je ' + ['Štědrý den', '1. svátek vánoční', '2. svátek vánoční'][den - 24]);
      const n = Math.round((new Date(y, 11, 24) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
      set(n, (n === 1 ? 'den' : n < 5 ? 'dny' : 'dní') + ' do Štědrého\u00a0dne');
    };
    go(); setInterval(go, 600000); // rádio může hrát přes půlnoc
  });

  // ---- při hraní světýlka ožijí a na všech zařízeních blikají stejně ----
  part(() => {
    let on = false;
    new MutationObserver(() => {
      if (on === document.body.classList.contains('hraje')) return;
      on = !on; if (typeof now === 'function') document.body.style.setProperty('--faze', -(now() % 3600) + 'ms');
    }).observe(document.body, { attributeFilter: ['class'] });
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
