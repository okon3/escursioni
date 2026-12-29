// Il resto del mondo, sotto il terreno a colori: rilievo in bianco e nero a tasselli e, sopra tutto, i confini.
import { unpack } from './dati.js';
import { square, WORLD } from './proiezione.js';

export const VIEW = `
uniform vec2 size; uniform vec3 camera; uniform vec2 centre;
vec2 project(vec2 m) { return centre + (m - camera.xy) * camera.z * vec2(1., -1.); }
vec4 place(vec2 p) { return vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0., 1.); }
`;
export const POSTS = 64;

const TILE_VERTEX = `${VIEW}
uniform vec4 box; out vec2 uv, spot;
void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); spot = mix(box.xy, box.zw, uv); gl_Position = place(spot); }`;
const TILE_FRAGMENT = `
in vec2 uv, spot; out vec4 paint;
uniform sampler2D tile; uniform vec3 camera; uniform vec2 centre; uniform float shown, reach, strength; uniform int posts; uniform vec2 post[${POSTS}]; uniform vec3 tint;
void main() {
  float v = texture(tile, uv).r; vec3 c = vec3(v);
  // Da lontano le zone esplorate sono più piccole di un punto: si allarga il colore, quel tanto che basta a vederle.
  if (strength > .004) {
    vec2 here = camera.xy + (spot - centre) / camera.z * vec2(1., -1.); float near = 1e9;
    for (int i = 0; i < posts; i++) near = min(near, distance(here, post[i]));
    c = mix(c, tint * (.35 + v * .85), (1. - smoothstep(.72, 1.1, near / reach)) * strength);
  }
  paint = vec4(c, shown);
}`;

