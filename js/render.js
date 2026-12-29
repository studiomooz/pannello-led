// Dal testo e dalle immagini ai fotogrammi del pannello.
import { W, H } from "./protocol.js";
import { glyph } from "./font.js";

export const hexToInt = (h) => parseInt(h.slice(1), 16);
export const intToHex = (c) => "#" + c.toString(16).padStart(6, "0");
export const rgb = (r, g, b) => (r << 16) | (g << 8) | b;
export function hsv(h, s = 1, v = 1) {
  const f = (n) => { const k = (n + (((h % 1) + 1) % 1) * 6) % 6; return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  return rgb(f(5), f(3), f(1));
}
export const mix = (a, b, t) => [16, 8, 0].reduce((o, s) => o | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s), 0);
export const blank = (c = 0) => new Uint32Array(W * H).fill(c);
/** Fotogramma disegnato da una funzione che riceve put(x, y, colore); fuori dal pannello non disegna. */
export function canvasFrame(draw) { const f = blank(); draw((x, y, c) => { if (x >= 0 && x < W && y >= 0 && y < H) f[y * W + x] = c; }); return f; }

const FACES = {
  grassetto: (s) => `800 ${s}px "Arial", "Helvetica Neue", sans-serif`,
  stretto: (s) => `700 ${s}px "Arial Narrow", "Avenir Next Condensed", "Roboto Condensed", Impact, sans-serif`,
  graziato: (s) => `700 ${s}px Georgia, "Times New Roman", serif`,
};
const INK = -1; // pixel da colorare con il colore scelto; -2 = vuoto; altrimenti colore proprio (emoji)

const graphemes = (t) => (typeof Intl !== "undefined" && Intl.Segmenter ? [...new Intl.Segmenter("it").segment(t)].map((s) => s.segment) : [...t]);

let scratch;
function drawn(text, font, height, emoji) {
  scratch ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const c = scratch;
  c.canvas.width = 8; c.font = font;
  const w = Math.max(1, Math.ceil(c.measureText(text).width) + (emoji ? 0 : 1));
  c.canvas.width = w; c.canvas.height = height;
  c.font = font; c.fillStyle = "#fff"; c.textBaseline = "alphabetic";
  const m = c.measureText(emoji ? text : "Hg");
  const [up, down] = [m.actualBoundingBoxAscent, m.actualBoundingBoxDescent];
  c.fillText(text, 0, Math.round((height - up - down) / 2 + up));
  const d = c.getImageData(0, 0, w, height).data;
  const px = new Int32Array(w * height).fill(-2);
  for (let i = 0; i < px.length; i++) if (d[i * 4 + 3] > (emoji ? 90 : 120)) px[i] = emoji ? rgb(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) : INK;
  return { w, px };
}

/** Una riga di testo come striscia alta 16 punti. y0/height = zona verticale occupata. */
function strip(text, font, y0, height) {
  const big = font === "grande";
  const pixel = font === "pixel" || big;
  const k = big ? 2 : 1;
  const parts = [];
  let run = "";
  const flush = () => { if (run) parts.push({ ...drawn(run, FACES[font](height === H ? 16 : height + 2), height, false), y: y0, h: height, gap: 1 }); run = ""; };
  for (const ch of graphemes(text)) {
    const g = pixel ? glyph(ch) : null;
    if (g) parts.push({ w: g.w * k, dots: g.px, k, y: y0 + Math.ceil((height - 7 * k) / 2), gap: k });
    else if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(ch)) {
      flush();
      const s = height === H ? 14 : height;
      parts.push({ ...drawn(ch, `${Math.round(s * 0.86)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`, s, true), y: y0 + ((height - s) >> 1), h: s, gap: 1 });
    } else if (pixel) parts.push({ ...drawn(ch, FACES.grassetto(big ? 16 : 9), height, false), y: y0, h: height, gap: 1 });
    else run += ch;
  }
  flush();
  const w = Math.max(1, parts.reduce((n, p) => n + p.w + p.gap, 0) - (parts.at(-1)?.gap || 0));
  const px = new Int32Array(w * H).fill(-2);
  const put = (x, y, v) => { if (x >= 0 && x < w && y >= 0 && y < H) px[y * w + x] = v; };
  let x = 0;
  for (const p of parts) {
    if (p.dots) for (const [dx, dy] of p.dots) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) put(x + dx * k + a, p.y + dy * k + b, INK);
    else for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) if (p.px[j * p.w + i] !== -2) put(x + i, p.y + j, p.px[j * p.w + i]);
    x += p.w + p.gap;
  }
  return { w, px };
}

