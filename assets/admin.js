const $ = id => document.getElementById(id);
let list = [], pv = 0, editing = -1, dirty = false;
const problems = new Map(); // písnička -> proč nejde přehrát

const pisn = n => n + (n === 1 ? ' písnička' : n > 1 && n < 5 ? ' písničky' : ' písniček');
const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const msg = (t, err) => { $('msg').textContent = t; $('msg').classList.toggle('err', !!err); };
const busy = t => { $('msg').innerHTML = '<span class="spin"></span>'; $('msg').append(t); $('msg').classList.remove('err'); };

async function api(path, opt = {}) {
  const r = await fetch('api/' + path, { ...opt, cache: 'no-store' }).catch(() => { throw new Error('Server neodpovídá. Zkontroluj internet.'); });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  if (r.status === 401 && path !== 'prihlasit') showLogin(true); // přihlášení vypršelo, rozdělaná práce zůstává
  throw new Error(j.chyba || 'Chyba ' + r.status);
}

// ---------- seznam ----------
function render() {
  const ul = $('list');
  $('total').textContent = list.length ? pisn(list.length) + ' · ' + fmt(list.reduce((x, t) => x + (t.delka || 0), 0)) : '';
  $('savebar').classList.toggle('dirty', dirty);
  $('savestate').textContent = dirty ? '● Máš neuložené změny – nezapomeň uložit.' : 'Všechno je uložené.';
  if (!list.length) { ul.innerHTML = '<li>Playlist je prázdný – přidej první písničku.</li>'; return; }
  ul.replaceChildren(...list.map((t, i) => {
    const li = document.createElement('li'), num = document.createElement('span'), th = document.createElement('div'), info = document.createElement('div'), small = document.createElement('small'), b = document.createElement('div');
    num.className = 'num'; num.textContent = i + 1;
    th.className = 'th';
    if (t.typ === 'youtube') th.style.backgroundImage = `url(https://i.ytimg.com/vi/${t.id}/mqdefault.jpg)`; else th.textContent = 'MP3';
    info.className = 't'; info.textContent = t.nazev || 'Bez názvu';
    const timed = t.text && /\[\d+:\d+/.test(t.text);
    [[t.typ === 'youtube' ? 'YouTube' : 'MP3', ''], [fmt(t.delka || 0), ''], [t.text ? (timed ? '✓ text s časováním' : '✓ text') : 'bez textu', t.text ? 'ok' : ''], ...(problems.has(t) ? [['✕ nejde přehrát', 'bad']] : [])].forEach(([x, c]) => { const g = document.createElement('span'); g.className = 'tag ' + c; g.textContent = x; small.append(g); });
    if (t.interpret) small.append(' ' + t.interpret);
    info.append(small); b.className = 'b';
    [['↑', () => move(i, -1), 'Posunout nahoru', i === 0], ['↓', () => move(i, 1), 'Posunout dolů', i === list.length - 1], ['✎', () => edit(i), 'Upravit'], ['✕', () => remove(i), 'Odebrat', false, 'del']].forEach(([label, fn, title, dis, cls]) => {
      const btn = document.createElement('button'); btn.textContent = label; btn.title = title; btn.onclick = fn; btn.disabled = !!dis; if (cls) btn.className = cls; b.append(btn);
    });
    li.append(num, th, info, b); return li;
  }));
}
const changed = () => { dirty = true; render(); };
function move(i, d) { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; changed(); }
function remove(i) { if (confirm('Odebrat „' + list[i].nazev + '“ z playlistu?')) { list.splice(i, 1); changed(); } }

// ---------- texty (LRCLIB) ----------
const clean = s => s.replace(/\(.*?\)|\[.*?\]|\|.*$/g, ' ').replace(/\b(official|music|video|lyrics?|lyric|audio|hd|4k|videoclip|klip|oficiální)\b/gi, ' ').replace(/\s+/g, ' ').trim();
async function findLyrics(t) {
  const q = clean(t.nazev) + (t.typ === 'youtube' || !t.interpret ? '' : ' ' + t.interpret);
  try {
    const r = await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(q)).then(r => r.json());
    // Časy textu platí jen pro stejně dlouhou nahrávku. Jinak radši text bez časů.
    const best = r.find(x => x.syncedLyrics && Math.abs(x.duration - t.delka) < 4);
    return best ? best.syncedLyrics : r.find(x => x.plainLyrics)?.plainLyrics || '';
  } catch { return ''; }
}

