// Dalle tracce in raw/ ai file del sito, in site/dati/. Nel sito non finiscono: giorni, orari, identificativi Garmin,
// e quello che toglie hide.mjs. Durata e salita sono arrotondate.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { TILES } from './fetch-relief.mjs';
import { distance, plane } from './geo.mjs';
import { cut, skip } from './hide.mjs';
import { PEAKS, REGIONS, TOWNS } from './places.mjs';
import { relief } from './relief.mjs';
import { clean, climb, readTrack } from './tracks.mjs';

const STEP = 12;          // m tra un punto e l'altro
const SAME_PATH = 32;     // m: più vicino di così è lo stesso sentiero
const MARGIN = 6500;      // m di terreno attorno alle tracce
const BAROMETER = '2022'; // da qui in poi l'orologio misura le quote con il barometro

const root = new URL('../', import.meta.url);
const list = JSON.parse(await readFile(new URL('raw/activities.json', root), 'utf8'));
const height = await relief(TILES);

// ---------------------------------------------------------------- quali attività, e tracce pulite

const left = [];
const outings = [];
for (const a of list) {
  const { points } = await readTrack(a.id);
  outings.push({ a, points, run: a.type.endsWith('running'), from: points[0]?.t, to: points.at(-1)?.t });
}
const reason = (o) => {
  if (o.a.distance < 300) return 'vuota o al chiuso';
  if (outings.some((big) => big !== o && big.a.distance > o.a.distance && big.from <= o.from && big.to >= o.to)) return 'già dentro un’altra registrazione';
  return skip(o);
};
const kept = outings.filter((o) => {
  const why = reason(o);
  if (why) left.push(`${o.a.start.slice(0, 10)} ${o.a.name}: ${why}`);
  return !why;
});

const smooth = (values, reach) => values.map((_, i) => {
  const near = values.slice(Math.max(0, i - reach), i + reach + 1);
  return near.reduce((sum, v) => sum + v, 0) / near.length;
});

/** Dislivello dal rilievo: tarato sulle uscite con il barometro, dove il totale coincide. */
function climbFromRelief(parts) {
  let up = 0;
  for (const part of parts) {
    const heights = [];
    let gone = 0, next = 0;
    part.forEach((p, i) => {
      if (i) gone += distance(part[i - 1], p);
      if (gone >= next) { heights.push(height(p.lat, p.lon)); next = gone + 20; }
    });
    up += climb(smooth(heights, 2), 5).up;
  }
  return up;
}

const tidy = (name) => name.replace(/^(.+?)(?: -)? Running$/, 'Corsa a $1').replace(/ (Hiking|Walking|Altro|Other)$/, '').replace(/^(Hiking|Altro|Walking)$/, '')
  .replace(/^Via degli dei - Tappa (\d)/i, 'Via degli Dei, tappa $1').replace(/ - Tappa /, ', tappa ')
  .replace('Corno alle scale', 'Corno alle Scale').replace(/^7° Camminata storica Montepastore-/, 'Montepastore, ').replace(' - Piz', ', Piz').replace(/ 2026$/, '').replaceAll("'", '’');

const peaks = PEAKS.map(([name, lat, lon, metres]) => {
  // Il rilievo arrotonda le punte: si guarda il punto più alto lì attorno.
  let high = 0;
  for (let dy = -150; dy <= 150; dy += 25) for (let dx = -150; dx <= 150; dx += 25) high = Math.max(high, height(lat + dy / 111195, lon + dx / (111195 * Math.cos((lat * Math.PI) / 180))));
  return { name, metres, lat, lon, fits: Math.abs(high - metres) < 45, found: Math.round(high) };
});
const wrong = peaks.filter((p) => !p.fits);
if (wrong.length) console.log(`Cime scartate, quota che non torna: ${wrong.map((p) => `${p.name} ${p.metres} (trovata ${p.found})`).join(', ')}`);

