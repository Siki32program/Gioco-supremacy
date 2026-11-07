# Approvvigionamento primario finito — incremento 1

> Riferimento dell’incremento supply-1. Il motore corrente usa stato v6 e pianificazione unificata per priorità, che sostituisce la precedenza fissa dell’estrazione: vedere [PRODUCTION_DIRECTIVES.md](PRODUCTION_DIRECTIVES.md). La contabilità dei giacimenti qui descritta resta in uso.

7 novembre 2026. Scenario v3, stato v5, motore `supply-1`. Implementato in `engine/supply.py` e nel pianificatore giornaliero di `engine/production.py`.

## Obiettivo e limiti di design

Introdurre risorse primarie senza crearle gratuitamente dal nulla. Ogni estrazione trasferisce una quantità fisica da una riserva naturale finita al magazzino provinciale, consuma input ed occupa infrastrutture.

È un modello meccanico di laboratorio: non include salari, costi monetari, lavoro, concessioni, prezzi, impatto ambientale, esplorazione, agricoltura rinnovabile o generazione elettrica. Non equivale ancora a un'economia completa o a una scelta definitiva del catalogo mondiale.

## Contratto scenario v3

`data/schema/scenario-v3.schema.json` estende v2 con `primary_sources` obbligatorio, anche vuoto. Una fonte specifica:

- ID, nome e provincia;
- risorsa prodotta e riserva iniziale nella sua unità fisica;
- output per lotto e capacità nominale in lotti/giorno;
- uno o più input positivi per lotto;
- uno o più tipi di infrastruttura richiesti;
- provenienza e qualità dei dati.

Quantità esatte fino a sei decimali. Riserva/capacità possono essere zero; output e input devono essere positivi. Gli ID, i riferimenti, gli input duplicati, le quantità, la provenienza e le infrastrutture sono validati. Per una fonte attiva devono esistere infrastrutture provinciali attive con unità `lotti/giorno`. Capacità e riserve frazionarie non autorizzano lotti incompleti.

Il validatore continua a supportare scenari v1/v2. Il motore accetta esplicitamente v2 e v3: uno scenario v2 non definisce fonti primarie e crea un ledger `supply` vuoto, senza inventare giacimenti o modificarne i dati. Gli scenari v1 restano validabili ma non avviabili dal motore corrente.

## Fixture corrente

`data/scenarios/synthetic-v3.json` conserva la base di v2 in un nuovo file e aggiunge:

- risorsa `IRON_ORE`, minerale di ferro in tonnellate;
- impianto `MINE`, capacità due lotti/giorno in Alba Sud;
- giacimento `ALBA_IRON`, riserva 30 t, output 1 t/lotto, massimo due lotti/giorno;
- input 0,2 MWh di energia per lotto e scorta iniziale esplicita di 6 MWh in Alba Sud;
- minerale ammesso sulla strada di Alba, massimo 5 t/giorno condivise nei due sensi.

Senza altri comandi, il giacimento estrae 2 t/giorno per 15 giorni, usa 6 MWh totali e poi si arresta. Nei giorni seguenti non si rigenera. Un'interruzione degli input arresta l'estrazione senza consumare la riserva naturale.

Tutti i valori sono inventati e marcati sintetici. Non sono stati modificati dataset storici, fixture o schemi delle versioni precedenti.

## Pianificazione giornaliera

Ordine esplicito:

1. Avanzamento della data e consegne dei trasporti dovuti.
2. Prenotazione input e capacità per fonti primarie in ordine stabile di ID, per provincia.
3. Prenotazione input e capacità per ricette manifatturiere in ordine stabile di ID.
4. Accredito simultaneo degli output pianificati, primari e manifatturieri.
5. Completamento della giornata.

Le fonti e le ricette **condividono lo stesso budget di infrastruttura e le stesse scorte di apertura**: la capacità non viene duplicata. Gli input arrivati dai trasporti sono utilizzabili quel giorno, ma gli output estratti o trasformati oggi diventano disponibili ad altre linee solo domani. Nessuna cascata produttiva nello stesso tick.

La precedenza tecnica dell'estrazione rispetto alla manifattura è esplicita, non un comportamento definitivo dell'economia. Può penalizzare una linea concorrente: priorità e direttive configurabili sono un incremento successivo, non vengono simulate implicitamente.

I lotti effettivi sono il minimo fra capacità della fonte, capacità infrastrutturale residua, lotti coperti dagli input e lotti coperti dalla riserva. Gli input e la riserva si consumano solo per lotti effettivamente completati.

## Stato e riconciliazione

Il nuovo oggetto `supply` è una mappa per ID fonte con:

