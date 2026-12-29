// Giochi per 64x16. Ognuno: new(), step(k) con i tasti premuti {up,down,left,right,fire} e quelli appena toccati (k.tap),
// draw(put), score, over. ms = durata di un passo: il pannello regge circa 12 immagini al secondo.
import { W, H } from "./protocol.js";
import { glyph } from "./font.js";

const rnd = (n) => Math.floor(Math.random() * n);
const box = (put, x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); };
const sprite = (put, rows, x, y, c) => rows.forEach((r, j) => [...r].forEach((v, i) => { if (v === "#") put(x + i, y + j, c); }));
export function digits(put, text, x, y, c) {
  for (const ch of String(text)) { const g = glyph(ch); if (!g) continue; for (const [i, j] of g.px) put(x + i, y + j, c); x += g.w + 1; }
}
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

class Snake { // celle di 2 LED, 32x8; ai bordi si rientra dal lato opposto
  static title = "Snake"; static help = "Mangia le mele senza toccarti. Uscendo da un lato rientri dall'altro.";
  score = 0; over = false; ms = 170; body = [[8, 4], [7, 4], [6, 4]]; dir = [1, 0];
  constructor() { this.drop(); }
  drop() { do this.apple = [rnd(32), rnd(8)]; while (this.body.some((b) => b[0] === this.apple[0] && b[1] === this.apple[1])); }
  step(k) {
    const d = DIRS[k.tap.find((t) => DIRS[t] && (DIRS[t][0] !== 0) !== (this.dir[0] !== 0))];
    if (d) this.dir = d;
    const head = [(this.body[0][0] + this.dir[0] + 32) % 32, (this.body[0][1] + this.dir[1] + 8) % 8];
    const eat = head[0] === this.apple[0] && head[1] === this.apple[1];
    if (!eat) this.body.pop();
    if (this.body.some((b) => b[0] === head[0] && b[1] === head[1])) { this.over = true; return; }
    this.body.unshift(head);
    if (eat) { this.score++; this.ms = Math.max(85, 170 - this.score * 4); if (this.body.length < 256) this.drop(); else this.over = true; }
  }
  draw(put) {
    box(put, this.apple[0] * 2, this.apple[1] * 2, 2, 2, 0xff2020);
    this.body.forEach(([x, y], i) => box(put, x * 2, y * 2, 2, 2, i ? (i % 2 ? 0x00a030 : 0x00c040) : 0xc0ff40));
  }
}

const SHAPES = [[0x00d0ff, [[0, 0], [0, 1], [0, 2], [0, 3]]], [0xffd000, [[0, 0], [1, 0], [0, 1], [1, 1]]], [0xb030ff, [[0, 0], [0, 1], [0, 2], [1, 1]]], [0x30e030, [[0, 0], [0, 1], [1, 1], [1, 2]]], [0xff2828, [[1, 0], [1, 1], [0, 1], [0, 2]]], [0x2050ff, [[0, 0], [0, 1], [0, 2], [1, 0]]], [0xff8000, [[0, 0], [0, 1], [0, 2], [1, 2]]]];
class Tetris { // in orizzontale: i pezzi cadono da destra verso sinistra; 24 colonne di caduta, 8 righe
  static title = "Tetris"; static help = "I pezzi cadono da destra a sinistra. Su e giù spostano, sinistra accelera, Azione ruota.";
  score = 0; over = false; ms = 85; lines = 0; wait = 0; grid = Array.from({ length: 24 }, () => Array(8).fill(0));
  constructor() { this.next = rnd(7); this.spawn(); }
  spawn() { const n = this.next; this.next = rnd(7); this.c = SHAPES[n][0]; this.p = SHAPES[n][1]; this.x = 22; this.y = 2; if (!this.fits(this.p, this.x, this.y)) this.over = true; }
  fits(p, x, y) { return p.every(([a, b]) => { const [i, j] = [x + a, y + b]; return i >= 0 && j >= 0 && j < 8 && !(this.grid[i]?.[j]); }); }
  step(k) {
    for (const t of k.tap) {
      if (t === "up" || t === "down") { const y = this.y + (t === "up" ? -1 : 1); if (this.fits(this.p, this.x, y)) this.y = y; }
      if (t === "fire" || t === "right") {
        const m = Math.max(...this.p.map((q) => q[0]));
        const r = this.p.map(([a, b]) => [b, m - a]);
        for (const s of [0, -1, 1, -2]) if (this.fits(r, this.x, this.y + s)) { this.p = r; this.y += s; break; }
      }
    }
    if (++this.wait < (k.left ? 1 : Math.max(2, 8 - Math.floor(this.lines / 5)))) return;
    this.wait = 0;
    if (this.fits(this.p, this.x - 1, this.y)) { this.x--; return; }
    for (const [a, b] of this.p) { if (this.x + a > 23) { this.over = true; return; } this.grid[this.x + a][this.y + b] = this.c; }
    const left = this.grid.filter((col) => !col.every(Boolean)), n = 24 - left.length;
    while (left.length < 24) left.push(Array(8).fill(0));
    this.grid = left; this.lines += n; this.score += [0, 1, 3, 5, 8][n];
    this.spawn();
  }
  draw(put) {
    this.grid.forEach((col, x) => col.forEach((c, y) => { if (c) box(put, x * 2, y * 2, 2, 2, c); }));
    for (const [a, b] of this.p) if (this.x + a < 24) box(put, (this.x + a) * 2, (this.y + b) * 2, 2, 2, this.c);
    box(put, 48, 0, 1, H, 0x404850);
    for (const [a, b] of SHAPES[this.next][1]) box(put, 54 + a * 2, b * 2, 2, 2, SHAPES[this.next][0]);
    digits(put, this.score % 100, 51, 9, 0xffffff);
  }
}

