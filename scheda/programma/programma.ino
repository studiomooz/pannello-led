// Pannelli LED ACT1033 sempre aggiornati, senza telefono. Spiegazione in ../README.md
#include "pannello.h"
#include "rete.h"
#include "stato.h"

Shared shared;
SemaphoreHandle_t sharedLock;

void setup() {
  Serial.begin(115200);
  sharedLock = xSemaphoreCreateRecursiveMutex();
  Panel::init();
  networkBegin();
}

void loop() {
  networkLoop();
  delay(5);
}
