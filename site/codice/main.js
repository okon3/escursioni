import { makeCamera } from './camera.js';
import { byDay, date, km, load, number, relief, SEASONS, time } from './dati.js';
import { boxes, makeNames } from './nomi.js';
import { onWorld, toWorld, WORLD } from './proiezione.js';
import { gather, makeDiary } from './diario.js';
import { blend, brush, course, drawCourse, HEAT, nearest } from './profilo.js';
import { makeLand } from './terreno.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const small = () => innerWidth <= 820;
const PAPER = [0.945, 0.945, 0.945]; // il mare della mappa in bianco e nero, e lo sfondo sotto al testo
const MONDO = -1, TUTTE = -2; // le vedute che non sono una zona
const BALLS = { inverno: 'linear-gradient(#e9f2f8 48%, #7fa9c8 0)', primavera: 'linear-gradient(#cbe59d 48%, #6fb152 0)', estate: 'linear-gradient(#ffe08a 48%, #e2a40f 0)', autunno: 'linear-gradient(#f0b27a 48%, #bd551d 0)' };
/** Un errore prende il posto del segno di caricamento. */
const say = (text) => { $('avviso').textContent = text; };

const canvas = $('mappa');
let dirty = true;
const shape = () => [innerWidth, innerHeight, Math.min(devicePixelRatio || 1, small() ? 1.75 : 2)];
const land = makeLand(canvas, shape(), () => { dirty = true; }); // subito: compila mentre i dati arrivano
if (!land) { say('Questa mappa ha bisogno di WebGL 2, che qui non è attivo.'); throw new Error('WebGL 2 assente'); }
const nearby = fetch(new URL('../dati/nomi.json', import.meta.url)).then((r) => r.json()).catch(() => { console.warn('Mancano i nomi di cime e paesi: npm run dati'); return []; });
const [data, places] = await Promise.all([
  load().catch((error) => { console.error(error); say('Non trovo i dati del sito. Rifalli con: npm run dati'); throw error; }),
  fetch(new URL('../dati/luoghi.json', import.meta.url)).then((r) => r.json()).catch(() => { console.warn('Mancano i nomi di nazioni e regioni: npm run dati'); return { nations: [], regions: [] }; }),
]);
onWorld(data);
land.walk(data);
const { outings, regions, points, totals } = data, records = gather(data.records);

const state = { season: -1, weights: [1, 0, 0, 0, 0], until: calm.matches ? outings.length : 0, play: calm.matches ? null : { seconds: 7, first: true }, chosen: new Float32Array(256), quiet: 0, picked: null, region: calm.matches ? 0 : TUTTE };
const EDGE = [toWorld(0, -180)[0], toWorld(-60, 0)[1], toWorld(0, 180)[0], toWorld(85, 0)[1]];
const camera = makeCamera(canvas, { tap: touchGround, moved: () => { dirty = true; }, world: EDGE });
camera.still = calm.matches;

// ---------------------------------------------------------------- testo e comandi

const often = (p) => (p.times ? `${p.times} ${p.times === 1 ? 'uscita' : 'uscite'}` : '');
$('conto').textContent = `${km(totals.km)}, dal ${totals.years[0]} a oggi. A colori ci sono i posti dove sono stato, più è scuro più li ho visitati.`;

$('consumo').setAttribute('aria-label', `Da un passaggio, linea sottile e rossa, a ${totals.most} passaggi, linea larga e viola scuro`);
{ // La scala: la stessa linea della mappa, da una volta alla più battuta.
  const c = $('consumo').firstElementChild.getContext('2d'), y = (x) => 32 + Math.sin(x / 31) * 5 + Math.sin(x / 13) * 2;
  c.lineCap = 'round';
  for (const edge of [9, 0]) for (let x = 14; x < 586; x += 2) {
    const n = 1 + ((x - 14) / 572) * (totals.most - 1);
    c.beginPath(); c.moveTo(x, y(x)); c.lineTo(x + 2, y(x + 2));
    c.strokeStyle = edge ? '#fff' : blend(HEAT, n); c.lineWidth = 5 + n * 3.4 + edge; c.stroke();
  }
}

