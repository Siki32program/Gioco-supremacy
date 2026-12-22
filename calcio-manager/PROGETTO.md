# Calcio Manager — documento di progetto (specifica finale, v2)

Gestionale di calcio in italiano, web, a uso personale e locale. Mouse e tastiera.

## Decisioni

| Tema | Scelta |
|---|---|
| Piattaforma | Web su PC, nessun account, nessun server esterno, nessuna vendita |
| Tecnologia | HTML, CSS, JavaScript ES moduli, nessun framework, nessun passo di build |
| Avvio | Doppio clic su `index.html`, oppure server locale |
| Lingua | Italiano |
| Stile | Moderno e animato |
| Profondità | Alta, con voci di bilancio dettagliate |
| Priorità | Equilibrio tra campo, mercato, economia e staff |
| Durata | Carriera lunga, senza fine programmata |
| Difficoltà base | Normale |
| Partite | Solo testo, minuto per minuto, con risultato in tempo reale. Possibile saltare alla fine |
| Notizie | Essenziali |
| Salvataggi | Automatico frequente, più manuale con slot, esportazione JSON |
| Audio | Nessuno |
| Inizio carriera | Stagione in corso |
| Campionati italiani | Serie A, Serie B, Serie C |
| Campionati esteri | Tutti quelli disponibili nei dataset `openfootball` (calendari e risultati) |
| Coppe | Coppa Italia e competizioni europee |
| Club | Scelta libera all'inizio della carriera |
| Rose | Generate dal gioco con nomi di fantasia, anche per i club stranieri reali |
| Forza della squadra | Punteggio numerico visibile |

## Staff

Staff completo, con ruoli che migliorano i rispettivi ambiti.

**Ruoli previsti**: direttore finanziario, preparatore atletico, allenatore in seconda, responsabile dello scouting, medico sociale, direttore sportivo, responsabile del settore giovanile, addetto stampa, osservatori, fisioterapista, nutrizionista, psicologo sportivo, responsabile dello stadio.

- **Costo**: ogni membro ha uno stipendio e un contratto, come un giocatore.
- **Limiti**: nessun limite fisso. Più addetti migliorano i risultati in ciascun ambito, ma un numero eccessivo crea attriti nello staff ("crepe" nel gruppo) che riducono l'efficacia.
- **Idee geniali**: lo staff può proporre idee che portano vantaggi forti. Sono proposte da accettare o rifiutare. Compaiono solo se la squadra ha almeno un certo punteggio di forza e se si verificano condizioni precise (ad esempio risultati, bilancio, morale o infortuni).

## Caratteristiche della versione finale

1. **Carriera**: scelta del club, obiettivi della dirigenza, fiducia del consiglio, esonero, dimissioni.
2. **Campionati**: Serie A, B, C, più campionati esteri disponibili, con promozioni, retrocessioni e playoff.
3. **Coppe**: Coppa Italia e competizioni europee, con qualificazioni dai risultati di campionato.
4. **Partite**: simulazione minuto per minuto in testo, con eventi, statistiche e pagelle. Cambi di tattica durante la gara.
5. **Tattica**: formazioni, stili di gioco, istruzioni individuali, panchina, cambi.
6. **Mercato**: trattative a più fasi, prestiti, clausole, pagamenti rateali, finestre di mercato, svincolati.
7. **Scouting**: osservatori con missioni regionali e report.
8. **Settore giovanile**: prove, reclutamento, sviluppo e promozione in prima squadra.
9. **Giocatori**: allenamento, morale, forma, infortuni, rapporti nello spogliatoio.
10. **Staff**: assunzione, stipendi, contratti, efficacia per ambito, crepe da eccesso, idee geniali come proposte.
11. **Forza della squadra**: punteggio numerico visibile, che influisce su proposte dello staff e sul gioco.
12. **Finanze**: budget, stipendi, sponsor, biglietteria, ricavi e costi dettagliati.
13. **Stadio**: tribune, copertura, box VIP, illuminazione, con effetti su incassi e fattore campo.
14. **Notizie essenziali**.
15. **Salvataggi**: automatico frequente, slot manuali, esportazione e importazione JSON.
16. **Bacheca** dei trofei e cronologia della carriera.

