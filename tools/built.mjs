// Legge i file pubblicati in site/dati/ come fa il sito, ma restituisce latitudine e longitudine.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { plane } from './geo.mjs';

const folder = new URL('../site/dati/', import.meta.url);

export function readBuilt() {
  const { regions, outings } = JSON.parse(readFileSync(new URL('uscite.json', folder), 'utf8'));
  const bytes = gunzipSync(readFileSync(new URL('tracce.gz', folder)));
  let at = 0;
  const unsigned = () => { let v = 0, k = 1, b; do { b = bytes[at++]; v += (b & 127) * k; k *= 128; } while (b & 128); return v; };
  const signed = () => { const v = unsigned(); return v & 1 ? -(v + 1) / 2 : v / 2; };
  for (const o of outings) {
    o.lines = Array.from({ length: unsigned() }, () => {
      const flat = plane({ lat: regions[o.region].centre[0], lon: regions[o.region].centre[1] });
      let x = 0, y = 0, h = 0;
      return Array.from({ length: unsigned() }, () => { x += signed(); y += signed(); h += signed(); return { x, y, h, ...flat.from(x, y), rank: unsigned() / 8, inSeason: unsigned() / 8 }; });
    });
  }
  if (at !== bytes.length) throw new Error('tracce.gz: avanzano dei byte');
  return { regions, outings };
}
