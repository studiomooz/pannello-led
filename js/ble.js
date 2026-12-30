// Collegamento Web Bluetooth con il pannello.
import { hello, ackStatus, modelCode } from "./protocol.js";

const uuid = (n) => `0000${n}-0000-1000-8000-00805f9b34fb`;
const SERVICES = [uuid("00fa"), uuid("fa00")]; // l'ACT1033 usa 00fa; altre versioni sono descritte con fa00
const WRITE = uuid("fa02");
const NOTIFY = uuid("fa03");
const CHUNK = 180; // sta nel limite di iPhone e Mac (MTU 185), oltre che di Android e Windows

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (d) => Array.from(d, (b) => b.toString(16).padStart(2, "0")).join(" ");
const limit = (p, ms, text) => {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(text)), ms); })]).finally(() => clearTimeout(t));
};

export const supported = () => typeof navigator !== "undefined" && !!navigator.bluetooth;

export class Panel extends EventTarget {
  device = null;
  model = null;
  #write = null;
  #inbox = [];
  #wake = null;
  #queue = Promise.resolve();
  #connecting = null;
  #left = false; // scollegato apposta: niente nuovi tentativi
  #safe = false; // true: ogni pacchetto con risposta, più lento ma sicuro

  get connected() { return !!(this.#write && this.device?.gatt?.connected); }
  get name() { return this.device?.name || "Pannello"; }

  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  #log(text) { this.#emit("log", text); }

  /** La prima volta va chiamata da un clic: il browser mostra l'elenco dei pannelli. */
  connect() {
    if (this.connected) return Promise.resolve();
    if (!this.#connecting) this.#left = false;
    this.#connecting ??= this.#open().finally(() => { this.#connecting = null; });
    return this.#connecting;
  }

  async #open() {
    if (!supported()) throw new Error("Questo browser non può usare il Bluetooth");
    if (!this.device) {
      this.device = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: "LED_BLE" }], optionalServices: SERVICES });
      this.device.addEventListener("gattserverdisconnected", () => {
        this.#write = null;
        this.#log("collegamento chiuso");
        this.#emit("state");
      });
    }
    this.#emit("state", "connecting");
    try {
      await limit(this.#setup(), 25000, "Il pannello non risponde: è acceso e libero da altre app?");
    } catch (e) {
      this.close();
      throw e;
    }
    this.#emit("state");
  }

  async #setup() {
    this.#log("mi collego a " + this.name);
    const server = await this.device.gatt.connect();
    let service = null;
    for (const s of SERVICES) {
      try { service = await server.getPrimaryService(s); break; } catch { /* provo l'altro */ }
    }
    if (!service) throw new Error("Questo dispositivo usa un protocollo diverso");
    const write = await service.getCharacteristic(WRITE);
    const notify = await service.getCharacteristic(NOTIFY);
    notify.addEventListener("characteristicvaluechanged", (e) => {
      const v = e.target.value;
      const d = new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();
      this.#log("← " + hex(d));
      this.#inbox.push(d);
      this.#wake?.();
    });
    await notify.startNotifications();
    this.#write = write;
    this.#inbox = [];
    await this.#put(hello());
    this.model = await this.#wait(modelCode, 4000);
    this.#log(this.model === null ? "modello non dichiarato, continuo" : "modello " + this.model);
  }

  close() {
    this.#write = null;
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
    this.#emit("state");
  }

  /** Scollega per scelta di chi usa la pagina: un invio in corso si ferma e non riprova. */
  leave() {
    this.#left = true;
    this.close();
  }

  /** Dimentica il pannello: al prossimo collegamento si sceglie di nuovo. */
  forget() {
    this.leave();
    this.device = null;
  }

  async #wait(pick, ms) {
    const end = Date.now() + ms;
    for (;;) {
      while (this.#inbox.length) {
        const r = pick(this.#inbox.shift());
        if (r !== null) return r;
      }
      if (!this.connected) throw new Error("Collegamento interrotto");
      const left = end - Date.now();
      if (left <= 0) return null;
      await new Promise((r) => { this.#wake = r; setTimeout(r, Math.min(left, 500)); });
    }
  }

  async #put(msg) {
    const c = this.#write;
    if (!c) throw new Error("Collegamento interrotto");
    for (let i = 0; i < msg.length; i += CHUNK) {
      const part = msg.slice(i, i + CHUNK);
      if (this.#safe && c.writeValueWithResponse) await c.writeValueWithResponse(part);
      else if (!this.#safe && c.writeValueWithoutResponse) await c.writeValueWithoutResponse(part);
      else await c.writeValue(part);
      if (!this.#safe && msg.length > CHUNK) await sleep(4); // lascia svuotare la coda del sistema
    }
  }

  #serial(job) {
    const run = this.#queue.then(job);
    this.#queue = run.catch(() => {});
    return run;
  }

  /** Comando breve (accensione, luminosità, orologio…). Senza conferma non è un errore. */
  command(msg, wait = 1500) {
    return this.#serial(async () => {
      await this.connect();
      this.#inbox = [];
      this.#log("→ " + hex(msg));
      await this.#put(msg);
      return this.#wait(ackStatus, wait);
    });
  }

  /** Spedisce un file già diviso in messaggi, aspettando la conferma di ognuno. before(i) può ritardare il blocco i. */
  upload(messages, progress = () => {}, before = async () => {}) {
    return this.#serial(async () => {
      await this.connect();
      try {
        await this.#upload(messages, progress, before);
      } catch (e) {
        if (this.#safe || this.#left || !this.device) throw e;
        // Un pacchetto perso lascia il pannello a metà: ricomincio da capo in modo sicuro.
        this.#log("invio veloce fallito (" + e.message + "): riprovo in modo sicuro");
        this.#safe = true;
        this.close();
        await sleep(600);
        await this.connect();
        await this.#upload(messages, progress, before);
      }
    });
  }

  async #upload(messages, progress, before) {
    let last = null;
    for (let i = 0; i < messages.length; i++) {
      await before(i);
      this.#inbox = [];
      this.#log(`→ blocco ${i + 1}/${messages.length}, ${messages[i].length} byte`);
      await this.#put(messages[i]);
      last = await this.#wait(ackStatus, 8000);
      if (last === null) throw new Error("Il pannello non ha confermato");
      progress((i + 1) / messages.length);
    }
    if (last !== 3 && (await this.#wait((d) => (ackStatus(d) === 3 ? 3 : null), 8000)) === null) throw new Error("Il pannello non ha confermato la fine dell'invio");
  }
}
