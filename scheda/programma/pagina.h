// Pagina di comando servita dalla scheda.
#pragma once
static const char PAGE[] = R"PAGINA(<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Pannelli LED</title><link rel="icon" href="data:,">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Pannelli LED"><meta name="theme-color" content="#14161a">
<style>
:root { color-scheme: dark; --bg: #14161a; --top: #1e2127; --line: #343842; --text: #eceef2; --soft: #a4aab6; --amber: #ffb224; font: 16px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
* { box-sizing: border-box; } [hidden] { display: none !important; }
body { margin: 0 auto; max-width: 720px; padding: calc(12px + env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) calc(80px + env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); background: var(--bg); color: var(--text); overflow-wrap: anywhere; }
header { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 12px; }
h1 { font-size: 1.15rem; margin: 0; } h2 { font-size: 1rem; margin: 26px 0 8px; } p { margin: 0 0 12px; }
.hint, header span { color: var(--soft); font-size: .9rem; }
button, select, input:not([type=range], [type=color], [type=checkbox]) { font: inherit; color: inherit; background: var(--top); border: 1px solid var(--line); border-radius: 8px; min-height: 44px; padding: 8px 14px; max-width: 100%; }
button { cursor: pointer; } button:disabled { opacity: .5; } :focus-visible { outline: 2px solid var(--amber); outline-offset: 2px; }
.main { background: var(--amber); border-color: var(--amber); color: #1b1200; font-weight: 650; }
.row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 14px; }
.row input:not([type=color], [type=checkbox], [type=range]) { flex: 1; min-width: 150px; }
label.field { display: block; margin-bottom: 14px; } label.field > * { display: block; width: 100%; margin-top: 5px; }
label.check { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; margin-right: 14px; }
input[type=checkbox] { width: 20px; height: 20px; accent-color: var(--amber); margin: 0; } input[type=range] { accent-color: var(--amber); height: 32px; }
input[type=color] { width: 48px; height: 44px; padding: 3px; background: var(--top); border: 1px solid var(--line); border-radius: 8px; }
label.color { display: inline-flex; align-items: center; gap: 8px; }
canvas { display: block; width: 100%; aspect-ratio: 4 / 1; background: #050506; border: 1px solid var(--line); border-radius: 6px; margin-bottom: 10px; }
.tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; } .tabs [aria-pressed=true] { border-color: var(--amber); color: var(--amber); }
.card { border: 1px solid var(--amber); border-radius: 8px; padding: 14px; margin-bottom: 18px; }
#toast { position: fixed; left: 50%; bottom: calc(20px + env(safe-area-inset-bottom)); transform: translateX(-50%); width: max-content; max-width: 92vw; margin: 0; padding: 11px 16px; background: #f1f2f5; color: #15171b; border-radius: 8px; }
</style></head><body>
<header><h1>Pannelli LED</h1><span id="time"></span></header>

<section id="wifi" class="card" hidden>
  <h2 style="margin-top:0">Collega la scheda al Wi-Fi</h2>
  <form id="wf"><div class="row"><select id="nets" aria-label="Reti trovate" style="flex:1"><option value="">Reti non ancora cercate</option></select><button type="button" id="scan">Cerca reti</button></div>
  <label class="field">Nome della rete <input id="ssid" maxlength="32" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>
  <label class="field">Password <input id="pass" type="password" maxlength="63" autocomplete="off"></label>
  <button class="main">Collega</button></form>
  <p class="hint" style="margin:12px 0 0">La scheda usa solo reti a 2,4 GHz.</p>
</section>
<section id="wifidone" class="card" hidden><p id="wifitext" style="margin:0" aria-live="polite"></p></section>

<div class="tabs" id="tabs"></div>
<section id="empty" hidden><p>Accendi i pannelli e chiudi l'app sul telefono, così restano liberi. Poi cercali da qui.</p></section>

<section id="panel" hidden>
  <canvas id="screen" width="640" height="160" role="img" aria-label="Che cosa mostra il pannello"></canvas>
  <p id="state" class="hint" aria-live="polite"></p>
  <div class="row"><button id="who">Fai vedere il numero</button><button id="free"></button></div>
  <h2>Che cosa mostra</h2>
  <div id="show"></div>
  <label class="field" id="secsbox">Cambia ogni <select id="secs"><option value="5">5 secondi</option><option value="10">10 secondi</option><option value="15">15 secondi</option><option value="30">30 secondi</option><option value="60">1 minuto</option><option value="300">5 minuti</option></select></label>
  <div data-for="orologio"><h2>Orologio</h2>
    <label class="field">Stile <select id="style"></select></label>
    <label class="field">Accanto all'ora <select id="side"><option value="calendario">Calendario</option><option value="meteo">Meteo</option><option value="viaggio">Giorni al viaggio</option><option value="niente">Niente</option></select></label>
    <div class="row"><label class="color">Colore dell'ora <input type="color" id="hour"></label><label class="check"><input type="checkbox" id="h24"> 24 ore</label></div></div>
  <div data-for="lancette"><h2>Lancette</h2><label class="check"><input type="checkbox" id="dial"> Mostra anche ora e calendario</label></div>
  <div data-for="scritta"><h2>Scritta</h2><label class="field">Testo <input id="text" maxlength="100"></label>
    <div class="row"><label class="color">Colore <input type="color" id="tcolor"></label><select id="speed" aria-label="Velocità"><option value="1">Lentissima</option><option value="2">Lenta</option><option value="3">Media</option><option value="4">Veloce</option><option value="5">Velocissima</option></select></div></div>
  <h2>Pannello</h2>
  <label class="field">Nome <input id="name" maxlength="30"></label>
  <label class="field">Luminosità <input type="range" id="light" min="1" max="100"></label>
  <div class="row"><label class="check"><input type="checkbox" id="on"> Acceso</label><label class="check"><input type="checkbox" id="flip"> Capovolto</label></div>
  <div class="row"><button id="copy">Copia i contenuti sugli altri</button><button id="drop">Togli questo pannello</button></div>
</section>

<section id="common" hidden>
  <h2>Meteo</h2><p class="hint" id="place"></p>
  <form id="cf" class="row"><input id="city" placeholder="Città" aria-label="Città"><button>Imposta</button></form>
  <h2>Viaggio</h2>
  <div class="row"><input type="date" id="tdate" aria-label="Data di partenza"><select id="ticon" aria-label="Figura"><option value="0">Aereo</option><option value="1">Mare</option><option value="2">Montagna</option><option value="3">Treno</option><option value="4">Cuore</option><option value="5">Deserto</option></select><label class="color">Colore <input type="color" id="tripcolor"></label></div>
  <h2>Scheda</h2><p class="hint" id="info"></p><button id="rewifi">Cambia Wi-Fi</button>
</section>
<p id="toast" role="status" hidden></p>

<script>
const $ = (id) => document.getElementById(id);
const STYLES = [["Semplice", "#ffa000"], ["Omino", "#00ff60"], ["Clessidra", "#e89000"], ["Rana", "#00ffc0"], ["Sveglia", "#ff2040"], ["Dinosauro", "#10d010"], ["Amici", "#00a0ff"], ["Cornice", "#2868ff"], ["Quadrante", "#ffffff"]];
const SHOWS = { orologio: "Orologio", lancette: "Lancette", meteo: "Meteo", viaggio: "Viaggio", scritta: "Scritta" };
let set = null, state = {}, at = 0, timer, joining = false, forceWifi = false, toastTimer;
const toast = (t) => { $("toast").textContent = t; $("toast").hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3500); };
async function api(path, data) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 25000);
  try {
    let r;
    try { r = await fetch("/api/" + path, data === undefined ? { signal: stop.signal } : { method: "POST", headers: { "X-Pannello": "1", "Content-Type": "text/plain" }, body: typeof data === "string" ? data : JSON.stringify(data), signal: stop.signal }); }
    catch { throw new Error("La scheda non risponde: è accesa e sulla stessa rete Wi-Fi?"); }
    const d = await r.json();
    if (!r.ok) throw new Error(d.errore || "Errore " + r.status);
    return d;
  } finally { clearTimeout(t); }
}
const busy = async (b, text, job) => { const old = b.textContent; b.disabled = true; b.textContent = text; try { await job(); } catch (e) { toast(e.message); } finally { b.disabled = false; b.textContent = old; draw(); } };
/** Salva poco dopo l'ultima modifica, senza premere niente. */
function save(now) { clearTimeout(timer); timer = setTimeout(send, now ? 0 : 500); }
async function send() { try { await api("impostazioni", set); } catch (e) { toast("Non salvato. " + e.message); } }

