#include "impostazioni.h"

#include <ArduinoJson.h>
#include <stdio.h>
#include <stdlib.h>

static const char* SHOW_NAMES[] = {"orologio", "lancette", "meteo", "viaggio", "scritta"};
static const char* SIDE_NAMES[] = {"niente", "calendario", "meteo", "viaggio"};

static int clamp(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }
static std::string color(uint32_t c) { char s[8]; snprintf(s, sizeof s, "#%06x", (unsigned)(c & 0xffffff)); return s; }
static uint32_t color(const char* s, uint32_t def) { return s && s[0] == '#' && strlen(s) == 7 ? strtoul(s + 1, nullptr, 16) & 0xffffff : def; }
/** Accorcia senza spezzare una lettera accentata. */
static std::string shorten(std::string s, size_t max) {
  if (s.size() > max) { while (max && (s[max] & 0xc0) == 0x80) max--; s.resize(max); }
  return s;
}

bool readSettings(const std::string& json, Settings& out) {
  JsonDocument d;
  if (deserializeJson(d, json) || !d["pannelli"].is<JsonArray>()) return false;
  Settings s;
  s.place = shorten(d["luogo"]["nome"] | "", 60);
  s.lat = d["luogo"]["lat"] | 0.0;
  s.lon = d["luogo"]["lon"] | 0.0;
  if (!(s.lat >= -90 && s.lat <= 90 && s.lon >= -180 && s.lon <= 180)) s.place = "";
  s.tripDate = shorten(d["viaggio"]["data"] | "", 10);
  s.tripIcon = clamp(d["viaggio"]["figura"] | 0, 0, 4);
  s.tripColor = color(d["viaggio"]["colore"], s.tripColor);
  for (JsonObject o : d["pannelli"].as<JsonArray>()) {
    if (s.panels.size() == MAX_PANELS) break;
    PanelSettings p;
    p.address = o["indirizzo"] | "";
    if (p.address.size() != 17) continue;
    bool twice = false;
    for (auto& q : s.panels) twice |= q.address == p.address;
    if (twice) continue;
    p.type = clamp(o["tipo"] | 0, 0, 3);
    p.name = shorten(o["nome"] | "Pannello", 40);
    p.on = o["acceso"] | true;
    p.flip = o["capovolto"] | false;
    p.light = clamp(o["luce"] | p.light, 1, 100);
    p.seconds = clamp(o["durata"] | p.seconds, 5, 3600);
    p.show.clear();
    for (const char* n : o["mostra"].as<JsonArray>()) for (int i = 0; i < SHOWS; i++) if (n && !strcmp(n, SHOW_NAMES[i]) && p.show.size() < SHOWS) p.show.push_back(i);
    if (p.show.empty()) p.show = {SHOW_CLOCK};
    JsonObject c = o["orologio"];
    p.clock.style = clamp(c["stile"] | 0, 0, 8);
    p.clock.h24 = c["h24"] | true;
    p.clock.side = SIDE_CALENDAR;
    for (int i = 0; i < 4; i++) if (!strcmp(c["accanto"] | "", SIDE_NAMES[i])) p.clock.side = (Side)i;
    p.clock.color = color(c["colore"], styleColor(p.clock.style));
    p.dialText = o["lancetteData"] | true;
    p.text = shorten(o["scritta"]["testo"] | p.text.c_str(), 160);
    p.textColor = color(o["scritta"]["colore"], p.textColor);
    p.speed = clamp(o["scritta"]["velocita"] | p.speed, 1, 5);
    s.panels.push_back(p);
  }
  out = s;
  return true;
}

std::string writeSettings(const Settings& s) {
  JsonDocument d;
  d["luogo"]["nome"] = s.place;
  d["luogo"]["lat"] = s.lat;
  d["luogo"]["lon"] = s.lon;
  d["viaggio"]["data"] = s.tripDate;
  d["viaggio"]["figura"] = s.tripIcon;
  d["viaggio"]["colore"] = color(s.tripColor);
  JsonArray list = d["pannelli"].to<JsonArray>();
  for (auto& p : s.panels) {
    JsonObject o = list.add<JsonObject>();
    o["indirizzo"] = p.address;
    o["tipo"] = p.type;
    o["nome"] = p.name;
    o["acceso"] = p.on;
    o["capovolto"] = p.flip;
    o["luce"] = p.light;
    o["durata"] = p.seconds;
    JsonArray show = o["mostra"].to<JsonArray>();
    for (int i : p.show) show.add(SHOW_NAMES[i]);
    o["orologio"]["stile"] = p.clock.style;
    o["orologio"]["h24"] = p.clock.h24;
    o["orologio"]["accanto"] = SIDE_NAMES[p.clock.side];
    o["orologio"]["colore"] = color(p.clock.color);
    o["lancetteData"] = p.dialText;
    o["scritta"]["testo"] = p.text;
    o["scritta"]["colore"] = color(p.textColor);
    o["scritta"]["velocita"] = p.speed;
  }
  std::string out;
  serializeJson(d, out);
  return out;
}
