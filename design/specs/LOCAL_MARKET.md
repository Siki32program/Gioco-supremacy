# Primo mercato locale — market-1

## Ambito

Laboratorio single player, non ancora economia mondiale o bilancio pubblico. Ogni provincia può avere una controparte locale con inventario e liquidità finiti. Il paese dispone di un conto diagnostico nella propria valuta. Non rappresenta ancora tesoro, patrimonio personale del sovrano o imprese private: queste competenze restano da progettare. Nessun costo politico introdotto implicitamente.

I prezzi sono configurati nello scenario, fissi e simmetrici tra acquisto e vendita. Non esistono spread, tasse, domanda dinamica, credito, cambio valuta, banche centrali, rifornimento automatico o azioni economiche autonome dell’AI. I saldi iniziali sono espliciti e non variano secondo il controllo umano/AI. La diversa disponibilità territoriale dei mercati è una proprietà dello scenario.

## Contratti

- Scenario **v4**: eredita logistica e giacimenti da v3, aggiunge `local_market.country_cash` (ID esatti di tutti i paesi) e `local_market.venues` (ID delle province).
- Ogni mercato contiene `cash` e `goods[resource_id] = {stock, price}`. Quantità e scorte sono interi in micro-unità fisiche (1.000.000 per unità della risorsa); conti e prezzi sono interi nella minima unità monetaria. In questo laboratorio una unità di valuta = 100 unità monetarie minime: convenzione tecnica, non dato storico sulle valute reali.
- `price` è il prezzo per una unità fisica intera, strettamente positivo. Saldi e inventari sono non negativi; booleani e float non sono accettati come interi monetari.
- Stato **v7**, motore **market-1**, slot browser `regno-mondiale.diagnostic.checkpoint.v7`. Envelope del salvataggio invariato. Checkpoint v1–v6 rifiutati senza migrazione silenziosa; slot precedenti non cancellati.
- Il motore continua ad accettare scenari v2/v3: nessun mercato implicito, saldi iniziali zero. Schema e fixture precedenti rimangono invariati.

## Scambio atomico

`trade(state, province_id, resource_id, side, quantity)` restituisce una copia validata. `side` è `buy` o `sell` dal punto di vista del paese; `quantity` è un intero positivo in micro-unità. L’adattatore HTTP espone POST `/api/command` con campi esatti `action: trade`, `province_id`, `resource_id`, `side`, `quantity`.

Permesso soltanto nelle province sovrane e controllate dal paese selezionato. Nessuna compravendita estera o consegna interprovinciale implicita. La controparte usa la valuta della provincia; non si sommano valute diverse.

`costo = quantità × prezzo / 1.000.000`, esatto. Se il risultato richiede una frazione della minima unità monetaria, lo scambio è rifiutato. Nessun arrotondamento, esecuzione parziale, debito o quantità gratuita. Il compratore deve avere tutta la liquidità e il venditore tutta la merce. Tutti gli errori lasciano lo stato originale invariato.

Gli scambi sono immediati e non avanzano il tempo, il progresso frazionario o il RNG. Le risorse acquistate entrano nel magazzino locale e sono disponibili al prossimo ciclo produttivo. Per trasportarle serve un ordine logistico separato. Lo scambio invalida le anteprime precedenti nell’interfaccia.

## Conservazione e checkpoint

Per ciascun mercato e risorsa si conservano due contatori cumulativi, `bought` e `sold`, dal punto di vista del paese. Dimensione del ledger costante rispetto al numero degli scambi; non è uno storico completo.

- inventario mercato = inventario iniziale − acquistato dal paese + venduto dal paese;
- scorte provinciali = scorte iniziali − consumato + prodotto − spedito + consegnato + acquistato − venduto;
- liquidità mercato = liquidità iniziale + valore acquistato dal paese − valore venduto dal paese;
- conto paese = conto iniziale − somma dei flussi netti verso tutti i suoi mercati.

Validazione di forma, ID esatti, tipi interi, non negatività, corrispondenza tra quantità e denaro e riconciliazione con produzione/logistica. Un acquisto seguito dalla rivendita della stessa quantità allo stesso prezzo non crea profitto. La validazione contabile non è autenticazione né replay anti-manomissione: modificare coerentemente un intero scenario/checkpoint resta possibile in locale, come negli incrementi precedenti. Il server accetta solo checkpoint dello scenario corrente.

## Fixture e interfaccia

`data/scenarios/diagnostic-market.json`: nuova fixture separata, non storico. Alba e Bruma partono ciascuna da 1000 unità della rispettiva valuta. Solo Alba Nord ha una controparte locale: 500 SOL, 20 t di cereali, 10 t di farina e 10 MWh di energia. Prezzi rispettivi 2,00 SOL/t, 3,50 SOL/t e 1,00 SOL/MWh. Le scorte della controparte sono esplicitamente iniziali e separate da quelle provinciali, non produzione nascosta.

La sezione Mercato segue la provincia selezionata, mostra prezzi, disponibilità delle due parti, conto paese e liquidità della controparte. Il preventivo usa aritmetica intera BigInt; la quantità inviata deve essere rappresentabile esattamente come intero JavaScript sicuro. Il backend rimane autoritativo e ricalcola prezzo/costo. Nessun ordine salvato nel form è eseguito automaticamente. Salvataggio, export/import e ripristino includono i nuovi contatori e saldi.

## Verifiche

204 test automatici complessivi: acquisto/vendita, conservazione e assenza di arbitraggio, importi frazionari esatti e rifiuto dell’arrotondamento, riserve/liquidità finite per entrambe le parti, nessun rifornimento giornaliero, tipi/ID/permessi, checkpoint e integrazione con produzione, anteprima e trasporto. Test HTTP dell’atomicità degli errori e del ripristino. Browser Chromium a 390px: preventivo, acquisto/vendita, provincia senza mercato, slot, anteprima e produzione, assenza di overflow/errori JavaScript. Simulazione di 3650 giorni con ripresa deterministica.

## Prossimo incremento proposto

Prima estensione: domanda/offerta locale e prezzi con regole esplicite e verificabili, usando soltanto inventari e liquidità esistenti; niente creazione automatica di denaro o merci. Successivamente sarà necessario modellare soggetti economici e separare bilancio pubblico, famiglie e imprese prima di aggiungere tasse e budget ministeriali. Questo laboratorio non anticipa le competenze politiche ancora aperte.

## Aggiornamento: prezzi dipendenti dalle scorte

Il contratto corrente è descritto in [Domanda, offerta e prezzi locali](LOCAL_PRICE_CURVES.md): fixture scenario v5, stato/slot v8, preventivo puro del motore e prezzi marginali a tre fasce. Le versioni precedenti sopra documentate restano disponibili come contratti storici, senza migrazione automatica. Nessun consumo autonomo o nuovo soggetto economico introdotto.
