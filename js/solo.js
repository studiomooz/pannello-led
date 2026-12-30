// Orologio che va avanti senza telefono: una GIF con un fotogramma al minuto, preparata in anticipo.
const MIN = 60000;

/** draw(data) disegna un fotogramma. La durata totale è esatta: il primo minuto, incompleto, si completa in fondo. */
export function soloClock(draw, start, hours) {
  const first = MIN - (start % MIN), frames = [draw(new Date(start))], delays = [first], n = hours * 60;
  for (let i = 1; i < n; i++) { frames.push(draw(new Date(start - (start % MIN) + i * MIN))); delays.push(MIN); }
  if (first < MIN) { frames.push(draw(new Date(start - (start % MIN) + n * MIN))); delays.push(MIN - first); }
  return { frames, delays };
}