const button = (html, press, attributes = {}) => {
  const it = document.createElement('button');
  it.type = 'button';
  it.innerHTML = html;
  for (const name in attributes) it.setAttribute(name, attributes[name]);
  it.addEventListener('click', press);
  return it;
};
/** Le frecce passano da un pulsante all'altro di un gruppo in cui se ne sceglie uno. */
function arrows(holder, buttons, now, pick) {
  holder.addEventListener('keydown', (e) => {
    const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!way) return;
    e.preventDefault(); e.stopPropagation();
    const next = (now() + way + buttons.length) % buttons.length;
    pick(next);
    buttons[next].focus();
  });
}
const tell = (buttons, chosen) => buttons.forEach((it, i) => { it.setAttribute('aria-checked', i === chosen); it.tabIndex = i === chosen ? 0 : -1; });

const seasonButtons = ['Tutto l’anno', ...SEASONS].map((name, i) => {
  const n = i ? outings.filter((o) => o.season === i - 1).length : outings.length;
  const ball = i ? BALLS[name] : 'conic-gradient(#a9cbe2 25%, #6fb152 0 50%, #e9b02a 0 75%, #cc6a2c 0)';
  return button(`<i style="background:${ball}"></i>${name[0].toUpperCase()}${name.slice(1)}<small>${i ? n : `${n} uscite`}</small>`, () => setSeason(i - 1), { role: 'radio' });
});
$('stagioni').append(...seasonButtons);
arrows($('stagioni'), seasonButtons, () => state.season + 1, (i) => setSeason(i - 1));
function setSeason(season) {
  state.season = season;
  tell(seasonButtons, season + 1);
  if (state.picked?.outings?.some((o) => season >= 0 && o.season !== season)) close();
  diary.season(season);
  dirty = true;
}

const VIEWS = [{ id: MONDO, name: 'Mondo' }, { id: TUTTE, name: 'Tutte le zone' }, ...regions.map((r, id) => ({ id, name: r.name, count: outings.filter((o) => o.region === id).length }))];
const zoneButtons = VIEWS.map(({ id, name, count }) => button(`${name}${count ? `<small>${count}</small>` : ''}`, () => { close(); goTo(id); }));
$('zone').append(...zoneButtons);
[...$('lente').children].forEach((it, i) => it.addEventListener('click', () => camera.zoom(camera.centre.x, camera.centre.y, i ? 1 / 1.8 : 1.8)));

const diary = makeDiary({ outings, records, holder: $('lato'), small, open: (record) => (state.picked?.id && state.picked.id === record.id ? dismiss() : show(record)) });

/** Sul telefono zone e diario stanno su righe che scorrono: da che parte continuano? */
const rows = [$('zone'), $('lato').querySelector('.fila')];
function edges(it) {
  it.classList.toggle('prima', it.scrollLeft > 4);
  it.classList.toggle('dopo', it.scrollWidth - it.clientWidth - it.scrollLeft > 4);
}
for (const it of rows) it.addEventListener('scroll', () => edges(it), { passive: true });

$('crediti').innerHTML = `<p>Tracce: il mio Garmin. Rilievo a colori: Copernicus DEM GLO-30, © DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, fornito da Unione europea ed ESA. Rilievo del mondo: Terrain Tiles di Mapzen, con dati NOAA (ETOPO1), USGS (3DEP, GMTED2010, SRTM), EU-DEM prodotto con dati Copernicus e fondi dell’Unione europea, © offene Daten Österreichs (DGM), © Kartverket e gli altri dell’<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" rel="noreferrer">elenco completo</a>.</p><p>Nomi di cime, paesi, rifugi e laghi: © chi contribuisce a <a href="https://www.openstreetmap.org/copyright" rel="noreferrer">OpenStreetMap</a>, licenza ODbL. Confini delle regioni: Istat. Confini in Europa: Eurostat, © EuroGeographics. Made with Natural Earth.</p><p><a href="https://github.com/okon3/escursioni" rel="noreferrer">Il codice è su GitHub</a></p>`;
const cross = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14"/></svg>';
const credits = (open) => { $('crediti').hidden = !open; dirty = true; $('fonti').setAttribute('aria-expanded', open); $(open ? 'crediti' : 'fonti').querySelector?.('button')?.focus(); };
$('crediti').append(button(cross, () => { credits(false); $('fonti').focus(); }, { 'aria-label': 'Chiudi', class: 'croce' }));
$('fonti').addEventListener('click', () => credits($('crediti').hidden));

