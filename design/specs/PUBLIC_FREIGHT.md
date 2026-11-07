# Trasporto finanziato delle riserve pubbliche — contratto corrente

## Versioni e ambito

Scenario **v14**, stato **v17**, motore `public-freight-1`, slot `regno-mondiale.diagnostic.checkpoint.v17`. Envelope salvataggi v1 invariato; payload precedenti rifiutati senza migrazione automatica. Scenari v2–v13 supportati senza spedizioni pubbliche implicite.

Nuovo default demo/pannello: `data/scenarios/diagnostic-public-freight.json`. Rispetto alla fixture di distribuzione aggiunge soltanto un deposito ministeriale vuoto ad Alba Sud e un piano di trasporto. Nessuna nuova dotazione, infrastruttura, strada, aliquota, capacità, prezzo o reddito iniziale. Le fixture precedenti restano intatte e selezionabili con `--scenario`.

È un laboratorio di logistica pubblica domestica. Non introduce competenze politiche, piani modificabili in partita, tratte internazionali, occupazioni dinamiche, instradamento multi-tratta, assicurazioni, cancellazioni/rimborsi, perdite o consumo delle merci in viaggio. Nessun veicolo/lavoratore privato viene simulato oltre alle capacità infrastrutturali configurate e al servizio contrattuale esplicito.

## Piano di scenario

`public_freight[plan_id]` richiede:

- `origin_ministry_id`, `destination_ministry_id`: depositi in province distinte, adiacenti, appartenenti e controllate dallo stesso paese;
- `resource_id`, `route_id`: merce e tratta esplicitamente configurata fra quelle province; modo, durata e capacità sono quelli della tratta esistente;
- `origin_reserve`: scorta minima da lasciare al mittente;
- `target_stock`: obiettivo di stock della destinazione, comprensivo delle merci già in viaggio verso quel deposito/risorsa;
- `daily_limit`, `lot_size`: massimo trasportabile dal piano nel giorno e lotto indivisibile;
- `daily_budget`, `fee_per_lot`: tetto lordo del servizio e tariffa per lotto;
- `provider_id`: impresa di trasporto locale alla provincia di partenza.

Quantità in micro-unità, budget e tariffe in unità monetarie minori. Tutti interi stretti; lotto positivo, altri limiti/tariffe non negativi. Tariffa zero solo se dichiarata, mai per omissione. Budget di trasporto distinto dai tetti di procurement e distribuzione; tutti attingono alla stessa tesoreria reale, non a fondi duplicati. Il target è una condizione di questo piano alla partenza, non un divieto universale di altre entrate autorizzate al deposito.

La regola non dipende dal paese selezionato: anche i piani di paesi AI rispettano scorte, fondi, territorio e capacità. Nessun bonus o autorizzazione estera implicita.

## Fasi, calendario e merci in viaggio

Ogni giornata:

1. consegne provinciali e pubbliche maturate;
2. approvvigionamenti privati;
3. produzione, salari, servizi e trattenute;
4. procurement ministeriale;
5. **partenze pubbliche**;
6. vendite private e relative imposte;
7. acquisti essenziali, distribuzione locale e consumo.

Le partenze sono ordinate per ID del piano, massimo un ordine per piano/giorno. È priorità diagnostica, non asta o promessa di equa ripartizione. Il carico lascia immediatamente il deposito sorgente; non è disponibile a destinazione finché non arriva. Le consegne maturate sono disponibili prima di procurement e distribuzione locali della giornata di arrivo.

Durante il dispatcher, il contatore `days_elapsed` rappresenta ancora il giorno precedente: la partenza automatica usa **`days_elapsed + 1`**, cioè la giornata in esecuzione. L'arrivo è `departure_day + route.duration_days`. Un carico partito al giorno 2 con durata 2 arriva al giorno 4, non al 3 e non nello stesso passo della partenza. Le spedizioni provinciali manuali continuano a partire nel giorno corrente del loro comando; non si modifica la loro semantica.

La quantità candidata è il minimo fra limite giornaliero, stock alla partenza sopra riserva, deficit del target a destinazione **meno tutti i carichi pubblici pendenti** per quel deposito/risorsa, e capacità residua della tratta. Si arrotonda verso il basso a lotti interi e si applicano tariffa, budget lordo e cassa effettiva della tesoreria. Nessun credito, anticipo o iterazione per micro-lotto.

L'inbound riserva spazio ma non è merce utilizzabile. Vale anche fra piani concorrenti. Il procurement ministeriale sottrae l'inbound dal proprio fabbisogno di acquisto per non rifornire due volte lo stesso spazio mentre un carico è in viaggio. I successivi aiuti o trasferimenti possono riaprire il bisogno: non è un limite agli acquisti/trasporti di tutta la partita.

## Capacità condivisa e compatibilità manuale

Si usa il medesimo `route_capacity` del trasporto provinciale. Il consumo di capacità somma ordini provinciali e pubblici per **tratta, risorsa e giorno di partenza**, condividendo i due sensi. Non si sommano tonnellate e MWh e non si riduce una risorsa con il consumo di un'altra. Tratte parallele restano distinte.

Una spedizione manuale dopo la chiusura del giorno vede la capacità già consumata dalle partenze pubbliche di quel giorno. Non può superarla, anche viaggiando nel senso opposto. Autorizzazioni territoriali del comando manuale, atomicità e rifiuto di esecuzione parziale restano invariati. I piani automatici scelgono una quantità fattibile prima di eseguire, senza cambiare le regole del comando manuale.

