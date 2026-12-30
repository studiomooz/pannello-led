import * as P from "./protocol.js";
import { Panel, supported } from "./ble.js";
import { encodeGif, encodePng, decodeGif, uniqueTail } from "./codec.js";
import { textAnimation, imageFrame, hexToInt, intToHex, blank, canvasFrame, rgb } from "./render.js";
import { ANIMATIONS } from "./animations.js";
import { BOTS } from "./bots.js";
import { GAMES, digits } from "./games.js";
import { tiny, tinyWidth } from "./font.js";
import { drawClock, calendar, STYLES } from "./clock.js";
import { tripAnimation, tripSide, tripText, daysTo } from "./trip.js";
import { pick, holdFor, slide } from "./mix.js";
import { soloClock } from "./solo.js";
import { drawDial } from "./dial.js";
import { here, findCity, forecast, describe, kind, icon, heat, weatherAnimation } from "./weather.js";

const { W, H } = P;
const $ = (id) => document.getElementById(id);
const panel = new Panel();
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let followTimer, onPanel = ""; // orologio che va avanti da solo sul pannello: "interno", "solo" (caricato da qui) o niente
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// ---------------------------------------------------------------- messaggi
let toastTimer;
function toast(text, bad = false) {
  $("toast").textContent = text;
  $("toast").className = bad ? "bad" : "";
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, bad ? 7000 : 3000);
}
function explain(e) {
  if (e.name === "NotFoundError") return "Nessun pannello scelto.";
  if (e.name === "SecurityError") return "Il browser ha bloccato il Bluetooth: consentilo nelle impostazioni del sito.";
  if (e.name === "NetworkError") return "Collegamento non riuscito. Avvicinati al pannello e chiudi le altre app che lo usano.";
  return e.message || "Qualcosa non ha funzionato.";
}
/** Esegue un'azione sul pannello mostrando l'eventuale errore. */
async function attempt(job, ok) {
  try { await job(); if (ok) toast(ok); return true; } catch (e) { log("errore: " + (e.message || e)); toast(explain(e), true); return false; }
}
const lines = [];
function log(t) {
  lines.push(new Date().toTimeString().slice(0, 8) + " " + t);
  if (lines.length > 400) lines.shift();
  if ($("log").closest("details").open) $("log").textContent = lines.join("\n");
}
$("log").closest("details").addEventListener("toggle", () => { $("log").textContent = lines.join("\n") || "Ancora niente."; });
panel.addEventListener("log", (e) => log(e.detail));

// ---------------------------------------------------------------- anteprima a LED
let shown = { frames: [blank()], delays: [1000], title: "" };
let at = 0, nextAt = 0;
const LED = 12;
const view = $("preview").getContext("2d");
$("preview").width = W * LED; $("preview").height = H * LED;

