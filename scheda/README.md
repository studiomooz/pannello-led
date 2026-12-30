# Scheda per i pannelli LED

Programma per una scheda **ESP32**, **ESP32-S3** o **ESP32-C3** (4 MB) che tiene aggiornati fino a 3 pannelli ACT1033 senza telefono: orologio, lancette, meteo, giorni al viaggio e scritte, uguali o diversi su ogni pannello, anche a rotazione. È indipendente dall'app nella cartella principale.

- **Installazione:** https://studiomooz.github.io/pannello-led/scheda/installa/ (Mac o PC con Chrome).
- **Comando:** `http://pannello-led.local`, da qualunque dispositivo sulla stessa rete Wi-Fi. Chi è su quella rete può comandare i pannelli.
- Ora da Internet (fuso italiano), meteo da Open-Meteo. Password del Wi-Fi e impostazioni restano sulla scheda.
- Senza Wi-Fi per 3 minuti la scheda riapre la rete `Pannello LED` (password `pannelloled`) per cambiarlo.

**Mai provato su una scheda vera**: finora solo compilato e verificato con pannelli simulati.

## Sviluppo

- `programma/`: il codice. `figure.h` si rigenera dai disegni dell'app con `node scheda/strumenti/genera.mjs`.
- `strumenti/compila.sh`: ricompila e aggiorna `installa/file`.
- `node --test scheda/test/confronto.test.mjs`: la scheda disegna esattamente come l'app (serve g++).
- `test/collegamento.cpp`: il vero codice Bluetooth contro due pannelli simulati:
  `g++ -std=gnu++2a -Ischeda/test/finti scheda/test/collegamento.cpp scheda/programma/pannello.cpp scheda/programma/disegno.cpp -o /tmp/c && /tmp/c`
- `node scheda/test/pagina.mjs`: le pagine in Chromium con una scheda finta.

`installa/strumento` è [ESP Web Tools](https://github.com/esphome/esp-web-tools) 10.5.2 (Apache 2.0). Librerie: NimBLE-Arduino (Apache 2.0), ArduinoJson (MIT), arduino-esp32 (LGPL 2.1).
