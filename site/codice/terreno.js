// Disegna la mappa. Prima i passaggi, tenendo per ogni punto il numero più alto; poi il mondo in bianco e nero, il rilievo
// a colori attorno ai percorsi e, sopra, i sentieri in rosso: più larghi e più scuri dove torno. Per ultimi i confini.
// I sentieri non aspettano il rilievo: su un telefono arriva qualche secondo dopo, e intanto la storia si disegna.
import { makeGl, SEGMENT, segments } from './gl.js';
import { makeBorders, makeTiles, OVER_VERTEX, POSTS, VIEW } from './mondo.js';

const STEPS_VERTEX = `${VIEW}
layout(location = 0) in vec3 a; layout(location = 1) in vec3 b;
layout(location = 2) in vec4 ranks; layout(location = 3) in vec2 meta;
uniform float whole; uniform vec4 seasons; uniform float until, fat; uniform vec4 chosen[64];
flat out vec2 p0, p1; flat out vec2 rank; flat out vec3 kind; flat out float core; out vec2 at;
void main() {
  float mine = seasons[int(meta.y)], weight = whole + mine;
  int nth = int(meta.x); float picked = chosen[nth >> 2][nth & 3];
  if (weight < .004 || meta.x > until) { gl_Position = vec4(2., 2., 2., 1.); return; }
  rank = (ranks.xy * whole + ranks.zw * mine) / weight;
  float r = max(rank.x, rank.y), fresh = 1. - smoothstep(0., 1.6, until - meta.x); // appena disegnato
  p0 = project(a.xy); p1 = project(b.xy);
  core = max((1.05 + .5 * r) * fat, (5. + 2.4 * r) * camera.z) + picked * .9 + fresh * 1.6;
  float reach = core + 1.7 + 2.;
  vec2 way = p1 - p0; float l = length(way); way = l > .0001 ? way / l : vec2(1., 0.);
  float t = float(gl_VertexID & 1), s = float(gl_VertexID >> 1) * 2. - 1.;
  at = mix(p0, p1, t) + way * (t * 2. - 1.) * reach + vec2(-way.y, way.x) * s * reach;
  kind = vec3(min(weight, 1.), picked, fresh);
  gl_Position = place(at);
}`;
const STEPS_FRAGMENT = `
flat in vec2 p0, p1; flat in vec2 rank; flat in vec3 kind; flat in float core; in vec2 at;
out vec4 paint;
void main() {
  vec2 w = p1 - p0; float t = clamp(dot(at - p0, w) / max(dot(w, w), .0001), 0., 1.);
  float d = length(at - p0 - w * t), r = mix(rank.x, rank.y, t);
  float inner = 1. - smoothstep(core - .6, core + .6, d);
  float edge = 1. - smoothstep(core + 1., core + 2.3, d);
  paint = vec4(inner * kind.x * (.12 + r * .11), edge * kind.x, inner * kind.y, inner * kind.z);
}`;