## Architettura

```
calcio-manager/
  index.html
  PROGETTO.md
  css/
  js/
    engine/      logica pura: partite, mercato, finanze, giovanili, staff, obiettivi, coppe, forza
    data/        club, giocatori, calendari (JSON), generati o importati
    ui/          schermate, pannelli, cronaca di partita
    storage/     salvataggi locali ed esportazione
  tests/         test del motore (node tests/run.js)
```

Il motore non dipende dal browser, quindi i calcoli si testano in Node.

## Fasi di sviluppo

1. **Base**: struttura, schermata iniziale, scelta del club, salvataggio di prova.
2. **Dati**: calendari `openfootball` (italiani ed esteri), club reali, rose generate, classifiche.
3. **Motore partita**: minuto per minuto, con valutazioni, tattica, forma, fattore campo.
4. **Rosa e tattica**: formazione, istruzioni, panchina e cambi.
5. **Mercato e contratti**.
6. **Finanze e stadio**.
7. **Settore giovanile e scouting**.
8. **Staff**: ruoli, assunzioni, efficacia, crepe, idee geniali.
9. **Forza della squadra e dirigenza**: punteggio, obiettivi, fiducia del consiglio.
10. **Coppe**: Coppa Italia e competizioni europee.
11. **Notizie, salvataggi automatici, rifinitura, scorciatoie da tastiera**.

Ogni fase termina con una versione giocabile e con i test passati.

## Dati: fonti e limiti

- **Calendari e risultati**: `openfootball` (CC0) per Italia, Inghilterra, Spagna, Germania e Francia. Per uso personale è accettato, con una segnalazione aperta sulla provenienza dei dati della Premier 2025/26 (openfootball/help#81).
- **Rose**: generate dal gioco, con nomi di fantasia, anche per i club reali. Non ho trovato rose reali in dataset aperti e con licenza chiara. Le mie informazioni non sono aggiornate al 2026.
- **Coppe europee**: le squadre straniere saranno reali solo come nomi, con rose generate.


## Stato di avanzamento

- **Fase 1** (completata): menu, scelta del club, salvataggi, test.
- **Fase 2** (completata): dati e classifiche.
  - 13 campionati con calendari e risultati reali, stagione 2026-27, da openfootball (CC0): Italia (Serie A), Inghilterra (Premier, Championship), Spagna, Germania, Francia, Paesi Bassi, Portogallo, Turchia, Scozia, Svizzera, Grecia, Repubblica Ceca.
  - Classifiche calcolate dai risultati del file; le partite rinviate non contano.
  - Rose generate con nomi di fantasia e seme della carriera.
  - Limiti: Serie B e Serie C per la stagione 2026-27 non sono ancora nel repo openfootball (la B è disponibile solo per 2025-26). Le classifiche dei campionati con fasi (Scozia, Svizzera, Grecia, Repubblica Ceca) sono calcolate su tutte le partite del file, senza i playoff ufficiali.
  - I risultati seguono lo stato della fonte: al momento del collegamento le partite della Serie A dopo circa la quinta giornata risultano senza punteggio.

- **Fase 3** (completata): motore partita e stagione.
  - Partita simulata minuto per minuto (`js/engine/match.js`): cronaca con gol, parate, pali, tiri, ammonizioni, espulsioni, infortuni, cambi, recuperi, statistiche e pagelle. Deterministica dal seme della carriera.
  - Stagione: le partite senza risultato nella fonte vengono simulate; quelle reali restano invariate (`js/engine/season.js`).
  - Vista in tempo reale (`js/ui/matchView.js`): avvio, pausa, tre velocità, salta alla fine, uscita con salvataggio del risultato.
  - Cruscotto con prossima partita, classifica aggiornata, ultimi risultati e rosa.
  - Salvataggio versione 3 (risultati e cronologia).
  - Test: 45 controlli di logica (`npm test`) e 6 di interfaccia (`tests/ui_smoke.mjs`, richiede jsdom).
  - Limiti: le sostituzioni e la tattica durante la gara arrivano nella fase 4 (per ora la squadra gioca con la formazione di default). Simulate solo le partite del campionato del club; le altre leghe non sono ancora simulate.