function paintLeds(ctx, f, k) {
  ctx.fillStyle = "#050506";
  ctx.fillRect(0, 0, W * k, H * k);
  for (let i = 0; i < W * H; i++) {
    ctx.fillStyle = f[i] ? intToHex(f[i]) : "#17181c";
    ctx.beginPath();
    ctx.arc(((i % W) + 0.5) * k, ((i >> 6) + 0.5) * k, k * 0.42, 0, 7);
    ctx.fill();
  }
}
function thumb(c, f) {
  c.width = W; c.height = H;
  const g = c.getContext("2d"), d = g.createImageData(W, H);
  f.forEach((v, i) => d.data.set([v >> 16, (v >> 8) & 255, v & 255, 255], i * 4));
  g.putImageData(d, 0, 0);
}
function tick(now) {
  if (now >= nextAt) {
    paintLeds(view, shown.frames[at], LED);
    nextAt = shown.frames.length > 1 ? now + shown.delays[at] - 8 : Infinity;
    at = (at + 1) % shown.frames.length;
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

function show(content, note = "") {
  shown = content;
  at = 0; nextAt = 0;
  $("info").textContent = note || (content.frames.length > 1 ? `${content.frames.length} fotogrammi` : "");
}

// ---------------------------------------------------------------- schede
let tab = "testo";
const builders = {};
function open(name) {
  if (name !== tab) stopLive();
  tab = name;
  for (const b of document.querySelectorAll("[data-tab]")) {
    const on = b.dataset.tab === name;
    b.setAttribute("aria-selected", on);
    b.tabIndex = on ? 0 : -1;
    $(b.dataset.tab).hidden = !on;
    if (on) b.scrollIntoView({ block: "nearest", inline: "center" });
  }
  $("keep").hidden = ["orologio", "combina", "giochi", "musica", "salvati", "pannello"].includes(name);
  label();
  builders[name]?.();
  store("tab", name);
}
document.querySelector("nav").addEventListener("click", (e) => { if (e.target.dataset.tab) open(e.target.dataset.tab); });
document.querySelector("nav").addEventListener("keydown", (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  const all = [...document.querySelectorAll("[data-tab]")];
  const next = all[(all.findIndex((b) => b.dataset.tab === tab) + step + all.length) % all.length];
  open(next.dataset.tab);
  next.focus();
});

/** Testo del pulsante principale, che cambia con la scheda e con ciò che sta girando. */
function label() {
  $("send").textContent = tab === "giochi" ? (!game ? "Gioca" : game.demo ? "Ferma" : game.g.over ? "Rigioca" : game.paused ? "Riprendi" : "Pausa")
    : tab === "combina" ? (mix ? "Ferma" : "Avvia")
    : tab === "musica" ? (music ? "Ferma" : "Avvia")
    : tab === "orologio" ? (!isWatch() ? (dial ? "Ferma" : "Mostra l'orologio") : watch.rung ? "Ferma" : watch.running ? "Pausa" : watch.passed ? "Riprendi" : "Avvia")
    : "Invia al pannello";
}
/** Ferma ciò che trasmette di continuo: musica, giochi, timer e cronometro. */
function stopLive() { onPanel = ""; clearTimeout(followTimer); stopMusic(); stopGame(); stopDial(); stopMix(); if (watch.running) pauseWatch(); }

// ---------------------------------------------------------------- trasmissione continua
// Manda i fotogrammi al ritmo del pannello: se è occupato resta in attesa solo il più recente.
let pending = null, streaming = false, muted = true;
async function stream(frame) {
  if (muted || !panel.connected) return;
  pending = frame;
  if (streaming) return;
  streaming = true;
  try { while (pending && !muted) { const f = pending; pending = null; await panel.upload(P.fileMessages(await encodePng(f, W, H))); } }
  catch (e) { log("trasmissione: " + e.message); if (!muted) toast(explain(e), true); muted = true; }
  pending = null; streaming = false;
}
/** Prova a collegarsi; senza pannello si continua nella sola anteprima. */
async function goLive() {
  onPanel = "";
  muted = true;
  if (!supported()) return;
  muted = !(await attempt(() => panel.connect()));
}
let lock = null;
const awake = async (on) => { try { if (on) lock ??= await navigator.wakeLock?.request("screen"); else { await lock?.release(); lock = null; } } catch { lock = null; } };
document.addEventListener("visibilitychange", () => { if (document.hidden) lock = null; else if (watch.running || game || dial || mix) awake(true); });

// ---------------------------------------------------------------- invio
const gifOf = (c) => encodeGif(c.frames, c.delays, W, H);
const fileOf = async (c) => (c.frames.length === 1 ? encodePng(c.frames[0], W, H) : uniqueTail(gifOf(c)));
let busy = false;
async function sendContent(content, slot = 0) {
  await panel.connect(); // prima di tutto: il browser lo permette solo subito dopo il clic
  $("progress").value = 0; $("progress").hidden = false;
  try { await panel.upload(P.fileMessages(await fileOf(content), slot), (v) => { $("progress").value = v; }); }
  finally { $("progress").hidden = true; }
}
async function exclusive(job, ok) {
  if (busy) return;
  busy = true; $("send").disabled = $("rotate").disabled = $("solosend").disabled = true;
  stopLive();
  await attempt(job, ok);
  busy = false; $("send").disabled = $("rotate").disabled = $("solosend").disabled = false;
}
$("send").onclick = () => {
  if (tab === "combina") return mix ? stopMix() : startMix();
  if (tab === "musica") return music ? stopMusic() : startMusic();
  if (tab === "giochi" && game?.demo) { stopGame(); return builders.giochi(); }
  if (tab === "giochi") return !game || game.g.over ? startGame() : pauseGame();
  if (tab === "orologio" && !isWatch() && !native()) return dial ? stopDial() : startDial();
  if (tab === "orologio" && isWatch()) return watch.running ? pauseWatch() : startWatch();
  if (tab === "orologio") return exclusive(sendClock, "Orologio impostato");
  if (!shown.title && tab === "viaggio") return toast("Prima scegli la data di partenza", true);
  if (tab === "viaggio") tripSent = today();
  exclusive(() => sendContent(shown), "Sul pannello");
};

// ---------------------------------------------------------------- testo
const tf = $("tf");
const values = (form) => Object.fromEntries(new FormData(form));
function fill(form, data) {
  for (const [k, v] of Object.entries(data)) {
    const el = form.elements[k];
    if (el) el.value = v; // funziona anche con i gruppi di pulsanti
  }
}
builders.testo = () => {
  const s = { ...values(tf) };
  s.speed = +s.speed;
  $("c2").hidden = s.paint !== "sfumato";
  tf.elements.color.closest("label").hidden = s.paint === "arcobaleno";
  tf.elements.speed.closest("label").hidden = s.effect === "fisso" && s.paint !== "arcobaleno";
  store("testo", s);
  const a = textAnimation(s);
  show({ ...a, title: [s.text, s.text2].filter(Boolean).join(" / ") || "Testo", text: s }, a.note);
};
let textTimer;
tf.addEventListener("input", () => { clearTimeout(textTimer); textTimer = setTimeout(() => tab === "testo" && builders.testo(), 60); });

// ---------------------------------------------------------------- disegno
let art = { frames: [blank()], cur: 0 };
let undo = [];
let zoomed = matchMedia("(max-width: 600px)").matches;
const CELL = 14;
const board = $("editor"), bg = board.getContext("2d");
board.width = W * CELL; board.height = H * CELL;
const snapshot = () => { undo.push({ frames: art.frames.map((f) => f.slice()), cur: art.cur }); if (undo.length > 40) undo.shift(); };
function drawBoard() {
  const f = art.frames[art.cur];
  bg.fillStyle = "#2a2d34"; bg.fillRect(0, 0, board.width, board.height);
  for (let i = 0; i < W * H; i++) { bg.fillStyle = f[i] ? intToHex(f[i]) : "#0c0d10"; bg.fillRect((i % W) * CELL + 0.5, (i >> 6) * CELL + 0.5, CELL - 1, CELL - 1); }
  bg.fillStyle = "#59606e"; bg.fillRect(W * CELL / 2 - 0.5, 0, 1, H * CELL); // metà pannello
}
function layoutBoard() {
  board.style.width = zoomed ? "300%" : "100%";
  board.style.marginLeft = zoomed ? -200 * $("scroll").value + "%" : 0;
  $("scrollrow").hidden = !zoomed;
  $("zoom").textContent = zoomed ? "Vedi tutto" : "Ingrandisci";
}
function listFrames() {
  $("frames").replaceChildren(...art.frames.map((f, i) => {
    const b = document.createElement("button"), c = document.createElement("canvas");
    thumb(c, f);
    b.append(c, String(i + 1));
    b.setAttribute("aria-label", "Fotogramma " + (i + 1));
    b.setAttribute("aria-pressed", i === art.cur);
    b.onclick = () => { art.cur = i; builders.disegno(); };
    return b;
  }));
  $("fdel").disabled = art.frames.length < 2;
}
const artContent = () => ({ frames: art.frames.map((f) => f.slice()), delays: art.frames.map(() => +$("fms").value), title: "Disegno" });
builders.disegno = () => {
  $("fmsv").textContent = $("fms").value + " ms";
  $("undo").disabled = !undo.length;
  drawBoard(); listFrames(); layoutBoard();
  show(artContent());
};
function edited() {
  builders.disegno();
  store("disegno", { gif: b64(gifOf(artContent())) });
  live();
}
function cellAt(e) {
  const r = board.getBoundingClientRect();
  return [Math.floor(((e.clientX - r.left) / r.width) * W), Math.floor(((e.clientY - r.top) / r.height) * H)];
}
const tool = () => document.querySelector("[name=tool]:checked").value;
let last = null;
function stroke([x, y]) {
  const f = art.frames[art.cur], c = tool() === "gomma" ? 0 : hexToInt($("ink").value);
  const [x0, y0] = last || [x, y];
  const n = Math.max(Math.abs(x - x0), Math.abs(y - y0), 1);
  for (let i = 0; i <= n; i++) {
    const [a, b] = [Math.round(x0 + ((x - x0) * i) / n), Math.round(y0 + ((y - y0) * i) / n)];
    if (a >= 0 && a < W && b >= 0 && b < H) f[b * W + a] = c;
  }
  last = [x, y];
  drawBoard();
}
function flood(x, y) {
  const f = art.frames[art.cur], c = hexToInt($("ink").value), old = f[y * W + x];
  if (old === c) return;
  const todo = [[x, y]];
  while (todo.length) {
    const [a, b] = todo.pop();
    if (a < 0 || a >= W || b < 0 || b >= H || f[b * W + a] !== old) continue;
    f[b * W + a] = c;
    todo.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
  }
}
board.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  const p = cellAt(e);
  if (p[0] < 0 || p[0] >= W || p[1] < 0 || p[1] >= H) return;
  if (tool() === "preleva") { $("ink").value = intToHex(art.frames[art.cur][p[1] * W + p[0]]); document.querySelector("[name=tool][value=penna]").checked = true; return; }
  snapshot();
  if (tool() === "riempi") { flood(...p); return edited(); }
  board.setPointerCapture(e.pointerId);
  last = null;
  stroke(p);
});
board.addEventListener("pointermove", (e) => { if (last) for (const m of e.getCoalescedEvents?.() || [e]) stroke(cellAt(m)); });
for (const t of ["pointerup", "pointercancel"]) board.addEventListener(t, () => { if (last) { last = null; edited(); } });

