import test from "node:test";
import assert from "node:assert/strict";
import { GAMES } from "../js/games.js";
import { weatherAnimation, kind } from "../js/weather.js";
import { daysTo, tripText } from "../js/trip.js";
import { pick, holdFor, slide } from "../js/mix.js";
import { soloClock } from "../js/solo.js";
import { encodeGif, decodeGif } from "../js/codec.js";

test("ogni gioco regge migliaia di mosse a caso e finisce", () => {
  const all = ["up", "down", "left", "right", "fire"];
  for (const [name, G] of Object.entries(GAMES)) {
    let ended = 0, best = 0;
    for (let round = 0; round < 40; round++) {
      const g = new G();
      for (let i = 0; i < 6000 && !g.over; i++) {
        const k = { tap: [] };
        for (const a of all) if (Math.random() < 0.15) { k[a] = true; k.tap.push(a); }
        g.step(k);
        g.draw((x, y, c) => assert.ok(Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(c), name));
      }
      if (g.over) ended++;
      best = Math.max(best, g.score);
    }
    console.log(name, "finite", ended, "record casuale", best);
    assert.ok(ended > 0, name + " non finisce mai");
    if (name !== "tetris") assert.ok(best > 0, name + " non dà punti"); // a caso il Tetris può non chiudere righe: i punti li verificano la prova qui sotto e bots.test.js
  }
});

test("dino: ogni ostacolo si può saltare", () => {
  let best = 0;
  for (let r = 0; r < 10; r++) {
    const g = new GAMES.dino();
    for (let i = 0; i < 4000 && !g.over; i++) {
      const next = g.rocks.find((q) => q.x + q.w > 5), speed = Math.min(3, 1.5 + g.score * 0.04);
      const up = !!next && (next.x - 8 < speed * 3.6 || g.y > 0);
      g.step({ fire: up, tap: [] });
    }
    best = Math.max(best, g.score);
  }
  console.log("dino automatico", best);
  assert.ok(best > 30);
});

test("tetris: una fila piena sparisce", () => {
  const g = new GAMES.tetris();
  g.grid[0] = [1, 1, 1, 1, 0, 0, 1, 1]; g.p = [[0, 0], [1, 0], [0, 1], [1, 1]]; g.x = 1; g.y = 4;
  for (let i = 0; i < 40 && !g.score; i++) g.step({ tap: [] });
  assert.equal(g.score, 1);
  assert.deepEqual(g.grid[0].map(Boolean), [false, false, false, false, true, true, false, false]);
});

test("meteo", () => {
  assert.deepEqual([0, 2, 3, 45, 61, 75, 80, 86, 95].map(kind), ["sole", "variabile", "nuvole", "nebbia", "pioggia", "neve", "pioggia", "neve", "temporale"]);
  for (const code of [0, 2, 3, 45, 61, 75, 95]) for (const temp of [-12, 0, 8, 35]) {
    const day = { code, max: 35, min: -10 };
    const a = weatherAnimation({ temp, code, night: true, today: day, tomorrow: day }, true);
    assert.ok(encodeGif(a.frames, a.delays, 64, 16).length < 26000);
  }
});

test("viaggio: giorni contati giusti anche col cambio dell'ora", () => {
  const now = new Date(2027, 2, 20, 23, 59);
  assert.equal(daysTo("2027-03-21", now), 1);
  assert.equal(daysTo("2027-04-20", now), 31);
  assert.equal(daysTo("2027-03-20", now), 0);
  assert.equal(daysTo("2027-03-19", now), -1);
  assert.equal(daysTo("", now), null);
  assert.deepEqual([null, 0, 1, 2].map(tripText), ["Scegli la data di partenza", "Si parte oggi!", "Manca 1 giorno", "Mancano 2 giorni"]);
});

test("orologio autonomo: ogni minuto al momento giusto e durata esatta", () => {
  const start = new Date(2026, 11, 30, 23, 30, 42, 500).getTime(), seen = [];
  const { frames, delays } = soloClock((d) => { seen.push(d.getHours() * 60 + d.getMinutes()); return new Uint32Array(1024).fill(d.getMinutes()); }, start, 1);
  assert.equal(delays.reduce((a, b) => a + b), 3600000);
  assert.equal(delays[0], 17500);
  let at = start;
  seen.forEach((m, i) => { const mid = new Date(at + delays[i] / 2); assert.equal(m, mid.getHours() * 60 + mid.getMinutes()); at += delays[i]; });
  assert.deepEqual(decodeGif(encodeGif(frames, delays, 64, 16)).delays, delays);
});

test("combinazioni: scorrimento, durata e fotogramma giusto", () => {
  const a = new Uint32Array(1024).map((_, i) => 1000 + i), b = new Uint32Array(1024).map((_, i) => 5000 + i);
  for (const way of ["lato", "alto"]) { assert.deepEqual(slide(a, b, 0, way), a); assert.deepEqual(slide(a, b, 1, way), b); }
  const side = slide(a, b, 0.25, "lato"); assert.equal(side[0], a[16]); assert.equal(side[48], b[0]);
  const top = slide(a, b, 0.25, "alto"); assert.equal(top[0], b[12 * 64]); assert.equal(top[4 * 64], a[0]);
  const anim = { frames: ["x", "y"], delays: [300, 700] };
  assert.deepEqual(pick(anim, 1299), { frame: "x", next: 1 }); assert.deepEqual(pick(anim, 300), { frame: "y", next: 700 });
  assert.equal(holdFor(anim, 5400), 5000); assert.equal(holdFor(anim, 100), 1000); assert.equal(holdFor(undefined, 5000), 5000);
});
