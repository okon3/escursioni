// Prova ogni comando del sito in un Chrome vero, con mouse e dita, su schermi grandi e piccoli.
// npm run prova            tutto
// npm run prova -- diario telefono    solo una parte (mappa, diario, apertura, altro) o uno schermo
import { openChrome, pause } from './chrome.mjs';
import sharp from 'sharp';
import { serve } from '../tools/serve.mjs';

const SCREENS = { grande: { width: 1440, height: 900 }, basso: { width: 1280, height: 620 }, telefono: { width: 390, height: 844, scale: 2, phone: true }, telefonino: { width: 360, height: 640, scale: 2, phone: true } };
const only = process.argv.slice(2);
const server = await serve(0), chrome = await openChrome(), base = `http://localhost:${server.address().port}`;
let failed = 0, passed = 0;

/** Una pagina aperta, con le scorciatoie per usarla. */
async function open(screen, more = {}) {
  const size = SCREENS[screen], tab = await chrome.tab(`${base}/`, { ...size, ...more });
  await tab.until('window.prova', 25000);
  const check = (what, ok, got) => { if (ok) passed++; else { failed++; console.log(`NO  ${screen}: ${what}${got === undefined ? '' : ` (${JSON.stringify(got)})`}`); } };
  const centre = (selector, n = 0) => tab.run(`(() => { const e = document.querySelectorAll(${JSON.stringify(selector)})[${n}]; e.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' }); const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return { x, y, top: e.contains(document.elementFromPoint(x, y)) }; })()`);
  return {
    ...tab, tab, size, check,
    /** Preme davvero, dove si trova: se qualcosa lo copre, la prova fallisce. */
    async press(selector, n = 0) {
      const at = await centre(selector, n);
      check(`${selector} ${n} è libero`, at.top, at);
      await (size.phone ? tab.tap(at.x, at.y) : tab.click(at.x, at.y));
      await pause(60);
    },
    poke: (x, y) => (size.phone ? tab.tap(x, y) : tab.click(x, y)),
    async wait(what, expression, ms = 5000) { try { await tab.until(expression, ms); check(what, true); } catch { check(what, false); } },
    /** Testi e comandi non si coprono e restano dentro lo schermo. */
    async tidy(when, selectors) {
      const bad = await tab.run(`(() => {
        const list = ${JSON.stringify(selectors)}.flatMap((s) => [...document.querySelectorAll(s)].map((e) => [s, e])).filter(([, e]) => e.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) && e.getBoundingClientRect().width > 2);
        const out = [];
        const scrolls = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p !== document.documentElement && p !== document.body) return p; };
        const view = (e) => { const r = e.getBoundingClientRect(); const s = scrolls(e)?.getBoundingClientRect(); return s ? { left: Math.max(r.left, s.left), right: Math.min(r.right, s.right), top: Math.max(r.top, s.top), bottom: Math.min(r.bottom, s.bottom) } : r; };
        list.forEach(([a, e], i) => {
          const r = view(e);
          if (r.right <= r.left) return;
          if (!scrolls(e) && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)) out.push(a + ' esce dallo schermo ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
          for (const [b, f] of list.slice(i + 1)) {
            if (e.contains(f) || f.contains(e)) continue;
            const q = view(f), w = Math.min(r.right, q.right) - Math.max(r.left, q.left), h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
            if (w > 2 && h > 2) out.push(a + ' su ' + b + ' ' + Math.round(w) + '×' + Math.round(h));
          }
        });
        return [...new Set(out)];
      })()`);
      check(`niente si copre, ${when}`, !bad.length, bad);
    },
    async done() {
      check('nessun errore', !tab.errors.length, tab.errors);
      const away = await tab.run('performance.getEntriesByType("resource").map((e) => new URL(e.name).origin).filter((o) => o !== location.origin && o !== "null")');
      check('niente viene chiesto ad altri siti', !away.length, away);
      await tab.close();
    },
  };
}
const picture = (list) => list.map((p) => [p]);
const swipe = (x, y, dx, dy, steps = 8) => Array.from({ length: steps + 1 }, (_, i) => [x + (dx * i) / steps, y + (dy * i) / steps]);

const PARTS = ['h1', '#conto', '#scheda', '#consumo', '#stagioni button', '#rivedi', '#zone button', '#lente button', '#fonti', '#crediti', '.intesta', '.nota', '.barra', '.anno'];