$("swatches").append(...["#ffffff", "#ff2020", "#ff8000", "#ffd000", "#40e000", "#00c890", "#00c0ff", "#1040ff", "#9020ff", "#ff30b0", "#7a3c10", "#606060"].map((c) => {
  const b = document.createElement("button");
  b.style.background = c; b.setAttribute("aria-label", "Colore " + c);
  b.onclick = () => { $("ink").value = c; if (["gomma", "preleva"].includes(tool())) document.querySelector("[name=tool][value=penna]").checked = true; };
  return b;
}));
$("undo").onclick = () => { const u = undo.pop(); if (u) { art = u; edited(); } };
$("wipe").onclick = () => { snapshot(); art.frames[art.cur] = blank(); edited(); };
$("zoom").onclick = () => { zoomed = !zoomed; layoutBoard(); };
$("scroll").oninput = layoutBoard;
const insert = (f) => { if (art.frames.length >= 60) return toast("Massimo 60 fotogrammi", true); snapshot(); art.frames.splice(++art.cur, 0, f); edited(); };
$("fdup").onclick = () => insert(art.frames[art.cur].slice());
$("fadd").onclick = () => insert(blank());
$("fdel").onclick = () => { snapshot(); art.frames.splice(art.cur, 1); art.cur = Math.min(art.cur, art.frames.length - 1); edited(); };
$("fms").oninput = () => { $("fmsv").textContent = $("fms").value + " ms"; show(artContent()); };

// In diretta: invia il fotogramma corrente; se il pannello è ancora occupato tiene solo l'ultimo.
let liveBusy = false, liveAgain = false;
async function live() {
  if (!$("live").checked || busy) return;
  if (liveBusy) { liveAgain = true; return; }
  liveBusy = true;
  do {
    liveAgain = false;
    const ok = await attempt(async () => { await panel.connect(); await panel.upload(P.fileMessages(await encodePng(art.frames[art.cur], W, H))); });
    if (!ok) { $("live").checked = false; break; }
  } while (liveAgain);
  liveBusy = false;
}
$("live").onchange = live;

// ---------------------------------------------------------------- immagine
let photo = null;
builders.immagine = () => {
  if (!photo) return show({ frames: [blank()], delays: [1000], title: "" }, "Scegli un'immagine");
  const v = values($("imf"));
  const o = { fit: v.fit, zoom: +v.zoom, x: +v.x, y: +v.y, light: +v.light, bg: v.bg };
  show({ frames: photo.sources.map((s) => imageFrame(s, photo.w, photo.h, o)), delays: photo.delays, title: photo.title });
};
$("imf").addEventListener("input", () => builders.immagine());
$("file").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const title = file.name.replace(/\.[^.]+$/, "") || "Immagine";
    if (bytes[0] === 0x47 && bytes[1] === 0x49) {
      const g = decodeGif(bytes);
      // Il pannello non sta dietro a immagini piene più veloci di circa 10 al secondo: salto fotogrammi.
      const keep = [], delays = [];
      let owed = 0;
      g.frames.forEach((f, i) => { if (owed <= 0) { keep.push(f); delays.push(0); owed = 90; } delays[delays.length - 1] += g.delays[i]; owed -= g.delays[i]; });
      const sources = keep.slice(0, 60).map((f) => { const c = document.createElement("canvas"); c.width = g.w; c.height = g.h; c.getContext("2d").putImageData(new ImageData(f, g.w, g.h), 0, 0); return c; });
      photo = { sources, delays: delays.slice(0, 60), w: g.w, h: g.h, title };
      if (keep.length > 60) toast("GIF lunga: uso i primi 60 fotogrammi");
    } else {
      const img = new Image();
      img.src = URL.createObjectURL(file);
      await img.decode();
      photo = { sources: [img], delays: [1000], w: img.naturalWidth, h: img.naturalHeight, title };
    }
    fill($("imf"), { zoom: 1, x: 0.5, y: 0.5, light: 1 });
    $("imf").hidden = false;
    builders.immagine();
  } catch (err) { log("immagine: " + err.message); toast("Non riesco a leggere questa immagine. Prova con JPG, PNG o GIF.", true); }
};

// ---------------------------------------------------------------- animazioni
let anim = Object.keys(ANIMATIONS)[0];
const made = {};
builders.animazioni = () => {
  if (!$("anims").children.length) $("anims").append(...Object.keys(ANIMATIONS).map((name) => {
    const b = document.createElement("button"), c = document.createElement("canvas");
    made[name] = ANIMATIONS[name]();
    thumb(c, made[name].frames[0]);
    b.append(c, name);
    b.dataset.name = name;
    b.onclick = () => { anim = name; builders.animazioni(); };
    return b;
  }));
  for (const b of $("anims").children) b.setAttribute("aria-pressed", b.dataset.name === anim);
  show({ ...made[anim], title: anim });
};
$("again").onclick = () => { made[anim] = ANIMATIONS[anim](); thumb($("anims").querySelector(`[data-name="${anim}"] canvas`), made[anim].frames[0]); builders.animazioni(); };

