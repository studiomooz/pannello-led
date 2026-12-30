#include "disegno.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

#include <vector>

#include "figure.h"

static int rnd(double v) { return (int)floor(v + 0.5); }  // come Math.round
static void box(Frame& f, int x, int y, int w, int h, uint32_t c) {
  for (int j = 0; j < h; j++) for (int i = 0; i < w; i++) f.put(x + i, y + j, c);
}
static void art(Frame& f, const Art& a, int x, int y, uint32_t (*ink)(char)) {
  for (int j = 0; j < a.n; j++) for (int i = 0; a.rows[j][i]; i++) { uint32_t c = ink(a.rows[j][i]); if (c != 0xffffffff) f.put(x + i, y + j, c); }
}
static void mask(Frame& f, const Art& a, int x, int y, uint32_t c) {
  for (int j = 0; j < a.n; j++) for (int i = 0; a.rows[j][i]; i++) if (a.rows[j][i] == '#') f.put(x + i, y + j, c);
}

// ---------------------------------------------------------------- caratteri
static const Glyph* glyph(uint32_t code) {
  for (const Glyph& g : GLYPHS) if (g.code == code) return &g;
  return nullptr;
}
static std::vector<const Glyph*> glyphs(const std::string& s) {
  std::vector<const Glyph*> out;
  for (size_t i = 0; i < s.size();) {
    uint8_t b = s[i++];
    uint32_t c = b < 0x80 ? b : b < 0xe0 ? b & 31 : b < 0xf0 ? b & 15 : b & 7;
    for (int more = b < 0xc0 ? 0 : b < 0xe0 ? 1 : b < 0xf0 ? 2 : 3; more-- && i < s.size();) c = c << 6 | (s[i++] & 63);
    if (const Glyph* g = glyph(c)) out.push_back(g);  // gli altri caratteri si saltano
  }
  return out;
}
/** k = 1: 5x7, k = 2: ogni punto diventa 2x2. */
static int line(Frame& f, const std::string& s, int x, int y, uint32_t c, int k = 1) {
  for (const Glyph* g : glyphs(s)) {
    for (int j = 0; j < 9; j++) for (int i = 0; i < g->w; i++) if (g->rows[j] >> i & 1) box(f, x + i * k, y + (j - 1) * k, k, k, c);
    x += (g->w + 1) * k;
  }
  return x;
}
static int lineWidth(const std::string& s, int k) {
  int w = 0;
  for (const Glyph* g : glyphs(s)) w += (g->w + 1) * k;
  return w ? w - k : 0;
}
static const Tiny* tinyOf(char ch) { for (const Tiny& t : TINY) if (t.ch == ch) return &t; return &TINY[0]; }
static int tinyWidth(const char* s) { int w = -1; for (; *s; s++) w += tinyOf(*s)->w + 1; return w; }
static void tiny(Frame& f, const char* s, int x, int y, uint32_t c) {
  for (; *s; s++) {
    const Tiny* t = tinyOf(*s);
    for (int j = 0; j < 5; j++) for (int i = 0; i < t->w; i++) if (t->rows[j] >> i & 1) f.put(x + i, y + j, c);
    x += t->w + 1;
  }
}
static std::string two(int n) { return std::string(n < 10 ? "0" : "") + std::to_string(n); }

