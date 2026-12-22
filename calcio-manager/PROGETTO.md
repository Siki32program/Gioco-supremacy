# Calcio Manager — documento di progetto (specifica finale)

Gestionale di calcio in italiano, web, a uso personale e locale. Mouse e tastiera.

## Decisioni

| Tema | Scelta |
|---|---|
| Piattaforma | Web su PC, nessun account, nessun server esterno, nessuna vendita |
| Tecnologia | HTML, CSS, JavaScript ES moduli, nessun framework, nessun passo di build |
| Avvio | Doppio clic su `index.html`, oppure server locale |
| Lingua | Italiano |
| Stile | Moderno e animato (transizioni, animazioni, grafica curata) |
| Profondità | Alta, con voci di bilancio dettagliate |
| Priorità | Equilibrio tra campo, mercato ed economia |
| Durata | Carriera lunga, senza fine programmata |
| Difficoltà base | Normale (ritmo equilibrato, risultati credibili) |
| Partite | Solo testo, minuto per minuto, con risultato in tempo reale. Possibile saltare alla fine |
| Notizie | Essenziali (notizie della stampa e poche reazioni dei tifosi) |
| Salvataggi | Automatico frequente, più manuale con slot |
| Audio | Nessuno |
| Inizio carriera | Stagione in corso, con rose e bilanci di partenza |
| Campionati | Serie A, Serie B, Serie C |
| Coppe | Coppa Italia e competizioni europee |
| Club | Scelta libera all'inizio della carriera |
| Rose | Generate dal gioco con nomi di fantasia |
| Dati di calendario | `openfootball/italy` (CC0) per Serie A e B; Serie C da verificare |

## Caratteristiche della versione finale

1. **Carriera**: scelta del club, obiettivi della dirigenza, fiducia del consiglio, rischio di esonero, dimissioni.
2. **Campionati**: Serie A, B e C con promozioni, retrocessioni e playoff.
3. **Coppe**: Coppa Italia e competizioni europee, con qualificazioni derivate dai risultati del campionato.
4. **Partite**: simulazione minuto per minuto in testo, con eventi (gol, cartellini, sostituzioni, infortuni), statistiche e pagelle. È possibile cambiare tattica durante la gara o saltare alla fine.
5. **Tattica**: formazioni, stili di gioco, istruzioni individuali, panchina, cambi.
6. **Mercato**: trattative a più fasi, prestiti, clausole di riacquisto e di rivendita, pagamenti rateali, finestre di mercato, svincolati.
7. **Scouting**: osservatori con missioni regionali e report.
8. **Settore giovanile**: prove, reclutamento, sviluppo e promozione in prima squadra.
9. **Giocatori**: allenamento, morale, forma, infortuni, rapporti nello spogliatoio.
10. **Finanze**: budget, stipendi, sponsor, biglietteria, ricavi e costi dettagliati.
11. **Stadio**: miglioramenti di tribune, copertura, box VIP e illuminazione, con effetti su incassi e fattore campo.
12. **Notizie essenziali**: poche notizie della stampa e reazioni dei tifosi.
13. **Salvataggi**: automatico frequente, più slot manuali, esportazione e importazione in JSON.
14. **Bacheca** dei trofei e cronologia della carriera.

## Architettura

```
calcio-manager/
  index.html
  PROGETTO.md
  css/
  js/
    engine/      logica pura (senza DOM): partite, mercato, finanze, giovanili, obiettivi, coppe
    data/        squadre, giocatori, calendari (JSON), generati o importati
    ui/          schermate, pannelli, cronaca di partita
    storage/     salvataggi locali ed esportazione
  tests/         test del motore di gioco (node tests/run.js)
```

Il motore di gioco non dipende dal browser, così i calcoli possono essere testati in Node.

## Fasi di sviluppo

1. **Base**: struttura, schermata iniziale, scelta del club, salvataggio di prova.
2. **Dati**: calendari `openfootball/italy`, rose generate, classifiche.
3. **Motore partita**: simulazione minuto per minuto con valutazioni, tattica, forma e fattore campo.
4. **Rosa e tattica**: formazione, istruzioni, panchina e cambi durante la partita.
5. **Mercato e contratti**.
6. **Finanze e stadio**.
7. **Settore giovanile e scouting**.
8. **Dirigenza e obiettivi**.
9. **Coppa Italia e competizioni europee**.
10. **Notizie, salvataggi automatici, rifinitura e scorciatoie da tastiera**.

Ogni fase termina con una versione giocabile e con i test passati.

## Dati: fonti e limiti

- **Calendari e risultati**: `openfootball/italy` (CC0). Copre Serie A e B. La Serie C va verificata.
- **Rose**: generate dal gioco con nomi di fantasia. Non assumo come corrette rose reali, perché le mie informazioni non sono aggiornate al 2026.
- **Coppe europee**: richiedono squadre estere. Nella versione iniziale saranno generate come fittizie, salvo diverso accordo.