/** I tasselli: carica quelli che servono, e finché non arrivano mostra quelli più larghi. */
export function makeTiles(base, changed) {
  const { gl } = base, MOST = 200, held = new Map(), here = new URL('../dati/mondo/', import.meta.url);
  let levels = null, program, empty, queue = [], busy = 0, turn = 0;
  fetch(new URL('indice.json', here)).then((r) => r.json()).then((index) => { levels = index.levels; changed(); }).catch(() => console.warn('Manca il rilievo del mondo: npm run dati'));

  const exists = (z, c, r) => levels[z].some(([c0, r0, c1, r1]) => c >= c0 && c <= c1 && r >= r0 && r <= r1);
  function pump() {
    while (busy < 8 && queue.length) {
      const name = queue.shift();
      if (held.has(name)) continue;
      const tile = { texture: null, since: 0, used: turn };
      held.set(name, tile);
      busy++;
      fetch(new URL(`${name}.webp`, here)).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then((blob) => createImageBitmap(blob, { colorSpaceConversion: 'none' })).then((image) => {
        tile.image = image;
      }, () => { tile.bad = true; }).finally(() => { busy--; changed(); pump(); });
    }
  }
  function upload(tile) {
    tile.texture = base.texture({ width: 512, height: 512, inside: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, data: tile.image, mips: true });
    tile.image.close();
    tile.image = null;
    tile.since = performance.now();
  }

  return {
    get waiting() { return busy + queue.length; },
    /** C'è tutto quello che serve a questa veduta; o almeno qualcosa. */
    get ready() { return Boolean(turn && !busy && !queue.length); },
    get some() { return [...held.values()].some((tile) => tile.texture); },
    get program() { return program; },
    setUp() { program = base.program(TILE_VERTEX, TILE_FRAGMENT); empty = gl.createVertexArray(); held.clear(); },
    draw(shared, width, height, ratio) {
      if (!levels) return false;
      turn++;
      const [x, y, scale] = shared.camera, [cx, cy] = shared.centre, now = performance.now();
      const zoom = Math.min(levels.length - 1, Math.max(0, Math.ceil(Math.log2((scale * ratio * WORLD) / 512) - 0.35)));
      // I bordi di due tasselli vicini vengono dallo stesso conto: niente fessure.
      const all = square(0, 0, 0), px = (c, z) => cx + (all.x + (c * WORLD) / 2 ** z - x) * scale, py = (r, z) => cy - (all.y + WORLD - (r * WORLD) / 2 ** z - y) * scale;
      const side = (WORLD * scale) / 2 ** zoom, first = [Math.floor(-px(0, zoom) / side), Math.floor(-py(0, zoom) / side)], last = [Math.floor((width - px(0, zoom)) / side), Math.floor((height - py(0, zoom)) / side)];
      const wanted = new Map(), draws = new Map();
      for (let r = Math.max(0, first[1]); r <= Math.min(2 ** zoom - 1, last[1]); r++) for (let c = Math.max(0, first[0]); c <= Math.min(2 ** zoom - 1, last[0]); c++) {
        let z = zoom, a = c, b = r;
        while (z && (!exists(z, a, b) || held.get(`${z}-${a}-${b}`)?.bad)) { z--; a >>= 1; b >>= 1; }
        wanted.set(`${z}-${a}-${b}`, Math.hypot((px(a + 0.5, z) - cx) / width, (py(b + 0.5, z) - cy) / height));
        for (; z >= 0; z--, a >>= 1, b >>= 1) {
          const name = `${z}-${a}-${b}`, tile = held.get(name);
          if (!tile || tile.bad || (!tile.texture && !tile.image)) continue;
          if (!tile.texture) upload(tile);
          draws.set(name, [z, a, b, tile]);
          if (now - tile.since > 260) break;
        }
      }
      if (!held.get('0-0-0')) wanted.set('0-0-0', -1);
      queue = [...wanted].filter(([name]) => !held.has(name)).sort((a, b) => a[1] - b[1]).map(([name]) => name);
      pump();

      gl.bindVertexArray(empty);
      let coming = false;
      for (const [z, c, r, tile] of [...draws.values()].sort((a, b) => a[0] - b[0])) {
        tile.used = turn;
        const shown = Math.min(1, (now - tile.since) / 260);
        coming ||= shown < 1;
        base.bind(0, tile.texture);
        program.use({ ...shared, box: [px(c, z), py(r, z), px(c + 1, z), py(r + 1, z)], tile: 0, shown });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (held.size > MOST) for (const [name, tile] of [...held].filter(([name, t]) => t.texture && t.used < turn && !name.startsWith('0-')).sort((a, b) => a[1].used - b[1].used).slice(0, held.size - MOST)) { gl.deleteTexture(tile.texture); held.delete(name); }
      return coming;
    },
  };
}

// ---------------------------------------------------------------- confini

const LINE_VERTEX = `${VIEW}
layout(location = 0) in vec4 ends; layout(location = 1) in vec2 about;
uniform vec3 wide, strong; out vec2 at; flat out vec4 way; flat out vec2 kind; flat out float along; 
void main() {
  int k = int(about.y); vec2 p = project(ends.xy), q = project(ends.zw), d = q - p; float l = length(d);
  if (strong[k] < .01 || max(p.x, q.x) < -9. || max(p.y, q.y) < -9. || min(p.x, q.x) > size.x + 9. || min(p.y, q.y) > size.y + 9.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  d = l > .0001 ? d / l : vec2(1., 0.);
  float reach = wide[k] * .5 + 3.; vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  at = mix(p, q, c.x) + d * (c.x * 2. - 1.) * reach + vec2(-d.y, d.x) * (c.y * 2. - 1.) * reach;
  way = vec4(p, q); kind = vec2(wide[k] * .5, k); along = about.x;
  gl_Position = place(at);
}`;
const LINE_FRAGMENT = `
in vec2 at; flat in vec4 way; flat in vec2 kind; flat in float along; out vec4 paint;
uniform vec3 camera, strong; uniform float dash;
void main() {
  vec2 d = way.zw - way.xy; float t = clamp(dot(at - way.xy, d) / max(dot(d, d), .0001), 0., 1.), off = length(at - way.xy - d * t);
  float ink = 1. - smoothstep(kind.x - .5, kind.x + .6, off), light = 1. - smoothstep(kind.x + .4, kind.x + 2.6, off), force = strong[int(kind.y)];
  // I confini di regione sono tratteggiati: il passo sta sul terreno, così non scorre muovendo la mappa.
  if (kind.y > .5) { float s = fract((along + t * length(d) / camera.z) / dash), edge = 1.2 / (dash * camera.z); ink *= smoothstep(0., edge, s) * (1. - smoothstep(.62, .62 + edge, s)); }
  paint = vec4(kind.y < .5 ? ink * force : 0., kind.y > .5 ? ink * force : 0., light * force, 1.);
}`;
/** Un triangolo che copre tutto lo schermo. */
export const OVER_VERTEX = 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }';
const OVER_FRAGMENT = `
out vec4 paint; uniform sampler2D lines, steps; uniform vec2 pixels;
void main() {
  vec2 here = gl_FragCoord.xy / pixels; vec4 l = texture(lines, here);
  float ink = max(l.r * .92, l.g * .84), light = l.b * .5, all = max(ink, light);
  if (all < .004) discard;
  // Dove passa un sentiero il confine si fa da parte: il crinale tra Emilia e Toscana l'ho fatto quasi tutto a piedi.
  paint = vec4(mix(vec3(.985), vec3(.09, .14, .12), ink / all), all * (1. - .72 * texture(steps, here).g));
}`;
const STRIDE = 6;

