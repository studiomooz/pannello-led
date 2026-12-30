// Fa girare il vero pannello.cpp con due pannelli simulati.
#include <stdio.h>
#define private public
#include "../programma/pannello.h"
#undef private
uint64_t clockMs = 0;
std::vector<FakePanel> fakes(2);
Shared shared;
SemaphoreHandle_t sharedLock = xSemaphoreCreateRecursiveMutex();
static bool timed = true;
static uint64_t base = 1798650000000ull;  // 30 dicembre 2026
struct Later { uint64_t at; FakePanel* p; std::vector<uint8_t> d; };
static std::vector<Later> later;
void tick(uint32_t ms) {
  clockMs += ms;
  for (size_t i = 0; i < later.size();) if (later[i].at <= clockMs) { Later l = later[i]; later.erase(later.begin() + i); if (l.p->linked && l.p->hears) l.p->notify(l.d.data(), l.d.size()); } else i++;
}
extern "C" int gettimeofday(struct timeval* tv, void*) noexcept { tv->tv_sec = (base + clockMs) / 1000; tv->tv_usec = (base + clockMs) % 1000 * 1000; return 0; }
extern "C" time_t time(time_t*) noexcept { return (base + clockMs) / 1000; }
bool now(Moment& t) {
  if (!timed) return false;
  time_t s = (base + clockMs) / 1000 + 3600;
  struct tm l; gmtime_r(&s, &l);
  t = {l.tm_year + 1900, l.tm_mon + 1, l.tm_mday, l.tm_hour, l.tm_min, l.tm_sec};
  return true;
}
static uint32_t crcOf(const std::vector<uint8_t>& d) { uint32_t c = ~0u; for (uint8_t b : d) { c ^= b; for (int k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >> 1) : c >> 1; } return ~c; }
void FakePanel::receive(const uint8_t* d, size_t n) {
  buf.insert(buf.end(), d, d + n);
  auto reply = [&](std::vector<uint8_t> r) { later.push_back({clockMs + 15, this, r}); };
  while (buf.size() >= 2) {
    const size_t len = buf[0] | buf[1] << 8;
    if (len < 4 || len > 12 * 1024 + 15) { errors.push_back("lunghezza sbagliata"); buf.clear(); return; }
    if (buf.size() < len) return;
    std::vector<uint8_t> m(buf.begin(), buf.begin() + len);
    buf.erase(buf.begin(), buf.begin() + len);
    if (m[2] == 1 && m[3] == 0x80) reply({9, 0, 1, 0x80, 0x83, 0, 0, 0, 0});
    else if (m[2] == 7) { on = m[4]; reply({5, 0, 7, 1, 1}); }
    else if (m[2] == 4) { light = m[4]; reply({5, 0, 4, 0x80, 1}); }
    else if (m[2] == 6) { flip = m[4]; reply({5, 0, 6, 0x80, 1}); }
    else if (m[2] == 2 || m[2] == 3) {
      auto u32 = [&](int i) { return m[i] | m[i + 1] << 8 | m[i + 2] << 16 | (uint32_t)m[i + 3] << 24; };
      if (m[4] == 0) { file.clear(); total = u32(5); crc = u32(9); } else if (m[4] != 2 || u32(5) != total || u32(9) != crc) errors.push_back("continuazione sbagliata");
      if (m[13] != (m[2] == 3 ? 2 : 0) || m[14] != 0) errors.push_back("intestazione sbagliata");
      file.insert(file.end(), m.begin() + 15, m.end());
      const bool full = file.size() >= total;
      if (full) { if (file.size() != total || crcOf(file) != crc) errors.push_back("file rovinato"); files.push_back(file); times.push_back(clockMs); }
      reply({5, 0, m[2], 0, (uint8_t)(full ? 3 : 1)});
    } else errors.push_back("comando sconosciuto");
  }
}
static int bad = 0;
#define CHECK(c) do { if (!(c)) { printf("NO riga %d: %s\n", __LINE__, #c); bad++; } } while (0)
static void go(int i, uint32_t ms) { for (uint64_t end = clockMs + ms; clockMs < end;) panels[i].step(); }
static bool gif(const std::vector<uint8_t>& f) { return f[0] == 'G'; }

