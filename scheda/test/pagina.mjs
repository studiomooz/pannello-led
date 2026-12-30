// Prova la pagina della scheda e quella di installazione in Chromium, con una scheda finta.
// Uso: node scheda/test/pagina.mjs [cartella schermate]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = new URL("..", import.meta.url), shots = process.argv[2];
const html = readFileSync(new URL("programma/pagina.h", base), "utf8").match(/R"PAGINA\(([\s\S]*)\)PAGINA"/)[1];
// la scheda finta completa i dati mancanti come fa impostazioni.cpp
const fill = (p) => ({ tipo: 0, nome: "Pannello", acceso: true, capovolto: false, luce: 60, durata: 15, mostra: ["orologio"], lancetteData: true, ...p, orologio: { stile: 0, h24: true, accanto: "calendario", colore: "#ffa000", ...p.orologio }, scritta: { testo: "Ciao!", colore: "#ff80a0", velocita: 4, ...p.scritta } });
const board = { set: { luogo: { nome: "", lat: 0, lon: 0 }, viaggio: { data: "", figura: 0, colore: "#ff80a0" }, pannelli: [] }, wifi: { nome: "", collegato: false, indirizzo: "", segnale: 0, configurazione: true }, free: [false, false, false], calls: [] };
const server = createServer(async (q, r) => {
  let text = ""; for await (const c of q) text += c;
  const path = q.url.split("?")[0], json = (d, code = 200) => { r.writeHead(code, { "content-type": "application/json" }); r.end(JSON.stringify(d)); };
  if (path === "/") { r.setHeader("content-type", "text/html; charset=utf-8"); return r.end(html); }
  if (path.startsWith("/installa/")) { const f = path.slice(1) + (path.endsWith("/") ? "index.html" : ""); try { const b = readFileSync(new URL(f, base)); r.setHeader("content-type", f.endsWith("js") ? "text/javascript" : f.endsWith("html") ? "text/html" : "application/json"); return r.end(b); } catch { r.statusCode = 404; return r.end(); } }
  const post = q.method === "POST"; if (post) { board.calls.push([path, text && JSON.parse(text)]); if (q.headers["x-pannello"] !== "1") return json({ errore: "no" }, 403); }
  if (path === "/api/stato") return json({ ora: "09:41:07", wifi: board.wifi, meteo: { pronto: !!board.set.luogo.nome, gradi: 7, minuti: 3 }, pannelli: board.set.pannelli.map((_, i) => ({ stato: board.free[i] ? "libero per l'app" : "collegato", libero: board.free[i] })) });
  if (path === "/api/impostazioni") { if (post) { board.set = JSON.parse(text); board.set.pannelli = board.set.pannelli.map(fill); } return json(board.set); }
  if (path === "/api/reti") return json({ reti: [{ nome: "Casa <b>", segnale: -40 }] });
  if (path === "/api/wifi") { json({ ok: true }); setTimeout(() => { board.wifi = { nome: "Casa <b>", collegato: true, indirizzo: "192.168.1.50", segnale: -52, configurazione: true }; }, 300); return; }
  if (path === "/api/cerca") return json({ trovati: [{ indirizzo: "aa:bb:cc:dd:ee:01", nome: "LED_BLE_1", tipo: 0, segnale: -40 }, { indirizzo: "aa:bb:cc:dd:ee:02", nome: "LED_BLE_2", tipo: 0, segnale: -55 }] });
  if (path === "/api/libera") { const d = JSON.parse(text); board.free[d.pannello] = d.libero; return json({ ok: true }); }
  if (path === "/api/riconosci") return json({ ok: true });
  if (path === "/api/schermo") return r.end(Buffer.from(Array.from({ length: 3072 }, (_, i) => (i % 9 === 0 ? 255 : 0))));
  r.statusCode = 404; r.end("{}");
}).listen(0);
await new Promise((r) => server.once("listening", r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 390, height: 844 } }), errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("dialog", (d) => d.accept());
await page.route("https://geocoding-api.open-meteo.com/**", (r) => r.fulfill({ json: { results: [{ name: "Roma", latitude: 41.8933, longitude: 12.4829 }] } }));
const shot = (n) => shots && page.screenshot({ path: `${shots}/scheda-${n}.png`, fullPage: true });
const saved = async (ok) => { for (let i = 0; i < 40; i++) { if (ok(board.set)) return; await page.waitForTimeout(100); } throw new Error("non salvato: " + ok); };
try {
  await page.goto(url); await page.waitForSelector("#wifi:visible"); assert.equal(await page.isVisible("#panel"), false);
  await page.click("#scan"); await page.waitForFunction(() => document.querySelectorAll("#nets option").length === 2); await page.selectOption("#nets", "Casa <b>"); await page.fill("#pass", "segreta"); await shot("wifi");
  await page.click("#wf .main"); await page.waitForFunction(() => /Fatto.*192\.168\.1\.50/.test(document.getElementById("wifitext").textContent), null, { timeout: 9000 });
  assert.deepEqual(board.calls.find((c) => c[0] === "/api/wifi")[1], { nome: "Casa <b>", password: "segreta" }); board.wifi.configurazione = false;
  await page.reload(); await page.click("text=Cerca pannelli"); await page.waitForSelector("#panel:visible"); assert.equal(board.set.pannelli.length, 2);
  await page.selectOption("#side", "meteo"); await page.fill("#city", "Roma"); await page.click("#cf button"); await saved((s) => s.luogo.nome === "Roma" && s.luogo.lat === 41.89 && s.pannelli[0].orologio.accanto === "meteo");
  await page.selectOption("#style", "3"); await saved((s) => s.pannelli[0].orologio.stile === 3 && s.pannelli[0].orologio.colore === "#00ffc0");
  await page.fill("#hour", "#ff00c0"); await saved((s) => s.pannelli[0].orologio.colore === "#ff00c0");
  await page.fill("#name", "Salotto"); await page.fill("#light", "35"); await saved((s) => s.pannelli[0].nome === "Salotto" && s.pannelli[0].luce === 35);
  await page.click(".tabs button:nth-child(2)"); assert.equal(await page.inputValue("#name"), "Pannello 2");
  await page.check("#show [value=viaggio]"); await page.uncheck("#show [value=orologio]"); await page.check("#show [value=scritta]"); await page.selectOption("#secs", "10"); await page.fill("#text", "Ti amo ♥"); await page.fill("#tdate", "2027-02-14");
  await saved((s) => s.pannelli[1].mostra.join() === "viaggio,scritta" && s.pannelli[1].durata === 10 && s.pannelli[1].scritta.testo === "Ti amo ♥" && s.viaggio.data === "2027-02-14" && s.pannelli[0].mostra.join() === "orologio");
  await page.uncheck("#show [value=viaggio]"); await page.click("#show [value=scritta]"); assert.ok(await page.isChecked("#show [value=scritta]"), "resta almeno un contenuto"); await page.check("#show [value=viaggio]");
  await page.click("#free"); await page.waitForFunction(() => document.getElementById("free").textContent === "Riprendi il pannello"); assert.ok(board.free[1]); await page.click("#free"); await page.waitForFunction(() => document.getElementById("free").textContent === "Libera per l'app"); await page.click("#who");
  await page.waitForTimeout(4200); await shot("pannello");
  await page.click("#copy"); await saved((s) => s.pannelli[0].mostra.join() === "viaggio,scritta" && s.pannelli[0].nome === "Salotto" && s.pannelli[0].indirizzo.endsWith("01"));
  for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 800 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "troppo largo a " + w); }
  await page.click("#drop"); await saved((s) => s.pannelli.length === 1);
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(url + "installa/"); await page.waitForFunction(() => customElements.get("esp-web-install-button")); await page.waitForTimeout(300); await shot("installa");
  const m = JSON.parse(readFileSync(new URL("installa/manifest.json", base))); assert.equal(m.builds.length, 3);
  for (const b of m.builds) for (const p of b.parts) { const d = readFileSync(new URL("installa/" + p.path, base)); if (!/partitions|boot_app0/.test(p.path)) { assert.equal(d[0], 0xe9, p.path); assert.equal(d.readUInt16LE(12), { ESP32: 0, "ESP32-S3": 9, "ESP32-C3": 5 }[b.chipFamily], p.path); } }
  assert.deepEqual(errors, []); console.log("Tutto a posto");
} finally { await browser.close(); server.close(); }