// ---------------------------------------------------------------- orologio
static void tall(Frame& f, const std::string& text, int x, int y, int w, int h, int s, uint32_t c) {
  static const char* SEG[] = {"abcdef", "", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"};
  const int mid = h / 2, t = s < 2 ? s : 2;
  for (char ch : text) {
    if (ch == ':') { int q = h / 4; box(f, x, y + q, s, s, c); box(f, x, y + h - q - s, s, s, c); x += s + s; continue; }
    if (ch == '1') { int m = (w - s) / 2; box(f, x + m, y, s, h, c); box(f, x + m - 1, y + 1, 1, t, c); box(f, x + m - s + 1, y + h - t, s * 3 - 2, t, c); }
    else for (const char* g = SEG[ch - '0']; *g; g++) switch (*g) {
      case 'a': box(f, x, y, w, t, c); break;
      case 'g': box(f, x, y + mid - (t >> 1), w, t, c); break;
      case 'd': box(f, x, y + h - t, w, t, c); break;
      case 'f': box(f, x, y, s, mid + 1, c); break;
      case 'b': box(f, x + w - s, y, s, mid + 1, c); break;
      case 'e': box(f, x, y + mid, s, h - mid, c); break;
      case 'c': box(f, x + w - s, y + mid, s, h - mid, c); break;
    }
    x += w + s;
  }
}
static int tallWidth(int w, int s) { return 4 * w + 5 * s; }

static uint32_t hue(double h) {
  h = fmod(fmod(h, 1) + 1, 1);  // stessi arrotondamenti dell'app
  auto ch = [&](int n) { double k = fmod(n + h * 6, 6), m = fmin(k, fmin(4 - k, 1)); return (uint32_t)rnd(255 * (1 - fmax(0, m))); };
  return ch(5) << 16 | ch(3) << 8 | ch(1);
}

static void calendar(Frame& f, const Moment& t, int x) {
  static const char* MONTHS[] = {"GEN", "FEB", "MAR", "APR", "MAG", "GIU", "LUG", "AGO", "SET", "OTT", "NOV", "DIC"};
  box(f, x, 0, 17, 7, 0xd01818);
  box(f, x, 7, 17, 9, 0xc8c8c8);
  const char* m = MONTHS[(t.month + 11) % 12];
  tiny(f, m, x + (17 - tinyWidth(m)) / 2, 1, 0xffffff);
  line(f, std::to_string(t.day), x + (t.day > 9 ? 3 : 6), 8, 0x101010);
}

enum Kind { SUN, FEW, CLOUDS, FOG, RAIN, SNOW, STORM };
static Kind kind(int c) { return c <= 1 ? SUN : c == 2 ? FEW : c == 3 ? CLOUDS : c == 45 || c == 48 ? FOG : c >= 95 ? STORM : (c >= 71 && c <= 77) || c == 85 || c == 86 ? SNOW : RAIN; }
static uint32_t heat(int t) { return t <= 0 ? 0x70c0ff : t < 12 ? 0x60e0d0 : t < 20 ? 0x90f060 : t < 28 ? 0xffc030 : 0xff6030; }

static void weatherIcon(Frame& f, int left, Kind k, bool night) {
  auto put = [&](int x, int y, uint32_t c) { f.put(left + x, y, c); };
  auto disc = [&](double cx, double cy, double r, uint32_t c) { for (int y = 0; y < H; y++) for (int x = 0; x < 16; x++) if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) put(x, y, c); };
  auto sky = [&](double cx, double cy, double r) {
    if (night) { disc(cx, cy, r + 0.5, 0xf0e8b0); disc(cx + r * 0.7, cy - r * 0.5, r, 0); return; }
    disc(cx, cy, r, 0xffc000);
    for (int i = 0; i < 8; i++) { double a = i / 8.0 * 6.2832, d = r + 2; put(rnd(cx + cos(a) * d), rnd(cy + sin(a) * d), 0xff9000); }
  };
  auto cloud = [&](int x, int y, uint32_t c) { mask(f, CLOUD[0], left + x, y, c); };
  if (k == SUN) return sky(7.5, 7.5, 4);
  if (k == FEW) { sky(10, 5, 3); return cloud(1, 8, 0xc8d0dc); }
  if (k == CLOUDS) { cloud(4, 2, 0x687080); return cloud(1, 7, 0xc8d0dc); }
  if (k == FOG) { for (int y = 3; y < 14; y += 3) for (int x = 1; x < 14; x++) put(x + y % 2, y, 0x8890a0); return; }
  cloud(2, 1, k == STORM ? 0x707888 : 0xa8b0c0);
  static const int FLAKES[][2] = {{4, 0}, {8, 3}, {12, 1}, {6, 5}}, DROPS[][2] = {{3, 0}, {6, 4}, {9, 2}, {12, 6}}, BOLT[][2] = {{8, 7}, {7, 8}, {6, 9}, {7, 9}, {8, 9}, {7, 10}, {6, 11}, {5, 12}};
  if (k == SNOW) for (auto& p : FLAKES) put(p[0], 8 + p[1], 0xffffff);
  else for (auto& p : DROPS) for (int i = 0; i < 2; i++) put(p[0], 8 + (p[1] + i) % 8, 0x3090ff);
  if (k == STORM) for (auto& p : BOLT) put(p[0], p[1], 0xffe020);
}

