// Il mondo sotto a Sentiero: proiezione, tasselli, confini, e tracce e cime al posto giusto.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';
import sharp from 'sharp';
import { fromWorld, onWorld, square, toWorld, WORLD } from '../site/codice/proiezione.js';
import { readBuilt } from '../tools/built.mjs';
import { distance, plane } from '../tools/geo.mjs';

const root = new URL('../', import.meta.url), here = (path) => new URL(path, root), read = (path) => JSON.parse(readFileSync(here(path), 'utf8'));
const skip = ['site/dati/mondo/indice.json', 'site/dati/confini.gz', 'site/dati/luoghi.json', 'site/dati/uscite.json', 'raw/mondo'].every((p) => existsSync(here(p))) ? false : 'mancano i dati';

test('la proiezione va e torna, ed è in metri veri attorno all’Appennino', () => {
  for (const [lat, lon] of [[44.2, 11], [44.19, 10.7], [47, 8.65], [-33.9, 18.4], [64.1, -21.9]]) {
    const back = fromWorld(...toWorld(lat, lon));
    assert.ok(Math.abs(back[0] - lat) < 1e-9 && Math.abs(back[1] - lon) < 1e-9);
  }
  const a = { lat: 44.2, lon: 11 }, b = { lat: 44.25, lon: 11.08 }, [p, q] = [toWorld(a.lat, a.lon), toWorld(b.lat, b.lon)];
  assert.ok(Math.abs(Math.hypot(q[0] - p[0], q[1] - p[1]) / distance(a, b) - 1) < 0.001);
  // I tasselli di un livello coprono il mondo senza buchi.
  assert.ok(Math.abs(square(3, 5, 2).x + WORLD / 8 - square(3, 6, 2).x) < 1e-6 && Math.abs(square(3, 5, 2).y - (square(3, 5, 3).y + WORLD / 8)) < 1e-6);
});

test('tracce, cime e riquadri del rilievo finiscono dove dicono le loro coordinate', { skip }, () => {
  const info = read('site/dati/uscite.json'), built = readBuilt(), points = [], outings = info.outings.map((o, i) => {
    const lines = built.outings[i].lines.map((line) => { const first = points.length / 5; for (const p of line) points.push(p.x, p.y, p.h, p.rank, p.inSeason); return { first, count: line.length }; });
    const all = built.outings[i].lines.flat(), xs = all.map((p) => p.x), ys = all.map((p) => p.y);
    return { ...o, lines, box: all.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : null };
  });
  const before = structuredClone(info.regions);
  onWorld({ regions: info.regions, outings, points, records: [] });
  let worst = 0;
  outings.forEach((o, i) => o.lines.forEach((l, k) => built.outings[i].lines[k].forEach((p, n) => { const [x, y] = toWorld(p.lat, p.lon), at = (l.first + n) * 5; worst = Math.max(worst, Math.hypot(points[at] - x, points[at + 1] - y)); })));
  assert.ok(worst < 0.01, `una traccia è spostata di ${worst} m`);
  info.regions.forEach((r, i) => {
    const flat = plane({ lat: r.centre[0], lon: r.centre[1] }), old = before[i];
    old.peaks.forEach((p, k) => { const g = flat.from(...p.at); assert.ok(Math.hypot(...toWorld(g.lat, g.lon).map((v, j) => v - r.peaks[k].at[j])) < 0.01); });
    // Il riquadro curva: lo si controlla in cinque altezze, anche a metà strada.
    for (const v of [0, 0.25, 0.5, 0.8, 1]) { const g = flat.from(r.west, r.south + v * r.rows * r.cell), [x, y] = toWorld(g.lat, g.lon), s = r.sheet; assert.ok(Math.abs(s.rise[0] + v * (s.rise[1] + v * s.rise[2]) - y) < 2 && Math.abs(s.x - x) < 0.01, `${r.name}: il rilievo è fuori posto`); }
  });
});

