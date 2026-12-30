#include "rete.h"

#include <ArduinoJson.h>
#include <DNSServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>
#include <esp_crt_bundle.h>
#include <esp_http_client.h>

#include "pagina.h"
#include "pannello.h"
#include "stato.h"

static const char* NAME = "pannello-led";       // http://pannello-led.local
static const char* AP_NAME = "Pannello LED";    // rete della scheda, solo per la configurazione
static const char* AP_PASS = "pannelloled";
static const char* ZONE = "CET-1CEST,M3.5.0,M10.5.0/3";

static WebServer server(80);
static DNSServer dns;
static Preferences store;
static String ssid, pass;
static bool ap = false, wasUp = false;
static uint32_t lostAt = 0, upAt = 0, triedAt = 0;
static volatile bool askWeather = true;

bool now(Moment& m) {
  const time_t t = time(nullptr);
  if (t < 1700000000) return false;
  struct tm l;
  localtime_r(&t, &l);
  m = {l.tm_year + 1900, l.tm_mon + 1, l.tm_mday, l.tm_hour, l.tm_min, l.tm_sec};
  return true;
}

// ---------------------------------------------------------------- meteo
static bool fetchWeather(double lat, double lon, Weather& w) {
  char url[320];
  snprintf(url, sizeof url, "https://api.open-meteo.com/v1/forecast?latitude=%.2f&longitude=%.2f&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=2", lat, lon);
  esp_http_client_config_t c = {};
  c.url = url;
  c.timeout_ms = 12000;
  c.crt_bundle_attach = esp_crt_bundle_attach;
  esp_http_client_handle_t h = esp_http_client_init(&c);
  if (!h) return false;
  std::string body;
  if (esp_http_client_open(h, 0) == ESP_OK) {
    esp_http_client_fetch_headers(h);
    char part[256];
    if (esp_http_client_get_status_code(h) == 200)
      for (int n; body.size() < 8192 && (n = esp_http_client_read(h, part, sizeof part)) > 0;) body.append(part, n);
  }
  esp_http_client_cleanup(h);
  JsonDocument d;
  if (body.empty() || deserializeJson(d, body) || !d["current"]["temperature_2m"].is<float>()) return false;
  auto day = [&](int i) { return Day{d["daily"]["weather_code"][i] | 0, (int)lroundf(d["daily"]["temperature_2m_max"][i] | 0.f), (int)lroundf(d["daily"]["temperature_2m_min"][i] | 0.f)}; };
  w.temp = lroundf(d["current"]["temperature_2m"] | 0.f);
  w.code = d["current"]["weather_code"] | 0;
  w.night = !(d["current"]["is_day"] | 1);
  w.today = day(0);
  w.tomorrow = day(1);
  w.ok = true;
  return true;
}

static void weatherTask(void*) {
  uint32_t wait = 0, from = 0;
  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(1000));
    if (WiFi.status() != WL_CONNECTED || time(nullptr) < 1700000000) continue;  // senza ora i certificati non si verificano
    if (!askWeather && millis() - from < wait) continue;
    askWeather = false;
    from = millis();
    double lat, lon;
    bool set;
    { Hold hold(sharedLock); lat = shared.settings.lat; lon = shared.settings.lon; set = !shared.settings.place.empty(); }
    if (!set) { Hold hold(sharedLock); shared.weather.ok = false; wait = 60000; continue; }
    Weather w;
    const bool ok = fetchWeather(lat, lon, w);
    Hold hold(sharedLock);
    if (ok) { shared.weather = w; shared.weatherAt = millis(); }
    else if (millis() - shared.weatherAt > 3 * 3600000UL) shared.weather.ok = false;  // troppo vecchio per fidarsi
    wait = ok ? 20 * 60000 : 60000;
  }
}

