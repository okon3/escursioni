// Legge le quote dai riquadri Copernicus: GeoTIFF a tasselli, float32, deflate, predittore 3.
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { tileName } from './fetch-relief.mjs';

const RAW = new URL('../raw/rilievo/', import.meta.url);

function decode(file) {
  if (file.toString('latin1', 0, 2) !== 'II') throw new Error('TIFF non previsto');
  const directory = file.readUInt32LE(4), tag = {};
  for (let i = 0, n = file.readUInt16LE(directory); i < n; i++) {
    const at = directory + 2 + i * 12;
    const type = file.readUInt16LE(at + 2), count = file.readUInt32LE(at + 4);
    const size = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 12: 8 }[type];
    if (!size) continue;
    const from = count * size > 4 ? file.readUInt32LE(at + 8) : at + 8;
    const read = { 1: (o) => file[o], 2: (o) => file[o], 3: (o) => file.readUInt16LE(o), 4: (o) => file.readUInt32LE(o), 5: () => 0, 12: (o) => file.readDoubleLE(o) }[type];
    tag[file.readUInt16LE(at)] = Array.from({ length: count }, (_, k) => read(from + k * size));
  }
  const [width] = tag[256], [height] = tag[257], [tw] = tag[322], [th] = tag[323];
  const predictor = tag[317]?.[0] ?? 1;
  if (tag[258][0] !== 32 || ![8, 32946].includes(tag[259][0]) || ![1, 3].includes(predictor)) throw new Error(`Formato non previsto: ${tag[258]} ${tag[259]} ${predictor}`);
  const grid = new Float32Array(width * height), across = Math.ceil(width / tw);
  tag[324].forEach((offset, i) => {
    const bytes = inflateSync(file.subarray(offset, offset + tag[325][i]));
    const x0 = (i % across) * tw, y0 = Math.floor(i / across) * th, row = tw * 4;
    const line = Buffer.alloc(row);
    for (let y = 0; y < th && y0 + y < height; y++) {
      const source = bytes.subarray(y * row, (y + 1) * row);
      if (predictor === 3) {
        for (let k = 1; k < row; k++) source[k] = (source[k] + source[k - 1]) & 255;
        for (let x = 0; x < tw; x++) for (let b = 0; b < 4; b++) line[x * 4 + 3 - b] = source[b * tw + x];
      } else source.copy(line);
      for (let x = 0; x < tw && x0 + x < width; x++) grid[(y0 + y) * width + x0 + x] = line.readFloatLE(x * 4);
    }
  });
  const [sx, sy] = tag[33550], tie = tag[33922];
  return { grid, width, height, west: tie[3] + sx / 2, north: tie[4] - sy / 2, sx, sy };
}

const tiles = new Map();
/** Prepara i riquadri che servono e restituisce la funzione quota(lat, lon). */
export async function relief(corners) {
  for (const [lat, lon] of corners) {
    const name = tileName(lat, lon);
    if (!tiles.has(name)) tiles.set(name, await readFile(new URL(name, RAW)).then(decode, () => null));
  }
  const cell = (row, column, lat, lon) => {
    // Vicino al bordo il valore può stare nel riquadro accanto.
    const tile = tiles.get(tileName(Math.floor(lat), Math.floor(lon)));
    if (!tile) return 0; // Mare, o fuori da quello che è stato scaricato.
    return tile.grid[Math.min(tile.height - 1, Math.max(0, row)) * tile.width + Math.min(tile.width - 1, Math.max(0, column))];
  };
  return (lat, lon) => {
    const tile = tiles.get(tileName(Math.floor(lat), Math.floor(lon)));
    if (!tile) return 0;
    const x = (lon - tile.west) / tile.sx, y = (tile.north - lat) / tile.sy;
    const c = Math.floor(x), r = Math.floor(y), fx = x - c, fy = y - r;
    return (cell(r, c, lat, lon) * (1 - fx) + cell(r, c + 1, lat, lon) * fx) * (1 - fy)
      + (cell(r + 1, c, lat, lon) * (1 - fx) + cell(r + 1, c + 1, lat, lon) * fx) * fy;
  };
}
