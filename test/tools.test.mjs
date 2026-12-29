import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { distance, plane, shift, utm } from '../tools/geo.mjs';
import { clean, climb } from '../tools/tracks.mjs';
import { readBuilt } from '../tools/built.mjs';

const near = (a, b, most) => assert.ok(Math.abs(a - b) <= most, `${a} invece di ${b}`);
const HERE = { lat: 44.2, lon: 11 };
/** Una camminata verso est, un punto ogni 10 m e 10 secondi. */
const walk = (count, from = 0) => Array.from({ length: count }, (_, i) => ({ ...shift(HERE, (from + i) * 10, 0), t: (from + i) * 10 }));

test('distanze e piano: andata e ritorno', () => {
  near(distance(HERE, shift(HERE, 300, 400)), 500, 0.5);
  const flat = plane(HERE), there = flat.from(1234, -567);
  near(flat.to(there)[0], 1234, 1e-6);
  near(flat.to(there)[1], -567, 1e-6);
});

test('UTM: punti con coordinate pubblicate', () => {
  // CN Tower, l'esempio di Wikipedia. Sul meridiano centrale l'est è 500 km, e all'equatore il nord è zero.
  const [e, n] = utm(43 + 38 / 60 + 33.24 / 3600, -(79 + 23 / 60 + 13.7 / 3600), 17);
  near(e, 630084, 1); near(n, 4833438, 1);
  assert.deepEqual(utm(0, 9, 32).map(Math.round), [500000, 0]);
  near(utm(45, 9, 32)[1], 4982950.4, 1);
});

test('dislivello: conta le salite vere, non le oscillazioni', () => {
  near(climb([0, 100, 0, 100], 5).up, 200, 0);
  near(climb([0, 100, 0, 100], 5).down, 100, 0);
  assert.equal(climb([10, 12, 9, 12, 10, 13], 5).up, 0);
  near(climb([0, 50, 47, 100], 5).up, 100, 0);
});

test('tracce: un punto impazzito si scarta', () => {
  const points = walk(40);
  points.splice(20, 0, { ...shift(HERE, 200, 5000), t: 195 });
  const parts = clean(points);
  assert.equal(parts.length, 1);
  near(parts[0].reduce((sum, p, i) => sum + (i ? distance(parts[0][i - 1], p) : 0), 0), 390, 2);
});

test('tracce: dove manca un pezzo, funivia o GPS spento, si spezzano', () => {
  const later = walk(40, 300).map((p) => ({ ...p, t: p.t - 2000 }));
  assert.equal(clean([...walk(40), ...later]).length, 2);
});

const has = existsSync(new URL('../site/dati/uscite.json', import.meta.url)) && existsSync(new URL('../raw/activities.json', import.meta.url));
test('ogni uscita del sito ha i numeri che mostra Garmin', { skip: has ? false : 'mancano i dati' }, () => {
  const garmin = JSON.parse(readFileSync(new URL('../raw/activities.json', import.meta.url), 'utf8')), { outings } = readBuilt();
  let shown = 0, all = 0;
  for (const o of outings) {
    const a = garmin.find((x) => x.start.startsWith(o.month) && Math.abs(x.distance / 1000 - o.km) < 0.051 && Math.abs(x.duration / 3600 - o.hours) < 0.043);
    assert.ok(a, `${o.name}, ${o.month}: non la trovo in Garmin`);
    if (o.month >= '2022') near(o.up, a.up ?? 0, 6);          // con il barometro vale il numero dell'orologio
    for (const line of o.lines) shown += (line.length - 1) * 0.012;
    all += o.km;
  }
  assert.ok(shown <= all && shown > all * 0.85, `sulla mappa ${shown.toFixed(1)} km su ${all.toFixed(1)}`);
});

test('i passaggi non superano mai il numero di uscite della zona', { skip: has ? false : 'mancano i dati' }, () => {
  const { outings, regions } = readBuilt();
  regions.forEach((_, i) => {
    const here = outings.filter((o) => o.region === i);
    for (const o of here) for (const p of o.lines.flat()) assert.ok(p.rank >= 1 && p.rank <= here.length && p.inSeason <= p.rank + 0.13);
  });
});
