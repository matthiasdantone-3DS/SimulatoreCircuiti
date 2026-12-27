// Esercizi guidati del simulatore.
// Ogni esercizio carica un circuito di partenza e controlla l'obiettivo ad ogni istante.

const C = (id, type, col, row, props = {}, rot = 0) => ({ id, type, col, row, rot, props });
const W = (c1, t1, c2, t2) => ({ a: { comp: c1, term: t1 }, b: { comp: c2, term: t2 } });

const n = (x, d = 1) => x.toFixed(d).replace('.', ',');

const ledSim = (circuit, result) => {
  const led = circuit.components.find((c) => c.type === 'led');
  return led && result ? result.components[led.id] : null;
};
const compOf = (circuit, type) => circuit.components.find((c) => c.type === type);

export const EXERCISES = [
  {
    id: 'e1',
    titolo: '1 · Il primo circuito',
    obiettivo: 'Accendi il LED senza bruciarlo.',
    istruzioni: [
      'I tre componenti sono sulla scheda ma non sono collegati.',
      'Scegli lo strumento "Collega" e tocca due terminali per unirli con un filo.',
      'Forma un anello chiuso: + batteria → resistore → LED → − batteria.',
    ],
    suggerimento: 'Il LED ha un verso. La corrente deve entrare dall\'anodo (terminale "A") e uscire dal catodo. Se il LED resta spento, gira il verso dei fili.',
    build: () => ({
      components: [
        C('b1', 'battery', 4, 3, { voltage: 9 }),
        C('r1', 'resistor', 10, 3, { resistance: 470 }),
        C('l1', 'led', 16, 3, { color: 'rosso' }),
      ],
      wires: [],
    }),
    check: ({ circuit, result }) => {
      const led = ledSim(circuit, result);
      if (!led) return { ok: false, msg: 'Manca il LED.' };
      if (led.burned) return { ok: false, msg: 'Il LED è bruciato: premi Riavvia e ricontrolla i collegamenti.' };
      if (led.on) return { ok: true, msg: 'LED acceso con ' + n(led.i * 1000) + ' mA. Bene!' };
      return { ok: false, msg: 'Il circuito è aperto o il LED è al contrario.' };
    },
  },
  {
    id: 'e2',
    titolo: '2 · Salva il LED',
    obiettivo: 'Il LED è collegato senza resistore e si brucia. Aggiungi un resistore in serie e accendilo.',
    istruzioni: [
      'Guarda cosa succede: il LED si brucia subito.',
      'Aggiungi un resistore e mettilo in serie al LED.',
      'Premi "Riavvia" per ripristinare il LED e verifica che resti acceso.',
    ],
    suggerimento: 'Un LED da 25 mA massimi su 9 V ha bisogno di almeno 330 Ω in serie.',
    build: () => ({
      components: [
        C('b2', 'battery', 5, 3, { voltage: 9 }),
        C('l2', 'led', 13, 3, { color: 'rosso' }),
      ],
      wires: [W('b2', 'pos', 'l2', 'a'), W('l2', 'b', 'b2', 'neg')],
    }),
    check: ({ circuit, result }) => {
      const led = ledSim(circuit, result);
      const hasR = circuit.components.some((c) => c.type === 'resistor');
      if (!hasR) return { ok: false, msg: 'Manca un resistore in serie al LED.' };
      if (!led) return { ok: false, msg: 'Manca il LED.' };
      if (led.burned) return { ok: false, msg: 'Il LED si è bruciato: premi Riavvia per riprovare.' };
      if (led.on) return { ok: true, msg: 'LED acceso e protetto dal resistore (' + n(led.i * 1000) + ' mA).' };
      return { ok: false, msg: 'Il LED non è acceso: controlla che il resistore sia davvero in serie.' };
    },
  },
  {
    id: 'e3',
    titolo: '3 · La resistenza giusta',
    obiettivo: 'Con 9 V, il LED deve condurre tra 10 mA e 20 mA.',
    istruzioni: [
      'Il resistore da 100 Ω è troppo piccolo: il LED si brucia.',
      'Seleziona il resistore e cambia il suo valore.',
      'Premi "Riavvia" e osserva la corrente del LED.',
    ],
    suggerimento: 'R = (V batteria − V LED) / I. Con 9 V e 2 V sul LED: 330 Ω danno circa 21 mA, 470 Ω circa 15 mA.',
    build: () => ({
      components: [
        C('b3', 'battery', 4, 3, { voltage: 9 }),
        C('r3', 'resistor', 10, 3, { resistance: 100 }),
        C('l3', 'led', 16, 3, { color: 'rosso' }),
      ],
      wires: [W('b3', 'pos', 'r3', 'a'), W('r3', 'b', 'l3', 'a'), W('l3', 'b', 'b3', 'neg')],
    }),
    check: ({ circuit, result }) => {
      const led = ledSim(circuit, result);
      if (!led) return { ok: false, msg: 'Manca il LED.' };
      if (led.burned) return { ok: false, msg: 'Il LED è bruciato: il resistore è troppo piccolo. Cambialo e premi Riavvia.' };
      if (!led.on) return { ok: false, msg: 'Il LED è spento: controlla il verso e i collegamenti.' };
      const mA = led.i * 1000;
      if (mA > 20) return { ok: false, msg: 'Corrente troppo alta: ' + n(mA) + ' mA. Serve un resistore più grande.' };
      if (mA < 10) return { ok: false, msg: 'Corrente troppo bassa: ' + n(mA) + ' mA. Serve un resistore più piccolo.' };
      return { ok: true, msg: 'Perfetto: ' + n(mA) + ' mA, il LED è acceso e al sicuro.' };
    },
  },
  {
    id: 'e4',
    titolo: '4 · L\'interruttore',
    obiettivo: 'Il LED si accende solo quando l\'interruttore è chiuso.',
    istruzioni: [
      'Collega batteria, resistore, interruttore e LED in un unico anello.',
      'Tocca l\'interruttore sulla scheda per aprirlo e chiuderlo.',
      'L\'obiettivo è raggiunto con l\'interruttore chiuso e il LED acceso.',
    ],
    suggerimento: 'L\'interruttore è in serie: la corrente passa solo quando la leva è abbassata (chiuso).',
    build: () => ({
      components: [
        C('b4', 'battery', 4, 3, { voltage: 9 }),
        C('r4', 'resistor', 10, 3, { resistance: 470 }),
        C('s4', 'switch', 10, 7, { closed: false }),
        C('l4', 'led', 16, 3, { color: 'verde' }),
      ],
      wires: [],
    }),
    check: ({ circuit, result }) => {
      const sw = compOf(circuit, 'switch');
      const led = ledSim(circuit, result);
      if (!sw) return { ok: false, msg: 'Manca l\'interruttore.' };
      if (!led) return { ok: false, msg: 'Manca il LED.' };
      if (led.burned) return { ok: false, msg: 'Il LED è bruciato: premi Riavvia.' };
      if (!sw.props.closed) return { ok: false, msg: 'L\'interruttore è aperto: chiudilo per far passare la corrente.' };
      if (led.on) return { ok: true, msg: 'Bene: interruttore chiuso, LED acceso. Provalo aperto e vedrai che si spegne.' };
      return { ok: false, msg: 'Con l\'interruttore chiuso il LED dovrebbe accendersi: controlla i fili.' };
    },
  },
  {
    id: 'e5',
    titolo: '5 · Carica del condensatore',
    obiettivo: 'Carica il condensatore oltre 5 V.',
    istruzioni: [
      'Collega batteria, resistore e condensatore in serie, poi chiudi il circuito.',
      'Seleziona il condensatore e guarda la sua tensione crescere.',
      'Il condensatore si carica lentamente: R × C = 1000 Ω × 470 µF ≈ 0,5 s.',
    ],
    suggerimento: 'La tensione del condensatore arriva a quella della batteria dopo circa 5 × R × C.',
    build: () => ({
      components: [
        C('b5', 'battery', 4, 3, { voltage: 9 }),
        C('r5', 'resistor', 10, 3, { resistance: 1000 }),
        C('c5', 'capacitor', 16, 3, { capacitance: 470e-6 }),
      ],
      wires: [],
    }),
    check: ({ circuit, result }) => {
      const cap = compOf(circuit, 'capacitor');
      if (!cap) return { ok: false, msg: 'Manca il condensatore.' };
      const r = result && result.components[cap.id];
      if (!r) return { ok: false, msg: 'Nessuna misura.' };
      if (r.v > 5) return { ok: true, msg: 'Condensatore carico: ' + n(r.v, 2) + ' V.' };
      return { ok: false, msg: 'Tensione del condensatore: ' + n(r.v, 2) + ' V. Attendi o controlla i fili.' };
    },
  },
  {
    id: 'e6',
    titolo: '6 · Il transistore',
    obiettivo: 'Accendi il LED con il transistore NPN in saturazione.',
    istruzioni: [
      'Collega il collettore (C) al LED, che va al positivo tramite il resistore da 220 Ω.',
      'Collega l\'emettitore (E) al negativo della batteria.',
      'Porta la base (B) al positivo con il resistore da 10 kΩ: è la corrente di comando.',
    ],
    suggerimento: 'Il transistore è un interruttore comandato dalla corrente di base: non collegare la base direttamente al positivo.',
    build: () => ({
      components: [
        C('b6', 'battery', 4, 6, { voltage: 5 }),
        C('r6', 'resistor', 10, 2, { resistance: 10000 }),
        C('r7', 'resistor', 10, 10, { resistance: 220 }),
        C('l6', 'led', 16, 2, { color: 'rosso' }),
        C('q6', 'transistor', 16, 6, { beta: 100 }),
      ],
      wires: [],
    }),
    check: ({ circuit, result }) => {
      const q = compOf(circuit, 'transistor');
      const led = ledSim(circuit, result);
      if (!q) return { ok: false, msg: 'Manca il transistore.' };
      if (!led) return { ok: false, msg: 'Manca il LED.' };
      if (led.burned) return { ok: false, msg: 'Il LED è bruciato: manca il resistore da 220 Ω?' };
      const qr = result && result.components[q.id];
      if (!led.on) {
        return { ok: false, msg: qr ? 'Transistore ' + qr.extra.mode + ': controlla la base e il collettore.' : 'Nessuna misura.' };
      }
      if (qr && qr.extra.mode === 'saturazione') {
        return { ok: true, msg: 'Transistore in saturazione con Ic = ' + n(led.i * 1000) + ' mA.' };
      }
      return { ok: false, msg: 'Il LED è acceso ma il transistore non è in saturazione.' };
    },
  },
];

export function exerciseById(id) {
  return EXERCISES.find((e) => e.id === id) || null;
}
