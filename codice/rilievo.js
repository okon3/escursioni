// Worker: scompatta il rilievo di una zona e prepara pendenze e ombre.
const here = new URL('../dati/', import.meta.url);
async function unpack(name) {
  const answer = await fetch(new URL(name, here));
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return new Uint8Array(await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Media su un quadrato, in due passate. */
function blur(from, w, h, reach) {
  const mid = new Float32Array(w * h), to = new Float32Array(w * h), n = reach * 2 + 1;
  for (let y = 0; y < h; y++) {
    let sum = from[y * w] * reach;
    for (let x = 0; x <= reach; x++) sum += from[y * w + Math.min(w - 1, x)];
    for (let x = 0; x < w; x++) { mid[y * w + x] = sum / n; sum += from[y * w + Math.min(w - 1, x + reach + 1)] - from[y * w + Math.max(0, x - reach)]; }
  }
  // In verticale si tiene una somma per colonna e si va comunque riga per riga: saltando da una riga all'altra è molto più lento.
  const sums = new Float64Array(w);
  for (let y = -reach; y <= reach; y++) for (let x = 0, row = Math.max(0, Math.min(h - 1, y)) * w; x < w; x++) sums[x] += mid[row + x];
  for (let y = 0; y < h; y++) {
    const row = y * w, next = Math.min(h - 1, y + reach + 1) * w, gone = Math.max(0, y - reach) * w;
    for (let x = 0; x < w; x++) { to[row + x] = sums[x] / n; sums[x] += mid[next + x] - mid[gone + x]; }
  }
  return to;
}

/** Laghi e mare: distese piatte, tutte alla stessa quota. */
function waters(heights, w, h, cell) {
  const n = w * h, out = new Uint8Array(n), seen = new Uint8Array(n), stack = new Int32Array(n), least = 200000 / cell ** 2;
  for (let start = 0; start < n; start++) {
    if (seen[start]) continue;
    const level = heights[start];
    let count = 0;
    stack[count++] = start; seen[start] = 1;
    for (let next = 0; next < count; next++) {
      const at = stack[next], x = at % w;
      for (const to of [x ? at - 1 : -1, x < w - 1 ? at + 1 : -1, at - w, at + w]) if (to >= 0 && to < n && !seen[to] && heights[to] === level) { seen[to] = 1; stack[count++] = to; }
    }
    if (count > least) for (let i = 0; i < count; i++) out[stack[i]] = 255;
  }
  return out;
}

self.onmessage = async ({ data: { id, region } }) => {
  try {
    const { columns: w, rows: h, cell } = region, n = w * h;
    const [packed, far] = await Promise.all([unpack(`rilievo-${region.id}.gz`), unpack(`vicino-${region.id}.gz`)]);
    const heights = new Float32Array(n);
    for (let y = 0, at = 0; y < h; y++) for (let x = 0; x < w; x++, at++) {
      const zig = packed[at] | (packed[n + at] << 8), delta = zig & 1 ? -(zig + 1) / 2 : zig / 2;
      heights[at] = delta + (x ? heights[at - 1] : 0) + (y ? heights[at - w] : 0) - (x && y ? heights[at - w - 1] : 0);
    }
    for (let i = 0; i < n; i++) heights[i] /= 4;

    // Rosso e verde: pendenza verso est e verso nord. Blu: quota. Alfa: conche e dorsali.
    const wide = blur(heights, w, h, Math.round(700 / cell)), tight = blur(heights, w, h, Math.round(160 / cell));
    const pixels = new Uint8Array(n * 4);
    for (let y = 0, at = 0; y < h; y++) for (let x = 0; x < w; x++, at++) {
      const e = x < w - 1 ? at + 1 : at, o = x ? at - 1 : at, u = y < h - 1 ? at + w : at, d = y ? at - w : at;
      const gx = (heights[e] - heights[o]) / (2 * cell), gy = (heights[u] - heights[d]) / (2 * cell);
      const bump = (heights[at] - wide[at]) / 420 + (heights[at] - tight[at]) / 160;
      pixels[at * 4] = 128 + 127 * Math.max(-1, Math.min(1, gx / 1.6));
      pixels[at * 4 + 1] = 128 + 127 * Math.max(-1, Math.min(1, gy / 1.6));
      pixels[at * 4 + 2] = Math.min(255, heights[at] / 13);
      pixels[at * 4 + 3] = 128 + 127 * Math.max(-1, Math.min(1, bump));
    }
    const water = waters(heights, w, h, cell);
    self.postMessage({ id, pixels, far, water }, [pixels.buffer, far.buffer, water.buffer]);
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
