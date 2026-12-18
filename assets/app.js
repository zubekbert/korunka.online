// Koledy spolu – všechna zařízení hrají totéž.
// Každé si z přesného času spočítá, která písnička a která vteřina má právě znít.
// Playlist se točí dokola od společného začátku (EPOCH, po přeskočení nebo změně playlistu pošle server jiný).
// Server jen řekne, co hrát. Když vypadne, hraje se dál podle času.
// Skladba je MP3 (typ "mp3" nebo bez typu), nebo YouTube video (typ "youtube").
// Volitelně má "text" (prostý nebo LRC s časy) a "posun" (sekundy, posune časování textu).
const EPOCH = Date.UTC(2026, 0, 1);
const SILENCE = 'data:audio/wav;base64,UklGRuwAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YcgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const audio = $('audio');
const PL_URL = new URLSearchParams(location.search).get('pl')?.match(/^test\/[\w-]+\.json$/)?.[0] || 'playlist.json';
let list = [], total = 0, anchor = EPOCH, plText = '', joined = false, shown = -1, lines = [], lineIdx = -1;

const pisn = n => n + (n === 1 ? ' písnička' : n > 1 && n < 5 ? ' písničky' : ' písniček');
const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const text = (id, s) => { const e = $(id); if (e.textContent !== s) e.textContent = s; }; // nezměněný text nepřepisovat
const isYt = tr => tr.typ === 'youtube';

// fetch s časovým limitem, ať na špatné síti nic nevisí donekonečna.
function get(url, opt, ms = 10000) {
  const c = new AbortController(), id = setTimeout(() => c.abort(), ms);
  return fetch(url, { ...opt, signal: c.signal }).finally(() => clearTimeout(id));
}

// ---------- přesný čas ----------
// Hodiny zařízení můžou jít špatně, a i malý rozdíl mezi dvěma zařízeními je slyšet jako ozvěna.
// Cloudflare posílá čas na milisekundy (api/cas). Ptáme se několikrát a bereme nejrychlejší odpověď:
// chyba je nejvýš polovina doby, kterou dotaz putoval, obvykle pár milisekund.
let clockErr = Infinity; // jak přesně čas známe (ms)
async function syncPrecise() {
  let best = null;
  for (let k = 0; k < 7; k++) {
    if (k) await sleep(120);
    const p = performance.now(), a = Date.now();
    const r = await get('api/cas', { cache: 'no-store' }, 3000);
    const rtt = performance.now() - p, s = +(await r.text());
    if (!r.ok || !(s > 1.7e12)) return false;
    if (k && (!best || rtt < best.rtt)) best = { rtt, off: s - (a + rtt / 2) }; // první dotaz otevírá spojení, ten se nepočítá
    if (best?.rtt < 25 && k > 2) break;
  }
  // Novější měření platí, jen když není o moc horší než to, co už víme (cesta po síti se mění).
  if (best.rtt / 2 < clockErr * 2 + 15) { clockOffset = best.off; clockErr = best.rtt / 2; }
  return true;
}
// Bez serveru zbývá hlavička Date, ta je ale jen na celé vteřiny.
// Každý dotaz proto řekne jen rozmezí, kde odchylka leží; dotazy mířené na přelom vteřiny ho zúží.
// Opravuje se jen tehdy, když hodiny zařízení do rozmezí prokazatelně nepatří.
let clockOffset = 0, clockBusy = false, clockDrift = Date.now() - performance.now();
const now = () => Date.now() + clockOffset;

async function syncClock() {
  if (clockBusy) return;
  clockBusy = true;
  if (API) { try { if (await syncPrecise()) { clockBusy = false; return; } } catch {} }
  let lo = -Infinity, hi = Infinity, rtt = Infinity;
  const fix = () => { if (hi - lo <= 2500 && (clockOffset < lo || clockOffset > hi)) clockOffset = (lo + hi) / 2; };
  try {
    for (let k = 0; k < 9 && hi - lo > 120; k++) {
      if (k) await sleep(1000 - (((Date.now() + (lo + hi) / 2 + rtt / 2) % 1000) + 1000) % 1000);
      const a = Date.now(), p = performance.now();
      const r = await get(PL_URL, { method: 'HEAD', cache: 'no-store' });
      const b = a + performance.now() - p, d = Date.parse(r.headers.get('date'));
      if (!d) break;
      rtt = Math.min(rtt, b - a);
      const l = Math.max(lo, d - b), h = Math.min(hi, d + 1000 - a);
      if (l > h) { lo = -Infinity; hi = Infinity; break; } // odpovědi si odporují -> nic neměnit
      lo = l; hi = h;
      if (!joined) fix();
    }
  } catch {}
  fix();
  clockBusy = false;
  if (hi === Infinity) setTimeout(syncClock, 20000); // nepovedlo se -> zkusit později
}