// ---------------------------------------------------------------- orologio
function oraMode() { return document.querySelector("[name=ora]:checked").value; }
const isWatch = () => ["timer", "cronometro"].includes(oraMode());
$("styles").innerHTML = STYLES.map(([name], n) => `<label><input type="radio" name="style" value="${n}" ${n ? "" : "checked"}><span><canvas></canvas>${name}</span></label>`).join("");
{
  const old = read("orologio", {});
  fill($("cf"), { style: old.style || "0", side: old.side || (old.date === false ? "niente" : "calendario") });
  $("cf").elements.h24.checked = old.h24 ?? true;
}
const sideKind = () => values($("cf")).side;
/** Che cosa disegnare a destra dell'ora. Finché mancano i dati, l'orologio resta senza riquadro. */
function clockSide(now = new Date()) {
  const kindOf = sideKind(), s = now.getSeconds();
  if (kindOf === "calendario") return (put) => calendar(put, now, 47);
  if (kindOf === "meteo" && weather) return (put) => {
    if (s % 10 < 6) return icon((x, y, c) => put(x + 48, y, c), kind(weather.code), weather.night, s);
    const t = weather.temp + "°", w = [...t].reduce((n, c) => n + (c === "°" || c === "-" ? 5 : 6), -1); // si alterna con la temperatura
    digits(put, t, 47 + Math.max(0, Math.floor((17 - w) / 2)), 4, heat(weather.temp));
  };
  const days = daysTo(values($("tripf")).date, now);
  if (kindOf === "viaggio" && days >= 0 && days !== null) return (put) => tripSide(put, days, s % 2);
  return null;
}
let hourColors = read("coloriora", {}); // colore scelto per ogni stile, se diverso dall'originale
const hourColor = (style) => (hourColors[style] ? hexToInt(hourColors[style]) : STYLES[style][1]);
const clockOptions = (d) => { const v = values($("cf")); return { style: +v.style, h24: !!v.h24, side: clockSide(d), color: hourColor(+v.style) }; };
/** Il pannello conosce da solo gli stili 1-8, ma senza riquadri accanto e solo con i suoi colori: altrimenti disegna la pagina. */
const native = () => oraMode() === "orologio" && +values($("cf")).style > 0 && sideKind() === "niente" && !hourColors[values($("cf")).style];
builders.orologio = () => {
  const mode = oraMode();
  for (const m of ["orologio", "lancette", "timer", "cronometro"]) $("ora-" + m).hidden = m !== mode;
  $("watch").hidden = !isWatch();
  $("solo").hidden = isWatch() || native();
  label();
  if (mode === "lancette") return showDial();
  if (isWatch()) return drawWatch();
  const o = clockOptions();
  document.querySelectorAll("#styles canvas").forEach((c, style) => thumb(c, canvasFrame((put) => drawClock(put, new Date(), { ...o, style, color: hourColor(style) }))));
  $("clockhint").textContent = native()
    ? "Questo orologio è dentro il pannello e va avanti anche a pagina chiusa. L'anteprima è indicativa. Se il pannello resta senza corrente, invialo di nuovo per rimettere l'ora."
    : "Questo orologio lo disegna la pagina: lasciala aperta e vicina al pannello. Se vuoi che vada avanti da solo, usa Continua a telefono spento, in fondo, oppure uno stile con la figura, con il colore originale e Niente accanto all'ora.";
  $("hourcolor").value = intToHex(hourColor(o.style));
  $("hourreset").hidden = !hourColors[o.style];
  sideNeeds();
  showDial();
};
const setHourColor = (c) => { hourColors[values($("cf")).style] = c; store("coloriora", hourColors); };
$("hourcolor").oninput = () => setHourColor($("hourcolor").value);
$("hourcolor").onchange = () => { setHourColor($("hourcolor").value); clockChanged(); }; // alcuni browser avvisano solo alla fine
$("hourreset").onclick = () => { delete hourColors[values($("cf")).style]; store("coloriora", hourColors); clockChanged(); };
$("hourtints").append(...[["Bianco", "#ffffff"], ["Rosso", "#ff2020"], ["Arancione", "#ff8000"], ["Giallo", "#ffe000"], ["Verde", "#20ff40"], ["Azzurro", "#00c8ff"], ["Blu", "#3050ff"], ["Viola", "#a040ff"], ["Rosa", "#ff40a0"]].map(([name, c]) => {
  const b = document.createElement("button");
  b.type = "button"; b.style.background = c; b.title = name; b.setAttribute("aria-label", name);
  b.onclick = () => { setHourColor(c); clockChanged(); };
  return b;
}));
/** Dopo una modifica il pannello segue l'anteprima, se sta già mostrando l'orologio. */
function clockChanged() {
  builders.orologio();
  clearTimeout(followTimer);
  if (onPanel === "solo") {
    $("solotext").textContent = "Hai cambiato l'orologio: premi di nuovo Carica nel pannello per vederlo.";
    return toast("Per vederlo sul pannello premi di nuovo Carica nel pannello, in fondo");
  }
  if (dial && native()) { stopDial(); if (panel.connected) onPanel = "interno"; }
  if (onPanel === "interno" && panel.connected) followTimer = setTimeout(follow, 300);
}
function follow() {
  if (busy) { followTimer = setTimeout(follow, 300); return; }
  if (tab !== "orologio" || oraMode() !== "orologio") return;
  if (dial || onPanel !== "interno" || !panel.connected) return;
  if (native()) return exclusive(sendClock);
  startDial();
  toast("Ora l'orologio lo disegna la pagina. Per farlo andare da solo usa Continua a telefono spento, in fondo");
}
$("cf").addEventListener("input", () => {
  const v = values($("cf"));
  store("orologio", { style: v.style, h24: !!v.h24, side: v.side });
  clockChanged();
});
/** Se per il riquadro scelto manca qualcosa, lo dice e offre il pulsante per rimediare. */
function sideNeeds() {
  const k = sideKind(), box = $("sideneed"), [p, b] = box.children;
  box.hidden = true;
  if (k === "meteo") {
    box.hidden = false;
    p.textContent = weather ? `${place.name}: ${describe(weather.code).toLowerCase()}, ${weather.temp}°` : place ? "Carico le previsioni…" : "Serve il luogo per le previsioni.";
    b.textContent = place ? "Cambia luogo" : "Scegli il luogo";
    b.onclick = () => open("meteo");
    freshWeather();
  } else if (k === "viaggio") {
    const n = daysTo(values($("tripf")).date);
    box.hidden = false;
    p.textContent = tripText(n);
    b.textContent = n === null || n < 0 ? "Scegli la data" : "Cambia viaggio";
    b.onclick = () => open("viaggio");
  }
}
/** Previsioni per l'orologio: le rinnova da sole ogni 15 minuti; se falliscono riprova dopo 2. */
let weatherTry = 0;
async function freshWeather() {
  if (!place || Date.now() - weatherAt < 15 * 60000 || Date.now() - weatherTry < 2 * 60000) return;
  weatherTry = Date.now();
  try { weather = await forecast(place); weatherAt = Date.now(); weatherTry = 0; }
  catch (e) { log("meteo: " + e.message); if (!weather) toast(explain(e), true); }
  if (tab === "orologio" && oraMode() === "orologio") builders.orologio();
  if (tab === "combina") builders.combina();
}
async function sendClock() {
  const o = clockOptions();
  await panel.command(P.hello());
  await panel.command(P.clock(o.style, o.h24, false));
  onPanel = "interno";
}

// Lancette e calendario: il pannello non li ha, quindi li disegna la pagina e li manda quando cambiano.
let dial = null;
const clockFrame = (d, seconds) => canvasFrame((put) => (oraMode() === "orologio" ? drawClock(put, d, clockOptions(d)) : drawDial(put, d, { text: $("dialtext").checked, seconds })));
function showDial() {
  // con la scheda nascosta il browser rallenta: tolgo i secondi, che andrebbero a scatti
  if (oraMode() === "orologio" && sideKind() === "meteo") freshWeather();
  const f = clockFrame(new Date(), $("dialsec").checked && !document.hidden);
  show({ frames: [f], delays: [1000], title: "Orologio" }, native() ? "Anteprima indicativa" : new Date().toTimeString().slice(0, oraMode() === "orologio" ? 5 : 8));
  return f;
}
async function startDial() {
  const me = (dial = { key: "", retry: 0 });
  label();
  await goLive();
  if (dial !== me) return;
  const live = !muted;
  awake(true);
  const loop = () => {
    if (dial !== me) return;
    const f = showDial();
    if (live) {
      muted = false; // un errore passeggero non deve fermare l'orologio
      if (!panel.connected) { me.key = ""; if (Date.now() > me.retry) { me.retry = Date.now() + 15000; panel.connect().catch((e) => log("orologio: " + e.message)); } }
      else if (f.join() !== me.key) { me.key = f.join(); stream(f); }
    }
    me.timer = setTimeout(loop, 1000 - (Date.now() % 1000) + 5);
  };
  loop();
}
function stopDial() { if (!dial) return; clearTimeout(dial.timer); dial = null; awake(false); label(); }
$("dialtext").onchange = $("dialsec").onchange = showDial;

