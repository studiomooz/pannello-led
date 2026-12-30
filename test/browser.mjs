// Prova completa in Chromium con un pannello simulato che controlla ogni messaggio ricevuto.
// Uso: node test/browser.mjs [cartella per le schermate]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("..", import.meta.url).pathname;
const shots = process.argv[2];
const types = { html: "text/html", js: "text/javascript", css: "text/css", png: "image/png", webmanifest: "application/json" };
const server = createServer(async (q, r) => {
  const f = q.url === "/" ? "index.html" : q.url.slice(1);
  try { const b = await readFile(root + f); r.setHeader("content-type", types[f.split(".").pop()]); r.end(b); } catch { r.statusCode = 404; r.end(); }
}).listen(0);
await new Promise((r) => server.once("listening", r));

const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("dialog", (d) => d.accept());
await page.addInitScript(() => {
  const S = "000000fa-0000-1000-8000-00805f9b34fb";
  const fake = (window.fake = { cmds: [], files: [], drop: 0, connects: 0, viaResponse: 0 });
  let buf = [], file = null, silent = false;
  const notify = new EventTarget();
  notify.startNotifications = async () => {};
  const reply = (...d) => setTimeout(() => { notify.value = new DataView(Uint8Array.from(d).buffer); notify.dispatchEvent(new Event("characteristicvaluechanged")); }, 5);
  const receive = (v) => {
    const part = new Uint8Array(v.buffer ?? v);
    if (part.length > 182) throw new Error("pacchetto troppo grande");
    if (fake.drop > 0 && part.length === 180) { fake.drop--; return; }
    buf.push(...part);
    const need = buf[0] | (buf[1] << 8);
    if (buf.length < need) return;
    const m = buf.splice(0, need);
    if ((m[2] === 2 || m[2] === 3) && m[3] === 0) {
      const u32 = (i) => (m[i] | (m[i + 1] << 8) | (m[i + 2] << 16) | (m[i + 3] << 24)) >>> 0;
      if (m[4] === 0) file = { type: m[2], total: u32(5), crc: u32(9), slot: m[14], data: [] };
      file.data.push(...m.slice(15));
      const done = file.data.length === file.total;
      if (done) { file.at = Date.now(); fake.files.push(file); }
      reply(5, 0, m[2], 0, done ? 3 : 1);
    } else {
      fake.cmds.push(m);
      if (m[2] === 1 && m[3] === 0x80) reply(11, 0, 1, 0x80, 0x83, 6, 50, 0, 0, 1, 0);
      else reply(5, 0, m[2], m[3], 1);
    }
  };
  const write = { writeValueWithoutResponse: async (v) => receive(v), writeValueWithResponse: async (v) => { fake.viaResponse++; receive(v); } };
  const device = new EventTarget();
  fake.device = device;
  device.name = "LED_BLE_12345678";
  device.gatt = {
    connected: false,
    async connect() { this.connected = true; fake.connects++; buf = []; return { getPrimaryService: async (s) => { if (s !== S) throw new Error("no"); return { getCharacteristic: async (c) => (c.includes("fa02") ? write : notify) }; } }; },
    disconnect() { this.connected = false; device.dispatchEvent(new Event("gattserverdisconnected")); },
  };
  Object.defineProperty(navigator, "bluetooth", { value: { requestDevice: async (o) => { if (!o.optionalServices.includes(S)) throw new Error("servizio"); return device; } } });
});
await page.context().grantPermissions(["geolocation"]); await page.context().setGeolocation({ latitude: 45.69812, longitude: 9.6773 });
await page.route("https://api.open-meteo.com/**", (r) => { assert.ok(r.request().url().includes("latitude=45.7&longitude=9.68")); r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { current: { temperature_2m: -3.2, weather_code: 73, is_day: 0 }, daily: { weather_code: [73, 2], temperature_2m_max: [4.4, 11], temperature_2m_min: [-5, -10.2] } } }); });
await page.route("https://geocoding-api.open-meteo.com/**", (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { results: [{ latitude: 45.7, longitude: 9.68, name: "Bergamo" }] } }));
await page.goto(`http://localhost:${server.address().port}/`);
const shot = async (n) => { if (shots) await page.screenshot({ path: `${shots}/${n}.png` }); };
const tab = (n) => page.click(`[data-tab=${n}]`);
const files = () => page.evaluate(async () => { const { crc32 } = await import("/js/protocol.js"); return window.fake.files.map((f) => ({ ...f, ok: crc32(Uint8Array.from(f.data)) === f.crc, data: f.data.length, head: f.data.slice(0, 4) })); });
const idle = () => page.waitForFunction(() => !document.getElementById("send").disabled, null, { timeout: 30000 });
const send = async () => { await page.click("#send"); await idle(); const f = await files(); assert.ok(f.at(-1).ok, "CRC"); return f.at(-1); };

