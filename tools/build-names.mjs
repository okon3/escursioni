// I nomi da scrivere sulla mappa, in site/dati/nomi.json: cime, paesi, passi, rifugi, laghi, cascate e luoghi noti attorno
// alle tracce, più le città, le cittadine e le cime famose anche lontano. Si parte dalle tracce pubblicate.
//
// Ogni nome ha un'importanza. Compare quando attorno a sé, fino al più vicino tra quelli più importanti, c'è abbastanza spazio:
// così a ogni ingrandimento la mappa ha più o meno la stessa densità di nomi.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { toWorld } from '../site/codice/proiezione.js';
import { readBuilt } from './built.mjs';
import { namesFile } from './fetch-names.mjs';
import { TILES } from './fetch-relief.mjs';
import { distance } from './geo.mjs';
import { DEAR, PEAKS } from './places.mjs';
import { relief } from './relief.mjs';

const REACH = 4800;      // m: fin dove arriva il colore attorno alle tracce
const ON_TOP = 70, SAME = 40; // m: più vicino di così a una cima, e a una quota così simile, ci sono salito
const ROOM = 76;         // pixel tra un nome e il più vicino tra quelli più importanti
const CLOSEST = 0.6;     // pixel per metro: di più la mappa non si ingrandisce
const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const height = await relief(TILES);

// ---------------------------------------------------------------- quanto è lontana una traccia

const { outings } = readBuilt(), CELL = 0.05, cells = new Map(), cell = (lat, lon) => `${Math.floor(lat / CELL)}:${Math.floor(lon / CELL)}`;
for (const o of outings) for (const line of o.lines) for (let i = 0; i < line.length; i += 3) {
  const { lat, lon } = line[i], k = cell(lat, lon);
  if (!cells.has(k)) cells.set(k, []);
  cells.get(k).push({ lat, lon, h: line[i].h, day: o.turn });
}
/** Quanto è lontana la traccia più vicina e, data la quota di una cima, in quanti giorni ci sono arrivato in alto quanto lei: sotto a un torrione si passa soltanto. */
function around(p, top) {
  let away = Infinity;
  const days = new Set();
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const q of cells.get(cell(p.lat + a * CELL, p.lon + b * CELL)) ?? []) {
    const d = distance(p, q);
    if (d < away) away = d;
    if (d < ON_TOP && Math.abs(q.h - top) < SAME) days.add(q.day);
  }
  return { away, times: days.size };
}

// ---------------------------------------------------------------- che cos'è, e quanto conta

