# Koledy spolu

Malá webová aplikace pro společný poslech koled. Server rozesílá stav přehrávání přes WebSocket; přehrávače průběžně dorovnávají rozdíl v pozici. Soubory a playlist se ukládají do `uploads/` a `data/state.json`.

## Spuštění na Macu

1. Nainstaluj Node.js (verze 18 nebo novější).
2. V Terminálu otevři složku `vanocni-poslech`.
3. Spusť `npm install` a potom `npm start`.
4. Na tomto počítači otevři `http://localhost:3000`. Správa je na `http://localhost:3000/admin`.

Výchozí heslo administrace je `koleda`. Před zpřístupněním mimo vlastní počítač nastav jiné heslo a port, například:

```sh
ADMIN_PASSWORD='moje-dlouhe-heslo' PORT=3000 npm start
```

Aby se připojila další zařízení, musí být server spuštěný a dostupný po síti. Na stejné Wi-Fi otevři na druhém zařízení `http://IP_ADRESA_MACU:3000`. Pro přístup přes internet je potřeba aplikaci nasadit na server s HTTPS/WSS; samotný Mac za domácím routerem druhá zařízení z internetu běžně neuvidí.

Prohlížeč vyžaduje první klepnutí/kliknutí, než dovolí přehrát zvuk. Každý posluchač stiskne jednou „Připojit a poslouchat“, potom se pozice automaticky srovnává. Použij přímé URL na audio soubor nebo nahraj soubor v administraci (limit 100 MB).

## Nasazení na internet přes Render

V repozitáři je připravený `render.yaml`. Nahraj složku aplikace do vlastního GitHub repozitáře, potom v Renderu vytvoř **Blueprint** z tohoto repozitáře. Render se zeptá na `ADMIN_PASSWORD`; nastav vlastní dlouhé heslo. Konfigurace vytvoří webovou službu s HTTPS, WebSockety a 1GB trvalým diskem pro playlist a nahrané audio. Trvalý disk vyžaduje placenou službu Renderu. Po nasazení použij přidělenou adresu `https://…onrender.com`; administrace je na `/admin`.

Při nasazení přes vlastní kopii repozitáře měj na paměti, že nahrané skladby mohou být chráněné autorským právem. Nahrávej jen soubory, které smíš takto sdílet.
