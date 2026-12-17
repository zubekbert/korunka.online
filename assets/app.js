// Všechna zařízení počítají pozici ze stejného společného začátku (EPOCH),
// takže hrají stejně bez serveru. Playlist se točí dokola.
// Skladba je buď MP3 (typ "mp3" nebo bez typu), nebo YouTube video (typ "youtube").
// Volitelně má "text" (prostý text nebo LRC s časy) a "posun" (sekundy, posune časování textu).
const EPOCH = Date.UTC(2026, 0, 1);
const SILENCE = 'data:audio/wav;base64,UklGRuwAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YcgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
const $ = id => document.getElementById(id);
const audio = $('audio');
let list = [], total = 0, joined = false, cur = -1, lastSeek = 0, shown = -1, vol = 0.8;
let yt = null, ytReady = false, ytId = null, ytLoadedAt = 0, ytUnmutedAt = 0, ytNeedsTap = false, ytLag = 0.3, ytSeeks = 0, ytCheck = 0, ytEverPlayed = false, ytLoadedId = null, ytLastPlay = 0, ytStuckSince = 0, ytRetries = 0, lines = [], lineIdx = -1;

const pisn = n => n + (n === 1 ? ' písnička' : n > 1 && n < 5 ? ' písničky' : ' písniček');
const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const isYt = tr => tr.typ === 'youtube';

function where() {
  let t = ((Date.now() - EPOCH) / 1000) % total;
  for (let i = 0; i < list.length; i++) { if (t < list[i].delka) return { i, t }; t -= list[i].delka; }
  return { i: 0, t: 0 };
}

// ---------- text písničky ----------
function parseText(s) {
  const timed = [], plain = [];
  for (const raw of (s || '').split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    tags.forEach(m => timed.push({ t: +m[1] * 60 + +m[2], text }));
    if (!tags.length && !/^\s*\[/.test(raw)) plain.push({ t: null, text });
  }
  if (timed.length) return timed.sort((a, b) => a.t - b.t);
  while (plain.length && !plain[0].text) plain.shift();
  return plain;
}

function showTrack(i) {
  const tr = list[i], box = $('lyrics');
  lines = parseText(tr.text); lineIdx = -1;
  box.replaceChildren(...lines.map(l => { const p = document.createElement('p'); p.textContent = l.text || (l.t == null ? ' ' : '♪'); return p; }));
  box.classList.toggle('static', !!lines.length && lines[0].t == null);
  box.hidden = !lines.length; box.scrollTop = 0;
  $('video').hidden = !isYt(tr);
  if (isYt(tr)) $('thumb').src = `https://i.ytimg.com/vi/${tr.id}/hqdefault.jpg`;
  $('stage').hidden = box.hidden && !isYt(tr);
  [...$('tracks').children].forEach((li, n) => li.classList.toggle('now', n === i));
}

function updateLyrics(t) {
  if (!lines.length || lines[0].t == null) return;
  const at = t + (list[shown].posun || 0);
  let k = -1;
  for (let n = 0; n < lines.length && lines[n].t <= at; n++) k = n;
  if (k === lineIdx) return;
  lineIdx = k;
  const box = $('lyrics'), ps = box.children;
  [...ps].forEach((p, n) => p.classList.toggle('on', n === k));
  if (k >= 0) box.scrollTo({ top: ps[k].offsetTop - box.clientHeight / 2 + ps[k].clientHeight / 2, behavior: 'smooth' });
}

// ---------- MP3 ----------
function syncAudio(i, t) {
  if (i !== cur) {
    cur = i; audio.src = list[i].soubor;
    audio.addEventListener('loadedmetadata', () => { audio.currentTime = where().t; lastSeek = Date.now(); }, { once: true });
    audio.play().catch(() => {});
    return;
  }
  // audio.ended: písnička skončila o kousek dřív než v rozpisu -> počkat na další, nepouštět ji znovu od začátku.
  if (audio.readyState < 2 || audio.seeking || audio.ended) return;
  if (audio.paused) audio.play().catch(() => {});
  const diff = audio.currentTime - t;
  if (Math.abs(diff) > 0.4 && Date.now() - lastSeek > 3000) { audio.currentTime = t + 0.1; audio.playbackRate = 1; lastSeek = Date.now(); }
  else if (Math.abs(diff) > 0.02) audio.playbackRate = Math.min(1.05, Math.max(0.95, 1 - diff * 0.4));
  else audio.playbackRate = 1;
}
function stopAudio() { if (cur !== -1) { audio.pause(); cur = -1; } }

// ---------- YouTube ----------
function loadYtApi() {
  if ($('ytapi')) return;
  window.onYouTubeIframeAPIReady = () => {
    yt = new YT.Player('ytplayer', {
      playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, iv_load_policy: 3, fs: 0 },
      events: { onReady: () => { ytReady = true; yt.setVolume(vol * 100); } }
    });
  };
  const s = document.createElement('script'); s.id = 'ytapi'; s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s);
}
function syncYt(tr, t) {
  if (!ytReady) return;
  // Prohlížeče spustí video samy jen ztlumené -> spustíme ztlumené a zvuk zapneme, jakmile hraje.
  const now0 = Date.now();
  if (ytId !== tr.id) { ytId = tr.id; ytUnmutedAt = 0; ytSeeks = 0; ytCheck = 0; ytEverPlayed = false; ytRetries = 0; }
  const st = yt.getPlayerState(), playing = st === YT.PlayerState.PLAYING;
  if (playing) ytEverPlayed = true;
  // Pojistka: video už hrálo a pak déle než 45 s stojí (např. se nenačetla reklama) -> načíst znovu.
  if (st === YT.PlayerState.UNSTARTED && ytEverPlayed) {
    if (!ytStuckSince) ytStuckSince = now0;
    else if (now0 - ytStuckSince > 45000) { ytLoadedId = null; ytStuckSince = 0; ytEverPlayed = false; }
  } else ytStuckSince = 0;
  // Video se do 40 s vůbec nerozjelo (reklama se nenačetla apod.) -> zkusit načíst znovu, nejvýš 2×.
  if (!ytEverPlayed && ytLoadedId === tr.id && now0 - ytLoadedAt > 40000 && ytRetries < 2) { ytRetries++; ytLoadedId = null; }
  // Načtení videa. Žádné opakované načítání: během reklamy YouTube hlásí "nespuštěno"
  // a nové načtení by reklamu pustilo znovu. Po reklamě se video samo dorovná skokem.
  if (ytLoadedId !== tr.id) {
    ytLoadedId = tr.id; ytUnmutedAt = 0; yt.mute(); yt.loadVideoById({ videoId: tr.id, startSeconds: t + 1 }); ytLoadedAt = lastSeek = now0; return;
  }
  if (playing && !ytUnmutedAt && !ytNeedsTap) { yt.unMute(); yt.setVolume(vol * 100); ytUnmutedAt = Date.now(); }
  // Prohlížeč zvuk nepovolil a video zastavil -> hraj dál ztlumeně a nabídni tlačítko pro zvuk.
  if (st === YT.PlayerState.PAUSED && ytUnmutedAt && Date.now() - ytUnmutedAt < 3000) { ytNeedsTap = true; yt.mute(); }
  $('ytsound').hidden = !ytNeedsTap;
  $('ythint').hidden = playing || ytNeedsTap || Date.now() - ytLoadedAt < 4000;
  if (!playing) { if (st !== YT.PlayerState.BUFFERING && now0 - ytLastPlay > 2000) { yt.playVideo(); ytLastPlay = now0; } return; }
  const diff = yt.getCurrentTime() - t, now = Date.now();
  // Po skoku změříme, o kolik se minul, a příště to započítáme (každé zařízení se samo zkalibruje).
  if (ytCheck && now >= ytCheck) { ytLag = Math.min(2, Math.max(0, ytLag - diff)); ytCheck = 0; }
  const limit = ytSeeks < 3 ? 0.08 : 0.35;
  if (Math.abs(diff) > limit && now - lastSeek > 2500) { yt.seekTo(t + ytLag, true); lastSeek = now; ytCheck = now + 1500; ytSeeks++; }
}
function stopYt() { if (ytId) { ytId = ytLoadedId = null; if (ytReady) yt.stopVideo(); } $('ythint').hidden = $('ytsound').hidden = true; }
$('ytsound').onclick = () => { ytNeedsTap = false; ytUnmutedAt = Date.now(); yt.unMute(); yt.setVolume(vol * 100); yt.playVideo(); $('ytsound').hidden = true; };

