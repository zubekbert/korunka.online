// Všechna zařízení počítají pozici ze stejného společného začátku (EPOCH),
// takže hrají stejně bez serveru. Playlist se točí dokola.
const EPOCH = Date.UTC(2026, 0, 1);
const $ = id => document.getElementById(id);
const audio = $('audio');
let list = [], total = 0, joined = false, cur = -1, lastSeek = 0;

const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

function where() {
  let t = ((Date.now() - EPOCH) / 1000) % total;
  for (let i = 0; i < list.length; i++) { if (t < list[i].delka) return { i, t }; t -= list[i].delka; }
  return { i: 0, t: 0 };
}

function load(i) {
  cur = i; audio.src = list[i].soubor;
  audio.addEventListener('loadedmetadata', () => { audio.currentTime = where().t; lastSeek = Date.now(); }, { once: true });
  audio.play().catch(() => {});
}

function tick() {
  const { i, t } = where(), tr = list[i];
  $('track').textContent = tr.nazev; $('status').textContent = tr.interpret;
  $('elapsed').textContent = fmt(t); $('duration').textContent = fmt(tr.delka);
  $('bar').style.width = (t / tr.delka * 100) + '%';
  [...$('tracks').children].forEach((li, n) => li.classList.toggle('now', n === i));
  if (!joined) return;
  if (i !== cur) return load(i);
  if (audio.readyState < 2 || audio.seeking) return;
  if (audio.paused) audio.play().catch(() => {});
  const diff = audio.currentTime - t;
  if (Math.abs(diff) > 0.4 && Date.now() - lastSeek > 3000) { audio.currentTime = t + 0.1; audio.playbackRate = 1; lastSeek = Date.now(); }
  else if (Math.abs(diff) > 0.02) audio.playbackRate = Math.min(1.05, Math.max(0.95, 1 - diff * 0.2));
  else audio.playbackRate = 1;
  $('disc').classList.toggle('playing', !audio.paused);
}

$('join').onclick = () => {
  joined = !joined;
  if (joined) { load(where().i); $('join').innerHTML = '<span>■</span> Zastavit'; }
  else { audio.pause(); cur = -1; $('disc').classList.remove('playing'); $('join').innerHTML = '<span>▶</span> Poslouchat'; }
};
$('volume').oninput = e => { audio.volume = e.target.value; };
audio.volume = 0.8;

fetch('playlist.json', { cache: 'no-store' }).then(r => r.json()).then(p => {
  list = p; total = p.reduce((s, t) => s + t.delka, 0);
  $('tracks').innerHTML = p.map(t => `<li><b></b><span>${fmt(t.delka)}</span></li>`).join('');
  [...$('tracks').children].forEach((li, n) => li.querySelector('b').textContent = p[n].nazev);
  $('count').textContent = p.length + ' koled · ' + fmt(total) + ' dokola';
  $('join').disabled = false; tick(); setInterval(tick, 500);
}).catch(() => { $('track').textContent = 'Playlist se nepodařilo načíst'; });
