// Messaggi per i pannelli B.K. Light / iPixel Color (ACT1033, 64x16). Funzioni pure, senza Bluetooth.
// Ogni messaggio: lunghezza totale (2 byte LE), comando, modo, dati.

export const W = 64;
export const H = 16;
export const WINDOW = 12 * 1024; // byte di file per messaggio: il pannello conferma ogni finestra
export const MODEL_64x16 = 0x83;

const CRC = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

export function crc32(bytes, start = 0, end = bytes.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));

/** Sincronizza l'ora; il pannello risponde con il codice del modello (byte 4). */
export const hello = (d = new Date()) => Uint8Array.of(8, 0, 1, 0x80, d.getHours(), d.getMinutes(), d.getSeconds(), 0);
export const power = (on) => Uint8Array.of(5, 0, 7, 1, on ? 1 : 0);
export const brightness = (v) => Uint8Array.of(5, 0, 4, 0x80, clamp(v, 1, 100));
export const flip = (on) => Uint8Array.of(5, 0, 6, 0x80, on ? 2 : 0);
export const clock = (style, h24, date, d = new Date()) =>
  Uint8Array.of(11, 0, 6, 1, style, h24 ? 1 : 0, date ? 1 : 0, d.getFullYear() % 100, d.getMonth() + 1, d.getDate(), d.getDay() || 7);
/** Equalizzatore interno: 5 stili (0-4), 11 barre da 0 a 15. */
export const rhythm = (style, bars) => Uint8Array.of(16, 0, 1, 2, style, ...Array.from({ length: 11 }, (_, i) => clamp(bars[i] || 0, 0, 15)));
/** Riproduce a rotazione i contenuti salvati nelle memorie indicate. */
export const playSlots = (slots) => Uint8Array.of(6 + slots.length, 0, 8, 0x80, slots.length, 0, ...slots);

/** Divide un file PNG o GIF nei messaggi da spedire. slot 0 = mostra senza salvare, 1-100 = salva in memoria. */
export function fileMessages(file, slot = 0) {
  const gif = file[0] === 0x47;
  const crc = crc32(file);
  const out = [];
  for (let at = 0; at < file.length; at += WINDOW) {
    const part = file.subarray(at, at + WINDOW);
    const msg = new Uint8Array(15 + part.length);
    const v = new DataView(msg.buffer);
    v.setUint16(0, msg.length, true);
    msg[2] = gif ? 3 : 2;
    msg[4] = at === 0 ? 0 : 2;
    v.setUint32(5, file.length, true);
    v.setUint32(9, crc, true);
    msg[13] = gif ? 2 : 0;
    msg[14] = slot;
    msg.set(part, 15);
    out.push(msg);
  }
  return out;
}

/** Conferma: 5 byte, l'ultimo vale 0/1 (ricevuto, continua) o 3 (completo). null se non è una conferma. */
export const ackStatus = (d) => (d.length === 5 && d[0] === 5 && [0, 1, 3].includes(d[4]) ? d[4] : null);
export const modelCode = (d) => (d.length >= 5 && d[2] === 1 && d[3] === 0x80 ? d[4] : null);
