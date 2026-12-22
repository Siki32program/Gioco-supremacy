# Calcio Manager — documento di progetto

Gestionale di calcio in italiano, web, a uso personale e locale. Mouse e tastiera.

## Decisioni

| Tema | Scelta |
|---|---|
| Piattaforma | Web (browser su PC), nessun account, nessun server esterno |
| Tecnologia | HTML, CSS, JavaScript ES moduli, nessun framework, nessun passo di build |
| Avvio | Doppio clic su `index.html` oppure server locale (`python3 -m http.server`) |
| Salvataggi | `localStorage` con più slot + esportazione/importazione JSON |
| Club | Scelta libera all'inizio della carriera |
| Campionati | Serie A, Serie B, Serie C |
| Dati | Calendari e risultati da `openfootball/italy` (CC0). Rose: fittizie o da dataset open verificato |
| Partite | In tempo reale, minuto per minuto: il risultato cambia durante lo scorrere del tempo; si può anche saltare alla fine |
| Lingua | Italiano |
| Modalità | Giocatore singolo |

## Caratteristiche previste (versione completa)

1. **Carriera**: club scelto, obiettivi della dirigenza, fiducia del consiglio, rischio esonero, dimissioni.
2. **Campionati**: Serie A, B e C con promozioni, retrocessioni e playoff.
3. **Partite live**: minuto per minuto, eventi (gol, ammonizioni, espulsioni, sostituzioni), statistiche e pagelle. Possibilità di cambiare tattica durante la gara.
4. **Tattica**: formazioni, stili di gioco, istruzioni individuali, panchina e cambi.
5. **Mercato**: trattative a più fasi, prestiti, clausole di riacquisto e rivendita, pagamenti rateali, finestre di mercato, svincolati.
6. **Scouting**: osservatori con missioni regionali e report.
7. **Settore giovanile**: prove, reclutamento, sviluppo e promozione in prima squadra.
8. **Finanze**: budget, stipendi, sponsor, biglietteria, ricavi e costi.
9. **Stadio**: miglioramenti di tribune, copertura, box VIP e illuminazione con effetti su incassi e fattore campo.
10. **Giocatori**: allenamento, morale, rapporti nello spogliatoio, infortuni, forma.
11. **Coppe**: Coppa Italia con il calendario del club.
12. **Bacheca** dei trofei e cronologia della carriera.

## Architettura

```
calcio-manager/
  index.html
  PROGETTO.md
  css/
  js/
    engine/      logica pura (senza DOM): partite, mercato, finanze, giovanili, obiettivi
    data/        squadre, giocatori, calendari (JSON), generati o importati
    ui/          schermate, pannelli, eventi di partita
    storage/     salvataggi locali ed esportazione
  tests/         test del motore di gioco (node tests/run.js)
```

Il motore di gioco non dipende dal browser: così i calcoli possono essere testati in Node.

## Fasi di sviluppo

1. **Base**: struttura, schermata iniziale, scelta del club, salvataggio di prova.
2. **Dati**: importazione calendari `openfootball/italy`, rose fittizie o importate, classifiche.
3. **Motore partita**: simulazione minuto per minuto con valutazioni, tattica, forma e fattore campo.
4. **Rosa e tattica**: formazione, istruzioni, panchina e cambi durante la partita.
5. **Mercato e contratti**.
6. **Finanze e stadio**.
7. **Settore giovanile e scouting**.
8. **Dirigenza e obiettivi**.
9. **Coppa Italia**.
10. **Salvataggi, rifinitura e scorciatoie da tastiera**.

Ogni fase deve terminare con una versione giocabile e con i test passati.

## Dati: fonti e limiti

- **Calendari e risultati**: `openfootball/italy` (CC0). Va verificata la copertura di Serie C prima di usarla.
- **Rose e valutazioni**: non disponibili in dataset CC0 trovati finora. Si useranno rose fittizie con nomi di fantasia, sostituibili con un file importato dall'utente.
- Le mie conoscenze non includono la situazione aggiornata al 2026, quindi nessuna rosa reale viene assunta come corretta.
