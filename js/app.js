// ============================================================================
// Simulatore di circuiti — interfaccia e comandi
// ============================================================================
import { simulate, emptyState, LED_COLORS } from './sim/solver.js';
import { EXERCISES } from './exercises.js';
import { state, saveProgress, svg, paletteList, inspectorBox, statusBox, logBox, exBar, byId, num, fmtV, fmtI, fmtOhm, fmtFarad, svgEl, setText, GRID, TYPES, ICONS } from './shared.js';
import { renderBoard, updateLive } from './board.js';

let insp = {};
let renderQueued = false;

// ---------------------------------------------------------------- pannello
function renderPalette() {
  paletteList.innerHTML = '';
  for (const type of Object.keys(TYPES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'comp-item';
    b.innerHTML = '<span class="ico">' + ICONS[type] + '</span><span>' + TYPES[type].nome + '</span>';
    b.addEventListener('click', () => addComponent(type));
    paletteList.appendChild(b);
  }
}

function field(labelText, control) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const lab = document.createElement('label');
  lab.textContent = labelText;
  wrap.appendChild(lab);
  wrap.appendChild(control);
  return wrap;
}

function renderInspector() {
  inspectorBox.innerHTML = '';
  insp = {};
  const c = state.selected ? byId(state.selected) : null;

  const h2 = document.createElement('h2');
  h2.textContent = 'Proprietà';
  inspectorBox.appendChild(h2);

  if (!c) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'Tocca un componente sulla scheda per vedere i suoi valori. Tocca un terminale in modalità "Collega" per unire due punti con un filo.';
    inspectorBox.appendChild(p);

    const leg = document.createElement('div');
    leg.className = 'legend';
    leg.innerHTML = '<strong>Come si usa</strong><ul>'
      + '<li><b>Muovi</b>: trascina i componenti.</li>'
      + '<li><b>Collega</b>: tocca due terminali.</li>'
      + '<li><b>Elimina</b>: tocca un filo o un componente.</li>'
      + '<li>L\'interruttore si apre e si chiude con un tocco.</li>'
      + '<li>Il LED si brucia sopra 25 mA, il resistore sopra 0,25 W.</li>'
      + '</ul>';
    inspectorBox.appendChild(leg);
    return;
  }

  const h3 = document.createElement('h3');
  h3.textContent = TYPES[c.type].nome;
  inspectorBox.appendChild(h3);
  const type = document.createElement('div');
  type.className = 'type';
  type.textContent = TYPES[c.type].tipo;
  inspectorBox.appendChild(type);

  if (c.type === 'battery') {
    const wrap = document.createElement('div');
    wrap.className = 'row';
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '1.5';
    input.max = '12';
    input.step = '0.5';
    input.value = String(c.props.voltage);
    const out = document.createElement('output');
    out.textContent = fmtV(c.props.voltage);
    input.addEventListener('input', () => {
      c.props.voltage = Number(input.value);
      out.textContent = fmtV(c.props.voltage);
      touchCircuit();
    });
    wrap.appendChild(input);
    wrap.appendChild(out);
    inspectorBox.appendChild(field('Tensione', wrap));
  }

  if (c.type === 'resistor') {
    const sel = document.createElement('select');
    for (const v of [10, 22, 47, 100, 220, 330, 470, 680, 1000, 2200, 4700, 10000]) {
      const o = document.createElement('option');
      o.value = String(v);
      o.textContent = fmtOhm(v) + (v === 470 ? ' (consigliato)' : '');
      if (Number(c.props.resistance) === v) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      c.props.resistance = Number(sel.value);
      touchCircuit();
    });
    inspectorBox.appendChild(field('Resistenza', sel));
  }

  if (c.type === 'led') {
    const sel = document.createElement('select');
    for (const key of Object.keys(LED_COLORS)) {
      const o = document.createElement('option');
      o.value = key;
      o.textContent = key.charAt(0).toUpperCase() + key.slice(1) + ' — ' + num(LED_COLORS[key].vf, 1) + ' V';
      if (c.props.color === key) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      c.props.color = sel.value;
      touchCircuit();
    });
    inspectorBox.appendChild(field('Colore', sel));
  }

  if (c.type === 'switch') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn';
    btn.textContent = c.props.closed ? 'Apri l\'interruttore' : 'Chiudi l\'interruttore';
    btn.addEventListener('click', () => toggleSwitch(c));
    inspectorBox.appendChild(field('Stato', btn));
  }

  if (c.type === 'capacitor') {
    const sel = document.createElement('select');
    for (const v of [100e-6, 470e-6, 1000e-6, 2200e-6, 4700e-6]) {
      const o = document.createElement('option');
      o.value = String(v);
      o.textContent = fmtFarad(v);
      if (Math.abs(Number(c.props.capacitance) - v) < 1e-9) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      c.props.capacitance = Number(sel.value);
      touchCircuit();
    });
    inspectorBox.appendChild(field('Capacità', sel));
  }

  if (c.type === 'transistor') {
    const sel = document.createElement('select');
    for (const v of [50, 100, 200]) {
      const o = document.createElement('option');
      o.value = String(v);
      o.textContent = 'hFE = ' + v;
      if (Number(c.props.beta) === v) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      c.props.beta = Number(sel.value);
      touchCircuit();
    });
    inspectorBox.appendChild(field('Guadagno di corrente', sel));
  }

  // misure
  const meas = document.createElement('dl');
  meas.className = 'meas';
  meas.innerHTML = '<dt>Tensione</dt><dd id="m-v">—</dd>'
    + '<dt>Corrente</dt><dd id="m-i">—</dd>'
    + '<dt>Stato</dt><dd id="m-s">—</dd>';
  inspectorBox.appendChild(meas);
  insp.v = meas.querySelector('#m-v');
  insp.i = meas.querySelector('#m-i');
  insp.s = meas.querySelector('#m-s');

  const row = document.createElement('div');
  row.className = 'btn-row';
  const rot = document.createElement('button');
  rot.type = 'button';
  rot.className = 'btn';
  rot.textContent = 'Ruota 90°';
  rot.addEventListener('click', () => {
    c.rot = ((c.rot || 0) + 90) % 360;
    touchCircuit();
  });
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn ghost';
  del.textContent = 'Elimina';
  del.addEventListener('click', () => deleteComponent(c.id));
  row.appendChild(rot);
  row.appendChild(del);
  inspectorBox.appendChild(row);

  updateInspectorMeas();
}

