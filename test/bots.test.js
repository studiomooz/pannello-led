import test from "node:test";
import assert from "node:assert/strict";
import { GAMES } from "../js/games.js";
import { BOTS } from "../js/bots.js";

test("la demo gioca bene a tutti i giochi", () => {
  const wanted = { snake: 20, tetris: 10, pong: 10, breakout: 15, invasori: 12, dino: 25 };
  for (const [name, G] of Object.entries(GAMES)) {
    const scores = [], secs = [];
    for (let r = 0; r < 15; r++) {
      const g = new G();
      let ms = 0;
      while (!g.over && ms < 240000) { g.step(BOTS[name](g)); ms += g.ms; }
      scores.push(g.score); secs.push(Math.round(ms / 1000));
    }
    scores.sort((a, b) => a - b);
    console.log(name, "punti", scores.join(" "), "| secondi", secs.join(" "));
    assert.ok(scores[7] >= wanted[name], name + " " + scores[7]);
  }
});
