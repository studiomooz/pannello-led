// Legge comandi da stdin e risponde in esadecimale: serve a confronto.test.mjs.
#include <stdio.h>
#include <iostream>
#include <sstream>
#include <vector>
#include "../programma/disegno.h"
static void hex(const uint8_t* d, size_t n) { for (size_t i = 0; i < n; i++) printf("%02x", d[i]); puts(""); }
int main() {
  for (std::string row; std::getline(std::cin, row);) {
    std::istringstream in(row);
    std::string what; in >> what;
    Frame f; Moment t{}; Weather w; w.ok = true;
    auto time = [&] { in >> t.year >> t.month >> t.day >> t.hour >> t.minute >> t.second; };
    auto wx = [&] { in >> w.temp >> w.code >> w.night; w.today = {w.code, w.temp + 5, w.temp - 5}; w.tomorrow = {61, 12, -3}; };
    if (what == "scorri") { uint32_t c; int s; in >> c >> s; std::string text; std::getline(in >> std::ws, text); std::vector<uint8_t> b(encodeScroll(text, c, s, nullptr)); if (encodeScroll(text, c, s, b.data()) != b.size()) return 1; hex(b.data(), b.size()); continue; }
    if (what == "giorni") { std::string d; time(); in >> d; printf("%d\n", daysTo(d, t)); continue; }
    if (what == "ora") { ClockLook l; int side, days; time(); in >> l.style >> l.h24 >> side >> l.color; wx(); in >> days; l.side = (Side)side; drawClock(f, t, l, w, days); }
    if (what == "lancette") { bool text; time(); in >> text; drawDial(f, t, text); }
    if (what == "meteo") { int page; wx(); in >> page; drawWeather(f, w, page); }
    if (what == "viaggio") { TripLook l; in >> l.days >> l.icon >> l.color; drawTrip(f, l); }
    if (what == "testo") { uint32_t c; in >> c; std::string s; std::getline(in >> std::ws, s); drawText(f, s, c, (W - textWidth(s)) / 2); }
    uint8_t png[PNG_MAX * 2]; size_t n = encodePng(f, png);
    if (n > PNG_MAX) return 2;
    hex(png, n);
  }
}
