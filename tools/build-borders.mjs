// Confini e nomi di nazioni e regioni, in site/dati/confini.gz e luoghi.json.
// Nazioni: Eurostat, 1:1.000.000. Regioni italiane: Istat. Nel resto d'Europa il primo livello amministrativo, da Eurostat;
// fuori, gli stati e le province dei nove Paesi più grandi, da Natural Earth.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { toWorld } from '../site/codice/proiezione.js';
import { readBuilt } from './built.mjs';
import { distance } from './geo.mjs';
import { italy } from './istat.mjs';

const RAW = new URL('../raw/confini/', import.meta.url), OUT = new URL('../site/dati/', import.meta.url);
const json = (name) => JSON.parse(readFileSync(new URL(name, RAW), 'utf8')).features;
export const NATION = 0, REGION = 1, ABROAD = 2; // ABROAD: le regioni fuori dall'Italia, più leggere

// ---------------------------------------------------------------- linee

/** A che livello NUTS stanno le regioni di ogni Paese: quante lettere del codice le distinguono. */
const LEVEL = { DE: 1, FR: 1, BE: 1, AT: 2, ES: 2, PT: 2, NL: 2, DK: 2, PL: 2, EL: 2, CH: 3, SI: 3, HR: 3, CZ: 3, SK: 3, HU: 3, RO: 3, BG: 3, SE: 3, NO: 3, FI: 3, TR: 3, AL: 3, RS: 2, MK: 2, LT: 3, LV: 3, EE: 3, IE: 3 };
const pairs = ({ geometry: { type, coordinates } }) => (type === 'LineString' ? [coordinates] : coordinates).map((line) => line.map(([lon, lat]) => [lat, lon]));

function simplify(line, slack) {
  const keep = new Uint8Array(line.length), stack = [[0, line.length - 1]];
  keep[0] = keep[line.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop(), [ax, ay] = line[a], [bx, by] = line[b], l = (bx - ax) ** 2 + (by - ay) ** 2;
    let most = slack ** 2, at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = line[i], t = l ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0, d = (ax + t * (bx - ax) - x) ** 2 + (ay + t * (by - ay) - y) ** 2;
      if (d > most) { most = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep[i]);
}
/** Unisce i pezzi che si toccano capo a capo: meno interruzioni nel tratteggio, e semplificando non si aprono. */
function chain(lines) {
  const name = (p) => p.map((v) => v.toFixed(5)).join(), ends = new Map(), left = new Set(lines), out = [];
  const put = (line) => { for (const p of [line[0], line.at(-1)]) { const k = name(p); (ends.get(k) ?? ends.set(k, new Set()).get(k)).add(line); } };
  lines.forEach(put);
  for (const start of lines) {
    if (!left.delete(start)) continue;
    let line = start;
    for (let turn = 0; turn < 2; turn++) {
      for (;;) {
        const here = [...(ends.get(name(line.at(-1))) ?? [])], next = here.filter((l) => left.has(l));
        if (here.length !== 2 || next.length !== 1) break;
        left.delete(next[0]);
        line = line.concat((name(next[0][0]) === name(line.at(-1)) ? next[0] : [...next[0]].reverse()).slice(1));
      }
      line = [...line].reverse();
    }
    out.push(line);
  }
  return out;
}

/** Tre livelli di dettaglio: il mondo da lontano, il mondo da vicino, e l'Italia con le Alpi come si vede camminando. */
export const DETAIL = [{ slack: 2500, unit: 250 }, { slack: 250, unit: 25 }, { slack: 20, unit: 5 }];
const NEAR = [36, 4.5, 49, 19.2];

function build() {
  const { lines: inner, regions } = italy();
  const nuts = json('nuts_bn_01m.geojson').filter(({ properties: { LEFT_NUTS3: a, RGHT_NUTS3: b } }) => a && b && a.slice(0, 2) === b.slice(0, 2) && LEVEL[a.slice(0, 2)] && a.slice(0, 2 + LEVEL[a.slice(0, 2)]) !== b.slice(0, 2 + LEVEL[a.slice(0, 2)]));
  const all = [
    ...chain(json('cntr_bn_01m.geojson').filter((f) => f.properties.COAS_FLAG === 'F').flatMap(pairs)).map((line) => ({ kind: NATION, line })),
    ...chain(inner).map((line) => ({ kind: REGION, line })),
    ...chain(nuts.flatMap(pairs)).map((line) => ({ kind: ABROAD, line })),
    ...chain(json('ne_states_50m.geojson').flatMap(pairs)).map((line) => ({ kind: ABROAD, line })),
  ].map(({ kind, line }) => ({ kind, near: line.some(([lat, lon]) => lat > NEAR[0] && lon > NEAR[1] && lat < NEAR[2] && lon < NEAR[3]), line: line.map(([lat, lon]) => toWorld(lat, lon)) }));

  const bytes = [], unsigned = (v) => { while (v > 127) { bytes.push((v % 128) | 128); v = Math.floor(v / 128); } bytes.push(v); }, signed = (v) => unsigned(v < 0 ? -v * 2 - 1 : v * 2), counts = [];
  DETAIL.forEach(({ slack, unit }, level) => {
    // Al terzo livello, lontano dalle tracce bastano le linee del secondo.
    const list = all.map((l) => ({ ...l, line: simplify(l.line, level === 2 && !l.near ? DETAIL[1].slack : slack) })).filter(({ line }) => { const xs = line.map((p) => p[0]), ys = line.map((p) => p[1]); return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) > slack * 1.5; });
    unsigned(list.length);
    for (const { kind, line } of list) {
      unsigned(kind); unsigned(line.length);
      let x = 0, y = 0;
      for (const p of line) { const [nx, ny] = p.map((v) => Math.round(v / unit)); signed(nx - x); signed(ny - y); [x, y] = [nx, ny]; }
    }
    counts.push(list.reduce((sum, { line }) => sum + line.length, 0));
  });
  const packed = gzipSync(Buffer.from(bytes), { level: 9 });
  writeFileSync(new URL('confini.gz', OUT), packed);
  return { regions, counts, size: packed.length };
}

