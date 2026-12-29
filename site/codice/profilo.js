// Il profilo di un'uscita: distanza e quota, dai punti pubblicati. Il terreno ha i colori della sua quota, il filo del sentiero quelli dei passaggi.
const GROUND = [[0, 117, 186, 163], [500, 148, 201, 145], [1100, 201, 219, 153], [1900, 242, 222, 153], [2800, 240, 191, 153]];
export const HEAT = [[1, 241, 51, 33], [2.4, 204, 9, 51], [4.4, 133, 4, 69], [6.8, 61, 3, 64]]; // gli stessi rossi di terreno.js
export function blend(stops, v) {
  let i = 1;
  while (i < stops.length - 1 && v > stops[i][0]) i++;
  const [a, b] = [stops[i - 1], stops[i]], t = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0])));
  return `rgb(${[1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * t)).join(' ')})`;
}

const known = new Map();
/** I punti dell'uscita in ordine: distanza, quota, passaggi e posto sulla mappa. Dove la traccia è interrotta resta un vuoto. */
export function course({ points }, o) {
  if (known.has(o.index)) return known.get(o.index);
  const list = [];
  let d = 0, low = Infinity, high = -Infinity, last = null;
  for (const line of o.lines) for (let i = line.first; i < line.first + line.count; i++) {
    const [x, y, h, rank] = points.subarray(i * 5, i * 5 + 4);
    if (last) d += Math.hypot(x - last.x, y - last.y);
    list.push(last = { d, h, rank, x, y, start: i === line.first });
    low = Math.min(low, h); high = Math.max(high, h);
  }
  const it = { list, long: d, low, high };
  known.set(o.index, it);
  return it;
}

/** Disegna un profilo, da sinistra e con il piede a `foot`: `wide` pixel per metro in orizzontale, `tall` in verticale. */
export function drawCourse(c, { list, low }, { foot, wide, tall, ground }) {
  const px = (p) => p.d * wide, py = (p) => foot - ground - (p.h - low) * tall, runs = [];
  list.forEach((p, i) => { if (p.start && (!i || px(p) - px(list[i - 1]) > 3)) { runs.push([p]); return; } const run = runs.at(-1), next = list[i + 1]; if (px(p) - px(run.at(-1)) > 0.45 || !next || next.start) run.push(p); });
  const top = Math.max(...list.map((p) => p.h)), shade = c.createLinearGradient(0, foot - ground - (top - low) * tall, 0, foot);
  for (let i = 0; i <= 8; i++) shade.addColorStop(i / 8, blend(GROUND, top - ((top - low) * i) / 8));
  c.lineJoin = c.lineCap = 'round';
  // Dove la traccia si interrompe il terreno continua, pallido: lì non si sa com'era.
  c.fillStyle = shade; c.globalAlpha = 0.28;
  for (let i = 1; i < runs.length; i++) { const a = runs[i - 1].at(-1), b = runs[i][0]; c.beginPath(); c.moveTo(px(a), foot); c.lineTo(px(a), py(a)); c.lineTo(px(b), py(b)); c.lineTo(px(b), foot); c.fill(); }
  for (const run of runs) {
    if (run.length < 2) continue;
    c.globalAlpha = 1;
    c.beginPath(); c.moveTo(px(run[0]), foot);
    for (const p of run) c.lineTo(px(p), py(p));
    c.lineTo(px(run.at(-1)), foot); c.closePath(); c.fillStyle = shade; c.fill();
    for (const [colour, wide] of [[() => '#fff', 3.2], [(q) => blend(HEAT, q.rank), 0]]) for (let i = 1; i < run.length; i++) { c.beginPath(); c.moveTo(px(run[i - 1]), py(run[i - 1])); c.lineTo(px(run[i]), py(run[i])); c.strokeStyle = colour(run[i]); c.lineWidth = 1.9 + Math.min(7, run[i].rank) * 0.35 + wide; c.stroke(); }
  }
}

/** Il punto del percorso più vicino a una distanza. */
export function nearest({ list }, d) {
  let a = 0, b = list.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (list[m].d < d) a = m; else b = m; }
  return d - list[a].d < list[b].d - d ? list[a] : list[b];
}

/** Prepara un canvas alla densità dello schermo e ne restituisce il pennello, in pixel di pagina. */
export function brush(canvas, w, h) {
  const ratio = Math.min(3, devicePixelRatio || 1), wide = Math.round(w * ratio), tall = Math.round(h * ratio);
  if (canvas.width !== wide || canvas.height !== tall) { canvas.width = wide; canvas.height = tall; }
  canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
  const c = canvas.getContext('2d');
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, w, h);
  return c;
}
