// La proiezione della mappa del mondo: Mercatore, in metri veri alla latitudine dell'Appennino. La usano il sito e gli strumenti.
export const LAT0 = 44.2, LON0 = 11;
const RAD = Math.PI / 180, K = 6371008.8 * Math.cos(LAT0 * RAD), up = (lat) => Math.asinh(Math.tan(lat * RAD));
export const WORLD = 2 * Math.PI * K; // quanto è largo il mondo intero
export const toWorld = (lat, lon) => [(lon - LON0) * RAD * K, (up(lat) - up(LAT0)) * K];
export const fromWorld = (x, y) => [Math.atan(Math.sinh(y / K + up(LAT0))) / RAD, x / K / RAD + LON0];
/** Un quadrato della griglia di tasselli: angolo sud-ovest e lato. A livello 0 ce n'è uno solo, con tutto il mondo. */
export function square(zoom, column, row) {
  const side = WORLD / 2 ** zoom;
  return { x: -((LON0 + 180) / 360) * WORLD + column * side, y: WORLD / 2 - up(LAT0) * K - (row + 1) * side, side };
}
const EARTH = 6371008.8 * RAD; // metri in un grado, come in tools/geo.mjs
/** Porta tracce, cime, paesi e riquadri dal piano di ogni zona a quello della mappa del mondo. */
export function onWorld({ regions, outings, points, records }) {
  for (const r of regions) {
    const wide = EARTH * Math.cos(r.centre[0] * RAD), put = (x, y) => toWorld(r.centre[0] + y / EARTH, r.centre[1] + x / wide);
    for (const p of r.peaks) p.at = put(...p.at);
    // Il riquadro del rilievo: in larghezza basta una scala, in altezza la proiezione curva un poco. [ovest, sud, larghezza, pendenza, curva]
    const [x0, y0] = put(r.west, r.south), [x1, y1] = put(r.west + r.columns * r.cell, r.south + (r.rows * r.cell) / 2), y2 = put(0, r.south + r.rows * r.cell)[1];
    r.sheet = { x: x0, y: y0, wide: x1 - x0, tall: y2 - y0, rise: [y0, 4 * y1 - 3 * y0 - y2, 2 * (y0 + y2 - 2 * y1)] };
    for (const o of outings) if (regions[o.region] === r && o.box) {
      for (const line of o.lines) for (let i = line.first * 5; i < (line.first + line.count) * 5; i += 5) [points[i], points[i + 1]] = put(points[i], points[i + 1]);
      o.box = [...put(o.box[0], o.box[1]), ...put(o.box[2], o.box[3])];
    }
  }
  for (const { peak } of records) if (peak) peak.at = peak.region.peaks.find((p) => p.name === peak.name).at;
}
