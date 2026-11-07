# Budget ministeriali e forniture pubbliche — contratto corrente

## Ambito e versioni

Scenario **v12**, stato **v15**, motore `ministerial-procurement-1`, slot `regno-mondiale.diagnostic.checkpoint.v15`. Envelope salvataggi v1 invariato: i payload precedenti sono rifiutati senza migrazione automatica. Scenari v2–v11 supportati senza ministeri, ordini o spese impliciti. Vecchie fixture e schemi JSON conservati intatti.

Default demo/pannello: `data/scenarios/diagnostic-ministerial-procurement.json`. Rispetto alla fixture fiscale v11 cambia solo l'aggiunta del dicastero alimentare e del suo contratto: dotazioni, aliquote, piani privati, salari, capacità e prezzi restano identici. Le fixture v9, v10 e v11 sono selezionabili esplicitamente con `python -m web.server --scenario NOME_FILE.json`.

È il primo laboratorio di **spesa pubblica finanziata e consegne fisiche**, non un sistema istituzionale completo. Non implementa persone/ministre nominate, autonomia politica dei ministri, leggi di bilancio, parlamento, gare, revoche, costi politici, variazioni delle aliquote o dei budget durante la partita. Non assegna nuove competenze al sovrano o al primo ministro.

## Piano dichiarato e contratto di fornitura

`ministries[ministry_id]` dichiara:

- `name`, `country_id`, `province_id`: dicastero e magazzino pubblico locale; la provincia deve appartenere al paese;
- `daily_budget`: tetto **lordo** giornaliero in unità monetarie minori, intero non negativo;
- `orders[order_id]`: contratti di fornitura locali.

Ogni contratto specifica `supplier_id`, `resource_id`, `target_stock`, `daily_limit`, `supplier_reserve`, `lot_size`, `unit_price`.

Il fornitore deve essere un'impresa nella stessa provincia e la merce deve essere output di una sua ricetta assegnata. Una sola risorsa per contratto, risorse uniche nel dicastero. Obiettivo, limite giornaliero e riserva del fornitore sono interi non negativi in micro-unità. Lotto e prezzo devono essere interi positivi; prezzo fisso in centesimi per unità intera. Booleani e float sono rifiutati per i campi interi.

È un'offerta contrattuale **esplicita**: non un ordine sovrano che espropria l'inventario privato, né una quotazione del mercato astratto. Prezzo e riserva sono propri del contratto; non si presume disponibilità a vendere qualsiasi merce. I contratti non dipendono dalla presenza di un mercato locale. I relativi prezzi non cambiano automaticamente con le fasce del mercato.

La riserva protegge il fornitore rispetto a quella consegna. Non è escrow globale fra contratti diversi, né protegge gli input dal consumo produttivo o dagli scambi manuali diagnostici. Il piano privato di vendite e il contratto pubblico hanno limiti distinti ed espliciti.

## Esecuzione e priorità

Ordine giornaliero:

1. Consegne già in viaggio.
2. Approvvigionamenti privati.
3. Produzione, servizi e salari.
4. Trattenute fiscali della produzione.
5. **Acquisti pubblici contrattuali**.
6. Vendite autonome delle imprese e imposte sui relativi incassi.
7. Acquisti essenziali e consumo delle famiglie.

I dicasteri e i loro ordini sono ordinati per ID, indipendentemente dal paese selezionato e dall'ordine delle chiavi JSON. La precedenza sugli scambi privati è dichiarata: è una priorità diagnostica, **non** un'asta o una garanzia di equa ripartizione fra dicasteri o cittadini. L'AI usa gli stessi vincoli e non riceve fondi o merci aggiuntivi.

All'inizio dell'esecuzione di ogni dicastero, la disponibilità è `min(daily_budget, treasury.cash)`. Il budget non è cassa assegnata, promessa di spesa, fondo fuori bilancio o diritto a contrarre debito. Il residuo non si accumula: resta semplicemente denaro della tesoreria, disponibile nei giorni successivi secondo i nuovi tetti.

Quantità disponibile per ordine:

`min(daily_limit, max(0,target_stock-public_stock), max(0,supplier_stock-supplier_reserve))`

Si sceglie il massimo multiplo di lotto compatibile con tale quantità, il residuo di budget e il prezzo esatto in centesimi. Non si compra oltre l'obiettivo né per utilizzare un avanzo di budget. Se manca liquidità, scorta, bisogno o lotto esattamente pagabile, la consegna si riduce o non avviene. Nessun arretrato automatico, debito, anticipo, pagamento senza merce o bonus gratuito.

La rappresentabilità esatta usa `effective_lot = lot_size * (SCALE // gcd(lot_size*unit_price,SCALE))`: nessun ciclo per micro-lotto o arrotondamento del prezzo. Quantità e importo sono pianificati prima dell'esecuzione.

## Regolamento fisico, finanziario e fiscale

Per una consegna riuscita:

- la tesoreria paga il **lordo**, registra `procurement_paid` e riduce `cash`;
- l'impresa riceve il lordo in `public_received`, cede la quantità in `public_sold` e riduce il proprio inventario;
- la quantità entra nello stock pubblico del dicastero, nella provincia del contratto;
- l'incasso pubblico dell'impresa entra nella stessa base cumulativa d'imposta degli altri incassi lordi; la trattenuta viene subito trasferita alla tesoreria.

Non c'è doppia registrazione nei ledger del mercato: `sold`/`received` e le casse/scorte della controparte astratta non cambiano per il contratto. I prezzi del mercato possono cambiare **indirettamente** perché il fornitore vende poi quantità diverse sul mercato reale. La cassa del paese per gli scambi diagnostici resta distinta dalla tesoreria.

