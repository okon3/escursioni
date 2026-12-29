// I nomi pubblicati in site/dati/nomi.json: al posto giusto, senza doppioni, e quanti ne servono a ogni ingrandimento.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { toWorld } from '../site/codice/proiezione.js';
import { PEAKS } from '../tools/places.mjs';

const file = new URL('../site/dati/nomi.json', import.meta.url), skip = existsSync(file) ? false : 'mancano i nomi', names = skip ? [] : JSON.parse(readFileSync(file, 'utf8'));
const KINDS = ['citta', 'paese', 'frazione', 'cima', 'passo', 'rifugio', 'lago', 'cascata', 'luogo'];

test('ogni nome ha un tipo che la mappa sa disegnare, ed è scritto bene', { skip }, () => {
  const style = readFileSync(new URL('../site/stile.css', import.meta.url), 'utf8');
  for (const kind of KINDS) assert.ok(style.includes(`.nome.${kind}`), `manca il segno per ${kind}`);
  for (const n of names) {
    assert.ok(KINDS.includes(n.kind), `${n.name}: ${n.kind}`);
    assert.ok(n.name === n.name.trim() && n.name.length > 1 && n.name.length <= 38 && !/[()]|'| - |undefined/.test(n.name), `scritto male: "${n.name}"`);
    assert.ok(n.at.every(Number.isInteger) && n.least > 0 && n.least < 0.61, n.name);
    if (n.sides) assert.deepEqual(n.sides.split(' ').sort(), ['des', 'sin', 'sop', 'sot'], n.name);
  }
});

test('le cime scelte a mano ci sono, sul punto giusto e con la quota ufficiale', { skip }, () => {
  for (const [name, lat, lon, metres] of PEAKS) {
    const it = names.find((n) => n.name === name && n.kind === 'cima'), [x, y] = toWorld(lat, lon);
    assert.ok(it, `manca ${name}`);
    assert.ok(Math.hypot(it.at[0] - x, it.at[1] - y) < 120, `${name} è fuori posto`);
    assert.equal(it.metres, metres, name);
  }
  assert.ok(names.find((n) => n.name === 'Monte Cimone').times >= 5);
});

test('ci sono i luoghi che contano', { skip }, () => {
  for (const name of ['Bologna', 'Firenze', 'Sestola', 'San Luca', 'Lago Scaffaiolo', 'Tre Cime di Lavaredo', 'Marmolada', 'Lago di Bohinj', 'Riva del Garda', 'Parigi', 'Monte Bianco', 'Roma']) assert.ok(names.some((n) => n.name === name), `manca ${name}`);
});

test('niente doppioni vicini, e a ogni ingrandimento i nomi hanno posto', { skip }, () => {
  const near = names.filter((n) => !n.far);
  near.forEach((a, i) => { for (const b of near.slice(i + 1)) if (a.name === b.name && a.kind === b.kind) assert.ok(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > 600, `${a.name} c’è due volte`); });
  for (const scale of [0.0014, 0.005, 0.02, 0.08]) {
    const seen = near.filter((n) => n.least <= scale);
    let tight = 0;
    seen.forEach((a, i) => { if (seen.slice(0, i).some((b) => Math.hypot(a.at[0] - b.at[0], (a.at[1] - b.at[1]) * 2.2) * scale < 40)) tight++; });
    assert.ok(seen.length > 0 && tight < seen.length * 0.05, `a ${scale} sono troppo fitti: ${tight} su ${seen.length}`);
  }
});
