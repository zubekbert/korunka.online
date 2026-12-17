// Záloha pro výpadek serveru: vždy se zkusí síť, uložená kopie se použije, jen když síť selže.
const CACHE = 'koledy-1';
let vypadek = 0; // kdy síť naposled selhala; chvíli potom se na ni čeká jen krátce
self.addEventListener('install', e => {
  self.skipWaiting();
  // Při první návštěvě se stránka načetla ještě bez nás -> uložit ji hned teď.
  e.waitUntil(caches.open(CACHE).then(async c => {
    const html = await fetch('./'); if (!html.ok) return;
    await c.put('./', html.clone());
    const soubory = [...(await html.text()).matchAll(/(?:src|href)="(assets\/[^"]+)"/g)].map(m => m[1]);
    await Promise.allSettled([...soubory, 'playlist.json'].map(u => c.add(u)));
  }).catch(() => {}));
});
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || /\/(api|hudba)\//.test(u.pathname)) return; // čas, server a hudba jdou vždy přímo
  e.respondWith((async () => {
    const c = await caches.open(CACHE), mam = await c.match(r, { ignoreVary: true });
    const sit = fetch(r).then(o => { if (o.ok && o.type === 'basic' && o.status === 200) c.put(r, o.clone()).catch(() => {}); return o; });
    if (!mam) return sit;
    sit.catch(() => {});
    const o = await Promise.race([sit, new Promise(x => setTimeout(x, Date.now() - vypadek < 30000 ? 800 : 5000))]).catch(() => null);
    if (o && o.status < 500) { vypadek = 0; return o; }
    vypadek = Date.now(); return mam;
  })());
});