/** La mappa è ferma: discesa, tracce tutte, tasselli arrivati. */
const READY = 'document.body.classList.contains("pronta") && prova.names && !prova.opening && !prova.camera.flying && prova.camera.now.scale === prova.camera.goal.scale && prova.camera.now.x === prova.camera.goal.x && !prova.land.tiles.waiting && !prova.land.missing && !prova.state.play && prova.state.until === prova.data.outings.length';
/** Guarda i colori della mappa su una griglia: lontano dai sentieri e lì attorno. */
async function paints({ run, send, size }) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' }), scale = size.scale ?? 1;
  const { data: pixels, info } = await sharp(Buffer.from(data, 'base64')).raw().toBuffer({ resolveWithObject: true });
  const spots = await run(`(() => {
    const { camera, data } = prova, { points } = data, [l, t, r, b] = prova.free(), out = [], step = Math.max(14, (r - l) / 34), names = [...document.querySelectorAll('.nome:not(.via) > span')].map((e) => e.getBoundingClientRect());
    for (let y = t; y < b; y += step) for (let x = l; x < r; x += step) {
      if (document.elementFromPoint(x, y)?.id !== 'mappa' || names.some((n) => x > n.left - 6 && x < n.right + 6 && y > n.top - 6 && y < n.bottom + 6)) continue;
      const m = camera.toMetres(x, y); let best = 1e9;
      for (let i = 0; i < points.length; i += 20) best = Math.min(best, Math.abs(points[i] - m.x) + Math.abs(points[i + 1] - m.y));
      out.push([x, y, best * camera.now.scale, best, camera.now.scale]);
    }
    return out;
  })()`);
  const count = { grey: 0, far: 0, near: 0 }, colour = { far: 0, near: 0 };
  for (const [x, y, away, metres, zoom] of spots) {
    const at = (Math.round(y * scale) * info.width + Math.round(x * scale)) * info.channels, rgb = [...pixels.subarray(at, at + 3)], spread = Math.max(...rgb) - Math.min(...rgb);
    if (metres > Math.max(13000, 12 / zoom)) { count.far++; colour.far += spread; if (spread < 22) count.grey++; } else if (metres < Math.max(2600, 4 / zoom) && (away > 8 || zoom < 0.004)) { count.near++; colour.near += spread; } // il terreno attorno, non il bordo bianco del sentiero; da lontano la macchia, larga qualche pixel
  }
  return { ...count, colour: { far: colour.far / count.far, near: colour.near / count.near } };
}

/** I nomi che si vedono: quanti, di che tipo, e se si coprono tra loro o vanno sotto a testi e comandi. */
const NAMES = `(() => {
  const rect = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const seen = [...document.querySelectorAll('.nome:not(.via)')].map((e) => ({ name: e.querySelector('b').textContent, kind: e.className.split(' ')[1], climbed: e.classList.contains('salita'), box: rect(e.firstChild) }));
  const parts = ['#testa', '#zone button', '#lato', '#scheda', '#lente', '#fonti'].flatMap((s) => [...document.querySelectorAll(s)]).filter((e) => e.checkVisibility() && !e.closest('[hidden]')).map((e) => ({ name: e.id || e.textContent, box: rect(e) }));
  const wrong = seen.flatMap((a, i) => [...seen.slice(i + 1), ...parts].filter((b) => hit(a.box, b.box)).map((b) => a.name + ' / ' + b.name));
  return { count: seen.length, kinds: [...new Set(seen.map((s) => s.kind))].sort().join(' '), climbed: seen.filter((s) => s.climbed).map((s) => s.name), names: seen.map((s) => s.name), wrong, out: seen.filter(({ box: [l, t, r, b] }) => l < 0 || t < 0 || r > innerWidth || b > innerHeight).map((s) => s.name) };
})()`;