export const SPEEDS = [[1, 100], [1, 70], [1, 50], [2, 60], [3, 60]]; // [punti per fotogramma, millisecondi]

/** s: {text, text2, font, effect, speed 1-5, color, color2, paint, bg}. */
export function textAnimation(s) {
  const two = !!s.text2?.trim();
  const lines = two ? [strip(s.text || " ", s.font === "grande" ? "pixel" : s.font, 0, 8), strip(s.text2, s.font === "grande" ? "pixel" : s.font, 8, 8)] : [strip(s.text || " ", s.font, 0, H)];
  const w = Math.max(...lines.map((l) => l.w));
  const bg = hexToInt(s.bg), c1 = hexToInt(s.color), c2 = hexToInt(s.color2);
  const paint = (x, y, t) => (s.paint === "arcobaleno" ? hsv(Math.round(((x + y) / 48 - t) * 32) / 32) : s.paint === "sfumato" ? mix(c1, c2, y / (H - 1)) : c1);
  const compose = (offset, t = 0, visible = true) => {
    const f = blank(bg);
    if (visible) for (const l of lines) {
      // in posizione fissa ogni riga è centrata per conto suo
      const o = offset === null ? Math.floor((W - l.w) / 2) : offset + (s.effect === "scorri" ? 0 : Math.floor((w - l.w) / 2));
      for (let x = Math.max(0, o); x < Math.min(W, o + l.w); x++) for (let y = 0; y < H; y++) {
        const v = l.px[y * l.w + x - o];
        if (v !== -2) f[y * W + x] = v === INK ? paint(x, y, t) : v;
      }
    }
    return f;
  };
  let [step, ms] = SPEEDS[s.speed - 1];
  const out = { frames: [], delays: [], note: "" };
  const push = (f, d) => { out.frames.push(f); out.delays.push(d); };
  if (s.effect === "scorri") {
    const path = w + W;
    while (path / step > 260) step++; // animazioni più lunghe farebbero scattare il pannello
    if (step > SPEEDS[s.speed - 1][0]) out.note = "Testo lungo: scorre un po' più veloce per restare fluido.";
    for (let o = W; o > -w; o -= step) push(compose(o), ms);
  } else if (s.effect === "rimbalza" && w !== W) {
    const [a, b] = [Math.min(0, W - w), Math.max(0, W - w)];
    while ((b - a) / step > 130) step++;
    const pos = [];
    for (let o = b; o > a; o -= step) pos.push(o);
    pos.push(a);
    pos.forEach((o, i) => push(compose(o), i === 0 || i === pos.length - 1 ? 600 : ms));
    pos.slice(1, -1).reverse().forEach((o) => push(compose(o), ms));
  } else if (s.effect === "lampeggia") {
    push(compose(null), 1100 - s.speed * 180);
    push(compose(null, 0, false), 1100 - s.speed * 180);
  } else if (s.paint === "arcobaleno") {
    for (let i = 0; i < 16; i++) push(compose(null, i / 16), 180 - s.speed * 25);
  } else push(compose(null), 1000);
  if (w > W && ["fisso", "lampeggia"].includes(s.effect)) out.note = "Il testo è più largo del pannello: scegli Scorri o Rimbalza.";
  return out;
}

/** Riduce un'immagine a 64x16. o: {fit, zoom, x, y, light, bg}. Media 4x4 punti per ogni LED. */
export function imageFrame(source, sw, sh, o) {
  const k = 4, c = document.createElement("canvas");
  c.width = W * k; c.height = H * k;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = o.bg; g.fillRect(0, 0, c.width, c.height);
  const scale = (o.fit === "riempi" ? Math.max : Math.min)(c.width / sw, c.height / sh) * o.zoom;
  g.imageSmoothingEnabled = scale < k; g.imageSmoothingQuality = "high";
  const [w, h] = [sw * scale, sh * scale];
  g.drawImage(source, (c.width - w) * o.x, (c.height - h) * o.y, w, h);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const f = blank();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = [0, 0, 0];
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) for (let n = 0; n < 3; n++) s[n] += d[((y * k + j) * c.width + x * k + i) * 4 + n];
    const [r, gr, b] = s.map((v) => Math.min(255, Math.round((v / (k * k)) * o.light)));
    f[y * W + x] = rgb(r, gr, b);
  }
  return f;
}