function where() {
  let t = ((((now() - anchor) / 1000) % total) + total) % total;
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

// ---------- řízení přehrávání (stejné pro MP3 i YouTube) ----------
// p = přehrávač: pos(), playing(), stalled(), ended(), buffered(x), seek(x), rate(r), hold(), resume()
//  malá odchylka  -> neslyšitelně zrychlit/zpomalit,
//  napřed         -> chvilku podržet a pustit přesně včas,
//  pozadu         -> skočit; když data ještě nejsou stažená, tak s náskokem podle rychlosti připojení.
// Plynulost má přednost: každý skok je krátké zaseknutí. Aplikace se proto učí, jak dlouho skok a puštění
// na tomhle zařízení trvá, a když se srovnat nedaří, zkouší to čím dál méně často.
const ctl = { lead: 1, gap: 3000, seekAt: -1e9, pending: null, holding: 0, fresh: false, rate: 1, okSince: 0, stallAt: 0, stalls: [],
  quick: 0.3, wake: /Apple/.test(navigator.vendor) ? 0.12 : 0.015, woke: 0, // Safari se po pauze rozjíždí o ~0,13 s později (naměřeno)
   tries: 0, seen: [], rateAt: -1e9, rateBad: 0, fine: 0 };
const sec = () => performance.now();
// Co se stránka o zařízení naučila, platí i příště: první start pak sedí napoprvé.
let learned = {};
try { learned = JSON.parse(localStorage.getItem('zarizeni')) || {}; } catch {}
for (const k of ['quick', 'wake']) if (learned[k] >= 0 && learned[k] < 2) ctl[k] = learned[k];
const learn = x => { Object.assign(learned, x); try { localStorage.setItem('zarizeni', JSON.stringify(learned)); } catch {} };

function ctlStart(lead) { // právě se načítá nová skladba
  ctl.known = true;
  clearTimeout(ctl.holding);
  Object.assign(ctl, { holding: 0, pending: { at: sec(), lead }, fresh: true, rate: 1, seekAt: sec(), stallAt: 0, okSince: 0, woke: 0, seen: [], rateAt: -1e9, fine: 0 });
}
// Než se rychlost připojení změří na první písničce, odhadne se z toho, jak dlouho se načítal přehrávač.
const firstLead = () => { if (!ctl.known) { ctl.first = true; ctl.lead = Math.min(15, Math.max(1, Math.min(4, learned.first || 1), ytLoadTook / 2000)); } };
function setRate(p, r) { if (ctl.rate !== r) { ctl.rate = r; ctl.rateAt = sec(); p.rate(r); } }
function jump(p, t, lead, quick) {
  setRate(p, 1); p.seek(t + lead); if (quick) ctl.tries++; // síť má vlastní brzdu (gap)
  ctl.seekAt = sec(); ctl.fresh = true; ctl.okSince = 0; ctl.woke = 0; ctl.seen = [];
  ctl.pending = { at: sec(), lead, quick };
}

function follow(p, tr, t) {
  if (ctl.holding || p.ended()) return;
  const n = sec(), raw = p.pos() - t, left = tr.delka - t;

  if (!p.playing()) {
    if (!p.stalled()) return;
    if (!ctl.stallAt) {
      ctl.stallAt = n; ctl.seen = [];
      if (n - ctl.rateAt < 700) ctl.rateBad++; // na některých zařízeních změna rychlosti video zasekne -> přestat ji používat
      // Zasekávání během hraní -> příště si nechat větší náskok, ať se stihne víc stáhnout.
      else if (!ctl.pending && !ctl.woke && n - ctl.seekAt > 2000) {
        ctl.stalls = [...ctl.stalls.filter(x => n - x < 60000), n];
        if (ctl.stalls.length > 1) ctl.lead = Math.min(20, ctl.lead * 1.4 + 1);
      }
    }
    // Stahuje se už dávno odehrané místo -> radši začít stahovat to, co teprve přijde.
    if (raw < -Math.max(4, ctl.lead) && n - ctl.seekAt > Math.max(ctl.gap, 8000) && left > ctl.lead + 3) {
      ctl.gap = Math.min(30000, ctl.gap * 1.5);
      jump(p, t, ctl.lead, false);
    }
    return;
  }
  ctl.stallAt = 0;

  if (ctl.pending) { // první chvíle po načtení nebo skoku: kolik času to opravdu zabralo?
    const took = (n - ctl.pending.at) / 1000, need = took * 1.2 + 0.2;
    if (ctl.pending.quick) ctl.quick = took > ctl.quick ? Math.min(5, took * 1.15 + 0.1) : Math.max(0.2, (ctl.quick + took * 1.15 + 0.1) / 2);
    // Nahoru jen postupně: jeden výpadek nebo reklama ještě neznamená pomalou linku. Dolů rychle.
    else if (ctl.first && took < 6) { learn({ first: need }); ctl.lead = Math.max(1.2, need / 2); } // úplně první start trvá déle než všechny další
    else if (took < 15) ctl.lead = need > ctl.lead ? Math.min(20, need, ctl.lead * 1.5 + 1) : Math.max(0.6, (ctl.lead + need) / 2);
    ctl.pending = null; ctl.first = false;
  }
  // Hlášený čas umí na chvíli poskočit. Mimo první chvíli po skoku proto rozhoduje střed z posledních měření.
  ctl.seen = [...ctl.seen.slice(-4), raw];
  if (!ctl.fresh && ctl.seen.length < 3) return;
  const d = ctl.fresh ? raw : [...ctl.seen].sort((x, y) => x - y)[ctl.seen.length >> 1], off = Math.abs(d);
  if (ctl.woke && n - ctl.woke > 1200 && ctl.seen.length > 4) { // o kolik se po podržení rozjelo pozdě (nebo brzy), až se to ustálí
    ctl.woke = 0;
    if (off < 1.5) { ctl.wake = Math.min(2, Math.max(0, ctl.wake - d * 0.4)); /* jen napůl, jinak přestřelí tam a zpátky */ learn({ wake: ctl.wake, quick: ctl.quick }); }
  }
  const noRate = p.noRate || ctl.rateBad > 1;
  const wait = 1200 * 2 ** Math.min(ctl.tries, 5); // 1. skok hned, další nejdřív za 2,4 / 4,8 / … / 38 s

  if (d > (ctl.fresh ? 0.06 + ctl.wake : noRate ? 0.35 : 0.6) && d < Math.max(ctl.lead, ctl.quick) + 3 && (ctl.fresh || n - ctl.seekAt > wait)) { // napřed
    setRate(p, 1); p.hold(); ctl.seen = [];
    if (!ctl.fresh) { ctl.tries++; ctl.seekAt = n; }
    ctl.fresh = false;
    ctl.holding = setTimeout(() => { ctl.holding = 0; ctl.woke = sec(); if (joined) p.resume(); }, Math.max(0, (d - ctl.wake) * 1000));
    return;
  }
  if (off > (noRate ? 0.35 : 0.6)) { // pozadu nebo úplně mimo
    if (p.buffered(t + ctl.quick)) { if (n - ctl.seekAt > wait) return jump(p, t, ctl.quick, true); }
    else {
      if (n - ctl.seekAt > ctl.gap && left > ctl.lead + 3) { ctl.gap = Math.min(30000, ctl.gap * 1.5); return jump(p, t, ctl.lead, false); }
    }
    ctl.okSince = 0;
  } else if (noRate && off > 0.15 && !ctl.woke && ctl.fine < 3 && ctl.seen.length > 4 && ctl.seen.every(x => x * d > 0.01) && n - ctl.seekAt > 6000 && left > 15 && p.buffered(t + ctl.quick + 0.5)) {
    // Bez změn rychlosti (Safari) by malá odchylka zůstala celou písničku a je slyšet jako ozvěna.
    // Skok kousek dopředu a přesné počkání ji srovná. Pauza musí trvat aspoň půl vteřiny, kratší Safari přeskočí.
    // Nejvýš třikrát za písničku, ať se nesekne víckrát.
    ctl.fine++; return jump(p, t, ctl.quick + 0.7, true);
  } else if (!ctl.okSince) ctl.okSince = n;
  else if (n - ctl.okSince > 20000) { ctl.gap = 3000; ctl.tries = 0; }
  ctl.fresh = false;

  // Jemné dorovnání. Rychlost se nemění častěji než jednou za vteřinu a každá změna musí mít důvod.
  if (n - ctl.rateAt < 1000 || ctl.woke) return;
  const to1 = off < 0.02 || (ctl.rate > 1) === (d > 0); // srovnáno, nebo už přetaženo na druhou stranu
  if (noRate || off > 3) setRate(p, 1);
  else if (ctl.rate !== 1) { if (to1) setRate(p, 1); else if (off > 0.25) setRate(p, d > 0 ? 0.9 : 1.1); else if (off < 0.12) setRate(p, d > 0 ? 0.95 : 1.05); }
  else if (off > 0.04) setRate(p, off > 0.15 ? (d > 0 ? 0.9 : 1.1) : (d > 0 ? 0.95 : 1.05));
}

// ---------- MP3 ----------
let cur = null;
const mp3 = {
  pos: () => audio.currentTime,
  playing: () => !audio.paused && audio.readyState > 2 && !audio.seeking,
  stalled: () => !audio.paused && audio.readyState > 0,
  ended: () => audio.ended,
  buffered: x => { const b = audio.buffered; for (let i = 0; i < b.length; i++) if (b.start(i) <= x && b.end(i) > x + 0.5) return true; return false; },
  seek: x => { audio.currentTime = x; },
  rate: r => { audio.playbackRate = r; },
  hold: () => audio.pause(),
  resume: () => audio.play().catch(() => {}),
};
function syncAudio(tr, t) {
  if (tr.soubor !== cur) {
    cur = tr.soubor; firstLead(); ctlStart(ctl.lead); audio.src = cur; audio.playbackRate = 1;
    audio.addEventListener('loadedmetadata', () => { if (cur === tr.soubor) { const x = where().t + ctl.lead; if (x < tr.delka - 1) audio.currentTime = x; } }, { once: true });
    audio.play().catch(() => {});
    return;
  }
  if (audio.error && sec() - ctl.seekAt > 5000) { cur = null; return; } // síť vypadla -> zkusit znovu
  if (audio.ended && t < Math.min(tr.delka, audio.duration) - 3) { cur = null; return; } // playlist o jedné písničce: znovu od začátku
  if (audio.paused && !ctl.holding && !audio.ended) audio.play().catch(() => {});
  follow(mp3, tr, t);
}
function stopAudio() { if (cur) { audio.pause(); cur = null; clearTimeout(ctl.holding); ctl.holding = 0; } }

// ---------- YouTube ----------
// Prohlížeče spustí video samy jen ztlumené -> spustíme ztlumené a zvuk zapneme, jakmile hraje.
let yt = null, ytReady = false, ytMadeAt = 0, ytLoadTook = 0, ytId = null, ytLoadedAt = 0, ytPlayed = false, ytUnmutedAt = 0,
  ytNeedsTap = false, ytSynced = false, ytLastPlay = 0, ytStuckSince = 0, ytRetries = 0, ytError = 0;
const ytState = () => yt.getPlayerState();
const ytPlayer = {
  // Safari a všechny prohlížeče na iPhonu: každá změna rychlosti video na čtvrt vteřiny zastaví, dorovnávání by ho sekalo pořád dokola.
  noRate: /Apple/.test(navigator.vendor),
  pos: () => yt.getCurrentTime(),
  playing: () => ytState() === YT.PlayerState.PLAYING,
  stalled: () => ytState() === YT.PlayerState.BUFFERING,
  ended: () => ytState() === YT.PlayerState.ENDED,
  buffered: x => x > yt.getCurrentTime() && x + 1 < yt.getVideoLoadedFraction() * yt.getDuration(),
  seek: x => yt.seekTo(x, true),
  rate: r => yt.setPlaybackRate(r),
  hold: () => yt.pauseVideo(),
  resume: () => yt.playVideo(),
};
let ytApiAt = 0;
function loadYtApi() {
  ytApiAt = sec();
  if (window.YT?.Player) return makeYt();
  window.onYouTubeIframeAPIReady = makeYt;
  const s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  s.onerror = () => { s.remove(); setTimeout(loadYtApi, 3000); };
  document.head.append(s);
}
function makeYt() {
  if (yt) { try { yt.destroy(); } catch {} }
  if (!$('ytplayer')) { const d = document.createElement('div'); d.id = 'ytplayer'; $('video').prepend(d); }
  ytReady = false; ytId = null; capsOff = null; ytMadeAt = sec();
  yt = new YT.Player('ytplayer', {
    playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, iv_load_policy: 3, fs: 0, cc_load_policy: 0 },
    events: {
      onReady: () => { ytReady = true; ytLoadTook = sec() - ytApiAt; yt.setVolume(100); if (joined) tick(); },
      onStateChange: () => { if (joined) tick(); },
      onError: e => { ytError = e.data; },
    },
  });
}
// Titulky vypnout: některá videa je zapínají sama. Čtyřikrát na video (hned a po 1, 3 a 10 s), protože YouTube je někdy načte později.
let capsOff = null;
function noCaptions() {
  const id = yt.getVideoData?.()?.video_id, n = sec(); if (!id) return;
  if (capsOff?.id !== id) capsOff = { id, k: 0, at: n };
  if (capsOff.k > 3 || n - capsOff.at < [0, 1000, 3000, 10000][capsOff.k]) return;
  capsOff.k++; try { yt.setOption('captions', 'track', {}); } catch {}
}
function loadVideo(tr, t) {
  firstLead();
  // Safari neumí krátkou pauzu: video proto načíst o kus víc dopředu, ať na začátku vždy pořádně počká (ještě ztlumené).
  const lead = (t < 3 && ctl.lead < 1.5 ? Math.min(ctl.lead, 0.8) : ctl.lead) + (ytPlayer.noRate ? 0.4 : 0);
  ytId = tr.id; ytPlayed = ytSynced = false; ytUnmutedAt = 0; ytStuckSince = 0; ytError = 0; ytLoadedAt = sec();
  ctlStart(lead); yt.mute(); yt.loadVideoById({ videoId: tr.id, startSeconds: Math.min(t + lead, tr.delka - 1) }); yt.setPlaybackRate(1);
}
function syncYt(tr, t) {
  const n = sec();
  if (!ytReady) { if (yt && navigator.onLine && n - ytMadeAt > 45000) makeYt(); return; } // přehrávač se nenačetl
  if (ytId !== tr.id) { ytRetries = 0; return loadVideo(tr, t); }
  noCaptions();
  const st = ytState(), playing = st === YT.PlayerState.PLAYING, banned = [100, 101, 150].includes(ytError);
  if (playing) { ytPlayed = true; ytError = 0; }
  $('ytsound').hidden = !ytNeedsTap;
  $('ythint').hidden = playing || ytNeedsTap || !!ctl.holding || n - ytLoadedAt < 4000;
  $('ythint').textContent = st === YT.PlayerState.ENDED ? 'Za chvilku začne další písnička.'
    : banned ? 'Tohle video YouTube nedovolil přehrát. Další písnička naskočí sama.'
    : navigator.onLine ? 'Načítám video… Když běží reklama, po ní se samo srovná. Jinak klepni na video.' : 'Nejde internet. Jakmile naskočí, hudba se sama srovná.';
  if (banned) return;
  // Pojistky. Během reklamy YouTube hlásí "nespuštěno", proto se nové načtení zkouší až po dlouhé době.
  if (st !== YT.PlayerState.UNSTARTED) ytStuckSince = 0; else if (!ytStuckSince) ytStuckSince = n;
  const stuck = ytStuckSince && n - ytStuckSince > 45000 && ytRetries < 3;
  const failed = ytError && n - ytLoadedAt > 5000 * (1 + ytRetries);
  if (stuck || failed) { ytRetries++; return loadVideo(tr, t); }
  if (st === YT.PlayerState.ENDED) { if (t < Math.min(tr.delka, yt.getDuration()) - 3) loadVideo(tr, t); return; } // playlist o jedné písničce
  // Prohlížeč zvuk nepovolil a video zastavil -> hraj dál ztlumeně a nabídni tlačítko pro zvuk.
  if (st === YT.PlayerState.PAUSED && ytUnmutedAt && n - ytUnmutedAt < 3000 && !ctl.holding) { ytNeedsTap = true; ytUnmutedAt = 0; yt.mute(); }
  if (!playing && st !== YT.PlayerState.BUFFERING && !ctl.holding && n - ytLastPlay > 2000) { ytLastPlay = n; yt.playVideo(); }
  follow(ytPlayer, tr, t);
  // Zvuk až ve chvíli, kdy video hraje a sedí.
  if (playing && !ctl.holding && !ytUnmutedAt && !ytNeedsTap && Math.abs(yt.getCurrentTime() - where().t) < 0.6) { yt.unMute(); yt.setVolume(100); ytUnmutedAt = n; ytSynced = true; }
}
// Než se video srovná s ostatními, je přes něj obrázek, ať se nerozjíždí a nezastavuje před očima. Reklamu nezakrývá.
const ytCover = () => ytReady && ytId && !ytSynced && !ytNeedsTap && (!!ctl.holding || ytState() === YT.PlayerState.PLAYING || sec() - ytLoadedAt < 2500);
function stopYt() { if (ytId) { ytId = null; clearTimeout(ctl.holding); ctl.holding = 0; if (ytReady) yt.stopVideo(); } $('ythint').hidden = $('ytsound').hidden = true; }
$('ytsound').onclick = () => { ytNeedsTap = false; ytUnmutedAt = sec(); yt.unMute(); yt.setVolume(100); yt.playVideo(); $('ytsound').hidden = true; };

