// Server na Cloudflare: playlist, přeskakování, počet posluchačů, heslo do správy a nahrané MP3.
// Stránka hraje i bez něj – čas si počítá sama (viz assets/app.js).
import { DurableObject } from 'cloudflare:workers';
import { EPOCH, cistaPisnicka, kde, preskocit, vymenit } from './stav.js';

const json = (x, status = 200, headers = {}) => Response.json(x, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const chyba = (status, text) => json({ chyba: text }, status);
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const KUS = 1 << 20; // MP3 se ukládá po 1 MB
const MAX_MP3 = 50e6, PRIHLASENI_DNI = 30, SUSENKA = '__Host-sprava';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    // Přesný čas na milisekundy (hodiny Cloudflare jdou podle atomových). Odpovídá nejbližší server, ne Radio.
    if (url.pathname === '/api/cas') return new Response(String(Date.now()), { headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' } });
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/hudba/'))
      return env.RADIO.get(env.RADIO.idFromName('hlavni'), { locationHint: 'eeur' }).fetch(req);
    return new Response('Nenalezeno', { status: 404 });
  },
};

export class Radio extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // odpovídá, i když server spí
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec('CREATE TABLE IF NOT EXISTS mp3 (jmeno TEXT, n INTEGER, data BLOB, PRIMARY KEY (jmeno, n))');
      this.sql.exec('CREATE TABLE IF NOT EXISTS soubory (jmeno TEXT PRIMARY KEY, velikost INTEGER, kdy INTEGER)');
      this.sql.exec('CREATE TABLE IF NOT EXISTS pokusy (kdo TEXT, kdy INTEGER)');
      this.stav = await ctx.storage.get('stav');
    });
  }

  async nacti() {
    if (this.stav) return this.stav;
    const r = await this.env.ASSETS.fetch('https://web/playlist.json'); // úplně poprvé: playlist z GitHubu
    const playlist = (await r.json()).map(cistaPisnicka).filter(Boolean);
    return this.stav ||= { v: 1, pv: 1, playlist, start: EPOCH, od: 0 };
  }
  async uloz(stav) {
    await this.ctx.storage.put('stav', stav);
    this.stav = stav;
    this.vsem({ stav });
  }

  // ---------- adresy ----------
  async fetch(req) {
    const url = new URL(req.url), cesta = req.method + ' ' + url.pathname;
    if (url.pathname.startsWith('/hudba/')) return this.hraj(req, url.pathname.slice(1));
    const ctecka = req.method === 'GET' || req.method === 'HEAD';
    if ((!ctecka || req.headers.get('Upgrade')) && req.headers.get('Origin') !== url.origin) return chyba(403, 'Požadavek přišel z cizí stránky.');
    try {
      const stav = await this.nacti();
      if (cesta === 'GET /api/stav') return json({ stav });
      if (cesta === 'GET /api/zive') return this.pripoj(req, url, stav);
      if (cesta === 'POST /api/prihlasit') return await this.prihlas(req);
      if (!(await this.jeSpravce(req))) return chyba(401, 'Přihlas se heslem.');
      if (cesta === 'GET /api/ted') {
        const { i, t } = kde(stav, Date.now()), x = stav.playlist[i], dalsi = stav.playlist[(i + 1) % stav.playlist.length];
        return json({ nazev: x.nazev, interpret: x.interpret, zbyva: x.delka - t, dalsi: dalsi.nazev, pocet: this.pocet() });
      }
      if (cesta === 'POST /api/odhlasit') return json({ ok: true }, 200, { 'Set-Cookie': `${SUSENKA}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict` });
      if (cesta === 'POST /api/preskocit') { await this.uloz(preskocit(stav, Date.now())); return json({ ok: true }); }
      if (cesta === 'PUT /api/playlist') return await this.ulozPlaylist(req, stav);
      if (req.method === 'PUT' && url.pathname.startsWith('/api/hudba/')) return await this.nahraj(req, url.pathname.slice(5));
      return chyba(404, 'Tohle server neumí.');
    } catch (e) { console.error(e); return chyba(500, 'Chyba serveru. Zkus to za chvilku.'); }
  }

  async ulozPlaylist(req, stav) {
    const telo = await req.text();
    if (telo.length > 1.5e6) return chyba(413, 'Playlist je moc velký.');
    let x; try { x = JSON.parse(telo); } catch { return chyba(400, 'Playlist nejde přečíst.'); }
    if (!Array.isArray(x?.playlist) || !x.playlist.length || x.playlist.length > 300) return chyba(400, 'Playlist musí mít 1 až 300 písniček.');
    if (x.pv !== stav.pv) return chyba(409, 'Playlist mezitím změnil někdo jiný. Načti stránku znovu.');
    const playlist = x.playlist.map(cistaPisnicka);
    const vadna = playlist.indexOf(null);
    if (vadna >= 0) return chyba(400, `Písnička číslo ${vadna + 1} nemá platný odkaz.`);
    if (JSON.stringify(playlist).length > 1.5e6) return chyba(413, 'Playlist je moc velký.');
    const novy = vymenit(stav, playlist, Date.now());
    await this.uloz(novy);
    // MP3, které už v playlistu nejsou, po dni smazat, ať nezabírají místo.
    const pouzite = new Set(playlist.map(t => t.soubor));
    for (const { jmeno } of this.sql.exec('SELECT jmeno FROM soubory WHERE kdy < ?', Date.now() - 864e5).toArray()) if (!pouzite.has(jmeno)) this.smaz(jmeno);
    return json({ pv: novy.pv, playlist });
  }

  // ---------- posluchači ----------
  pripoj(req, url, stav) {
    if (req.headers.get('Upgrade') !== 'websocket') return chyba(426, 'Čekám WebSocket.');
    const [klient, ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment({ hraje: false, od: Date.now() });
    ws.send(JSON.stringify({ pocet: this.pocet(), ...(+url.searchParams.get('v') === stav.v ? {} : { stav }) }));
    this.ctx.waitUntil(this.budik());
    return new Response(null, { status: 101, webSocket: klient });
  }
  async budik() { if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 60000); }
  pocet(krome) { return this.ctx.getWebSockets().filter(ws => ws !== krome && ws.readyState === 1 && ws.deserializeAttachment()?.hraje).length; }
  vsem(zprava, krome) { const s = JSON.stringify(zprava); for (const ws of this.ctx.getWebSockets()) if (ws !== krome) try { ws.send(s); } catch {} }
  webSocketMessage(ws, z) {
    const a = ws.deserializeAttachment(), hraje = z === 'hraju';
    if (z !== 'hraju' && z !== 'nehraju' || a.hraje === hraje) return;
    ws.serializeAttachment({ ...a, hraje }); this.vsem({ pocet: this.pocet() });
  }
  webSocketClose(ws) { if (ws.deserializeAttachment()?.hraje) this.vsem({ pocet: this.pocet(ws) }, ws); }
  webSocketError(ws) { this.webSocketClose(ws); }
  // Jednou za minutu uklidit spojení, která zmizela bez rozloučení (vybitý telefon, ztracený signál).
  async alarm() {
    const pred = this.pocet(), vsechna = this.ctx.getWebSockets(); let zbylo = 0, ubylo = 0;
    for (const ws of vsechna) {
      const a = ws.deserializeAttachment(), naposled = +(this.ctx.getWebSocketAutoResponseTimestamp(ws) || a?.od || 0);
      if (Date.now() - naposled < 180000) { zbylo++; continue; }
      if (a?.hraje) ubylo++;
      ws.serializeAttachment({ ...a, hraje: false }); try { ws.close(1001, 'neozývá se'); } catch {}
    }
    if (ubylo) this.vsem({ pocet: pred - ubylo });
    if (zbylo) await this.ctx.storage.setAlarm(Date.now() + 60000);
  }

  // ---------- heslo ----------
  async podpis(text) {
    const klic = await crypto.subtle.importKey('raw', enc.encode(this.env.ADMIN_PASSWORD), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await crypto.subtle.sign('HMAC', klic, enc.encode(text)));
  }
  stejne(a, b) { const x = enc.encode(a), y = enc.encode(b); return x.length === y.length && crypto.subtle.timingSafeEqual(x, y); }
  async jeSpravce(req) {
    if (!this.env.ADMIN_PASSWORD) return false;
    const [, konec, podpis] = (req.headers.get('Cookie') || '').match(/(?:^|;\s*)__Host-sprava=(\d+)\.([0-9a-f]{64})(?:;|$)/) || [];
    return !!konec && +konec > Date.now() && this.stejne(podpis, await this.podpis('sprava ' + konec));
  }
  async prihlas(req) {
    if (!this.env.ADMIN_PASSWORD) return chyba(503, 'Na Cloudflare ještě není nastavené heslo (ADMIN_PASSWORD).');
    const ip = req.headers.get('CF-Connecting-IP') || '?', kdo = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip, ted = Date.now();
    this.sql.exec('DELETE FROM pokusy WHERE kdy < ?', ted - 6e5);
    const { moje, celkem } = this.sql.exec('SELECT count(*) AS celkem, count(CASE WHEN kdo = ? THEN 1 END) AS moje FROM pokusy', kdo).one();
    if (moje >= 8 || celkem >= 200) return chyba(429, 'Moc špatných pokusů. Zkus to za 10 minut.');
    this.sql.exec('INSERT INTO pokusy VALUES (?, ?)', kdo, ted); // zapsat předem, ať nejde zkoušet víc hesel naráz
    const { heslo } = await req.json().catch(() => ({})) || {};
    if (typeof heslo !== 'string' || !this.stejne(await this.podpis('heslo ' + heslo), await this.podpis('heslo ' + this.env.ADMIN_PASSWORD))) return chyba(401, 'Špatné heslo.');
    this.sql.exec('DELETE FROM pokusy WHERE kdo = ?', kdo);
    const konec = ted + PRIHLASENI_DNI * 864e5;
    return json({ ok: true }, 200, { 'Set-Cookie': `${SUSENKA}=${konec}.${await this.podpis('sprava ' + konec)}; Path=/; Max-Age=${PRIHLASENI_DNI * 86400}; HttpOnly; Secure; SameSite=Strict` });
  }

  // ---------- MP3 ----------
  smaz(jmeno) { this.sql.exec('DELETE FROM soubory WHERE jmeno = ?', jmeno); this.sql.exec('DELETE FROM mp3 WHERE jmeno = ?', jmeno); }
  async nahraj(req, jmeno) {
    if (!/^hudba\/[\w.-]{1,150}$/.test(jmeno)) return chyba(400, 'Neplatný název souboru.');
    if (!req.body || +req.headers.get('Content-Length') > MAX_MP3) return chyba(413, 'Soubor je prázdný nebo moc velký (max 50 MB).');
    this.smaz(jmeno);
    let kus = new Uint8Array(KUS), plno = 0, n = 0, velikost = 0;
    const zapis = () => { if (plno) this.sql.exec('INSERT INTO mp3 VALUES (?, ?, ?)', jmeno, n++, kus.slice(0, plno).buffer); plno = 0; };
    try {
      for await (const cast of req.body) {
        velikost += cast.length;
        if (velikost > MAX_MP3) { this.smaz(jmeno); return chyba(413, 'Soubor je moc velký (max 50 MB).'); }
        for (let o = 0; o < cast.length;) {
          const k = Math.min(KUS - plno, cast.length - o);
          kus.set(cast.subarray(o, o + k), plno); plno += k; o += k;
          if (plno === KUS) zapis();
        }
      }
      zapis();
    } catch (e) { this.smaz(jmeno); throw e; } // přerušené nahrávání nenechat napůl
    this.sql.exec('INSERT INTO soubory VALUES (?, ?, ?)', jmeno, velikost, Date.now());
    return json({ soubor: jmeno });
  }
  // Přehrávač si říká o části souboru (Range), jinak by nešlo skočit doprostřed písničky.
  hraj(req, jmeno) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return chyba(405, 'Jen pro čtení.');
    const f = this.sql.exec('SELECT velikost FROM soubory WHERE jmeno = ?', jmeno).toArray()[0];
    if (!f) return new Response('Nenalezeno', { status: 404 });
    const h = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' };
    let od = 0, po = f.velikost - 1;
    const m = (req.headers.get('Range') || '').match(/^bytes=(\d*)-(\d*)$/), cast = m && (m[1] || m[2]);
    if (cast) {
      if (m[1]) { od = +m[1]; if (m[2]) po = Math.min(po, +m[2]); } else od = Math.max(0, f.velikost - +m[2]);
      if (od > po) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${f.velikost}` } });
      h['Content-Range'] = `bytes ${od}-${po}/${f.velikost}`;
    }
    h['Content-Length'] = String(po - od + 1);
    if (req.method === 'HEAD') return new Response(null, { status: cast ? 206 : 200, headers: h });
    const sql = this.sql; let n = Math.floor(od / KUS);
    const telo = new ReadableStream({
      pull(c) {
        const r = n * KUS > po ? null : sql.exec('SELECT data FROM mp3 WHERE jmeno = ? AND n = ?', jmeno, n).toArray()[0];
        if (!r) return c.close();
        c.enqueue(new Uint8Array(r.data).slice(Math.max(0, od - n * KUS), Math.min(KUS, po + 1 - n * KUS))); n++;
      },
    }, { highWaterMark: 0 });
    return new Response(telo, { status: cast ? 206 : 200, headers: h });
  }
}