// ---------- YouTube ----------
let ytApi;
const loadYtApi = () => ytApi ||= new Promise(res => {
  window.onYouTubeIframeAPIReady = res;
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s);
});
const parseYt = u => { const m = u.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})/); return m ? m[1] : (/^[\w-]{11}$/.test(u) ? u : null); };
// Zjistí přesnou délku a opravdu zkusí video přehrát (ztlumeně). Vždy jen jedno najednou.
let ytQueue = Promise.resolve();
const ytInfo = id => ytQueue = ytQueue.then(() => probeYt(id)).catch(() => ({ chyba: 'Video se nepodařilo ověřit.' }));
async function probeYt(id) {
  if (!/^[\w-]{11}$/.test(id)) return { chyba: 'Odkaz na video není platný.', nejde: true };
  await loadYtApi();
  return new Promise(res => {
    const host = document.createElement('div'); $('ythidden').replaceChildren(host);
    let done = false, p;
    const fin = v => { if (done) return; done = true; try { p.destroy(); } catch {} res(v); };
    p = new YT.Player(host, {
      videoId: id, playerVars: { playsinline: 1, mute: 1, controls: 0 },
      events: {
        onReady: () => { p.mute(); p.playVideo(); },
        onStateChange: e => { if (e.data === YT.PlayerState.PLAYING) fin(p.getVideoData()?.isLive ? { chyba: 'Živé vysílání nemá délku, do playlistu nejde dát.' } : { delka: Math.round(p.getDuration() * 1000) / 1000 }); },
        onError: e => fin({ chyba: e.data === 101 || e.data === 150 ? 'Autor tohohle videa nedovolil jeho přehrávání na jiných webech. Zkus jiné video (např. lyric video od jiného kanálu).' : 'Video nejde načíst – možná je smazané nebo soukromé.', nejde: true })
      }
    });
    // Nehraje, ale chybu nehlásí (třeba se nenačetla reklama) -> stačí délka, pokud ji YouTube zná.
    setTimeout(() => { const d = p.getDuration?.(); fin(d > 0 ? { delka: Math.round(d * 1000) / 1000, odhad: true } : { chyba: 'Nepodařilo se zjistit délku videa. Zkus to ještě jednou.' }); }, 15000);
  });
}
const oembed = id => fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id)).then(r => r.ok ? r.json() : {}).catch(() => ({}));
// Po otevření správy projde celý playlist: opraví délky a označí videa, která nejdou přehrát.
async function checkAll() {
  const fixed = [], bad = [];
  for (const t of [...list]) {
    t.typ ||= t.soubor ? 'mp3' : 'youtube';
    if (t.typ !== 'youtube') continue;
    const id = parseYt(String(t.id || t.url || '')) || t.id, info = await ytInfo(id);
    if (!list.includes(t)) continue;
    if (info.nejde) { problems.set(t, info.chyba); bad.push(t.nazev || 'písnička ' + (list.indexOf(t) + 1)); render(); continue; }
    if (!t.nazev) {
      const o = await oembed(id); t.nazev = o.title || 'Písnička'; t.interpret ||= o.author_name || ''; changed();
    }
    const wrong = info.delka && Math.abs(info.delka - (t.delka || 0)) > (info.odhad ? 1.5 : 0.3);
    if (id !== t.id || wrong) { t.id = id; if (wrong) t.delka = info.delka; fixed.push(t.nazev); changed(); }
  }
  if (bad.length) msg('Nejde přehrát: ' + bad.join(', ') + '. Vyměň video přes ✎.' + (fixed.length ? ' Opravena délka: ' + fixed.join(', ') + ' – nezapomeň uložit.' : ''), true);
  else if (fixed.length) msg('Opravena délka: ' + fixed.join(', ') + '. Nezapomeň dole uložit.');
}
$('addyt').onclick = async () => {
  const id = parseYt($('yturl').value.trim());
  if (!id) return msg('Tohle nevypadá jako odkaz na YouTube video.', true);
  if (list.some(t => t.id === id)) return msg('Tohle video už v playlistu je.', true);
  $('addyt').disabled = true; busy('Zjišťuji název a délku videa…');
  const o = await oembed(id);
  const info = await ytInfo(id);
  if (info.chyba) { $('addyt').disabled = false; return msg(info.chyba, true); }
  const t = { typ: 'youtube', id, nazev: o.title || id, interpret: o.author_name || '', delka: info.delka };
  busy('Hledám text písničky…');
  const text = await findLyrics(t); if (text) t.text = text;
  list.push(t); changed(); $('yturl').value = ''; $('addyt').disabled = false;
  msg(`Přidáno: ${t.nazev}${text ? ' (i s textem)' : ' (text nenalezen – můžeš ho vložit přes ✎)'}. Nezapomeň dole uložit.`);
};