uint32_t styleColor(int style) { return STYLE_COLOR[style < 0 || style > 8 ? 0 : style]; }

void drawClock(Frame& f, const Moment& t, const ClockLook& look, const Weather& w, int tripDays) {
  Side side = look.side;
  if ((side == SIDE_WEATHER && !w.ok) || (side == SIDE_TRIP && tripDays < 0)) side = SIDE_NONE;  // mancano i dati
  const int h12 = t.hour % 12, right = side ? 46 : 64;
  const uint32_t c = look.color;
  const std::string text = two(look.h24 ? t.hour : h12 ? h12 : 12) + ":" + two(t.minute);
  if (look.style == 7) {
    auto edge = [&](int x, int y) { f.put(x, y, (x + y) % 2 ? hue(((x + y) >> 2) / 12.0) : 0); };
    for (int x = 0; x < right; x++) for (int y : {0, 1, 14, 15}) edge(x, y);
    for (int y = 2; y < 14; y++) for (int x : {0, 1, right - 2, right - 1}) edge(x, y);
    const int cw = side ? 6 : 8, s = side ? 1 : 2;
    tall(f, text, (right - tallWidth(cw, s)) / 2, 3, cw, 10, s, c);
  } else {
    int from = 0;
    if (look.style == 8) {
      box(f, 0, 0, right, 16, 0x182878);
      for (int y = 0; y < 16; y++) for (int x = 0; x < 15; x++) { double q = hypot(x - 7, y - 7.5); if (q < 7.8) f.put(x, y, q > 5.9 ? 0xe02020 : 0xffffff); }
      auto hand = [&](double turn, double len) { for (double r = 0; r <= len; r += 0.5) f.put(rnd(7 + sin(turn * 6.2832) * r), rnd(7.5 - cos(turn * 6.2832) * r), 0); };
      hand(t.minute / 60.0, 5);
      hand((h12 + t.minute / 60.0) / 12, 3);
      from = 15;
    } else if (look.style > 0) {
      const Art& a = CLOCK_ART[look.style - 1];
      int width = 0;
      for (int j = 0; j < a.n; j++) { int n = strlen(a.rows[j]); if (n > width) width = n; }
      art(f, a, (14 - width) / 2, (16 - a.n) / 2, clockInk);
      from = 14;
    }
    const bool big = right - from >= 44;
    const int cw = big ? 8 : 5, s = big ? 2 : 1;
    tall(f, text, from + (int)ceil((right - from - tallWidth(cw, s) + s) / 2.0), 2, cw, 12, s, c);
  }
  if (side == SIDE_CALENDAR) calendar(f, t, 47);
  if (side == SIDE_WEATHER) {
    if (t.second % 10 < 6) weatherIcon(f, 48, kind(w.code), w.night);
    else { const std::string s = std::to_string(w.temp); int n = 4; for (char ch : s) n += ch == '-' ? 5 : 6; line(f, s + "°", 47 + (n < 17 ? (17 - n) / 2 : 0), 4, heat(w.temp)); }
  }
  if (side == SIDE_TRIP) {
    mask(f, HEART[0], 52, 1, 0xe01040);
    std::string s = std::to_string(tripDays > 999 ? 999 : tripDays);
    line(f, s, 47 + (18 - (int)s.size() * 6) / 2, 9, 0xffffff);
  }
}

