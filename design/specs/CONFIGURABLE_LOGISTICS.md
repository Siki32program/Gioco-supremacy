# Rete logistica configurabile — scenario v2, stato v4

> Riferimento dell’incremento transport-2. Il motore corrente usa stato v5 e accetta scenari v2/v3; la fixture attiva è v3 con giacimenti. La rete data-driven qui descritta rimane in uso: vedere [PRIMARY_SUPPLY.md](PRIMARY_SUPPLY.md) per il successore.

7 novembre 2026. Incremento successivo a [TRANSPORT.md](TRANSPORT.md). Nessuna nuova regola politica o economica viene implicitamente approvata: si trasferiscono i parametri del laboratorio dal codice ai dati, con modalità esplicite.

## Artefatti e compatibilità

- `data/schema/scenario-v2.schema.json`: nuovo contratto con `transport_routes` obbligatorio.
- `data/scenarios/synthetic-v2.json`: fixture corrente di motore, demo e pannello.
- `data/schema/engine-state-v4.schema.json`: payload corrente, `engine_version=transport-2`; gli ordini includono `route_id`.
- Scenario/schema v1 e fixture `synthetic-v1.json` sono conservati senza modifiche. Il validatore riconosce esplicitamente v1 e v2; il motore nuovo richiede v2, senza rete implicita o conversioni automatiche.
- Envelope checkpoint ancora v1. I vecchi stati v1–v3 vengono rifiutati. Lo slot browser usa la chiave v4 e non elimina quelli precedenti. Non è disponibile una migrazione.

Questa separazione evita di reinterpretare un vecchio ordine come elettrico a un giorno quando prima viaggiava due giorni con un limite diverso. Il checkpoint contiene l'intero scenario, quindi la rete usata durante una ripresa è quella salvata, non quella eventualmente cambiata sul disco.

## Contratto delle tratte

Esempio sintetico:

```json
{
  "id": "ALBA_GRID",
  "origin": "ALBA_NORD",
  "destination": "ALBA_SUD",
  "mode": "power_grid",
  "duration_days": 1,
  "resource_limits": [{"resource_id": "ENERGY", "daily_capacity": 8}],
  "provenance": {
    "source_ids": ["FIXTURE"],
    "quality": "synthetic",
    "note": "Parametri inventati per verifiche tecniche, non storici."
  }
}
```

Ogni tratta è **bidirezionale**. Origin/destination identificano gli estremi, non una restrizione di verso. Modalità disponibili nel contratto: `road`, `rail`, `power_grid`. I nomi servono a distinguere reti/capacità; non simulano ancora fisica elettrica, treni, veicoli o consumi di carburante.

Durata: numero intero fra 1 e 3650 giorni, identico nei due sensi. Capacità: unità fisiche della specifica risorsa per giorno di partenza, condivise nei due sensi; fino a sei cifre decimali esatte. Zero significa risorsa chiusa sulla tratta. Non esiste un budget misto che somma tonnellate e MWh. Più risorse sulla stessa strada hanno limiti indipendenti: un modello di congestione fisica condivisa richiede ulteriori unità e parametri.

Gli estremi devono essere province esistenti, distinte e adiacenti. Ogni coppia non orientata può avere al massimo una tratta per modalità, ma può avere modalità diverse. Le risorse ammesse sono soltanto quelle elencate; non esistono fallback per risorse o adiacenze prive di tratta. Una rete vuota è valida e non permette spedizioni.

Il validatore verifica inoltre ID unici, riferimenti alle fonti, risorse note, assenza di limiti duplicati, durata intera, capacità non negative e finite, precisione compatibile con micro-unità. Uno scenario storico non può nascondere tratte marcate sintetiche.

## Configurazione inclusa

| Tratta | Modalità | Risorse e capacità/giorno | Durata |
|---|---|---|---|
| ALBA_ROAD | Strada | Cereali: 10 t; farina: 4 t | 2 giorni |
| ALBA_GRID | Rete elettrica | Energia: 8 MWh | 1 giorno |

Le due tratte connettono Alba Nord e Alba Sud. Nessuna ferrovia è inclusa nella fixture, ma una rete ferroviaria sintetica parallela è coperta dai test. Questi valori non sono dati reali né bilanciamento definitivo.

