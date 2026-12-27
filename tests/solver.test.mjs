// Test del motore di simulazione. Avvio: node tests/solver.test.mjs
import assert from 'node:assert/strict';
import { simulate, emptyState } from '../js/sim/solver.js';

let pass = 0;
function ok(name, cond, extra = '') {
  if (!cond) {
    console.error('FALLITO: ' + name + (extra ? ' -> ' + extra : ''));
    process.exitCode = 1;
  } else {
    pass++;
    console.log('ok - ' + name);
  }
}

const comp = (id, type, props = {}) => ({ id, type, props, x: 0, y: 0 });
const w = (c1, t1, c2, t2) => ({ a: { comp: c1, term: t1 }, b: { comp: c2, term: t2 } });
const loop = (c1, c2) => [w(c1, 'b', c2, 'a')];

function run(circuit, steps = 1, dt = 1 / 60) {
  let st = emptyState();
  let out = null;
  for (let i = 0; i < steps; i++) {
    out = simulate(circuit, st, { dt });
    st = out.state;
  }
  return out;
}

// 1) Partitore di tensione: 9 V, 1k e 2k in serie
{
  const c = {
    components: [comp('B', 'battery', { voltage: 9 }), comp('R1', 'resistor', { resistance: 1000 }), comp('R2', 'resistor', { resistance: 2000 })],
    wires: [w('B', 'pos', 'R1', 'a'), w('R1', 'b', 'R2', 'a'), w('R2', 'b', 'B', 'neg')],
  };
  const r = run(c);
  ok('partitore: corrente 3 mA', Math.abs(r.components.R1.i - 0.003) < 2e-4, r.components.R1.i);
  ok('partitore: V su R2 = 6 V', Math.abs(r.components.R2.v - 6) < 0.02, r.components.R2.v);
  ok('batteria eroga corrente', Math.abs(r.components.B.i - 0.003) < 2e-4, r.components.B.i);
}

// 2) LED con resistore da 470 ohm: acceso, non bruciato
{
  const c = {
    components: [comp('B', 'battery', { voltage: 9 }), comp('R', 'resistor', { resistance: 470 }), comp('L', 'led', { color: 'rosso' })],
    wires: [w('B', 'pos', 'R', 'a'), w('R', 'b', 'L', 'a'), w('L', 'b', 'B', 'neg')],
  };
  const r = run(c);
  ok('LED acceso', r.components.L.on === true);
  ok('LED non bruciato', r.components.L.burned === false);
  ok('corrente LED ~15 mA', r.components.L.i > 0.010 && r.components.L.i < 0.025, r.components.L.i);
  ok('nessun guasto', r.events.length === 0, JSON.stringify(r.events));
}

// 3) LED senza resistore: si brucia
{
  const c = {
    components: [comp('B', 'battery', { voltage: 9 }), comp('L', 'led', {})],
    wires: [w('B', 'pos', 'L', 'a'), w('L', 'b', 'B', 'neg')],
  };
  const r = run(c);
  ok('LED senza resistore si brucia', r.components.L.burned === true);
  ok('evento di guasto emesso', r.events.some((e) => e.type === 'burn'));
  const r2 = run(c, 2);
  ok('LED bruciato resta spento', r2.components.L.on === false);
}

// 4) Resistore sovraccarico: 9 V su 10 ohm
{
  const c = {
    components: [comp('B', 'battery', { voltage: 9 }), comp('R', 'resistor', { resistance: 10 })],
    wires: [w('B', 'pos', 'R', 'a'), w('R', 'b', 'B', 'neg')],
  };
  const r = run(c);
  ok('resistore da 10 ohm si brucia', r.components.R.burned === true);
}

// 5) Corto circuito: avviso
{
  const c = {
    components: [comp('B', 'battery', { voltage: 9 })],
    wires: [w('B', 'pos', 'B', 'neg')],
  };
  const r = run(c);
  ok('corto circuito segnalato', r.warnings.length > 0, JSON.stringify(r.warnings));
}

// 6) Interruttore aperto e chiuso
{
  const base = [comp('B', 'battery', { voltage: 6 }), comp('S', 'switch', { closed: false }), comp('R', 'resistor', { resistance: 1000 })];
  const wires = [w('B', 'pos', 'S', 'a'), w('S', 'b', 'R', 'a'), w('R', 'b', 'B', 'neg')];
  const open = run({ components: base, wires });
  ok('interruttore aperto: nessuna corrente', open.components.R.i < 1e-6, open.components.R.i);
  const closed = run({ components: [{ ...base[1], props: { closed: true } }, base[0], base[2]], wires });
  ok('interruttore chiuso: 6 mA', Math.abs(closed.components.R.i - 0.006) < 1e-3, closed.components.R.i);
}