for (const o of kept) {
  o.parts = clean(o.points, o.run);
  const start = o.a.start.slice(0, 10);
  o.day = start;
  o.season = Math.floor((Number(start.slice(5, 7)) % 12) / 3); // 0 inverno, 1 primavera, 2 estate, 3 autunno
  o.up = start < BAROMETER && o.parts.length ? climbFromRelief(o.parts) : o.a.up ?? 0;
  const all = o.parts.flat();
  o.high = all.length ? all.reduce((most, p) => Math.max(most, height(p.lat, p.lon)), 0) : o.a.high ?? 0;
  o.peaks = peaks.filter((peak) => peak.fits && all.some((p) => distance(p, peak) < 70));
  if (o.peaks.length) o.high = Math.max(o.high, ...o.peaks.map((peak) => peak.metres));
  o.region = all.length ? REGIONS.findIndex(({ box }) => { const [p] = all; return p.lat > box[0] && p.lon > box[1] && p.lat < box[2] && p.lon < box[3]; }) : -1;
  if (all.length && o.region < 0) throw new Error(`${start} ${o.a.name}: fuori da ogni zona di places.mjs`);

  o.shown = cut(o.parts, o.a.id).filter((piece) => piece.length > 5 && piece.reduce((sum, p, i) => sum + (i ? distance(piece[i - 1], p) : 0), 0) > 150);
}

// ---------------------------------------------------------------- piani, punti a passo costante, passaggi

const planes = REGIONS.map(({ box }) => plane({ lat: (box[0] + box[2]) / 2, lon: (box[1] + box[3]) / 2 }));
for (const o of kept) {
  if (o.region < 0) { o.lines = []; continue; }
  o.lines = o.shown.map((piece) => {
    const flat = piece.map((p) => planes[o.region].to(p));
    const even = [flat[0]];
    let need = STEP;
    for (let i = 1; i < flat.length; i++) {
      let [ax, ay] = flat[i - 1];
      const [bx, by] = flat[i];
      let gap = Math.hypot(bx - ax, by - ay);
      while (gap >= need) {
        const k = need / gap;
        ax += (bx - ax) * k; ay += (by - ay) * k;
        even.push([ax, ay]);
        gap = Math.hypot(bx - ax, by - ay);
        need = STEP;
      }
      need -= gap;
    }
    // Il GPS trema: due passate leggere di media tolgono i dentini senza tagliare i tornanti.
    let line = even;
    for (let pass = 0; pass < 2; pass++) line = line.map((p, i) => (i && i < line.length - 1 ? [0, 1].map((k) => (line[i - 1][k] + 2 * p[k] + line[i + 1][k]) / 4) : p));
    return line.map(([x, y]) => { const g = planes[o.region].from(x, y); return { x, y, h: height(g.lat, g.lon) }; });
  });
}

/** Per ogni punto, in quanti giorni diversi ero già passato di lì, questo compreso. Due registrazioni dello stesso giorno valgono una volta. */
const grid = new Map(), seasonOf = new Map(kept.map((o) => [o.day, o.season]));
const key = (region, x, y) => `${region}:${Math.floor(x / SAME_PATH)}:${Math.floor(y / SAME_PATH)}`;
kept.sort((a, b) => a.a.start.localeCompare(b.a.start));
kept.forEach((o) => {
  for (const line of o.lines) for (const p of line) {
    const found = new Set([o.day]);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const q of grid.get(key(o.region, p.x + dx * SAME_PATH, p.y + dy * SAME_PATH)) ?? []) {
        if (!found.has(q.day) && Math.hypot(q.x - p.x, q.y - p.y) < SAME_PATH) found.add(q.day);
      }
    }
    p.rank = found.size;
    p.inSeason = [...found].filter((day) => seasonOf.get(day) === o.season).length;
  }
  for (const line of o.lines) for (const p of line) {
    const k = key(o.region, p.x, p.y);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push({ day: o.day, x: p.x, y: p.y });
  }
  for (const line of o.lines) for (const field of ['rank', 'inSeason']) {
    const soft = smooth(line.map((p) => p[field]), 4);
    line.forEach((p, i) => { p[field] = soft[i]; });
  }
});

// ---------------------------------------------------------------- scrittura

const out = new URL('site/dati/', root);
await mkdir(out, { recursive: true });
// Tutto da capo, tranne il mondo: lo tiene in ordine build-world.mjs, che rifà solo quello che serve.
for (const name of await readdir(out)) if (name !== 'mondo') await rm(new URL(name, out), { recursive: true });

class Bytes {
  list = [];
  unsigned(v) { while (v > 127) { this.list.push((v % 128) | 128); v = Math.floor(v / 128); } this.list.push(v); }
  signed(v) { this.unsigned(v < 0 ? -v * 2 - 1 : v * 2); }
}
const bytes = new Bytes();
for (const o of kept) {
  bytes.unsigned(o.lines.length);
  for (const line of o.lines) {
    bytes.unsigned(line.length);
    let x = 0, y = 0, h = 0;
    for (const p of line) {
      const [nx, ny, nh] = [Math.round(p.x), Math.round(p.y), Math.round(p.h)];
      bytes.signed(nx - x); bytes.signed(ny - y); bytes.signed(nh - h);
      bytes.unsigned(Math.round(p.rank * 8)); bytes.unsigned(Math.round(p.inSeason * 8));
      [x, y, h] = [nx, ny, nh];
    }
  }
}
await writeFile(new URL('tracce.gz', out), gzipSync(Buffer.from(bytes.list), { level: 9 }));