void drawDial(Frame& f, const Moment& t, bool text) {
  const int cx = text ? 7 : 31, cy = 7;
  auto at = [&](double turn, double r, uint32_t c) { f.put(rnd(cx + sin(turn * 2 * M_PI) * r), rnd(cy - cos(turn * 2 * M_PI) * r), c); };
  auto hand = [&](double turn, double len, uint32_t c) { for (double r = 0; r <= len; r += 0.5) at(turn, r, c); };
  for (int i = 0; i < 12; i++) at(i / 12.0, 7, i % 3 ? 0x305078 : 0x70b0ff);
  hand(t.minute / 60.0, 5.5, 0xffffff);
  hand((t.hour % 12 + t.minute / 60.0) / 12, 3.5, 0xffa000);
  f.put(cx, cy, 0xffa000);
  if (!text) return;
  line(f, two(t.hour) + ":" + two(t.minute), 18, 4, 0xffa000);
  calendar(f, t, 47);
}

// ---------------------------------------------------------------- meteo, viaggio, scritte
void drawWeather(Frame& f, const Weather& w, int page) {
  if (page == 0) {
    weatherIcon(f, 0, kind(w.code), w.night);
    const std::string s = std::to_string(w.temp);
    int width = 6;
    for (char ch : s) width += ch == '-' ? 10 : 12;
    const int x = 17 + (width < 47 ? (47 - width) / 2 : 0);
    line(f, s, x, 1, heat(w.temp), 2);
    line(f, "°", x + width - 5, 1, heat(w.temp));
    return;
  }
  const Day& d = page == 1 ? w.today : w.tomorrow;
  weatherIcon(f, 0, kind(d.code), false);
  line(f, page == 1 ? "Oggi" : "Domani", 19, 0, 0xffffff);
  line(f, std::to_string(d.min), 19, 9, 0x60b0ff);
  line(f, std::to_string(d.max) + "°", 42, 9, 0xff8040);
}

static long dayNumber(int y, int m, int d) {  // giorni dal 1970
  y -= m <= 2;
  const long era = y / 400, yoe = y - era * 400, doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  return era * 146097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719468;
}
int daysTo(const std::string& date, const Moment& now) {
  if (date.size() != 10) return -1;
  const int y = atoi(date.c_str()), m = atoi(date.c_str() + 5), d = atoi(date.c_str() + 8);
  if (y < 2000 || m < 1 || m > 12 || d < 1 || d > 31) return -1;
  const long n = dayNumber(y, m, d) - dayNumber(now.year, now.month, now.day);
  return n < 0 ? -1 : (int)n;
}

void drawTrip(Frame& f, const TripLook& t) {
  const Art& a = TRIP_ART[t.icon < 0 || t.icon >= (int)(sizeof TRIP_ART / sizeof *TRIP_ART) ? 0 : t.icon];
  art(f, a, 0, (16 - a.n) / 2, tripInk);
  if (t.days <= 0) { line(f, t.days ? "--" : "OGGI!", t.days ? 34 : 25, 4, t.color); return; }
  const std::string s = std::to_string(t.days > 999 ? 999 : t.days);
  tall(f, s, 16 + (24 - ((int)s.size() * 8 - 2)) / 2, 2, 6, 12, 2, t.color);
  mask(f, HEART[0], 49, 2, 0xe01040);
  tiny(f, t.days == 1 ? "GIORNO" : "GIORNI", 41, 10, 0xffffff);
}

