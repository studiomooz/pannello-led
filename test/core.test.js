import test from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import * as P from "../js/protocol.js";
import { encodeGif, decodeGif, encodePng, quantize } from "../js/codec.js";
import { glyph } from "../js/font.js";
import { ANIMATIONS } from "../js/animations.js";

const px = (rgba) => Uint32Array.from({ length: rgba.length / 4 }, (_, i) => (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2]);

test("crc32", () => assert.equal(P.crc32(new TextEncoder().encode("123456789")), 0xcbf43926));

test("comandi", () => {
  const d = new Date(2027, 3, 25, 11, 27, 4); // domenica
  assert.deepEqual([...P.hello(d)], [8, 0, 1, 128, 11, 27, 4, 0]);
  assert.deepEqual([...P.clock(4, true, false, d)], [11, 0, 6, 1, 4, 1, 0, 27, 4, 25, 7]);
  assert.deepEqual([...P.brightness(250)], [5, 0, 4, 128, 100]);
  assert.deepEqual([...P.playSlots([1, 2])], [8, 0, 8, 128, 2, 0, 1, 2]);
  assert.equal(P.rhythm(1, []).length, 16);
  for (const m of [P.power(1), P.flip(1), P.rhythm(0, [1]), P.playSlots([1, 2, 3])]) assert.equal(m[0], m.length);
});

test("file diviso in finestre", () => {
  const file = new Uint8Array(30000).map((_, i) => i);
  file[0] = 0x47;
  const m = P.fileMessages(file, 3);
  assert.deepEqual(m.map((x) => x.length - 15), [12288, 12288, 5424]);
  assert.deepEqual(m.map((x) => [x[2], x[4], x[13], x[14]]), [[3, 0, 2, 3], [3, 2, 2, 3], [3, 2, 2, 3]]);
  assert.equal(new DataView(m[2].buffer).getUint32(9, true), P.crc32(file));
});

test("GIF: andata e ritorno, anche con dizionario pieno", () => {
  for (const colors of [2, 5, 128]) {
    const frames = Array.from({ length: 4 }, () => Uint32Array.from({ length: 200 * 100 }, () => Math.floor(Math.random() * colors) * 0x010203));
    const g = decodeGif(encodeGif(frames, [50, 100, 150, 200], 200, 100));
    assert.deepEqual(g.delays, [50, 100, 150, 200]);
    g.frames.forEach((f, i) => assert.deepEqual(px(f), frames[i]));
  }
});

test("riduzione colori", () => {
  const f = Uint32Array.from({ length: 1024 }, (_, i) => i * 16000);
  const { palette, index } = quantize([f]);
  assert.equal(palette.length, 128);
  assert.ok(f.every((c) => palette[index.get(c)] !== undefined));
});

test("PNG", async () => {
  const f = Uint32Array.from({ length: 1024 }, (_, i) => i * 999);
  const b = Buffer.from(await encodePng(f, 64, 16));
  const len = b.readUInt32BE(33);
  const raw = inflateSync(b.subarray(41, 41 + len));
  assert.equal(raw.length, 16 * 193);
  assert.equal(raw.readUIntBE(1 + 5 * 3, 3), 5 * 999);
});

test("font: lettere, cifre, accenti", () => {
  for (const c of "ABCXYZabcxyz0189 .,:!?'/àèéìòùÀÈÉÌÒÙ€°") {
    const g = glyph(c);
    assert.ok(g, c);
    assert.ok(g.px.every(([x, y]) => x >= 0 && x < 5 && y >= -2 && y < 7), c);
  }
  assert.equal(glyph("字"), null);
});

test("animazioni entro i limiti del pannello", () => {
  for (const [name, fn] of Object.entries(ANIMATIONS)) {
    const a = fn();
    const size = encodeGif(a.frames, a.delays, 64, 16).length;
    console.log(name, a.frames.length, size);
    assert.ok(size < 40000, name + " " + size);
  }
});
