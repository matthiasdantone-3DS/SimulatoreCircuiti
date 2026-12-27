# Simulatore di circuiti

Simulatore di circuiti elettronici nel browser, in italiano, per il corso di elettronica
dell'Istituto Tecnico Buonarroti di Trento.

Colleghi i componenti, vedi il circuito funzionare e scopri cosa succede se sbagli.
Funziona su telefono e su computer. Non serve installare nulla: è un sito statico.

**Sito online:** https://matthiasdantone-3ds.github.io/SimulatoreCircuiti/

## Cosa si può fare

- Aggiungere componenti alla scheda: batteria, resistore, LED, interruttore, condensatore, transistore NPN.
- Spostarli, ruotarli, cambiarne il valore e collegarli con fili.
- Vedere in tempo reale la corrente in ogni componente, la tensione e la potenza.
- Bruciare i componenti se si esagera: il LED oltre 25 mA, il resistore oltre 0,25 W.
- Risolvere 6 esercizi guidati con controllo automatico dell'obiettivo.

## Come funziona la simulazione

Il motore (`js/sim/solver.js`) usa l'analisi nodale modificata (MNA):

- resistori, interruttori e batterie formano il sistema lineare;
- LED e transistore sono non lineari e si risolvono con Newton-Raphson (limite di passo e gmin);
- il condensatore usa il modello a tempo discreto (Eulero all'indietro), con passo di 1/60 s;
- ogni rete scollegata viene risolta a parte, con la propria massa.

Modelli:

| Componente | Modello |
|---|---|
| Batteria | generatore ideale con resistenza interna di 0,35 Ω |
| Resistore | legge di Ohm, potenza massima 0,25 W |
| LED | diodo esponenziale (n = 2) con resistenza serie di 5 Ω, soglia secondo il colore |
| Interruttore | 1 mΩ chiuso, 1 GΩ aperto |
| Condensatore | C·dV/dt con Eulero all'indietro |
| Transistore NPN | Ebers-Moll semplificato con hFE regolabile |

## Struttura

```
index.html          pagina unica
styles.css          stile e adattamento a telefono e computer
js/shared.js        stato, costanti e utilità comuni
js/board.js         disegno della scheda SVG e valori in tempo reale
js/app.js           comandi, pannello proprietà, esercizi, finestre modali
js/exercises.js     esercizi guidati e relativi controlli
js/sim/solver.js    motore di simulazione
tests/solver.test.mjs  test del motore (Node, nessuna dipendenza)
```

## Test

```
node tests/solver.test.mjs
```

I test controllano partitore di tensione, parallelo, LED acceso e LED bruciato,
resistore sovraccarico, corto circuito, interruttore, carica del condensatore,
transistore in saturazione e interdizione, circuiti separati.

## Sicurezza

- Nessun account e nessuna password: non c'è niente da proteggere sul server.
- Il progresso degli esercizi resta solo nel browser (`localStorage`).
- Nessuna chiave, nessun token e nessuna chiamata di rete: l'app è tutta lato client.
- Nessun dato personale raccolto.