function updateInspectorMeas() {
  if (!state.selected || !insp.v) return;
  const c = byId(state.selected);
  if (!c) return;
  const r = state.result && state.result.components[c.id];
  if (!r) {
    setText(insp.v, '—');
    setText(insp.i, '—');
    setText(insp.s, 'abbassa un componente e avvia');
    return;
  }
  setText(insp.v, fmtV(r.v));
  setText(insp.i, fmtI(r.i));
  let stato = 'spento';
  if (r.burned) stato = 'bruciato';
  else if (c.type === 'switch') stato = c.props.closed ? 'chiuso' : 'aperto';
  else if (c.type === 'transistor') stato = r.extra.mode || '—';
  else if (r.on) stato = 'in funzione';
  setText(insp.s, stato);
}

// ---------------------------------------------------------------- azioni
function addComponent(type) {
  const spot = findSpot(type);
  const c = {
    id: 'c' + state.nextId++,
    type,
    col: spot.col,
    row: spot.row,
    rot: 0,
    props: Object.assign({}, TYPES[type].defaults),
  };
  state.circuit.components.push(c);
  state.selected = c.id;
  touchCircuit();
  renderInspector();
}

function findSpot() {
  const cols = [4, 10, 16, 7, 13];
  const rows = [2, 5, 8, 11];
  for (const row of rows) {
    for (const col of cols) {
      const free = !state.circuit.components.some((c) => Math.abs(c.col - col) < 4 && Math.abs(c.row - row) < 2);
      if (free) return { col, row };
    }
  }
  return { col: 10, row: 6 };
}

function select(id) {
  if (state.selected === id) return;
  state.selected = id;
  renderBoard();
  renderInspector();
}

function toggleSwitch(c) {
  c.props.closed = !c.props.closed;
  touchCircuit();
  renderInspector();
}

function deleteComponent(id) {
  state.circuit.components = state.circuit.components.filter((c) => c.id !== id);
  state.circuit.wires = state.circuit.wires.filter((w) => w.a.comp !== id && w.b.comp !== id);
  if (state.selected === id) state.selected = null;
  if (state.pending && state.pending.comp === id) state.pending = null;
  touchCircuit();
  renderInspector();
}

function deleteWire(id) {
  state.circuit.wires = state.circuit.wires.filter((w) => w.id !== id);
  touchCircuit();
}

function addWire(a, b) {
  if (a.comp === b.comp && a.term === b.term) return;
  const dup = state.circuit.wires.some((w) => (
    (w.a.comp === a.comp && w.a.term === a.term && w.b.comp === b.comp && w.b.term === b.term)
    || (w.a.comp === b.comp && w.a.term === b.term && w.b.comp === a.comp && w.b.term === a.term)
  ));
  if (dup) return;
  state.circuit.wires.push({ id: 'w' + state.nextId++, a, b });
  touchCircuit();
}