int main() {
  fakes[0].address = "aa:bb:cc:dd:ee:01"; fakes[1].address = "aa:bb:cc:dd:ee:02";
  fakes[0].name = fakes[1].name = "LED_BLE_TEST";
  Panel::init();
  auto found = Panel::search();
  CHECK(found.size() == 2);
  auto& s = shared.settings;
  s.panels.resize(2);
  for (int i = 0; i < 2; i++) { s.panels[i].address = found[i].address; panels[i].begin(i); }
  auto& a = fakes[0]; auto& b = fakes[1];

  // senza ora: avviso; con l'ora: orologio, un invio al minuto, subito dopo lo scatto
  timed = false; go(0, 3000); CHECK(a.files.size() == 1); CHECK(!strcmp(panels[0].state(), "collegato"));
  timed = true; a.files.clear(); a.times.clear(); go(0, 600000);
  CHECK(a.files.size() >= 10 && a.files.size() <= 11);
  for (size_t i = 1; i < a.times.size(); i++) CHECK((base + a.times[i]) % 60000 < 400);
  CHECK(a.light == 60 && a.on && a.flip == 0 && a.connects == 1);

  // due pannelli, contenuti diversi
  s.panels[1].show = {SHOW_DIAL}; go(1, 3000);
  CHECK(b.files.size() == 1 && b.files[0] != a.files.back());

  // comandi
  s.panels[0].light = 20; s.panels[0].flip = true; go(0, 2000); CHECK(a.light == 20 && a.flip == 2);
  s.panels[0].on = false; go(0, 2000); CHECK(!a.on); size_t n = a.files.size(); go(0, 120000); CHECK(a.files.size() == n);
  s.panels[0].on = true; go(0, 2000); CHECK(a.on);

  // scritta lunga: una GIF in più blocchi, inviata una volta sola
  for (int i = 0; i < 12; i++) s.panels[0].text += " Buon viaggio";
  s.panels[0].show = {SHOW_TEXT}; n = a.files.size(); go(0, 60000);
  CHECK(a.files.size() == n + 1 && gif(a.files.back()) && a.files.back().size() > 12 * 1024);
  s.panels[0].text = "Ciao"; go(0, 3000); CHECK(!gif(a.files.back()));

  // rotazione e meteo mancante
  s.panels[0].show = {SHOW_CLOCK, SHOW_WEATHER, SHOW_TRIP}; s.panels[0].seconds = 5; s.tripDate = "2027-02-14"; n = a.files.size(); go(0, 40000);
  CHECK(a.files.size() >= n + 7 && a.files.size() <= n + 10);
  shared.weather.ok = true; shared.weather.temp = 7; n = a.files.size(); go(0, 45000); CHECK(a.files.size() > n + 7);
  s.panels[0].show = {SHOW_CLOCK};

  // riconosci
  n = b.files.size(); panels[1].identify(); go(1, 9000); CHECK(b.files.size() == n + 2);

  // pacchetto perso: si ricollega e riprova con le conferme
  go(0, 3000); a.dropPackets = 2; s.panels[0].clock.style = 3; n = a.files.size(); go(0, 25000);
  CHECK(a.files.size() == n + 1 && a.connects == 2 && a.confirmed > 0);

  // libero per il telefono, poi ripreso
  panels[0].release(true); go(0, 1000); CHECK(!a.linked); CHECK(!strcmp(panels[0].state(), "libero per l'app")); go(0, 60000); CHECK(!a.linked);
  panels[0].release(false); n = a.files.size(); go(0, 5000); CHECK(a.linked && a.files.size() == n + 1);

  // corrente staccata al pannello, poi torna; l'altro non se ne accorge
  a.present = false; a.linked = false; go(0, 60000); CHECK(!strcmp(panels[0].state(), "non trovato"));
  a.present = true; go(0, 25000); CHECK(a.linked && !strcmp(panels[0].state(), "collegato")); CHECK(b.connects == 1);

  // pannello tolto, un'intera giornata sull'altro
  std::swap(s.panels[0], s.panels[1]); s.panels.pop_back(); go(1, 1000); CHECK(!b.linked);
  go(0, 1000); go(0, 10000); CHECK(b.linked && !a.linked);
  b.files.clear(); go(0, 86400000); CHECK(b.files.size() >= 1439 && b.files.size() <= 1442);
  Frame seen; panels[0].copy(seen); int lit = 0; for (auto c : seen.px) lit += c != 0; CHECK(lit > 50);

  for (auto& f : fakes) for (auto& e : f.errors) { printf("NO pannello: %s\n", e.c_str()); bad++; }
  CHECK(*sharedLock == 0);
  if (!bad) puts("tutto a posto");
  return bad ? 1 : 0;
}