// Il colore di ogni stagione, e di tutto l'anno, dove i sentieri non si distinguono più. Dal mondo intero è rosso: una macchia sola che dice dove sono stato.
const FAR = [[0.62, 0.78, 0.93], [0.60, 0.84, 0.40], [0.93, 0.82, 0.36], [0.95, 0.66, 0.32]], FAR_ALL = [0.52, 0.80, 0.56], RED = [1.05, 0.13, 0.20];
const STRIPS = 32; // la proiezione curva un poco i riquadri
const LAND_VERTEX = `${VIEW}
uniform vec2 across; uniform vec3 rise; out vec2 uv, world;
void main() {
  uv = vec2(gl_VertexID & 1, float(gl_VertexID >> 1) / STRIPS.);
  world = vec2(across.x + uv.x * across.y, rise.x + uv.y * (rise.y + uv.y * rise.z));
  gl_Position = place(project(world));
}`.replace('STRIPS', STRIPS);
const LAND_FRAGMENT = `
in vec2 uv, world; out vec4 paint;
uniform sampler2D land, near, water;
uniform vec3 camera; uniform float whole; uniform vec4 seasons; uniform float shown;
vec2 way(vec2 p) { uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; float a = float(n >> 8) * 3.7450704e-7; return vec2(cos(a), sin(a)); }
float noise(vec2 p) { vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(dot(way(i), f), dot(way(i + vec2(1., 0.)), f - vec2(1., 0.)), u.x), mix(dot(way(i + vec2(0., 1.)), f - vec2(0., 1.)), dot(way(i + 1.), f - 1.), u.x), u.y); }
// Ogni grana è girata di un angolo suo, così non si vede la griglia; sparisce quando è più fine dei pixel.
float grain(float metres, vec2 off) { float a = metres * 1.7, c = cos(a), s = sin(a); return noise(mat2(c, s, -s, c) * world / metres + off * 17.) * smoothstep(2.5, 8., metres * camera.z); }
// Le tinte di un atlante: ogni quota ha la sua, dal verde acqua delle valli all'albicocca delle cime. Ogni stagione ha il suo atlante.
vec3 ground(int s, float up) {
  vec3 a, b, c, d, e;
  if (s == 0) { a = vec3(.68, .80, .88); b = vec3(.78, .87, .93); c = vec3(.88, .93, .97); d = vec3(.94, .965, .99); e = vec3(.985, .985, 1.); }
  else if (s == 1) { a = vec3(.50, .77, .55); b = vec3(.64, .84, .47); c = vec3(.80, .90, .55); d = vec3(.93, .93, .64); e = vec3(.95, .86, .70); }
  else if (s == 2) { a = vec3(.62, .77, .42); b = vec3(.82, .83, .40); c = vec3(.96, .85, .46); d = vec3(.98, .84, .50); e = vec3(.95, .74, .54); }
  else if (s == 3) { a = vec3(.80, .77, .50); b = vec3(.91, .75, .46); c = vec3(.94, .74, .50); d = vec3(.93, .70, .54); e = vec3(.90, .68, .62); }
  else { a = vec3(.46, .73, .64); b = vec3(.58, .79, .57); c = vec3(.79, .86, .60); d = vec3(.95, .87, .60); e = vec3(.94, .75, .60); }
  vec3 tint = mix(a, b, smoothstep(40., 520., up));
  tint = mix(tint, c, smoothstep(450., 1150., up));
  tint = mix(tint, d, smoothstep(1050., 1900., up));
  return mix(tint, e, smoothstep(1900., 2800., up));
}
void main() {
  vec4 l = texture(land, uv);
  vec2 tilt = (l.xy - .50196) * 3.2;
  float h = l.z * 255. * 13., slope = length(tilt), hollow = (l.w - .502) * 2., far = texture(near, uv).r * 255. * 25.;
  // Il colore c'è dove sono stato, e svanisce verso la carta: prima nelle valli, poi sulle cime.
  float drift = grain(2600., vec2(3.)) * 1500. + grain(900., vec2(9.)) * 700.;
  float wide = 1. - smoothstep(.009, .03, camera.z);
  float clear = 1. - smoothstep(1500. + wide * 1500., 4900. + wide * 900., far + drift - hollow * 1500. - max(0., h - 700.) * .55);
  clear *= 1. - smoothstep(5400., 6200., far);
  if (clear * shown < .004) discard;
  float up = h + grain(610., vec2(1.)) * 150. + grain(180., vec2(5.)) * 60.;
  vec3 c = vec3(0.);
  if (whole > .004) c += ground(4, up) * whole;
  for (int s = 0; s < 4; s++) if (seasons[s] > .004) c += ground(s, up) * seasons[s];

  // Luce calda da nord-ovest, ombre violette: la montagna si legge anche con tinte chiare.
  float light = dot(normalize(vec3(-tilt * 1.35, 1.)), normalize(vec3(-.62, .62, .58)));
  c *= mix(vec3(.47, .50, .72), vec3(1.10, 1.07, 1.), smoothstep(-.15, .92, light)) * (1. + hollow * .22);
  float wet = smoothstep(.35, .65, texture(water, uv).r);
  c = mix(c, vec3(.50, .74, .88), wet);
  // Lo stesso tono di carta di tools/build-world.mjs.
  float paper = mix((.8 + .09 * min(1., h / 2600.)) * (.5 + .66 * smoothstep(-.15, .95, light)) * (1. + .2 * hollow), .945, wet);
  c = mix(vec3(paper), c, smoothstep(.12, .8, clear));
  paint = vec4(c, smoothstep(0., .16, clear) * shown);
}`;

