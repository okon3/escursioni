const RAD = Math.PI / 180, EARTH = 6371008.8;

/** Metri tra due punti vicini { lat, lon }. */
export const distance = (a, b) =>
  EARTH * Math.hypot((b.lon - a.lon) * RAD * Math.cos(((a.lat + b.lat) / 2) * RAD), (b.lat - a.lat) * RAD);

/** Punto spostato di tanti metri verso est e verso nord. */
export const shift = (p, east, north) => ({
  lat: p.lat + north / EARTH / RAD,
  lon: p.lon + east / (EARTH * Math.cos(p.lat * RAD)) / RAD,
});

/** Proiezione piana attorno a un centro: metri verso est e verso nord. */
export function plane(centre) {
  const kx = EARTH * RAD * Math.cos(centre.lat * RAD), ky = EARTH * RAD;
  return {
    to: (p) => [(p.lon - centre.lon) * kx, (p.lat - centre.lat) * ky],
    from: (x, y) => ({ lat: centre.lat + y / ky, lon: centre.lon + x / kx }),
  };
}

// UTM, ellissoide WGS84
const A = 6378137, F = 1 / 298.257223563, N = F / (2 - F), K0 = 0.9996;
const E = Math.sqrt(F * (2 - F)), MEAN = (A / (1 + N)) * (1 + N ** 2 / 4 + N ** 4 / 64);
const ALPHA = [N / 2 - (2 * N ** 2) / 3 + (5 * N ** 3) / 16, (13 * N ** 2) / 48 - (3 * N ** 3) / 5, (61 * N ** 3) / 240];

/** Da latitudine e longitudine a metri UTM [est, nord], emisfero nord. Serie di Krüger: errore sotto il millimetro. */
export function utm(lat, lon, zone) {
  const phi = lat * RAD, away = (lon - (zone * 6 - 183)) * RAD, s = Math.sin(phi);
  const t = Math.sinh(Math.atanh(s) - E * Math.atanh(E * s));
  const xi = Math.atan2(t, Math.cos(away)), eta = Math.atanh(Math.sin(away) / Math.hypot(1, t));
  let x = eta, y = xi;
  ALPHA.forEach((a, i) => {
    const j = 2 * (i + 1);
    x += a * Math.cos(j * xi) * Math.sinh(j * eta);
    y += a * Math.sin(j * xi) * Math.cosh(j * eta);
  });
  return [500000 + K0 * MEAN * x, K0 * MEAN * y];
}