// ---------------------------------------------------------------- nomi, e dove ho camminato

const inside = (rings, lat, lon) => { let odd = false; for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (a > lat !== c > lat && lon < ((d - b) * (lat - a)) / (c - a) + b) odd = !odd; } return odd; };
/** Il punto più lontano dai bordi: lì il nome sta comodo. */
function middle(rings) {
  const big = rings.reduce((a, b) => (b.length > a.length ? b : a)), lats = big.map((p) => p[0]), lons = big.map((p) => p[1]), thin = big.filter((_, i) => i % Math.ceil(big.length / 400) === 0);
  let best = [-1], [s, n, w, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) {
      const lat = s + ((n - s) * i) / 24, lon = w + ((e - w) * j) / 24;
      if (!inside([big], lat, lon)) continue;
      // I nomi sono larghi: conta di più lo spazio di lato.
      const d = Math.min(...thin.map(([a, b]) => Math.hypot((a - lat) * 1.6, (b - lon) * 0.72)));
      if (d > best[0]) best = [d, lat, lon];
    }
    const [, lat, lon] = best, h = (n - s) / 8, v = (e - w) / 8; [s, n, w, e] = [lat - h, lat + h, lon - v, lon + v];
  }
  return best.slice(1);
}
const { regions, counts, size } = build();
const nations = json('ne_countries_50m.geojson').map(({ properties: p, geometry: g }) => ({ name: p.NAME_IT, rank: p.LABELRANK, at: [p.LABEL_Y, p.LABEL_X], rings: (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat().map((ring) => ring.map(([lon, lat]) => [lat, lon])) }));
// Quante uscite in ogni nazione e regione, dalle sole tracce pubblicate: conta chi ci fa almeno un chilometro.
const walked = new Map(), times = new Map();
for (const { lines } of readBuilt().outings) { walked.clear(); for (const line of lines) for (let i = 1; i < line.length; i += 4) {
  const p = line[i], long = distance(line[i - 1], p) * Math.min(4, line.length - i);
  for (const list of [nations, regions]) { const it = list.find((r) => (r.box ??= [Math.min(...r.rings.flat().map((q) => q[0])), Math.min(...r.rings.flat().map((q) => q[1])), Math.max(...r.rings.flat().map((q) => q[0])), Math.max(...r.rings.flat().map((q) => q[1]))]) && p.lat > r.box[0] && p.lon > r.box[1] && p.lat < r.box[2] && p.lon < r.box[3] && inside(r.rings, p.lat, p.lon)); if (it) walked.set(it, (walked.get(it) ?? 0) + long); }
}
for (const [it, long] of walked) if (long > 1000) times.set(it, (times.get(it) ?? 0) + 1); }
const place = (it, at, more) => ({ name: it.name, at: toWorld(...at).map(Math.round), ...(times.has(it) ? { times: times.get(it) } : {}), ...more });
const SHORT = { 'Valle d\'Aosta': 'Valle d’Aosta', 'Trentino-Alto Adige': 'Trentino-Alto Adige', 'Friuli Venezia Giulia': 'Friuli-Venezia Giulia' };
const names = {
  nations: nations.filter((n) => n.name && n.rank < 7 && n.rings.some((ring) => Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0])) > 0.5)).map((n) => place(n, n.at, { rank: n.rank })),
  regions: regions.map((r) => place({ ...r, name: SHORT[r.name] ?? r.name.split('/')[0].replaceAll("'", '’') }, middle(r.rings))).map((p, i) => ({ ...p, ...(times.has(regions[i]) ? { times: times.get(regions[i]) } : {}) })),
};
writeFileSync(new URL('luoghi.json', OUT), JSON.stringify(names));
const seen = (list) => list.filter((p) => p.times).map((p) => `${p.name} ${p.times}`).join(', ');
console.log(`Confini: ${counts.join(' / ')} punti, ${Math.round(size / 1000)} kB. Dove ho camminato: ${seen(names.nations)}; ${seen(names.regions)}`);