function handlePin(compId, term) {
  if (!state.pending) {
    state.pending = { comp: compId, term };
    renderBoard();
    updateStatus();
    return;
  }
  if (state.pending.comp === compId && state.pending.term === term) {
    state.pending = null;
    renderBoard();
    return;
  }
  addWire(state.pending, { comp: compId, term });
  state.pending = null;
  renderBoard();
}

function touchCircuit() {
  state.simState = emptyState();
  state.result = null;
  state.lastWarning = '';
  scheduleRender();
  renderInspectorSoon();
}

function renderInspectorSoon() {
  if (state.selected) updateInspectorMeas();
}

function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    renderBoard();
  });
}

function pushLog(msg, kind) {
  const div = document.createElement('div');
  div.className = 'entry' + (kind === 'warn' ? ' warn' : kind === 'ok' ? ' ok' : '');
  div.textContent = msg;
  logBox.prepend(div);
  while (logBox.children.length > 4) logBox.lastChild.remove();
}

// ---------------------------------------------------------------- puntatore
function svgPoint(e) {
  const r = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  return {
    x: vb.x + ((e.clientX - r.left) * vb.width) / r.width,
    y: vb.y + ((e.clientY - r.top) * vb.height) / r.height,
  };
}

window.addEventListener('resize', () => { if (!state.drag) renderBoard(); });

svg.addEventListener('pointerdown', (e) => {
  const pin = e.target.closest('[data-term]');
  const compEl = e.target.closest('[data-comp]');
  const wireEl = e.target.closest('[data-wire]');

  if (pin) {
    const compId = pin.getAttribute('data-comp');
    const term = pin.getAttribute('data-term');
    if (state.mode === 'collega') {
      handlePin(compId, term);
      return;
    }
    if (state.mode === 'elimina') return;
    select(compId);
    return;
  }

  if (wireEl) {
    if (state.mode === 'elimina') deleteWire(wireEl.getAttribute('data-wire'));
    return;
  }

  if (compEl) {
    const id = compEl.getAttribute('data-comp');
    if (state.mode === 'elimina') {
      deleteComponent(id);
      return;
    }
    select(id);
    const c = byId(id);
    const p = svgPoint(e);
    state.drag = { id, dx: c.col * GRID - p.x, dy: c.row * GRID - p.y, moved: false };
    svg.setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }

  if (state.mode === 'collega') {
    state.pending = null;
    renderBoard();
    updateStatus();
    return;
  }
  select(null);
});

svg.addEventListener('pointermove', (e) => {
  if (!state.drag) return;
  const c = byId(state.drag.id);
  if (!c) return;
  const p = svgPoint(e);
  state.drag.moved = true;
  c.col = Math.round((p.x + state.drag.dx) / 24) / 2;
  c.row = Math.round((p.y + state.drag.dy) / 24) / 2;
  c.col = Math.max(2, Math.min(18, c.col));
  c.row = Math.max(1, Math.min(11, c.row));
  scheduleRender();
});

function endDrag(e) {
  if (!state.drag) return;
  const { id, moved } = state.drag;
  state.drag = null;
  try { svg.releasePointerCapture(e.pointerId); } catch (err) { /* ignora */ }
  const c = byId(id);
  if (c && !moved && c.type === 'switch') toggleSwitch(c);
}
svg.addEventListener('pointerup', endDrag);
svg.addEventListener('pointercancel', endDrag);

// ---------------------------------------------------------------- comandi
document.querySelectorAll('.tool').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tool').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.mode = btn.getAttribute('data-mode');
    state.pending = null;
    renderBoard();
    updateStatus();
  });
});

const btnPlay = document.getElementById('btn-play');
btnPlay.addEventListener('click', () => {
  state.running = !state.running;
  if (state.running && !state.result) state.simState = emptyState();
  updatePlayButton();
  updateStatus();
});

document.getElementById('btn-restart').addEventListener('click', () => {
  state.simState = emptyState();
  state.result = null;
  state.running = true;
  state.lastWarning = '';
  updatePlayButton();
  scheduleRender();
});

document.getElementById('btn-clear').addEventListener('click', () => {
  state.circuit = { components: [], wires: [] };
  state.selected = null;
  state.pending = null;
  state.exercise = null;
  state.simState = emptyState();
  state.result = null;
  logBox.innerHTML = '';
  renderAll();
});

