// Dati condivisi fra pagina web, meteo e pannelli. Si leggono e scrivono solo tenendo il lucchetto.
#pragma once
#include <Arduino.h>

#include "impostazioni.h"

struct Shared {
  Settings settings;
  Weather weather;
  uint32_t weatherAt = 0;  // millis() dell'ultima lettura riuscita
};
extern Shared shared;
extern SemaphoreHandle_t sharedLock;

struct Hold {
  SemaphoreHandle_t m;
  explicit Hold(SemaphoreHandle_t m) : m(m) { xSemaphoreTakeRecursive(m, portMAX_DELAY); }
  ~Hold() { xSemaphoreGiveRecursive(m); }
  Hold(const Hold&) = delete;
};

/** Ora locale italiana; falso finché non è arrivata da Internet. */
bool now(Moment& t);
