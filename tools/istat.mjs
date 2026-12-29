// Le regioni italiane dell'Istat: shapefile in metri UTM 32. Qui diventano latitudini e longitudini.
import { readFileSync } from 'node:fs';
import { utm } from './geo.mjs';
import { unzip } from './zip.mjs';

const RAW = new URL('../raw/confini/', import.meta.url);

/** Da metri UTM a latitudine e longitudine: si parte vicino e ci si avvicina con la funzione diretta. */
function unproject(e, n) {
  let lat = n / 111000, lon = 9 + (e - 500000) / (111320 * Math.cos((n / 111000) * (Math.PI / 180)));
  for (let k = 0; k < 6; k++) {
    const [E, N] = utm(lat, lon, 32), d = 1e-4, [e1, n1] = utm(lat + d, lon, 32), [e2, n2] = utm(lat, lon + d, 32);
    const a = (e1 - E) / d, b = (e2 - E) / d, c = (n1 - N) / d, f = (n2 - N) / d, det = a * f - b * c;
    lat += (f * (e - E) - b * (n - N)) / det; lon += (a * (n - N) - c * (e - E)) / det;
  }
  return [lat, lon];
}
/** Le regioni, con i loro contorni, e i confini tra una e l'altra. Coordinate [latitudine, longitudine]. */
export function italy() {
  const files = unzip(readFileSync(new URL('istat.zip', RAW))), find = (end) => [...files].find(([name]) => /\/?Reg\d+_g_WGS84/.test(name) && name.endsWith(end))[1];
  const shp = find('.shp'), dbf = find('.dbf'), regions = [];
  // Le colonne del .dbf: serve solo il nome.
  const head = dbf.readUInt16LE(8), wide = dbf.readUInt16LE(10);
  let from = 1, field;
  for (let at = 32; dbf[at] !== 13; at += 32) { const name = dbf.toString('latin1', at, at + 11).replace(/\0.*/, ''), size = dbf[at + 16]; if (name === 'DEN_REG') field = [from, size]; from += size; }
  for (let at = 100, i = 0; at < shp.length; i++) {
    const body = at + 8, parts = shp.readInt32LE(body + 36), points = shp.readInt32LE(body + 40), starts = Array.from({ length: parts }, (_, k) => shp.readInt32LE(body + 44 + k * 4)), first = body + 44 + parts * 4;
    const rings = starts.map((s, k) => Array.from({ length: (starts[k + 1] ?? points) - s }, (_, p) => [shp.readDoubleLE(first + (s + p) * 16), shp.readDoubleLE(first + (s + p) * 16 + 8)]));
    regions.push({ name: dbf.toString('utf8', head + i * wide + field[0], head + i * wide + field[0] + field[1]).trim(), rings });
    at = body + shp.readInt32BE(at + 4) * 2;
  }
  // Un lato in comune tra due regioni è un confine interno; gli altri sono coste e confini di Stato.
  const key = (a, b) => { const p = `${a[0].toFixed(1)},${a[1].toFixed(1)}`, q = `${b[0].toFixed(1)},${b[1].toFixed(1)}`; return p < q ? `${p};${q}` : `${q};${p}`; }, sides = new Map();
  regions.forEach((r, i) => { for (const ring of r.rings) for (let k = 1; k < ring.length; k++) { const s = key(ring[k - 1], ring[k]); sides.has(s) ? sides.get(s).add(i) : sides.set(s, new Set([i])); } });
  const lines = [];
  regions.forEach((r, i) => {
    for (const ring of r.rings) {
      let line = null;
      for (let k = 1; k < ring.length; k++) {
        const s = sides.get(key(ring[k - 1], ring[k]));
        if (s.size > 1 && Math.min(...s) === i) { if (!line) lines.push((line = [ring[k - 1]])); line.push(ring[k]); } else line = null;
      }
    }
  });
  const flat = (line) => line.map(([e, n]) => unproject(e, n));
  return { lines: lines.map(flat), regions: regions.map((r) => ({ name: r.name, rings: r.rings.map(flat) })) };
}
