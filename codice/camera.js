// Muoversi sulla mappa: trascinare, rotella, due dita, voli da un posto all'altro. Viene da fermate (site/js/camera.js).
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const NEAREST = 0.6; // Pixel per metro.

/** `world` è il riquadro oltre il quale non si va: [ovest, sud, est, nord]. */
export function makeCamera(canvas, { tap, moved, world }) {
  // Where the camera is, and where it is going.
  const now = { x: 0, y: 0, scale: 0.03 }, goal = { x: 0, y: 0, scale: 0.03 };
  const centre = { x: 0, y: 0 };
  const pointers = new Map();
  let travelled = 0, pinch = null, still = false, flight = null;

  const farthest = () => Math.max(innerWidth / (world[2] - world[0]), innerHeight / (world[3] - world[1]));
  /** Tiene lo schermo dentro il mondo. */
  function hold(it) {
    it.scale = clamp(it.scale, farthest(), NEAREST);
    it.x = clamp(it.x, world[0] + centre.x / it.scale, world[2] - (innerWidth - centre.x) / it.scale);
    it.y = clamp(it.y, world[1] + (innerHeight - centre.y) / it.scale, world[3] - centre.y / it.scale);
  }
  const at = (px, py, from = goal) => ({ x: from.x + (px - centre.x) / from.scale, y: from.y - (py - centre.y) / from.scale });
  /** Chi tocca la mappa durante un volo la prende dov'è. */
  const land = () => { if (flight) { flight = null; Object.assign(goal, now); } };

  /** Changes the scale keeping what is under (px, py) where it is. */
  function zoom(px, py, factor, instant) {
    land();
    const under = at(px, py);
    goal.scale = clamp(goal.scale * factor, farthest(), NEAREST);
    goal.x = under.x - (px - centre.x) / goal.scale;
    goal.y = under.y + (py - centre.y) / goal.scale;
    hold(goal);
    if (instant) Object.assign(now, goal);
    moved();
  }

  /** Il volo più naturale tra due vedute: se sono lontane si alza, attraversa e scende (van Wijk e Nuij, 2003). */
  function plan(to) {
    const RHO = 1.3, span = Math.min(innerWidth, innerHeight), w0 = span / now.scale, w1 = span / to.scale, dx = to.x - now.x, dy = to.y - now.y, u1 = Math.hypot(dx, dy), from = { ...now };
    if (u1 < w0 * 1e-3) {
      const long = Math.abs(Math.log(w1 / w0)) / RHO, way = Math.sign(w1 - w0);
      return { long, at: (s) => ({ x: from.x + (dx * s) / (long || 1), y: from.y + (dy * s) / (long || 1), scale: span / (w0 * Math.exp(way * RHO * s)) }) };
    }
    const r = (w, sign) => -Math.asinh((w1 * w1 - w0 * w0 + sign * RHO ** 4 * u1 * u1) / (2 * w * RHO * RHO * u1)), r0 = r(w0, 1), r1 = r(w1, -1);
    return {
      long: (r1 - r0) / RHO,
      at(s) {
        const u = (w0 / (RHO * RHO)) * (Math.cosh(r0) * Math.tanh(RHO * s + r0) - Math.sinh(r0)) / u1;
        return { x: from.x + dx * u, y: from.y + dy * u, scale: (span * Math.cosh(RHO * s + r0)) / (w0 * Math.cosh(r0)) };
      },
    };
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    land();
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) travelled = 0;
    pinch = null;
  });
  canvas.addEventListener('pointermove', (event) => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    travelled += Math.hypot(dx, dy);
    if (pointers.size === 1) {
      if (travelled < 6) return;
      land();
      goal.x -= dx / goal.scale;
      goal.y += dy / goal.scale;
      now.x -= dx / now.scale;
      now.y += dy / now.scale;
      hold(goal);
      moved(true);
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const next = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) };
      if (pinch) {
        goal.x -= (next.x - pinch.x) / goal.scale;
        goal.y += (next.y - pinch.y) / goal.scale;
        zoom(next.x, next.y, next.gap / pinch.gap, true);
      }
      pinch = next;
      travelled = 99;
    }
  });
  const release = (event) => {
    if (!pointers.delete(event.pointerId)) return;
    pinch = null;
    if (event.type === 'pointerup' && travelled < 6 && !pointers.size) tap(event);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false }); // altrimenti il tocco dopo una strisciata si perde
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const step = event.deltaMode === 1 ? event.deltaY * 30 : event.deltaY;
    zoom(event.clientX, event.clientY, Math.exp(-clamp(step, -240, 240) * 0.0022));
  }, { passive: false });

  return {
    now,
    goal,
    centre,
    zoom,
    farthest,
    get dragging() { return pointers.size > 0 && travelled >= 6; },
    get flying() { return Boolean(flight); },
    set still(value) { still = value; },
    /** `how`: 'subito', 'volo', o niente per scivolarci. */
    go(to, how) {
      flight = null;
      Object.assign(goal, to);
      hold(goal);
      if (how === 'subito' || still) Object.assign(now, goal);
      else if (how === 'volo') {
        const path = plan(goal);
        if (path.long > 0.02) flight = { ...path, t: 0, seconds: clamp(path.long * 0.42, 0.5, 2.6) };
      }
      moved();
    },
    /** One frame closer. Returns whether it is still moving. */
    step(seconds) {
      if (flight) {
        flight.t = Math.min(1, flight.t + seconds / flight.seconds);
        const t = flight.t, eased = t * t * (3 - 2 * t);
        Object.assign(now, t < 1 ? flight.at(flight.long * eased) : goal);
        now.scale = Math.max(now.scale, farthest());
        if (t === 1) flight = null;
        return true;
      }
      const ratio = goal.scale / now.scale, pull = still ? 1 : 1 - Math.exp(-seconds * 7), before = 1 / now.scale - 1 / goal.scale;
      now.scale *= ratio ** pull;
      // Mentre cambia scala, un punto dello schermo resta fermo: quello sotto il puntatore.
      const rest = Math.abs(Math.log(ratio)) > 1e-3 ? (1 / now.scale - 1 / goal.scale) / before : 1 - pull;
      now.x = goal.x + (now.x - goal.x) * rest;
      now.y = goal.y + (now.y - goal.y) * rest;
      const left = Math.max(Math.abs(Math.log(ratio)) * 400, Math.hypot(goal.x - now.x, goal.y - now.y) * now.scale);
      if (left < 0.05) Object.assign(now, goal);
      return left >= 0.05;
    },
    toScreen: (x, y) => [centre.x + (x - now.x) * now.scale, centre.y - (y - now.y) * now.scale],
    toMetres: (px, py) => at(px, py, now),
  };
}
