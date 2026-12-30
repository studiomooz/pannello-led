// Giocatori automatici per la demo: guardano lo stato del gioco e restituiscono i tasti da premere.
const press = (...tap) => Object.assign(Object.fromEntries(tap.map((k) => [k, true])), { tap });
const steer = (from, to, slack = 0.8) => (to > from + slack ? ["down"] : to < from - slack ? ["up"] : []);

function snake(g) {
  const W = 32, H = 8, id = (x, y) => ((y + H) % H) * W + ((x + W) % W);
  const moves = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const body = new Set(g.body.slice(0, -1).map(([x, y]) => id(x, y))), [hx, hy] = g.body[0], goal = id(...g.apple);
  // per ogni prima mossa: distanza dalla mela e spazio libero raggiungibile
  let best = null;
  for (const [name, [dx, dy]] of Object.entries(moves)) {
    const start = id(hx + dx, hy + dy);
    if (body.has(start)) continue;
    const seen = new Map([[start, 0]]), todo = [start];
    for (const c of todo) for (const [a, b] of Object.values(moves)) { const n = id((c % W) + a, Math.floor(c / W) + b); if (!body.has(n) && !seen.has(n)) { seen.set(n, seen.get(c) + 1); todo.push(n); } }
    const roomy = seen.size > g.body.length, value = (roomy ? 0 : 10000 - seen.size) + (seen.get(goal) ?? 1000);
    if (!best || value < best.value) best = { name, value };
  }
  return best ? press(best.name) : press();
}

function tetris(g) {
  const turn = (p) => { const m = Math.max(...p.map((q) => q[0])); return p.map(([a, b]) => [b, m - a]); };
  let best = null, p = g.p;
  for (let r = 0; r < 4; r++, p = turn(p)) for (let y = 0; y < 8; y++) {
    let x = Math.min(g.x, 22);
    if (!g.fits(p, x, y)) continue;
    while (g.fits(p, x - 1, y)) x--;
    const grid = g.grid.map((c) => c.slice());
    for (const [a, b] of p) if (x + a < 24) grid[x + a][y + b] = 1;
    const left = grid.filter((c) => !c.every(Boolean)), lines = 24 - left.length;
    const tops = Array.from({ length: 8 }, (_, j) => left.reduce((t, c, i) => (c[j] ? i + 1 : t), 0));
    const holes = tops.reduce((n, t, j) => { for (let i = 0; i < t; i++) if (!left[i][j]) n++; return n; }, 0);
    const bumps = tops.slice(1).reduce((n, t, j) => n + Math.abs(t - tops[j]), 0);
    const value = lines * 0.76 - tops.reduce((a, b) => a + b) * 0.51 - holes * 0.9 - bumps * 0.18 - r * 0.001;
    if (!best || value > best.value) best = { value, r, y };
  }
  if (!best) return press();
  if (best.r) return press("fire");
  return best.y !== g.y ? press(best.y < g.y ? "up" : "down") : { left: true, tap: [] };
}

const wobble = (g) => Math.sin(g.score * 2.3 + 1) * 1.7; // colpisce ogni volta in un punto diverso della racchetta
const pong = (g) => press(...steer(g.me, g.b.vx < 0 ? g.b.y - 1.5 + wobble(g) : 5.5));
const breakout = (g) => (g.b ? press(...steer(g.me, g.b.vx < 0 ? g.b.y - 2 + wobble(g) : g.b.y - 2)) : press("fire"));

function invasori(g) {
  const target = g.a.reduce((m, q) => (!m || q.x < m.x || (q.x === m.x && Math.abs(q.y - g.me) < Math.abs(m.y - g.me)) ? q : m), null);
  const wish = target ? Math.max(0, Math.min(11, target.y + g.dy)) : 5;
  // fra tutte le posizioni sceglie la più vicina al bersaglio in cui nessuna bomba la colpisce, strada compresa
  const hits = (to) => g.bombs.filter((b) => {
    for (let t = Math.max(1, b.x - 3); t <= b.x; t++) { const y = g.me + Math.sign(to - g.me) * Math.min(Math.abs(to - g.me), t * 1.3); if (b.y >= y - 0.7 && b.y < y + 5.7) return true; }
    return false;
  }).length;
  let best = null;
  for (let to = 0; to <= 11; to++) { const value = hits(to) * 100 + Math.abs(to - wish); if (!best || value < best.value) best = { to, value }; }
  return press(...steer(g.me, best.to, 0.65), "fire");
}

function dino(g) {
  const next = g.rocks.find((q) => q.x + q.w > 5), speed = Math.min(3, 1.5 + g.score * 0.04);
  return next && (next.x - 8 < speed * 3.6 || g.y > 0) ? { fire: true, tap: [] } : press();
}

export const BOTS = { snake, tetris, pong, breakout, invasori, dino };