const PLAY = 'M4 2.5v11L13.5 8z', STOP = 'M3.5 3h9v10h-9z';
function label() {
  const button = $('rivedi'), o = outings[Math.min(outings.length - 1, Math.floor(state.until))];
  document.body.classList.toggle('corre', Boolean(state.play));
  button.querySelector('path').setAttribute('d', state.play ? STOP : PLAY);
  button.querySelector('span').textContent = state.play ? `${date(o)}, ${regions[o.region]?.name ?? 'senza traccia'}` : `Rivedi dal ${totals.years[0]}`;
}
$('rivedi').addEventListener('click', () => {
  if (state.play) { state.play = null; state.until = outings.length; } else { close(); goTo(0); state.until = 0; state.play = { seconds: 26 }; }
  label();
  dirty = true;
});
label();
// Appena si tocca qualcosa la mappa è di chi guarda: la storia d'apertura non la sposta più da sola.
for (const what of ['pointerdown', 'wheel', 'keydown']) addEventListener(what, () => { if (state.play) state.play.first = false; }, { capture: true, passive: true });

/** Un punto rosso sulla mappa, con la sua quota: dove si sta guardando sul profilo. */
let pointed = null;
function pointAt(p) {
  pointed = p;
  $('punto').hidden = !p;
  if (p) $('punto').firstChild.textContent = `${number(p.h)} m`;
  dirty = true;
}

// ---------------------------------------------------------------- inquadrature

/** Lo spazio libero dai testi: la mappa si inquadra lì. */
function free() {
  if (small()) return [14, $('testa').getBoundingClientRect().bottom + 8, innerWidth - 14, (state.picked ? $('scheda') : $('zone')).getBoundingClientRect().top - 8];
  return [$('testa').getBoundingClientRect().right + 36, 24, $('lato').getBoundingClientRect().left - 24, $('zone').getBoundingClientRect().top - 12];
}
/** La scala a cui un riquadro sta nello spazio libero. */
function fit(box) {
  const [l, t, r, b] = free();
  return Math.min(0.12, Math.min((r - l) / Math.max(1500, box[2] - box[0]), Math.max(60, b - t) / Math.max(1500, box[3] - box[1])) * 0.9);
}
function frame(box, how = 'volo') {
  const [l, t, r, b] = free(), scale = fit(box);
  const centre = { x: (l + r) / 2, y: (t + b) / 2 };
  // Il centro dello schermo si sposta: la mappa deve restare ferma, poi muoversi.
  camera.now.x += (centre.x - camera.centre.x) / camera.now.scale;
  camera.now.y -= (centre.y - camera.centre.y) / camera.now.scale;
  Object.assign(camera.centre, centre);
  camera.go({ x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, scale }, how);
  dirty = true;
}
const union = (list) => list.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
const everywhere = (list) => union(list.filter((o) => o.box).map((o) => o.box));
const view = (i) => (i === MONDO ? [-WORLD / 2, -9e6, WORLD / 2, 9e6] : everywhere(i === TUTTE ? outings : outings.filter((o) => o.region === i)));
function current(i) {
  state.region = i;
  VIEWS.forEach(({ id }, k) => zoneButtons[k].setAttribute('aria-current', id === i));
  const it = zoneButtons[VIEWS.findIndex(({ id }) => id === i)]; // quella scelta va in mezzo, così si vedono le vicine
  if (it) $('zone').scrollTo({ left: it.offsetLeft - ($('zone').clientWidth - it.offsetWidth) / 2, behavior: calm.matches ? 'auto' : 'smooth' });
}
function goTo(i, how) { current(i); frame(view(i), how); }