await page.fill("[name=text]", "Perché no? È bello 😀"); await page.waitForTimeout(700); await shot("testo");
let f = await send(); assert.equal(f.type, 3); assert.equal(f.slot, 0); await page.click("#keep");
await page.check("[name=effect][value=fisso]", { force: true }); await page.fill("[name=text]", "Prova"); await page.fill("[name=text2]", "su due righe"); await page.waitForTimeout(150); await shot("due-righe");
f = await send(); assert.equal(f.type, 2); await page.click("#keep");
await tab("disegno");
const box = await page.locator("#editor").boundingBox();
await page.mouse.move(box.x + 30, box.y + 20); await page.mouse.down(); await page.mouse.move(box.x + 200, box.y + 60, { steps: 5 }); await page.mouse.up();
await page.click("#fdup"); await shot("disegno");
await page.check("#live"); await page.waitForFunction((n) => window.fake.files.length > n, (await files()).length);
f = await send(); assert.equal(f.type, 3);
await tab("immagine");
await page.setInputFiles("#file", { name: "foto.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#06c"/><circle cx="200" cy="150" r="70" fill="#fc0"/></svg>') });
await page.waitForSelector("#imf:not([hidden])"); await shot("immagine"); assert.equal((await send()).type, 2);
await tab("animazioni"); await page.waitForTimeout(200); await shot("animazioni");
for (const n of await page.locator("#anims button").all()) { await n.click(); assert.equal((await send()).type, 3); }
// pacchetti persi: deve ricominciare da solo con le scritture confermate
await page.evaluate(() => { window.fake.drop = 1; });
await page.click("#again"); await send(); assert.ok(await page.evaluate(() => window.fake.viaResponse > 0));
await tab("orologio"); await page.waitForTimeout(3200); await shot("orologio");
let o0 = (await files()).length; await page.click("#send"); await page.waitForTimeout(700); assert.equal(await page.textContent("#send"), "Ferma"); assert.ok((await files()).length > o0, "calendario");
await page.check("[name=style][value='3']", { force: true }); await page.check("[name=side][value=niente]", { force: true }); await page.waitForTimeout(100); await shot("orologio-interno");
assert.equal(await page.textContent("#send"), "Mostra l'orologio"); await page.click("#send"); await idle();
assert.deepEqual(await page.evaluate(() => window.fake.cmds.at(-1).slice(0, 7)), [11, 0, 6, 1, 3, 1, 0]);
const last = () => page.evaluate(() => window.fake.files.length);
await page.evaluate(() => scrollTo(0, 0)); await page.check("[name=ora][value=lancette]", { force: true }); await shot("lancette-ferme");
let d = await last(); await page.click("#send"); await page.waitForTimeout(2600); await shot("lancette"); assert.ok((await last()) - d >= 2, "lancette");
await page.evaluate(() => window.fake.device.gatt.disconnect()); await page.waitForTimeout(2300); assert.ok(await page.evaluate(() => window.fake.device.gatt.connected), "si ricollega");
await page.click("#send"); assert.equal(await page.textContent("#send"), "Mostra l'orologio"); await page.waitForTimeout(200);
d = await last(); await page.waitForTimeout(1300); assert.equal(await last(), d, "lancette ferme");
await page.check("[name=ora][value=timer]", { force: true }); await page.fill("#tmin", "0"); await page.fill("#tsec", "2"); await shot("timer");
let n = await last(); await page.click("#send"); await page.waitForTimeout(3200); await shot("timer-fine");
assert.equal(await page.textContent("#info"), "Tempo scaduto"); assert.equal(await page.textContent("#send"), "Ferma"); assert.ok((await last()) - n >= 4); await page.click("#send");
await page.check("[name=ora][value=cronometro]", { force: true }); n = await last(); await page.click("#send"); await page.waitForTimeout(1500); await page.click("#lap"); await page.waitForTimeout(700); await page.click("#lap"); await page.waitForTimeout(300); await page.click("#lap"); await page.fill("[name=lap2]", "#ff0000"); await page.waitForTimeout(300); await shot("cronometro");
assert.match(await page.locator("#laps li").nth(1).textContent(), /^00:00\.[789] \(totale 00:02\.\d\)$/);
await page.click("#send"); await page.waitForTimeout(200); let c0 = await last(); await page.fill("[name=lap3]", "#00ffff"); await page.waitForTimeout(200); assert.ok((await last()) > c0, "colore da fermo");
assert.ok((await last()) - n > 8); assert.equal(await page.locator("#laps li").count(), 3);
await tab("meteo"); await page.click("#locate"); await page.waitForFunction(() => document.getElementById("wtext").textContent.includes("La tua posizione: -3°, neve"));
await page.waitForTimeout(100); await shot("meteo"); assert.equal((await send()).type, 3);
await tab("orologio"); await page.check("[name=ora][value=orologio]", { force: true }); await page.check("[name=style][value='0']", { force: true }); await page.evaluate(() => scrollTo(0, 0)); await page.check("[name=side][value=meteo]", { force: true });
assert.match(await page.textContent("#sideneed"), /neve, -3°/); await page.waitForTimeout(100); await shot("orologio-meteo");
await tab("viaggio"); await page.click("#send"); assert.match(await page.textContent("#toast"), /data di partenza/);
await page.fill("#tripf [name=date]", await page.evaluate(() => { const d = new Date(Date.now() + 45 * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }));
assert.equal(await page.textContent("#triptext"), "Mancano 45 giorni"); await page.waitForTimeout(300); await shot("viaggio"); assert.equal((await send()).type, 3);
await tab("orologio"); await page.check("[name=side][value=viaggio]", { force: true }); await page.waitForTimeout(100); await shot("orologio-viaggio");
{ const a = (await files()).length; await page.click("#send"); await page.waitForTimeout(1500); assert.ok((await files()).length > a); await page.click("#send"); }
await tab("meteo");
await page.fill("[name=city]", "Bergamo"); await page.click("#cityf button"); await page.waitForFunction(() => document.getElementById("wtext").textContent.includes("Bergamo")); await page.uncheck("#wpages");
await tab("giochi");
for (const g of ["snake", "tetris", "pong", "breakout", "invasori", "dino"]) {
  await page.check(`[name=game][value=${g}]`, { force: true }); n = await last(); await page.click("#send");
  for (let i = 0; i < 8; i++) { await page.keyboard.press(["ArrowUp", "Space", "ArrowDown"][i % 3], { delay: 90 }); await page.waitForTimeout(100); }
  await shot("gioco-" + g); assert.ok((await last()) - n > 5, g);
}
await page.evaluate(() => scrollTo(0, 0)); await page.check("[name=game][value=snake]", { force: true }); n = await last(); const rec = await page.evaluate(() => localStorage.record);
await page.click("#demo"); await page.waitForTimeout(2500); await page.evaluate(() => scrollTo(0, 0)); await shot("demo"); assert.match(await page.textContent("#info"), /^Demo: Snake/); assert.equal(await page.textContent("#send"), "Ferma"); assert.ok((await last()) - n > 8, "demo sul pannello");
await page.evaluate(() => { window.realNow = Date.now; const n = Date.now; Date.now = () => n() + 50000; }); await page.waitForFunction(() => /Demo: Tetris/.test(document.getElementById("info").textContent), null, { timeout: 5000 }); await page.evaluate(() => { Date.now = window.realNow; });
assert.equal(await page.evaluate(() => localStorage.record), rec, "la demo non tocca i record");
await page.keyboard.press("ArrowUp"); await page.waitForTimeout(400); assert.equal(await page.textContent("#send"), "Pausa"); assert.match(await page.textContent("#info"), /^Punti 0/);
await page.click("#demo"); await page.waitForTimeout(400); await page.click("#send"); assert.equal(await page.textContent("#send"), "Gioca");
await page.dispatchEvent("[data-key=up]", "pointerdown", { pointerId: 1 }).catch(() => {});
errors.splice(0, errors.length, ...errors.filter((e) => !e.includes("setPointerCapture")));
assert.ok((await files()).every((x) => x.ok), "CRC di tutti i file");
await tab("musica"); await page.click("#send"); await page.waitForTimeout(900); await shot("musica");
assert.ok(await page.evaluate(() => window.fake.cmds.filter((c) => c[2] === 1 && c[3] === 2).length > 3)); await page.click("#send");
await tab("salvati"); await shot("salvati");
for (const c of await page.locator("#saved input").all()) await c.check();
await page.click("#rotate"); await idle();
assert.deepEqual((await files()).slice(-2).map((x) => x.slot), [1, 2]);
assert.deepEqual(await page.evaluate(() => window.fake.cmds.at(-1)), [8, 0, 8, 128, 2, 0, 1, 2]);
await tab("pannello"); await page.click("#off"); await page.waitForTimeout(100); await shot("pannello");
assert.deepEqual(await page.evaluate(() => window.fake.cmds.at(-1)), [5, 0, 7, 1, 0]);
await page.evaluate(() => scrollTo(0, 0)); assert.ok(await page.isVisible("#bye")); await page.setViewportSize({ width: 320, height: 800 }); await shot("scollega-320"); await page.setViewportSize({ width: 390, height: 844 });
await tab("orologio"); await page.check("[name=ora][value=lancette]", { force: true }); await page.click("#send"); await page.waitForTimeout(1200); await shot("scollega");
{ const c = await page.evaluate(() => window.fake.connects); await page.click("#bye"); assert.equal(await page.isVisible("#bye"), false); await page.waitForTimeout(2500); assert.equal(await page.evaluate(() => window.fake.connects), c, "resta scollegato"); }
await tab("animazioni"); await page.evaluate(() => { window.fake.drop = 1; }); await page.click("#connect"); await page.waitForSelector("#bye:not([hidden])");
{ const c = await page.evaluate(() => window.fake.connects); await page.click("#send"); await page.waitForTimeout(300); await page.click("#bye"); await idle(); await page.waitForTimeout(1000); assert.equal(await page.evaluate(() => window.fake.connects), c, "invio interrotto senza riprovare"); }
// orologio autonomo: l'ultimo blocco deve arrivare all'istante per cui è stata calcolata la GIF
await tab("orologio"); await page.check("[name=ora][value=orologio]", { force: true }); await page.check("[name=side][value=calendario]", { force: true }); await page.click("#solosend");
await page.waitForFunction(() => /Caricato alle|Non caricato/.test(document.getElementById("solotext").textContent), null, { timeout: 40000 });
assert.match(await page.textContent("#solotext"), /^Caricato alle/); await page.locator("#solotext").scrollIntoViewIfNeeded(); await shot("autonomo");
{ const r = await page.evaluate(async () => { const { decodeGif } = await import("/js/codec.js"); const f = window.fake.files.at(-1), g = decodeGif(Uint8Array.from(f.data)); return { left: g.delays[0], n: g.frames.length, end: 60000 - (f.at % 60000) }; });
  assert.ok(r.n >= 60); const off = Math.abs(r.left - r.end); assert.ok(Math.min(off, 60000 - off) < 4000, JSON.stringify(r)); }
await page.evaluate(() => scrollTo(0, 0)); await page.check("[name=side][value=niente]", { force: true }); await page.check("[name=style][value='0']", { force: true }); await page.fill("#hourcolor", "#ff00c0"); await page.selectOption("#solohours", "24"); await page.waitForTimeout(100);
await page.evaluate(() => scrollTo(0, 0)); await shot("colore"); await page.click("#solosend"); await page.waitForFunction(() => /Dopo 24 ore ricomincia/.test(document.getElementById("solotext").textContent), null, { timeout: 60000 });
assert.ok(await page.evaluate(async () => { const { decodeGif } = await import("/js/codec.js"); const f = decodeGif(Uint8Array.from(window.fake.files.at(-1).data)).frames[0]; for (let i = 0; i < f.length; i += 4) if (f[i] === 255 && f[i + 1] === 0 && f[i + 2] === 192) return true; }), "colore scelto");
await page.check("[name=style][value='2']", { force: true }); assert.equal(await page.isVisible("#solo"), false); await page.evaluate(() => scrollTo(0, 0)); await page.fill("#hourcolor", "#00ff00"); assert.ok(await page.isVisible("#solo")); await page.click("#hourreset"); assert.equal(await page.isVisible("#solo"), false);
// il colore scelto deve arrivare al pannello senza premere di nuovo Mostra
const lit = async (c) => { for (let i = 0; i < 25; i++) { await page.waitForTimeout(200); if (await page.evaluate(async (c) => { const f = window.fake.files.at(-1); if (f?.type !== 2) return false; const b = await createImageBitmap(new Blob([Uint8Array.from(f.data)])), g = new OffscreenCanvas(64, 16).getContext("2d"); g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, 64, 16).data; for (let i = 0; i < d.length; i += 4) if (d[i] === c[0] && d[i + 1] === c[1] && d[i + 2] === c[2]) return true; return false; }, c)) return; } throw new Error("il colore " + c + " non è arrivato al pannello"); };
const clocks = () => page.evaluate(() => window.fake.cmds.filter((c) => c[2] === 6 && c[3] === 1).length);
await page.evaluate(() => { window.fake.files.length = 0; }); await page.click("#send"); await idle(); let k = await clocks();
await page.fill("#hourcolor", "#ff00c0"); await lit([255, 0, 192]); await page.click("#hourreset"); await page.waitForTimeout(2600); assert.equal(await clocks(), k + 1, "torna quello interno");
await page.click("#hourtints [title=Verde]"); await lit([32, 255, 64]); await page.evaluate(() => scrollTo(0, 0)); await shot("tinte"); await page.check("[name=side][value=calendario]", { force: true }); await page.click("#hourtints [title=Rosso]"); await lit([255, 32, 32]);
await page.click("#hourreset"); await page.check("[name=side][value=niente]", { force: true }); await page.waitForTimeout(2600); assert.equal(await clocks(), k + 2);
await page.check("[name=style][value='0']", { force: true }); await page.waitForTimeout(500); await page.click("#hourtints [title=Blu]"); await lit([48, 80, 255]);
await page.selectOption("#solohours", "1"); await page.click("#solosend"); await page.waitForFunction(() => /Caricato alle/.test(document.getElementById("solotext").textContent), null, { timeout: 40000 }); await page.click("#hourtints [title=Rosa]"); assert.match(await page.textContent("#solotext"), /premi di nuovo Carica/);
// combinazioni: orologio e viaggio si alternano sul pannello scorrendo
await tab("combina"); await page.check("#xf [name=orologio]"); await page.check("#xf [name=viaggio]"); await page.selectOption("#xf [name=secs]", "5"); assert.equal(await page.textContent("#xneed"), ""); await page.waitForTimeout(200); await page.evaluate(() => scrollTo(0, 0)); await shot("combina");
await page.evaluate(() => { document.querySelector("#tripf [name=text]").value = ""; window.seen = []; new MutationObserver(() => { const t = document.getElementById("info").textContent; if (t !== window.seen.at(-1)?.[0]) window.seen.push([t, Date.now(), window.fake.files.length]); }).observe(document.getElementById("info"), { childList: true }); });
await page.click("#send"); await page.waitForFunction(() => document.getElementById("info").textContent === "Viaggio", null, { timeout: 9000 }); await page.waitForTimeout(450); await shot("combina-scorre"); assert.equal(await page.textContent("#send"), "Ferma");
await page.waitForFunction(() => window.seen.length > 3, null, { timeout: 20000 });
{ const seen = await page.evaluate(() => window.seen.slice(-4).map((x) => x)); assert.deepEqual(seen.slice(1, 4).map((x) => x[0]), ["Viaggio", "Orologio", "Viaggio"].slice(0, 3)); assert.ok(seen[2][1] - seen[1][1] > 5000 && seen[2][1] - seen[1][1] < 7000, "durata " + JSON.stringify(seen)); assert.ok(seen[2][2] - seen[1][2] > 15, "scorrimento sul pannello"); }
await page.uncheck("#xf [name=viaggio]"); assert.match(await page.textContent("#xneed"), /almeno due/); await page.click("#send"); assert.equal(await page.textContent("#send"), "Avvia"); n = await last(); await page.waitForTimeout(1500); assert.ok((await last()) - n <= 1, "ferma davvero");
await page.uncheck("#xf [name=orologio]"); await page.click("#send"); assert.equal(await page.textContent("#send"), "Avvia"); await page.evaluate(() => scrollTo(0, 0));
for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 800 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "scorrimento laterale a " + w); }
await tab("testo"); await shot("computer");
assert.deepEqual(errors, []);
await browser.close(); server.close();
console.log("Tutto a posto");
