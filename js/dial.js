// Orologio con le lancette: quadrante di 15x15 LED, più ora e data accanto se richieste.
import { digits } from "./games.js";

const DAYS = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];
const two = (n) => String(n).padStart(2, "0");

export function drawDial(put, d, { text = true, seconds = true } = {}) {
  const cx = text ? 7 : 31, cy = 7;
  const at = (turn, r) => [Math.round(cx + Math.sin(turn * 2 * Math.PI) * r), Math.round(cy - Math.cos(turn * 2 * Math.PI) * r)];
  const hand = (turn, len, c) => { for (let r = 0; r <= len; r += 0.5) put(...at(turn, r), c); };
  for (let i = 0; i < 12; i++) put(...at(i / 12, 7), i % 3 ? 0x305078 : 0x70b0ff);
  hand(d.getMinutes() / 60, 5.5, 0xffffff);
  hand(((d.getHours() % 12) + d.getMinutes() / 60) / 12, 3.5, 0xffa000);
  put(cx, cy, 0xffa000);
  if (seconds) put(...at(d.getSeconds() / 60, 7), 0xff2020); // i secondi corrono sul bordo
  if (!text) return;
  digits(put, two(d.getHours()) + ":" + two(d.getMinutes()), 27, 0, 0xffa000);
  digits(put, DAYS[d.getDay()] + " " + d.getDate(), 21, 9, 0x70b0ff);
}
