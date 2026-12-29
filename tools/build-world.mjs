// Il mondo in bianco e nero, in site/dati/mondo/: rilievo ombreggiato a tasselli di 512 punti, dalle quote in raw/mondo/.
// La luce e i toni sono gli stessi del terreno a colori (site/codice/terreno.js, funzione `paper`): i due si sfumano l'uno nell'altro.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import sharp from 'sharp';
import { BOTTOM, column, COVER, row, TOP } from './fetch-world.mjs';
import { italy } from './istat.mjs';

const RAW = new URL('../raw/mondo/', import.meta.url), LINES = new URL('../raw/confini/', import.meta.url), OUT = new URL('../site/dati/mondo/', import.meta.url);
const RULES = 3, SIZE = 512, PAD = 26, AROUND = 40075016.7;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** I tasselli del sito, livello per livello, come rettangoli [colonna, riga, colonna, riga] compresi. */
export const RANGES = (() => {
  const levels = [];
  COVER.forEach(({ zoom, boxes }, i) => {
    for (let z = i ? COVER[i - 1].zoom : 0; z < zoom; z++) levels[z] = boxes.map(([s, w, n, e]) => [Math.floor(column(w, z)), Math.floor(row(n, z)), Math.min(2 ** z - 1, Math.floor(column(e, z) - 1e-9)), Math.floor(row(s, z) - 1e-9)]);
  });
  return levels;
})();
const listed = () => { const all = new Map(); RANGES.forEach((boxes, z) => { for (const [c0, r0, c1, r1] of boxes) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) all.set(`${z}-${c}-${r}`, [z, c, r]); }); return all; };

// ---------------------------------------------------------------- quote

const held = new Map();
/** Quote di un tassello di 256 punti. Se non c'è, dai quattro più fini; se mancano anche quelli, dal più largo. */
async function heights(zoom, c, r) {
  const wrap = 2 ** zoom;
  c = (c + wrap) % wrap; r = clamp(r, 0, wrap - 1);
  const name = `${zoom}-${c}-${r}`;
  if (held.has(name)) return held.get(name);
  if (held.size > 420) for (const old of [...held.keys()].slice(0, 140)) held.delete(old);
  const job = (async () => {
    const file = new URL(`${name}.png`, RAW), out = new Float32Array(65536);
    if (existsSync(file)) {
      const { data, info } = await sharp(readFileSync(file)).raw().toBuffer({ resolveWithObject: true });
      for (let i = 0, k = info.channels; i < 65536; i++) out[i] = data[i * k] * 256 + data[i * k + 1] + data[i * k + 2] / 256 - 32768;
      return out;
    }
    // Sotto al primo livello scaricato c'è tutto il mondo; dove non è arrivato niente (l'Antartide) resta quota zero.
    const deepest = COVER[0].zoom, both = (l) => [[c, r], [((c + 1) << (l.zoom - zoom)) - 1, ((r + 1) << (l.zoom - zoom)) - 1]].every(([x, y], i) => existsSync(new URL(`${l.zoom}-${i ? x : x << (l.zoom - zoom)}-${i ? y : y << (l.zoom - zoom)}.png`, RAW)));
    if (zoom === deepest) return out;
    const finer = zoom < deepest || COVER.some((l) => l.zoom > zoom && both(l));
    if (finer) {
      for (let k = 0; k < 4; k++) {
        const part = await heights(zoom + 1, c * 2 + (k & 1), r * 2 + (k >> 1)), ox = (k & 1) * 128, oy = (k >> 1) * 128;
        for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const at = y * 512 + x * 2; out[(oy + y) * 256 + ox + x] = (part[at] + part[at + 1] + part[at + 256] + part[at + 257]) / 4; }
      }
      return out;
    }
    const wide = await heights(zoom - 1, c >> 1, r >> 1), ox = (c & 1) * 128, oy = (r & 1) * 128;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const u = clamp(ox + x / 2 - 0.25, 0, 254.99), v = clamp(oy + y / 2 - 0.25, 0, 254.99), i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, at = j * 256 + i;
      out[y * 256 + x] = (wide[at] * (1 - fx) + wide[at + 1] * fx) * (1 - fy) + (wide[at + 256] * (1 - fx) + wide[at + 257] * fx) * fy;
    }
    return out;
  })();
  held.set(name, job);
  return job;
}

// ---------------------------------------------------------------- acqua