// ---------------------------------------------------------------- Wi-Fi
static void join() {
  triedAt = millis();
  WiFi.disconnect();
  WiFi.begin(ssid.c_str(), pass.c_str());
}
static void openAp() {
  if (ap) return;
  ap = true;
  WiFi.mode(ssid.length() ? WIFI_AP_STA : WIFI_AP);
  WiFi.softAP(AP_NAME, AP_PASS);
  dns.start(53, "*", WiFi.softAPIP());
}
static void closeAp() {
  ap = false;
  dns.stop();
  WiFi.softAPdisconnect(true);
  WiFi.mode(WIFI_STA);
}
static void wifiLoop() {
  const bool up = WiFi.status() == WL_CONNECTED;
  if (up && !wasUp) {
    upAt = millis();
    configTzTime(ZONE, "pool.ntp.org", "time.google.com", "time.cloudflare.com");
    MDNS.end();
    if (MDNS.begin(NAME)) MDNS.addService("http", "tcp", 80);
    askWeather = true;
  }
  if (!up && wasUp) lostAt = millis();
  wasUp = up;
  if (up) { if (ap && millis() - upAt > 90000) closeAp(); return; }  // un minuto e mezzo per leggere l'indirizzo
  if (!ssid.length()) return;
  if (!ap && millis() - lostAt > 180000) openAp();
  // mentre qualcuno usa la rete della scheda non riprovo da solo: il cambio di canale lo scollegherebbe
  if (millis() - triedAt > 40000 && !(ap && WiFi.softAPgetStationNum())) join();
}

// ---------------------------------------------------------------- pagina e comandi
static void reply(JsonDocument& d) { String s; serializeJson(d, s); server.sendHeader("Cache-Control", "no-store"); server.send(200, "application/json", s); }
static void fail(const char* why, int code = 400) { JsonDocument d; d["errore"] = why; String s; serializeJson(d, s); server.send(code, "application/json", s); }
/** Intestazione che un altro sito, aperto nello stesso browser, non può aggiungere senza permesso. */
static bool allowed() { if (server.header("X-Pannello") == "1") return true; fail("Richiesta non valida", 403); return false; }
static bool body(JsonDocument& d) { return allowed() && (!deserializeJson(d, server.arg("plain")) || (fail("Dati non leggibili"), false)); }
static int panelArg(JsonDocument& d) { const int i = d["pannello"] | -1; if (i < 0 || i >= MAX_PANELS) { fail("Pannello sconosciuto"); return -1; } return i; }
static void done() { JsonDocument d; d["ok"] = true; reply(d); }

static void sendState() {
  JsonDocument d;
  Moment t;
  if (now(t)) { char s[20]; snprintf(s, sizeof s, "%02d:%02d:%02d", t.hour, t.minute, t.second); d["ora"] = s; }
  d["wifi"]["nome"] = ssid;
  d["wifi"]["collegato"] = wasUp;
  d["wifi"]["indirizzo"] = wasUp ? WiFi.localIP().toString() : String();
  d["wifi"]["segnale"] = wasUp ? WiFi.RSSI() : 0;
  d["wifi"]["configurazione"] = ap;
  d["memoria"] = ESP.getFreeHeap();
  d["memoriaMinima"] = ESP.getMinFreeHeap();
  d["accesaDa"] = millis() / 1000;
  Hold hold(sharedLock);
  d["meteo"]["pronto"] = shared.weather.ok;
  if (shared.weather.ok) { d["meteo"]["gradi"] = shared.weather.temp; d["meteo"]["minuti"] = (millis() - shared.weatherAt) / 60000; }
  for (size_t i = 0; i < shared.settings.panels.size(); i++) { d["pannelli"][i]["stato"] = panels[i].state(); d["pannelli"][i]["libero"] = panels[i].released(); }
  reply(d);
}
static void sendSettings() { std::string s; { Hold hold(sharedLock); s = writeSettings(shared.settings); } server.sendHeader("Cache-Control", "no-store"); server.send(200, "application/json", s.c_str()); }
static void saveSettings() {
  if (!allowed()) return;
  const String text = server.arg("plain");
  Settings s;
  if (text.length() > 8000 || !readSettings(text.c_str(), s)) return fail("Impostazioni non leggibili");
  const std::string json = writeSettings(s);
  if (!store.putString("impostazioni", json.c_str())) return fail("La scheda non riesce a salvare", 500);
  {
    Hold hold(sharedLock);
    if (s.lat != shared.settings.lat || s.lon != shared.settings.lon || s.place != shared.settings.place) { shared.weather.ok = false; askWeather = true; }
    shared.settings = s;
  }
  for (size_t i = 0; i < s.panels.size(); i++) panels[i].begin(i);
  server.send(200, "application/json", json.c_str());
}
static void searchPanels() {
  if (!allowed()) return;
  JsonDocument d;
  JsonArray a = d["trovati"].to<JsonArray>();
  for (auto& f : Panel::search()) { JsonObject o = a.add<JsonObject>(); o["indirizzo"] = f.address; o["nome"] = f.name; o["tipo"] = f.type; o["segnale"] = f.signal; }
  reply(d);
}
static void searchNetworks() {
  if (!allowed()) return;
  JsonDocument d;
  JsonArray a = d["reti"].to<JsonArray>();
  if (ap && !wasUp) WiFi.mode(WIFI_AP_STA);
  const int n = WiFi.scanNetworks();
  for (int i = 0; i < n && a.size() < 20; i++) {
    const String s = WiFi.SSID(i);
    bool twice = !s.length();
    for (JsonVariant v : a) twice |= s == v["nome"].as<const char*>();
    if (!twice) { JsonObject o = a.add<JsonObject>(); o["nome"] = s; o["segnale"] = WiFi.RSSI(i); }
  }
  WiFi.scanDelete();
  reply(d);
}
static void setWifi() {
  JsonDocument d;
  if (!body(d)) return;
  const String name = d["nome"] | "", word = d["password"] | "";
  if (!name.length() || name.length() > 32 || word.length() > 63) return fail("Nome o password del Wi-Fi non validi");
  ssid = name;
  pass = word;
  store.putString("ssid", ssid);
  store.putString("pass", pass);
  done();
  delay(300);
  openAp();  // resta aperta finché il nuovo Wi-Fi non funziona
  WiFi.mode(WIFI_AP_STA);
  wasUp = false;
  lostAt = millis();
  join();
}
static void sendScreen() {
  const int i = server.arg("pannello").toInt();
  if (i < 0 || i >= MAX_PANELS) return fail("Pannello sconosciuto");
  static Frame f;
  static uint8_t rgb[W * H * 3];
  panels[i].copy(f);
  for (int k = 0; k < W * H; k++) { rgb[k * 3] = f.px[k] >> 16; rgb[k * 3 + 1] = f.px[k] >> 8; rgb[k * 3 + 2] = f.px[k]; }
  server.sendHeader("Cache-Control", "no-store");
  server.setContentLength(sizeof rgb);
  server.send(200, "application/octet-stream", "");
  server.sendContent((const char*)rgb, sizeof rgb);
}

