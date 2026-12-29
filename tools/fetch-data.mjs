// Scarica da Garmin le uscite a piedi e i loro file originali, in raw/ (fuori dal repository).
// Si può rilanciare quando si vuole: scarica solo quello che manca.

import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { connect } from './garmin.mjs';
import { prepare } from './hide.mjs';

// "other" c'è perché fino al 2021 molte escursioni sono state registrate come "Altro".
// Cosa tenere davvero si decide dopo, leggendo le tracce.
const TYPES = new Set(['hiking', 'walking', 'other']);
/** Una corsa conta quando è un'escursione: con il GPS, più di 5 km e più di 100 m di salita. Bici e altri sport no: qui si va a piedi. */
const isOuting = ({ activityType, startLatitude, distance, elevationGain }) => TYPES.has(activityType?.typeKey) || (/running$/.test(activityType?.typeKey) && startLatitude != null && distance > 5000 && elevationGain > 100);

const RAW = new URL('../raw/', import.meta.url);
const LIST = new URL('activities.json', RAW), REST = new URL('altre.json', RAW);

/** Scrive in un file provvisorio e poi lo rinomina: un'interruzione non lascia file a metà. */
async function save(url, content) {
  const draft = new URL(`${url.href}.part`);
  await writeFile(draft, content);
  await rename(draft, url);
}

await mkdir(RAW, { recursive: true });
const garmin = await connect();

const wanted = [], rest = []; // quelle degli altri sport servono solo al resoconto di build-data.mjs
let seen = 0;
for await (const activity of garmin.activities()) {
  seen++;
  if (!isOuting(activity)) {
    rest.push({ name: activity.activityName, type: activity.activityType?.typeKey, start: activity.startTimeLocal, distance: activity.distance ?? 0, duration: activity.duration ?? 0, up: activity.elevationGain ?? 0, located: activity.startLatitude != null });
    continue;
  }
  wanted.push({
    id: activity.activityId,
    name: activity.activityName,
    type: activity.activityType.typeKey,
    start: activity.startTimeLocal,
    startGMT: activity.startTimeGMT,
    distance: activity.distance,
    duration: activity.duration,
    moving: activity.movingDuration,
    up: activity.elevationGain,
    down: activity.elevationLoss,
    low: activity.minElevation,
    high: activity.maxElevation,
    located: activity.startLatitude != null,
  });
}
if (!wanted.length) throw new Error(`Nessuna uscita su ${seen} attività: l'elenco vecchio resta com'è.`);

const before = await readFile(LIST, 'utf8').then(JSON.parse, () => []);
await save(LIST, JSON.stringify(wanted, null, 1));
await save(REST, JSON.stringify(rest, null, 1));

const present = new Set(await readdir(RAW));
const missing = wanted.filter((activity) => !present.has(`${activity.id}.zip`));
const failed = [];
for (const [index, activity] of missing.entries()) {
  try {
    const file = await garmin.original(activity.id);
    if (file.length < 22 || file.readUInt16LE(0) !== 0x4b50) throw new Error('non è uno ZIP');
    await save(new URL(`${activity.id}.zip`, RAW), file);
  } catch (error) {
    failed.push(`${activity.start} ${activity.name}: ${error.message}`);
  }
  if ((index + 1) % 10 === 0) console.log(`${index + 1} di ${missing.length}`);
  await new Promise((done) => setTimeout(done, 700)); // con calma: i limiti di Garmin non sono pubblicati
}

await prepare(garmin);

const gone = before.filter((old) => !wanted.some((activity) => activity.id === old.id));
console.log(`${seen} attività su Garmin, ${wanted.length} da mettere sulla mappa, ${missing.length - failed.length} file nuovi in ${fileURLToPath(RAW)}`);
if (gone.length) console.log(`Non ci sono più su Garmin: ${gone.map((old) => `${old.start} ${old.name}`).join('; ')}`);
if (failed.length) {
  console.log(`Non scaricati, rilancia per riprovare:\n  ${failed.join('\n  ')}`);
  process.exitCode = 1;
}