void drawWord(Frame& f, const std::string& s, uint32_t c) { line(f, s, (W - lineWidth(s, 1)) / 2, 4, c); }
void drawNumber(Frame& f, int n) { box(f, 0, 0, W, H, 0x182878); tall(f, std::to_string(n), 28, 2, 8, 12, 2, 0xffffff); }
int textWidth(const std::string& s) { return lineWidth(s, 2); }
void drawText(Frame& f, const std::string& s, uint32_t c, int x) { line(f, s, x, 1, c, 2); }

// ---------------------------------------------------------------- PNG
static uint32_t crc32(const uint8_t* d, size_t n) {
  uint32_t c = 0xffffffff;
  while (n--) { c ^= *d++; for (int k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >> 1) : c >> 1; }
  return ~c;
}
static uint8_t* be32(uint8_t* p, uint32_t v) { for (int s = 24; s >= 0; s -= 8) *p++ = v >> s; return p; }

/** Compressione deflate con tabelle fisse: cerca ripetizioni solo a distanze utili (stesso colore, righe sopra). */
static size_t deflate(const uint8_t* in, size_t n, uint8_t* out) {
  uint8_t* p = out;
  uint32_t acc = 0;
  int held = 0;
  auto bits = [&](uint32_t v, int k) { acc |= v << held; held += k; while (held >= 8) { *p++ = acc; acc >>= 8; held -= 8; } };
  auto huff = [&](uint32_t v, int k) { uint32_t r = 0; for (int i = 0; i < k; i++) r |= (v >> i & 1) << (k - 1 - i); bits(r, k); };
  auto symbol = [&](int s) { if (s < 144) huff(48 + s, 8); else if (s < 256) huff(400 + s - 144, 9); else if (s < 280) huff(s - 256, 7); else huff(192 + s - 280, 8); };
  *p++ = 0x78; *p++ = 0x01;
  bits(3, 3);  // ultimo blocco, tabelle fisse
  static const int DIST[] = {1, 3, 6, 193, 386, 579, 772, 1544};
  for (size_t i = 0; i < n;) {
    int best = 0, dist = 0;
    for (int d : DIST) {
      if ((size_t)d > i) break;
      int l = 0;
      while (l < 258 && i + l < n && in[i + l] == in[i + l - d]) l++;
      if (l > best) { best = l; dist = d; }
    }
    if (best < 4) { symbol(in[i++]); continue; }
    if (best == 258) symbol(285);
    else {
      int code = 257, base = 3, extra = 0, inGroup = 0;
      while (best >= base + (1 << extra)) { base += 1 << extra; code++; if (++inGroup == 4 && code >= 265) { extra++; inGroup = 0; } else if (code == 265) { extra = 1; inGroup = 0; } }
      symbol(code);
      bits(best - base, extra);
    }
    int code = 0, base = 1, extra = 0;
    while (dist >= base + (1 << extra)) { base += 1 << extra; code++; extra = code < 4 ? 0 : (code >> 1) - 1; }
    huff(code, 5);
    bits(dist - base, extra);
    i += best;
  }
  symbol(256);
  if (held) *p++ = acc;
  uint32_t a = 1, b = 0;
  for (size_t i = 0; i < n; i++) { a = (a + in[i]) % 65521; b = (b + a) % 65521; }
  p = be32(p, b << 16 | a);
  return p - out;
}

size_t encodePng(const Frame& f, uint8_t* out) {
  std::vector<uint8_t> raw(H * (1 + W * 3));
  uint8_t* r = raw.data();
  for (int y = 0; y < H; y++) { *r++ = 0; for (int x = 0; x < W; x++) { uint32_t c = f.px[y * W + x]; *r++ = c >> 16; *r++ = c >> 8; *r++ = c; } }
  static const uint8_t HEAD[] = {0x89, 'P', 'N', 'G', 13, 10, 26, 10};
  memcpy(out, HEAD, 8);
  uint8_t* p = out + 8;
  auto chunk = [&](const char* type, auto fill) { uint8_t* at = p; memcpy(p + 4, type, 4); size_t n = fill(p + 8); be32(at, n); p = be32(at + 8 + n, crc32(at + 4, n + 4)); };
  chunk("IHDR", [](uint8_t* q) { be32(be32(q, W), H); static const uint8_t REST[] = {8, 2, 0, 0, 0}; memcpy(q + 8, REST, 5); return (size_t)13; });
  chunk("IDAT", [&](uint8_t* q) { return deflate(raw.data(), raw.size(), q); });
  chunk("IEND", [](uint8_t*) { return (size_t)0; });
  return p - out;
}