test('il rilievo del mondo sta sotto alle cime giuste', { skip }, async () => {
  // Le quote in raw/mondo, lette dove la proiezione mette ogni cima, sono quelle della cima.
  for (const r of read('site/dati/uscite.json').regions) for (const p of r.peaks) {
    const g = plane({ lat: r.centre[0], lon: r.centre[1] }).from(...p.at), [x, y] = toWorld(g.lat, g.lon), all = square(0, 0, 0), side = WORLD / 4096;
    const c = Math.floor((x - all.x) / side), row = Math.floor((all.y + WORLD - y) / side), file = here(`raw/mondo/12-${c}-${row}.png`);
    assert.ok(existsSync(file), `${p.name}: manca il tassello`);
    const { data, info } = await sharp(readFileSync(file)).raw().toBuffer({ resolveWithObject: true }), s = square(12, c, row), u = ((x - s.x) / side) * 256, v = ((s.y + side - y) / side) * 256;
    let top = -1e9;
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const at = (Math.min(255, Math.max(0, Math.floor(v) + j)) * 256 + Math.min(255, Math.max(0, Math.floor(u) + i))) * info.channels; top = Math.max(top, data[at] * 256 + data[at + 1] + data[at + 2] / 256 - 32768); }
    assert.ok(Math.abs(top - p.metres) < 60, `${p.name}: ${Math.round(top)} invece di ${p.metres}`);
  }
});

test('ci sono tutti i tasselli dell’indice, in bianco e nero', { skip }, async () => {
  const { levels, size } = read('site/dati/mondo/indice.json'), files = new Set(readdirSync(here('site/dati/mondo/')));
  let count = 0;
  levels.forEach((boxes, z) => { for (const [c0, r0, c1, r1] of boxes) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { count++; assert.ok(files.has(`${z}-${c}-${r}.webp`), `manca ${z}-${c}-${r}`); } });
  assert.ok(count > 2500 && size === 512);
  for (const name of ['0-0-0', '3-4-2', '8-135-92', '11-1087-744'].filter((n) => files.has(`${n}.webp`))) {
    const { data, info } = await sharp(readFileSync(here(`site/dati/mondo/${name}.webp`))).raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += info.channels * 97) assert.ok(info.channels < 3 || Math.abs(data[i] - data[i + 1]) < 4, `${name} è colorato`);
  }
});

test('i confini: si leggono per intero, e San Marino sta attorno a San Marino', { skip }, () => {
  const bytes = gunzipSync(readFileSync(here('site/dati/confini.gz')));
  let at = 0;
  const unsigned = () => { let v = 0, k = 1, b; do { b = bytes[at++]; v += (b & 127) * k; k *= 128; } while (b & 128); return v; }, signed = () => { const v = unsigned(); return v & 1 ? -(v + 1) / 2 : v / 2; };
  const levels = [250, 25, 5].map((unit) => Array.from({ length: unsigned() }, () => { const kind = unsigned(); let x = 0, y = 0; return { kind, line: Array.from({ length: unsigned() }, () => [(x += signed()) * unit, (y += signed()) * unit]) }; }));
  assert.equal(at, bytes.length);
  for (const lines of levels) assert.ok(lines.every(({ kind, line }) => kind < 3 && line.length > 1 && line.every(([x, y]) => Math.abs(x) < WORLD && Math.abs(y) < WORLD)));
  const [x, y] = toWorld(43.94, 12.46), near = levels[2].filter(({ kind, line }) => kind === 0 && line.every((p) => Math.hypot(p[0] - x, p[1] - y) < 9000));
  assert.ok(near.length > 0);
  assert.ok(levels[2].filter((l) => l.kind === 1).length > 20);
  const { nations, regions } = read('site/dati/luoghi.json');
  assert.deepEqual(nations.filter((n) => n.times).map((n) => n.name).sort(), ['Italia', 'Slovenia', 'Svizzera']);
  assert.equal(regions.length, 20);
});
