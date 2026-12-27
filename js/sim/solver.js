// ============================================================================
// SimulatoreCircuiti - Motore di simulazione
// Analisi nodale modificata (MNA) con Newton-Raphson per i componenti non lineari.
// Funziona nel browser e in Node (modulo ES).
// ============================================================================

export const VT = 0.025852;          // tensione termica a ~300 K
export const MAX_LED_CURRENT = 0.025; // 25 mA: sopra questo valore il LED si brucia
export const MAX_RESISTOR_POWER = 0.25; // 0,25 W: resistore da 1/4 W
export const MAX_BATTERY_CURRENT = 3;   // 3 A: avviso di corto circuito
export const BATTERY_INTERNAL_R = 0.35;

export const TERMINALS = {
  battery: ['pos', 'neg'],
  resistor: ['a', 'b'],
  led: ['a', 'b'],
  switch: ['a', 'b'],
  capacitor: ['a', 'b'],
  transistor: ['b', 'c', 'e'],
};

export const LED_COLORS = {
  rosso: { vf: 1.9, css: '#ff453a' },
  verde: { vf: 2.1, css: '#32d74b' },
  giallo: { vf: 2.0, css: '#ffd60a' },
  blu: { vf: 3.0, css: '#0a84ff' },
};

const it = (x, d = 1) => x.toFixed(d).replace('.', ',');

export function emptyState() {
  return { burned: {}, capVolt: {}, time: 0 };
}

// --------------------------------------------------------------------------
// Utilità numeriche
// --------------------------------------------------------------------------
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => row.concat([b[i]]));
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    }
    if (Math.abs(M[piv][col]) < 1e-13) continue;
    if (piv !== col) { const t = M[piv]; M[piv] = M[col]; M[col] = t; }
    const d = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const f = M[r][col] / d;
      if (!f) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let c = r + 1; c < n; c++) s -= M[r][c] * x[c];
    x[r] = Math.abs(M[r][r]) > 1e-13 ? s / M[r][r] : 0;
    if (!Number.isFinite(x[r])) x[r] = 0;
  }
  return x;
}

// Soluzione per un diodo (LED) con resistenza serie: V = I*Rs + n*VT*ln(1+I/Is)
function diodePoint(V, Is, n, Rs) {
  if (!Number.isFinite(V) || V <= 0.12) {
    const g = 1e-9;                       // in inversa il LED è quasi aperto
    return { I: V * g, g };
  }
  let I = Math.max(1e-12, (V - 1.6) / Rs);
  for (let k = 0; k < 120; k++) {
    const f = I * Rs + n * VT * Math.log1p(I / Is) - V;
    const df = Rs + (n * VT) / (Is + I);
    const next = Math.min(50, Math.max(1e-15, I - f / df));
    if (Math.abs(next - I) < 1e-14) { I = next; break; }
    I = next;
  }
  const g = 1 / (Rs + (n * VT) / (Is + I));
  return { I, g };
}

// Giunzione con limitazione morbida: evita numeri enormi durante le iterazioni
function junc(v) {
  const vc = 0.8;
  if (v < vc) return Math.exp(Math.max(-60, v / VT)) - 1;
  const ev = Math.exp(vc / VT) - 1;
  const gv = Math.exp(vc / VT) / VT;
  return ev + gv * (v - vc);
}

// Modello Ebers-Moll semplificato del transistore NPN
function npnCurr(vb, vc, ve, Is, beta) {
  const alphaF = beta / (beta + 1);
  const alphaR = 0.5;
  const If = Is * junc(vb - ve);
  const Ir = Is * junc(vb - vc);
  const Ic = alphaF * If - Ir;
  const Ie = If - alphaR * Ir;
  const Ib = Ie - Ic;
  return [Ib, Ic, -Ie]; // correnti entranti nei nodi b, c, e
}

// --------------------------------------------------------------------------
// Costruzione dei nodi (net) del circuito
// --------------------------------------------------------------------------
class UnionFind {
  constructor() { this.p = new Map(); }
  add(k) { if (!this.p.has(k)) this.p.set(k, k); }
  find(k) {
    this.add(k);
    let r = k;
    while (this.p.get(r) !== r) r = this.p.get(r);
    while (this.p.get(k) !== r) { const n = this.p.get(k); this.p.set(k, r); k = n; }
    return r;
  }
  union(a, b) {
    const ra = this.find(a), rb = this.find(b);
    if (ra !== rb) this.p.set(ra, rb);
  }
}

