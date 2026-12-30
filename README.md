# Pannello LED

Web app in italiano per il pannello B.K. Light **ACT1033** (Action, 64×16 LED). Parla direttamente con il pannello via Bluetooth: nessun account. Solo il meteo usa Internet (Open-Meteo).

Scritte scorrevoli, disegni animati, foto e GIF, animazioni pronte, orologio digitale o con lancette, timer, cronometro con i giri, meteo, conto alla rovescia per un viaggio, combinazioni di contenuti che si alternano scorrendo, sei giochi (Snake, Tetris, Pong, Breakout, Space Invaders, Dino) con demo automatica, equalizzatore dal microfono, contenuti salvati, luminosità e accensione.

- **Android, Mac, Windows:** Chrome o Edge.
- **iPhone e iPad:** serve l'app Bluefy, perché Safari non supporta il Web Bluetooth.

Il pannello accetta un solo collegamento per volta: chiudi l'app originale.

## Sviluppo

Solo file statici, senza dipendenze. `npm start` avvia un server locale, `npm test` esegue le prove di protocollo, immagini, font e giochi. `node test/browser.mjs` prova l'app intera in Chromium con un pannello simulato (richiede Playwright).

## Fonti

Protocollo ricavato dalla documentazione e dalle misure di [ACT1033_LED](https://github.com/WowkDigital/ACT1033_LED), [Bk-Light-AppBypass](https://github.com/Pupariaa/Bk-Light-AppBypass), [BK-Light-LED-Protocol](https://github.com/dlvoy/BK-Light-LED-Protocol), [ble-led-panel](https://github.com/akandr/ble-led-panel), [ACT1033-h4ck3d](https://github.com/danielecorte/ACT1033-h4ck3d) e [pypixelcolor](https://github.com/lucagoc/pypixelcolor). Il codice è scritto da zero; i primi due sono copiati in `riferimenti/`.

Progetto indipendente, non legato al produttore.