const TESTS = {
  /** Il diario: i record e le barre. */
  async diario(screen) {
    const p = await open(screen), { run, check, wait, press, size } = p, phone = size.phone;
    await wait('pronta', READY, 12000); await pause(400);
    const open_ = 'prova.state.picked && !document.getElementById("scheda").hidden', shut = '!prova.state.picked && document.getElementById("scheda").hidden';
    // Ogni record apre la sua scheda; ripremendolo, con la crocetta o con Esc si chiude.
    const n = await run('document.querySelectorAll(".nota").length');
    check('ci sono tutti i record', n === (await run('new Set(prova.data.records.map((r) => r.outings.map((o) => o.index).join())).size')), n);
    for (let i = 0; i < n; i++) {
      await press('.nota', i);
      await wait(`record ${i}`, `document.querySelectorAll('.nota')[${i}].getAttribute('aria-pressed') === 'true' && ${open_} && document.querySelectorAll('.barra[aria-pressed=true]').length === prova.state.picked.outings.length`);
      await wait(`record ${i} inquadrato`, `${READY} && prova.state.picked.outings.filter((o) => o.box).every((o) => { const [x, y] = prova.camera.toScreen((o.box[0] + o.box[2]) / 2, (o.box[1] + o.box[3]) / 2), [l, t, r, b] = prova.free(); return x > l && x < r && y > t - 2 && y < b + 2; })`, 9000);
      await p.tidy(`con il record ${i} aperto`, PARTS);
      if (await run('Boolean(prova.state.picked.peak)')) check('una riga per ogni volta sul Cimone', await run('(() => { const rows = document.querySelectorAll("#scheda li").length; return rows > 1 && rows === parseInt(prova.state.picked.value); })()'));
      else if (await run('prova.state.picked.outings.length === 1')) {
        // Passando sul profilo della scheda, il punto rosso sta sul sentiero, più avanti se ci si sposta a destra.
        const seen = [];
        for (const part of [0.1, 0.5, 0.9]) {
          const at = await run(`(() => { const r = document.querySelector("#scheda canvas").getBoundingClientRect(); return { x: r.x + r.width * ${part}, y: r.y + r.height * .7 }; })()`);
          if (phone) { await p.fingers(picture(swipe(at.x - 10, at.y, 10, 0))); continue; }
          await p.move(at.x, at.y); await pause(40);
          seen.push(await run('!document.getElementById("punto").hidden && prova.state.picked.outings[0].lines.some((l) => { const { points } = prova.data; for (let i = l.first; i < l.first + l.count; i++) if (points[i * 5] === prova.pointed.x && points[i * 5 + 1] === prova.pointed.y) return true; }) && prova.pointed.d'));
        }
        if (!phone) {
          check('il punto sul profilo sta sul sentiero e va avanti', seen[0] > 0 && seen[0] < seen[1] && seen[1] < seen[2], seen);
          const [x, y] = await run('prova.camera.toScreen(prova.pointed.x, prova.pointed.y)'), drawn = await run('(() => { const m = new DOMMatrix(getComputedStyle(document.getElementById("punto")).transform); return [m.e, m.f]; })()');
          check('ed è disegnato al posto giusto', Math.hypot(x - drawn[0], y - drawn[1]) < 1, { x, y, drawn });
          await p.move(720, 60); check('il punto sparisce', await run('document.getElementById("punto").hidden'));
        }
      }
    }
    await press('.nota', n - 1); await wait('ripremendo si chiude', shut);
    await press('.nota', 1); await press('#scheda button'); await wait('la crocetta chiude', shut);
    await press('.nota', 2); await p.key('Escape'); await wait('Esc chiude', shut);
    if (!phone) {
      const trip = await run('[...document.querySelectorAll(".nota")].findIndex((e) => e.textContent.includes("viaggio"))'), r = await run(`(() => { const r = document.querySelectorAll('.nota')[${trip}].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 6 }; })()`);
      await p.move(r.x, r.y); check('passando sul viaggio si accendono le sue tappe', await run('document.querySelectorAll(".barra.vista").length === prova.data.records.find((r) => r.id === "viaggio").outings.length'));
      await p.move(720, 60); check('e poi si spengono', await run('!document.querySelector(".barra.vista")'));
    }
    const bar = (i) => run(`(() => { const b = document.querySelectorAll('.barra')[${i}]; if (innerWidth <= 820) b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    check(phone ? 'una barra per uscita, larga abbastanza per un dito' : 'una barra per uscita, tutte in vista e staccate', await run('(() => { const r = [...document.querySelectorAll(".barra")].map((b) => b.getBoundingClientRect()), across = innerWidth <= 820; return r.length === prova.data.outings.length && r.every((a, i) => a.width > (across ? 13 : 1.5) && a.height > 1.5 && (across || (a.left >= 0 && a.right <= innerWidth)) && a.top >= 0 && a.bottom <= innerHeight && (!i || (across ? a.left >= r[i - 1].right - .1 : a.top >= r[i - 1].bottom - .1))); })()'));
    check('gli anni con più uscite hanno il nome', await run('[2020, 2021, 2022, 2023, 2024, 2025, 2026].every((y) => [...document.querySelectorAll(".anno:not([hidden])")].some((e) => e.textContent.startsWith(y)))'));
    check('i conti degli anni fanno il totale', await run('[...document.querySelectorAll(".anno:not([hidden]) small")].reduce((s, e) => s + Number(e.textContent), 0) === prova.data.outings.length'));
    for (const i of [0, 33, 89]) {
      const at = await bar(i);
      if (!phone) { await p.move(at.x, at.y); check(`la barra ${i} dice cos’è`, await run(`(() => { const w = document.querySelector('#lato .parola'), r = w.getBoundingClientRect(); return w.checkVisibility() && w.textContent.startsWith(prova.data.outings[${i}].name) && r.left > 0 && r.right < innerWidth && r.bottom < innerHeight + 1; })()`)); }
      await p.poke(at.x, at.y);
      await wait(`la barra ${i} apre la sua uscita`, `prova.state.picked?.outings.length === 1 && prova.state.picked.outings[0].index === ${i} && ${open_}`);
      await wait(`uscita ${i} inquadrata`, READY, 9000); await p.tidy(`con l’uscita ${i} aperta`, PARTS);
    }
    if (phone) {
      // Con il dito la fila scorre, e non si apre niente; un tocco vale per la barra più vicina, anche sopra una bassa.
      await p.key('Escape'); await wait('si chiude', shut);
      const a = await bar(40), left = () => run('document.querySelector(".fila").scrollLeft'), from = await left();
      await p.fingers(picture(swipe(a.x + 90, a.y, -180, 3, 12))); await pause(500);
      check('la fila scorre col dito', (await left()) > from + 100, { from, to: await left() });
      check('e scorrendo non si apre niente', await run(shut));
      const low = await run('prova.data.outings.findIndex((o, i) => i > 50 && o.km < 7)'), b = await bar(low);
      await p.poke(b.x + 3, await run('document.querySelector(".righe").getBoundingClientRect().top + 34')); await wait('si può toccare anche sopra una barra bassa', `prova.state.picked?.outings[0].index === ${low}`);
      await p.key('Escape'); await wait('si richiude', shut);
      // Tenendo fermo il dito si legge su quale barra è; poi si sposta sulle vicine, e la fila sta ferma.
      const c = await bar(45), still = await left(), reads = (i) => run(`(() => { const w = document.querySelector('.parola'), r = w.getBoundingClientRect(); return w.checkVisibility() && w.textContent.startsWith(prova.data.outings[${i}].name) && r.left >= 0 && r.right <= innerWidth && r.bottom < document.querySelectorAll('.barra')[${i}].getBoundingClientRect().bottom - 20; })()`);
      await p.touch('touchStart', [[c.x, c.y]]); await wait('col dito fermo si legge la barra', '!!document.querySelector(".guarda")'); check('è quella sotto al dito', await reads(45));
      await p.touch('touchMove', [[c.x + 14, c.y]]); await pause(60); await p.touch('touchMove', [[c.x + 28, c.y]]); await pause(60); check('spostandolo si legge la vicina', await reads(47));
      check('e intanto la fila non scorre', (await left()) === still);
      await p.touch('touchEnd', []); await wait('lasciando si apre', `prova.state.picked?.outings[0].index === 47 && !document.querySelector(".guarda") && ${open_}`);
    }
    const lost = await run('prova.data.outings.findIndex((o) => !o.box)'), at = await bar(lost);
    await p.poke(at.x, at.y); await wait('un’uscita senza traccia lo dice', `prova.state.picked?.outings[0].index === ${lost} && document.getElementById('scheda').textContent.includes('non è sulla mappa')`);
    await p.key('Escape'); await wait('Esc chiude', shut);
    await run('document.querySelectorAll(".barra")[0].focus()'); await p.key('ArrowDown', 3); await p.key('Enter');
    await wait('con la tastiera si scorre e si apre', 'prova.state.picked?.outings[0].index === 3'); await p.key('Escape');
    await press('#stagioni button', 1); check('la stagione spegne le altre barre', await run('[...document.querySelectorAll(".barra")].every((b, i) => b.classList.contains("fuori") === (prova.data.outings[i].season !== 0))'));
    await press('#stagioni button', 0);
    await p.done();
  },

  async mappa(screen) {
    const p = await open(screen), { run, check, wait, press, size } = p, phone = size.phone;
    await wait('scende sull’Appennino e le tracce compaiono tutte', READY, 12000);
    await p.tidy('all’inizio', PARTS);
    // Fuori da dove sono stato la mappa è in bianco e nero, dentro è a colori: si guardano i punti dello schermo.
    if (phone) {
      const inside = (s) => `[...document.querySelectorAll('${s}')].map((e) => e.getBoundingClientRect()).every((r) => r.left >= 0 && r.right <= innerWidth)`;
      check('le stagioni si vedono tutte senza scorrere', await run(`${inside('#stagioni button')} && [...document.querySelectorAll('#stagioni button')].every((b) => b.scrollWidth <= b.clientWidth && b.clientHeight >= 44)`));
      // Zone e record scorrono: il bordo sfuma solo dalla parte dove continuano, e quella scelta si vede intera.
      for (const row of ['#zone', '.fila']) for (const [left, side] of [[9999, 'prima'], [0, 'dopo']]) {
        await run(`document.querySelector('${row}').scrollTo({ left: ${left}, behavior: 'instant' })`); await pause(120);
        const got = await run(`['prima', 'dopo'].filter((c) => document.querySelector('${row}').classList.contains(c)).join()`);
        check(`${row} sfuma solo da dove continua`, got === side, { left, got });
      }
      await press('#zone button', 6); await wait('la zona scelta si vede intera', inside('#zone [aria-current=true]')); await press('#zone button', 2); await wait('si torna sull’Appennino', READY, 9000);
    }
    check('il titolo sta in due righe', await run('(() => { const h = document.querySelector("h1"); return h.offsetHeight < parseFloat(getComputedStyle(h).lineHeight) * 2.2 && h.lastElementChild.getBoundingClientRect().right <= document.getElementById("testa").getBoundingClientRect().right + 1; })()'));
    for (const [what, i] of [['sull’Appennino'], ['sulle Dolomiti', 3], ['su tutte le zone', 1]]) {
      if (i !== undefined) { await press('#zone button', i); await wait(`arriva ${what}`, `${READY} && document.querySelectorAll('#zone button')[${i}].getAttribute('aria-current') === 'true'`, 9000); await pause(900); }
      const { grey, far, near, colour } = await paints(p);
      check(`${what}, lontano dai sentieri è in bianco e nero`, far > 40 && grey > far * 0.985, { grey, far });
      check(`${what}, attorno ai sentieri è a colori`, near > 0 && colour.near > 4 * colour.far, { near, colour });
      const { count, wrong, out, climbed, names } = await run(NAMES), roomy = await run('(() => { const [l, t, r, b] = prova.free(); return (r - l) * (b - t); })()');
      check(`${what}, ci sono abbastanza nomi`, count > Math.min(20, roomy / 18000), { count, roomy });
      check(`${what}, i nomi non si coprono`, !wrong.length && !out.length, { wrong, out });
      if (!what.includes('zone')) check(`${what}, si vedono le cime dove sono salito`, climbed.length > 0, names);
    }
    // Da vicino compaiono anche passi, rifugi e laghi, e muovendo la mappa di poco i nomi restano dove sono.
    await run('{ const { camera } = prova, [x, y] = [-13900, -8600]; camera.go({ x, y, scale: .07 }); }');
    await wait('si arriva al Corno alle Scale', `${READY} && prova.camera.now.scale > .05`, 9000); await pause(400);
    const close = await run(NAMES);
    check('da vicino ci sono cime, passi, rifugi e laghi', ['cima', 'passo', 'rifugio', 'lago'].filter((k) => close.kinds.includes(k)).length >= (phone ? 3 : 4), close);
    check('da vicino i nomi non si coprono', !close.wrong.length && !close.out.length, close);
    const sides = '[...document.querySelectorAll(".nome:not(.via)")].map((e) => e.querySelector("b").textContent + " " + e.className.split(" ").at(-1))', before = await run(sides);
    await run('prova.camera.go({ x: prova.camera.goal.x + 60, y: prova.camera.goal.y, scale: prova.camera.goal.scale })'); await wait('la mappa si sposta appena', READY); await pause(300);
    const after = await run(sides), jumped = before.filter((n) => !after.includes(n));
    check('e muovendola di poco restano al loro posto', jumped.length <= before.length * 0.2, { jumped, before: before.length });
    // Il mondo intero: riempie lo schermo e non se ne esce.
    const inside = '(() => { const { camera } = prova, a = camera.toMetres(0, 0), b = camera.toMetres(innerWidth, innerHeight), w = 28730000; return a.x > -w * .5306 - 9e3 && b.x < w * .4695 + 9e3 && camera.now.scale >= camera.farthest() * .999; })()';
    await press('#zone button', 0);
    await wait('si vede il mondo', `${READY} && prova.camera.now.scale < 8e-5`, 9000);
    check('il mondo riempie lo schermo', await run(inside));
    await p.tidy('col mondo intero', PARTS);
    check('c’è il nome dell’Italia', await run('[...document.querySelectorAll(".nome:not(.via)")].some((e) => e.textContent.startsWith("Italia"))'));
    const mid = await run('(() => { const [l, t, r, b] = prova.free(); return { x: (l + r) / 2, y: (t + b) / 2 }; })()');
    if (phone) await p.fingers(picture(swipe(mid.x, mid.y, 160, 60))); else { await p.drag(swipe(mid.x, mid.y, 420, 160)); await p.wheel(mid.x, mid.y, 400); }
    await wait('trascinando non si esce dal mondo', `${READY} && ${inside}`);
    // Da lontano si tocca una zona.
    const italy = await run('prova.camera.toScreen(0, 0)');
    if (await run(`document.elementFromPoint(${italy[0]}, ${italy[1]})?.id === 'mappa'`)) { await p.poke(...italy); await wait('toccando la macchia rossa si vola lì', `${READY} && prova.camera.now.scale > 1e-3`, 9000); }
    // Stagioni: ogni pulsante filtra davvero.
    for (const i of [1, 3, 0]) { await press('#stagioni button', i); await wait(`stagione ${i}`, `prova.state.season === ${i - 1} && prova.state.weights[${i}] > .99`); }
    // Il pulsante appena premuto, con il mouse o il dito ancora lì, si legge.
    const legible = (s, state) => `(() => { const e = document.querySelector('${s} [${state}=true]'), lum = (c) => { const [r, g, b] = c.match(/[\\d.]+/g).map((v) => (v / 255) ** 2.2); return .2126 * r + .7152 * g + .0722 * b; }, style = getComputedStyle(e), [a, b] = [lum(style.color), lum(style.backgroundColor)]; return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) > 7 && (innerWidth <= 820 || e.matches(':hover')); })()`;
    await press('#stagioni button', 2); check('la stagione scelta si legge, con il mouse sopra', await run(legible('#stagioni', 'aria-checked'))); await press('#stagioni button', 0); check('e anche tutto l’anno', await run(legible('#stagioni', 'aria-checked')));
    await press('#zone button', 1); check('la zona scelta si legge, con il mouse sopra', await run(legible('#zone', 'aria-current'))); await wait('e si arriva', READY, 9000);
    // Rivedi: parte, scorre, si ferma.
    await press('#rivedi');
    await wait('la storia scorre', 'prova.state.play && prova.state.until > 3 && prova.state.until < 60');
    check('le barre si riempiono con lei', await run('(() => { const n = Math.floor(prova.state.until), empty = [...document.querySelectorAll(".barra")].findIndex((b) => b.classList.contains("vuota")); return Math.abs(empty - n) < 2 && document.querySelectorAll(".barra.vuota").length === prova.data.outings.length - empty; })()'));
    check('la scritta dice il mese', /20\d\d/.test(await run('document.querySelector("#rivedi span").textContent')));
    await press('#rivedi');
    await wait('la storia si ferma e torna tutto', '!prova.state.play && prova.state.until === prova.data.outings.length && !document.querySelector(".barra.vuota")');
    // Fonti.
    await press('#fonti');
    check('le fonti si aprono', await run('!document.getElementById("crediti").hidden && document.getElementById("crediti").textContent.includes("Istat")'));
    await p.tidy('con le fonti aperte', ['h1', '#consumo', '#stagioni button', '#rivedi', '#crediti']);
    await press('#crediti button');
    check('e si chiudono', await run('document.getElementById("crediti").hidden'));
    // Toccare un sentiero.
    await press('.nota', 4); await wait('vola sul Cimone', READY, 9000); await p.key('Escape'); await wait('e torna', READY, 9000); await pause(200);
    const spot = await run(`(() => { const { data, camera } = prova, { points, outings } = data; let best = null; for (const o of outings) for (const l of o.lines) for (let i = l.first; i < l.first + l.count; i += 3) { const n = points[i * 5 + 3], [x, y] = camera.toScreen(points[i * 5], points[i * 5 + 1]); if ((!best || n > best.n) && document.elementFromPoint(x, y)?.id === 'mappa') best = { n, x, y }; } return best; })()`);
    await p.poke(spot.x, spot.y);
    await wait('toccando il sentiero dice quante volte', '/passato (\\d+ volte|una volta)/.test(document.querySelector("#scheda h2")?.textContent) && !document.getElementById("scheda").hidden');
    check('e sono più d’una', (await run('prova.state.picked.outings.length')) > 1);
    await p.tidy('con l’elenco dei passaggi', PARTS);
    await p.key('Escape');
    // Trascinare e ingrandire.
    const c = await run('({ ...prova.camera.goal })'), at = await run('(() => { const [l, t, r, b] = prova.free(); return { x: (l + r) / 2, y: (t + b) / 2 }; })()');
    if (phone) {
      await p.fingers(picture(swipe(at.x, at.y, 60, 20)));
      check('col dito si sposta', (await run('prova.camera.goal.x')) < c.x - 100);
      const s = await run('prova.camera.goal.scale');
      await p.fingers(Array.from({ length: 9 }, (_, i) => [[at.x - 25 - i * 6, at.y], [at.x + 25 + i * 6, at.y]]));
      check('con due dita si ingrandisce', (await run('prova.camera.goal.scale')) > s * 1.4);
      await press('#stagioni button', 2);
      await wait('un tocco subito dopo funziona', 'prova.state.season === 1');
    } else {
      await p.drag(swipe(at.x, at.y, 120, 40));
      check('col mouse si trascina', (await run('prova.camera.goal.x')) < c.x - 100);
      const s = await run('prova.camera.goal.scale');
      await p.wheel(at.x, at.y, -300); await pause(100);
      check('la rotella ingrandisce', (await run('prova.camera.goal.scale')) > s * 1.1);
      // Ingrandendo, quello che sta sotto al puntatore ci resta.
      await wait('si ferma', READY); const under = await run(`prova.camera.toMetres(${at.x + 90}, ${at.y - 60})`);
      await p.wheel(at.x + 90, at.y - 60, -300); await pause(60);
      const half = await run(`prova.camera.toScreen(${under.x}, ${under.y})`); await wait('si ferma di nuovo', READY);
      const then = await run(`prova.camera.toScreen(${under.x}, ${under.y})`);
      check('il punto sotto al puntatore resta fermo', [half, then].every(([x, y]) => Math.hypot(x - at.x - 90, y - at.y + 60) < 1.5), { half, then });
      const z = await run('prova.camera.goal.scale');
      await press('#lente button', 0); check('il più ingrandisce', (await run('prova.camera.goal.scale')) > z * 1.2);
      await press('#lente button', 1); await press('#lente button', 1); check('il meno rimpicciolisce', (await run('prova.camera.goal.scale')) < z);
      await run('document.getElementById("mappa").focus()'); const k = await run('prova.camera.goal.x'); await p.key('ArrowRight', 2);
      check('le frecce spostano', (await run('prova.camera.goal.x')) > k);
      await pause(900);
      const calm = await run('JSON.stringify([prova.state.season, prova.state.picked, prova.camera.goal])');
      for (const [x, y] of swipe(300, 300, 1050, 250, 14)) await p.move(x, y);
      check('passare col mouse non fa succedere niente', calm === (await run('JSON.stringify([prova.state.season, prova.state.picked, prova.camera.goal])')));
      // Mentre vola, la si può prendere.
      await press('#zone button', 1); await p.drag(swipe(at.x, at.y, 40, 10)); await pause(80);
      check('si può fermare un volo', !(await run('prova.camera.flying')));
    }
    await p.done();
  },


  /** L'apertura: la storia su tutte le zone, poi sull'Appennino, mentre il diario si riempie. */
  async apertura(screen) {
    // Le tappe le annota la pagina stessa: con tanti Chrome insieme, chi guarda da fuori arriva tardi.
    const notes = 'window.tappe = []; setInterval(() => { const s = window.prova?.state; if (s) tappe.push({ t: performance.now(), play: Boolean(s.play), region: s.region, until: s.until, empty: document.querySelectorAll(".barra.vuota").length, front: document.querySelectorAll(".barra")[Math.min(Math.floor(s.until), prova.data.outings.length - 1)].getBoundingClientRect().right, text: document.querySelector("#rivedi span").textContent }); }, 60);';
    const p = await open(screen, { before: notes }), { run, check, wait } = p;
    await wait('la storia finisce', READY, 15000);
    const list = await run('tappe'), story = list.filter((s) => s.play && s.until > 0), n = await run('prova.data.outings.length');
    check('parte da tutte le zone, con il diario quasi vuoto', story[0].region === -2 && story[0].empty > n * 0.8, story[0]);
    check('le barre si riempiono con lei', story.length > 20 && story.every((s) => Math.abs(n - s.empty - s.until) < 3), story.find((s) => Math.abs(n - s.empty - s.until) >= 3));
    check('la scritta dice il mese', story.every((s) => /20\d\d/.test(s.text)));
    const down = story.find((s) => s.region === 0);
    check('a metà scende sull’Appennino, mentre si disegna ancora', down && Math.abs(down.until - n / 2) < 6, down);
    check('in pochi secondi', story.at(-1).t - story[0].t < 9000, story.at(-1).t - story[0].t);
    check('alla fine le barre sono tutte piene', await run('!document.querySelector(".barra.vuota")'));
    const wide = await run('innerWidth'), hidden = story.find((s) => s.front < 0 || s.front > wide);
    check('la barra che si riempie è sempre in vista', !hidden, hidden);
    check('e alla fine si vede l’ultima', await run('document.querySelectorAll(".barra")[prova.data.outings.length - 1].getBoundingClientRect().right <= innerWidth'));
    await p.done();
    // Chi tocca la mappa durante l'apertura se la tiene dov'è.
    const q = await open(screen);
    await q.wait('riparte', 'prova.state.play?.first && prova.state.until > 5', 5000);
    const at = await q.run('(() => { const [l, t, r, b] = prova.free(); return { x: (l + r) / 2, y: (t + b) / 2 }; })()');
    if (q.size.phone) await q.fingers(picture(swipe(at.x, at.y, 40, 20))); else await q.drag(swipe(at.x, at.y, 80, 30));
    await q.wait('la storia finisce lo stesso', READY, 12000);
    q.check('e la mappa resta dov’era', (await q.run('prova.state.region')) === -2);
    await q.done();
    // Se il rilievo a colori tarda, come su un telefono, la storia parte lo stesso e i sentieri si vedono comparire.
    const late = await open(screen, { before: `window.Worker = class { postMessage() {} }; const eye = setInterval(() => { if (window.prova) { window.nata ??= performance.now(); if (prova.state.until > 0) { window.partita = performance.now(); clearInterval(eye); } } }, 20);` });
    const red = async () => { const { data } = await late.send('Page.captureScreenshot', { format: 'png' }), { data: px, info } = await sharp(Buffer.from(data, 'base64')).raw().toBuffer({ resolveWithObject: true }), [, top, , bottom] = (await late.run('prova.free()')).map((v) => Math.round(v * (late.size.scale ?? 1))); let n = 0; for (let i = top * info.width * info.channels; i < bottom * info.width * info.channels; i += info.channels) if (px[i] > 190 && px[i + 1] < 80 && px[i + 2] < 90) n++; return n; };
    await late.wait('senza rilievo la storia parte', 'prova.state.until > 0');
    const slow = await late.run('partita - nata');
    late.check('e parte subito', slow < 2000, slow);
    await late.wait('va avanti', 'prova.state.until > 25'); const early = await red();
    await late.wait('e scende', 'prova.state.region === 0 && !prova.camera.flying && prova.state.play'); const more = await red();
    late.check('i sentieri compaiono uno dopo l’altro anche senza rilievo', early > 5 && more > early, { early, more });
    await late.done();
  },

  /** Chi ha chiesto meno animazioni, e quando manca qualcosa. */
  async altro(screen) {
    if (screen === 'basso' || screen === 'telefonino') return;
    const p = await open(screen, { reduced: true });
    p.check('meno animazioni: tracce già pronte', (await p.run('prova.state.until === prova.data.outings.length')));
    for (const [what, more, says] of [['senza dati', { block: ['*tracce.gz*'] }, 'npm run dati'], ['senza WebGL 2', { before: 'HTMLCanvasElement.prototype.getContext = () => null' }, 'WebGL 2']]) {
      const tab = await chrome.tab(`${base}/`, { ...SCREENS[screen], ...more });
      p.check(`${what} lo dice`, await tab.until(`document.getElementById("avviso")?.textContent.includes("${says}")`, 5000).catch(() => false));
      await tab.close();
    }
    await p.done();
  },
};

const jobs = Object.keys(TESTS).filter((name) => !only.length || only.includes(name)).flatMap((name) => Object.keys(SCREENS).filter((s) => !only.some((o) => o in SCREENS) || only.includes(s)).map((screen) => [name, screen]));
const start = Date.now();
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job; (job = jobs.shift()); ) {
    try { await TESTS[job[0]](job[1]); } catch (error) { failed++; console.log(`NO  ${job.join(', ')}: ${error.message.split('\n')[0]}`); }
  }
}));
await chrome.close();
server.close();
console.log(`${passed} prove riuscite, ${failed} fallite, in ${Math.round((Date.now() - start) / 1000)} s`);
process.exitCode = failed ? 1 : 0;