function ledParams(comp) {
  const color = LED_COLORS[comp.props.color] ? comp.props.color : 'rosso';
  const vf = LED_COLORS[color].vf;
  const n = 2;
  const Is = 0.01 * Math.exp(-vf / (n * VT));
  return { Is, n, Rs: 5, vf, color };
}

// --------------------------------------------------------------------------
// Simulazione
// --------------------------------------------------------------------------
/**
 * @param {object} circuit {components:[{id,type,props}], wires:[{a:{comp,term},b:{comp,term}}]}
 * @param {object} state stato persistente (burned, capVolt, time)
 * @param {object} opts {dt}
 */
export function simulate(circuit, state, opts = {}) {
  const dt = Math.max(1e-4, opts.dt || 1 / 60);
  const burned = Object.assign({}, state.burned || {});
  const capVolt = Object.assign({}, state.capVolt || {});
  const events = [];
  const warnings = [];

  const comps = (circuit.components || []).filter((c) => TERMINALS[c.type]);
  const compById = new Map(comps.map((c) => [c.id, c]));

  // --- unione dei terminali tramite fili
  const uf = new UnionFind();
  for (const c of comps) for (const t of TERMINALS[c.type]) uf.add(c.id + '.' + t);
  for (const w of circuit.wires || []) {
    const a = w.a && w.a.comp && w.a.term;
    const b = w.b && w.b.comp && w.b.term;
    if (!a || !b) continue;
    if (!compById.has(w.a.comp) || !compById.has(w.b.comp)) continue;
    uf.union(w.a.comp + '.' + w.a.term, w.b.comp + '.' + w.b.term);
  }
  const rootOf = (cid, term) => uf.find(cid + '.' + term);

  // --- dispositivi elettrici
  const devs = [];
  for (const c of comps) {
    const p = c.props || {};
    const isBurned = !!burned[c.id];
    switch (c.type) {
      case 'battery': {
        const v = Math.max(0, +p.voltage || 0);
        const internal = '#int.' + c.id;
        uf.add(internal);
        devs.push({ kind: 'vsrc', p: internal, n: rootOf(c.id, 'neg'), v, cid: c.id });
        devs.push({ kind: 'res', a: rootOf(c.id, 'pos'), b: internal, R: BATTERY_INTERNAL_R, cid: c.id, hidden: true });
        break;
      }
      case 'resistor': {
        const R = Math.max(0.01, +p.resistance || 220);
        const effR = isBurned ? 1e9 : R;
        devs.push({ kind: 'res', a: rootOf(c.id, 'a'), b: rootOf(c.id, 'b'), R: effR, Rnom: R, cid: c.id });
        break;
      }
      case 'switch': {
        const R = p.closed && !isBurned ? 0.001 : 1e9;
        devs.push({ kind: 'res', a: rootOf(c.id, 'a'), b: rootOf(c.id, 'b'), R, cid: c.id });
        break;
      }
      case 'led': {
        const lp = ledParams(c);
        if (isBurned) {
          devs.push({ kind: 'res', a: rootOf(c.id, 'a'), b: rootOf(c.id, 'b'), R: 1e9, cid: c.id });
        } else {
          devs.push({ kind: 'led', a: rootOf(c.id, 'a'), b: rootOf(c.id, 'b'), ...lp, cid: c.id });
        }
        break;
      }
      case 'capacitor': {
        const C = Math.max(1e-9, +p.capacitance || 470e-6);
        devs.push({ kind: 'cap', a: rootOf(c.id, 'a'), b: rootOf(c.id, 'b'), C, cid: c.id });
        break;
      }
      case 'transistor': {
        devs.push({
          kind: 'npn',
          b: rootOf(c.id, 'b'), c: rootOf(c.id, 'c'), e: rootOf(c.id, 'e'),
          Is: 1e-14, beta: Math.max(10, +p.beta || 100), cid: c.id,
        });
        break;
      }
    }
  }

  // --- gruppi di nodi collegati
  const group = new UnionFind();
  for (const d of devs) {
    const nets = d.kind === 'vsrc' ? [d.p, d.n] : d.kind === 'npn' ? [d.b, d.c, d.e] : [d.a, d.b];
    for (let i = 1; i < nets.length; i++) group.union(nets[0], nets[i]);
  }
  const netsByGroup = new Map();
  const allNets = new Set();
  for (const d of devs) {
    const nets = d.kind === 'vsrc' ? [d.p, d.n] : d.kind === 'npn' ? [d.b, d.c, d.e] : [d.a, d.b];
    for (const n of nets) allNets.add(n);
  }
  for (const n of allNets) {
    const g = group.find(n);
    if (!netsByGroup.has(g)) netsByGroup.set(g, new Set());
    netsByGroup.get(g).add(n);
  }

  const netVolt = Object.create(null);   // root -> volt (rispetto alla massa del gruppo)
  const devResult = [];
  let allConverged = true;

  for (const [, nets] of netsByGroup) {
    const netList = [...nets];
    const groupDevs = devs.filter((d) => nets.has(d.kind === 'vsrc' ? d.p : d.kind === 'npn' ? d.b : d.a));
    const vsrcs = groupDevs.filter((d) => d.kind === 'vsrc');
    // massa: negativo di una batteria nel gruppo, altrimenti il primo nodo
    let ground = null;
    if (vsrcs.length) ground = vsrcs[0].n;
    else ground = netList[0];
    const unknowns = netList.filter((n) => n !== ground);
    const idx = new Map();
    unknowns.forEach((n, i) => idx.set(n, i));
    const base = unknowns.length;
    vsrcs.forEach((d, i) => { d._row = base + i; });
    const size = base + vsrcs.length;
    const localIdx = (n) => (n === ground ? -1 : idx.get(n));

    const hasSource = vsrcs.length > 0 || groupDevs.some((d) => d.kind === 'led' || d.kind === 'npn' || d.kind === 'cap');
    if (!hasSource || size === 0) {
      for (const n of netList) netVolt[n] = 0;
      for (const d of groupDevs) devResult.push({ d, v: 0, i: 0, solved: false });
      continue;
    }

    let x = new Array(size).fill(0);
    let converged = false;
    for (let iter = 0; iter < 250; iter++) {
      const A = Array.from({ length: size }, () => new Array(size).fill(0));
      const rhs = new Array(size).fill(0);

      const stampRes = (a, b, g) => {
        const ia = localIdx(a), ib = localIdx(b);
        if (ia >= 0) A[ia][ia] += g;
        if (ib >= 0) A[ib][ib] += g;
        if (ia >= 0 && ib >= 0) { A[ia][ib] -= g; A[ib][ia] -= g; }
      };
      const stampIeq = (a, b, Ieq) => {
        const ia = localIdx(a), ib = localIdx(b);
        if (ia >= 0) rhs[ia] -= Ieq;
        if (ib >= 0) rhs[ib] += Ieq;
      };

      for (const d of groupDevs) {
        if (d.kind === 'res') {
          stampRes(d.a, d.b, 1 / d.R);
        } else if (d.kind === 'vsrc') {
          const ip = localIdx(d.p), iN = localIdx(d.n), r = d._row;
          if (ip >= 0) { A[ip][r] += 1; A[r][ip] += 1; }
          if (iN >= 0) { A[iN][r] -= 1; A[r][iN] -= 1; }
          rhs[r] += d.v;
        } else if (d.kind === 'cap') {
          const g = d.C / dt;
          stampRes(d.a, d.b, g);
          const vPrev = capVolt[d.cid] || 0;
          stampIeq(d.a, d.b, -g * vPrev);
        } else if (d.kind === 'led') {
          const ia = localIdx(d.a), ib = localIdx(d.b);
          const va = ia >= 0 ? x[ia] : 0;
          const vb = ib >= 0 ? x[ib] : 0;
          const V = va - vb;
          const { I, g } = diodePoint(V, d.Is, d.n, d.Rs);
          stampRes(d.a, d.b, g);
          stampIeq(d.a, d.b, I - g * V);
        } else if (d.kind === 'npn') {
          const v = {
            b: localIdx(d.b) >= 0 ? x[localIdx(d.b)] : 0,
            c: localIdx(d.c) >= 0 ? x[localIdx(d.c)] : 0,
            e: localIdx(d.e) >= 0 ? x[localIdx(d.e)] : 0,
          };
          const nodes = [d.b, d.c, d.e];
          const I0 = npnCurr(v.b, v.c, v.e, d.Is, d.beta);
          const h = 1e-4;
          const J = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
          for (let j = 0; j < 3; j++) {
            const vp = { ...v }, vm = { ...v };
            vp[['b', 'c', 'e'][j]] += h;
            vm[['b', 'c', 'e'][j]] -= h;
            const Ip = npnCurr(vp.b, vp.c, vp.e, d.Is, d.beta);
            const Im = npnCurr(vm.b, vm.c, vm.e, d.Is, d.beta);
            for (let i = 0; i < 3; i++) J[i][j] = (Ip[i] - Im[i]) / (2 * h);
          }
          const ieq = [0, 0, 0];
          for (let i = 0; i < 3; i++) {
            let sum = 0;
            for (let j = 0; j < 3; j++) sum += J[i][j] * v[['b', 'c', 'e'][j]];
            ieq[i] = I0[i] - sum;
          }
          for (let i = 0; i < 3; i++) {
            const ri = localIdx(nodes[i]);
            if (ri < 0) continue;
            for (let j = 0; j < 3; j++) {
              const rj = localIdx(nodes[j]);
              if (rj >= 0) A[ri][rj] += J[i][j];
            }
            rhs[ri] -= ieq[i];
          }
        }
      }

      for (let i = 0; i < base; i++) A[i][i] += 1e-12; // gmin: evita matrici singolari

      let xn;
      try { xn = solveLinear(A, rhs); } catch (e) { xn = x.slice(); }

      let maxStep = 0;
      for (let i = 0; i < size; i++) {
        if (!Number.isFinite(xn[i])) xn[i] = x[i];
        maxStep = Math.max(maxStep, Math.abs(xn[i] - x[i]));
      }
      if (!Number.isFinite(maxStep) || maxStep > 1e6) { xn = x.slice(); maxStep = 0; }

      // passo massimo limitato: evita di uscire dal campo fisico durante le iterazioni
      const alpha = maxStep > 0.4 ? 0.4 / maxStep : 1;
      for (let i = 0; i < size; i++) x[i] += alpha * (xn[i] - x[i]);

      if (maxStep < 1e-6) { converged = true; break; }
    }
    if (!converged) allConverged = false;

    netVolt[ground] = 0;
    for (const [n, i] of idx) netVolt[n] = x[i];

    for (const d of groupDevs) {
      const vOf = (net) => (net === ground ? 0 : (x[idx.get(net)] || 0));
      if (d.kind === 'res') {
        const v = vOf(d.a) - vOf(d.b);
        devResult.push({ d, v, i: v / d.R, solved: true });
      } else if (d.kind === 'vsrc') {
        const iSrc = x[d._row] || 0;
        const v = vOf(d.p) - vOf(d.n);
        devResult.push({ d, v, i: iSrc, solved: true });
      } else if (d.kind === 'cap') {
        const v = vOf(d.a) - vOf(d.b);
        const g = d.C / dt;
        const i = g * (v - (capVolt[d.cid] || 0));
        devResult.push({ d, v, i, solved: true });
      } else if (d.kind === 'led') {
        const v = vOf(d.a) - vOf(d.b);
        const { I } = diodePoint(v, d.Is, d.n, d.Rs);
        devResult.push({ d, v, i: I, solved: true });
      } else if (d.kind === 'npn') {
        const ic = npnCurr(vOf(d.b), vOf(d.c), vOf(d.e), d.Is, d.beta);
        devResult.push({ d, v: vOf(d.c) - vOf(d.e), i: ic[1], vbe: vOf(d.b) - vOf(d.e), vce: vOf(d.c) - vOf(d.e), solved: true });
      }
    }
  }

  // --- raccolta risultati per componente
  const res = {};
  const netV = (cid, term) => {
    const r = rootOf(cid, term);
    const v = netVolt[r];
    return Number.isFinite(v) ? v : 0;
  };

  for (const c of comps) {
    const entry = { id: c.id, type: c.type, v: 0, i: 0, power: 0, on: false, burned: !!burned[c.id], extra: {} };
    const dr = devResult.filter((r) => r.d.cid === c.id);
    switch (c.type) {
      case 'battery': {
        const src = dr.find((r) => r.d.kind === 'vsrc');
        entry.i = Math.abs(src ? src.i : 0);
        entry.v = netV(c.id, 'pos') - netV(c.id, 'neg');
        entry.on = entry.i > 1e-4;
        entry.extra.delivered = Math.abs(src ? src.i : 0);
        entry.power = entry.v * entry.i;
        break;
      }
      case 'resistor': {
        const d = dr[0];
        entry.i = Math.abs(d ? d.i : 0);
        entry.v = Math.abs(d ? d.v : 0);
        entry.power = entry.i * entry.i * (d && d.d && d.d.Rnom ? d.d.Rnom : 0);
        entry.on = entry.i > 1e-4;
        break;
      }
      case 'switch': {
        const d = dr[0];
        entry.i = Math.abs(d ? d.i : 0);
        entry.v = Math.abs(d ? d.v : 0);
        entry.on = !!c.props.closed && entry.i > 1e-4;
        break;
      }
      case 'led': {
        const d = dr[0];
        entry.i = Math.abs(d ? d.i : 0);
        entry.v = d ? d.v : netV(c.id, 'a') - netV(c.id, 'b');
        entry.on = !entry.burned && entry.i > 2e-4;
        entry.extra.brightness = Math.min(1, entry.i / 0.02);
        entry.extra.vf = ledParams(c).vf;
        break;
      }
      case 'capacitor': {
        const d = dr[0];
        entry.v = d ? d.v : 0;
        entry.i = Math.abs(d ? d.i : 0);
        entry.extra.charge = d ? d.v : 0;
        entry.on = Math.abs(entry.v) > 0.05;
        break;
      }
      case 'transistor': {
        const d = dr[0];
        entry.i = Math.abs(d ? d.i : 0);
        entry.v = d ? Math.abs(d.vce || 0) : 0;
        entry.vbe = d ? d.vbe || 0 : 0;
        entry.vce = d ? d.vce || 0 : 0;
        entry.on = entry.i > 1e-4;
        entry.extra.mode = !d ? 'spento' : (entry.vbe < 0.55 ? 'interdetto' : (entry.vce < 0.3 ? 'saturazione' : 'attivo'));
        break;
      }
    }
    entry.terminals = {};
    for (const t of TERMINALS[c.type]) entry.terminals[t] = netV(c.id, t);
    res[c.id] = entry;
  }

  // --- guasti e avvisi (solo su una soluzione convergente)
  for (const c of comps) {
    const e = res[c.id];
    if (e.burned || !allConverged) continue;
    if (c.type === 'led' && e.i > MAX_LED_CURRENT) {
      burned[c.id] = true;
      e.burned = true;
      e.on = false;
      events.push({ type: 'burn', comp: c.id, msg: 'Il LED si è bruciato: la corrente era ' + it(e.i * 1000) + ' mA (massimo 25 mA). Metti un resistore in serie.' });
    }
    if (c.type === 'resistor' && e.power > MAX_RESISTOR_POWER) {
      burned[c.id] = true;
      e.burned = true;
      e.on = false;
      events.push({ type: 'burn', comp: c.id, msg: 'Il resistore si è bruciato: dissipava ' + it(e.power, 2) + ' W (massimo 0,25 W).' });
    }
    if (c.type === 'battery' && e.i > MAX_BATTERY_CURRENT) {
      warnings.push('Corto circuito sulla batteria: corrente di ' + it(e.i) + ' A. La batteria si surriscalda.');
    }
  }

  // salva la tensione dei condensatori
  for (const c of comps) {
    if (c.type === 'capacitor') capVolt[c.id] = res[c.id].v;
  }

  return {
    components: res,
    events,
    warnings,
    state: { burned, capVolt, time: (state.time || 0) + dt },
    dt,
  };
}

// --------------------------------------------------------------------------
// Aiuti usati dall'interfaccia
// --------------------------------------------------------------------------
export function netList(circuit) {
  // restituisce le reti (net) come elenco di gruppi di terminali
  const uf = new UnionFind();
  const comps = (circuit.components || []).filter((c) => TERMINALS[c.type]);
  for (const c of comps) for (const t of TERMINALS[c.type]) uf.add(c.id + '.' + t);
  for (const w of circuit.wires || []) {
    if (!w.a || !w.b) continue;
    uf.union(w.a.comp + '.' + w.a.term, w.b.comp + '.' + w.b.term);
  }
  const groups = new Map();
  for (const c of comps) {
    for (const t of TERMINALS[c.type]) {
      const r = uf.find(c.id + '.' + t);
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r).push({ comp: c.id, term: t });
    }
  }
  return [...groups.values()];
}