export function makeBorders(base, changed) {
  const { gl } = base;
  let levels = null, made = null;
  unpack('confini.gz').then((bytes) => {
    let at = 0;
    const unsigned = () => { let v = 0, k = 1, b; do { b = bytes[at++]; v += (b & 127) * k; k *= 128; } while (b & 128); return v; };
    const signed = () => { const v = unsigned(); return v & 1 ? -(v + 1) / 2 : v / 2; };
    levels = [250, 25, 5].map((unit) => {
      const out = [];
      for (let n = unsigned(); n > 0; n--) {
        const kind = unsigned(), count = unsigned();
        let x = 0, y = 0, long = 0;
        for (let i = 0; i < count; i++) {
          const px = x, py = y;
          x += signed() * unit; y += signed() * unit;
          if (i) { out.push(px, py, x, y, long, kind); long += Math.hypot(x - px, y - py); }
        }
      }
      return Float32Array.from(out);
    });
    if (made) upload();
    changed();
  }).catch((error) => console.warn(`Mancano i confini: ${error.message}`));
  function upload() {
    made.levels = levels.map((numbers) => {
      const it = gl.createVertexArray();
      gl.bindVertexArray(it);
      base.buffer(numbers);
      base.attribute(0, 4, STRIDE, 0, 1); base.attribute(1, 2, STRIDE, 4, 1);
      gl.bindVertexArray(null);
      return { it, count: numbers.length / STRIDE };
    });
  }
  const fade = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  return {
    get ready() { return Boolean(made?.levels && made.line.ready && made.over.ready); },
    setUp() { made = { line: base.program(LINE_VERTEX, LINE_FRAGMENT), over: base.program(OVER_VERTEX, OVER_FRAGMENT), empty: gl.createVertexArray() }; if (levels) upload(); },
    /** Le linee in un disegno a parte, tenendo il più forte: dove due tratti si toccano non si vede il nodo. */
    trace(shared) {
      if (!this.ready) return;
      const scale = shared.camera[2], { it, count } = made.levels[scale < 4e-4 ? 0 : scale < 4e-3 ? 1 : 2];
      const dash = 2 ** Math.round(Math.log2(9 / scale)); // metri: tra 6 e 13 pixel
      made.line.use({ ...shared, wide: [scale < 3e-4 ? 1 : 2, 1.5, 1.1], strong: [1, fade(1.6e-4, 5e-4, scale), 0.7 * fade(7e-4, 1.6e-3, scale)], dash });
      gl.bindVertexArray(it);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    },
    over(shared, lines, steps) {
      if (!this.ready) return;
      base.bind(0, lines); base.bind(1, steps);
      made.over.use({ ...shared, lines: 0, steps: 1 });
      gl.bindVertexArray(made.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
