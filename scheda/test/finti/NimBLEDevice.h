// Bluetooth finto: due pannelli che controllano ogni messaggio come farebbe quello vero.
#pragma once
#include "Arduino.h"
struct FakePanel {
  std::string address, name;
  bool present = true, linked = false, hears = false, on = true;
  int light = 0, flip = 0, connects = 0, dropPackets = 0, confirmed = 0;
  std::vector<uint8_t> buf, file;            // messaggio in arrivo, file in arrivo
  uint32_t total = 0, crc = 0;
  std::vector<std::vector<uint8_t>> files;   // file completi
  std::vector<uint64_t> times;
  std::vector<std::string> errors;
  std::function<void(uint8_t*, size_t)> notify;
  void receive(const uint8_t* d, size_t n);
};
extern std::vector<FakePanel> fakes;
struct NimBLEUUID { uint16_t v; explicit NimBLEUUID(uint16_t v) : v(v) {} };
struct NimBLEAddress { std::string a; NimBLEAddress(const std::string& a, uint8_t = 0) : a(a) {} std::string toString() const { return a; } };
struct NimBLERemoteCharacteristic {
  FakePanel* p = nullptr;
  bool canWrite() { return true; }
  bool canWriteNoResponse() { return true; }
  bool writeValue(const uint8_t* d, size_t n, bool confirm) {
    if (!p->linked) return false;
    if (n > 244) p->errors.push_back("pacchetto troppo lungo");
    tick(confirm ? 30 : 1);
    p->confirmed += confirm;
    if (!confirm && p->dropPackets && !--p->dropPackets) return true;  // perso per strada
    p->receive(d, n);
    return true;
  }
  template <class F> bool subscribe(bool, F f) { p->notify = [f, this](uint8_t* d, size_t n) { f(this, d, n, true); }; p->hears = true; return true; }
};
struct NimBLERemoteService { NimBLERemoteCharacteristic c; NimBLERemoteCharacteristic* getCharacteristic(const NimBLEUUID& u) { return u.v == 0xfa02 || u.v == 0xfa03 ? &c : nullptr; } };
struct NimBLEClient {
  FakePanel* p = nullptr;
  NimBLERemoteService s;
  void setConnectTimeout(int) {}
  void setConnectionParams(int, int, int, int) {}
  bool isConnected() { return p && p->linked; }
  int getMTU() { return 247; }
  void disconnect() { if (p) p->linked = false; }
  bool connect(const NimBLEAddress& a) {
    for (auto& f : fakes) if (f.address == a.a) {
      if (!f.present || f.linked) { tick(6000); return false; }
      tick(400); f.linked = true; f.connects++; f.buf.clear(); f.file.clear(); p = &f; s.c.p = &f; return true;
    }
    tick(6000);
    return false;
  }
  NimBLERemoteService* getService(const NimBLEUUID& u) { return u.v == 0x00fa ? &s : nullptr; }
};
struct NimBLEAdvertisedDevice { std::string a, n; std::string getName() const { return n; } NimBLEAddress getAddress() const { return {a}; } int getAddressType() const { return 0; } int getRSSI() const { return -50; } };
struct NimBLEScanResults { std::vector<NimBLEAdvertisedDevice> l; int getCount() { return l.size(); } const NimBLEAdvertisedDevice* getDevice(int i) { return &l[i]; } };
struct NimBLEScan { void setActiveScan(bool) {} void setInterval(int) {} void setWindow(int) {} void clearResults() {}
  NimBLEScanResults getResults(int ms, bool) { tick(ms); NimBLEScanResults r; r.l.push_back({"11:11:11:11:11:11", "Cuffie"}); for (auto& f : fakes) if (f.present && !f.linked) r.l.push_back({f.address, f.name}); return r; } };
struct NimBLEDevice { static void init(const char*) {} static void setPower(int) {} static void setMTU(int) {} static NimBLEScan* getScan() { static NimBLEScan s; return &s; } static NimBLEClient* createClient() { return new NimBLEClient; } };