/** I lati dei poligoni, in frazioni di mondo, divisi per fasce di latitudine. */
const BANDS = 512;
function edges(rings) {
  const bands = Array.from({ length: BANDS }, () => []);
  for (const ring of rings) for (let i = 1; i < ring.length; i++) {
    const [a, b] = [ring[i - 1], ring[i]].map(([lat, lon]) => [column(lon, 0), row(clamp(lat, -85, 85), 0)]);
    if (a[1] === b[1]) continue;
    for (let k = Math.max(0, Math.floor(Math.min(a[1], b[1]) * BANDS)); k <= Math.min(BANDS - 1, Math.floor(Math.max(a[1], b[1]) * BANDS)); k++) bands[k].push(a[0], a[1], b[0], b[1]);
  }
  return bands.map((b) => Float64Array.from(b));
}
const natural = (name) => edges(JSON.parse(readFileSync(new URL(name, LINES), 'utf8')).features.flatMap(({ geometry: g }) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat()).map((ring) => ring.map(([lon, lat]) => [lat, lon])));
/** Quanta parte di ogni punto sta dentro i poligoni. */
function cover(bands, x0, y0, pixel, n) {
  const out = new Float32Array(n * n), FINE = 4;
  for (let y = 0; y < n; y++) for (let k = 0; k < FINE; k++) {
    const at = y0 + (y + (k + 0.5) / FINE) * pixel, band = bands[Math.floor(at * BANDS)], cuts = [];
    if (!band) continue;
    for (let i = 0; i < band.length; i += 4) if (band[i + 1] > at !== band[i + 3] > at) cuts.push((band[i] + ((at - band[i + 1]) / (band[i + 3] - band[i + 1])) * (band[i + 2] - band[i]) - x0) / pixel);
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const a = clamp(cuts[i], 0, n), b = clamp(cuts[i + 1], 0, n);
      for (let x = Math.floor(a); x < b; x++) out[y * n + x] += (Math.min(b, x + 1) - Math.max(a, x)) / FINE;
    }
  }
  return out;
}
function blur(from, n, reach) {
  const mid = new Float32Array(n * n), to = new Float32Array(n * n), w = reach * 2 + 1, at = (v) => clamp(v, 0, n - 1);
  for (let y = 0; y < n; y++) { let sum = 0; for (let x = -reach; x <= reach; x++) sum += from[y * n + at(x)]; for (let x = 0; x < n; x++) { mid[y * n + x] = sum / w; sum += from[y * n + at(x + reach + 1)] - from[y * n + at(x - reach)]; } }
  for (let x = 0; x < n; x++) { let sum = 0; for (let y = -reach; y <= reach; y++) sum += mid[at(y) * n + x]; for (let y = 0; y < n; y++) { to[y * n + x] = sum / w; sum += mid[at(y + reach + 1) * n + x] - mid[at(y - reach) * n + x]; } }
  return to;
}

// ---------------------------------------------------------------- disegno

const SUN = [-0.62, 0.62, 0.58].map((v) => v / Math.hypot(0.62, 0.62, 0.58));
/** Il tono di carta di un punto: la stessa formula sta nello shader del terreno a colori. */
export function paper(gx, gy, hollow, h) {
  const l = Math.hypot(gx * 1.35, gy * 1.35, 1), light = (-gx * 1.35 * SUN[0] - gy * 1.35 * SUN[1] + SUN[2]) / l;
  return (0.8 + 0.09 * Math.min(1, Math.max(0, h) / 2600)) * (0.5 + 0.66 * step(-0.15, 0.95, light)) * (1 + 0.2 * hollow);
}
const SEA = 0.945;

