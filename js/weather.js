// Meteo da Open-Meteo (gratuito, senza chiave). La posizione serve solo a questa richiesta.
import { blank } from "./render.js";
import { W, H } from "./protocol.js";
import { digits } from "./games.js";

const NAMES = { sole: "Sereno", variabile: "Poco nuvoloso", nuvole: "Nuvoloso", nebbia: "Nebbia", pioggia: "Pioggia", neve: "Neve", temporale: "Temporale" };
export const kind = (c) => (c <= 1 ? "sole" : c === 2 ? "variabile" : c === 3 ? "nuvole" : c === 45 || c === 48 ? "nebbia" : c >= 95 ? "temporale" : (c >= 71 && c <= 77) || c === 85 || c === 86 ? "neve" : "pioggia");
export const describe = (c) => NAMES[kind(c)];

async function json(url) {
  let r;
  try { r = await fetch(url); } catch { throw new Error("Il servizio meteo non risponde: controlla Internet"); }
  if (!r.ok) throw new Error("Il servizio meteo ha dato errore " + r.status);
  return r.json();
}
export async function findCity(name) {
  const d = await json("https://geocoding-api.open-meteo.com/v1/search?count=1&language=it&name=" + encodeURIComponent(name));
  const c = d.results?.[0];
  if (!c) throw new Error(`Non trovo "${name}"`);
  return { lat: c.latitude, lon: c.longitude, name: c.name };
}
/** Coordinate arrotondate a circa un chilometro: per il meteo basta. */
export const here = () => new Promise((ok, no) => {
  if (!navigator.geolocation) return no(new Error("Posizione non disponibile: scrivi la città"));
  navigator.geolocation.getCurrentPosition((p) => ok({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2), name: "La tua posizione" }),
    () => no(new Error("Non riesco a leggere la posizione: consentila oppure scrivi la città")), { timeout: 15000, maximumAge: 600000 });
});
export async function forecast({ lat, lon }) {
  const d = await json(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=2`);
  const day = (i) => ({ code: d.daily.weather_code[i], max: Math.round(d.daily.temperature_2m_max[i]), min: Math.round(d.daily.temperature_2m_min[i]) });
  return { temp: Math.round(d.current.temperature_2m), code: d.current.weather_code, night: !d.current.is_day, today: day(0), tomorrow: day(1) };
}

const CLOUD = ["....###.....", "..######....", ".########.#.", "############", "############", ".##########."];
export function icon(put, k, night, t) {
  const disc = (cx, cy, r, c) => { for (let y = 0; y < H; y++) for (let x = 0; x < 16; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) put(x, y, c); };
  const sky = (cx, cy, r) => {
    if (night) { disc(cx, cy, r + 0.5, 0xf0e8b0); disc(cx + r * 0.7, cy - r * 0.5, r, 0); return; }
    disc(cx, cy, r, 0xffc000);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832 + (t % 2) * 0.39, d = r + 2; put(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), 0xff9000); }
  };
  const cloud = (x, y, c) => CLOUD.forEach((r, j) => [...r].forEach((v, i) => { if (v === "#") put(x + i, y + j, c); }));
  if (k === "sole") return sky(7.5, 7.5, 4);
  if (k === "variabile") { sky(10, 5, 3); return cloud(1, 8, 0xc8d0dc); }
  if (k === "nuvole") { cloud(4, 2, 0x687080); return cloud(1, 7, 0xc8d0dc); }
  if (k === "nebbia") { for (let y = 3; y < 14; y += 3) for (let x = 1; x < 14; x++) put(x + ((y + t) % 2), y, 0x8890a0); return; }
  cloud(2, 1, k === "temporale" ? 0x707888 : 0xa8b0c0);
  if (k === "neve") for (const [x, o] of [[4, 0], [8, 3], [12, 1], [6, 5]]) put(x, 8 + ((t + o) % 8), 0xffffff);
  else for (const [x, o] of [[3, 0], [6, 4], [9, 2], [12, 6]]) for (let i = 0; i < 2; i++) put(x, 8 + ((t + o + i) % 8), 0x3090ff);
  if (k === "temporale" && t % 8 < 3) for (const [x, y] of [[8, 7], [7, 8], [6, 9], [7, 9], [8, 9], [7, 10], [6, 11], [5, 12]]) put(x, y, 0xffe020);
}
export const heat = (t) => (t <= 0 ? 0x70c0ff : t < 12 ? 0x60e0d0 : t < 20 ? 0x90f060 : t < 28 ? 0xffc030 : 0xff6030);

/** Animazione: temperatura attuale e, se richieste, le pagine di oggi e domani con massima e minima. */
export function weatherAnimation(w, pages) {
  const frames = [], delays = [];
  const page = (n, draw) => { for (let t = 0; t < n; t++) { const f = blank(); draw((x, y, c) => { if (x >= 0 && x < W && y >= 0 && y < H) f[y * W + x] = c; }, t); frames.push(f); delays.push(200); } };
  page(16, (put, t) => {
    icon(put, kind(w.code), w.night, t);
    const text = String(w.temp), c = heat(w.temp), width = [...text].reduce((n, ch) => n + (ch === "-" ? 10 : 12), 0) + 6;
    const x0 = 17 + Math.max(0, Math.floor((47 - width) / 2));
    digits((x, y, v) => { for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) put(x0 + x * 2 + a, 1 + y * 2 + b, v); }, text, 0, 0, c);
    digits((x, y, v) => put(x, y, v), "°", x0 + width - 5, 1, c);
  });
  if (pages) for (const [name, d] of [["Oggi", w.today], ["Domani", w.tomorrow]]) page(16, (put, t) => {
    icon(put, kind(d.code), false, t);
    digits(put, name, 19, 0, 0xffffff);
    digits(put, d.min, 19, 9, 0x60b0ff);
    digits(put, d.max + "°", 42, 9, 0xff8040);
  });
  return { frames, delays };
}
