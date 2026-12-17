# 🎄 Koledy spolu

Vánoční rádio na **[www.korunka.online](https://www.korunka.online)**. Kdo stránku otevře, slyší stejnou písničku ve stejnou vteřinu jako všichni ostatní. Běží zdarma na GitHub Pages z větve `Vánoce`, bez serveru.

## Přidávání písniček

Na **[www.korunka.online/admin.html](https://www.korunka.online/admin.html)**:

1. Jednou vlož GitHub token (návod je na stránce). Uloží se jen v tom prohlížeči.
2. Vlož odkaz na YouTube, nebo nahraj MP3.
3. Text se zkusí najít sám na lrclib.net, jinak ho vlož přes ✎. Text s časy `[01:23.45]` běží s hudbou.
4. Video u písničky vyměníš přes ✎. Správa při otevření sama zkontroluje délky a označí videa, která nejdou přehrát.
5. Klikni na **Uložit playlist na web**. Projeví se za pár minut, i lidem, kteří mají stránku už otevřenou.

## Soubory

| Soubor | K čemu je |
| --- | --- |
| `index.html`, `assets/app.js` | stránka pro posluchače a synchronizace |
| `admin.html`, `assets/admin.js` | správa playlistu |
| `playlist.json` | seznam písniček, ukládá ho správa |
| `assets/style.css`, `assets/decor.js`, `assets/fonts/` | vzhled, sníh, světýlka a písma (Figtree, Grandstander, licence OFL) |
| `assets/icon-*.png`, `favicon.ico` | ikony ([Noto Emoji](https://github.com/googlefonts/noto-emoji), Apache 2.0) |
| `hudba/` | vznikne sama, až ve správě nahraješ MP3 |
| `CNAME` | adresa webu, nemazat |

## Jak funguje synchronizace

- **Přesný čas:** hodiny zařízení se porovnají s časem, který posílá server. Když jdou špatně, odchylka se započítá. Z času se pak spočítá, co má právě hrát.
- **Malá odchylka** se dorovná neslyšitelnou změnou rychlosti.
- **Pomalý internet:** začne se stahovat kousek, který teprve přijde, a pustí se přesně včas. Náskok se přizpůsobuje rychlosti připojení.
- **Výpadek:** hraje se ze zásoby. Po návratu sítě se přehrávání samo srovná.
- **Změna playlistu** se kontroluje každou minutu.
