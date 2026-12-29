// I nomi sopra la mappa: elementi HTML spostati a ogni fotogramma, che si fanno da parte se si coprono.
// Sono migliaia, quindi ognuno diventa un elemento solo la prima volta che serve.
const AWAY = 7, SIGN = 6; // pixel dal punto al nome, e mezzo segno

// Dove può stare il nome rispetto al suo punto: l'angolo in alto a sinistra, e lo spazio che occupa insieme al segno.
const SIDES = {
  sopra: (w, h) => [-w / 2, -AWAY - h],
  destra: (w, h) => [AWAY + 1, -h / 2],
  sinistra: (w, h) => [-w - AWAY - 1, -h / 2],
  sotto: (w) => [-w / 2, AWAY],
  // Nazioni, regioni e laghi non hanno un segno: il nome sta in mezzo, o lì vicino.
  mezzo: (w, h) => [-w / 2, -h / 2],
  alto: (w, h) => [-w / 2, -h * 1.7],
  basso: (w, h) => [-w / 2, h * 0.7],
  ovest: (w, h) => [-w * 1.15, -h / 2],
  est: (w, h) => [w * 0.15, -h / 2],
};
const AROUND = ['sopra', 'destra', 'sinistra', 'sotto'], MIDDLE = ['mezzo', 'alto', 'basso', 'ovest', 'est'];

const sharp = (v) => Math.round(v * devicePixelRatio) / devicePixelRatio; // sui pixel veri: le lettere restano nitide

export function makeNames(holder, places) {
  // `sides` sono le iniziali dei lati, da quello che copre meno traccia in poi.
  const items = places.map((place) => {
    const order = place.sides ? place.sides.split(' ').map((s) => AROUND.find((a) => a.startsWith(s))) : place.middle ? MIDDLE : AROUND;
    return { ...place, it: null, w: 0, h: 0, shown: false, order, side: order[0] };
  });
  function make(item) {
    const it = document.createElement('span'), text = document.createElement('span'), name = document.createElement('b');
    it.className = `nome ${item.kind} ${item.side}`;
    name.textContent = item.name;
    text.append(name);
    if (item.note) { const note = document.createElement('i'); note.textContent = item.note; text.append(note); }
    it.append(text);
    holder.append(it);
    item.it = it;
    item.text = text;
  }
  let measures = 0; // quante volte si sono rifatte le misure
  const again = () => { for (const item of items) item.w = 0; measures++; };
  document.fonts?.ready.then(again);

  /** Il primo lato libero. Chi si vede già prova prima quello che ha: così muovendo la mappa i nomi non saltano di qua e di là. */
  function room({ w, h, side, order, middle, shown }, [x, y], taken) {
    // Un nome che si vede già resta dal suo lato. Nazioni e regioni no: tornano appena possono al loro posto, o coprono le vicine.
    for (const s of shown && !middle ? [side, ...order.filter((o) => o !== side)] : order) {
      const [dx, dy] = SIDES[s](w, h), sign = middle ? 0 : SIGN;
      const box = [Math.min(x + dx - 5, x - sign), Math.min(y + dy - 2, y - sign), Math.max(x + dx + w + 5, x + sign), Math.max(y + dy + h + 2, y + sign)];
      if (box[0] > 4 && box[2] < innerWidth - 4 && box[1] > 4 && box[3] < innerHeight - 4
        && !taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return { s, box, dx, dy };
    }
    return null;
  }

  return {
    /**
     * `where(item)` dà la posizione sullo schermo o null; `busy` sono i rettangoli dove c'è altro testo.
     * Con `same` si spostano solo i nomi che si vedono già: cercarne di nuovi a ogni fotogramma costa troppo.
     */
    place(where, busy, same) {
      const taken = [...busy], here = [];
      for (const item of items) {
        if (same && !item.shown) continue;
        const at = where(item);
        if (at && at[0] > 0 && at[1] > 0 && at[0] < innerWidth && at[1] < innerHeight) here.push([item, at]);
        else if (item.shown) { item.shown = false; item.it.classList.add('via'); }
      }
      // Prima si creano tutti, poi si misurano: così il browser impagina una volta sola.
      for (const [item] of here) if (!item.w) { if (!item.it) make(item); item.shown = true; item.it.classList.remove('via'); } // nascosto non si misura
      for (const [item] of here) if (!item.w) { item.w = item.text.offsetWidth; item.h = item.text.offsetHeight; }
      for (const [item, at] of here) {
        const found = room(item, at, taken);
        if (found) {
          taken.push(found.box);
          if (found.s !== item.side) { item.it.classList.replace(item.side, found.s); item.side = found.s; }
          item.it.style.transform = `translate(${sharp(at[0])}px, ${sharp(at[1])}px)`;
          const shift = `${sharp(found.dx)}px ${sharp(found.dy)}px`;
          if (shift !== item.shift) item.text.style.translate = item.shift = shift;
        }
        if (!!found !== item.shown) { item.it.classList.toggle('via', !found); item.shown = !!found; }
      }
    },
    resized: again,
    get measures() { return measures; },
  };
}
export const boxes = (...elements) => elements.filter((e) => e && !e.hidden).map((e) => { const r = e.getBoundingClientRect(); return [r.left - 6, r.top - 6, r.right + 6, r.bottom + 6]; });