const make = (tag, textContent) => Object.assign(document.createElement(tag), { textContent });
/** La scheda: un titolo, una riga, poi l'elenco delle uscite o il profilo di quella sola. */
function card(title, text, list) {
  const holder = $('scheda');
  holder.replaceChildren(make('h2', title), make('p', text));
  if (list.length > 1) {
    const ul = document.createElement('ul');
    for (const o of byDay(list)) {
      const li = document.createElement('li');
      li.append(o.name, ' ', make('span', date(o)));
      ul.append(li);
    }
    holder.append(ul);
  } else if (list[0].box) holder.append(profile(list[0]));
  else holder.append(make('p', 'La traccia non è sulla mappa.'));
  holder.append(button(cross, () => { dismiss(); canvas.focus({ preventScroll: true }); }, { 'aria-label': 'Chiudi', class: 'croce' }));
  holder.hidden = false;
  document.body.classList.add('scelto');
  if (list.length === 1 && list[0].box) drawProfile(list[0]);
}
/** Il profilo di un'uscita: passandoci sopra si vede sulla mappa in che punto si è. */
function profile(o) {
  const it = document.createElement('canvas'), path = course(data, o);
  it.setAttribute('role', 'img');
  it.setAttribute('aria-label', `Profilo: da ${number(path.low)} a ${number(path.high)} metri`);
  const seek = (e) => { const box = it.getBoundingClientRect(); pointAt(nearest(path, Math.max(0, ((e.clientX - box.left) / box.width) * path.long))); };
  it.addEventListener('pointerdown', seek);
  it.addEventListener('pointermove', seek);
  it.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false }); // altrimenti il tocco dopo si perde
  it.addEventListener('pointerleave', () => pointAt(null));
  it.addEventListener('pointercancel', () => pointAt(null));
  return it;
}
function drawProfile(o) {
  const path = course(data, o), w = $('scheda').clientWidth - (small() ? 28 : 36), most = small() ? 44 : 78, range = Math.max(1, path.high - path.low), tall = Math.min(0.09, (most - 10) / range), h = Math.min(most, range * tall + 22);
  drawCourse(brush($('scheda').querySelector('canvas'), w, h), path, { foot: h, wide: w / path.long, tall, ground: 7 });
}
/** Chiude la scheda; dopo un record torna a tutta la zona, dopo un tocco la mappa resta dov'è. */
function dismiss() { const back = state.picked?.id; close(); if (back) goTo(state.region); }
function choose(list) { state.chosen.fill(0); for (const o of list) state.chosen[o.index] = 1; }
/** Apre un record, o una delle uscite del diario. */
function show(record) {
  if (state.play) { state.play = null; state.until = outings.length; label(); }
  if (state.season >= 0 && record.outings.some((o) => o.season !== state.season)) setSeason(-1);
  pointAt(null);
  state.picked = record;
  const list = record.outings, [o] = list, drawn = list.filter((x) => x.box);
  const text = list.length > 1
    ? record.note ?? `${record.values[0]}, la prima a ${date(o)}`
    : `${date(o)}: ${km(o.km)}, ${number(o.up)} m in salita, ${time(o.hours)}`;
  card(list.length > 1 ? record.name : o.name, text, list);
  choose(list);
  diary.mark(record);
  if (drawn.length) { current(drawn[0].region); frame(everywhere(drawn)); }
  dirty = true;
}
function close() {
  if (!state.picked) return;
  state.picked = null;
  state.chosen.fill(0);
  $('scheda').hidden = true;
  document.body.classList.remove('scelto');
  diary.mark(null);
  pointAt(null);
  dirty = true;
}