- `remaining`: riserva naturale residua in micro-unità;
- `extracted`: estratto cumulativo nella stessa unità;
- `batches`: lotti cumulativi;
- `last_day_batches`: lotti dell'ultima giornata, anche zero.

Per ogni fonte: `remaining + extracted = riserva iniziale` e `extracted = batches × output per lotto`.

Il ledger produttivo provinciale include input estrattivi in `consumed` e risorse estratte in `produced`. I suoi controlli ricostruiscono consumi, output e capacità condivise dalle ricette e dai contatori delle fonti. Continua a valere:

`magazzini + merci in viaggio = magazzini iniziali − consumi + output complessivi`

Per includere le riserve naturali, per singola risorsa:

`magazzini + merci in viaggio + riserve residue = magazzini iniziali + riserve iniziali − consumi + output complessivi − estratto cumulativo`

Non si sommano risorse con unità diverse. Le riserve non sono scorte disponibili: non si possono spedire finché non vengono estratte. Quantità, date e RNG restano deterministici. I ledger sono bounded per fonte, non generano uno storico infinito a ogni giorno.

La validazione controlla ID e interi non negativi, identità riserva/estratto/lotti, capacità nominale cumulativa e dell'ultima giornata, capacità infrastrutturali condivise, scorte e ledger complessivo. Come gli altri moduli, riconcilia i contatori ma non rigioca l'intera storia di un salvataggio modificato intenzionalmente. Il checksum non è una protezione anti-manomissione.

## Pannello e salvataggi

La nuova sezione **Giacimenti** mostra risorsa e provincia, riserva residua/iniziale, barra di avanzamento, estratto cumulativo, capacità, lotti dell'ultima giornata e input per lotto. Distingue riserva esaurita, residuo insufficiente per un lotto e giornata senza estrazione. Non attribuisce una causa univoca a un fermo quando potrebbero concorrere più vincoli.

Il riepilogo dei lotti include sia manifattura sia estrazione. Il pannello distingue assenza di manifattura da presenza di estrazione primaria. Il magazzino include il minerale estratto; il form logistico legge dai dati la sua ammissibilità sulla strada. Il pannello non offre ancora ordini di apertura/chiusura degli impianti: l'estrazione configurata si svolge automaticamente con il resto della produzione, per tutti i paesi.

Payload stato **v5**, envelope checkpoint sempre v1 e slot locale dedicato v5. I vecchi payload non vengono migrati silenziosamente e i vecchi slot non vengono cancellati. Scenari v2 possono essere avviati come nuove simulazioni senza fonti, ma questo non equivale a convertire un vecchio checkpoint v4. Il checkpoint corrente conserva scenario, giacimento, scorte, contabilità, trasporti, frazione di giorno e RNG.

## Verifiche

- **166 test Python complessivi**: 24 nuovi test su estrazione/schema e un nuovo test HTTP su approvvigionamento, esaurimento e checkpoint.
- Riserva finita, input mancanti, energia appena consegnata, riserve frazionarie, quantità esatte, capacità zero e condivise, ordine stabile delle fonti.
- Output non riutilizzabile lo stesso giorno, estrazione e trasporto del minerale con conservazione globale, nessuna doppia disponibilità.
- Passi multipli/singoli/tempo reale equivalenti, pausa, RNG invariato, save/resume a metà estrazione.
- Rifiuto di contatori alterati, scorte inventate, riferimenti o quantità non validi, fonte priva di input/provenienza/infrastruttura.
- Scenari v2 ancora avviabili con fonti esplicitamente assenti.
- Test HTTP di richiesta sovradimensionata stabilizzato dichiarando la lunghezza nel header: il server rifiuta senza leggere il corpo. Evita la race BrokenPipe del client che tentava di inviare un megabyte a una connessione già chiusa, senza indebolire il limite di 1 MB.
- Verifica Chromium locale: riserva iniziale, estrazione e input consumati, esaurimento, ripristino checkpoint, spedizione del minerale e mobile 390 px senza overflow/errori JavaScript. Non è ancora un test browser in CI.

```sh
.venv/bin/python tools/validate_scenario.py data/scenarios/synthetic-v3.json
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python -m engine.demo --days 3650 --seed 42
.venv/bin/python -m web.server --port 8000
```

## Prossimo incremento consigliato

Direttive produttive diagnostiche: attivazione/sospensione e priorità delle linee, con anteprima dei vincoli e salvataggio delle scelte. Questo rende governabile il ciclo esistente prima di introdurre prezzi, imprese e bilancio. Non rappresenta ancora la revoca politica delle decisioni ministeriali, che richiede il relativo sistema di governo.
