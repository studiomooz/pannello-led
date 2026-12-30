// La scheda deve disegnare esattamente come l'app. Serve g++. Uso: node --test scheda/test/
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { inflateSync } from "node:zlib";
import { drawClock, calendar, STYLES } from "../../js/clock.js";
import { drawDial } from "../../js/dial.js";
import { canvasFrame, textAnimation } from "../../js/render.js";
import { decodeGif } from "../../js/codec.js";
import { crc32 } from "../../js/protocol.js";
import { icon, kind, heat, weatherAnimation } from "../../js/weather.js";
import { digits } from "../../js/games.js";
import { tripAnimation, tripSide, daysTo, TRIP_ICONS } from "../../js/trip.js";

const here = new URL(".", import.meta.url).pathname, exe = mkdtempSync(tmpdir() + "/scheda-") + "/disegni";
execFileSync("g++", ["-std=gnu++2a", "-O1", "-fsanitize=address,undefined", "-o", exe, here + "disegni.cpp", here + "../programma/disegno.cpp"]);
const ask = (rows) => { const r = spawnSync(exe, { input: rows.join("\n") + "\n", maxBuffer: 1 << 28 }); assert.equal(r.status, 0, String(r.stderr).slice(0, 2000)); return String(r.stdout).trim().split("\n"); };
const png = (hex) => {
  const b = Buffer.from(hex, "hex"); let p = 8, raw;
  while (p < b.length) { const n = b.readUInt32BE(p), type = b.toString("latin1", p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n); assert.equal(b.readUInt32BE(p + 8 + n), crc32(b.subarray(p + 4, p + 8 + n))); if (type === "IDAT") raw = inflateSync(d); p += 12 + n; }
  assert.equal(p, b.length); assert.equal(raw.length, 3088);
  return Array.from({ length: 1024 }, (_, i) => { const y = i >> 6, q = y * 193 + 1 + (i & 63) * 3; return raw.readUIntBE(q, 3); });
};
const compare = (cases) => {
  const out = ask(cases.map((c) => c[0])); let max = 0;
  cases.forEach(([row, frame], i) => { max = Math.max(max, out[i].length / 2); assert.deepEqual(png(out[i]), Array.from(frame), row); });
  return `${cases.length} fotogrammi uguali, PNG più grande ${max} byte`;
};
const stamp = (d) => `${d.getFullYear()} ${d.getMonth() + 1} ${d.getDate()} ${d.getHours()} ${d.getMinutes()} ${d.getSeconds()}`;

test("orologi", (t) => {
  const cases = [];
  for (let i = 0; i < 300; i++) {
    const d = new Date(2027, i % 12, 1 + (i * 7) % 28, (i * 5) % 24, (i * 13) % 60, i % 60), style = i % 9, h24 = i % 4 !== 0, side = (i >> 1) % 4, color = i % 3 ? STYLES[style][1] : 0xff00c0;
    const temp = (i * 3) % 50 - 12, code = [0, 2, 3, 45, 61, 73, 95][i % 7], night = i % 2 === 1, days = (i * 11) % 1200;
    const at = (put) => {
      if (side === 1) calendar(put, d, 47);
      if (side === 2) { if (d.getSeconds() % 10 < 6) icon((x, y, c) => put(x + 48, y, c), kind(code), night, 0); else { const s = temp + "°", w = [...s].reduce((n, c) => n + (c === "°" || c === "-" ? 5 : 6), -1); digits(put, s, 47 + Math.max(0, Math.floor((17 - w) / 2)), 4, heat(temp)); } }
      if (side === 3) tripSide(put, days, 0);
    };
    cases.push([`ora ${stamp(d)} ${style} ${+h24} ${side} ${color} ${temp} ${code} ${+night} ${days}`, canvasFrame((put) => drawClock(put, d, { style, h24, side: side ? at : null, color }))]);
  }
  t.diagnostic(compare(cases));
});
test("lancette", (t) => {
  const cases = [];
  for (let m = 0; m < 1440; m += 7) for (const text of [true, false]) { const d = new Date(2026, 11, 30, 0, m); cases.push([`lancette ${stamp(d)} ${+text}`, canvasFrame((put) => drawDial(put, d, { text, seconds: false }))]); }
  t.diagnostic(compare(cases));
});
test("meteo", (t) => {
  const cases = [];
  for (const code of [0, 1, 2, 3, 45, 48, 51, 65, 71, 77, 80, 85, 86, 95, 99]) for (const night of [false, true]) for (const temp of [-12, -3, 0, 7, 21, 35]) {
    const w = { temp, code, night, today: { code, max: temp + 5, min: temp - 5 }, tomorrow: { code: 61, max: 12, min: -3 } }, a = weatherAnimation(w, true).frames;
    for (const page of [0, 1, 2]) cases.push([`meteo ${temp} ${code} ${+night} ${page}`, a[page * 16]]);
  }
  t.diagnostic(compare(cases));
});
test("viaggio e giorni", (t) => {
  const cases = [], now = new Date(2026, 11, 30, 23, 59), icons = Object.keys(TRIP_ICONS), days = [];
  for (const n of [1, 2, 9, 10, 57, 100, 365, 999]) icons.forEach((name, i) => {
    const d = new Date(2026, 11, 30 + n), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    cases.push([`viaggio ${n} ${i} ${0xff80a0}`, tripAnimation({ date, text: "", icon: name, color: "#ff80a0" }, now).frames[0]]);
    days.push([`giorni ${stamp(now)} ${date}`, daysTo(date, now)]);
  });
  days.push([`giorni ${stamp(now)} 2028-03-01`, daysTo("2028-03-01", now)], [`giorni ${stamp(now)} 2026-12-30`, 0], [`giorni ${stamp(now)} 2026-12-29`, -1], [`giorni ${stamp(now)} boh`, -1]);
  assert.deepEqual(ask(days.map((d) => d[0])).map(Number), days.map((d) => d[1]));
  t.diagnostic(compare(cases));
  ask(["viaggio 0 0 1", "viaggio -1 0 1"]);
});
test("scritte che scorrono", (t) => {
  const texts = ["Ciao amore, è già venerdì! ♥ 100%", "Sì", "WWWW mmmm 0123456789 ".repeat(6).trim()], speeds = [1, 4, 5];
  const out = ask(texts.map((s, i) => `scorri ${0x30ff80} ${speeds[i]} ${s}`));
  texts.forEach((text, i) => {
    const a = textAnimation({ text, font: "grande", effect: "scorri", speed: speeds[i], color: "#30ff80", color2: "#30ff80", paint: "tinta", bg: "#000000" }), g = decodeGif(Uint8Array.from(Buffer.from(out[i], "hex")), 999);
    assert.equal(g.frames.length, a.frames.length); assert.deepEqual(g.delays, a.delays);
    g.frames.forEach((f, n) => assert.deepEqual(Array.from({ length: 1024 }, (_, k) => (f[k * 4] << 16) | (f[k * 4 + 1] << 8) | f[k * 4 + 2]), Array.from(a.frames[n]), text + n));
    t.diagnostic(`${text.length} lettere: ${a.frames.length} fotogrammi, ${out[i].length / 2} byte`);
  });
  const s = textAnimation({ text: "Ciao", font: "grande", effect: "fisso", speed: 4, color: "#30ff80", color2: "#30ff80", paint: "tinta", bg: "#000000" });
  compare([[`testo ${0x30ff80} Ciao`, s.frames[0]]]);
});