$("style").innerHTML = STYLES.map(([n], i) => `<option value="${i}">${n}</option>`).join("");
$("show").innerHTML = Object.entries(SHOWS).map(([k, n]) => `<label class="check"><input type="checkbox" value="${k}"> ${n}</label>`).join("");
const cur = () => set.pannelli[at];

function draw() {
  if (!set) return;
  const list = set.pannelli;
  at = Math.min(at, Math.max(0, list.length - 1));
  $("tabs").replaceChildren(...list.map((p, i) => { const b = document.createElement("button"); b.textContent = p.nome; b.setAttribute("aria-pressed", i === at); b.onclick = () => { at = i; draw(); poll(); }; return b; }));
  if (list.length < 3 && state.wifi?.collegato) { const b = document.createElement("button"); b.textContent = "Cerca pannelli"; if (!list.length) b.className = "main"; b.onclick = () => busy(b, "Cerco…", find); $("tabs").append(b); }
  $("empty").hidden = !!list.length || !state.wifi?.collegato;
  $("panel").hidden = !list.length;
  $("common").hidden = !state.wifi?.collegato;
  $("place").textContent = set.luogo.nome ? "Località: " + set.luogo.nome : "Scrivi la tua città per vedere il meteo.";
  if (document.activeElement !== $("tdate")) $("tdate").value = set.viaggio.data;
  $("ticon").value = set.viaggio.figura; $("tripcolor").value = set.viaggio.colore;
  if (!list.length) return;
  const p = cur();
  for (const c of $("show").querySelectorAll("input")) c.checked = p.mostra.includes(c.value);
  for (const d of document.querySelectorAll("[data-for]")) d.hidden = !p.mostra.includes(d.dataset.for);
  $("secsbox").hidden = p.mostra.length < 2; $("secs").value = p.durata;
  $("style").value = p.orologio.stile; $("side").value = p.orologio.accanto; $("hour").value = p.orologio.colore; $("h24").checked = p.orologio.h24;
  $("dial").checked = p.lancetteData;
  for (const [id, v] of [["text", p.scritta.testo], ["name", p.nome]]) if (document.activeElement !== $(id)) $(id).value = v;
  $("tcolor").value = p.scritta.colore; $("speed").value = p.scritta.velocita;
  $("light").value = p.luce; $("on").checked = p.acceso; $("flip").checked = p.capovolto;
  $("copy").hidden = list.length < 2;
  status();
}
function status() {
  $("time").textContent = state.ora || "";
  const s = state.pannelli?.[at];
  $("state").textContent = s ? "Stato: " + s.stato + (s.stato === "non trovato" ? ". Controlla che sia acceso e non collegato al telefono." : "") : "";
  $("free").textContent = s?.libero ? "Riprendi il pannello" : "Libera per l'app";
  $("who").disabled = s?.stato !== "collegato";
  $("info").textContent = state.wifi?.collegato ? `Wi-Fi ${state.wifi.nome}, segnale ${state.wifi.segnale} dBm. Indirizzo di riserva: http://${state.wifi.indirizzo}` + (state.meteo?.pronto ? `. Meteo: ${state.meteo.gradi}°, letto ${state.meteo.minuti} minuti fa` : "") : "";
}
const on = (id, ev, f) => $(id).addEventListener(ev, () => { f($(id)); draw(); save(); });
$("show").onchange = (e) => { const p = cur(), v = [...$("show").querySelectorAll(":checked")].map((c) => c.value); if (!v.length) { e.target.checked = true; return toast("Lascia almeno un contenuto"); } p.mostra = v; draw(); save(); };
on("secs", "change", (e) => { cur().durata = +e.value; });
on("style", "change", (e) => { const o = cur().orologio; o.stile = +e.value; o.colore = STYLES[o.stile][1]; });
on("side", "change", (e) => { cur().orologio.accanto = e.value; if (e.value === "meteo" && !set.luogo.nome) toast("Scrivi la città, più in basso"); if (e.value === "viaggio" && !set.viaggio.data) toast("Scegli la data del viaggio, più in basso"); });
on("hour", "input", (e) => { cur().orologio.colore = e.value; });
on("h24", "change", (e) => { cur().orologio.h24 = e.checked; });
on("dial", "change", (e) => { cur().lancetteData = e.checked; });
on("text", "input", (e) => { cur().scritta.testo = e.value; });
on("tcolor", "input", (e) => { cur().scritta.colore = e.value; });
on("speed", "change", (e) => { cur().scritta.velocita = +e.value; });
on("name", "input", (e) => { cur().nome = e.value || "Pannello"; });
on("light", "input", (e) => { cur().luce = +e.value; });
on("on", "change", (e) => { cur().acceso = e.checked; });
on("flip", "change", (e) => { cur().capovolto = e.checked; });
on("tdate", "change", (e) => { set.viaggio.data = e.value; });
on("ticon", "change", (e) => { set.viaggio.figura = +e.value; });
on("tripcolor", "input", (e) => { set.viaggio.colore = e.value; });
$("copy").onclick = () => { const { indirizzo, tipo, nome, ...rest } = cur(); set.pannelli.forEach((p, i) => { if (i !== at) Object.assign(p, structuredClone(rest)); }); save(true); toast("Contenuti copiati"); };
$("drop").onclick = () => { if (!confirm(`Togliere "${cur().nome}"?`)) return; set.pannelli.splice(at, 1); draw(); save(true); };
$("who").onclick = () => api("riconosci", { pannello: at }).then(() => toast("Guarda i pannelli: uno mostra il numero " + (at + 1)), (e) => toast(e.message));
$("free").onclick = () => busy($("free"), "Un attimo…", async () => { const free = !state.pannelli?.[at]?.libero; await api("libera", { pannello: at, libero: free }); await poll(); if (free) toast("Ora puoi collegarti dal telefono. Quando hai finito, premi Riprendi."); });
async function find() {
  const { trovati } = await api("cerca", {}), next = structuredClone(set); let added = 0;
  for (const f of trovati.sort((a, b) => b.segnale - a.segnale)) {
    if (next.pannelli.length >= 3 || next.pannelli.some((p) => p.indirizzo === f.indirizzo)) continue;
    next.pannelli.push({ indirizzo: f.indirizzo, tipo: f.tipo, nome: "Pannello " + (next.pannelli.length + 1) }); added++;
  }
  if (!added) return toast(set.pannelli.length ? "Nessun altro pannello libero nelle vicinanze" : "Nessun pannello trovato: è acceso e libero dal telefono?");
  set = await api("impostazioni", next); at = set.pannelli.length - added; toast(added === 1 ? "Trovato 1 pannello" : `Trovati ${added} pannelli`);
}
$("cf").onsubmit = (e) => { e.preventDefault(); const q = $("city").value.trim(); if (q) busy($("cf").querySelector("button"), "Cerco…", async () => {
  let d; try { d = await (await fetch("https://geocoding-api.open-meteo.com/v1/search?count=1&language=it&name=" + encodeURIComponent(q))).json(); } catch { throw new Error("Il servizio meteo non risponde: riprova"); }
  const c = d.results?.[0]; if (!c) throw new Error(`Non trovo "${q}"`);
  set.luogo = { nome: c.name, lat: +c.latitude.toFixed(2), lon: +c.longitude.toFixed(2) }; $("city").value = ""; save(true); toast("Meteo di " + c.name);
}); };