const number = (text) => Number(String(text ?? '').replace(',', '.').match(/^\s*(\d+(?:\.\d+)?)/)?.[1] ?? NaN);
const log = (v) => Math.log10(Math.max(1, v || 1));
/** Tipo e importanza di un elemento di OpenStreetMap. Chi ha una voce su Wikipedia è più noto degli altri. */
function what(t, wide, high) {
  // In quante lingue ha un nome: più del resto dice se è famoso.
  const known = (t.wikipedia ? 0.7 : 0) + (t.wikidata ? 0.4 : 0) + 0.45 * Math.log2(1 + Object.keys(t).filter((k) => k.startsWith('name:')).length), people = number(t.population), ele = number(t.ele);
  if (t.place === 'city') return ['citta', 900 + 30 * log(people)];
  if (t.place === 'town') return ['paese', 640 + 25 * log(people)];
  if (t.place === 'village') return ['paese', 290 + 60 * log(people)];
  if (t.place === 'hamlet') return ['frazione', 40 + 30 * log(people)];
  if (/^(peak|volcano)$/.test(t.natural)) return ['cima', 50 + (ele || 0) / 9 + 130 * known];
  if (t.mountain_pass === 'yes' || t.natural === 'saddle') return ['passo', 150 + 120 * known + (t.mountain_pass ? 60 : 0)];
  if (/^(alpine_hut|wilderness_hut)$/.test(t.tourism)) return ['rifugio', (t.tourism === 'alpine_hut' ? 330 : 110) + 70 * known];
  if (t.natural === 'water') return wide > 120 && /lag(o|hi|hett[oi]|une)\b|bacino di|see\b|seeli\b|jezero/i.test(t['name:it'] ?? t.name) && (known || wide > 500 || high > 900) ? ['lago', 190 + 110 * log(wide / 60) + 80 * known] : null; // via vasche e laghetti da pesca
  if (t.waterway === 'waterfall') return known || high > 500 ? ['cascata', 210 + 110 * known] : null;
  // Il resto solo se è davvero noto: altrimenti ogni chiesa avrebbe il suo nome. In città serve averne uno in più lingue.
  const famous = Object.keys(t).filter((k) => k.startsWith('name:')).length > 2;
  if (t.amenity === 'place_of_worship' && !famous && !/^(santuario|abbazia|badia|eremo|pieve|monastero)/i.test(t.name)) return null;
  if (/^(restaurant|cafe|bar|library|theatre)$/.test(t.amenity) || (t.historic === 'archaeological_site' && !famous)) return null;
  if (t.wikipedia && !t.artwork_type && t.historic !== 'monument' && (/^(castle|monastery|ruins|archaeological_site|fort|tower)$/.test(t.historic) || t.tourism === 'attraction' || t.natural || t.amenity === 'place_of_worship')) return ['luogo', 70 + 110 * known];
  return null;
}
/** Quanto lontano da una traccia vale la pena scriverlo. Oltre il colore restano solo i più noti. */
const FAR = { citta: Infinity, paese: REACH, frazione: 1800, cima: REACH, passo: REACH, rifugio: REACH, lago: REACH, cascata: 2500, luogo: 1500 };
const renowned = (t, kind, worth, wide) => t.place === 'town' || (kind === 'cima' && worth > 560) || (kind === 'passo' && worth > 480) || (kind === 'lago' && (wide > 2500 || (wide > 800 && worth > 480)));
/** Da che ingrandimento in poi, anche se attorno c'è posto. */
const LEAST = { citta: 6e-4, paese: 0.0036, frazione: 0.02, cima: 0.0036, passo: 0.008, rifugio: 0.009, lago: 0.005, cascata: 0.016, luogo: 0.012 };
const CLIMBED = 0.0024;  // le cime dove sono salito compaiono prima

/** Come li chiamano tutti. */
const SHORT = { 'Massiccio del Monte Rosa': 'Monte Rosa', 'Cima Grande - Große Zinne': 'Tre Cime di Lavaredo', 'Punta Penia': 'Marmolada', 'Bohinjsko jezero': 'Lago di Bohinj', 'Pragser Wildsee - Lago di Braies': 'Lago di Braies', 'Corno Grande': 'Gran Sasso', 'Monte Tricorno': 'Triglav', Triglav: 'Triglav', 'Mount Everest': 'Everest', 'Santuario della Madonna di San Luca': 'San Luca', 'Cattedrale di Santa Maria del Fiore': 'Duomo di Firenze', 'Rifugio Albergo Prato Spilla': 'Rifugio Prato Spilla', 'Rifugio Duca Degli Abruzzi - Lago Scaffaiolo': 'Rifugio Duca degli Abruzzi' };
/** Uno spuntone di roccia e una cascata che si chiama solo "cascata". */
const NOT = new Set(['Il Cobra', 'Slap']);
const tidy = (t) => {
  let name = SHORT[t.name] ?? t['name:it'] ?? t.name;
  name = name.split(/ [-/] /)[0].replace(/^(città|punta|massiccio) d(i|el) (?=\p{Lu})/u, ''); // due lingue
  return (name[0].toUpperCase() + name.slice(1)).replace(/ \(.*\)$/, '').replace(/\s+/g, ' ').replaceAll("'", '’').replace(/\bDegli\b/g, 'degli').replace(/\bDel\b/g, 'del').replace(/\bDella\b/g, 'della').trim();
};