void networkBegin() {
  store.begin("pannello", false);
  ssid = store.getString("ssid", "");
  pass = store.getString("pass", "");
  {
    Hold hold(sharedLock);
    readSettings(store.getString("impostazioni", "{\"pannelli\":[]}").c_str(), shared.settings);
    for (size_t i = 0; i < shared.settings.panels.size(); i++) panels[i].begin(i);
  }
  WiFi.persistent(false);
  WiFi.setAutoReconnect(false);  // ci pensa wifiLoop
  WiFi.setHostname(NAME);
  if (ssid.length()) { WiFi.mode(WIFI_STA); join(); } else openAp();

  static const char* HEADERS[] = {"X-Pannello"};
  server.collectHeaders(HEADERS, 1);
  server.on("/", HTTP_GET, [] { server.sendHeader("Cache-Control", "no-cache"); server.send_P(200, "text/html; charset=utf-8", PAGE); });
  server.on("/api/stato", HTTP_GET, sendState);
  server.on("/api/impostazioni", HTTP_GET, sendSettings);
  server.on("/api/impostazioni", HTTP_POST, saveSettings);
  server.on("/api/schermo", HTTP_GET, sendScreen);
  server.on("/api/cerca", HTTP_POST, searchPanels);
  server.on("/api/reti", HTTP_POST, searchNetworks);
  server.on("/api/wifi", HTTP_POST, setWifi);
  server.on("/api/libera", HTTP_POST, [] { JsonDocument d; if (!body(d)) return; const int i = panelArg(d); if (i < 0) return; panels[i].release(d["libero"] | false); done(); });
  server.on("/api/riconosci", HTTP_POST, [] { JsonDocument d; if (!body(d)) return; const int i = panelArg(d); if (i < 0) return; panels[i].identify(); done(); });
  server.onNotFound([] {
    if (!ap) return fail("Pagina inesistente", 404);
    server.sendHeader("Location", "http://" + WiFi.softAPIP().toString() + "/");  // fa comparire da sola la pagina sul telefono
    server.send(302, "text/plain", "");
  });
  server.begin();
  xTaskCreate(weatherTask, "meteo", 10240, nullptr, 1, nullptr);
}

void networkLoop() {
  wifiLoop();
  if (ap) dns.processNextRequest();
  server.handleClient();
}