## Risoluzione dei comandi e contabilità

`dispatch` accetta un `route_id` opzionale. Se omesso, il motore seleziona una tratta soltanto quando esiste esattamente una corrispondenza per estremi e risorsa. Nessuna corrispondenza o più modalità compatibili richiedono una scelta esplicita; non si sceglie arbitrariamente la più rapida o la prima nell'array.

Il pannello invia sempre la tratta selezionata:

```json
{"action":"dispatch","origin":"ALBA_NORD","destination":"ALBA_SUD","route_id":"ALBA_GRID","resource":"ENERGY","amount":"5"}
```

I permessi restano separati dalla rete: una tratta può collegare paesi diversi nello scenario, ma il laboratorio permette soltanto spedizioni tra province interne sovrane e controllate dal giocatore. Configurare una tratta non autorizza a prelevare risorse straniere.

Alla partenza si addebitano le scorte e si registra la tratta nell'ordine. Il giorno previsto è quello di partenza più `duration_days`; la capacità prenotata è indicizzata per ID tratta, risorsa e giorno. I due sensi competono per lo stesso limite, mentre reti diverse hanno budget distinti. Le consegne continuano a precedere la produzione giornaliera; nessuna doppia consegna.

La validazione degli ordini controlla compatibilità tratta/estremi/risorsa, durata e capacità secondo lo scenario incorporato. Rimangono i controlli sulle quantità intere, date, ID, permessi e riconciliazione fra scorte, produzione, partenze, consegne e merci in viaggio. Il limite storico diagnostico di 1000 ordini non viene eliminato.

## Pannello

Partenza e destinazione sono ricavate dalle tratte domestiche. Il selettore di modalità/tratta mostra solo i collegamenti configurati; il selettore delle risorse segue la tratta. Il riepilogo mostra durata, unità fisica, capacità, residuo giornaliero condiviso e scorte all'origine. Il massimo dell'input segue capacità residua e scorte; il server verifica nuovamente ogni vincolo.

La tabella degli ordini mostra anche la modalità. Con una rete assente o una risorsa chiusa/inesistente il comando non è disponibile. I calcoli di capacità residua usano micro-unità intere prima della formattazione, evitando errori di confronto come 0,3 − 0,1. I messaggi non promettono più una durata fissa di due giorni.

## Verifiche eseguite

- 141 test Python complessivi, di cui 22 nuovi su configurazione e schema, più un test HTTP aggiuntivo sui comandi con ID tratta.
- Validazione di entrambe le fixture v1/v2 e dei relativi schemi; vecchia fixture immutata.
- Capacità/durate modificate nei dati senza cambi al motore; strada, rete elettrica e ferrovia parallela; selezione ambigua rifiutata.
- Capacità condivisa nei due sensi, reti indipendenti, zero capacità, rete vuota e nessun fallback implicito.
- Rifiuto di riferimenti mancanti, duplicati, modalità sconosciute, estremi non adiacenti, durate e quantità invalide.
- Ripresa da snapshot con rete incorporata, ordini manomessi rifiutati, vecchio scenario validabile ma non avviato silenziosamente dal nuovo motore.
- Chromium locale: cambio strada/rete elettrica, risorse e limiti dinamici, arrivi a giorni diversi, ripristino delle spedizioni in viaggio, viewport mobile 390 px senza overflow o errori JavaScript. La verifica browser non è ancora una suite CI.

```sh
.venv/bin/python tools/validate_scenario.py data/scenarios/synthetic-v1.json
.venv/bin/python tools/validate_scenario.py data/scenarios/synthetic-v2.json
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python -m web.server --port 8000
```

## Limiti e prossimo incremento

Nessun instradamento multitraccia, congestione globale, perdita, blocco bellico, costruzione/upgrade della rete o AI logistica autonoma. Nessun prezzo, pagamento o commercio internazionale implementato. Le adiacenze sono ancora astratte e i dataset reali non sono stati completati.

Prossimo incremento consigliato: approvvigionamento primario con giacimenti/scorte naturali e capacità estrattiva espliciti, contabilità e test, prima dei mercati. Non aggiungere risorse gratuite o produzione perpetua non tracciata per mantenere attiva la fixture. Resta separato il lavoro di popolamento storico dello scenario globale.