const found = [];
const [here, missing] = [true, false].map((want) => TILES.filter((tile) => existsSync(new URL(`../raw/nomi/${namesFile(tile)}`, import.meta.url)) === want));
if (missing.length) console.log(`Mancano i nomi di ${missing.length} riquadri: rilancia node tools/fetch-names.mjs`);
for (const tile of here) for (const e of json(`../raw/nomi/${namesFile(tile)}`)) {
  const { tags: t, bounds: b } = e, p = b ? { lat: (b.minlat + b.maxlat) / 2, lon: (b.minlon + b.maxlon) / 2 } : { lat: e.lat, lon: e.lon };
  const wide = b ? distance({ lat: b.minlat, lon: b.minlon }, { lat: b.maxlat, lon: b.maxlon }) : 0, is = what(t, wide, height(p.lat, p.lon));
  if (!is) continue;
  const [kind, worth] = is, { away, times } = around(p, number(t.ele));
  if (away > FAR[kind] && !renowned(t, kind, worth, wide)) continue;
  const name = tidy(t);
  if (name.length > 38 || NOT.has(name) || !/\p{L}/u.test(name)) continue;
  const it = { name, kind, ...p, worth: worth + (away < 300 ? 110 : away < 1500 ? 45 : 0) + (DEAR[name] ?? 0), away };
  if (kind === 'cima') {
    // La quota si scrive solo se torna con il rilievo.
    const metres = Math.round(number(t.ele)), real = Math.max(...[-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => height(p.lat + i * 7e-4, p.lon + j * 1e-3))));
    if (metres && Math.abs(metres - real) < 70) it.metres = metres;
    if (times) { it.times = times; it.worth += 90 + 50 * times; it.from = CLIMBED; }
  }
  found.push(it);
}

// Le cime scelte a mano hanno la quota ufficiale; se in OpenStreetMap mancano si aggiungono.
const same = (a, b) => a.toLowerCase().replace(/^(monte|cima|m\.) /, '') === b.toLowerCase().replace(/^(monte|cima|m\.) /, '');
for (const [name, lat, lon, metres] of PEAKS) {
  const near = found.filter((f) => f.kind === 'cima' && distance(f, { lat, lon }) < 600), it = near.find((f) => same(f.name, name)) ?? near.find((f) => distance(f, { lat, lon }) < 60);
  if (it) Object.assign(it, { name, metres, worth: it.worth + 160 });
  else console.log(`Non è in OpenStreetMap, la lascio fuori: ${name}`);
}

// ---------------------------------------------------------------- le città del mondo, da Natural Earth

for (const { properties: t } of json('../raw/confini/ne_places_10m.geojson').features) {
  const p = { lat: t.LATITUDE, lon: t.LONGITUDE }, name = tidy({ name: t.NAME_IT ?? t.NAME }), rank = t.SCALERANK, worth = 1500 - 90 * rank + 30 * log(t.POP_MAX);
  const it = found.find((f) => (f.kind === 'citta' || f.kind === 'paese') && same(f.name, name) && distance(f, p) < 15000), least = [3e-4, 3e-4, 3e-4, 4.5e-4, 4.5e-4, 7e-4, 7e-4][rank] ?? 1.1e-3;
  if (it) Object.assign(it, { kind: 'citta', worth: Math.max(it.worth, worth), from: least });
  else if (rank <= 6 || (rank <= 8 && p.lat > 34 && p.lat < 60 && p.lon > -11 && p.lon < 32)) found.push({ name, kind: 'citta', ...p, worth, from: least, away: around(p).away });
}

// Le cime più famose del mondo, sempre da Natural Earth.
for (const { properties: t, geometry: { coordinates: [lon, lat] } } of json('../raw/confini/ne_peaks_10m.geojson').features) {
  if (t.featurecla !== 'mountain' || t.elevation < 700 || !(t.name_it ?? t.name)) continue;
  const p = { lat, lon }, name = tidy({ name: SHORT[t.name] ?? t.name_it ?? t.name }), { away } = around(p), rank = t.scalerank;
  if (away < REACH || found.some((f) => f.kind === 'cima' && distance(f, p) < 1500)) continue; // qui valgono quelle di OpenStreetMap
  found.push({ name, kind: 'cima', ...p, metres: Math.round(t.elevation), worth: 1050 - 60 * rank, from: rank < 4 ? 1.2e-4 : rank < 6 ? 2.5e-4 : rank < 8 ? 5e-4 : 9e-4, away });
}

// ---------------------------------------------------------------- doppioni, e spazio attorno