class Pong {
  static title = "Pong"; static help = "Muovi la racchetta di sinistra. Vince chi arriva a 5; conta anche ogni colpo.";
  score = 0; over = false; ms = 80; me = 6; cpu = 6; pts = [0, 0];
  constructor() { this.serve(1); }
  serve(d) { this.b = { x: 31, y: 4 + rnd(8), vx: 1.3 * d, vy: (rnd(2) ? 1 : -1) * 0.5 }; this.pause = 8; }
  step(k) {
    this.me = Math.max(0, Math.min(11, this.me + (k.down ? 1.4 : 0) - (k.up ? 1.4 : 0)));
    if (this.pause-- > 0) return;
    const b = this.b, aim = (b.vx > 0 ? b.y - 2 : 5.5) - this.cpu;
    this.cpu = Math.max(0, Math.min(11, this.cpu + Math.max(-0.62, Math.min(0.62, aim))));
    b.x += b.vx; b.y += b.vy;
    if (b.y < 0 || b.y > 14) { b.vy = -b.vy; b.y = Math.max(0, Math.min(14, b.y)); }
    const bounce = (p, d, x) => { b.x = x; b.vx = d * Math.min(2.6, Math.abs(b.vx) + 0.08); b.vy = ((b.y + 1 - (p + 2.5)) / 2.5) * 0.9; };
    const hit = (p) => b.y + 2 > p && b.y < p + 5;
    if (b.vx < 0 && b.x <= 2 && b.x > -2 && hit(this.me)) { bounce(this.me, 1, 2); this.score++; }
    else if (b.vx > 0 && b.x >= 60 && b.x < 64 && hit(this.cpu)) bounce(this.cpu, -1, 60);
    else if (b.x < -2 || b.x > 65) { const mine = b.x > 0; this.pts[mine ? 0 : 1]++; if (mine) this.score += 5; if (Math.max(...this.pts) >= 5) this.over = true; else this.serve(mine ? -1 : 1); }
  }
  draw(put) {
    for (let y = 0; y < H; y += 4) box(put, 31, y, 1, 2, 0x303840);
    digits(put, this.pts[0], 23, 1, 0x486048); digits(put, this.pts[1], 35, 1, 0x604848);
    box(put, 0, Math.round(this.me), 2, 5, 0x40ff60); box(put, 62, Math.round(this.cpu), 2, 5, 0xff5040);
    box(put, Math.round(this.b.x), Math.round(this.b.y), 2, 2, 0xffffff);
  }
}

