#include "pannello.h"

#include <esp_random.h>

Panel panels[MAX_PANELS];
static SemaphoreHandle_t radio;  // ricerca e nuovi collegamenti: uno per volta

static const NimBLEUUID SERVICES[] = {NimBLEUUID((uint16_t)0x00fa), NimBLEUUID((uint16_t)0xfa00)};
static const NimBLEUUID CH_WRITE((uint16_t)0xfa02), CH_NOTIFY((uint16_t)0xfa03);
constexpr size_t CHUNK = 180, WINDOW = 12 * 1024;

struct Reply { uint8_t n, d[8]; };

void Panel::init() {
  radio = xSemaphoreCreateRecursiveMutex();
  NimBLEDevice::init("");
  NimBLEDevice::setPower(9);
  NimBLEDevice::setMTU(247);
}

void Panel::begin(int index) {
  if (inbox_) return;
  index_ = index;
  inbox_ = xQueueCreate(8, sizeof(Reply));
  xTaskCreate(run, "pannello", 7168, this, 2, nullptr);
}

std::vector<Found> Panel::search() {
  Hold hold(radio);
  std::vector<Found> out;
  NimBLEScan* scan = NimBLEDevice::getScan();
  scan->setActiveScan(true);
  scan->setInterval(100);
  scan->setWindow(60);
  NimBLEScanResults r = scan->getResults(5000, false);
  for (int i = 0; i < r.getCount(); i++) {
    const NimBLEAdvertisedDevice* d = r.getDevice(i);
    if (d->getName().rfind("LED_BLE", 0) != 0) continue;
    out.push_back({d->getAddress().toString(), d->getName(), d->getAddressType(), d->getRSSI()});
  }
  scan->clearResults();
  return out;
}

void Panel::copy(Frame& f) { Hold hold(sharedLock); f = shown_; }
void Panel::pause(uint32_t ms) { vTaskDelay(pdMS_TO_TICKS(ms)); }

void Panel::close() {
  write_ = nullptr;
  fresh_ = false;
  scroll_.clear();
  light_ = flip_ = on_ = -1;
  if (client_ && client_->isConnected()) {
    client_->disconnect();
    for (int i = 0; i < 40 && client_->isConnected(); i++) pause(50);
  }
}

bool Panel::connect(const PanelSettings& p) {
  Hold hold(radio);
  if (!client_) client_ = NimBLEDevice::createClient();
  if (!client_) return false;
  client_->setConnectTimeout(6000);
  client_->setConnectionParams(24, 40, 0, 400);  // 30-50 ms: lascia respirare il Wi-Fi e gli altri pannelli
  if (!client_->connect(NimBLEAddress(p.address, p.type))) return false;
  NimBLERemoteService* service = nullptr;
  for (auto& u : SERVICES) if (!service) service = client_->getService(u);
  NimBLERemoteCharacteristic* notify = service ? service->getCharacteristic(CH_NOTIFY) : nullptr;
  write_ = service ? service->getCharacteristic(CH_WRITE) : nullptr;
  QueueHandle_t inbox = inbox_;
  if (!write_ || !notify || !notify->subscribe(true, [inbox](NimBLERemoteCharacteristic*, uint8_t* d, size_t n, bool) {
        Reply r{(uint8_t)(n < 8 ? n : 8), {}};
        memcpy(r.d, d, r.n);
        xQueueSend(inbox, &r, 0);
      })) { close(); return false; }
  xQueueReset(inbox_);
  // saluto con l'ora: il pannello risponde con il modello, ma se tace si va avanti
  Moment t{};
  now(t);
  const uint8_t hello[] = {8, 0, 1, 0x80, (uint8_t)t.hour, (uint8_t)t.minute, (uint8_t)t.second, 0};
  if (!put(hello, sizeof hello)) { close(); return false; }
  Reply r;
  xQueueReceive(inbox_, &r, pdMS_TO_TICKS(3000));
  return true;
}