document.getElementById('btn-help').addEventListener('click', openHelp);
document.getElementById('btn-exercises').addEventListener('click', openExercises);
document.getElementById('modal-close').addEventListener('click', closeModal);
document.getElementById('modal').addEventListener('click', (e) => {
  if (e.target.id === 'modal') closeModal();
});

function updatePlayButton() {
  btnPlay.textContent = state.running ? 'Pausa' : 'Avvia';
  btnPlay.classList.toggle('paused', !state.running);
}

// ---------------------------------------------------------------- stato
function updateStatus() {
  const n = state.circuit.components.length;
  const w = state.circuit.wires.length;
  const t = state.result ? state.simState.time : 0;
  const hints = {
    muovi: 'Trascina i componenti. Tocca un componente per cambiarne il valore.',
    collega: state.pending ? 'Ora tocca il secondo terminale.' : 'Tocca il primo terminale da collegare.',
    elimina: 'Tocca un filo o un componente per eliminarlo.',
  };
  let html = '<span class="pill"><span class="dot' + (state.running ? '' : ' off') + '"></span>'
    + (state.running ? 'simulazione attiva' : 'in pausa') + '</span>'
    + '<span class="pill">t = ' + num(t, 1) + ' s</span>'
    + '<span class="pill">' + n + ' componenti · ' + w + ' fili</span>';
  if (state.result && state.result.warnings.length) {
    html += '<span class="pill warn">⚠ ' + state.result.warnings[0] + '</span>';
  } else {
    html += '<span class="pill">' + hints[state.mode] + '</span>';
  }
  statusBox.innerHTML = html;
}

// ---------------------------------------------------------------- simulazione
let lastStatus = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  if (state.running && state.circuit.components.length) {
    const res = simulate(state.circuit, state.simState, { dt: 1 / 60 });
    state.simState = res.state;
    state.result = res;
    for (const ev of res.events) pushLog(ev.msg, 'bad');
    if (res.warnings.length) {
      const w = res.warnings[0];
      if (w !== state.lastWarning) {
        state.lastWarning = w;
        pushLog(w, 'warn');
      }
    } else {
      state.lastWarning = '';
    }
    if (state.exercise) checkExercise();
  }
  updateLive();
  updateInspectorMeas();
  if (ts - lastStatus > 150) {
    lastStatus = ts;
    updateStatus();
  }
}

// ---------------------------------------------------------------- esercizi
function renderExerciseBar() {
  const ex = state.exercise;
  if (!ex) {
    exBar.className = 'exercise-bar hidden';
    exBar.innerHTML = '';
    return;
  }
  exBar.className = 'exercise-bar';
  exBar.innerHTML = '<div><div class="ex-title">' + ex.titolo + '</div>'
    + '<div class="ex-goal">' + ex.obiettivo + '</div></div>'
    + '<button class="btn ghost small" type="button" id="ex-hint">Suggerimento</button>'
    + '<button class="btn ghost small" type="button" id="ex-exit">Esci</button>'
    + '<div class="ex-msg" id="ex-msg">Costruisci il circuito e osserva la simulazione.</div>';
  exBar.querySelector('#ex-exit').addEventListener('click', () => {
    state.exercise = null;
    renderExerciseBar();
  });
  exBar.querySelector('#ex-hint').addEventListener('click', () => {
    const box = exBar.querySelector('#ex-msg');
    box.textContent = '💡 ' + ex.suggerimento;
  });
}

let lastCheckState = null;
function checkExercise() {
  const ex = state.exercise;
  if (!ex || !state.result) return;
  let out;
  try {
    out = ex.check({ circuit: state.circuit, result: state.result });
  } catch (e) {
    out = { ok: false, msg: 'Errore nel controllo dell\'esercizio.' };
  }
  const box = document.getElementById('ex-msg');
  if (box) {
    const done = state.completed.includes(ex.id);
    const key = out.ok + '|' + out.msg;
    if (key !== lastCheckState) {
      lastCheckState = key;
      box.textContent = out.msg;
      exBar.classList.toggle('done', !!out.ok);
      if (out.ok) {
        box.textContent = '✅ ' + out.msg;
        if (!done) {
          state.completed.push(ex.id);
          saveProgress();
          pushLog('Obiettivo raggiunto: ' + ex.titolo, 'ok');
        }
      }
    }
  }
}