/** Toccando un sentiero: quante volte ci sono passato e quando. */
function touchGround(event) {
  const at = camera.toMetres(event.clientX, event.clientY), reach = 18 / camera.now.scale;
  let best = reach, found = null;
  const seen = (o) => o.box && (state.season < 0 || o.season === state.season);
  // Quando una zona è diventata piccola non si tocca più un sentiero: si tocca lei, e ci si va.
  if (camera.now.scale < fit(view(0)) * 0.55) {
    const near = regions.map((_, i) => ({ i, box: view(i) })).filter(({ box }) => at.x > box[0] - reach && at.x < box[2] + reach && at.y > box[1] - reach && at.y < box[3] + reach).map(({ i, box }) => ({ i, d: Math.hypot(at.x - (box[0] + box[2]) / 2, at.y - (box[1] + box[3]) / 2) })).sort((a, b) => a.d - b.d)[0];
    close();
    if (near) goTo(near.i);
    return;
  }
  for (const o of outings) {
    if (!seen(o)) continue;
    const { box } = o;
    if (at.x < box[0] - reach || at.x > box[2] + reach || at.y < box[1] - reach || at.y > box[3] + reach) continue;
    for (const line of o.lines) for (let i = line.first; i < line.first + line.count; i++) {
      const d = Math.hypot(points[i * 5] - at.x, points[i * 5 + 1] - at.y);
      if (d < best) { best = d; found = [points[i * 5], points[i * 5 + 1]]; }
    }
  }
  if (!found) { if (state.picked) close(); return; }
  const here = outings.filter((o) => seen(o) && o.lines.some((line) => { for (let i = line.first; i < line.first + line.count; i++) if (Math.hypot(points[i * 5] - found[0], points[i * 5 + 1] - found[1]) < 34) return true; return false; }));
  state.picked = { outings: here };
  diary.mark(null);
  choose(here);
  const days = new Set(here.map((o) => o.turn)).size;
  card(days === 1 ? 'Qui sono passato una volta' : `Qui sono passato ${days} volte`, here.length === 1 ? `${here[0].name}, ${date(here[0])}: ${km(here[0].km)}` : 'In queste uscite:', here);
  dirty = true;
}

canvas.addEventListener('keydown', (e) => {
  const step = 90 / camera.goal.scale, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
  if (move) camera.go({ x: camera.goal.x + move[0], y: camera.goal.y + move[1] });
  else if (e.key === '+' || e.key === '=') camera.zoom(camera.centre.x, camera.centre.y, 1.4);
  else if (e.key === '-') camera.zoom(camera.centre.x, camera.centre.y, 1 / 1.4);
  else return;
  e.preventDefault();
  dirty = true;
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if ($('crediti').hidden) dismiss(); else credits(false); } });

// ---------------------------------------------------------------- disegno

// Cime, paesi, rifugi, laghi: li ha scelti e messi in ordine d'importanza tools/build-names.mjs, che dice anche da che ingrandimento mostrarli.
let names = null;
const nameAll = (labels) => makeNames($('nomi'), [
  ...labels.map((p, i) => ({ name: p.name, note: p.metres ? `${number(p.metres)} m` : '', kind: p.kind + (p.times ? ' salita' : '') + (p.far ? ' lontano' : ''), middle: p.kind === 'lago', sides: p.sides, at: p.at, least: p.least, weight: (p.kind === 'citta' && !p.far) || p.times ? 100 - i / 1e4 : 60 - i / 1e4 })),
  // Nazioni e regioni: dove ho camminato il nome è più scuro, e dice quanto.
  ...places.nations.map((p) => ({ name: p.name, note: often(p), kind: `stato${p.times ? ' mio' : ''}`, middle: true, at: p.at, least: p.times > 20 ? 0 : p.times ? 2e-4 : 1.1e-5 * 1.9 ** p.rank, most: 2.2e-3, weight: p.times ? 190 + p.times / 100 : 80 - p.rank, below: p.times > 20 })),
  ...places.regions.map((p) => ({ name: p.name, note: often(p), kind: `regione${p.times ? ' mio' : ''}`, middle: true, at: p.at, least: p.times ? 6e-4 : 9e-4, most: 0.012, weight: p.times ? 80 : 30 })),
].sort((a, b) => b.weight - a.weight));

function resize() {
  land.resize(...shape());
  names?.resized();
  diary.resize();
  rows.forEach(edges);
  if (state.picked?.id) show(state.picked); else goTo(state.region, 'subito');
  dirty = true;
}
setSeason(-1);
await document.fonts.ready;
resize();
addEventListener('resize', resize);
// I nomi sono tanti, e la mappa non li aspetta.
nearby.then((labels) => { names = nameAll(labels); dirty = true; });

