# Aggiornamento giornaliero e produzione — incremento 1

> Riferimento storico dell’incremento production-1. Il motore corrente usa stato v3 e integra il trasporto: vedere [TRANSPORT.md](TRANSPORT.md). La contabilità delle scorte include ora partenze e consegne.

6 novembre 2026. Implementato in `engine/core.py` e `engine/production.py`. Stato corrente: `schema_version=2`, `engine_version=production-1`. Lo scenario resta schema v1; non è stato modificato per fingere di avere dati storici aggiuntivi.

## Comportamento eseguibile

Ogni giorno completo, sia tramite `step_days` sia tramite `advance_elapsed`, passa dallo stesso aggiornamento giornaliero:

1. Avanzamento della data al giorno da risolvere.
2. Produzione di tutte le province, non solo quelle controllate dal giocatore.
3. Incremento dei giorni completati.

Un avanzamento di N giorni esegue N risoluzioni: equivale a N chiamate di un giorno. L'overflow del calendario viene verificato prima del ciclo. Le funzioni pubbliche continuano a lavorare su copie: un errore non modifica lo stato in ingresso. La pausa e le frazioni di giorno non attivano produzione. Nessuna estrazione casuale viene consumata dal sistema produttivo.

L'ordine attuale è fisso e versionato, non un sistema di plugin arbitrari: i futuri sottosistemi vanno inseriti esplicitamente con nuovi test di equivalenza e un'eventuale nuova versione del motore.

## Modello produttivo tecnico iniziale

- Scorte locali a ciascuna provincia. Nessun trasferimento automatico da altre province o Stati.
- Risorse rappresentate da interi in **milionesimi della propria unità fisica** (`scale=1000000`). Le quantità dello scenario sono convertite tramite frazioni esatte, non calcoli float.
- Quantità con oltre sei decimali vengono rifiutate; nessun arrotondamento silenzioso.
- Una ricetta consuma input e produce output **per lotto intero**. Le capacità frazionarie sono arrotondate per difetto al numero di lotti completi; gli input residui restano in magazzino.
- Il limite effettivo è il minimo fra capacità della linea, capacità residua di ciascuna infrastruttura necessaria e scorte disponibili di ciascun input.
- Ogni lotto occupa un'unità di capacità di ciascuna infrastruttura richiesta. Questa prima convenzione supporta esclusivamente infrastrutture richieste espresse in `lotti/giorno`; unità diverse vengono rifiutate dal motore, non reinterpretate.
- Infrastrutture condivise fra ricette non moltiplicano la capacità: ogni linea prenota quella rimasta.

### Concorrenza e ordine

Province e ricette sono elaborate in ordine stabile di ID, indipendente dall'ordine degli array JSON. Le ricette prenotano input dalle scorte di apertura; gli output vengono accreditati **dopo tutte le prenotazioni provinciali**. Una filiera non può quindi produrre e riutilizzare lo stesso output nello stesso giorno, né creare cicli infiniti interni al tick.

In caso di scarsità, la priorità tecnica è lessicografica per ID della ricetta. È deterministica ma non è una politica economica equilibrata o una priorità scelta dal giocatore. La sostituzione con allocazioni/priorità esplicite richiederà una specifica successiva: non cambiare gli ID per bilanciare l'economia.

Queste convenzioni iniziali non decidono il catalogo definitivo delle risorse, proprietà pubblica/privata, lavoro, prezzi o mercati globali.

## Stato mutabile e contabilità

Il riferimento scenario incorporato rimane immutato. Il nuovo oggetto `production` contiene:

- `stocks`: scorte correnti per provincia e risorsa, incluse le risorse a zero;
- `consumed`, `produced`: quantità cumulative per provincia e risorsa;
- `batches`: lotti cumulativi per linea provinciale;
- `last_day_batches`: lotti dell'ultima giornata risolta, per ogni linea, anche se zero;
- `scale`: unità di serializzazione delle quantità fisiche.

Nessun registro storico illimitato cresce a ogni giorno. Il riepilogo permette di vedere che una linea si è fermata confrontando lotti, capacità e scorte; non esiste ancora una UI con motivazioni o un registro dettagliato delle cause di fermo.

La validazione controlla:

- esatta corrispondenza degli ID di province, risorse e linee con lo scenario;
- valori interi non negativi;
- input e output cumulativi coerenti con i lotti e le ricette;
- `scorte correnti = scorte iniziali - consumi cumulativi + produzione cumulativa`;
- capacità di linea e infrastrutture condivise per l'ultima giornata e cumulativamente nei giorni trascorsi.

È una riconciliazione contabile, non il replay completo della storia: non può dimostrare da sola che un salvataggio modificato intenzionalmente rispetti tutte le scorte di apertura di ogni giornata passata. Il checksum è sempre un controllo di corruzione, non una protezione anti-manomissione. Le quantità fra risorse diverse non vengono sommate come se avessero la stessa unità: le trasformazioni sono quelle dichiarate dalla ricetta.

## Salvataggi e compatibilità

L'envelope del salvataggio resta `save_version=1`; il payload stato passa a **v2**. I salvataggi precedenti `foundation-1` sono rifiutati esplicitamente dalla validazione: non esiste ancora una migrazione e non si assume che in passato sia avvenuta una produzione non simulata. Lo schema stato v1 è conservato per riferimento.

Lo stato corrente salva scorte, contabilità, giorno, frazione temporale e RNG. I test verificano equivalenza esatta tra esecuzione continua e salvataggio/caricamento durante una filiera attiva.

## Esempio riproducibile

```sh
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python -m engine.demo --days 3650 --seed 42
```

Nella fixture, Alba Nord parte con 100 t di cereali e 50 MWh; il mulino può fare 5 lotti/giorno. Ogni lotto usa 1 t e 0,1 MWh e produce 0,8 t di farina. Dopo 20 giorni: 100 lotti totali, zero cereali, 40 MWh e 80 t di farina. Nei giorni successivi la produzione si arresta, senza importazioni o risorse create per mantenerla attiva. Bruma conserva i propri cereali: non vengono teletrasportati ad Alba.

## Verifiche e limiti

Test dedicati: input limitante, scorte esaurite, capacità zero/frazionaria/condivisa, competizione fra ricette, nessuna cascata nello stesso giorno, input/output sulla stessa risorsa, ordine JSON irrilevante, quantità esatte, equivalenza fra passi singoli/multipli/tempo reale, pausa, ledger alterato e ripresa da salvataggio.

Non implementati: raccolti/estrazione primaria, trasporti, commercio, domanda, prezzi, occupazione, tasse, budget, valute operative, politica e guerra. La fixture resta inventata e non rappresenta la campagna globale. Non ci sono ancora interfaccia browser o benchmark sullo scenario mondiale.

## Prossimo incremento consigliato

Un pannello diagnostico minimo per osservare tempo, scorte, capacità e consuntivi, con comandi di pausa/velocità e salvataggio: rendere visibile e verificabile il ciclo esistente prima di aggiungere prezzi o scambi. L'architettura browser e il collegamento a questo riferimento Python devono essere espliciti, senza URL localhost nel codice destinato al browser. Poi trasporto/trasferimenti con contabilità conservativa, secondo una specifica dedicata.

### Aggiornamento successivo

Il pannello diagnostico è ora implementato: vedere [DIAGNOSTIC_UI.md](DIAGNOSTIC_UI.md). Il motore produttivo e il formato stato v2 non vengono cambiati da questo adattatore.
