// Scarica in raw/mondo/ il rilievo di tutto il mondo (Terrain Tiles, archivio pubblico su AWS) e in raw/confini/ i confini.
// Sempre riquadri fissi, larghi: chi li serve non può ricavarne dove passano le tracce.
import { mkdir, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { REGIONS } from './places.mjs';

const OUT = new URL('../raw/mondo/', import.meta.url), LINES = new URL('../raw/confini/', import.meta.url);
export const TOP = 85, BOTTOM = -60; // latitudini: più a sud c'è solo l'Antartide

const RAD = Math.PI / 180;
export const column = (lon, zoom) => ((lon + 180) / 360) * 2 ** zoom;
export const row = (lat, zoom) => (0.5 - Math.asinh(Math.tan(lat * RAD)) / (2 * Math.PI)) * 2 ** zoom;

/** Livello per livello, cosa serve: tutto il mondo largo, l'Europa, l'Italia con le Alpi, il nord, e le zone di places.mjs. [sud, ovest, nord, est] */
const wide = 0.15;
export const COVER = [
  { zoom: 6, boxes: [[BOTTOM, -180, TOP, 180]] },
  { zoom: 8, boxes: [[34.5, -11, 60, 32]] },
  { zoom: 10, boxes: [[36.4, 5, 48.7, 19]] },
  { zoom: 11, boxes: [[43.3, 7.9, 47.5, 14.4]] },
  { zoom: 12, boxes: REGIONS.map(({ box: [s, w, n, e] }) => [s - wide, w - wide, n + wide, e + wide]) },
];
/** I tasselli di un livello, allineati a due a due: il sito li usa a gruppi di quattro. Uno in più tutt'attorno, per le ombre sui bordi. */
export function tilesOf({ zoom, boxes }) {
  const all = new Map(), most = 2 ** zoom, even = (v, up) => (up ? Math.ceil(v / 2) * 2 : Math.floor(v / 2) * 2);
  for (const [south, west, north, east] of boxes) {
    const c0 = even(column(west, zoom)), c1 = even(column(east, zoom), true), r0 = even(row(north, zoom)), r1 = even(row(south, zoom), true);
    for (let r = Math.max(0, r0 - 1); r < Math.min(most, r1 + 1); r++) for (let c = Math.max(0, c0 - 1); c < Math.min(most, c1 + 1); c++) all.set(`${zoom}-${c}-${r}`, [zoom, c, r]);
  }
  return all;
}

const NATURAL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/', EUROSTAT = 'https://gisco-services.ec.europa.eu/distribution/v2/';
const FILES = {
  'ne_states_50m.geojson': `${NATURAL}ne_50m_admin_1_states_provinces_lines.geojson`, 'ne_land_10m.geojson': `${NATURAL}ne_10m_land.geojson`,
  'ne_lakes_10m.geojson': `${NATURAL}ne_10m_lakes.geojson`, 'ne_countries_50m.geojson': `${NATURAL}ne_50m_admin_0_countries.geojson`,
  'ne_places_10m.geojson': `${NATURAL}ne_10m_populated_places.geojson`, 'ne_peaks_10m.geojson': `${NATURAL}ne_10m_geography_regions_elevation_points.geojson`,
  'nuts_bn_01m.geojson': `${EUROSTAT}nuts/geojson/NUTS_BN_01M_2024_4326.geojson`, 'cntr_bn_01m.geojson': `${EUROSTAT}countries/geojson/CNTR_BN_01M_2024_4326.geojson`,
  'istat.zip': 'https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/2026/Limiti01012026_g.zip',
};

async function save(url, file) {
  for (let tries = 1; ; tries++) {
    try {
      const answer = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!answer.ok) throw Object.assign(new Error(`${answer.status} ${url}`), { gone: answer.status === 404 });
      const part = new URL(`${file.href}.part`);
      await writeFile(part, Buffer.from(await answer.arrayBuffer()));
      await rename(part, file);
      return;
    } catch (error) {
      if (tries === 5 || error.gone) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * tries));
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await Promise.all([mkdir(OUT, { recursive: true }), mkdir(LINES, { recursive: true })]);
  for (const [name, url] of Object.entries(FILES)) if (!(await stat(new URL(name, LINES)).catch(() => null))) await save(url, new URL(name, LINES));
  const present = new Set(await readdir(OUT)), todo = COVER.flatMap((level) => [...tilesOf(level)]).filter(([name]) => !present.has(`${name}.png`)), all = todo.length, start = Date.now();
  await Promise.all(Array.from({ length: 24 }, async () => {
    for (let job; (job = todo.shift()); ) {
      const [name, [zoom, c, r]] = job;
      await save(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${c}/${r}.png`, new URL(`${name}.png`, OUT));
    }
  }));
  if (all) console.log(`Rilievo del mondo: ${all} tasselli in ${Math.round((Date.now() - start) / 1000)} s`);
}
