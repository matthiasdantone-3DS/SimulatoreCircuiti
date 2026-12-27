// ============================================================================
// Simulatore di circuiti — stato condiviso, costanti e utilità
// ============================================================================
import { emptyState } from './sim/solver.js';

export const SVGNS = 'http://www.w3.org/2000/svg';
export const GRID = 48;
export const BW = 960;
export const BH = 600;

export const TYPES = {
  battery: { nome: 'Batteria', tipo: 'Generatore', defaults: { voltage: 9 } },
  resistor: { nome: 'Resistore', tipo: 'Componente passivo', defaults: { resistance: 470 } },
  led: { nome: 'LED', tipo: 'Diodo emettitore', defaults: { color: 'rosso' } },
  switch: { nome: 'Interruttore', tipo: 'Contatto', defaults: { closed: false } },
  capacitor: { nome: 'Condensatore', tipo: 'Componente reattivo', defaults: { capacitance: 470e-6 } },
  transistor: { nome: 'Transistore NPN', tipo: 'Semiconduttore', defaults: { beta: 100 } },
};

export const ICONS = {
  battery: '<svg viewBox="0 0 64 32"><path d="M8 16h16M40 16h16"/><path d="M24 6v20M32 11v10"/></svg>',
  resistor: '<svg viewBox="0 0 64 32"><path d="M6 16h10l5-8 8 16 8-16 5 8h16"/></svg>',
  led: '<svg viewBox="0 0 64 32"><path d="M6 16h16M40 16h18"/><path d="M22 16h18M22 6v20l18-10z" class="solid"/><path d="M28 8l6-6M34 8l6-6"/></svg>',
  switch: '<svg viewBox="0 0 64 32"><path d="M6 16h14M44 16h14"/><circle cx="24" cy="16" r="3" class="solid"/><circle cx="40" cy="16" r="3" class="solid"/><path d="M24 16l14-9"/></svg>',
  capacitor: '<svg viewBox="0 0 64 32"><path d="M6 16h22M36 16h22"/><path d="M28 6v20M36 6v20"/></svg>',
  transistor: '<svg viewBox="0 0 64 32"><circle cx="34" cy="16" r="11"/><path d="M6 16h18M22 9v14M22 13l12-6M22 19l12 6"/></svg>',
};

// ---------------------------------------------------------------- stato
export const state = {
  circuit: { components: [], wires: [] },
  simState: emptyState(),
  result: null,
  running: true,
  mode: 'muovi',
  selected: null,
  pending: null,
  nextId: 100,
  exercise: null,
  completed: [],
  drag: null,
  lastWarning: '',
  lastWarningAt: 0,
};

export const STORE_KEY = 'simulatore-circuiti-progresso-v1';
try {
  const raw = localStorage.getItem(STORE_KEY);
  if (raw) state.completed = JSON.parse(raw);
} catch (e) { /* nessun salvataggio disponibile */ }

export function saveProgress() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state.completed)); } catch (e) { /* ignora */ }
}

export const svg = document.getElementById('board');
export const paletteList = document.getElementById('palette-list');
export const inspectorBox = document.getElementById('inspector');
export const statusBox = document.getElementById('status');
export const logBox = document.getElementById('log');
export const exBar = document.getElementById('exercise-bar');

// ---------------------------------------------------------------- utilità
export const byId = (id) => state.circuit.components.find((c) => c.id === id);
export const num = (v, d = 1) => v.toFixed(d).replace('.', ',');
export const fmtV = (v) => num(Math.abs(v) < 10 ? v : v, Math.abs(v) < 10 ? 2 : 1) + ' V';
export function fmtI(i) {
  const a = Math.abs(i);
  if (a < 1e-6) return '0 mA';
  if (a < 1e-3) return num(a * 1e6, 0) + ' µA';
  if (a < 1) return num(a * 1000, a * 1000 < 10 ? 2 : 1) + ' mA';
  return num(a, 2) + ' A';
}
export function fmtOhm(r) {
  if (r >= 1000) {
    const k = r / 1000;
    return num(k, Number.isInteger(k) ? 0 : 1) + ' kΩ';
  }
  return num(r, 0) + ' Ω';
}
export function fmtFarad(c) {
  const uf = c * 1e6;
  return num(uf, uf < 10 ? 1 : 0) + ' µF';
}

export function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}
export function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}