class Muro {
  static title = "Breakout"; static help = "Rompi il muro a destra. Azione lancia la palla. Hai 3 vite.";
  score = 0; over = false; ms = 80; me = 6; lives = 3; level = 0;
  constructor() { this.build(); }
  build() { this.level++; this.bricks = []; for (let c = 0; c < 5; c++) for (let r = 0; r < 4; r++) this.bricks.push({ x: 46 + c * 3, y: r * 4, c: [0x30c040, 0xe0d000, 0xff9000, 0xff3030, 0xc030ff][c] }); this.reset(); }
  reset() { this.b = null; }
  step(k) {
    this.me = Math.max(0, Math.min(11, this.me + (k.down ? 1.5 : 0) - (k.up ? 1.5 : 0)));
    if (!this.b) { if (k.tap.includes("fire") || k.tap.includes("right")) this.b = { x: 3, y: this.me + 2, vx: 1.2 + this.level * 0.15, vy: rnd(2) ? 0.6 : -0.6 }; return; }
    const b = this.b;
    for (let s = 0; s < 2; s++) { // mezzi passi, per non attraversare i mattoni
      b.x += b.vx / 2;
      if (this.break()) b.vx = -b.vx;
      b.y += b.vy / 2;
      if (this.break()) b.vy = -b.vy;
      if (b.y < 0 || b.y > 15) { b.vy = -b.vy; b.y = Math.max(0, Math.min(15, b.y)); }
      if (b.x > 63) { b.x = 63; b.vx = -Math.abs(b.vx); }
      if (b.vx < 0 && b.x <= 2 && b.x > 0 && b.y >= this.me - 1 && b.y <= this.me + 5) { b.x = 2; b.vx = Math.abs(b.vx); b.vy = ((b.y - this.me - 2) / 2.5) * 1.1 || 0.2; }
    }
    if (b.x < -1) { if (--this.lives) this.reset(); else this.over = true; } else if (!this.bricks.length) this.build();
  }
  break() {
    const x = Math.round(this.b.x), y = Math.round(this.b.y);
    const i = this.bricks.findIndex((q) => x >= q.x && x < q.x + 2 && y >= q.y && y < q.y + 3);
    if (i < 0) return false;
    this.bricks.splice(i, 1); this.score++;
    return true;
  }
  draw(put) {
    for (const q of this.bricks) box(put, q.x, q.y, 2, 3, q.c);
    box(put, 0, Math.round(this.me), 2, 5, 0x40c0ff);
    if (this.b) put(Math.round(this.b.x), Math.round(this.b.y), 0xffffff); else { put(3, Math.round(this.me) + 2, 0xffffff); for (let i = 0; i < this.lives; i++) box(put, 26 + i * 4, 7, 2, 2, 0x40c0ff); }
  }
}

