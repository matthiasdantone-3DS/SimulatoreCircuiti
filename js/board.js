// ============================================================================
// Simulatore di circuiti — disegno della scheda (SVG)
// ============================================================================
import { TERMINALS, LED_COLORS } from './sim/solver.js';
import { state, svg, byId, fmtV, fmtI, fmtOhm, fmtFarad, svgEl, setText, GRID, BW, BH } from './shared.js';

let live = new Map();

const GEOM = {
  two: { a: [-1.5, 0], b: [1.5, 0] },
  transistor: { b: [-1.5, 0], c: [0.5, -1], e: [0.5, 1] },
};

// la batteria usa i nomi pos/neg ma la geometria a/b
const TERM_ALIAS = { battery: { pos: 'a', neg: 'b' } };
function termGeom(c, term) {
  const g = c.type === 'transistor' ? GEOM.transistor : GEOM.two;
  const alias = TERM_ALIAS[c.type] && TERM_ALIAS[c.type][term];
  return (alias && g[alias]) || g[term] || [0, 0];
}

// ---------------------------------------------------------------- geometria
function termPos(c, term) {
  const p = termGeom(c, term);
  const rad = ((c.rot || 0) * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const lx = p[0] * GRID, ly = p[1] * GRID;
  return {
    x: c.col * GRID + lx * cos - ly * sin,
    y: c.row * GRID + lx * sin + ly * cos,
  };
}
function termNormal(c, term) {
  const p = termGeom(c, term);
  const len = Math.hypot(p[0], p[1]) || 1;
  const nx = p[0] / len, ny = p[1] / len;
  const rad = ((c.rot || 0) * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  return { x: nx * cos - ny * sin, y: nx * sin + ny * cos };
}

// filo morbido: parte dal terminale seguendo la sua direzione
function wirePath(c1, t1, c2, t2) {
  const p1 = termPos(c1, t1), n1 = termNormal(c1, t1);
  const p2 = termPos(c2, t2), n2 = termNormal(c2, t2);
  const k = 70;
  let c1p = { x: p1.x + n1.x * k, y: p1.y + n1.y * k };
  let c2p = { x: p2.x + n2.x * k, y: p2.y + n2.y * k };
  // due terminali sulla stessa riga: il filo fa un arco, non passa sui componenti
  if (Math.abs(n1.x) > 0.5 && Math.abs(n2.x) > 0.5 && Math.abs(p1.y - p2.y) < 10 && Math.abs(p1.x - p2.x) > 90) {
    const d = p1.y > BH / 2 ? 1 : -1;
    c1p = { x: p1.x + n1.x * 40, y: p1.y + d * 110 };
    c2p = { x: p2.x + n2.x * 40, y: p2.y + d * 110 };
  }
  return 'M' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1)
    + ' C' + c1p.x.toFixed(1) + ' ' + c1p.y.toFixed(1)
    + ' ' + c2p.x.toFixed(1) + ' ' + c2p.y.toFixed(1)
    + ' ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
}

// ---------------------------------------------------------------- disegno
function bodyEls(c) {
  const out = [];
  const line = (x1, y1, x2, y2, cls = 'comp-lead') => svgEl('line', { x1, y1, x2, y2, class: cls });
  const rect = (x, y, w, h, r = 6) => svgEl('rect', { x, y, width: w, height: h, rx: r, class: 'comp-body' });

  switch (c.type) {
    case 'battery': {
      out.push(line(-72, 0, -32, 0), line(32, 0, 72, 0));
      out.push(rect(-32, -22, 64, 44, 8));
      out.push(line(-8, -14, -8, 14), line(8, -6, 8, 6));
      const plus = svgEl('text', { x: -20, y: -8, class: 'comp-name', fill: '#8fb2d6' });
      plus.textContent = '+';
      out.push(plus);
      break;
    }
    case 'resistor': {
      out.push(line(-72, 0, -34, 0), line(34, 0, 72, 0));
      out.push(rect(-34, -13, 68, 26, 4));
      out.push(svgEl('polyline', {
        points: '-26,0 -20,-7 -12,7 -4,-7 4,7 12,-7 20,7 26,0',
        fill: 'none', stroke: '#cfe0f2', 'stroke-width': 2.2, 'stroke-linejoin': 'round',
      }));
      break;
    }
    case 'led': {
      out.push(line(-72, 0, -20, 0), line(20, 0, 72, 0));
      out.push(svgEl('circle', { cx: 0, cy: 0, r: 20, class: 'comp-body' }));
      out.push(svgEl('path', { d: 'M -7 -11 L 9 0 L -7 11 Z', fill: '#cfe0f2' }));
      out.push(line(9, -12, 9, 12));
      out.push(svgEl('path', { d: 'M 12 -14 L 22 -24 M 22 -24 L 17 -23 M 22 -24 L 21 -19', class: 'comp-lead', 'stroke-width': 1.8 }));
      break;
    }
    case 'switch': {
      out.push(line(-72, 0, -22, 0), line(22, 0, 72, 0));
      out.push(svgEl('circle', { cx: -18, cy: 0, r: 4, class: 'comp-pin' }));
      out.push(svgEl('circle', { cx: 18, cy: 0, r: 4, class: 'comp-pin' }));
      const closed = !!c.props.closed;
      out.push(line(-18, 0, closed ? 18 : 15, closed ? 0 : -18, 'comp-body'));
      break;
    }
    case 'capacitor': {
      out.push(line(-72, 0, -11, 0), line(11, 0, 72, 0));
      out.push(line(-11, -22, -11, 22, 'comp-body'), line(11, -22, 11, 22, 'comp-body'));
      break;
    }
    case 'transistor': {
      out.push(svgEl('circle', { cx: 4, cy: 0, r: 28, class: 'comp-body' }));
      out.push(line(-72, 0, -12, 0));
      out.push(line(-12, -17, -12, 17, 'comp-body'));
      out.push(line(-12, -7, 24, -48, 'comp-body'));
      out.push(line(-12, 7, 24, 48, 'comp-body'));
      out.push(svgEl('polygon', { points: '24,48 14,40 20,33', fill: '#cfe0f2' }));
      const tag = (txt, x, y) => {
        const t = svgEl('text', { x, y, class: 'term-name' });
        t.textContent = txt;
        out.push(t);
      };
      tag('B', -44, 14);
      tag('C', 34, -36);
      tag('E', 34, 42);
      break;
    }
  }
  return out;
}

function drawComponent(c) {
  const cx = c.col * GRID, cy = c.row * GRID;
  const grp = svgEl('g', {
    class: 'comp',
    'data-comp': c.id,
    transform: `translate(${cx} ${cy}) rotate(${c.rot || 0})`,
  });

  // area di tocco sul corpo
  const hit = c.type === 'transistor'
    ? svgEl('circle', { cx: 4, cy: 0, r: 34, fill: 'transparent', class: 'pin-hit' })
    : svgEl('rect', { x: -66, y: -26, width: 132, height: 52, rx: 10, fill: 'transparent', class: 'pin-hit' });
  grp.appendChild(hit);

  // alone del LED
  let glow = null;
  if (c.type === 'led') {
    glow = svgEl('circle', {
      cx: 0, cy: 0, r: 34, fill: (LED_COLORS[c.props.color] || LED_COLORS.rosso).css,
      opacity: 0, class: 'led-glow',
    });
    grp.appendChild(glow);
  }

  for (const e of bodyEls(c)) grp.appendChild(e);

  // anello di selezione
  const ring = c.type === 'transistor'
    ? svgEl('circle', { cx: 4, cy: 0, r: 42, class: 'sel-ring' })
    : svgEl('rect', { x: -72, y: -30, width: 144, height: 60, rx: 12, class: 'sel-ring' });
  grp.appendChild(ring);

  // terminali
  for (const t of TERMINALS[c.type]) {
    const p = termPos(c, t);
    const lx = p.x - cx, ly = p.y - cy;
    const pin = svgEl('circle', {
      cx: lx, cy: ly, r: 5.5, class: 'comp-pin', 'data-comp': c.id, 'data-term': t,
    });
    const hitPin = svgEl('circle', {
      cx: lx, cy: ly, r: 17, fill: 'transparent', class: 'pin-hit', 'data-comp': c.id, 'data-term': t,
    });
    grp.appendChild(pin);
    grp.appendChild(hitPin);
  }

  svg.appendChild(grp);

  // etichette non ruotate
  const labels = svgEl('g', { class: 'labels', 'data-label': c.id, transform: `translate(${cx} ${cy})` });
  const vertical = (c.rot || 0) % 180 !== 0;
  const main = svgEl('text', {
    x: vertical ? 46 : 0, y: vertical ? 5 : 44,
    class: 'comp-label', 'text-anchor': vertical ? 'start' : 'middle',
  });
  main.textContent = mainLabel(c);
  labels.appendChild(main);

  const meas = svgEl('text', {
    x: vertical ? -46 : 0, y: vertical ? 5 : -34,
    class: 'comp-meas', 'text-anchor': vertical ? 'end' : 'middle',
  });
  labels.appendChild(meas);
  svg.appendChild(labels);

  live.set(c.id, { grp, glow, meas, main });
}

function mainLabel(c) {
  switch (c.type) {
    case 'battery': return fmtV(c.props.voltage);
    case 'resistor': return fmtOhm(c.props.resistance);
    case 'led': return 'LED';
    case 'switch': return c.props.closed ? 'chiuso' : 'aperto';
    case 'capacitor': return fmtFarad(c.props.capacitance);
    case 'transistor': return '';
    default: return '';
  }
}

// su schermo stretto la vista segue il circuito, così resta leggibile
function fitViewBox() {
  const narrow = window.innerWidth <= 760;
  if (!narrow || !state.circuit.components.length) {
    svg.setAttribute('viewBox', '0 0 ' + BW + ' ' + BH);
    return;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of state.circuit.components) {
    for (const t of TERMINALS[c.type]) {
      const p = termPos(c, t);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  }
  const padX = 80, padY = 70;
  const w = Math.max(520, maxX - minX + padX * 2);
  const h = Math.max(340, maxY - minY + padY * 2, w / 1.6);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  svg.setAttribute('viewBox', [cx - w / 2, cy - h / 2, w, h].map((v) => Math.round(v)).join(' '));
}

export function renderBoard() {
  svg.textContent = '';
  live = new Map();
  svg.setAttribute('class', 'mode-' + state.mode);
  if (!state.drag) fitViewBox();

  // griglia
  const grid = svgEl('g', { class: 'grid' });
  for (let x = 0; x <= BW; x += 24) {
    grid.appendChild(svgEl('line', {
      x1: x, y1: 0, x2: x, y2: BH, class: x % 96 === 0 ? 'major' : 'minor',
    }));
  }
  for (let y = 0; y <= BH; y += 24) {
    grid.appendChild(svgEl('line', {
      x1: 0, y1: y, x2: BW, y2: y, class: y % 96 === 0 ? 'major' : 'minor',
    }));
  }
  svg.appendChild(grid);

  // fili
  const wires = svgEl('g', { class: 'wires' });
  for (const w of state.circuit.wires) {
    const c1 = byId(w.a.comp), c2 = byId(w.b.comp);
    if (!c1 || !c2) continue;
    if (!TERMINALS[c1.type] || !TERMINALS[c2.type]) continue;
    const d = wirePath(c1, w.a.term, c2, w.b.term);
    wires.appendChild(svgEl('path', { d, class: 'wire-hit', 'data-wire': w.id }));
    wires.appendChild(svgEl('path', { d, class: 'wire' }));
  }
  svg.appendChild(wires);

  // componenti
  for (const c of state.circuit.components) drawComponent(c);

  // selezione e terminale in attesa
  const sel = state.selected && live.get(state.selected);
  if (sel) sel.grp.classList.add('sel');
  if (state.pending) {
    for (const node of svg.querySelectorAll('.comp-pin')) {
      if (node.getAttribute('data-comp') === state.pending.comp && node.getAttribute('data-term') === state.pending.term) {
        node.classList.add('pend');
      }
    }
  }

  // se non ho dati di simulazione, mostra le etichette statiche
  updateLive();
}

// ---------------------------------------------------------------- aggiornamento valori
function measText(c, r) {
  if (!r) return '';
  if (r.burned) return 'bruciato';
  switch (c.type) {
    case 'battery': return 'I ' + fmtI(r.i);
    case 'resistor': return 'I ' + fmtI(r.i);
    case 'led': return r.i > 1e-5 ? 'I ' + fmtI(r.i) : 'spento';
    case 'switch': return r.i > 1e-5 ? 'I ' + fmtI(r.i) : '';
    case 'capacitor': return 'V ' + fmtV(r.v);
    case 'transistor': return r.i > 1e-5 ? 'Ic ' + fmtI(r.i) : 'spento';
    default: return '';
  }
}

export function updateLive() {
  const res = state.result;
  for (const c of state.circuit.components) {
    const ref = live.get(c.id);
    if (!ref) continue;
    const r = res && res.components[c.id];
    const burned = !!(r && r.burned);
    ref.grp.classList.toggle('burned', burned);

    if (c.type === 'led' && ref.glow) {
      const bright = r && r.on ? Math.max(0.18, Math.min(1, r.extra ? r.extra.brightness : 0.6)) : 0;
      ref.glow.setAttribute('opacity', burned ? 0 : (bright * 0.7).toFixed(2));
      const body = ref.grp.querySelector('path[fill="#cfe0f2"]');
      if (body) body.setAttribute('fill', bright > 0 ? (LED_COLORS[c.props.color] || LED_COLORS.rosso).css : '#cfe0f2');
    }

    setText(ref.meas, measText(c, r));
    ref.meas.classList.toggle('bad', burned);
    if (c.type === 'switch') {
      setText(ref.main, c.props.closed ? 'chiuso' : 'aperto');
    }
  }
}