// Orologio caricato in anticipo. Parte quando arriva l'ultimo blocco: lo trattengo fino all'istante previsto.
$("solosend").onclick = () => exclusive(async () => {
  const hours = +$("solohours").value, clockTime = (t) => new Date(t).toTimeString().slice(0, 5);
  await panel.connect();
  $("progress").value = 0; $("progress").hidden = false;
  try {
    for (let turn = 0; ; turn++) {
      const rate = read("velocita", 4); // byte al millisecondo misurati nell'ultimo invio
      const make = (at) => uniqueTail(encodeGif(...Object.values(soloClock((d) => clockFrame(d, false), at, hours)), W, H));
      $("solotext").textContent = "Preparo l'orologio…";
      await new Promise((r) => setTimeout(r, 30));
      const size = make(Date.now()).length;
      const start = Date.now() + size / rate + 4000;
      const messages = P.fileMessages(make(start));
      $("solotext").textContent = `Invio ${Math.round(size / 1024)} KB: tieni aperta la pagina ancora un momento.`;
      const tail = messages.at(-1).length / rate, t0 = Date.now();
      let held = 0;
      await panel.upload(messages, (v) => { $("progress").value = v; }, async (i) => {
        const wait = i === messages.length - 1 ? start - tail - Date.now() : 0;
        if (wait > 0) { held = Math.min(wait, 30000); await new Promise((r) => setTimeout(r, held)); }
      });
      const late = Date.now() - start;
      store("velocita", Math.max(0.3, Math.min(20, size / Math.max(1, Date.now() - t0 - held))));
      log(`orologio autonomo: ${size} byte, scarto ${late} ms`);
      if (Math.abs(late) < 4000) { onPanel = "solo"; const until = start + hours * 3600000;
        // senza data, a fine giro l'ora torna uguale: può ricominciare da capo all'infinito
        const forever = oraMode() === "lancette" ? !$("dialtext").checked && hours >= 12 : sideKind() === "niente" && (hours === 24 || (hours === 12 && !clockOptions().h24));
        if (forever) { $("solotext").textContent = `Caricato alle ${clockTime(start)}. Ora puoi bloccare il telefono. Dopo ${hours} ore ricomincia da solo con l'ora giusta.`; return; }
        $("solotext").textContent = `Caricato alle ${clockTime(start)}. Ora puoi bloccare il telefono. Dura fino alle ${clockTime(until)}${hours === 24 ? " di domani" : ""}, poi va inviato di nuovo.`; return; }
      if (turn) throw new Error("L'invio è stato più lento del previsto e l'ora sarebbe sbagliata: riprova più vicino al pannello");
    }
  } catch (e) { $("solotext").textContent = "Non caricato."; throw e; }
  finally { $("progress").hidden = true; }
}, "Orologio caricato");

// Timer e cronometro: conta l'orologio del dispositivo, quindi restano giusti anche se la pagina rallenta.
const watch = { running: false, passed: 0, since: 0, laps: [], timer: 0, rung: false, last: "" };
const elapsed = () => watch.passed + (watch.running ? Date.now() - watch.since : 0);
const goal = () => ((+$("tmin").value || 0) * 60 + (+$("tsec").value || 0)) * 1000;
const clockText = (ms, tenths) => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), two = (n) => String(n).padStart(2, "0"); return (h ? h + ":" + two(Math.floor(s / 60) % 60) : two(Math.floor(s / 60))) + ":" + two(s % 60) + (tenths && !h ? "." + (Math.floor(ms / 100) % 10) : ""); };
/** Durata di ogni giro: la differenza fra un tocco e il precedente. */
const lapTimes = () => watch.laps.map((t, i) => t - (watch.laps[i - 1] || 0));
/** Al massimo 20 LED: m:ss.d, poi mm:ss, poi h:mm. */
function shortLap(ms) {
  const s = Math.floor(ms / 1000), m = Math.floor(s / 60), two = (n) => String(n).padStart(2, "0");
  return m < 10 ? `${m}:${two(s % 60)}.${Math.floor(ms / 100) % 10}` : m < 60 ? `${m}:${two(s % 60)}` : `${Math.floor(m / 60)}:${two(m % 60)}`;
}
function watchFrame() {
  const count = oraMode() === "timer", ms = count ? Math.max(0, goal() - elapsed()) : elapsed();
  if (count && watch.rung) { const on = Math.floor(Date.now() / 400) % 2; return { key: "fine" + on, text: "Tempo scaduto", frame: textAnimation({ text: "FINE", font: "grande", effect: "fisso", speed: 3, color: on ? "#ffffff" : "#ff2020", color2: "#000000", paint: "tinta", bg: on ? "#c00000" : "#000000" }).frames[0] }; }
  const text = clockText(count ? Math.ceil(ms / 1000) * 1000 : ms, !count);
  const tint = values($("lapcolors")), laps = !count && $("lapshow").checked ? lapTimes().slice(0, 3) : [];
  const frame = canvasFrame((put) => {
    const long = text.length > 5, c = count ? (ms <= 10000 ? 0xff3020 : 0xffb000) : hexToInt(tint.time);
    if (laps.length) { // sopra il tempo e il numero del giro in corso, sotto i primi tre giri
      digits(put, text, 1, 0, c);
      const turn = "G" + (watch.laps.length + 1);
      digits(put, turn, W - turn.length * 6 + 1, 0, mixHalf(c));
      laps.forEach((t, i) => { const s = shortLap(t); tiny(put, s, i * 22 + Math.floor((20 - tinyWidth(s)) / 2), 10, hexToInt(tint["lap" + (i + 1)])); });
      return;
    }
    // mm:ss a caratteri doppi; con ore o decimi i caratteri sono semplici
    const width = [...text].reduce((n, ch) => n + (/[0-9]/.test(ch) ? 6 : 3), -1), k = long ? 1 : 2;
    const x0 = Math.floor((W - width * k) / 2), y0 = k === 2 ? 0 : 3;
    digits((x, y, v) => { for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) put(x0 + x * k + a, y0 + y * k + b, v); }, text, 0, 0, c);
    const part = count ? (goal() ? ms / goal() : 0) : (ms % 60000) / 60000;
    for (let x = 0; x < Math.round(part * W); x++) put(x, 15, mixHalf(c));
  });
  return { key: [text, watch.laps.length, laps.length, ...Object.values(tint)].join(), text, frame };
}
const mixHalf = (c) => (c >> 1) & 0x7f7f7f;
function drawWatch() {
  const w = watchFrame();
  if (w.key === watch.last && watch.running) return;
  watch.last = w.key;
  show({ frames: [w.frame], delays: [1000], title: "Tempo" }, w.text);
  if (watch.running) stream(w.frame);
}
async function startWatch() {
  if (oraMode() === "timer" && !goal()) return toast("Imposta almeno un secondo", true);
  if (oraMode() === "timer" && (watch.rung || elapsed() >= goal())) resetWatch();
  audio(); // il suono finale va preparato durante il tocco
  await goLive();
  if (tab !== "orologio" || watch.running) return;
  Object.assign(watch, { running: true, since: Date.now(), last: "" });
  watch.timer = setInterval(() => {
    if (oraMode() === "timer" && !watch.rung && elapsed() >= goal()) { watch.rung = true; label(); for (let i = 0; i < 3; i++) beep(i * 0.35); }
    if (watch.rung && elapsed() > goal() + 30000) return resetWatch();
    drawWatch();
  }, 50);
  awake(true); label();
}
function pauseWatch() {
  if (watch.rung) return resetWatch();
  watch.passed = elapsed(); watch.running = false;
  clearInterval(watch.timer); awake(false); drawWatch(); label();
}
function resetWatch() {
  clearInterval(watch.timer); awake(false);
  Object.assign(watch, { running: false, passed: 0, laps: [], rung: false, last: "" });
  $("laps").replaceChildren();
  if (tab === "orologio" && isWatch()) { drawWatch(); if (panel.connected && !muted) stream(watchFrame().frame); }
  label();
}
let sound = null;
function audio() { const A = window.AudioContext || window.webkitAudioContext; if (A) { sound ??= new A(); sound.resume(); } }
function beep(delay) {
  if (!sound) return;
  const o = sound.createOscillator(), g = sound.createGain(), t = sound.currentTime + delay;
  o.frequency.value = 880; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  o.connect(g).connect(sound.destination); o.start(t); o.stop(t + 0.3);
}
for (const r of document.querySelectorAll("[name=ora]")) r.onchange = () => { stopDial(); resetWatch(); builders.orologio(); };
$("reset").onclick = resetWatch;
$("tmin").oninput = $("tsec").oninput = () => resetWatch();
$("presets").append(...[1, 3, 5, 10, 15, 25].map((m) => Object.assign(document.createElement("button"), { textContent: m + " min", onclick: () => { $("tmin").value = m; $("tsec").value = 0; resetWatch(); } })));
$("lap").onclick = () => {
  if (!watch.running) return toast("Prima avvia il cronometro", true);
  watch.laps.push(elapsed());
  $("laps").append(Object.assign(document.createElement("li"), { textContent: `${clockText(lapTimes().at(-1), true)} (totale ${clockText(watch.laps.at(-1), true)})` }));
  drawWatch();
};
fill($("lapcolors"), read("colorigiri", {}));
$("lapcolors").oninput = () => { store("colorigiri", values($("lapcolors"))); redrawWatch(); };
$("lapshow").onchange = () => redrawWatch();
/** Ridisegna; da fermo aggiorna anche il pannello, se stava già mostrando il cronometro. */
function redrawWatch() { drawWatch(); if (!watch.running && watch.passed) stream(watchFrame().frame); }