$("rewifi").onclick = () => { forceWifi = true; $("wifi").hidden = false; $("wifi").scrollIntoView(); };
$("scan").onclick = () => busy($("scan"), "Cerco…", async () => { const { reti } = await api("reti", {}); $("nets").replaceChildren(...[{ nome: "" }, ...reti].map((r) => { const o = document.createElement("option"); o.value = r.nome; o.textContent = r.nome || (reti.length ? "Scegli la rete" : "Nessuna rete trovata"); return o; })); });
$("nets").onchange = () => { $("ssid").value = $("nets").value; $("pass").focus(); };
$("wf").onsubmit = (e) => { e.preventDefault(); busy($("wf").querySelector(".main"), "Collego…", async () => { await api("wifi", { nome: $("ssid").value, password: $("pass").value }); joining = Date.now(); forceWifi = false; $("wifidone").hidden = false; $("wifitext").textContent = "La scheda prova a collegarsi…"; }); };

function paint(b) {
  const c = $("screen").getContext("2d"); c.fillStyle = "#050506"; c.fillRect(0, 0, 640, 160);
  for (let i = 0; i < 1024; i++) { const [r, g, l] = [b[i * 3], b[i * 3 + 1], b[i * 3 + 2]]; c.fillStyle = r | g | l ? `rgb(${r},${g},${l})` : "#17181b"; c.beginPath(); c.arc((i % 64) * 10 + 5, (i >> 6) * 10 + 5, 4, 0, 7); c.fill(); }
}
async function poll() {
  const before = state.wifi?.collegato;
  try { state = await api("stato"); } catch (e) {
    if (joining) $("wifitext").textContent = "La scheda ha cambiato rete. Ricollega il telefono al Wi-Fi di casa e apri http://pannello-led.local"; else $("state").textContent = e.message;
    return;
  }
  if (!set) set = await api("impostazioni").catch(() => null);
  if (joining && state.wifi.collegato) { joining = false; $("wifidone").hidden = false; $("wifitext").textContent = `Fatto. Ricollega il telefono al Wi-Fi ${state.wifi.nome} e apri http://pannello-led.local oppure http://${state.wifi.indirizzo}`; }
  else if (joining && Date.now() - joining > 35000) { joining = false; $("wifitext").textContent = "Non riesco a collegarmi: controlla nome e password e riprova."; }
  $("wifi").hidden = !(forceWifi || (state.wifi.configurazione && !state.wifi.collegato && !joining));
  if (before !== state.wifi.collegato || !$("tabs").childElementCount) draw();
  status();
  if (set?.pannelli.length) try { const r = await fetch("/api/schermo?pannello=" + at); if (r.ok) paint(new Uint8Array(await r.arrayBuffer())); } catch { /* al prossimo giro */ }
}
(async function turn() { if (!document.hidden) await poll(); setTimeout(turn, 2000); })();
</script></body></html>
)PAGINA";
