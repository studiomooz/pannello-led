// Combinazioni: più contenuti che si alternano, con il passaggio che scorre.
import { W, H } from "./protocol.js";

export const lengthOf = (a) => a.delays.reduce((x, y) => x + y, 0);

/** Fotogramma di un'animazione all'istante t (ms), e quanto manca al successivo. */
export function pick(a, t) {
  let left = t % lengthOf(a);
  for (let i = 0; i < a.frames.length; i++) { if (left < a.delays[i]) return { frame: a.frames[i], next: a.delays[i] - left }; left -= a.delays[i]; }
  return { frame: a.frames.at(-1), next: 50 };
}

/** Quanto tenere un contenuto: circa ms, ma un'animazione finisce sempre il suo giro. */
export const holdFor = (a, ms) => (a ? lengthOf(a) * Math.max(1, Math.round(ms / lengthOf(a))) : ms);

/** Da a verso b, p da 0 a 1. way: "lato" (entra da destra) o "alto" (scende dall'alto). */
export function slide(a, b, p, way) {
  const f = new Uint32Array(W * H), dx = way === "lato" ? Math.round(p * W) : 0, dy = way === "alto" ? Math.round(p * H) : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = x + dx, sy = y - dy;
    f[y * W + x] = sx >= W ? b[y * W + sx - W] : sy < 0 ? b[(sy + H) * W + x] : a[sy * W + sx];
  }
  return f;
}
