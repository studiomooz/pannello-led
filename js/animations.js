// Animazioni pronte, calcolate al momento: "Rigenera" ne crea una diversa.
import { W, H } from "./protocol.js";
import { blank, hsv, rgb, mix } from "./render.js";

const rnd = (n) => Math.floor(Math.random() * n);
const make = (n, ms, draw) => {
  const frames = Array.from({ length: n }, (_, t) => { const f = blank(); draw((x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < W && y >= 0 && y < H) f[y * W + x] = c; }, t, f); return f; });
  return { frames, delays: frames.map(() => ms) };
};
const each = (fn) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) fn(x, y); };
const HEART = [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."];
const heart = (set, cx, cy, k, c) => HEART.forEach((r, y) => [...r].forEach((v, x) => { if (v === "#") for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) set(cx + (x - 3.5) * k + a, cy + (y - 3) * k + b, c); }));

const SIGNS = ["###/..#/.#./#..", "#.#/###/..#/.#.", ".#./###/.#./#..", "###/#.#/..#/##.", "##./..#/##./..#", ".#./#.#/#.#/.#.", "#../##./#.#/#..", "###/.#./.#./###", "..#/###/#.#/..#", "#.#/#.#/..#/##.", "###/..#/###/#..", ".##/#../###/.#."].map((g) => g.split("/"));

export const ANIMATIONS = {
  Arcobaleno: () => make(16, 100, (set, t) => each((x, y) => set(x, y, hsv(((x + y) >> 2) / 16 - t / 16)))),
  Fuoco: () => {
    const shades = Array.from({ length: 12 }, (_, i) => (i < 5 ? mix(0, 0xc01800, i / 5) : i < 9 ? mix(0xc01800, 0xff9000, (i - 5) / 4) : mix(0xff9000, 0xffe890, (i - 9) / 2)));
    const heat = new Uint8Array(W * (H + 1)).fill(0).fill(15, W * H);
    const step = () => { for (let y = 1; y <= H; y++) for (let x = 0; x < W; x++) heat[(y - 1) * W + ((x + rnd(3) + W - 1) % W)] = Math.max(0, heat[y * W + x] - (rnd(10) < 7 ? 1 : 0)); };
    for (let i = 0; i < 40; i++) step();
    return make(30, 80, (set) => { step(); each((x, y) => set(x, y, shades[Math.min(11, heat[y * W + x])])); });
  },
  Matrix: () => {
    // 16 colonne di segni 3x4 fissi: la luce scende un punto alla volta e lascia una scia che sfuma
    const n = 48, shades = [0x001800, 0x003008, 0x005010, 0x007818, 0x00a820, 0x20e040];
    const cols = Array.from({ length: 16 }, () => ({ at: rnd(n), v: 1 + rnd(2), len: 12 + rnd(12), cells: Array.from({ length: 4 }, () => [rnd(SIGNS.length), rnd(SIGNS.length), rnd(n)]) }));
    return make(n, 70, (set, t) => cols.forEach((c, i) => {
      const head = (c.at + t * c.v) % n;
      c.cells.forEach(([a, b, swap], row) => SIGNS[t < swap ? a : b].forEach((line, y) => {
        const back = head - (row * 4 + row + y);
        if (back < 0 || back >= c.len) return;
        const color = back < 4 ? 0xd0ffd8 : shades[Math.min(5, Math.floor((1 - back / c.len) * 7))];
        [...line].forEach((v, x) => { if (v === "#") set(i * 4 + x, row * 5 + y, color); });
      }));
    }));
  },
  Pioggia: () => {
    const n = 32, drops = Array.from({ length: W }, () => ({ at: rnd(n), v: 1 + rnd(2), len: 4 + rnd(6) }));
    return make(n, 80, (set, t) => drops.forEach((d, x) => { if (x % 2) return; const y = ((t + d.at) * d.v) % 32; for (let i = 0; i < d.len; i++) set(x, y - i, i ? mix(0x00d040, 0x001a08, i / d.len) : 0xc8ffd8); }));
  },
  Neve: () => {
    const flakes = Array.from({ length: 34 }, () => ({ x: rnd(W), y: rnd(H), v: 1 + rnd(2), p: Math.random() * 6.28 }));
    return make(32, 110, (set, t) => { flakes.forEach((f) => set((f.x + Math.sin((t / 32) * 6.283 + f.p) * 1.5 + W) % W, (f.y + (t * f.v) / 2) % H, f.v > 1 ? 0xffffff : 0x5878a8)); for (let x = 0; x < W; x++) set(x, 15, 0x90a8d0); });
  },
  Cuori: () => make(12, 90, (set, t) => { const beat = [0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0][t]; heart(set, 32, 8, 2, beat ? 0xff2050 : 0xb00830); [10, 54].forEach((x) => heart(set, x, 8, 1, beat ? 0xff7090 : 0x801030)); }),
  Onde: () => make(32, 80, (set, t) => { const a = (t / 32) * 6.283; for (let x = 0; x < W; x++) { const y1 = 7 + 3 * Math.sin(x / 5.1 + a), y2 = 9 + 2.5 * Math.sin(x / 3.4 - a); for (let y = 0; y < H; y++) { if (y >= y1) set(x, y, 0x0048b0); if (y >= y2) set(x, y, 0x0090d8); if (y === Math.round(y1)) set(x, y, 0xb0f0ff); } } }),
  Stelle: () => {
    const s = Array.from({ length: 46 }, () => ({ x: rnd(W), y: rnd(H), at: rnd(24), c: [0xffffff, 0xffd890, 0x90b8ff][rnd(3)] }));
    return make(24, 100, (set, t) => s.forEach((p) => set(p.x, p.y, mix(0x08080c, p.c, Math.round(Math.max(0, Math.cos(((t - p.at) / 24) * 6.283)) * 6) / 6))));
  },
  Equalizzatore: () => {
    const b = Array.from({ length: 16 }, () => [rnd(6), 1 + rnd(3), Math.random() * 6.28, Math.random() * 6.28]);
    return make(24, 80, (set, t) => b.forEach(([base, k, p, q], i) => { const a = (t / 24) * 6.283, h = Math.max(1, Math.round(4 + base + 4 * Math.sin(a * k + p) + 2 * Math.sin(a * 4 + q))); for (let y = 0; y < Math.min(H, h); y++) for (let x = 0; x < 3; x++) set(i * 4 + x, 15 - y, y > 11 ? 0xff2020 : y > 7 ? 0xffc000 : 0x10d040); }));
  },
  Sirena: () => make(8, 90, (set, t) => { const left = t < 4, on = t % 2 === 0; if (on) for (let y = 0; y < H; y++) for (let x = 0; x < 30; x++) set(left ? x : x + 34, y, left ? 0x0030ff : 0xff0010); }),
  Vita: () => {
    let g = Array.from({ length: 32 * 8 }, () => (rnd(3) ? 0 : 1));
    const color = hsv(Math.random(), 0.75, 1);
    return make(60, 140, (set, t) => {
      g.forEach((on, i) => { if (on) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) set((i % 32) * 2 + a, (i >> 5) * 2 + b, on > 1 ? color : 0xffffff); });
      g = g.map((on, i) => { let n = 0; for (const dy of [7, 0, 1]) for (const dx of [31, 0, 1]) if (dx || dy) n += g[(((i >> 5) + dy) % 8) * 32 + (((i % 32) + dx) % 32)] ? 1 : 0; return n === 3 && !on ? 1 : on && (n === 2 || n === 3) ? 2 : 0; });
    });
  },
};