found.sort((a, b) => b.worth - a.worth);
const TWIN = { citta: 8000, paese: 2500, frazione: 1500, cima: 900, passo: 900, rifugio: 700, lago: 1500, cascata: 700, luogo: 600 };
const names = [];
for (const it of found) {
  [it.x, it.y] = toWorld(it.lat, it.lon);
  const twin = names.some((n) => { const d = Math.hypot(n.x - it.x, n.y - it.y); return (n.kind === it.kind || n.kind === 'luogo' || it.kind === 'luogo' || (n.kind === 'paese' && it.kind === 'frazione')) && d < TWIN[it.kind] && (same(n.name, it.name) || n.name.includes(it.name) || it.name.includes(n.name)); });
  if (twin) continue;
  let room = Infinity;
  for (const n of names) { const d = Math.hypot(n.x - it.x, (n.y - it.y) * 2.2); if (d < room) room = d; } // i nomi sono larghi e bassi
  it.least = Math.max(it.from ?? LEAST[it.kind], ROOM / room);
  // Lontano dal colore la mappa ha poco dettaglio: lì bastano le città che si vedono da lontano.
  if (it.least < (it.away > REACH ? 0.02 : CLOSEST)) names.push(it);
}

// ---------------------------------------------------------------- da che lato del punto sta il nome

// Appena compare, un nome deve coprire meno traccia possibile: si contano i punti di traccia sotto a ognuno dei quattro lati.
const track = new Map(), BLOCK = 2000, block = (x, y) => `${Math.floor(x / BLOCK)}:${Math.floor(y / BLOCK)}`;
for (const o of outings) for (const line of o.lines) for (const q of line) { const [x, y] = toWorld(q.lat, q.lon), k = block(x, y); if (!track.has(k)) track.set(k, []); track.get(k).push([x, y]); }
function side({ x, y, name, metres, times, least, away, kind }) {
  const scale = least * 1.5, w = name.length * (times ? 8.6 : 7.4), h = metres ? 30 : 15, reach = (w + 12) / scale;
  if (away > reach || kind === 'lago') return null;
  const near = []; // le tracce qui attorno, in pixel dal punto
  for (let a = Math.floor((x - reach) / BLOCK); a <= Math.floor((x + reach) / BLOCK); a++) for (let b = Math.floor((y - reach) / BLOCK); b <= Math.floor((y + reach) / BLOCK); b++) for (const [px, py] of track.get(`${a}:${b}`) ?? []) near.push([(px - x) * scale, (y - py) * scale]);
  const over = ([l, t, r, b]) => new Set(near.filter(([px, py]) => px > l && px < r && py > t && py < b).map(([px, py]) => `${Math.round(px / 3)}:${Math.round(py / 3)}`)).size;
  const sides = { sopra: over([-w / 2, -h - 8, w / 2, -6]), destra: over([7, -h / 2, w + 8, h / 2]) + 2, sinistra: over([-w - 8, -h / 2, -7, h / 2]) + 3, sotto: over([-w / 2, 6, w / 2, h + 8]) + 3 };
  const order = Object.keys(sides).sort((a, b) => sides[a] - sides[b]);
  return order[0] === 'sopra' ? null : order;
}
for (const it of names) it.side = side(it);

const round = (v) => Number(v.toPrecision(3));
writeFileSync(new URL('../site/dati/nomi.json', import.meta.url), JSON.stringify(names.map((n) => ({ name: n.name, kind: n.kind, at: [Math.round(n.x), Math.round(n.y)], least: round(n.least), ...(n.metres ? { metres: n.metres } : {}), ...(n.times ? { times: n.times } : {}), ...(n.side ? { sides: n.side.map((s) => s.slice(0, 3)).join(' ') } : {}), ...(n.away > REACH ? { far: 1 } : {}) }))));

const many = Map.groupBy(names, (n) => n.kind);
console.log(`Nomi: ${names.length} (${[...many].map(([kind, list]) => `${kind} ${list.length}`).join(', ')})`);
console.log(`Cime salite: ${names.filter((n) => n.times).map((n) => `${n.name}${n.times > 1 ? ` ×${n.times}` : ''}`).join(', ')}`);
