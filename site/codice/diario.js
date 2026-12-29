// Il diario, di lato: tutte le uscite in fila, una barra ciascuna, con i record accanto alla loro.
// Sul telefono la fila è più larga dello schermo e scorre col dito, con i record sopra le barre.
import { date, km, SEASONS } from './dati.js';

const make = (tag, attributes = {}, ...children) => {
  const it = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) if (name === 'class') it.className = value; else it.setAttribute(name, value);
  it.append(...children);
  return it;
};
const lower = (text) => text[0].toLowerCase() + text.slice(1);

/** I record, ma due che riguardano la stessa uscita diventano uno solo. */
export function gather(records) {
  const out = [];
  for (const r of records) {
    const same = out.find((o) => o.outings.length === 1 && r.outings.length === 1 && o.outings[0] === r.outings[0]);
    if (same) { same.id += `-${r.id}`; same.title += ` e ${lower(r.title)}`; same.values.push(r.value); } else out.push({ ...r, values: [r.value] });
  }
  return out;
}

/** `open(record)` apre o chiude un record o un'uscita. */
export function makeDiary({ outings, records, holder, open, small }) {
  const most = Math.max(...outings.map((o) => o.km)), years = [];
  const bars = outings.map((o, i) => {
    const year = o.month.slice(0, 4);
    if (year !== years.at(-1)?.year) years.push({ year, first: i });
    const it = make('button', { type: 'button', class: `barra ${SEASONS[o.season]}`, 'aria-pressed': false, tabindex: i ? -1 : 0, 'aria-label': `${date(o)}, ${o.name}, ${km(o.km)}` });
    it.style.setProperty('--lunga', o.km / most);
    it.addEventListener('click', () => choose(i));
    it.addEventListener('focus', () => look(i));
    it.addEventListener('blur', () => look(-1));
    return it;
  });
  // Tra un anno e l'altro c'è uno stacco: così le barre si possono contare, e il conto è scritto accanto all'anno.
  const APART = 1.6, total = outings.length + (years.length - 1) * APART, at = (i) => (i + APART * (years.filter((y) => y.first <= i).length - 1)) / total;
  bars.forEach((it, i) => it.style.setProperty('--posto', at(i)));
  const many = (k) => (years[k + 1]?.first ?? outings.length) - years[k].first;
  const labels = years.map(({ year, first }, k) => { const it = make('b', { class: 'anno', 'aria-hidden': true }, make('span', {}, year.slice(0, 2)), year.slice(2), make('small', {}, many(k))); it.style.setProperty('--posto', at(first)); it.classList.toggle('stretto', many(k) < 3); return it; });

  // I record si leggono accanto alla loro barra, e si premono; un viaggio sta a metà delle sue tappe.
  const notes = records.map((record) => {
    const places = record.outings.map((o) => o.index), it = make('button', { type: 'button', class: 'nota', 'aria-pressed': false }, make('b', {}, record.peak ? record.name : record.title), ' ', make('span', {}, record.values.join(', ')));
    const span = !record.peak && places.length > 1, home = record.peak ? places.at(-1) : span ? places[places.length >> 1] : places[0], beside = span ? places : [-2, -1, 0, 1, 2].map((d) => home + d).filter((i) => outings[i]);
    it.style.setProperty('--posto', at(home)); it.style.setProperty('--lunga', Math.max(...beside.map((i) => outings[i].km)) / most); it.style.setProperty('--sua', outings[home].km / most);
    if (record.peak) for (const i of places) bars[i].classList.add('cima');
    const light = (on) => { for (const i of places) bars[i].classList.toggle('vista', on); };
    it.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') light(true); });
    it.addEventListener('pointerleave', () => light(false));
    it.addEventListener('focus', () => light(true));
    it.addEventListener('blur', () => light(false));
    it.addEventListener('click', () => open(record));
    return it;
  });
  const word = make('p', { class: 'parola', 'aria-hidden': true }), strip = make('div', { class: 'righe', role: 'group', 'aria-label': 'Tutte le uscite, dalla prima' }, ...bars, ...labels);
  const rack = make('div', { class: 'note', role: 'group', 'aria-label': 'I miei record' }, ...notes), row = make('div', { class: 'fila' }, rack, strip);
  holder.append(make('p', { class: 'intesta' }, `${outings.length} uscite, una barra ciascuna`), row, word);
  holder.style.setProperty('--riga', 1 / total); holder.style.setProperty('--tutte', total);

  let seen = -1, full = outings.length;
  function look(i) {
    if (i === seen) return;
    bars[seen]?.classList.remove('vista');
    seen = i;
    holder.classList.toggle('guarda', i >= 0);
    if (i < 0) return;
    bars[i].classList.add('vista');
    const o = outings[i];
    word.replaceChildren(make('b', {}, o.name), ` ${date(o)}, ${km(o.km)}`, make('span', {}, `${i + 1}ª di ${outings.length}`));
    word.style.setProperty('--posto', at(i)); word.style.setProperty('--lunga', o.km / most);
    const tall = strip.clientHeight, high = word.offsetHeight, wide = word.offsetWidth;
    if (small()) word.style.setProperty('--sposta', `${Math.max(8, Math.min(holder.clientWidth - wide - 8, strip.getBoundingClientRect().left + middle(i) - wide / 2))}px`);
    else word.style.setProperty('--alto', `${Math.max(0, Math.min(tall - high, (at(i) + 0.5 / total) * tall - high / 2))}px`);
  }
  function choose(i) {
    const o = outings[i], record = records.find((r) => r.outings.length === 1 && r.outings[0] === o);
    open(record ?? { id: `uscita-${i}`, name: o.name, title: '', values: [km(o.km)], outings: [o] });
  }
  const find = (event) => {
    const box = strip.getBoundingClientRect(), v = small() ? (event.clientX - box.left) / box.width : (event.clientY - box.top) / box.height;
    let best = 0;
    for (let i = 1; i < bars.length; i++) if (Math.abs(at(i) + 0.5 / total - v) < Math.abs(at(best) + 0.5 / total - v)) best = i;
    return best;
  };
  let held = false;
  strip.addEventListener('pointerdown', (e) => { if (e.button || small()) return; held = true; if (e.pointerType !== 'mouse') strip.setPointerCapture(e.pointerId); look(find(e)); });
  strip.addEventListener('pointermove', (e) => { if (held || e.pointerType === 'mouse') look(find(e)); });
  strip.addEventListener('pointerup', (e) => { if (!held || small()) return; held = false; const i = find(e); choose(i); if (e.pointerType !== 'mouse') look(-1); });
  strip.addEventListener('pointercancel', () => { if (!small()) { held = false; look(-1); } });
  strip.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { held = false; look(-1); } });
  // Sul telefono scorre la fila. Un tocco apre la barra più vicina; tenendo fermo il dito si legge su quale si è, e da lì ci si sposta sulle altre.
  let still = 0, from = 0;
  const drop = () => { clearTimeout(still); held = false; look(-1); };
  strip.addEventListener('click', (e) => { if (small() && e.target === strip) choose(find(e)); });
  strip.addEventListener('touchstart', (e) => {
    drop();
    if (!small() || e.touches.length > 1) return;
    const [finger] = e.touches;
    from = finger.clientX;
    still = setTimeout(() => { held = true; look(find(finger)); }, 220);
  }, { passive: true });
  strip.addEventListener('touchmove', (e) => {
    if (!small() || held) e.preventDefault(); else if (!e.cancelable || Math.abs(e.touches[0].clientX - from) > 8) clearTimeout(still);
    if (small() && held) look(find(e.touches[0]));
  }, { passive: false });
  strip.addEventListener('touchend', (e) => { const i = seen, on = small() && held; if (small()) drop(); if (on) { e.preventDefault(); choose(i); } });
  strip.addEventListener('touchcancel', () => { if (small()) drop(); });
  row.addEventListener('scroll', () => { if (!held) clearTimeout(still); }, { passive: true });

  /** Durante la storia la fila scorre con le barre che si riempiono, e alla fine resta sulle ultime uscite. Se la tocca chi guarda, è sua. */
  let led = true, reached = outings.length;
  const middle = (i) => (at(i) + 0.5 / total) * strip.clientWidth;
  function follow() {
    if (!led || !small()) return;
    const i = Math.min(Math.floor(reached), bars.length - 1), here = at(i) + ((bars[i + 1] ? at(i + 1) : 1) - at(i)) * (reached - i);
    row.scrollTo({ left: here * strip.clientWidth - row.clientWidth * 0.7, behavior: 'instant' });
  }
  for (const what of ['pointerdown', 'wheel', 'focusin']) row.addEventListener(what, () => { led = false; }, { passive: true });
  /** Sul telefono ogni record sta sopra la sua barra, spostato quanto basta per non toccare gli altri. */
  function spread() {
    const GAP = 14, wide = strip.clientWidth, list = notes.map((it, k) => ({ it, wide: it.offsetWidth, at: middle(records[k].peak ? records[k].outings.at(-1).index : records[k].outings[records[k].outings.length >> 1].index) })).sort((a, b) => a.at - b.at);
    list.forEach((n, k) => { n.left = Math.max(n.at - n.wide / 2, k ? list[k - 1].left + list[k - 1].wide + GAP : 0); });
    list.reduceRight((end, n) => { n.left = Math.min(n.left, end - n.wide); return n.left - GAP; }, wide);
    for (const n of list) { n.it.style.setProperty('--qui', `${n.left}px`); n.it.style.setProperty('--filo', `${n.at - n.left}px`); }
  }

  strip.addEventListener('keydown', (e) => {
    const here = bars.indexOf(document.activeElement), way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], to = e.key === 'Home' ? 0 : e.key === 'End' ? bars.length - 1 : way ? here + way : -1;
    if (here < 0 || !bars[to]) return;
    e.preventDefault(); e.stopPropagation();
    bars[here].tabIndex = -1; bars[to].tabIndex = 0; bars[to].focus();
  });

  return {
    /** Se non c'è posto per tutti gli anni, passano prima quelli con più uscite. */
    resize() {
      const long = small() ? strip.clientWidth : strip.clientHeight, need = 10, put = [];
      if (small()) { spread(); follow(); }
      for (const k of [...years.keys()].sort((a, b) => many(b) - many(a))) { const here = at(years[k].first) * long, fits = put.every((other) => Math.abs(other - here) >= need); labels[k].hidden = !fits; if (fits) put.push(here); }
    },
    /** Segna il record o l'uscita aperta; sul telefono la fila scorre fino a lei, se non si vede già. */
    mark(picked) {
      bars.forEach((it, i) => it.setAttribute('aria-pressed', Boolean(picked?.id && picked.outings.includes(outings[i]))));
      notes.forEach((it, i) => it.setAttribute('aria-pressed', records[i] === picked));
      if (!small() || !picked?.id) return;
      led = false;
      const x = middle(picked.outings.at(-1).index), seen = x - row.scrollLeft;
      if (seen < 60 || seen > row.clientWidth - 60) row.scrollTo({ left: x - row.clientWidth / 2 });
    },
    /** Riempie le barre fino a un'uscita, mentre la storia si disegna. */
    fill(until) {
      const n = Math.floor(until);
      if (until !== reached) { if (until < reached) led = true; reached = until; follow(); }
      if (n === full) return;
      full = n;
      bars.forEach((it, i) => it.classList.toggle('vuota', i >= n));
      notes.forEach((it, k) => it.classList.toggle('attesa', records[k].outings.at(-1).index >= n));
    },
    season: (season) => bars.forEach((it, i) => it.classList.toggle('fuori', season >= 0 && outings[i].season !== season)),
  };
}
