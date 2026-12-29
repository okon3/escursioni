// Scarica in raw/nomi/ i nomi di cime, paesi, passi, rifugi, laghi e luoghi noti: OpenStreetMap, dal servizio Postpass di Geofabrik.
// Si chiedono gli stessi riquadri interi di un grado del rilievo: chi li serve non può ricavarne dove passano le tracce.
import { mkdir, readdir, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { TILES } from './fetch-relief.mjs';

const OUT = new URL('../raw/nomi/', import.meta.url), SERVER = 'https://postpass.geofabrik.de/api/interpreter';
// Un nome generico, senza niente di personale.
const AGENT = 'personal-map-labels/1.0 (non-commercial, a few cached one-degree boxes)';
export const namesFile = ([lat, lon]) => `${lat}-${lon}.json`;

// Un luogo costruito interessa solo se è noto: ha una voce su Wikidata.
const is = (key, ...values) => `tags->>'${key}' IN (${values.map((v) => `'${v}'`).join(', ')})`;
const HUT = is('tourism', 'alpine_hut', 'wilderness_hut'), OLD = is('historic', 'castle', 'monastery', 'ruins', 'archaeological_site', 'fort', 'tower', 'monument'), known = (what) => `(${what} AND tags ? 'wikidata')`;
const POINTS = [is('place', 'city', 'town', 'village', 'hamlet'), is('natural', 'peak', 'volcano', 'saddle'), is('mountain_pass', 'yes'), HUT, is('waterway', 'waterfall'),
  known(OLD), known(is('tourism', 'attraction', 'viewpoint')), known(is('natural', 'cave_entrance', 'arch', 'rock')), known(is('amenity', 'place_of_worship'))];
const AREAS = [HUT, is('natural', 'water'), known(OLD), known(is('tourism', 'attraction')), known(is('amenity', 'place_of_worship'))];

async function ask(table, what, [lat, lon]) {
  const query = `SELECT osm_id, tags, ST_Envelope(geom) AS geom FROM ${table} WHERE tags ? 'name' AND (${what.join(' OR ')}) AND geom && ST_MakeEnvelope(${lon}, ${lat}, ${lon + 1}, ${lat + 1}, 4326)`;
  for (let attempt = 1; ; attempt++) {
    try {
      const answer = await fetch(SERVER, { method: 'POST', headers: { 'User-Agent': AGENT }, body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(90_000) });
      if (!answer.ok) throw new Error(`Postpass risponde ${answer.status}: ${(await answer.text()).slice(0, 120)}`);
      return (await answer.json()).features;
    } catch (error) {
      if (attempt === 5) throw error;
      console.log(`${namesFile([lat, lon])}: ${error.message}, riprovo`);
      await new Promise((done) => setTimeout(done, 5000 * attempt));
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir(OUT, { recursive: true });
  const present = new Set(await readdir(OUT));
  for (const tile of TILES.filter((t) => !present.has(namesFile(t)))) {
    const points = (await ask('postpass_point', POINTS, tile)).map(({ properties: { tags }, geometry: { coordinates: [lon, lat] } }) => ({ lat, lon, tags }));
    const areas = (await ask('postpass_polygon', AREAS, tile)).filter((f) => f.geometry.type === 'Polygon').map(({ properties: { tags }, geometry: { coordinates: [ring] } }) => {
      const lats = ring.map((p) => p[1]), lons = ring.map((p) => p[0]);
      return { bounds: { minlat: Math.min(...lats), minlon: Math.min(...lons), maxlat: Math.max(...lats), maxlon: Math.max(...lons) }, tags };
    });
    const file = new URL(namesFile(tile), OUT), part = new URL(`${file.href}.part`);
    await writeFile(part, JSON.stringify([...points, ...areas]));
    await rename(part, file);
    console.log(`${namesFile(tile)}: ${points.length} punti, ${areas.length} aree`);
    await new Promise((done) => setTimeout(done, 1500)); // è un servizio gratuito: con calma
  }
}