// ---------------------------------------------------------------- meteo
let weather = null, place = read("luogo", null), weatherAt = 0;
builders.meteo = () => {
  if (!weather) {
    show({ frames: [blank()], delays: [1000], title: "" }, "Scegli il luogo");
    if (place) loadWeather();
    return;
  }
  $("wtext").textContent = `${place.name}: ${weather.temp}°, ${describe(weather.code).toLowerCase()}. Oggi da ${weather.today.min}° a ${weather.today.max}°. Domani ${describe(weather.tomorrow.code).toLowerCase()}, da ${weather.tomorrow.min}° a ${weather.tomorrow.max}°.`;
  show({ ...weatherAnimation(weather, $("wpages").checked), title: "Meteo " + place.name }, new Date(weatherAt).toTimeString().slice(0, 5));
};
async function loadWeather(find) {
  return attempt(async () => {
    $("wtext").textContent = "Cerco le previsioni…";
    try {
      if (find) { place = await find(); store("luogo", place); }
      weather = await forecast(place);
      weatherAt = Date.now();
    } catch (e) { $("wtext").textContent = weather ? "" : "Nessuna previsione caricata."; throw e; }
    if (tab === "meteo") builders.meteo();
  });
}
$("locate").onclick = () => loadWeather(here);
$("cityf").onsubmit = (e) => { e.preventDefault(); const c = e.target.elements.city.value.trim(); if (c) loadWeather(() => findCity(c)); };
$("wpages").onchange = () => builders.meteo();
setInterval(async () => {
  // solo se il meteo è ancora la scheda aperta, per non coprire altro che hai mandato al pannello
  if (tab !== "meteo" || !$("wauto").checked || !place || busy || Date.now() - weatherAt < 15 * 60000) return;
  if (await loadWeather()) exclusive(() => sendContent(shown)); else weatherAt = Date.now() - 13 * 60000;
}, 30000);

// ---------------------------------------------------------------- viaggio
let tripSent = null; // giorno dell'ultimo invio, per rinnovare il numero dopo mezzanotte
const today = () => new Date().toDateString();
fill($("tripf"), read("viaggio", {}));
builders.viaggio = () => {
  const t = values($("tripf")), n = daysTo(t.date);
  store("viaggio", t);
  $("triptext").textContent = tripText(n);
  if (n === null || n < 0) return show({ frames: [blank()], delays: [1000], title: "" }, "Scegli la data");
  const a = tripAnimation(t);
  if (!a.frames.length) return show({ frames: [blank()], delays: [1000], title: "" }, "Scrivi qualcosa");
  show({ ...a, title: "Viaggio" }, tripText(n));
};
$("tripf").addEventListener("input", () => builders.viaggio());
setInterval(() => {
  if (tab !== "viaggio" || !tripSent || tripSent === today() || busy) return;
  tripSent = today();
  builders.viaggio();
  if (shown.title) exclusive(() => sendContent(shown));
}, 30000);

// ---------------------------------------------------------------- combinazioni
let mix = null;
fill($("xf"), (({ secs = "10", way = "lato" }) => ({ secs, way }))(read("combina", {})));
for (const c of $("xf").querySelectorAll("[type=checkbox]")) c.checked = read("combina", { orologio: "on", viaggio: "on" })[c.name] === "on";
/** Contenuti che si alternano: draw(data) per gli orologi, make() per le animazioni. missing spiega che cosa manca. */
const VIEWS = {
  orologio: { draw: (d) => canvasFrame((put) => drawClock(put, d, clockOptions(d))) },
  viaggio: { make: () => tripAnimation(values($("tripf"))), missing: () => { const n = daysTo(values($("tripf")).date); return n === null ? "Per il viaggio scegli la data nella scheda Viaggio." : n < 0 ? "La data del viaggio è passata: cambiala nella scheda Viaggio." : ""; } },
  meteo: { make: () => weatherAnimation(weather, $("wpages").checked), missing: () => (weather ? "" : place ? "Carico le previsioni…" : "Per il meteo scegli il luogo nella scheda Meteo.") },
  lancette: { draw: (d) => canvasFrame((put) => drawDial(put, d, { text: $("dialtext").checked, seconds: $("dialsec").checked && !document.hidden })) },
  testo: { make: () => { const s = values(tf); return textAnimation({ ...s, speed: +s.speed }); }, missing: () => { const s = values(tf); return (s.text + s.text2).trim() ? "" : "Scrivi la frase nella scheda Testo."; } },
};
const mixList = () => { const v = values($("xf")); return Object.keys(VIEWS).filter((k) => v[k] && !VIEWS[k].missing?.()); };
/** Prepara un contenuto; at(t) restituisce il fotogramma a t millisecondi dal suo inizio e quanto manca al prossimo. */
function mixView(name, ms) {
  const view = VIEWS[name], a = view.make?.();
  return { name, hold: holdFor(a, ms), at: a ? (t) => pick(a, t) : () => ({ frame: view.draw(new Date()), next: 1005 - (Date.now() % 1000) }) };
}
builders.combina = () => {
  const v = values($("xf"));
  store("combina", v);
  if (v.meteo || (v.orologio && sideKind() === "meteo")) freshWeather();
  const list = mixList(), need = Object.keys(VIEWS).filter((k) => v[k]).map((k) => VIEWS[k].missing?.()).filter(Boolean);
  $("xneed").textContent = need.join(" ") || (list.length < 2 ? "Scegli almeno due contenuti da alternare." : "");
  if (mix) return;
  show({ frames: list.length ? list.map((k) => mixView(k, 1000).at(0).frame) : [blank()], delays: list.length ? list.map(() => 1500) : [1000], title: "" }, list.length > 1 ? "Anteprima veloce" : "");
};
$("xf").addEventListener("input", () => builders.combina());
async function startMix() {
  if (!mixList().length) return toast($("xneed").textContent, true);
  const me = (mix = { retry: 0 });
  label();
  await goLive();
  if (mix !== me) return;
  const live = !muted, SLIDE = 900;
  awake(true);
  let cur = null, since = 0, from = null, sent = null;
  const change = () => {
    const list = mixList(), after = list[(list.indexOf(cur?.name) + 1) % list.length];
    if (!after) return stopMix();
    from = cur && after !== cur.name && values($("xf")).way !== "netto" && !document.hidden ? me.last : null;
    cur = mixView(after, +values($("xf")).secs * 1000);
    since = Date.now();
  };
  const loop = () => {
    if (mix !== me) return;
    if (weather || place) freshWeather();
    if (!cur || Date.now() - since >= cur.hold + (from ? SLIDE : 0)) change();
    if (mix !== me) return;
    const t = Date.now() - since, sliding = from && t < SLIDE;
    // durante il passaggio il contenuto nuovo resta fermo al suo inizio, poi parte
    const now = cur.at(sliding ? 0 : t - (from ? SLIDE : 0)), f = sliding ? slide(from, now.frame, t / SLIDE, values($("xf")).way) : now.frame;
    me.last = f;
    show({ frames: [f], delays: [1000], title: "" }, { orologio: "Orologio", viaggio: "Viaggio", meteo: "Meteo", lancette: "Lancette", testo: "Scritta" }[cur.name]);
    if (live) {
      muted = false; // un errore passeggero non deve fermare la rotazione
      if (!panel.connected) { sent = null; if (Date.now() > me.retry) { me.retry = Date.now() + 15000; panel.connect().catch((e) => log("combinazione: " + e.message)); } }
      else if (!sent || f.some((c, i) => c !== sent[i])) { sent = f; stream(f); }
    }
    me.timer = setTimeout(loop, sliding ? 50 : Math.max(20, Math.min(now.next, cur.hold + (from ? SLIDE : 0) - t)));
  };
  loop();
}
function stopMix() { if (!mix) return; clearTimeout(mix.timer); mix = null; awake(false); label(); if (tab === "combina") builders.combina(); }