const regions = [];
for (const [index, region] of REGIONS.entries()) {
  const lines = kept.filter((o) => o.region === index).flatMap((o) => o.lines);
  if (!lines.length) continue;
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const line of lines) for (const p of line) { west = Math.min(west, p.x); east = Math.max(east, p.x); south = Math.min(south, p.y); north = Math.max(north, p.y); }
  west -= MARGIN; south -= MARGIN; east += MARGIN; north += MARGIN;
  const { cell } = region, columns = Math.ceil((east - west) / cell), rows = Math.ceil((north - south) / cell);

  // Solo il terreno vicino alle tracce che si vedono: il resto del rettangolo resta vuoto.
  const coarse = 500, wide = Math.ceil((columns * cell) / coarse) + 1, tall = Math.ceil((rows * cell) / coarse) + 1;
  const near = new Uint8Array(wide * tall), reach = Math.ceil(MARGIN / coarse) + 1;
  const seen = new Set();
  for (const line of lines) for (const p of line) {
    const cx = Math.floor((p.x - west) / coarse), cy = Math.floor((p.y - south) / coarse);
    if (seen.has(cy * wide + cx)) continue;
    seen.add(cy * wide + cx);
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      if (dx * dx + dy * dy <= reach * reach && cx + dx >= 0 && cy + dy >= 0 && cx + dx < wide && cy + dy < tall) near[(cy + dy) * wide + cx + dx] = 1;
    }
  }
  const values = new Int32Array(columns * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const x = west + (c + 0.5) * cell, y = south + (r + 0.5) * cell;
    if (!near[Math.floor((y - south) / coarse) * wide + Math.floor((x - west) / coarse)]) continue;
    // Media su cinque punti: il rilievo comprende alberi e tetti, che qui sarebbero solo rumore.
    let sum = 0;
    for (const [dx, dy] of [[0, 0], [0.35, 0.35], [-0.35, 0.35], [0.35, -0.35], [-0.35, -0.35]]) { const g = planes[index].from(x + dx * cell, y + dy * cell); sum += height(g.lat, g.lon); }
    values[r * columns + c] = Math.max(0, Math.round((sum / 5) * 4)); // quarti di metro
  }
  const low = Buffer.alloc(columns * rows * 2);
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const at = r * columns + c;
    const l = c ? values[at - 1] : 0, d = r ? values[at - columns] : 0, ld = c && r ? values[at - columns - 1] : 0;
    const delta = values[at] - (l + d - ld), zig = (delta < 0 ? -delta * 2 - 1 : delta * 2) & 0xffff;
    low[at] = zig & 255; low[columns * rows + at] = zig >> 8;
  }
  await writeFile(new URL(`rilievo-${region.id}.gz`, out), gzipSync(low, { level: 9 }));
  // Quanto è lontana la traccia più vicina, su una griglia larga: serve a sfumare il terreno ai bordi.
  const NEAR = 200, dc = Math.ceil((columns * cell) / NEAR), dr = Math.ceil((rows * cell) / NEAR), far = new Float32Array(dc * dr).fill(1e6);
  for (const line of lines) for (const p of line) {
    const c = Math.min(dc - 1, Math.floor((p.x - west) / NEAR)), r = Math.min(dr - 1, Math.floor((p.y - south) / NEAR));
    far[r * dc + c] = 0;
  }
  const relax = (at, c, r, dc_, dr_) => { if (c + dc_ >= 0 && c + dc_ < dc && r + dr_ >= 0 && r + dr_ < dr) far[at] = Math.min(far[at], far[(r + dr_) * dc + c + dc_] + Math.hypot(dc_, dr_) * NEAR); };
  for (let r = 0; r < dr; r++) for (let c = 0; c < dc; c++) for (const s of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) relax(r * dc + c, c, r, ...s);
  for (let r = dr - 1; r >= 0; r--) for (let c = dc - 1; c >= 0; c--) for (const s of [[1, 0], [0, 1], [1, 1], [-1, 1]]) relax(r * dc + c, c, r, ...s);
  await writeFile(new URL(`vicino-${region.id}.gz`, out), gzipSync(Buffer.from(Uint8Array.from(far, (v) => Math.min(255, Math.round(v / 25)))), { level: 9 }));
  const { box } = region;
  const inside = ({ lat, lon }) => { const [x, y] = planes[index].to({ lat, lon }); return x > west && x < east && y > south && y < north && near[Math.floor((y - south) / coarse) * wide + Math.floor((x - west) / coarse)]; };
  const place = (p) => planes[index].to(p).map(Math.round);
  regions.push({
    id: region.id, name: region.name, where: region.where, index, centre: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2],
    west: Math.round(west), south: Math.round(south), columns, rows, cell, near: { columns: dc, rows: dr, cell: NEAR, unit: 25 },
    top: [...values].reduce((m, v) => Math.max(m, v), 0) / 4,
    peaks: peaks.filter((p) => p.fits && inside(p)).map((p) => ({ name: p.name, metres: p.metres, at: place(p), times: new Set(kept.filter((o) => o.peaks.includes(p)).map((o) => o.day)).size })),
  });
}