bool Panel::put(const uint8_t* d, size_t n) {
  const size_t mtu = client_->getMTU(), chunk = mtu > 23 && mtu - 3 < CHUNK ? mtu - 3 : mtu > 23 ? CHUNK : 20;
  for (size_t i = 0; i < n; i += chunk) {
    const size_t k = n - i < chunk ? n - i : chunk;
    const bool confirm = write_->canWrite() && (safe_ || !write_->canWriteNoResponse());
    int tries = 0;
    while (!write_->writeValue(d + i, k, confirm)) {
      if (++tries > 100 || !client_->isConnected()) return false;
      pause(10);
    }
    if (n > chunk && !confirm) pause(8);
  }
  return true;
}

int Panel::ack(uint32_t ms) {
  const uint32_t from = millis();
  Reply r;
  for (uint32_t gone; (gone = millis() - from) < ms;) {
    if (!client_->isConnected()) return -1;
    if (!xQueueReceive(inbox_, &r, pdMS_TO_TICKS(min<uint32_t>(ms - gone, 250)))) continue;
    if (r.n == 5 && r.d[0] == 5 && (r.d[4] == 0 || r.d[4] == 1 || r.d[4] == 3)) return r.d[4];
  }
  return -1;
}

/** Comando breve: senza conferma non è un errore. */
bool Panel::command(std::initializer_list<uint8_t> msg) {
  xQueueReset(inbox_);
  if (!put(msg.begin(), msg.size())) return false;
  ack(1000);
  return client_->isConnected();
}

bool Panel::upload(const uint8_t* file, size_t n) {
  const bool gif = file[0] == 'G';
  uint32_t crc = 0xffffffff;
  for (size_t i = 0; i < n; i++) { crc ^= file[i]; for (int k = 0; k < 8; k++) crc = crc & 1 ? 0xedb88320 ^ (crc >> 1) : crc >> 1; }
  crc = ~crc;
  uint8_t part[CHUNK];
  int last = -1;
  for (size_t at = 0; at < n; at += WINDOW) {
    const size_t size = min(n - at, WINDOW), total = size + 15;
    const uint8_t head[15] = {(uint8_t)total, (uint8_t)(total >> 8), (uint8_t)(gif ? 3 : 2), 0, (uint8_t)(at ? 2 : 0),
      (uint8_t)n, (uint8_t)(n >> 8), (uint8_t)(n >> 16), (uint8_t)(n >> 24), (uint8_t)crc, (uint8_t)(crc >> 8), (uint8_t)(crc >> 16), (uint8_t)(crc >> 24), (uint8_t)(gif ? 2 : 0), 0};
    xQueueReset(inbox_);
    memcpy(part, head, 15);  // il primo pacchetto unisce intestazione e inizio del file
    const size_t mtu = client_->getMTU(), room = mtu > 23 ? min<size_t>(mtu - 3, CHUNK) : 20, first = min(size, room - 15);
    memcpy(part + 15, file + at, first);
    if (!put(part, first + 15)) return false;
    if (!safe_) pause(8);
    if (size > first && !put(file + at + first, size - first)) return false;
    if ((last = ack(8000)) < 0) return false;
  }
  const uint32_t from = millis();
  while (last != 3) if (millis() - from > 8000 || (last = ack(4000)) < 0) return false;
  return true;
}

bool Panel::showFrame(const Frame& f) {
  if (fresh_ && !memcmp(f.px, shown_.px, sizeof f.px)) return true;
  uint8_t* png = (uint8_t*)malloc(PNG_MAX);
  if (!png) return true;  // memoria piena per un attimo: riprovo al prossimo giro
  const bool ok = upload(png, encodePng(f, png));
  free(png);
  if (!ok) return false;
  { Hold hold(sharedLock); shown_ = f; }
  fresh_ = true;
  scroll_.clear();
  return true;
}

bool Panel::showScroll(const PanelSettings& p) {
  const std::string key = p.text + '\n' + std::to_string(p.textColor) + '/' + std::to_string(p.speed);
  if (key == scroll_) return true;
  const size_t n = encodeScroll(p.text, p.textColor, p.speed, nullptr);
  uint8_t* gif = (uint8_t*)malloc(n + 4);
  tooBig_ = !gif;
  if (!gif) return true;
  encodeScroll(p.text, p.textColor, p.speed, gif);
  const uint32_t r = esp_random();  // file sempre diverso: due volte lo stesso rovina l'animazione
  memcpy(gif + n, &r, 4);
  const bool ok = upload(gif, n + 4);
  free(gif);
  if (!ok) return false;
  { Hold hold(sharedLock); memset(shown_.px, 0, sizeof shown_.px); drawText(shown_, p.text, p.textColor, 0); }
  fresh_ = false;
  scroll_ = key;
  return true;
}