// 7) Condensatore: la tensione cresce nel tempo
{
  const c = {
    components: [comp('B', 'battery', { voltage: 5 }), comp('R', 'resistor', { resistance: 1000 }), comp('C', 'capacitor', { capacitance: 470e-6 })],
    wires: [w('B', 'pos', 'R', 'a'), w('R', 'b', 'C', 'a'), w('C', 'b', 'B', 'neg')],
  };
  const r1 = run(c, 1, 0.05);
  const r30 = run(c, 30, 0.05);
  ok('condensatore parte scarico', r1.components.C.v < 0.5, r1.components.C.v);
  ok('condensatore si carica', r30.components.C.v > r1.components.C.v, r30.components.C.v);
  ok('condensatore tende a 5 V', r30.components.C.v > 4.5, r30.components.C.v);
}

// 8) Transistore NPN come interruttore
{
  const c = {
    components: [
      comp('B', 'battery', { voltage: 5 }),
      comp('R1', 'resistor', { resistance: 10000 }), // base
      comp('R2', 'resistor', { resistance: 220 }),  // collettore
      comp('Q', 'transistor', { beta: 100 }),
      comp('L', 'led', { color: 'rosso' }),
    ],
    wires: [
      w('B', 'pos', 'R1', 'a'), w('R1', 'b', 'Q', 'b'),
      w('B', 'pos', 'R2', 'a'), w('R2', 'b', 'L', 'a'),
      w('L', 'b', 'Q', 'c'), w('Q', 'e', 'B', 'neg'),
    ],
  };
  const r = run(c);
  ok('transistore in saturazione', r.components.Q.extra.mode === 'saturazione', r.components.Q.extra.mode);
  ok('LED acceso dal transistore', r.components.L.on === true);
  ok('corrente di collettore ~13 mA', r.components.L.i > 0.008 && r.components.L.i < 0.025, r.components.L.i);
}

// 9) Senza base il transistore è interdetto
{
  const c = {
    components: [comp('B', 'battery', { voltage: 5 }), comp('R2', 'resistor', { resistance: 220 }), comp('Q', 'transistor', {}), comp('L', 'led', {})],
    wires: [w('B', 'pos', 'R2', 'a'), w('R2', 'b', 'L', 'a'), w('L', 'b', 'Q', 'c'), w('Q', 'e', 'B', 'neg')],
  };
  const r = run(c);
  ok('transistore interdetto', r.components.Q.extra.mode === 'interdetto', r.components.Q.extra.mode);
  ok('LED spento', r.components.L.on === false);
}

// 10) Due circuiti separati non si disturbano
{
  const c = {
    components: [
      comp('B1', 'battery', { voltage: 9 }), comp('R1', 'resistor', { resistance: 1000 }),
      comp('B2', 'battery', { voltage: 3 }), comp('R2', 'resistor', { resistance: 1000 }),
    ],
    wires: [w('B1', 'pos', 'R1', 'a'), w('R1', 'b', 'B1', 'neg'), w('B2', 'pos', 'R2', 'a'), w('R2', 'b', 'B2', 'neg')],
  };
  const r = run(c);
  ok('circuito 1: 9 mA', Math.abs(r.components.R1.i - 0.009) < 1e-3, r.components.R1.i);
  ok('circuito 2: 3 mA', Math.abs(r.components.R2.i - 0.003) < 1e-3, r.components.R2.i);
}

// 11) Componente scollegato: nessuna corrente
{
  const c = { components: [comp('B', 'battery', { voltage: 9 }), comp('R', 'resistor', { resistance: 100 })], wires: [] };
  const r = run(c);
  ok('componente scollegato: zero corrente', Math.abs(r.components.R.i) < 1e-9);
}

// 12) Parallelo: 10 V su 1k // 1k = 20 mA totali
{
  const c = {
    components: [comp('B', 'battery', { voltage: 10 }), comp('R1', 'resistor', { resistance: 1000 }), comp('R2', 'resistor', { resistance: 1000 })],
    wires: [w('B', 'pos', 'R1', 'a'), w('B', 'pos', 'R2', 'a'), w('R1', 'b', 'B', 'neg'), w('R2', 'b', 'B', 'neg')],
  };
  const r = run(c);
  ok('parallelo: 10 mA per ramo', Math.abs(r.components.R1.i - 0.01) < 1e-3, r.components.R1.i);
  ok('parallelo: 20 mA dalla batteria', Math.abs(r.components.B.i - 0.02) < 2e-3, r.components.B.i);
}

console.log('\n' + pass + ' controlli superati.');
