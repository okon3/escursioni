// Legge i file originali e ne ricava tracce pulite.
import { readFile } from 'node:fs/promises';
import { Decoder, Stream } from '@garmin/fitsdk';
import { distance } from './geo.mjs';
import { unzip } from './zip.mjs';

const RAW = new URL('../raw/', import.meta.url);
const DEGREES = 180 / 2 ** 31;
const WALKING = 4, RUNNING = 7; // m/s: più veloce di così, in montagna, è un errore del GPS o una funivia.
const LONGEST = 200;  // m: oltre, tra un punto e l'altro non si sa dove si è passati.

function fromFit(body) {
  const { messages } = new Decoder(Stream.fromBuffer(body)).read();
  const points = (messages.recordMesgs ?? [])
    .filter((r) => r.positionLat != null && r.positionLong != null)
    .map((r) => ({ lat: r.positionLat * DEGREES, lon: r.positionLong * DEGREES, ele: r.enhancedAltitude ?? r.altitude ?? NaN, t: +r.timestamp / 1000 }));
  return { device: messages.fileIdMesgs?.[0]?.garminProduct ?? '', points };
}

function fromGpx(body) {
  const points = [];
  for (const [, head, inside] of body.toString('utf8').matchAll(/<trkpt([^>]*)>([\s\S]*?)<\/trkpt>/g)) {
    const lat = head.match(/\blat\s*=\s*["']([^"']+)/), lon = head.match(/\blon\s*=\s*["']([^"']+)/);
    if (!lat || !lon) continue;
    points.push({ lat: +lat[1], lon: +lon[1], ele: Number(inside.match(/<ele>([^<]+)/)?.[1] ?? NaN), t: Date.parse(inside.match(/<time>([^<]+)/)?.[1]) / 1000 });
  }
  return { device: 'gpx', points };
}

export async function readTrack(id) {
  for (const [name, body] of unzip(await readFile(new URL(`${id}.zip`, RAW)))) {
    if (/\.fit$/i.test(name)) return fromFit(body);
    if (/\.gpx$/i.test(name)) return fromGpx(body);
  }
  throw new Error(`${id}: nessun formato che so leggere`);
}

/** Toglie i punti impossibili e spezza la traccia dove manca un pezzo. Restituisce una lista di tratti. */
export function clean(points, run = false) {
  const fastest = run ? RUNNING : WALKING;
  const parts = [];
  let part = [], doubtful = [];
  const close = () => { if (part.length > 3) parts.push(part); part = []; };
  for (const p of points) {
    const last = part.at(-1);
    if (!last) { part.push(p); continue; }
    const far = distance(last, p), seconds = p.t - last.t;
    if (seconds <= 0 && far < 1) continue;
    const fine = far <= LONGEST && (far < 15 || far / Math.max(1, seconds) <= fastest);
    if (fine) { part.push(p); doubtful = []; continue; }
    // Un punto solo fuori posto si scarta. Se quelli dopo gli stanno vicino, la traccia riprende da lì.
    const before = doubtful.at(-1);
    if (before && distance(before, p) / Math.max(1, p.t - before.t) > fastest) doubtful = [];
    doubtful.push(p);
    if (doubtful.length >= 6) { close(); part = doubtful; doubtful = []; }
  }
  close();
  return parts;
}

/** Metri saliti, ignorando le oscillazioni più piccole di `least`. */
export function climb(heights, least) {
  let up = 0, down = 0, low = heights[0], high = heights[0], rising = null;
  for (const h of heights) {
    if (rising !== false && h > high) high = h;
    if (rising !== true && h < low) low = h;
    if (rising === null) {
      if (h - low >= least) { rising = true; high = h; }
      else if (high - h >= least) { rising = false; low = h; }
    } else if (rising && high - h >= least) { up += high - low; low = h; rising = false; }
    else if (!rising && h - low >= least) { down += high - low; high = h; rising = true; }
  }
  if (rising) up += high - low;
  if (rising === false) down += high - low;
  return { up, down };
}
