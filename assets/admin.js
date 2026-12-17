const REPO = 'zubekbert/korunka.online', BRANCH = 'Vánoce';
const API = `https://api.github.com/repos/${REPO}/contents/`;
const $ = id => document.getElementById(id);
let list = [], editing = -1, dirty = false;

const pisn = n => n + (n === 1 ? ' písnička' : n > 1 && n < 5 ? ' písničky' : ' písniček');
const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const msg = (t, err) => { $('msg').textContent = t; $('msg').classList.toggle('err', !!err); };
const busy = t => { $('msg').innerHTML = '<span class="spin"></span>'; $('msg').append(t); $('msg').classList.remove('err'); };
const tok = () => { try { return localStorage.getItem('gh_token') || ''; } catch { return ''; } };
const b64enc = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));

async function gh(path, opt = {}) {
  const url = API + path.split('/').map(encodeURIComponent).join('/') + (opt.method ? '' : '?ref=' + encodeURIComponent(BRANCH));
  const headers = { Accept: 'application/vnd.github+json' };
  if (tok()) headers.Authorization = 'Bearer ' + tok();
  const r = await fetch(url, { ...opt, headers, cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 401 ? 'Token nefunguje – vytvoř nový.' : r.status === 403 || r.status === 404 && opt.method ? 'Token nemá právo zapisovat do korunka.online.' : (j.message || 'Chyba ' + r.status));
  return j;
}
async function put(path, content, message) {
  const sha = await gh(path).then(j => j.sha).catch(() => undefined);
  return gh(path, { method: 'PUT', body: JSON.stringify({ message, content, branch: BRANCH, sha }) });
}

// ---------- seznam ----------
function render() {
  const ul = $('list');
  $('total').textContent = list.length ? pisn(list.length) + ' · ' + fmt(list.reduce((x, t) => x + t.delka, 0)) : '';
  $('savebar').classList.toggle('dirty', dirty);
  $('savestate').textContent = dirty ? '● Máš neuložené změny – nezapomeň uložit.' : 'Všechno je uložené.';
  if (!list.length) { ul.innerHTML = '<li>Playlist je prázdný – přidej první písničku.</li>'; return; }
  ul.replaceChildren(...list.map((t, i) => {
    const li = document.createElement('li'), num = document.createElement('span'), th = document.createElement('div'), info = document.createElement('div'), small = document.createElement('small'), b = document.createElement('div');
    num.className = 'num'; num.textContent = i + 1;
    th.className = 'th';
    if (t.typ === 'youtube') th.style.backgroundImage = `url(https://i.ytimg.com/vi/${t.id}/mqdefault.jpg)`; else th.textContent = '🎵';
    info.className = 't'; info.textContent = t.nazev;
    const timed = t.text && /\[\d+:\d+/.test(t.text);
    [[t.typ === 'youtube' ? 'YouTube' : 'MP3', ''], [fmt(t.delka), ''], [t.text ? (timed ? '✓ text s časováním' : '✓ text') : 'bez textu', t.text ? 'ok' : '']].forEach(([x, c]) => { const g = document.createElement('span'); g.className = 'tag ' + c; g.textContent = x; small.append(g); });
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
    const best = r.find(x => x.syncedLyrics && Math.abs(x.duration - t.delka) < 10) || r.find(x => x.syncedLyrics) || r.find(x => x.plainLyrics);
    return best ? (best.syncedLyrics || best.plainLyrics) : '';
  } catch { return ''; }
}

// ---------- YouTube ----------
let ytApi;
const loadYtApi = () => ytApi ||= new Promise(res => {
  window.onYouTubeIframeAPIReady = res;
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s);
});
const parseYt = u => { const m = u.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})/); return m ? m[1] : (/^[\w-]{11}$/.test(u) ? u : null); };
async function ytInfo(id) {
  await loadYtApi();
  return new Promise(res => {
    const host = document.createElement('div'); $('ythidden').replaceChildren(host);
    let done = false, p;
    const fin = v => { if (done) return; done = true; try { p.destroy(); } catch {} res(v); };
    p = new YT.Player(host, {
      videoId: id, playerVars: { playsinline: 1, mute: 1, controls: 0 },
      events: {
        onReady: () => { const d = p.getDuration(); if (d > 0) fin({ delka: d }); else { p.mute(); p.playVideo(); } },
        onStateChange: () => { const d = p.getDuration(); if (d > 0) fin({ delka: d }); },
        onError: e => fin({ chyba: e.data === 101 || e.data === 150 ? 'Autor tohohle videa nedovolil jeho přehrávání na jiných webech. Zkus jiné video (např. lyric video od jiného kanálu).' : 'Video nejde načíst.' })
      }
    });
    setTimeout(() => fin({ chyba: 'Nepodařilo se zjistit délku videa.' }), 20000);
  });
}
$('addyt').onclick = async () => {
  const id = parseYt($('yturl').value.trim());
  if (!id) return msg('Tohle nevypadá jako odkaz na YouTube video.', true);
  if (list.some(t => t.id === id)) return msg('Tohle video už v playlistu je.', true);
  $('addyt').disabled = true; busy('Zjišťuji název a délku videa…');
  const o = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id)).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const info = await ytInfo(id);
  if (info.chyba) { $('addyt').disabled = false; return msg(info.chyba, true); }
  const t = { typ: 'youtube', id, nazev: o.title || id, interpret: o.author_name || '', delka: Math.round(info.delka * 1000) / 1000 };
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
  if (!tok()) return msg('Nejdřív nahoře vlož GitHub token.', true);
  for (const f of files) {
    try {
      if (f.size > 50e6) { msg(f.name + ' je moc velký (max 50 MB).', true); continue; }
      const delka = await audioLength(f);
      if (!delka || !isFinite(delka)) { msg(f.name + ' nejde přehrát.', true); continue; }
      busy('Nahrávám ' + f.name + '…');
      const safe = f.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '-').toLowerCase();
      const path = 'hudba/' + Date.now() + '-' + safe;
      await put(path, b64enc(new Uint8Array(await f.arrayBuffer())), 'Přidána písnička ' + f.name);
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
  $('e-nazev').value = t.nazev; $('e-interpret').value = t.interpret || ''; $('e-text').value = t.text || ''; $('e-posun').value = t.posun || 0;
  $('editor').classList.remove('hidden'); $('editor').scrollIntoView({ behavior: 'smooth' });
}
$('e-find').onclick = async () => {
  $('e-find').textContent = 'Hledám…';
  const text = await findLyrics({ ...list[editing], nazev: $('e-nazev').value, interpret: $('e-interpret').value });
  $('e-find').textContent = 'Najít text automaticky';
  if (text) $('e-text').value = text; else alert('Text se nenašel. Zkus upravit název (jen název písničky a interpret).');
};
$('e-ok').onclick = () => {
  const t = list[editing];
  t.nazev = $('e-nazev').value.trim() || t.nazev; t.interpret = $('e-interpret').value.trim();
  const text = $('e-text').value.trim(); if (text) t.text = text; else delete t.text;
  const posun = parseFloat($('e-posun').value) || 0; if (posun) t.posun = posun; else delete t.posun;
  $('editor').classList.add('hidden'); changed();
};
$('e-cancel').onclick = () => $('editor').classList.add('hidden');

