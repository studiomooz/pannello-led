// Quadranti disegnati dalla pagina: figura dello stile, ora e un riquadro a destra (calendario, meteo, viaggio).
// Gli stili 1-8 richiamano quelli interni del pannello (figure ridisegnate, semplificate).
import { digits } from "./games.js";
import { tiny, tinyWidth } from "./font.js";
import { hsv } from "./render.js";

const two = (n) => String(n).padStart(2, "0");
const MONTHS = ["GEN", "FEB", "MAR", "APR", "MAG", "GIU", "LUG", "AGO", "SET", "OTT", "NOV", "DIC"];
const box = (put, x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); };

/** Foglio di calendario, 17x16: mese sulla fascia rossa, giorno sotto. */
export function calendar(put, d, x, y = 0) {
  box(put, x, y, 17, 7, 0xd01818);
  box(put, x, y + 7, 17, 9, 0xc8c8c8);
  const m = MONTHS[d.getMonth()], n = String(d.getDate());
  tiny(put, m, x + Math.floor((17 - tinyWidth(m)) / 2), y + 1, 0xffffff);
  digits(put, n, x + (n.length > 1 ? 3 : 6), y + 8, 0x101010);
}

// Cifre alte a segmenti: w, h dimensioni, s spessore in orizzontale.
const SEG = { 0: "abcdef", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
export function tall(put, text, x, y, w, h, s, c) {
  const mid = Math.floor(h / 2), t = Math.min(2, s);
  for (const ch of text) {
    if (ch === ":") { const q = Math.floor(h / 4); box(put, x, y + q, s, s, c); box(put, x, y + h - q - s, s, s, c); x += s + s; continue; }
    if (ch === "1") { const m = Math.floor((w - s) / 2); box(put, x + m, y, s, h, c); box(put, x + m - 1, y + 1, 1, t, c); box(put, x + m - s + 1, y + h - t, s * 3 - 2, t, c); }
    else for (const g of SEG[ch]) {
      if (g === "a") box(put, x, y, w, t, c);
      if (g === "g") box(put, x, y + mid - (t >> 1), w, t, c);
      if (g === "d") box(put, x, y + h - t, w, t, c);
      if (g === "f") box(put, x, y, s, mid + 1, c);
      if (g === "b") box(put, x + w - s, y, s, mid + 1, c);
      if (g === "e") box(put, x, y + mid, s, h - mid, c);
      if (g === "c") box(put, x + w - s, y + mid, s, h - mid, c);
    }
    x += w + s;
  }
}
const tallWidth = (w, s) => 4 * w + 5 * s;

const INK = { r: 0xff2020, R: 0x901010, w: 0xffffff, b: 0x3060ff, B: 0x1830a0, y: 0xffc000, g: 0x30d030, G: 0x108030, c: 0x00d8e0, s: 0xffd8a0, p: 0xff80a0, o: 0xe08000, k: 0x000001, n: 0xa06030 };
const picture = (put, rows, x, y) => rows.forEach((r, j) => [...r].forEach((v, i) => { if (INK[v]) put(x + i, y + j, v === "k" ? 0 : INK[v]); }));
const ART = {
  omino: ["....bbbbb", "...bbbbbbb", "....sssss", "....sksks", "....ssrss", ".....sss", "..gggggggg", ".sgbbbbbbgs", ".s.bybbyb.s", "...bbbbbb", "...bbbbbb", "...bb..bb", "...bb..bb", "...bb..bb", "..rrr..rrr"],
  clessidra: ["nnnnnnnnnnn", ".w.......w", ".w.......w", ".w.yyyyy.w", "..w.yyy.w", "...w.y.w", "....wyw", "....wyw", "...w.y.w", "..w..y..w", ".w..yyy..w", ".w.yyyyy.w", ".wyyyyyyyw", "nnnnnnnnnnn"],
  rana: [".ggg...ggg", "gwwgg.ggwwg", "gwkgggggkwg", "gwwgggggwwg", "ggggggggggg", "gpgggggggpg", "gpgkgggkgpg", "ggggkkkgggg", ".ggggggggg", "..ggggggg", ".gg.....gg", "ggg.....ggg"],
  sveglia: [".rr.....rr", "rr..rrr..rr", "..rrwwwrr", ".rwwwkwwwr", ".rwwwkwwwr", "rwwwwkwwwwr", "rwwwwkkkwwr", "rwwwwwwwwwr", ".rwwwwwwwr", ".rwwwwwwwr", "..rrwwwrr", "..r.rrr.r", ".rr.....rr"],
  dinosauro: ["......ggggg", ".....ggkgggg", ".....ggggggg", ".....gggg", ".....gggggg", "g....ggg", "gg..ggggg", "ggggggggG", ".gggggggG", "..gggggG", "...gg.gg", "...gg.gg", "...ggg.gg"],
  amici: ["...ccccc", "...ckckc", "...ccccc", "...ckkkc", ".ccccccccc", "", ".rrrrrrrrr", "...rrrrr", "...rkrkr", "...rrrrr", "...rkkkr", "...rrrrr"],
};

export const STYLES = [["Semplice", 0xffa000], ["Omino", 0x00ff60], ["Clessidra", 0xe89000], ["Rana", 0x00ffc0], ["Sveglia", 0xff2040], ["Dinosauro", 0x10d010], ["Amici", 0x00a0ff], ["Cornice", 0x2868ff], ["Quadrante", 0xffffff]];

/** style 0-8. side(put) disegna il riquadro a destra, da x = 47: se c'è, l'ora si stringe. */
export function drawClock(put, d, { style = 0, h24 = true, side = null, color = STYLES[style][1] } = {}) {
  const text = two(h24 ? d.getHours() : d.getHours() % 12 || 12) + ":" + two(d.getMinutes()), c = color;
  const right = side ? 46 : 64;
  if (style === 7) {
    const edge = (x, y) => put(x, y, (x + y) % 2 ? hsv(((x + y) >> 2) / 12) : 0);
    for (let x = 0; x < right; x++) for (const y of [0, 1, 14, 15]) edge(x, y);
    for (let y = 2; y < 14; y++) for (const x of [0, 1, right - 2, right - 1]) edge(x, y);
    const w = side ? 6 : 8, s = side ? 1 : 2;
    tall(put, text, Math.floor((right - tallWidth(w, s)) / 2), 3, w, 10, s, c);
  } else {
    let from = 0;
    if (style === 8) {
      box(put, 0, 0, right, 16, 0x182878);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 15; x++) { const q = Math.hypot(x - 7, y - 7.5); if (q < 7.8) put(x, y, q > 5.9 ? 0xe02020 : 0xffffff); }
      const hand = (turn, len) => { for (let r = 0; r <= len; r += 0.5) put(Math.round(7 + Math.sin(turn * 6.2832) * r), Math.round(7.5 - Math.cos(turn * 6.2832) * r), 0); };
      hand(d.getMinutes() / 60, 5); hand(((d.getHours() % 12) + d.getMinutes() / 60) / 12, 3);
      from = 15;
    } else if (style) {
      const art = Object.values(ART)[style - 1], width = Math.max(...art.map((r) => r.length));
      picture(put, art, Math.floor((14 - width) / 2), Math.floor((16 - art.length) / 2));
      from = 14;
    }
    const [w, s] = right - from >= 44 ? [8, 2] : [5, 1];
    tall(put, text, from + Math.ceil((right - from - tallWidth(w, s) + s) / 2), 2, w, 12, s, c);
  }
  side?.(put);
}