bool Panel::applySettings(const PanelSettings& p) {
  if (on_ != p.on) { if (!command({5, 0, 7, 1, (uint8_t)p.on})) return false; on_ = p.on; }
  if (!p.on) return true;
  if (light_ != p.light) { if (!command({5, 0, 4, 0x80, (uint8_t)p.light})) return false; light_ = p.light; }
  if (flip_ != p.flip) { if (!command({5, 0, 6, 0x80, (uint8_t)(p.flip ? 2 : 0)})) return false; flip_ = p.flip; fresh_ = false; scroll_.clear(); }
  return true;
}

void Panel::loop() { for (;;) step(); }

void Panel::step() {
  PanelSettings p;
  Weather weather;
  std::string tripDate;
  TripLook trip;
  bool wanted;
  {
    Hold hold(sharedLock);
    wanted = index_ < (int)shared.settings.panels.size();
    if (wanted) p = shared.settings.panels[index_];
    weather = shared.weather;
    tripDate = shared.settings.tripDate;
    trip.icon = shared.settings.tripIcon;
    trip.color = shared.settings.tripColor;
  }
  if (!wanted || released_ || p.address != address_) {
    close();
    address_ = p.address;
    failures_ = 0;
    if (!wanted || released_) { state_ = wanted ? "libero per l'app" : "nessuno"; pause(300); return; }
  }
  if (!client_ || !client_->isConnected() || !write_) {
    close();
    state_ = "mi collego";
    if (!connect(p)) {
      close();
      state_ = "non trovato";
      // attese via via più lunghe, ma si ferma subito se cambia qualcosa
      const int turns = min<uint32_t>(3 + failures_++ * 3, 20);
      for (int i = 0; i < turns * 2 && !released_; i++) pause(500);
      return;
    }
    failures_ = 0;
  }

  bool ok = applySettings(p);
  if (ok && p.on) {
    Moment t{};
    const bool timed = now(t);
    Frame& f = draft_;
    memset(f.px, 0, sizeof f.px);
    tooBig_ = false;
    if (identify_) {
      drawNumber(f, index_ + 1);
      ok = showFrame(f);
      if ((int32_t)(millis() - identifyUntil_) > 0) identify_ = false;
    } else {
      int days = timed ? daysTo(tripDate, t) : -1;
      std::vector<int> list;
      for (int s : p.show) if (s != SHOW_WEATHER || weather.ok) list.push_back(s);  // senza dati il meteo salta il turno
      const uint32_t clock = timed ? time(nullptr) : millis() / 1000;
      const int show = list.empty() ? SHOW_CLOCK : list[clock / p.seconds % list.size()];
      if (show == SHOW_TEXT) {
        const int w = textWidth(p.text);
        if (w > W) ok = showScroll(p);
        else { drawText(f, p.text, p.textColor, (W - w) / 2); ok = showFrame(f); }
      } else {
        if (!timed) drawWord(f, "ATTENDO", 0xffa000);  // l'ora arriva da Internet
        else if (show == SHOW_DIAL) drawDial(f, t, p.dialText);
        else if (show == SHOW_WEATHER) drawWeather(f, weather, clock % 20 < 10 ? 0 : clock % 20 < 15 ? 1 : 2);
        else if (show == SHOW_TRIP) { trip.days = days; drawTrip(f, trip); }
        else drawClock(f, t, p.clock, weather, days);
        ok = showFrame(f);
      }
    }
  }
  if (!ok) {
    safe_ = true;
    close();
    pause(600);
    return;
  }
  state_ = tooBig_ ? "scritta troppo lunga" : "collegato";
  struct timeval tv;
  gettimeofday(&tv, nullptr);
  pause(1010 - tv.tv_usec / 1000);  // subito dopo lo scatto del secondo
}