// ---------- MP3 ----------
const audioLength = f => new Promise(res => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(a.duration); a.onerror = () => res(0); a.src = URL.createObjectURL(f); });
async function addFiles(files) {
  files = files.filter(f => /audio|mpeg|\.mp3$/i.test(f.type + f.name));
  if (!files.length) return msg('Vyber MP3 soubor.', true);
  for (const f of files) {
    try {
      if (f.size > 50e6) { msg(f.name + ' je moc velký (max 50 MB).', true); continue; }
      const delka = await audioLength(f);
      if (!delka || !isFinite(delka)) { msg(f.name + ' nejde přehrát.', true); continue; }
      busy('Nahrávám ' + f.name + '…');
      const safe = f.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '-').toLowerCase();
      const path = 'hudba/' + Date.now() + '-' + safe.slice(-100);
      await api(path, { method: 'PUT', body: f });
      const t = { typ: 'mp3', soubor: path, nazev: f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '), interpret: '', delka: Math.round(delka * 1000) / 1000 };
      busy('Hledám text písničky…');
      const text = await findLyrics(t); if (text) t.text = text;
      list.push(t); changed();
    } catch (e) { msg('Chyba u ' + f.name + ': ' + e.message, true); return; }
  }
  $('mp3').value = '';
  msg('Nahráno. Nezapomeň dole uložit.');
}
$('mp3').onchange = () => addFiles([...$('mp3').files]);
const drop = $('drop');
['dragenter', 'dragover'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', ev => addFiles([...ev.dataTransfer.files]));

// ---------- úprava ----------
function edit(i) {
  editing = i; const t = list[i];
  $('e-ytbox').hidden = t.typ !== 'youtube'; $('e-yt').value = t.typ === 'youtube' ? 'https://www.youtube.com/watch?v=' + t.id : '';
  $('e-nazev').value = t.nazev; $('e-interpret').value = t.interpret || ''; $('e-text').value = t.text || ''; $('e-posun').value = t.posun || 0;
  $('editor').classList.remove('hidden'); $('editor').scrollIntoView({ behavior: 'smooth' });
}
$('e-find').onclick = async () => {
  $('e-find').textContent = 'Hledám…';
  const text = await findLyrics({ ...list[editing], nazev: $('e-nazev').value, interpret: $('e-interpret').value });
  $('e-find').textContent = 'Najít text automaticky';
  if (text) $('e-text').value = text; else alert('Text se nenašel. Zkus upravit název (jen název písničky a interpret).');
};
$('e-ok').onclick = async () => {
  const t = list[editing];
  if (t.typ === 'youtube') {
    const id = parseYt($('e-yt').value.trim());
    if (!id) return alert('Tohle nevypadá jako odkaz na YouTube video.');
    if (id !== t.id) {
      $('e-ok').disabled = true; $('e-ok').textContent = 'Kontroluji video…';
      const info = await ytInfo(id);
      $('e-ok').disabled = false; $('e-ok').textContent = 'Hotovo';
      if (info.chyba) return alert(info.chyba);
      t.id = id; t.delka = info.delka; problems.delete(t);
    }
  }
  t.nazev = $('e-nazev').value.trim() || t.nazev; t.interpret = $('e-interpret').value.trim();
  const text = $('e-text').value.trim(); if (text) t.text = text; else delete t.text;
  const posun = parseFloat($('e-posun').value) || 0; if (posun) t.posun = posun; else delete t.posun;
  $('editor').classList.add('hidden'); changed();
};
$('e-cancel').onclick = () => $('editor').classList.add('hidden');

// ---------- uložení ----------
$('save').onclick = async () => {
  if (!list.length) return msg('Playlist nesmí být prázdný.', true);
  $('save').disabled = true; $('savestate').innerHTML = '<span class="spin"></span>Ukládám…';
  const sent = JSON.stringify(list);
  try {
    pv = (await api('playlist', { method: 'PUT', body: JSON.stringify({ pv, playlist: list }) })).pv;
    dirty = JSON.stringify(list) !== sent; // co se změnilo během ukládání, uložené není
    render(); if (!dirty) $('savestate').textContent = '✓ Uloženo, posluchači už mají nový playlist.';
    now();
  } catch (e) { render(); $('savestate').textContent = '✕ Nepodařilo se uložit: ' + e.message; }
  $('save').disabled = false;
};
// Záloha playlistu (zaloha/playlist.json): načte se do seznamu, uloží se až tlačítkem Uložit.
$('zaloha').onclick = async () => {
  if (!confirm('Nahradit celý playlist zálohou? Projeví se to až po „Uložit playlist“.')) return;
  try { const r = await fetch('zaloha/playlist.json', { cache: 'no-store' }); if (!r.ok) throw 0; list = await r.json(); problems.clear(); changed(); checkAll(); window.scrollTo({ top: $('list').offsetTop - 80, behavior: 'smooth' }); }
  catch { alert('Zálohu se nepodařilo načíst.'); }
};
window.onbeforeunload = () => dirty ? true : undefined;

// ---------- co hraje, přeskočení ----------
async function now() {
  try {
    const t = await api('ted');
    $('ted').textContent = t.nazev + (t.interpret ? ' – ' + t.interpret : '');
    $('dalsi').textContent = `Zbývá ${fmt(t.zbyva)}, potom ${t.dalsi}`;
    $('pocet').textContent = 'Posluchači: ' + t.pocet;
    return true;
  } catch (e) { $('dalsi').textContent = e.message; return false; }
}
$('preskocit').onclick = async () => {
  $('preskocit').disabled = true;
  try { await api('preskocit', { method: 'POST' }); await new Promise(r => setTimeout(r, 1500)); await now(); } catch (e) { $('dalsi').textContent = e.message; }
  $('preskocit').disabled = false;
};
setInterval(() => { if (!$('sprava').hidden && document.visibilityState === 'visible') now(); }, 10000);

// ---------- přihlášení ----------
let loaded = false;
function showLogin(on) { $('loginbox').hidden = !on; $('sprava').hidden = on; if (on) $('heslo').focus(); }
async function enter() {
  if (!(await now())) { if ($('loginbox').hidden) showLogin(true); return false; }
  showLogin(false);
  if (loaded) return true;
  try { const { stav } = await api('stav'); list = stav.playlist; pv = stav.pv; loaded = true; render(); checkAll(); }
  catch (e) { $('list').innerHTML = '<li>Playlist se nepodařilo načíst. Zkus stránku načíst znovu.</li>'; $('save').disabled = true; }
  return true;
}
$('loginbox').onsubmit = async e => {
  e.preventDefault(); $('login').disabled = true; $('loginmsg').textContent = '';
  try { await api('prihlasit', { method: 'POST', body: JSON.stringify({ heslo: $('heslo').value }) }); $('heslo').value = ''; if (!(await enter())) $('loginmsg').textContent = 'Přihlášení se neuložilo. Povol v prohlížeči cookies.'; }
  catch (x) { $('loginmsg').textContent = x.message; $('loginmsg').classList.add('err'); }
  $('login').disabled = false;
};
$('logout').onclick = async () => { if (dirty && !confirm('Máš neuložené změny. Opravdu odhlásit?')) return; dirty = false; await api('odhlasit', { method: 'POST' }).catch(() => {}); location.reload(); };
enter();

// Upozornění na cookies YouTube: ukáže se, dokud ho návštěvník nepotvrdí.
try { if (!localStorage.getItem('cookies-ok')) { $('cookies').hidden = false; $('cookiesok').onclick = () => { $('cookies').hidden = true; localStorage.setItem('cookies-ok', '1'); }; } } catch {}