// ---------- hlavní smyčka ----------
function tick() {
  const { i, t } = where(), tr = list[i];
  if (i !== shown) { shown = i; showTrack(i); mediaInfo(tr); }
  text('track', tr.nazev); text('status', tr.interpret || '');
  text('elapsed', fmt(t)); text('duration', fmt(tr.delka));
  $('bar').style.width = (t / tr.delka * 100) + '%';
  updateLyrics(t);
  if (joined) {
    if (isYt(tr)) { stopAudio(); syncYt(tr, t); } else { stopYt(); syncAudio(tr, t); }
  }
  $('thumb').hidden = joined && !ytCover();
  document.body.classList.toggle('hraje', joined); // světýlka ožijí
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
    $('join').innerHTML = '<i class="stop"></i>Zastavit';
  } else {
    stopAudio(); stopYt(); tick(); keepAwake(false);
    $('join').innerHTML = '<i></i>Poslouchat';
  }
  tellServer();
};

// ---------- playlist ----------
// Snese i ručně upravený soubor: celý odkaz místo ID, chybějící název nebo délku.
// Musí to na všech zařízeních vyjít stejně, proto se nic nezjišťuje z přehrávače.
function cleanTrack(t) {
  const link = String(t?.id || t?.url || ''), id = link.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1] || link.trim();
  const yt = t?.typ === 'youtube' || !t?.soubor;
  if (yt && !/^[\w-]{11}$/.test(id)) return null;
  return { ...t, ...(yt ? { typ: 'youtube', id } : { typ: 'mp3' }), nazev: t.nazev || 'Písnička', delka: +t.delka > 5 ? +t.delka : 240 };
}
function applyPlaylist(text, start = EPOCH) {
  const p = JSON.parse(text).map(cleanTrack).filter(Boolean);
  if (!p.length) throw new Error('prázdný playlist');
  plText = text; anchor = start; list = p; total = p.reduce((s, t) => s + t.delka, 0); shown = -1;
  $('tracks').replaceChildren(...p.map(t => {
    const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span');
    b.textContent = t.nazev; s.textContent = fmt(t.delka);
    if (t.interpret) { const a = document.createElement('small'); a.textContent = t.interpret; b.append(a); }
    li.append(b, s); return li;
  }));
  $('count').textContent = pisn(p.length) + ' · ' + fmt(total) + ' dokola';
  if (p.some(isYt) && !window.onYouTubeIframeAPIReady) loadYtApi();
  $('join').disabled = false; tick();
}
// Playlist se hlídá i za běhu: po úpravě ve správě musí všichni přejít na nový, jinak by každý hrál něco jiného.
async function loadPlaylist() {
  if (server) return true; // playlist posílá server
  try {
    const r = await get(PL_URL, { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    const text = await r.text();
    if (text !== plText && !server) { applyPlaylist(text); remember('playlist:' + PL_URL, text); }
    return true;
  } catch { return false; }
}
const remember = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

// ---------- server (Cloudflare): playlist, přeskočení, počet posluchačů ----------
// server = poslední známý stav { v, playlist, start, od }. Platí dál, i když spojení spadne.
let server = null, ws = null, wsSeen = 0, wsWait = 2000, wsTimer = 0, stateTimer = 0;
const API = PL_URL === 'playlist.json'; // zkušební playlisty jedou bez serveru
const showCount = n => {
  const [b, s] = $('pocet').children; b.textContent = n ?? '–'; // bez serveru počet neznáme
  s.textContent = (n === 1 ? 'posluchač' : n > 1 && n < 5 ? 'posluchači' : 'posluchačů') + ' právě teď';
};
function applyState(s) {
  if (!s?.playlist?.length || !Number.isFinite(s.start) || server && s.v === server.v && s.start === server.start) return;
  clearTimeout(stateTimer);
  const go = () => { const txt = JSON.stringify(s.playlist); server = s; remember('stav', JSON.stringify(s)); if (txt !== plText || s.start !== anchor) applyPlaylist(txt, s.start); };
  const wait = list.length ? Math.min(3000, s.od - now()) : 0; // přeskočit všichni ve stejnou chvíli
  if (wait > 0) stateTimer = setTimeout(go, wait); else go();
}
async function loadState() {
  if (!API || ws?.readyState === 1 && server) return;
  try { const r = await get('api/stav', { cache: 'no-store' }, 5000); if (r.ok) applyState((await r.json()).stav); } catch {}
}
function tellServer() { if (ws?.readyState === 1) ws.send(joined ? 'hraju' : 'nehraju'); }
function connect() {
  clearTimeout(wsTimer);
  if (!API || ws || !navigator.onLine) return;
  const w = ws = new WebSocket(new URL('api/zive?v=' + (server?.v || 0), location.href).href.replace(/^http/, 'ws'));
  const lost = () => {
    if (ws !== w) return;
    ws = null; showCount(null); w.close();
    wsTimer = setTimeout(connect, wsWait * (0.5 + Math.random())); wsWait = Math.min(wsWait * 2, 45000); // ne všichni naráz
  };
  wsSeen = sec();
  w.onopen = () => { wsSeen = sec(); if (joined) tellServer(); };
  w.onmessage = e => {
    wsSeen = sec(); wsWait = 2000;
    if (e.data === 'pong') return;
    try { const m = JSON.parse(e.data); if (m.stav) applyState(m.stav); if ('pocet' in m) showCount(m.pocet); } catch {}
  };
  w.onclose = w.onerror = lost;
  w.lost = lost;
}
setInterval(() => { // spojení umí umřít potichu -> ověřovat
  if (!ws) return;
  if (sec() - wsSeen > 80000) ws.lost(); else if (ws.readyState === 1) ws.send('ping');
}, 30000);

async function start() {
  if (API) { try { applyState(JSON.parse(localStorage.getItem('stav'))); } catch {} await loadState(); connect(); }
  for (let wait = 1000; !(await loadPlaylist()); wait = Math.min(wait * 2, 15000)) {
    if (!list.length) { // síť nejde -> zatím poslední známý playlist
      try { applyPlaylist(localStorage.getItem('playlist:' + PL_URL)); } catch { $('track').textContent = 'Čekám na připojení…'; }
    }
    await sleep(wait);
  }
}
start(); syncClock();
setInterval(() => { if (list.length) tick(); }, 250);
setInterval(() => { loadState(); loadPlaylist(); }, 60000);
setInterval(syncClock, 300000);
setInterval(() => { // někdo přenastavil hodiny nebo se zařízení probudilo ze spánku
  const d = Date.now() - performance.now();
  if (Math.abs(d - clockDrift) > 300) { clockDrift = d; clockErr = Infinity; syncClock(); }
}, 2000);
addEventListener('online', () => { loadState(); connect(); loadPlaylist(); syncClock(); });
// Uložená kopie stránky, ať jde otevřít i při výpadku serveru.
if ('serviceWorker' in navigator && API) navigator.serviceWorker.register('sw.js').catch(() => {});

// Upozornění na cookies YouTube: ukáže se, dokud ho návštěvník nepotvrdí.
try { if (!localStorage.getItem('cookies-ok')) { $('cookies').hidden = false; $('cookiesok').onclick = () => { $('cookies').hidden = true; localStorage.setItem('cookies-ok', '1'); }; } } catch {}
