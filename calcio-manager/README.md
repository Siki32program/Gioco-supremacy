# Calcio Manager

Gestionale di calcio in italiano, nel browser, per uso personale e locale. Nessun account, nessun server esterno, nessun audio.

## Avvio

- **Doppio clic su `index.html`**: il file è unico (CSS e JavaScript incorporati) e funziona anche senza server.
- Se il browser blocca l'archiviazione dei file locali, il menu lo segnala: i salvataggi valgono solo per la scheda aperta.
- Server locale, se preferito: `npm start` poi `http://localhost:8080`.

## Sviluppo

```bash
npm install            # solo esbuild, per generare index.html
npm run build          # rigenera index.html da src/shell.html, css/style.css e js/
npm test                # rigenera index.html e poi esegue i test di logica
npm i --no-save jsdom@24 && node tests/ui_smoke.mjs   # flusso dell'interfaccia (opzionale)
```

Modifica sempre i sorgenti in `js/` e `css/`, poi `npm run build`: `index.html` è un file generato.

Specifica completa: [PROGETTO.md](PROGETTO.md).

## Dati

- **Campionati e calendari**: `js/data/leagues.js`, generato dai file Football.TXT di openfootball (CC0). Stagione 2026-27, 13 campionati, 3.974 partite. Per rigenerarlo scarica gli archivi (`https://codeload.github.com/openfootball/<repo>/zip/refs/heads/master`) per `italy`, `england`, `espana`, `deutschland` ed `europe`, estraili in una cartella e lancia `node tools/build-data.mjs --src /percorso/cartella`.
- **Reputazioni**: `js/data/reputations.js`, generato da `node tools/build-reputations.mjs --src /percorso/cartella` dalla classifica 2025-26 (punti per partita, convertiti in 35-85). Le squadre senza dato usano un valore di base (44) e sono indicate come "stima". Le correzioni a mano vanno in `js/data/reputation-overrides.js`.
- **Avviso sulla fonte**: openfootball ha una segnalazione aperta sulla provenienza dei dati Premier 2025/26, [openfootball/help#81](https://github.com/openfootball/help/issues/81). Il gioco la riporta nei campionati inglesi.

## Limiti noti

- **Serie C**: non inclusa. Il repository openfootball `italy` non ha file della Serie C per la stagione in corso.
- **Playoff e playout**: Scozia, Svizzera, Grecia e Repubblica Ceca non hanno le fasi finali nei dati: la stagione finisce con la regular season, e il gioco lo segnala.
- **Partite rinviate**: si giocano nella prima giornata utile, senza risultato reale, e il campionato le segnala.
- **Coppe europee e Coppa Italia**: non ancora nel gioco.
- **Rose**: generate con nomi di fantasia, anche per i club stranieri reali.
- **Cambi manuali**: non ancora disponibili: i cambi sono automatici.
- **Stile degli avversari**: il report mostra sempre il modulo di base 1-4-4-2 e lo stile equilibrato.

## Stato

- **Fase 1**: menu, scelta del club, nome dell'allenatore, salvataggio automatico, slot manuali, esportazione e importazione JSON.
- **Fase 2**: 13 campionati con calendari e risultati reali, classifiche calcolate dai risultati, rose generate.
- **Fase 3**: partita minuto per minuto con un tick per ogni minuto (ritmo lento, normale, veloce, o salto alla fine), statistiche live, pagelle, marcatori, formazioni, stagione simulata per le partite senza risultato, cronologia completa dei risultati del club.
- **Passo 4** (rosa e tattica):
  - formazione 1-4-4-2 scelta dall'utente: 11 titolari, fino a 7 riserve, avvisi per ruoli scoperti (un fuori ruolo vale l'80% della sua valutazione);
  - stili di gioco Equilibrato, Offensivo, Difensivo, con effetti misurabili su tiri, possesso e occasioni concesse, e un costo difensivo per lo stile offensivo;
  - report avversario prima della partita: forza dei reparti (la tua e la sua), forma delle ultime cinque, giocatori chiave;
  - cambi durante la partita automatici, come prima. I cambi manuali sono rimandati.
- **Passo 5** (staff e bilancio), in corso:
  - 13 ruoli in tre aree (tecnica, medica, gestionale), assumibili senza limite fisso, con stipendio e contratto di 1-3 anni; firma pari al 50% del primo stipendio, penale di licenziamento pari al 50% dello stipendio per anno residuo;
  - crepe: fino a 3 addetti per area collaborano (+1% ciascuno); oltre, ogni addetto in più fa perdere il 2% (minimo -10%). L'area tecnica agisce su attacco, centrocampo e difesa; la medica sulla difesa; la gestionale sull'incasso;
  - bilancio: cassa, budget annuo (100 mila € per punto di reputazione), incasso e stipendi per giornata;
  - idee dello staff da accettare o rifiutare, con soglie: forza 58, cassa sopra il 10%, almeno 2 vittorie nelle ultime 5; al massimo 2 per stagione; scadono dopo 3 giornate;
  - forza della squadra come numero visibile (media delle valutazioni dei titolari).
  - limiti: il passaggio di stagione non esiste ancora, quindi i contratti non scadono né si rinnovano automaticamente; le coppe non sono ancora giocate; la Serie C è esclusa.
- **Stabilizzazione 3.1** (dal playtest):
  - avvio con file singolo, senza server;
  - reputazioni derivate dalla classifica 2025-26, nessun valore casuale per hash;
  - possesso in percentuale che somma a 100;
  - pagelle e statistiche durante e dopo la partita;
  - espulsi, infortunati e cambi coerenti: chi esce o è espulso non gioca più, il secondo giallo espelle, le forze si ricalcolano;
  - casa e trasferta corrette, date e giornate in italiano, nessun `[object PointerEvent]`;
  - salvataggi con metadati (allenatore, club, stagione, giornata, data), conferma prima di sovrascrivere, caricare o importare, eliminazione degli slot, backup dell'ultimo stato valido;
  - import che rifiuta file troncati o con valori fuori scala, senza toccare il salvataggio automatico.