let land, lakes, home;
async function tile([z, c, r]) {
  land ??= natural('ne_land_10m.geojson'); lakes ??= natural('ne_lakes_10m.geojson');
  const zoom = z + 1, n = SIZE + 2 * PAD, h = new Float32Array(n * n), left = c * SIZE - PAD, up = r * SIZE - PAD;
  for (let tr = Math.floor(up / 256); tr * 256 < up + n; tr++) for (let tc = Math.floor(left / 256); tc * 256 < left + n; tc++) {
    const part = await heights(zoom, tc, tr);
    for (let y = Math.max(0, tr * 256 - up); y < Math.min(n, (tr + 1) * 256 - up); y++) { const x0 = Math.max(0, tc * 256 - left), x1 = Math.min(n, (tc + 1) * 256 - left), from = (y + up - tr * 256) * 256 + x0 + left - tc * 256; h.set(part.subarray(from, from + x1 - x0), y * n + x0); }
  }
  const pixel = 1 / (2 ** z * SIZE), ground = cover(land, left * pixel, up * pixel, pixel, n), lake = cover(lakes, left * pixel, up * pixel, pixel, n);
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (r + 0.5) / 2 ** z))), cell = AROUND * pixel * Math.cos(lat), raise = Math.max(1, (cell / 60) ** 0.5);
  // Da vicino la costa di Natural Earth è troppo grossolana. In Italia si usa quella dell'Istat; fuori si guarda la quota, e Natural Earth decide solo dove la quota inganna.
  if (z >= 8) home ??= edges(italy().regions.flatMap((r) => r.rings));
  const mine = z >= 8 ? cover(home, left * pixel, up * pixel, pixel, n) : null;
  const close = z >= 8, sure = close ? blur(ground, n, clamp(Math.round(2000 / cell), 1, PAD - 2)) : ground, pond = close ? blur(lake, n, clamp(Math.round(700 / cell), 1, PAD - 2)) : lake;
  const soft = blur(h, n, 9), tight = blur(h, n, 3), out = Buffer.alloc(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const at = (y + PAD) * n + x + PAD, H = h[at];
    let water;
    if (close) {
      let flat = pond[at] > 0.02;
      for (let j = -1; j <= 1 && flat; j++) for (let i = -1; i <= 1 && flat; i++) flat = Math.abs(h[at + j * n + i] - H) < 0.02;
      water = Math.max(Math.min(1 - mine[at], sure[at] > 0.985 ? 0 : sure[at] < 0.015 ? 1 : step(0.6, -0.4, H)), flat ? 1 : 0);
    } else water = Math.max(1 - ground[at], lake[at]);
    const gx = ((h[at + 1] - h[at - 1]) / (2 * cell)) * raise, gy = ((h[at - n] - h[at + n]) / (2 * cell)) * raise;
    const hollow = clamp(((H - soft[at]) / (cell * 5) + (H - tight[at]) / (cell * 2)) * raise * 0.55, -1, 1);
    const bed = SEA + clamp((-gx + gy) * 0.05, -0.05, 0.03) - 0.03 * step(-200, -5000, H);
    out[y * SIZE + x] = Math.round(255 * clamp(paper(gx, gy, hollow, H) * (1 - water) + (lake[at] > 0.3 || H > 0 ? SEA : bed) * water, 0, 1));
  }
  const image = await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 1 } }).webp({ quality: 78, effort: 4 }).toBuffer();
  await writeFile(new URL(`${z}-${c}-${r}.webp`, OUT), image);
  return image.length;
}

if (!isMainThread && workerData?.world) {
  parentPort.on('message', async (jobs) => { try { let size = 0; for (const job of jobs) size += await tile(job); parentPort.postMessage({ size }); } catch (error) { parentPort.postMessage({ error: error.stack }); } });
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const start = Date.now(), only = process.argv[2]?.split(',').map(Number), before = existsSync(new URL('indice.json', OUT)) ? JSON.parse(readFileSync(new URL('indice.json', OUT), 'utf8')) : {};
  if (before.rules !== RULES) await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  const all = listed(), present = new Set(await readdir(OUT));
  for (const file of present) if (file !== 'indice.json' && !all.has(file.replace('.webp', ''))) await rm(new URL(file, OUT));
  const jobs = [...all].filter(([name, [z]]) => !present.has(`${name}.webp`) && (!only || only.includes(z))).map(([, job]) => job), groups = new Map();
  // Tasselli vicini insieme: leggono le stesse quote.
  for (const [z, c, r] of jobs) { const k = `${z}-${c >> 2}-${r >> 2}`; (groups.get(k) ?? groups.set(k, []).get(k)).push([z, c, r]); }
  const queue = [...groups.values()];
  let size = 0;
  if (queue.length) await Promise.all(Array.from({ length: Math.min(queue.length, clamp(availableParallelism() >> 1, 1, 8)) }, async () => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { world: true } });
    for (let job; (job = queue.shift()); ) {
      const answer = await new Promise((yes, no) => { worker.removeAllListeners(); worker.once('message', yes); worker.once('error', no); worker.postMessage(job); });
      if (answer.error) { await worker.terminate(); throw new Error(answer.error); }
      size += answer.size;
    }
    await worker.terminate();
  }));
  await writeFile(new URL('indice.json', OUT), JSON.stringify({ rules: RULES, size: SIZE, top: TOP, bottom: BOTTOM, levels: RANGES }));
  if (jobs.length) console.log(`Mondo: ${jobs.length} tasselli, ${(size / 1e6).toFixed(1)} MB, ${Math.round((Date.now() - start) / 1000)} s`);
}
