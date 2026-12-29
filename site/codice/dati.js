// Carica tracce e rilievo, e ne ricava totali e record.
const here = new URL('../dati/', import.meta.url);

export async function unpack(name) {
  const answer = await fetch(new URL(name, here));
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return new Uint8Array(await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

export const SEASONS = ['inverno', 'primavera', 'estate', 'autunno'];

export async function load() {
  const [info, bytes] = await Promise.all([fetch(new URL('uscite.json', here)).then((r) => r.json()), unpack('tracce.gz')]);
  const { regions, outings } = info;

  let at = 0;
  const unsigned = () => { let v = 0, k = 1, b; do { b = bytes[at++]; v += (b & 127) * k; k *= 128; } while (b & 128); return v; };
  const signed = () => { const v = unsigned(); return v & 1 ? -(v + 1) / 2 : v / 2; };
  const points = []; // x, y, quota, passaggi, passaggi nella stagione
  const lines = [];
  outings.forEach((o, index) => {
    o.index = index;
    o.lines = [];
    for (let n = unsigned(); n > 0; n--) {
      const count = unsigned(), line = { outing: index, first: points.length / 5, count };
      let x = 0, y = 0, h = 0;
      for (let i = 0; i < count; i++) {
        x += signed(); y += signed(); h += signed();
        points.push(x, y, h, unsigned() / 8, unsigned() / 8);
      }
      o.lines.push(line);
      lines.push(line);
    }
    o.date = new Date(`${o.month}-15T12:00:00`); // del giorno si sa solo il mese
    o.box = null;
    for (const line of o.lines) for (let i = line.first; i < line.first + line.count; i++) {
      const [x, y] = [points[i * 5], points[i * 5 + 1]];
      o.box = o.box ? [Math.min(o.box[0], x), Math.min(o.box[1], y), Math.max(o.box[2], x), Math.max(o.box[3], y)] : [x, y, x, y];
    }
  });
  const all = summary(outings, regions);
  for (let i = 3, most = 0; i < points.length; i += 5) if (points[i] > most) all.totals.most = Math.round(most = points[i]);
  return { ...info, points: Float32Array.from(points), lines, ...all };
}

function summary(outings, regions) {
  const total = (list, field) => list.reduce((sum, o) => sum + o[field], 0);
  const best = (field) => outings.reduce((a, b) => (b[field] > a[field] ? b : a));
  const totals = {
    outings: outings.length, days: new Set(outings.map((o) => o.turn)).size,
    km: total(outings, 'km'), up: total(outings, 'up'), hours: total(outings, 'hours'), years: [outings[0].month.slice(0, 4), outings.at(-1).month.slice(0, 4)],
  };
  const journey = outings.filter((o) => o.name.startsWith('Via degli Dei'));
  const peak = regions.flatMap((r) => r.peaks.map((p) => ({ ...p, region: r }))).reduce((a, b) => (b.times > a.times ? b : a));
  const onPeak = outings.filter((o) => o.peaks.includes(peak.name));
  const longest = best('km'), climb = best('up'), high = best('high'), hours = best('hours');
  const records = [
    { id: 'lunga', title: 'La più lunga', name: longest.name, value: km(longest.km), outings: [longest] },
    { id: 'salita', title: 'Più salita', name: climb.name, value: `${number(climb.up)} m`, outings: [climb] },
    { id: 'alta', title: 'La più alta', name: high.peaks[0] ?? high.name, value: `${number(high.high)} m`, outings: [high] },
    { id: 'viaggio', title: 'Il viaggio più lungo', name: 'Via degli Dei', value: `${journey.length} giorni`, outings: journey, note: `${km(total(journey, 'km'))} da Bologna a Firenze` },
    { id: 'cima', title: 'Dove torno sempre', name: peak.name, value: `${peak.times} volte`, outings: onPeak, peak },
    { id: 'ore', title: 'Più ore in cammino', name: hours.name, value: time(hours.hours), outings: [hours] },
  ];
  return { totals, records };
}

const styles = [0, 1].map((digits) => new Intl.NumberFormat('it-IT', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: 'always' }));
export const number = (v, digits = 0) => styles[digits].format(v);
// Numero e unità non si separano mai a fine riga.
export const km = (v) => `${number(v, v < 100 ? 1 : 0)}\u00a0km`;
export const time = (hours) => { const m = Math.round(hours * 60); return `${Math.floor(m / 60)}\u00a0h\u00a0${String(m % 60).padStart(2, '0')}`; };
/** Le uscite giorno per giorno: due registrazioni dello stesso giorno sono un passaggio solo, con i due nomi. */
export const byDay = (outings) => [...Map.groupBy(outings, (o) => o.turn).values()].map((list) => ({ name: [...new Set(list.map((o) => o.name))].join(' e '), date: list[0].date }));
export const date = (o) => o.date.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });

/** Pendenze, ombre e acque di una zona, da sud a nord. Il lavoro pesante sta in un altro thread. */
let worker, asked = 0;
const waiting = new Map();
function ask(job) {
  if (!worker) {
    worker = new Worker(new URL('rilievo.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w.no(new Error(data.error)) : w.yes(data); };
    worker.onerror = (e) => { for (const w of waiting.values()) w.no(new Error(e.message)); waiting.clear(); };
  }
  return new Promise((yes, no) => { waiting.set(++asked, { yes, no }); worker.postMessage({ ...job, id: asked }); });
}
export const relief = (region) => ask({ region: { id: region.id, columns: region.columns, rows: region.rows, cell: region.cell } });