// ---------- hlavní smyčka ----------
function tick() {
  const { i, t } = where(), tr = list[i];
  if (i !== shown) { shown = i; showTrack(i); mediaInfo(tr); }
  $('track').textContent = tr.nazev; $('status').textContent = tr.interpret || '';
  $('elapsed').textContent = fmt(t); $('duration').textContent = fmt(tr.delka);
  $('bar').style.width = (t / tr.delka * 100) + '%';
  updateLyrics(t);
  $('thumb').hidden = joined;
  if (joined) {
    if (isYt(tr)) { stopAudio(); syncYt(tr, t); } else { stopYt(); syncAudio(i, t); }
  }
  $('disc').classList.toggle('playing', joined);
}

// Konec MP3 -> hned další (i když je stránka na pozadí a časovač běží pomaleji).
audio.addEventListener('ended', () => { if (joined) tick(); });

// Informace na zamčené obrazovce + nenechat telefon usnout, dokud se poslouchá.
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock && document.visibilityState === 'visible') { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.onrelease = () => { wakeLock = null; }; }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (joined) { keepAwake(true); tick(); } });
function mediaInfo(tr) {
  try { if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: tr.nazev, artist: tr.interpret || 'Koledy spolu', artwork: isYt(tr) ? [{ src: `https://i.ytimg.com/vi/${tr.id}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }] : [] }); } catch {}
}

$('join').onclick = () => {
  joined = !joined;
  if (joined) {
    // iPhone povolí zvuk jen po klepnutí: "odemkneme" přehrávač hned teď.
    if (isYt(list[where().i])) { audio.src = SILENCE; audio.play().catch(() => {}); }
    tick(); keepAwake(true);
    $('join').innerHTML = '<span>■</span> Zastavit';
  } else {
    stopAudio(); stopYt(); tick(); keepAwake(false);
    $('join').innerHTML = '<span>▶</span> Poslouchat';
  }
};
$('volume').oninput = e => { vol = +e.target.value; audio.volume = vol; if (ytReady) yt.setVolume(vol * 100); };
audio.volume = vol;

fetch(new URLSearchParams(location.search).get('pl')?.match(/^test\/[\w-]+\.json$/)?.[0] || 'playlist.json', { cache: 'no-store' }).then(r => r.json()).then(p => {
  list = p; total = p.reduce((s, t) => s + t.delka, 0);
  $('tracks').replaceChildren(...p.map(t => {
    const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span');
    b.textContent = t.nazev; s.textContent = (isYt(t) ? 'YouTube · ' : '') + fmt(t.delka);
    li.append(b, s); return li;
  }));
  $('count').textContent = pisn(p.length) + ' · ' + fmt(total) + ' dokola';
  if (p.some(isYt)) loadYtApi();
  $('join').disabled = false; tick(); setInterval(tick, 500);
}).catch(() => { $('track').textContent = 'Playlist se nepodařilo načíst'; });
