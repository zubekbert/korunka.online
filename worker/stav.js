// Co právě hraje. Stav = { v: verze, pv: verze playlistu, playlist, start: kdy playlist začal od začátku (ms), od: odkdy stav platí (ms) }.
// Stejný výpočet dělá i stránka (assets/app.js), proto všude vyjde totéž.
export const EPOCH = Date.UTC(2026, 0, 1);
const str = (x, max) => String(x ?? '').slice(0, max);

export function cistaPisnicka(t) {
  const odkaz = String(t?.id || t?.url || ''), id = odkaz.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1] || odkaz.trim();
  const yt = t?.typ === 'youtube' || !t?.soubor;
  if (yt ? !/^[\w-]{11}$/.test(id) : !/^hudba\/[\w.-]+$/.test(t.soubor)) return null;
  const delka = +t.delka > 5 && +t.delka < 36000 ? +t.delka : 240, posun = +t.posun;
  return { ...(yt ? { typ: 'youtube', id } : { typ: 'mp3', soubor: t.soubor }), nazev: str(t.nazev, 200) || 'Písnička', interpret: str(t.interpret, 200), delka,
    ...(t.text ? { text: str(t.text, 20000) } : {}), ...(Number.isFinite(posun) && posun ? { posun } : {}) };
}
const zacatek = (playlist, i) => playlist.slice(0, i).reduce((s, t) => s + t.delka, 0);

export function kde({ playlist, start }, ted) {
  const celkem = zacatek(playlist, playlist.length);
  let t = ((((ted - start) / 1000) % celkem) + celkem) % celkem;
  for (let i = 0; i < playlist.length; i++) { if (t < playlist[i].delka) return { i, t }; t -= playlist[i].delka; }
  return { i: 0, t: 0 };
}
// Další písnička začne všem naráz za vteřinu, aby zpráva stihla dojít.
export function preskocit(stav, ted) {
  const { i } = kde(stav, ted), od = ted + 1000;
  return { ...stav, v: stav.v + 1, od, start: od - zacatek(stav.playlist, (i + 1) % stav.playlist.length) * 1000 };
}
// Nový playlist nepřeruší to, co hraje. Když hraná písnička zmizela, začne ta, která je teď na jejím místě.
export function vymenit(stav, playlist, ted) {
  const { i, t } = kde(stav, ted), hraje = stav.playlist[i], klic = x => x.id || x.soubor;
  let n = -1;
  playlist.forEach((x, k) => { if (klic(x) === klic(hraje) && (n < 0 || Math.abs(k - i) < Math.abs(n - i))) n = k; });
  const pozice = n < 0 ? zacatek(playlist, i % playlist.length) : zacatek(playlist, n) + Math.min(t, playlist[n].delka);
  return { v: stav.v + 1, pv: stav.pv + 1, playlist, od: ted, start: ted - pozice * 1000 };
}
