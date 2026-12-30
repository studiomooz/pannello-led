// Disegni e file per il pannello 64x16. Codice puro, senza ESP32: si prova anche sul computer.
#pragma once
#include <stddef.h>
#include <stdint.h>
#include <string>

constexpr int W = 64, H = 16;

struct Frame {
  uint32_t px[W * H] = {};
  void put(int x, int y, uint32_t c) { if (x >= 0 && x < W && y >= 0 && y < H) px[y * W + x] = c; }
};

struct Moment { int year, month, day, hour, minute, second; };  // month 1-12
struct Day { int code, max, min; };
struct Weather { bool ok = false; int temp = 0, code = 0; bool night = false; Day today{}, tomorrow{}; };

enum Side { SIDE_NONE, SIDE_CALENDAR, SIDE_WEATHER, SIDE_TRIP };
struct ClockLook { int style = 0; bool h24 = true; Side side = SIDE_CALENDAR; uint32_t color = 0xffa000; };
struct TripLook { int days = -1; int icon = 0; uint32_t color = 0xffffff; };  // days < 0: data mancante o passata

uint32_t styleColor(int style);
/** Giorni di calendario da oggi ad "AAAA-MM-GG"; -1 se manca, non è valida o è passata. */
int daysTo(const std::string& date, const Moment& now);

void drawClock(Frame& f, const Moment& t, const ClockLook& look, const Weather& w, int tripDays);
void drawDial(Frame& f, const Moment& t, bool text);
void drawWeather(Frame& f, const Weather& w, int page);  // 0 adesso, 1 oggi, 2 domani
void drawTrip(Frame& f, const TripLook& t);
void drawWord(Frame& f, const std::string& text, uint32_t color);  // 5x7, centrata
void drawNumber(Frame& f, int n);                                  // per riconoscere un pannello

/** Larghezza in LED di una scritta grande (10x14). */
int textWidth(const std::string& utf8);
void drawText(Frame& f, const std::string& utf8, uint32_t color, int x);

constexpr size_t PNG_MAX = 3800;
size_t encodePng(const Frame& f, uint8_t* out);
/** GIF della scritta che scorre. Con out nullo calcola solo la misura. speed 1-5. */
size_t encodeScroll(const std::string& utf8, uint32_t color, int speed, uint8_t* out);