let last = performance.now(), opening = true;
const since = last;
const target = [1, 0, 0, 0, 0], covered = {};
function tick(now) {
  requestAnimationFrame(tick);
  const seconds = Math.min(0.1, (now - last) / 1000);
  last = now;
  // La storia comincia appena c'è la mappa in bianco e nero; colori, confini e nomi arrivano mentre si disegna.
  // Se la rete è lenta, dopo un secondo bastano i tasselli larghi, sgranati.
  if (opening && land.ready && (land.tiles.ready || (now - since > 1000 && land.tiles.some) || now - since > 5000)) {
    opening = false;
    dirty = true;
    document.body.classList.add('pronta');
    if ($('avviso').firstElementChild) say(''); // via il segno di caricamento, ma non un errore
  }
  const moving = camera.step(seconds);
  if (moving) dirty = true;
  const pull = calm.matches ? 1 : 1 - Math.exp(-seconds * 6);
  for (let i = 0; i < 5; i++) {
    target[i] = i === state.season + 1 ? 1 : 0;
    const gap = target[i] - state.weights[i];
    if (Math.abs(gap) > 0.003) { state.weights[i] += gap * pull; dirty = true; } else state.weights[i] = target[i];
  }
  const quiet = state.picked ? 1 : 0;
  if (Math.abs(quiet - state.quiet) > 0.003) { state.quiet += (quiet - state.quiet) * pull; dirty = true; } else state.quiet = quiet;
  if (state.play && !opening) {
    state.until += (outings.length / state.play.seconds) * seconds;
    // Le Alpi stanno quasi tutte nella prima metà: poi si scende, e il resto si disegna da vicino.
    if (state.play.first && state.until > outings.length / 2) { state.play.first = false; goTo(0); }
    if (state.until >= outings.length) { state.until = outings.length; state.play = null; }
    label();
    dirty = true;
  }
  diary.fill(state.until);
  if (!dirty) return;
  dirty = false;
  const { x, y, scale } = camera.now;
  if (land.draw({ camera: [x, y, scale], centre: [camera.centre.x, camera.centre.y], paper: PAPER, whole: state.weights[0], seasons: state.weights.slice(1), until: state.play ? state.until : outings.length + 2, chosen: state.chosen, quiet: state.quiet, fat: small() ? 0.7 : 1 })) dirty = true;
  // Da molto lontano il nome dell'Italia sta sotto alla macchia di colore, non sopra.
  const placed = (item) => { const at = camera.toScreen(...item.at); if (item.below) at[1] += 34 * Math.min(1, Math.max(0, (6e-4 - scale) / 1.5e-4)) + 4000 * Math.max(0, 4e-4 - scale); return at; };
  const closer = small() ? scale * 1.5 : scale; // sul telefono si guarda più da vicino: a pari distanza ci stanno più nomi
  if (pointed) { const [px, py] = camera.toScreen(pointed.x, pointed.y); $('punto').style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`; }
  if (!names) return;
  // I nomi si rifanno solo se la mappa si è mossa, o se è cambiato quello che le sta sopra.
  const over = [names.measures, !!state.play, state.quiet === quiet, $('scheda').hidden, $('crediti').hidden].join();
  if (over !== covered.key || covered.picked !== state.picked) Object.assign(covered, { key: over, picked: state.picked, view: '', boxes: boxes($('testa'), ...$('stagioni').children, $('zone'), $('lato'), $('scheda'), $('lente'), $('crediti'), $('fonti')) });
  const view = [x, y, scale].join();
  if (view !== covered.view) {
    // Mentre la mappa si muove, nomi nuovi solo otto volte al secondo; quando si ferma, subito.
    const same = covered.view && moving && now - covered.last < 125;
    if (same) dirty = true; else Object.assign(covered, { view, last: now });
    const [a, b] = [camera.toMetres(0, 0), camera.toMetres(innerWidth, innerHeight)], west = Math.min(a.x, b.x), east = Math.max(a.x, b.x), south = Math.min(a.y, b.y) - 90 / scale, north = Math.max(a.y, b.y);
    names.place((item) => (closer < item.least || scale > (item.most ?? 9) || item.at[0] < west || item.at[0] > east || item.at[1] < south || item.at[1] > north + 90 / scale ? null : placed(item)), covered.boxes, same);
  }
}
requestAnimationFrame(tick);

// Il terreno arriva dopo le tracce, la zona più battuta per prima.
for (const region of regions) relief(region).then((r) => { land.add(region, r); dirty = true; }, (error) => { console.error(error); say(`Non riesco a leggere il rilievo: ${region.name}`); });

window.prova = { state, camera, data, land, free, get opening() { return opening; }, get names() { return Boolean(names); }, get pointed() { return pointed; } }; // per le prove automatiche