const PATHS_FRAGMENT = `
out vec4 paint; uniform sampler2D steps; uniform vec2 pixels; uniform float quiet;
// Quante volte: rosso vivo, poi cremisi, poi prugna.
vec3 heat(float n) {
  vec3 c = mix(vec3(.945, .20, .13), vec3(.80, .035, .20), smoothstep(1.1, 2.4, n));
  c = mix(c, vec3(.52, .015, .27), smoothstep(2.4, 4.4, n));
  return mix(c, vec3(.24, .01, .25), smoothstep(4.4, 6.8, n));
}
void main() {
  vec4 w = texture(steps, gl_FragCoord.xy / pixels);
  if (w.g < .004) discard;
  // Con una scheda aperta gli altri sentieri impallidiscono e resta il suo.
  float level = max(1., (w.r - .12) / .11), calm = quiet * (1. - w.b), ink = smoothstep(.02, .2, w.r) * mix(1., .62, calm);
  // Un colore sopra l'altro: il bordo bianco, il rosso, e la punta gialla mentre la storia si disegna.
  vec4 c = vec4(w.g * mix(.92, .5, calm));
  c = mix(c, vec4(mix(heat(level), vec3(.80, .52, .52), calm), 1.), ink);
  paint = mix(c, vec4(1., .86, .30, 1.), w.a);
}`;

/** Pochi punti che bastano a dire dove sono stato, per quando la mappa è così lontana che i sentieri non si vedono. */
function posts({ points }) {
  for (let apart = 5000; ; apart *= 1.25) {
    const list = [];
    for (let i = 0; i < points.length; i += 100) { const x = points[i], y = points[i + 1]; if (list.every((p) => Math.hypot(p[0] - x, p[1] - y) > apart)) list.push([x, y]); }
    if (list.length <= POSTS) return Float32Array.from(list.flat());
  }
}

/** `changed` avvisa che è arrivato qualcosa da disegnare. Si prepara subito, senza aspettare le tracce, che arrivano con `walk`.
 *  `shape` dà larghezza, altezza e pixel per punto: cambiare misura mentre la scheda grafica compila ferma la pagina, quindi si fa prima. */