const one = (v) => Math.round(v * 10) / 10, days = [...new Set(kept.map((o) => o.day))];
const data = {
  built: new Date().toISOString().slice(0, 10),
  regions,
  // Il giorno esatto non serve: basta il mese, e un numero uguale per le registrazioni dello stesso giorno.
  outings: kept.map((o) => ({
    name: tidy(o.a.name) || 'Senza nome', month: o.day.slice(0, 7), turn: days.indexOf(o.day), season: o.season, region: regions.findIndex((r) => r.index === o.region),
    km: one(o.a.distance / 1000), hours: Number((Math.round(o.a.duration / 300) / 12).toFixed(3)), up: Math.round(o.up / 10) * 10, high: Math.round(o.high),
    peaks: o.peaks.map((p) => p.name),
  })),
};
for (const r of regions) delete r.index;
// Arrotondando, un record non deve passare a un'altra uscita.
for (const [field, exact] of [['hours', (o) => o.a.duration], ['up', (o) => o.up], ['km', (o) => o.a.distance]]) {
  const top = (list, f) => list.reduce((best, _, i) => (f(list[i]) > f(list[best]) ? i : best), 0);
  if (top(data.outings, (o) => o[field]) !== top(kept, exact)) throw new Error(`Arrotondando ${field} cambia il record: serve un passo più fine`);
}
await writeFile(new URL('uscite.json', out), JSON.stringify(data));

const sum = (f) => kept.reduce((total, o) => total + f(o), 0);
console.log(`Fuori:\n  ${left.join('\n  ')}`);
console.log(`${kept.length} uscite in ${new Set(kept.map((o) => o.day)).size} giorni, ${one(sum((o) => o.a.distance) / 1000)} km, ${Math.round(sum((o) => o.up))} m in salita, ${Math.round(sum((o) => o.a.duration) / 3600)} ore`);
console.log(`Sulla mappa: ${kept.filter((o) => o.lines.length).length} uscite, ${one(sum((o) => o.lines.reduce((n, l) => n + (l.length - 1) * STEP, 0)) / 1000)} km`);
let most = { rank: 0 };
for (const o of kept) for (const line of o.lines) for (const p of line) if (p.rank > most.rank) most = { ...p, region: o.region };
const [px, py] = [most.x, most.y];
const nearest = [...TOWNS.map(([name, lat, lon]) => ({ name, lat, lon })), ...peaks].map((t) => ({ name: t.name, d: Math.hypot(...planes[most.region].to(t).map((v, i) => v - [px, py][i])) })).sort((a, b) => a.d - b.d);
console.log(`Sentiero più battuto: ${one(most.rank)} passaggi, a ${one(nearest[0].d / 1000)} km da ${nearest[0].name}, ${one(nearest[1].d / 1000)} km da ${nearest[1].name}, quota ${Math.round(most.h)}`);
for (const [label, f] of [['più lunga', (o) => o.a.distance / 1000], ['più dislivello', (o) => o.up], ['più ore', (o) => o.a.duration / 3600], ['più alta', (o) => o.high]]) {
  console.log(`${label}: ${[...kept].sort((a, b) => f(b) - f(a)).slice(0, 4).map((o) => `${tidy(o.a.name)} ${o.day} ${one(f(o))}`).join(' | ')}`);
}
console.log(`Cime: ${peaks.filter((p) => p.fits).map((p) => `${p.name} ×${new Set(kept.filter((o) => o.peaks.includes(p)).map((o) => o.day)).size}`).join(', ')}`);
for (const r of regions) console.log(`${r.name}: ${r.columns}×${r.rows}, massimo ${Math.round(r.top)} m`);