function openExercises() {
  const body = document.getElementById('modal-body');
  const title = document.getElementById('modal-title');
  title.textContent = 'Esercizi guidati';
  body.innerHTML = '<p>Ogni esercizio carica un circuito di partenza. Tocca "Inizia" e risolvi l\'obiettivo.</p>';
  for (const ex of EXERCISES) {
    const card = document.createElement('div');
    card.className = 'ex-card';
    const done = state.completed.includes(ex.id);
    card.innerHTML = '<h3>' + ex.titolo + '</h3><p>' + ex.obiettivo + '</p>';
    const foot = document.createElement('div');
    foot.className = 'foot';
    if (done) {
      const badge = document.createElement('span');
      badge.className = 'badge-ok';
      badge.textContent = '✓ risolto';
      foot.appendChild(badge);
    } else {
      foot.appendChild(document.createElement('span'));
    }
    const start = document.createElement('button');
    start.type = 'button';
    start.className = 'btn accent small';
    start.textContent = done ? 'Ripeti' : 'Inizia';
    start.addEventListener('click', () => loadExercise(ex));
    foot.appendChild(start);
    card.appendChild(foot);
    body.appendChild(card);
  }
  document.getElementById('modal').classList.remove('hidden');
}

function loadExercise(ex) {
  const built = ex.build();
  state.circuit = { components: built.components, wires: built.wires };
  state.exercise = ex;
  state.simState = emptyState();
  state.result = null;
  state.selected = null;
  state.pending = null;
  state.nextId = 100;
  lastCheckState = null;
  logBox.innerHTML = '';
  closeModal();
  renderAll();
}

function openHelp() {
  const body = document.getElementById('modal-body');
  document.getElementById('modal-title').textContent = 'Aiuto';
  body.innerHTML = ''
    + '<p><strong>Come si costruisce un circuito</strong></p>'
    + '<ul>'
    + '<li>Tocca un componente nella colonna <b>Componenti</b> per aggiungerlo alla scheda.</li>'
    + '<li>Con <b>Muovi</b> trascini i componenti. Con <b>Collega</b> tocchi due terminali e li unisci con un filo.</li>'
    + '<li>Con <b>Elimina</b> togli un filo o un componente.</li>'
    + '<li>L\'interruttore si apre e si chiude con un tocco.</li>'
    + '<li>Il circuito funziona sempre: se manca un collegamento non passa corrente.</li>'
    + '</ul>'
    + '<p><strong>Cosa calcola il simulatore</strong></p>'
    + '<ul>'
    + '<li>La corrente in ogni ramo e la tensione su ogni componente (analisi nodale).</li>'
    + '<li>Il LED è un diodo: conduce solo in un verso, con una tensione di soglia tra 1,9 V e 3 V.</li>'
    + '<li>Il condensatore si carica nel tempo: R × C dà la costante di tempo.</li>'
    + '<li>Il transistore NPN è un interruttore comandato dalla corrente di base.</li>'
    + '</ul>'
    + '<p><strong>Guasti</strong></p>'
    + '<ul>'
    + '<li>LED: si brucia sopra 25 mA. Serve un resistore in serie.</li>'
    + '<li>Resistore da 1/4 W: si brucia sopra 0,25 W di potenza.</li>'
    + '<li>La batteria ha una resistenza interna di 0,35 Ω: un corto circuito dà un avviso.</li>'
    + '</ul>'
    + '<p>Quando un componente si brucia diventa un circuito aperto. Cambia i valori o premi <b>Riavvia</b>.</p>';
  document.getElementById('modal').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal').classList.add('hidden');
}

// ---------------------------------------------------------------- avvio
function renderAll() {
  renderPalette();
  renderBoard();
  renderInspector();
  renderExerciseBar();
  updatePlayButton();
  updateStatus();
  updateLive();
  updateInspectorMeas();
}

function initialCircuit() {
  return {
    components: [
      { id: 'c1', type: 'battery', col: 4, row: 4, rot: 0, props: { voltage: 9 } },
      { id: 'c2', type: 'resistor', col: 10, row: 2, rot: 0, props: { resistance: 470 } },
      { id: 'c3', type: 'led', col: 16, row: 4, rot: 0, props: { color: 'rosso' } },
      { id: 'c4', type: 'switch', col: 10, row: 7, rot: 0, props: { closed: true } },
    ],
    wires: [
      { id: 'w1', a: { comp: 'c1', term: 'pos' }, b: { comp: 'c2', term: 'a' } },
      { id: 'w2', a: { comp: 'c2', term: 'b' }, b: { comp: 'c3', term: 'a' } },
      { id: 'w3', a: { comp: 'c3', term: 'b' }, b: { comp: 'c4', term: 'b' } },
      { id: 'w4', a: { comp: 'c4', term: 'a' }, b: { comp: 'c1', term: 'neg' } },
    ],
  };
}

state.circuit = initialCircuit();
renderAll();
requestAnimationFrame(loop);