// ---------- uložení ----------
$('save').onclick = async () => {
  if (!tok()) { $('tokenbox').scrollIntoView({ behavior: 'smooth' }); return msg('Nejdřív nahoře vlož GitHub token.', true); }
  if (!list.length) return msg('Playlist nesmí být prázdný.', true);
  $('save').disabled = true; $('savestate').innerHTML = '<span class="spin"></span>Ukládám…';
  try {
    await put('playlist.json', b64enc(new TextEncoder().encode(JSON.stringify(list, null, 2) + '\n')), 'Úprava playlistu');
    dirty = false; render(); $('savestate').textContent = '✓ Uloženo! Na webu se to projeví asi za 1–2 minuty.';
  } catch (e) { render(); $('savestate').textContent = '✕ Nepodařilo se uložit: ' + e.message; }
  $('save').disabled = false;
};
window.onbeforeunload = () => dirty ? true : undefined;

$('savetoken').onclick = () => {
  try { localStorage.setItem('gh_token', $('token').value.trim()); } catch {}
  $('token').value = ''; if (!tok()) msg('Token se nepodařilo uložit.', true); showToken();
};
$('changetoken').onclick = () => { $('tokenform').hidden = false; $('tokenok').hidden = true; $('token').focus(); };
function showToken() { const ok = !!tok(); $('tokenform').hidden = ok; $('tokenok').hidden = !ok; $('tokenbox').classList.toggle('done', ok); }
showToken();

gh('playlist.json').then(j => { list = JSON.parse(b64dec(j.content)); render(); })
  .catch(() => fetch('playlist.json', { cache: 'no-store' }).then(r => r.json()).then(p => { list = p; render(); }))
  .catch(e => { $('list').innerHTML = '<li>Playlist se nepodařilo načíst.</li>'; });
