# Koledy spolu

Vánoční rádio. Kdo stránku otevře, slyší stejnou písničku ve stejnou vteřinu jako všichni ostatní.

Běží na [www.korunka.online](https://www.korunka.online) z Cloudflare Workers (tarif zdarma). Záložní adresa: [koledy-spolu.korunka.workers.dev](https://koledy-spolu.korunka.workers.dev).

## Repozitář

- **`cloudflare`** je jediná větev a z ní běží web. Každý push do ní web sám aktualizuje.
- Štítek **`archiv/github-pages`** je poslední verze, která běžela na GitHub Pages (dřív větev `Vánoce`).
- Štítek **`archiv/stara-stranka`** je původní stránka korunka.online (dřív větev `main`).

## Správa

Na adrese `/admin`:

1. Přihlas se heslem. Přihlášení vydrží 30 dní.
2. Vlož odkaz na YouTube, nebo nahraj MP3 (do 50 MB). Text se zkusí najít sám na lrclib.net, jinak ho vlož přes ✎.
3. Klikni na **Uložit playlist**. Posluchači ho mají hned a hrající písnička se nepřeruší.
4. **Přeskočit pro všechny** pustí další písničku všem naráz. Vedle vidíš počet posluchačů.

Playlist je uložený na Cloudflare. `playlist.json` na GitHubu je jen výchozí a záložní, změny ze správy se do něj nezapisují.

## Nasazení

Cloudflare je napojený na tenhle repozitář: každý push do větve `cloudflare` web sám aktualizuje (příkaz `npx wrangler deploy`). Doména korunka.online je k Workeru připojená v nastavení Cloudflare, její DNS spravuje Cloudflare. Heslo do správy je tajná proměnná `ADMIN_PASSWORD` v nastavení Workeru. Po změně hesla se všichni musí přihlásit znovu.

Zkoušení na počítači: do souboru `.dev.vars` napsat `ADMIN_PASSWORD=neco` a spustit `npx wrangler dev`.

## Soubory

| Soubor | K čemu je |
| --- | --- |
| `index.html`, `assets/app.js` | stránka pro posluchače a synchronizace |
| `admin.html`, `assets/admin.js` | správa |
| `worker/index.js`, `worker/stav.js` | server: playlist, přeskočení, posluchači, heslo, MP3 |
| `sw.js` | uložená kopie stránky pro případ výpadku serveru |
| `wrangler.jsonc`, `.assetsignore` | nastavení Cloudflare a co se na web nedává |
| `playlist.json` | výchozí a záložní playlist |
| `assets/style.css`, `assets/decor.js`, `assets/fonts/` | vzhled, sníh, světýlka, vesnička a písma (Figtree, Grandstander, licence OFL) |
| `assets/stromek.svg`, `assets/darek.svg` | kreslené obrázky |
| `assets/icon-*.png`, `favicon.ico` | ikony ([Noto Emoji](https://github.com/googlefonts/noto-emoji), Apache 2.0) |

## Jak funguje synchronizace

- **Přesný čas:** hodiny zařízení se porovnají s časem, který posílá server. Z času se pak spočítá, co má právě hrát.
- **Server posílá jen playlist a kdy začal.** Když vypadne, všichni hrají dál podle času. Nejde jen přeskakovat a není vidět počet posluchačů.
- **Malá odchylka** se dorovná neslyšitelnou změnou rychlosti (v Safari a na iPhonu ne, tam každá změna rychlosti video zasekne), větší skokem. Stránka se učí, jak dlouho skok na daném zařízení trvá, a když se srovnat nedaří, zkouší to čím dál méně často, aby se video nesekalo.
- **Pomalý internet:** začne se stahovat kousek, který teprve přijde, a pustí se přesně včas.
