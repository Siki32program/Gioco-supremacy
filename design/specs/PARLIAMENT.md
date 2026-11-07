# Prima rappresentanza parlamentare sintetica

## Obiettivo e perimetro

Primo Parlamento con **partiti e seggi espliciti**, come approvato dopo il ciclo sovrano del premier. Il numero e i nomi dei partiti della fixture sono contenuto sintetico di prova, non una scelta costituzionale imposta al gioco.

L'incremento mostra la rappresentanza effettiva e conteggi verificabili, ma **non implementa** elezioni, legge elettorale, legislatura/scadenze, trasferimenti di seggi, accordi di coalizione, disciplina di partito, affiliazione dei candidati, fiducia o sfiducia. Nessuna ideologia, preferenza di voto o posizione sul governo è ricavata dal nome di un partito.

Restano confermate la nomina senza fiducia preventiva e la revoca sovrana libera/gratuita del premier. La sfiducia è rimandata al relativo sistema parlamentare, non vietata e non introdotta automaticamente dalla distribuzione dei seggi. Guerra, trattati, nomine e riforme restano competenze sovrane senza autorizzazione parlamentare.

## Versioni e avvio

- Scenario **v19**, fixture corrente `data/scenarios/diagnostic-parliament.json`.
- Stato e slot browser **v24**, motore `parliament-1`, envelope save v1 invariato.
- CLI del pannello usa la nuova fixture; il costruttore programmatico `DiagnosticServer` e il default della demo headless conservano i precedenti default tecnici.

```bash
python -m web.server --port 8000
python tools/validate_scenario.py data/scenarios/diagnostic-parliament.json
python -m engine.demo --scenario data/scenarios/diagnostic-parliament.json --days 3650 --seed 42
python -m unittest tests.test_parliament tests.test_parliament_web -v
```

I JSON precedenti restano intatti. Il motore supporta scenari v2–v19, senza inventare camere o partiti negli scenari che non li configurano. Gli stati precedenti a v24 sono rifiutati esplicitamente, senza migrazione silenziosa. La compatibilità degli scenari non è una migrazione dei payload salvati.

## Dati di scenario

`parliaments` è un dizionario paese → camera dichiarata:

```json
{
  "ALBA": {
    "title": "Assemblea nazionale di Alba",
    "total_seats": 100,
    "parties": {
      "PATTO_CIVICO": {"name": "Patto Civico", "initial_seats": 45},
      "LEGA_SOCIALE": {"name": "Lega Sociale", "initial_seats": 35},
      "UNIONE_TERRITORIALE": {"name": "Unione Territoriale", "initial_seats": 20}
    }
  }
}
```

Ogni camera appartiene a un paese esistente, ha titolo non vuoto, un totale positivo e almeno un partito dichiarato. Gli ID dei partiti sono locali alla camera; i nomi devono essere non vuoti e distinti nella camera anche ignorando maiuscole e spazi esterni. Ogni partito dichiara un numero intero non negativo di seggi, incluso zero. La somma deve essere **esattamente** il totale: nessun seggio residuo, recupero, arrotondamento o assegnazione implicita.

Non è imposto il modello a tre partiti: sono testate anche configurazioni a uno e cinque partiti, con nomi diversi e camere pari/dispari, e il caso limite di un solo seggio. Il limite tecnico dei conteggi nel contratto JSON è 1.000.000 di seggi: non è una regola politica o un valore del mondo reale. Booleani e float, anche integralmente equivalenti, non sono conteggi validi.

La fixture v19 clona v18 conservando economia, programmi personali, roster, ministeri, capienze, fondi, incarichi iniziali e governi di riferimento. Aggiunge soltanto questa camera sintetica per Alba, oltre all'identità/versione della fixture. Bruma **non ha dati parlamentari configurati**, non viene dichiarata priva di parlamento.

Quando si seleziona Bruma come paese giocato, la camera di Alba resta una rappresentanza estera di scenario e Alba conserva il proprio regime di riferimento. Configurare una camera per un paese non lo trasforma in monarchia e non attribuisce al giocatore il potere di modificarne i seggi. Camere di altri paesi possono essere aggiunte esplicitamente dai dati senza introdurre nuovi regimi.

## Stato e invarianti

`state.parliament = {"seats": {country_id: {party_id: count}}}` è inizializzato con i conteggi dichiarati. Per gli scenari precedenti o senza camere, `seats` è vuoto.