// ---------------------------------------------------------------- giochi
let game = null, chosen = "snake";
const keys = { tap: [] };
$("games").append(...Object.entries(GAMES).map(([id, G]) => {
  const l = document.createElement("label");
  l.innerHTML = `<input type="radio" name="game" value="${id}" ${id === chosen ? "checked" : ""}><span>${G.title}</span>`;
  l.firstChild.onchange = () => { stopGame(); chosen = id; builders.giochi(); };
  return l;
}));
const record = () => read("record", {})[chosen] || 0;
const gameFrame = (g) => canvasFrame((put) => g.draw(put));
builders.giochi = () => {
  $("ghelp").textContent = GAMES[chosen].help;
  show({ frames: [gameFrame(new GAMES[chosen]())], delays: [1000], title: "" }, "Record " + record());
};
/** demo = true: gioca il computer, senza toccare i record, e alla fine ricomincia. */
async function startGame(demo = false) {
  const linked = game?.demo && !muted; // passando da una partita all'altra il collegamento c'è già
  stopGame();
  const me = (game = { g: new GAMES[chosen](), paused: false, demo, end: Date.now() + 45000 });
  document.activeElement?.blur();
  if (!linked) await goLive();
  if (game !== me) return;
  keys.tap = [];
  awake(true); label();
  const loop = () => {
    if (game !== me) return;
    const { g } = me;
    if (!me.paused) {
      g.step(demo ? BOTS[chosen](g) : keys);
      keys.tap = [];
      const f = gameFrame(g);
      show({ frames: [f], delays: [1000], title: "" }, demo ? `Demo: ${GAMES[chosen].title}, punti ${g.score}` : `Punti ${g.score}, record ${Math.max(record(), g.score)}`);
      stream(f);
      if (demo && (g.over || ($("demoall").checked && Date.now() > me.end))) { me.timer = setTimeout(nextDemo, 1200); return; }
      if (g.over) return endGame(g);
    }
    me.timer = setTimeout(loop, g.ms);
  };
  loop();
}
function nextDemo() {
  if ($("demoall").checked) { const ids = Object.keys(GAMES); pickGame(ids[(ids.indexOf(chosen) + 1) % ids.length]); }
  startGame(true);
}
function pickGame(id) {
  chosen = id;
  document.querySelector(`[name=game][value=${id}]`).checked = true;
  $("ghelp").textContent = GAMES[id].help;
}
$("demo").onclick = () => startGame(true);
function endGame(g) {
  const best = g.score > record();
  if (best) store("record", { ...read("record", {}), [chosen]: g.score });
  awake(false); label();
  const a = textAnimation({ text: best ? "Record!" : "Fine", text2: g.score + " punti", font: "pixel", effect: "fisso", speed: 3, color: best ? "#ffd000" : "#ffffff", color2: "#ffffff", paint: "tinta", bg: "#000000" });
  setTimeout(() => { if (game?.g !== g) return; show({ ...a, title: "" }, `Punti ${g.score}, record ${record()}`); stream(a.frames[0]); }, 900);
}
function pauseGame() { game.paused = !game.paused; keys.tap = []; label(); }
function stopGame() { if (!game) return; clearTimeout(game.timer); game = null; awake(false); label(); }
document.addEventListener("visibilitychange", () => { if (document.hidden && game && !game.demo && !game.g.over && !game.paused) pauseGame(); });
function press(k, on) {
  if (on && game?.demo) { startGame(); return; } // chi tocca un comando prende il posto della demo
  if (on && !keys[k]) keys.tap.push(k);
  keys[k] = on;
  document.querySelector(`[data-key=${k}]`).classList.toggle("down", on);
}
for (const b of document.querySelectorAll("[data-key]")) {
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(b.dataset.key, true); });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(t, () => press(b.dataset.key, false));
  b.addEventListener("contextmenu", (e) => e.preventDefault());
}
const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", " ": "fire" };
addEventListener("keydown", (e) => { const k = KEYS[e.key]; if (!k || tab !== "giochi" || !game || game.g.over) return; e.preventDefault(); if (!e.repeat) press(k, true); });
addEventListener("keyup", (e) => { const k = KEYS[e.key]; if (k && tab === "giochi") press(k, false); });

