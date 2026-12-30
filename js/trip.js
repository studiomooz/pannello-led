// Conto alla rovescia dei giorni che mancano a un viaggio.
import { canvasFrame, textAnimation, hexToInt } from "./render.js";
import { tall } from "./clock.js";
import { digits } from "./games.js";
import { tiny } from "./font.js";

const INK = { w: 0xffffff, l: 0x90c8ff, b: 0x3080ff, r: 0xff2050, g: 0x20c040, n: 0xa06030, y: 0xffc000, d: 0x607080, s: 0xf0a040 };
export const TRIP_ICONS = {
  aereo: ["......ww", "......www", ".......www", "w.......www", "ww......wwww", "wwwwwwwwwwwwww", "lwwbwbwbwbwwbbw", ".wwwwwwwwwwwww", ".......www", "......www", ".....www", ".....ww"],
  mare: ["....gg..gg", "..ggggggggg", ".ggg.gngg.gg", ".g..ggngg..g", "...gg.n.gg", "...g..n..g", "......n....yy", ".....nn...yyyy", ".....n....yyyy", ".....n.....yy", "....nn", "bbbyyyyyybbbbb", "lbbbbbbbbbblbb"],
  montagna: [".......w", "......www", ".....wwwww...w", ".....wdwdw..www", "....ddddddddwdw", "...dddddddddddd", "..ddddddddddddd", ".dddddddddddddd", "ddddddddddddddd", "ggggggggggggggg"],
  treno: ["..rrrrrrrrrr", ".rrrrrrrrrrrr", ".rlllrrllllrr", ".rlllrrlllllr", ".rlllrrlllllrr", ".rrrrrrrrrrrrr", ".wwwwwwwwwwwww", ".rrrrrrrrrryyr", ".rrrrrrrrrrrrr", "..dd..dd..dd", "ddddddddddddddd"],
  cuore: [".rrr...rrr", "rrrrr.rrrrr", "rwwrrrrrrrr", "rwrrrrrrrrr", "rrrrrrrrrrr", ".rrrrrrrrr", "..rrrrrrr", "...rrrrr", "....rrr", ".....r"],
  deserto: ["...........yy", "..........yyyy", "..........yyyy", "...........yy", "", ".....ss", "...ssssn", "..sssssnn", ".ssssssnnn..ss", "sssssssnnnsssss", "ssssssnnnssssnn", "sssssnnnsssssnn", "ssssnnsssssssnn"],
};
const HEART = [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."];
const heart = (put, x, y, c) => HEART.forEach((r, j) => [...r].forEach((v, i) => { if (v === "#") put(x + i, y + j, c); }));

/** Giorni di calendario da oggi alla data "AAAA-MM-GG"; null se manca o non è valida. */
export function daysTo(date, now = new Date()) {
  const [y, m, d] = (date || "").split("-").map(Number);
  if (!y || !m || !d) return null;
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}
export const tripText = (n) => (n === null ? "Scegli la data di partenza" : n > 1 ? `Mancano ${n} giorni` : n === 1 ? "Manca 1 giorno" : n === 0 ? "Si parte oggi!" : "Data già passata");

/** Riquadro da 17 LED da mettere accanto all'ora: cuore e giorni. */
export function tripSide(put, n, beat) {
  heart(put, 52, 1, beat ? 0xff5078 : 0xe01040);
  const s = String(Math.min(999, Math.max(0, n)));
  digits(put, s, 47 + Math.floor((18 - s.length * 6) / 2), 9, 0xffffff);
}

/** t: {date, text, icon, color}. Prima il numero con il cuore che batte, poi la scritta che scorre. */
export function tripAnimation(t, now = new Date()) {
  const n = daysTo(t.date, now), frames = [], delays = [];
  const art = TRIP_ICONS[t.icon], color = hexToInt(t.color);
  if (n > 0) {
    const num = String(Math.min(999, n)), label = n === 1 ? "GIORNO" : "GIORNI", pinned = 41;
    for (let i = 0; i < 10; i++) {
      frames.push(canvasFrame((put) => {
        art.forEach((r, y) => [...r].forEach((v, x) => { if (INK[v]) put(x, y + Math.floor((16 - art.length) / 2), INK[v]); }));
        tall(put, num, 16 + Math.floor((24 - (num.length * 8 - 2)) / 2), 2, 6, 12, 2, color);
        heart(put, 49, i % 2 ? 1 : 2, i % 2 ? 0xff5078 : 0xe01040);
        tiny(put, label, pinned, 10, 0xffffff);
      }));
      delays.push(450);
    }
  }
  const message = [n === 0 ? "Si parte oggi!" : "", t.text.trim()].filter(Boolean).join(" ");
  if (message) {
    const a = textAnimation({ text: message, font: "grande", effect: "scorri", speed: 4, color: t.color, color2: t.color, paint: "tinta", bg: "#000000" });
    frames.push(...a.frames);
    delays.push(...a.delays);
  }
  return { frames, delays };
}