Limite diagnostico globale di **1000 spedizioni**, contando entrambi gli storici. Non c'è cancellazione o compattazione automatica di ordini consegnati: se il limite è raggiunto i piani non spediscono e i comandi manuali vengono rifiutati. È un limite del laboratorio, non una meccanica di bilanciamento. Un arrivo oltre il calendario supportato fa saltare la partenza automatica senza carico o pagamento; il comando manuale mantiene l'errore esplicito precedente.

## Costi e fiscalità

Alla partenza la tesoreria paga `lots * fee_per_lot`, l'impresa riceve l'incasso lordo in `freight_received` e versa subito la ritenuta cumulativa. Il costo è pagato una sola volta: nessun nuovo addebito all'arrivo. Nessun movimento del conto diagnostico di mercato o delle scorte provinciali per trasportare una riserva ministeriale.

La base degli incassi d'impresa include anche `freight_received` oltre a vendite, servizi produttivi, forniture pubbliche e distribuzione. Il tetto del piano è lordo e viene applicato prima del pagamento; la ritenuta non permette di aumentare il carico del medesimo ordine. Piani successivi vedono la cassa effettiva rimasta. Non si finanzia il viaggio con merci ancora da vendere o entrate future.

Per paese:

`treasury.cash = wage_tax_received + receipts_tax_received - procurement_paid - distribution_paid - freight_paid`

## Stato e riconciliazione

`state.public_freight` contiene `next_id` e `orders`. Ogni ordine registra ID progressivo, piano, depositi, risorsa, tratta, quantità, tariffa totale, giorni di partenza/arrivo e stato `in_transit`/`delivered`.

Per deposito:

`stock = procurement + freight_arrived - freight_sent - distribution`

I carichi in transito non compaiono in alcun magazzino, ma nel ledger di viaggio. La conservazione fisica li include esplicitamente. La riconciliazione del procurement consente rifornimenti dopo spedizioni, invece di interpretare il target come massimo cumulativo di acquisto.

Validazione: ID e tipi stretti, corrispondenza al piano, lotti/limiti, una partenza per piano/giorno, ordine cronologico, durata, calendario, stato di consegna, capacità condivisa, storico globale, ricevute del prestatore, tasse e tesoreria, giacenze dei depositi. I ledger aggregati non sono replay autenticato di ogni riserva o target passato: i vincoli temporali sono applicati dal dispatcher e coperti da test. Il checksum rimane integrità, non autenticazione.

Un deposito destinatario senza contratti di procurement può dichiarare distribuzione locale di una risorsa prevista da un piano inbound: non serve un contratto di acquisto fittizio. Gli aiuti restano impossibili prima dell'arrivo e richiedono famiglia/prestatore locali, riserve, limiti e fondi del relativo piano di distribuzione.

## Interfaccia e anteprima

La UI mostra piani, depositi, riserve/target, limite/lotto, costo, prestatore e ultimi 10 carichi pubblici con calendario e stato. Lo storico provinciale rimane separato; il form provinciale mostra capacità residua **condivisa**. Le tesorerie espongono i costi di trasporto e gli attori i compensi lordi.

L'anteprima pura distingue partenze e arrivi del prossimo giorno, variazioni dei depositi, compensi e cassa pubblica. Il costo eventualmente riportato su un arrivo è quello storico già pagato alla partenza, non una nuova uscita. Nessun comando permette di forzare arrivi, cambiare budget o teletrasportare riserve.

## Fixture riproducibile

Piano Alba Food → deposito Alba South su `ALBA_ROAD`: durata 2 giorni, capacità della farina **4 t/giorno** già esistente, massimo pubblico **0,1 t/giorno**, lotto 0,1 t, riserva alla partenza 0,1 t, target all'arrivo 0,2 t. Costo **0,01 SOL/lotto**, tetto 0,10 SOL/giorno, prestatore Alba Services.

- Giorno 1: nessuna partenza, perché la scorta di Alba Food è pari alla riserva protetta.
- Giorno 2: parte 0,1 t, costo 0,01 SOL, arrivo previsto al giorno 4. Alba South ha ancora **zero** merce disponibile. Capacità farina residua per trasporto provinciale: **3,9 t** nei due sensi.
- Giorno 3: secondo carico 0,1 t, arrivo al giorno 5. Il target è interamente prenotato, quindi non partono duplicati.
- Giorno 4: primo carico consegnato, stock Alba South 0,1 t.
- Giorno 5: secondo consegnato, stock 0,2 t; costo cumulato del trasporto 0,02 SOL. Nessun nuovo carico se il deposito non consuma/trasferisce merci.

## Verifiche e seguito

Suite precedente preservata sulle rispettive fixture. Test di ritardi, inbound/target, riserve, budget/cassa, tariffa zero esplicita, piani concorrenti, capacità pubblica/provinciale nei due sensi, fallimento manuale atomico, storico combinato, calendario, fiscalità del prestatore, fisica con merci in viaggio, preview, save/realtime e simmetria AI/determinismo 3650 giorni. Test end-to-end di aiuto locale al destinatario solo dopo arrivo, senza procurement fittizio. HTTP e Chromium mobile/desktop sul nuovo default.

Prossimo incremento proposto: **controlli operativi dei budget e delle priorità ministeriali con anteprima degli effetti**, mantenendo separata la gestione diagnostica dall'attribuzione delle competenze politiche e dai relativi costi ancora da definire.

## Aggiornamento: controlli operativi applicabili

Il [contratto corrente](PUBLIC_CONTROLS.md) introduce stato/slot v18 sullo stesso scenario v14 e sulla stessa fixture. Budget operativi entro i massimali originali, attività e priorità sono modificabili come controlli diagnostici interni, con bozza/anteprima/applicazione. Contratti, aliquote e massimali di scenario restano immutabili; le dichiarazioni precedenti di assenza di controlli descrivono i vecchi incrementi. Nessuna migrazione dei checkpoint.
