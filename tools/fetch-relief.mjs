// Scarica il rilievo (Copernicus DEM GLO-30) in raw/rilievo/.
// Si chiedono riquadri interi di un grado: chi li serve non può ricavarne dove passano le tracce.
import { mkdir, readdir, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const TILES = [
  [42, 12], [43, 10], [43, 11], [43, 12], [44, 9], [44, 10], [44, 11], [44, 12],
  [45, 10], [46, 8], [46, 11], [46, 12], [46, 13], [47, 8],
];
const OUT = new URL('../raw/rilievo/', import.meta.url);
export const tileName = (lat, lon) => `N${lat}E${String(lon).padStart(3, '0')}.tif`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir(OUT, { recursive: true });
  const present = new Set(await readdir(OUT));
  const todo = TILES.filter(([lat, lon]) => !present.has(tileName(lat, lon)));
  async function worker() {
    for (let tile; (tile = todo.shift());) {
      const [lat, lon] = tile;
      const id = `Copernicus_DSM_COG_10_N${lat}_00_E${String(lon).padStart(3, '0')}_00_DEM`;
      const answer = await fetch(`https://copernicus-dem-30m.s3.amazonaws.com/${id}/${id}.tif`);
      if (!answer.ok) throw new Error(`${id}: ${answer.status}`);
      const file = new URL(tileName(lat, lon), OUT);
      await writeFile(new URL(`${file.href}.part`), Buffer.from(await answer.arrayBuffer()));
      await rename(new URL(`${file.href}.part`), file);
      console.log(tileName(lat, lon));
    }
  }
  await Promise.all([worker(), worker(), worker()]);
}