// ---------------------------------------------------------------- musica
let music = null;
builders.musica = () => show({ frames: [bars(Array(11).fill(1))], delays: [1000], title: "Musica" }, "In attesa della musica");
function bars(l) {
  const f = blank();
  l.forEach((h, i) => { for (let y = 0; y <= h; y++) for (let x = 0; x < 4; x++) f[(15 - y) * W + Math.floor(i * 5.9) + x] = y > 11 ? 0xff2020 : y > 7 ? 0xffc000 : 0x10d040; });
  return f;
}
async function startMusic() {
  let stream;
  const ok = await attempt(async () => {
    await panel.connect();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Questo browser non dà accesso al microfono");
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch { throw new Error("Serve il permesso di usare il microfono"); }
  });
  if (!ok) return;
  const me = (music = { stream, ctx: new (window.AudioContext || window.webkitAudioContext)() });
  label();
  me.ctx.resume();
  const an = me.ctx.createAnalyser();
  an.fftSize = 2048; an.smoothingTimeConstant = 0.55;
  me.ctx.createMediaStreamSource(stream).connect(an);
  const data = new Uint8Array(an.frequencyBinCount), hz = me.ctx.sampleRate / an.fftSize;
  const edges = Array.from({ length: 12 }, (_, i) => 50 * (12000 / 50) ** (i / 11));
  while (music === me) {
    an.getByteFrequencyData(data);
    const levels = edges.slice(1).map((hi, i) => {
      const a = Math.floor(edges[i] / hz), b = Math.max(a + 1, Math.floor(hi / hz));
      const v = Math.max(...data.subarray(a, b)) / 255;
      return Math.max(0, Math.min(15, Math.round((v - 0.25) * (1 + i * 0.05) * 18 * $("gain").value)));
    });
    show({ frames: [bars(levels)], delays: [1000], title: "Musica" }, "In ascolto");
    const t = performance.now();
    try { await panel.command(P.rhythm(+document.querySelector("[name=mstyle]:checked").value, levels), 250); }
    catch (e) { if (music === me) toast(explain(e), true); stopMusic(); }
    await new Promise((r) => setTimeout(r, Math.max(0, 75 - (performance.now() - t))));
  }
}
function stopMusic() {
  if (!music) return;
  music.stream.getTracks().forEach((t) => t.stop());
  music.ctx.close();
  music = null;
  label();
}

// ---------------------------------------------------------------- salvati
const b64 = (u) => { let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
function unpack(gif) {
  const g = decodeGif(Uint8Array.from(atob(gif), (c) => c.charCodeAt(0)));
  return { frames: g.frames.map((f) => Uint32Array.from({ length: W * H }, (_, i) => rgb(f[i * 4], f[i * 4 + 1], f[i * 4 + 2]))), delays: g.delays };
}
let saved = read("salvati", []);
let picked = new Set();
$("keep").onclick = () => {
  if (!shown.title) return toast("Prima prepara un contenuto", true);
  const item = { id: Date.now(), title: shown.title.slice(0, 60), gif: b64(gifOf(shown)), text: shown.text };
  if (!store("salvati", [item, ...saved])) return toast("Spazio del browser esaurito: elimina qualche contenuto salvato.", true);
  saved.unshift(item);
  toast("Salvato");
};
builders.salvati = () => {
  $("empty").hidden = saved.length > 0;
  $("playlist").hidden = saved.length < 2;
  $("saved").replaceChildren(...saved.map((item) => {
    const li = document.createElement("li");
    const c = document.createElement("canvas");
    const content = { ...unpack(item.gif), title: item.title, text: item.text };
    thumb(c, content.frames[Math.floor(content.frames.length / 3)]);
    const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: picked.has(item.id) });
    box.setAttribute("aria-label", "Metti in rotazione: " + item.title);
    box.onchange = () => { box.checked ? picked.add(item.id) : picked.delete(item.id); };
    const name = Object.assign(document.createElement("b"), { textContent: item.title });
    const btn = (label, fn, cls = "") => Object.assign(document.createElement("button"), { textContent: label, onclick: fn, className: cls });
    li.append(box, c, name,
      btn("Invia", () => { show(content); exclusive(() => sendContent(content), "Sul pannello"); }),
      btn("Modifica", () => {
        if (item.text) { fill(tf, item.text); return open("testo"); }
        snapshot();
        art = { frames: content.frames.slice(0, 60), cur: 0 };
        $("fms").value = content.delays[0];
        open("disegno");
        edited();
      }),
      btn("Elimina", () => { if (!confirm(`Eliminare "${item.title}"?`)) return; saved = saved.filter((s) => s !== item); picked.delete(item.id); store("salvati", saved); builders.salvati(); }));
    return li;
  }));
  if (saved.length) show(unpackShown(saved[0]));
};
const unpackShown = (item) => ({ ...unpack(item.gif), title: item.title, text: item.text });
$("rotate").onclick = () => {
  const list = saved.filter((s) => picked.has(s.id)).slice(0, 9);
  if (list.length < 2) return toast("Spunta almeno due contenuti", true);
  exclusive(async () => {
    await panel.connect();
    for (const [i, item] of list.entries()) { $("info").textContent = `Carico ${i + 1} di ${list.length}`; await sendContent(unpackShown(item), i + 1); }
    await panel.command(P.playSlots(list.map((_, i) => i + 1)));
    $("info").textContent = "";
  }, "Rotazione caricata");
};

// ---------------------------------------------------------------- pannello
$("on").onclick = () => attempt(() => panel.command(P.power(true)), "Acceso");
$("off").onclick = () => { stopLive(); attempt(() => panel.command(P.power(false)), "Spento"); };
$("bri").oninput = () => { $("briv").textContent = $("bri").value; };
$("bri").onchange = () => attempt(() => panel.command(P.brightness(+$("bri").value)));
$("flip").onchange = () => attempt(() => panel.command(P.flip($("flip").checked)));
$("bye").onclick = () => {
  // spengo anche gli aggiornamenti automatici, che altrimenti si ricollegherebbero
  stopLive();
  muted = true; tripSent = null;
  $("live").checked = $("wauto").checked = false;
  panel.leave();
  toast("Scollegato");
};
$("other").onclick = () => { stopLive(); panel.forget(); attempt(() => panel.connect(), "Collegato"); };
$("copylog").onclick = () => attempt(() => navigator.clipboard.writeText(lines.join("\n")), "Registro copiato");
$("connect").onclick = () => (panel.connected ? open("pannello") : attempt(() => panel.connect(), "Collegato"));
panel.addEventListener("state", (e) => {
  const s = panel.connected ? "on" : e.detail === "connecting" ? "wait" : "off";
  $("connect").dataset.state = s;
  $("bye").hidden = !panel.connected;
  $("connect").title = panel.connected ? panel.name : "";
  $("connect").lastElementChild.textContent = { on: "Collegato", wait: "Mi collego…", off: "Collega" }[s];
  if (panel.connected && panel.model !== null && panel.model !== P.MODEL_64x16) toast("Questo pannello non è un 64×16: i contenuti potrebbero non vedersi bene.", true);
});

// ---------------------------------------------------------------- avvio
if (!supported()) {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  $("nobt").innerHTML = ios
    ? `<p><b>Su iPhone e iPad serve l'app gratuita Bluefy.</b> Safari e Chrome qui non possono usare il Bluetooth. Installa Bluefy, poi apri questa pagina da lì.</p><div class="row" style="margin:0"><a href="https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055">Bluefy su App Store</a><button id="copyurl">Copia l'indirizzo</button></div>`
    : `<p><b>Questo browser non può usare il Bluetooth.</b> Apri la pagina con Chrome o Edge, su computer o Android.</p><button id="copyurl">Copia l'indirizzo</button>`;
  $("nobt").hidden = false;
  $("copyurl").onclick = () => attempt(() => navigator.clipboard.writeText(location.href), "Indirizzo copiato");
}
fill(tf, read("testo", {}));
const drawing = read("disegno", null);
if (drawing) try { art.frames = unpack(drawing.gif).frames; } catch { /* disegno illeggibile: riparto vuoto */ }
const start = read("tab", "testo");
open($(start) && builders[start] ? start : "testo");
document.fonts?.ready.then(() => { if (tab === "testo") builders.testo(); });
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
