// PNG e GIF. Un fotogramma è un Uint32Array di W*H colori 0xRRGGBB.
import { crc32 } from "./protocol.js";

const MAX_COLORS = 128;

// ---------------------------------------------------------------- PNG (immagini ferme)
export async function encodePng(px, w, h) {
  const raw = new Uint8Array(h * (1 + w * 3));
  for (let y = 0, p = 0; y < h; y++) {
    p++; // filtro 0
    for (let x = 0; x < w; x++) {
      const c = px[y * w + x];
      raw[p++] = c >> 16; raw[p++] = c >> 8; raw[p++] = c;
    }
  }
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, w); v.setUint32(4, h);
  ihdr[8] = 8; ihdr[9] = 2;
  return concat([[0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10], chunk("IHDR", ihdr), chunk("IDAT", await zlib(raw)), chunk("IEND", [])]);
}

function chunk(type, data) {
  const b = new Uint8Array(12 + data.length);
  const v = new DataView(b.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i);
  b.set(data, 8);
  v.setUint32(8 + data.length, crc32(b, 4, 8 + data.length));
  return b;
}

async function zlib(raw) {
  if (typeof CompressionStream !== "undefined") {
    const s = new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  let a = 1, b = 0; // browser vecchi: blocco non compresso
  for (const x of raw) { a = (a + x) % 65521; b = (b + a) % 65521; }
  const n = raw.length;
  return concat([[0x78, 1, 1, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255], raw, [b >> 8, b & 255, a >> 8, a & 255]]);
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// ---------------------------------------------------------------- riduzione dei colori (median cut)
export function quantize(frames, max = MAX_COLORS) {
  const count = new Map();
  for (const f of frames) for (const c of f) count.set(c, (count.get(c) || 0) + 1);
  if (count.size <= max) {
    const palette = [...count.keys()];
    return { palette, index: new Map(palette.map((c, i) => [c, i])) };
  }
  const chan = (c, k) => (c >> (16 - 8 * k)) & 255;
  const box = (cols) => {
    let axis = 0, range = -1;
    for (let k = 0; k < 3; k++) {
      let lo = 255, hi = 0;
      for (const c of cols) { const v = chan(c, k); if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo > range) { range = hi - lo; axis = k; }
    }
    return { cols, axis, range };
  };
  const boxes = [box([...count.keys()])];
  while (boxes.length < max) {
    let bi = 0;
    boxes.forEach((b, i) => { if (b.range > boxes[bi].range) bi = i; });
    const { cols, axis, range } = boxes[bi];
    if (range <= 0) break;
    cols.sort((a, b) => chan(a, axis) - chan(b, axis));
    const half = cols.reduce((n, c) => n + count.get(c), 0) / 2;
    let cut = 0, sum = 0;
    while (cut < cols.length - 1 && (sum < half || cut === 0)) sum += count.get(cols[cut++]);
    boxes.splice(bi, 1, box(cols.slice(0, cut)), box(cols.slice(cut)));
  }
  const index = new Map();
  const palette = boxes.map(({ cols }, i) => {
    const s = [0, 0, 0];
    let n = 0;
    for (const c of cols) {
      const q = count.get(c);
      n += q;
      for (let k = 0; k < 3; k++) s[k] += chan(c, k) * q;
      index.set(c, i);
    }
    return (Math.round(s[0] / n) << 16) | (Math.round(s[1] / n) << 8) | Math.round(s[2] / n);
  });
  return { palette, index };
}

// ---------------------------------------------------------------- GIF
/** Fotogrammi sempre interi e una sola tavolozza globale: con quelli parziali il pannello lascia scie o si blocca. */
export function encodeGif(frames, delays, w, h) {
  const { palette, index } = quantize(frames);
  let bits = 2;
  while (1 << bits < palette.length) bits++;
  const o = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, w & 255, w >> 8, h & 255, h >> 8, 0x80 | (bits - 1), 0, 0];
  for (let i = 0; i < 1 << bits; i++) {
    const c = palette[i] || 0;
    o.push(c >> 16, (c >> 8) & 255, c & 255);
  }
  o.push(0x21, 0xff, 11, ...[..."NETSCAPE2.0"].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  frames.forEach((f, n) => {
    const cs = Math.max(2, Math.round(delays[n] / 10));
    o.push(0x21, 0xf9, 4, 4, cs & 255, cs >> 8, 0, 0, 0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0, bits);
    const data = lzw(Array.from(f, (c) => index.get(c)), bits);
    for (let i = 0; i < data.length; i += 255) {
      const part = data.slice(i, i + 255);
      o.push(part.length, ...part);
    }
    o.push(0);
  });
  o.push(0x3b);
  return Uint8Array.from(o);
}

function lzw(px, bits) {
  const clear = 1 << bits;
  const out = [];
  let acc = 0, held = 0, dict = new Map(), next = clear + 2, size = bits + 1;
  const emit = (code) => {
    acc |= code << held;
    held += size;
    while (held >= 8) { out.push(acc & 255); acc >>>= 8; held -= 8; }
  };
  emit(clear);
  let prefix = px[0];
  for (let i = 1; i < px.length; i++) {
    const key = (prefix << 8) | px[i];
    const known = dict.get(key);
    if (known !== undefined) { prefix = known; continue; }
    emit(prefix);
    if (next < 4096) {
      if (next === 1 << size) size++;
      dict.set(key, next++);
    } else {
      emit(clear);
      dict = new Map(); next = clear + 2; size = bits + 1;
    }
    prefix = px[i];
  }
  emit(prefix);
  if (next === 1 << size && size < 12) size++;
  emit(clear + 1);
  if (held) out.push(acc & 255);
  return out;
}

/** Il pannello rovina l'animazione se riceve due volte lo stesso identico file: 4 byte casuali dopo la fine lo evitano. */
export function uniqueTail(gif) {
  return concat([gif, crypto.getRandomValues(new Uint8Array(4))]);
}

/** Legge una GIF qualsiasi. Restituisce i fotogrammi completi in RGBA (trasparente = alfa 0). */
export function decodeGif(b, maxFrames = 200) {
  if (String.fromCharCode(...b.slice(0, 4)) !== "GIF8") throw new Error("Il file non è una GIF");
  const u16 = (i) => b[i] | (b[i + 1] << 8);
  const w = u16(6), h = u16(8);
  let p = 13;
  const table = (n) => { const t = b.subarray(p, p + n * 3); p += n * 3; return t; };
  const global = b[10] & 0x80 ? table(2 << (b[10] & 7)) : null;
  const blocks = () => {
    const parts = [];
    while (b[p]) { parts.push(b.subarray(p + 1, p + 1 + b[p])); p += b[p] + 1; }
    p++;
    return concat(parts);
  };
  let canvas = new Uint8ClampedArray(w * h * 4);
  const frames = [], delays = [];
  let gce = { dispose: 0, delay: 100, clear: -1 };
  while (p < b.length && b[p] !== 0x3b && frames.length < maxFrames) {
    if (b[p] === 0x21) {
      const label = b[p + 1];
      p += 2;
      const d = blocks();
      if (label === 0xf9) {
        const cs = d[1] | (d[2] << 8);
        gce = { dispose: (d[0] >> 2) & 7, delay: cs <= 1 ? 100 : cs * 10, clear: d[0] & 1 ? d[3] : -1 };
      }
    } else if (b[p] === 0x2c) {
      const [x0, y0, fw, fh, flags] = [u16(p + 1), u16(p + 3), u16(p + 5), u16(p + 7), b[p + 9]];
      p += 10;
      const colors = flags & 0x80 ? table(2 << (flags & 7)) : global;
      const min = b[p++];
      const idx = unlzw(blocks(), min, fw * fh);
      const before = gce.dispose === 3 ? canvas.slice() : null;
      const rows = [];
      if (flags & 0x40) for (const [s, d] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = s; y < fh; y += d) rows.push(y);
      for (let r = 0; r < fh; r++) {
        const y = y0 + (rows.length ? rows[r] : r);
        if (y >= h) continue;
        for (let x = 0; x < fw && x0 + x < w; x++) {
          const i = idx[r * fw + x];
          if (i === gce.clear || !colors) continue;
          canvas.set([colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2], 255], (y * w + x0 + x) * 4);
        }
      }
      frames.push(canvas.slice());
      delays.push(gce.delay);
      if (before) canvas = before;
      else if (gce.dispose === 2) for (let y = y0; y < Math.min(h, y0 + fh); y++) canvas.fill(0, (y * w + x0) * 4, (y * w + Math.min(w, x0 + fw)) * 4);
      gce = { dispose: 0, delay: 100, clear: -1 };
    } else break;
  }
  if (!frames.length) throw new Error("La GIF non contiene immagini leggibili");
  return { w, h, frames, delays };
}

function unlzw(data, min, total) {
  const out = new Uint8Array(total);
  const clear = 1 << min;
  const prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
  for (let i = 0; i < clear; i++) suffix[i] = i;
  let size = min + 1, next = clear + 2, old = -1, first = 0, acc = 0, held = 0, n = 0;
  for (const byte of data) {
    acc |= byte << held;
    held += 8;
    while (held >= size) {
      let code = acc & ((1 << size) - 1);
      acc >>>= size;
      held -= size;
      if (code === clear) { size = min + 1; next = clear + 2; old = -1; continue; }
      if (code === clear + 1 || n >= total) return out;
      const now = code;
      let s = 0;
      if (old >= 0 && code >= next) { stack[s++] = first; code = old; }
      while (code >= clear) { stack[s++] = suffix[code]; code = prefix[code]; }
      first = code;
      stack[s++] = first;
      while (s && n < total) out[n++] = stack[--s];
      if (old >= 0 && next < 4096) {
        prefix[next] = old;
        suffix[next++] = first;
        if (next === 1 << size && size < 12) size++;
      }
      old = now;
    }
  }
  return out;
}