const ALIEN = [["#.#.", ".###", "##.#", ".###", "#.#."], [".#.#", ".###", "##.#", ".###", ".#.#"]];
class Invasori {
  static title = "Space Invaders"; static help = "Gli alieni arrivano da destra. Su e giù muovono la navicella, Azione spara.";
  score = 0; over = false; ms = 85; me = 6; wave = 0; shots = []; bombs = []; t = 0; lives = 3; hurt = 0;
  constructor() { this.build(); }
  build() { this.wave++; this.a = []; for (let c = 0; c < 3; c++) for (let r = 0; r < 2; r++) this.a.push({ x: 42 + c * 7, y: r * 6, c: [0xff4060, 0xffb000, 0x50e060][c] }); this.dy = 1; }
  step(k) {
    this.t++;
    this.me = Math.max(0, Math.min(11, this.me + (k.down ? 1.3 : 0) - (k.up ? 1.3 : 0)));
    if (this.hurt) this.hurt--;
    if ((k.fire || k.tap.includes("fire")) && this.shots.length < 2 && this.t - (this.shot || -9) > 5) { this.shot = this.t; this.shots.push({ x: 4, y: Math.round(this.me) + 2 }); }
    if (this.t % Math.max(2, 7 - this.wave) === 0) {
      if (this.a.some((q) => q.y + this.dy < 0 || q.y + this.dy > 11)) { this.dy = -this.dy; for (const q of this.a) q.x -= 2; } else for (const q of this.a) q.y += this.dy;
    }
    for (const s of this.shots) for (let i = 0; i < 2 && !s.dead; i++) { s.x++; const n = this.a.findIndex((q) => s.x >= q.x && s.x < q.x + 4 && s.y >= q.y && s.y < q.y + 5); if (n >= 0) { this.a.splice(n, 1); this.score++; s.dead = true; } }
    this.shots = this.shots.filter((s) => !s.dead && s.x < W);
    if (this.a.length && rnd(100) < 5 + this.wave) { const q = this.a[rnd(this.a.length)]; this.bombs.push({ x: q.x, y: q.y + 2 }); }
    for (const b of this.bombs) { b.x -= 1; if (b.x <= 3 && b.x >= 0 && b.y >= this.me && b.y < this.me + 5 && !this.hurt) { b.x = -9; this.hurt = 14; if (!--this.lives) this.over = true; } }
    this.bombs = this.bombs.filter((b) => b.x >= 0);
    if (this.a.some((q) => q.x <= 4)) this.over = true;
    if (!this.a.length) this.build();
  }
  draw(put) {
    if (this.hurt % 4 < 2) sprite(put, ["#...", "###.", "####", "###.", "#..."], 0, Math.round(this.me), 0x40c0ff);
    for (const q of this.a) sprite(put, ALIEN[(this.t >> 2) & 1], q.x, q.y, q.c);
    for (const s of this.shots) box(put, s.x - 1, s.y, 2, 1, 0xffffff);
    for (const b of this.bombs) box(put, b.x, b.y, 2, 1, 0xff6020);
    for (let i = 1; i < this.lives; i++) put(63, i * 2 - 2, 0x40c0ff);
  }
}

const DINO = ["...###", "...#.#", "...###", "#.###.", "#####.", ".####."];
class Dino {
  static title = "Dino"; static help = "Salta i cactus con Azione o su. Tieni premuto per saltare più in alto.";
  score = 0; over = false; ms = 80; y = 0; v = 0; t = 0; x = 0; rocks = [{ x: 70, h: 4, w: 2 }];
  step(k) {
    this.t++;
    const jump = k.fire || k.up || k.tap.includes("fire") || k.tap.includes("up");
    if (this.y === 0 && jump) this.v = 2.1;
    if (this.y > 0 || this.v > 0) { this.y += this.v; this.v -= this.v > 0 && (k.fire || k.up) ? 0.38 : 0.55; if (this.y <= 0) { this.y = 0; this.v = 0; } }
    const speed = Math.min(3, 1.5 + this.score * 0.04);
    this.x += speed;
    for (const r of this.rocks) { r.x -= speed; if (!r.done && r.x < 2) { r.done = true; this.score++; } }
    this.rocks = this.rocks.filter((r) => r.x > -4);
    const far = this.rocks.at(-1)?.x ?? 0;
    if (far < 64 - speed * 15) this.rocks.push({ x: 64 + rnd(22), h: 3 + rnd(3), w: 1 + rnd(3) });
    for (const r of this.rocks) if (r.x < 9 && r.x + r.w > 5 && this.y < r.h - 0.5) this.over = true;
  }
  draw(put) {
    for (let x = 0; x < W; x++) put(x, 15, (x + Math.floor(this.x)) % 9 < 7 ? 0x806040 : 0x403020);
    const top = 7 - Math.round(this.y);
    sprite(put, DINO, 4, top, 0x60e060);
    const run = this.y === 0 && this.t & 1;
    put(run ? 5 : 6, top + 6, 0x60e060); put(run ? 8 : 7, top + 6, 0x60e060); put(5, top + 7, run ? 0x60e060 : 0); put(7, top + 7, run ? 0 : 0x60e060);
    for (const r of this.rocks) box(put, Math.round(r.x), 15 - r.h, r.w, r.h, 0x20a050);
    const s = String(this.score); digits(put, s, 64 - s.length * 6, 0, 0x707880);
  }
}

export const GAMES = { snake: Snake, tetris: Tetris, pong: Pong, breakout: Muro, invasori: Invasori, dino: Dino };
