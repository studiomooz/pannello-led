// Ricava programma/figure.h (caratteri e figure) dai moduli dell'app, che resta la fonte unica dei disegni.
// Uso: node scheda/strumenti/genera.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { glyph, tiny, tinyWidth } from "../../js/font.js";
import { TRIP_ICONS } from "../../js/trip.js";

const src = (f) => readFileSync(new URL("../../js/" + f, import.meta.url), "utf8");
const literal = (text, name) => { const m = text.match(new RegExp(`const ${name} = ([\\[{][\\s\\S]*?[\\]}]);\\n`)); return Function("return " + m[1])(); };
const quoted = (rows) => rows.map((r) => JSON.stringify(r)).join(", ");
const out = ["// Generato da strumenti/genera.mjs: non modificare a mano.", "#pragma once", "#include <stdint.h>", ""];

const chars = [];
for (let c = 32; c < 0x2700; c++) { const g = glyph(String.fromCharCode(c)); if (g && (c < 0x180 || c > 0x2000)) chars.push([c, g]); }
out.push("// righe da -1 a 7; il bit 0 è la colonna più a sinistra", "struct Glyph { uint16_t code; uint8_t w; uint8_t rows[9]; };", "static const Glyph GLYPHS[] = {");
for (const [c, g] of chars) {
  const rows = Array(9).fill(0);
  for (const [x, y] of g.px) rows[y + 1] |= 1 << x;
  out.push(`  {${c}, ${g.w}, {${rows}}},`);
}
out.push("};", "", "struct Tiny { char ch; uint8_t w; uint8_t rows[5]; };", "static const Tiny TINY[] = {");
for (const ch of "0123456789ABCDEFGILMNOPRSTUV:.") { const rows = Array(5).fill(0); tiny((x, y) => { rows[y] |= 1 << x; }, ch, 0, 0, 1); out.push(`  {'${ch}', ${tinyWidth(ch)}, {${rows}}},`); }
out.push("};", "", "struct Art { uint8_t n; const char* rows[16]; };");
const arts = (name, list) => out.push(`static const Art ${name}[] = {`, ...list.map((a) => `  {${a.length}, {${quoted(a)}}},`), "};");
const clock = src("clock.js"), trip = src("trip.js"), weather = src("weather.js");
arts("CLOCK_ART", Object.values(literal(clock, "ART")));
arts("TRIP_ART", Object.values(TRIP_ICONS));
arts("CLOUD", [literal(weather, "CLOUD")]);
arts("HEART", [literal(trip, "HEART")]);
const ink = (name, o) => out.push(`static uint32_t ${name}(char c) {`, "  switch (c) {", ...Object.entries(o).map(([k, v]) => `    case '${k}': return 0x${v.toString(16)};`), "  }", "  return 0xffffffff; // vuoto", "}");
ink("clockInk", { ...literal(clock, "INK"), k: 0 });
ink("tripInk", literal(trip, "INK"));
out.push(`static const uint32_t STYLE_COLOR[] = {${[...clock.match(/export const STYLES = (.*);/)[1].matchAll(/0x[0-9a-f]+/g)]}};`, "");
writeFileSync(new URL("../programma/figure.h", import.meta.url), out.join("\n"));
