// Un pannello: collegamento Bluetooth, comandi e contenuto da mostrare. Ogni pannello ha il suo processo.
#pragma once
#include <NimBLEDevice.h>

#include "stato.h"

struct Found { std::string address, name; int type, signal; };

class Panel {
 public:
  void begin(int index);
  /** Libera il collegamento per l'app sul telefono, oppure lo riprende. */
  void release(bool yes) { released_ = yes; }
  bool released() const { return released_; }
  /** Mostra il numero del pannello per qualche secondo. */
  void identify() { identifyUntil_ = millis() + 6000; identify_ = true; }
  const char* state() const { return state_; }
  /** Copia dell'ultimo disegno confermato dal pannello. */
  void copy(Frame& f);

  /** Cerca i pannelli accesi e liberi. Ferma per qualche secondo i nuovi collegamenti, non quelli aperti. */
  static std::vector<Found> search();
  static void init();

 private:
  static void run(void* self) { static_cast<Panel*>(self)->loop(); }
  void loop();
  void step();
  bool connect(const PanelSettings& p);
  void close();
  bool put(const uint8_t* d, size_t n);
  int ack(uint32_t ms);  // 0/1 ricevuto, 3 completo, -1 niente
  bool command(std::initializer_list<uint8_t> msg);
  bool upload(const uint8_t* file, size_t n);
  bool showFrame(const Frame& f);
  bool showScroll(const PanelSettings& p);
  bool applySettings(const PanelSettings& p);
  void pause(uint32_t ms);

  int index_ = 0;
  volatile bool released_ = false, identify_ = false;
  volatile uint32_t identifyUntil_ = 0;
  const char* volatile state_ = "spento";
  NimBLEClient* client_ = nullptr;
  NimBLERemoteCharacteristic* write_ = nullptr;
  QueueHandle_t inbox_ = nullptr;
  bool safe_ = false;  // ogni pacchetto con conferma, dopo un invio fallito
  std::string address_;
  int light_ = -1, flip_ = -1, on_ = -1;  // ultimi valori accettati dal pannello
  Frame shown_, draft_;      // draft_ sta qui e non nella pila, che è piccola
  bool fresh_ = false;       // shown_ è quello che si vede adesso
  std::string scroll_;       // scritta che sta scorrendo, vuota se nessuna
  bool tooBig_ = false;
  uint32_t failures_ = 0;
};
extern Panel panels[MAX_PANELS];