export function makeLand(canvas, shape, changed) {
  const base = makeGl(canvas);
  if (!base) return null;
  const { gl } = base;
  const regions = new Map();
  const tiles = makeTiles(base, changed), borders = makeBorders(base, changed);
  let made, [width, height, ratio] = shape, numbers = null, count = 0, where = [], many = 0;

  function setUp() {
    made = { walk: gl.createVertexArray(), quad: gl.createVertexArray(), land: null };
    size();
    made.steps = base.program(STEPS_VERTEX, STEPS_FRAGMENT); made.paths = base.program(OVER_VERTEX, PATHS_FRAGMENT);
    tiles.setUp(); borders.setUp();
    if (numbers) steps();
    for (const r of regions.values()) upload(r);
  }
  function steps() {
    gl.bindVertexArray(made.walk);
    base.buffer(numbers);
    base.attribute(0, 3, SEGMENT, 0, 1); base.attribute(1, 3, SEGMENT, 3, 1); base.attribute(2, 4, SEGMENT, 6, 1); base.attribute(3, 2, SEGMENT, 10, 1);
    gl.bindVertexArray(null);
  }
  function size() {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    for (const name of ['trace', 'lines']) {
      if (made[name]) { gl.deleteTexture(made[name].texture); gl.deleteFramebuffer(made[name].frame); }
      const texture = base.texture({ width: canvas.width, height: canvas.height, inside: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE });
      made[name] = { texture, frame: base.target(texture) };
    }
  }
  function upload(r) {
    r.land = base.texture({ width: r.region.columns, height: r.region.rows, inside: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, data: r.pixels, mips: true });
    const { near } = r.region;
    r.wet = base.texture({ width: r.region.columns, height: r.region.rows, inside: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, data: r.water, mips: true });
    r.near = base.texture({ width: near.columns, height: near.rows, inside: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, data: r.far });
  }
  setUp();
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { made = null; setUp(); });

  return {
    tiles, borders,
    /** Mondo e sentieri si possono disegnare; terreno e confini compaiono quando sono pronti. */
    get ready() { return Boolean(numbers && made?.steps.ready && made.paths.ready && tiles.program.ready); },
    get missing() { return many - [...regions.values()].filter((r) => performance.now() - r.since > 900).length; },
    walk(data) { ({ data: numbers, count } = segments(data)); where = posts(data); many = data.regions.length; if (made) steps(); },
    add(region, { pixels, far, water }) { const r = { region, pixels, far, water, since: null }; regions.set(region.id, r); upload(r); },
    resize(...next) { if (next.join() !== [width, height, ratio].join()) { [width, height, ratio] = next; size(); } },
    /** Disegna. Restituisce se qualcosa sta ancora comparendo. */
    draw(view) {
      if (gl.isContextLost() || !made) return false;
      if (!this.ready) return true;
      const scale = view.camera[2], away = Math.min(1, Math.max(0, (7e-4 - scale) / 5e-4));
      const tint = FAR.reduce((sum, c, s) => sum.map((v, k) => v + c[k] * view.seasons[s]), FAR_ALL.map((v) => v * view.whole)).map((v, k) => v + (RED[k] - v) * away);
      const shared = { ...view, size: [width, height], pixels: [canvas.width, canvas.height], posts: where.length / 2, post: where, tint, reach: Math.max(5200, 7 / scale), strength: Math.min(1, Math.max(0, (0.0042 - scale) / 0.0018)) };
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.enable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, made.lines.frame);
      gl.clear(gl.COLOR_BUFFER_BIT);
      borders.trace(shared);
      gl.bindFramebuffer(gl.FRAMEBUFFER, made.trace.frame);
      gl.clear(gl.COLOR_BUFFER_BIT);
      made.steps.use(shared);
      gl.bindVertexArray(made.walk);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(...view.paper, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      let coming = tiles.draw(shared, width, height, ratio);
      gl.bindVertexArray(made.quad);
      if (!made.land?.ready) { // il terreno è il più lungo da compilare: si comincia quando il resto è già in vista
        if (tiles.ready) made.land ??= base.program(LAND_VERTEX, LAND_FRAGMENT);
        coming = true;
      } else for (const r of regions.values()) {
        r.since ??= performance.now();
        const { sheet } = r.region, [x, y, z] = view.camera, halfW = width / z, halfH = height / z;
        if (sheet.x > x + halfW || sheet.y > y + halfH || sheet.x + sheet.wide < x - halfW || sheet.y + sheet.tall < y - halfH) continue;
        const shown = Math.min(1, (performance.now() - r.since) / 900);
        coming ||= shown < 1;
        base.bind(0, r.land); base.bind(1, r.near); base.bind(2, r.wet);
        made.land.use({ ...shared, across: [sheet.x, sheet.wide], rise: sheet.rise, land: 0, near: 1, water: 2, shown });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, STRIPS * 2 + 2);
      }
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      base.bind(0, made.trace.texture);
      made.paths.use({ ...shared, steps: 0 });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      borders.over(shared, made.lines.texture, made.trace.texture);
      gl.bindVertexArray(null);
      return coming;
    },
  };
}
