// Impostazioni salvate sulla scheda, lette e scritte in JSON. Codice puro: si prova anche sul computer.
#pragma once
#include <string>
#include <vector>

#include "disegno.h"

constexpr int MAX_PANELS = 3;  // collegamenti Bluetooth contemporanei previsti dalla libreria

enum Show { SHOW_CLOCK, SHOW_DIAL, SHOW_WEATHER, SHOW_TRIP, SHOW_TEXT, SHOWS };

struct PanelSettings {
  std::string address, name;
  int type = 0;  // tipo di indirizzo Bluetooth, letto dalla ricerca
  bool on = true, flip = false;
  int light = 60;                      // 1-100
  std::vector<int> show = {SHOW_CLOCK};  // uno o più contenuti, a rotazione
  int seconds = 15;                    // durata di ognuno nella rotazione
  ClockLook clock;
  bool dialText = true;
  std::string text = "Ciao!";
  uint32_t textColor = 0xff80a0;
  int speed = 4;
};
struct Settings {
  std::string place;
  double lat = 0, lon = 0;
  std::string tripDate;
  int tripIcon = 0;
  uint32_t tripColor = 0xff80a0;
  std::vector<PanelSettings> panels;
};

/** Valori fuori misura vengono corretti; falso solo se il testo non è un JSON di impostazioni. */
bool readSettings(const std::string& json, Settings& out);
std::string writeSettings(const Settings& s);
