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
| `zaloha/playlist.json` | záloha playlistu, ve správě ji vrátí tlačítko „Vrátit zálohu playlistu“ (pak Uložit) |
| `assets/style.css`, `assets/decor.js`, `assets/fonts/` | vzhled, sníh, světýlka, vesnička a písma (Figtree, Grandstander, licence v `assets/fonts/OFL.txt`) |
| `assets/stromek.svg` | stromeček u hrající písničky |
| `assets/icon-*.png`, `favicon.ico` | ikony ([Noto Emoji](https://github.com/googlefonts/noto-emoji), licence v `assets/ikony-LICENSE.txt`) |
| `_headers` | bezpečnostní hlavičky stránky |

## Jak funguje synchronizace

- **Přesný čas:** stránka se několikrát zeptá serveru na čas (`/api/cas`, na milisekundy) a použije nejrychlejší odpověď. Zařízení se tak shodnou na pár milisekund. Bez serveru zbývá hlavička Date (jen celé vteřiny).
- **Server posílá jen playlist a kdy začal.** Když vypadne, všichni hrají dál podle času. Nejde jen přeskakovat a není vidět počet posluchačů.
- **Malá odchylka** se dorovná neslyšitelnou změnou rychlosti (v Safari a na iPhonu ne, tam každá změna rychlosti video zasekne, takže se odchylka nad 0,1 s srovná krátkým skokem a počkáním, nejvýš třikrát za písničku), větší skokem. Stránka se učí, jak dlouho skok na daném zařízení trvá, a když se srovnat nedaří, zkouší to čím dál méně často, aby se video nesekalo.
- **Pomalý internet:** začne se stahovat kousek, který teprve přijde, a pustí se přesně včas.

## Soukromí a práva

- Web sám nepoužívá měření návštěvnosti. Jeho jediné cookie je přihlášení do správy. V prohlížeči si pamatuje poslední playlist a nastavení přehrávání (localStorage).
- Přehrávač YouTube si ukládá vlastní cookies. Návštěvník o tom dostane upozornění, které jde potvrdit.
- Server si na 10 minut pamatuje IP adresy neúspěšných přihlášení (ochrana hesla).
- Videa jsou jen vložená z YouTube, práva mají jejich autoři. Vybírej oficiální kanály. MP3 nahrávej jen takové, které smíš veřejně pouštět.
- Texty písniček jsou z LRCLIB a jsou autorsky chráněné. U nekomerčního webu je to šedá zóna. Kdyby se ozval autor nebo OSA, texty smaž ve správě.