In questo primo incremento la rappresentanza è **sola lettura**: la validazione richiede esattamente i paesi, partiti e conteggi di scenario. Un trasferimento fra partiti è rifiutato anche se conserva la somma totale: mancano ancora la procedura di elezione/cambio gruppo e la relativa autorizzazione istituzionale. Non è una regola secondo cui il Parlamento sarebbe immutabile nel gioco completo.

Gli avanzamenti giornalieri/realtime non modificano i seggi, non organizzano elezioni, non generano voti o scadenze. La rappresentanza non modifica risorse, produzione, prezzi, entrate, spese, carichi, politiche ministeriali, calendari o RNG. Nomina, sostituzione, revoca del premier e nomine ministeriali non modificano seggi o partiti. Il costo economico/politico delle altre azioni resta quello dei rispettivi contratti; nessun bonus di governo o di maggioranza viene inventato.

## Report e significato dei numeri

`engine.parliament.parliament_report(state)` è puro e restituisce copie indipendenti, con giorno/data e camere configurate. Per camera:

- titolo, numero totale e `over_half_seats = total_seats // 2 + 1`;
- partiti con nome, seggi, `missing_to_over_half` e flag `over_half`.

Sono **conteggi aritmetici**, non un quorum, una soglia di fiducia, una soglia di approvazione legislativa o un vincolo per nominare il premier. Non si presume che il partito più grande sostenga il governo, che i ministri ne facciano parte, o che partiti sommabili abbiano formato una coalizione.

Nella fixture: soglia aritmetica 51; Patto Civico 45 (mancano 6), Lega Sociale 35 (16), Unione Territoriale 20 (31). Nessun partito supera metà: il sovrano può comunque nominare, sostituire e revocare gratuitamente il premier. Con 50 su 100 il flag è falso; con 51 su 101 è vero, senza alcun effetto istituzionale automatico.

## HTTP e interfaccia

`GET /api/parliament` restituisce `{state, parliament}` sotto lock della sessione, senza simulare giornate o applicare cambi. Le sessioni restano isolate. Non esistono nuovi POST di modifica seggi, voto, elezione, coalizione o fiducia; richieste non riconosciute non cambiano lo stato. Importazioni restano limitate alla fixture servita e rifiutano alterazioni del payload/conteggi.

Il pannello mostra le camere configurate e distingue il paese giocato dal riferimento estero. Le righe ordinano i partiti per seggi decrescenti, poi ID per parità; l'ordine visivo non attribuisce priorità politica o economica. Tabella accessibile con nomi, seggi e mancanti per superare metà, stato numerico e spiegazione dei limiti. Nessun obbligo di coalizione o messaggio di sfiducia è dedotto dall'assenza di un partito oltre metà.

Aggiornare la rappresentanza non altera una bozza valida di nomina del premier: se lo stato è invariato la verifica resta valida. Cambi di stato reali mantengono le protezioni esistenti. Testi inseriti come testo DOM, non HTML; nessuna posizione politica o colore programmatico implicito.

Checkpoint/export/ripristino preservano seggi e ciclo del governo; reset ricrea i dati iniziali. Slot manuale v24, senza autosalvataggio, migrazioni o nuove opzioni di salvataggio imposte.

## Verifiche e seguito

13 test engine e 4 HTTP aggiunti ai 536 precedenti: conservazione economica, regimi esteri, cardinalità configurabile, zero seggi/camera minima, pari/dispari, nomine gratuite senza maggioranza, tipi/referenze/somme/nomi e payload alterati, lettura pura e copie indipendenti, costanza giornaliera/realtime, checkpoint/ripresa3650 e sessioni isolate.

Browser Chromium a 390/1440: seggi45/35/20, conteggio51 e mancanti, aggiornamento puro e bozza di nomina preservata, ciclo gratuito del premier senza maggioranza, seggi/conti invariati, slot24/ripristino, giorno aggiornato e nessun errore JS/overflow. Fixture in CI con validazione e demo3650.

Passo consigliato successivo: **definire e implementare sostegno politico e accordi di coalizione espliciti**, distinguendo chi li propone e quali partiti aderiscono dalla facoltà sovrana di nomina. Procedure e conseguenze della sfiducia e durata restano da concordare: nessun voto automatico deriva da questo incremento.

## Aggiornamento: primi accordi espliciti

Il [contratto degli accordi](COALITIONS.md) introduce scenario20/stato e slot25: il sovrano propone, i partiti rispondono secondo condizioni esplicite concordate dall’utente. Il sostegno non è dedotto dai seggi e non applica politiche o vincoli alle nomine/revoca gratuite. Le precedenti versioni indicate descrivono il relativo incremento. La sfiducia e l’attuazione delle promesse restano fuori dal perimetro.