Le imposte riscosse sulla produzione possono finanziare la fase pubblica della stessa giornata; le entrate delle successive vendite private **non** sono anticipate. Le imposte restituite dal fornitore non ripristinano il residuo di spesa lordo del dicastero: niente riciclo per aggirare il suo tetto iniziale. I dicasteri successivi vedono la cassa effettiva dopo i contratti precedenti, sempre entro il proprio tetto.

La base fiscale d'impresa diventa `sum(received.values()) + operating_received + public_received`. Il calcolo cumulativo mantiene le frazioni anche fra fonti diverse e salvataggi. Il fornitore riceve il netto, non un pagamento aggiuntivo a carico dello Stato per compensare l'imposta.

Le merci restano **riserve pubbliche separate**: non aumentano automaticamente infrastrutture, produzione, consenso, consumi o servizi. Nessuna distribuzione, costruzione, trasferimento fra province o consumo pubblico è ancora implementato. La prestazione dimostrabile del contratto è la consegna fisica pagata, non un effetto di gioco inventato.

## Stato e validazione

`state.ministries[mid]` contiene `stocks` per tutte le risorse, `spent`, `last_spent` e ledger per ordine (`bought`, `paid`, `last_bought`, `last_paid`). I campi dell'ultimo giorno vengono azzerati a ogni nuova giornata, anche se non si acquista. Gli stock e la spesa cumulativi non vengono cancellati.

Le imprese hanno `public_sold` per risorsa e `public_received` cumulativo; gli altri attori mantengono valori zero. La cassa privata include i ricavi pubblici lordi meno imposte; lo stock privato sottrae anche le consegne pubbliche. Per paese:

`treasury.cash = wage_tax_received + receipts_tax_received - procurement_paid`

Validazione: ID e tipi stretti, lotti e prezzi esatti, target e limiti giornalieri/cumulativi, tetti lordi, corrispondenza fra ordini, spesa, scorte pubbliche, consegne private e ricavi dei fornitori, più riconciliazione fiscale e fisica/monetaria generale. Le quantità non possono essere cancellate mantenendo un pagamento, né apparire senza provenienza. I soli aggregati non costituiscono replay autenticato di ogni precedente riserva/disponibilità di cassa: questi vincoli temporali sono applicati dal dispatcher e testati all'esecuzione. Il checksum resta controllo d'integrità, non autenticazione.

L'anteprima usa lo stesso motore su copia: `ministries[mid]` mostra spesa e consegne previste, `treasury_delta` separa entrate fiscali, uscite e variazione netta, gli attori mostrano incassi pubblici lordi e imposte. Il pannello espone contratti, tetti, riserve, target, ultimo eseguito e cumulati. Nessun comando permette di modificare il piano o trasferire denaro/merci arbitrariamente. Gli importi negativi dell'anteprima di tesoreria sono formattati con segno corretto, anche sotto l'unità monetaria.

## Fixture riproducibile

Dicastero alimentare di Alba Nord: tetto **0,50 SOL/giorno**, contratto con Alba Enterprise per farina a **3,50 SOL/t**, lotto **0,1 t**, limite **0,2 t/giorno**, obiettivo pubblico **1 t**, riserva privata del fornitore **1 t**.

Giorno 1:

- imposte su salari e servizi prima degli acquisti: 0,52 SOL disponibili;
- compra 0,1 t pagando 0,35 SOL lordi (un secondo lotto supererebbe il tetto);
- il fornitore incassa 0,35 SOL e versa inizialmente 0,01 SOL di imposta cumulativa;
- magazzino pubblico **0,1 t**, spesa **0,35 SOL**;
- il fornitore vende poi 2 t sul mercato, invece delle 3 t dell'esempio fiscale precedente, per effetto dei lotti e della riserva;
- entrate fiscali totali **0,88 SOL**, tesoreria netta **0,53 SOL**;
- conto impresa **201,49 SOL**, servizi 0,48 SOL e famiglie 104,50 SOL; conto diagnostico del paese invariato.

Giorno 2: stock pubblico 0,2 t, spesa cumulata 0,70 SOL, tesoreria 1,34 SOL. Nel replay a 3650 giorni l'obiettivo 1 t viene raggiunto, la spesa si ferma a 3,50 SOL e l'ultimo eseguito torna zero: nessun accumulo infinito o rigenerazione di merci.

## Verifiche e seguito

Suite precedente preservata sulle rispettive fixture. Test di tetti, fondi insufficienti, entrate non anticipate, target/residui, riserva fornitore, ordini e dicasteri concorrenti, indipendenza dall'ordine JSON, impossibilità di riciclare la ritenuta per superare il budget, mercato assente, tassazione, fisica e moneta, save/realtime/preview/AI, record alterati e compatibilità senza ministeri impliciti. Solver confrontato con 600 oracoli esaustivi e quantità molto grandi. HTTP sul nuovo default, rifiuto di budget override, trasferimenti e consegne arbitrarie.

Prossimo incremento proposto: **distribuzione controllata delle riserve pubbliche verso carenze reali**, con destinatari, quantità, priorità e costi logistici dichiarati, senza creare merci o attribuire implicitamente competenze politiche non ancora definite.

## Aggiornamento: distribuzione locale delle riserve

Il [contratto corrente](PUBLIC_DISTRIBUTION.md) introduce scenario v13, stato/slot v16 e aiuti in natura con costi espliciti. Le scorte ministeriali ora sottraggono le quantità distribuite; il target limita lo stock corrente e permette rifornimenti finanziati, non fissa un tetto agli acquisti di tutta la partita. Si aggiungono costi di distribuzione alla tesoreria e incassi tassati ai prestatori. Le assenze di distribuzione descritte sopra riguardano quegli incrementi precedenti. Nessuna migrazione dei checkpoint.