// ---------------------------------------------------------------- GIF della scritta che scorre (due colori)
size_t encodeScroll(const std::string& text, uint32_t color, int speed, uint8_t* out) {
  static const int SPEEDS[][2] = {{1, 100}, {1, 70}, {1, 50}, {2, 60}, {3, 60}};
  const int w = textWidth(text), *sp = SPEEDS[speed < 1 ? 0 : speed > 5 ? 4 : speed - 1];
  int step = sp[0];
  while ((w + W) / step > 260) step++;  // animazioni più lunghe farebbero scattare il pannello
  size_t at = 0;
  auto byte = [&](int v) { if (out) out[at] = v; at++; };
  auto bytes = [&](std::initializer_list<int> l) { for (int v : l) byte(v); };
  bytes({'G', 'I', 'F', '8', '9', 'a', W, 0, H, 0, 0x81, 0, 0, 0, 0, 0, (int)(color >> 16 & 255), (int)(color >> 8 & 255), (int)(color & 255), 0, 0, 0, 0, 0, 0});
  bytes({0x21, 0xff, 11, 'N', 'E', 'T', 'S', 'C', 'A', 'P', 'E', '2', '.', '0', 3, 1, 0, 0, 0});
  struct Node { uint16_t next[2]; };
  std::vector<Node> dict(W * H + 8);
  const std::vector<const Glyph*> list = glyphs(text);
  auto lit = std::vector<uint16_t>(w > 0 ? w : 1);  // una colonna per elemento
  int x = 0;
  for (const Glyph* g : list) {
    for (int i = 0; i < g->w; i++) for (int j = 0; j < 9; j++) if (g->rows[j] >> i & 1) for (int b = 0; b < 2; b++) { int y = 1 + (j - 1) * 2 + b; if (y >= 0 && y < H) for (int a = 0; a < 2; a++) lit[x + i * 2 + a] |= 1 << y; }
    x += (g->w + 1) * 2;
  }
  for (int off = W; off > -w; off -= step) {
    bytes({0x21, 0xf9, 4, 4, sp[1] / 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, W, 0, H, 0, 0, 2});
    // LZW a blocchi di 255 byte; i codici non superano mai 1030, quindi il dizionario non si riempie
    uint8_t block[255];
    int fill = 0, held = 0, size = 3, next = 6;
    uint32_t acc = 0;
    auto flush = [&] { if (fill) { byte(fill); for (int i = 0; i < fill; i++) byte(block[i]); fill = 0; } };
    auto push = [&](uint8_t v) { block[fill++] = v; if (fill == 255) flush(); };
    auto emit = [&](uint32_t code) { acc |= code << held; held += size; while (held >= 8) { push(acc); acc >>= 8; held -= 8; } };
    memset(dict.data(), 0, dict.size() * sizeof(Node));
    emit(4);
    int prefix = -1;
    for (int y = 0; y < H; y++) for (int col = 0; col < W; col++) {
      const int i = col - off, v = i >= 0 && i < w && (lit[i] >> y & 1);
      if (prefix < 0) { prefix = v; continue; }
      if (dict[prefix].next[v]) { prefix = dict[prefix].next[v]; continue; }
      emit(prefix);
      if (next == 1 << size) size++;
      dict[prefix].next[v] = next++;
      prefix = v;
    }
    emit(prefix);
    if (next == 1 << size) size++;
    emit(5);
    if (held) push(acc);
    flush();
    byte(0);
  }
  byte(0x3b);
  return at;
}
