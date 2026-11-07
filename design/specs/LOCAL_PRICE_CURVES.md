# Domanda, offerta e prezzi locali — market-curves-1

## Scopo e limiti

Estensione del [mercato locale](LOCAL_MARKET.md): la controparte modifica la propria disponibilità a comprare/vendere in funzione del suo inventario reale. Scarsità rende la merce più cara; eccedenza la rende meno cara. Non è ancora un mercato globale, un libro ordini o un modello di consumi delle famiglie.

La **domanda di ricostituzione** è la quantità mancante per tornare alla soglia minima; l’**offerta eccedente** è l’inventario sopra la soglia superiore. Sono segnali numerici, non ordini eseguiti, fabbisogni dell’intera popolazione o garanzie di vendita. Anche nella fascia di equilibrio sono possibili acquisti/vendite; liquidità e merci restano sempre finite. Nessun nuovo soggetto economico, stipendio, consumo, tassa, prestito, cambio valuta, banca centrale o bonus AI. Le competenze ministeriali e la proprietà dei magazzini rimangono fuori dal laboratorio.

Non esiste un cambiamento giornaliero arbitrario dei prezzi: a inventario invariato, domanda di ricostituzione e prezzi restano invariati. Il passare del tempo non rifornisce merci o denaro. Le scorte provinciali di produzione e quelle della controparte restano separate; soltanto uno scambio esplicito le collega.

## Scenario v5

Nuovo `scenario-v5.schema.json`; gli schemi v1–v4 sono immutati. `local_market` conserva fondi e merci di v4. Ogni risorsa scambiata aggiunge `pricing`:

| Campo | Significato |
|---|---|
| `scarcity_below` | Soglia inferiore, intero positivo in micro-unità fisiche |
| `surplus_above` | Soglia superiore, intero strettamente maggiore della soglia inferiore |
| `scarcity_price` | Prezzo marginale nella fascia di scarsità, minimo il prezzo base |
| `surplus_price` | Prezzo marginale nella fascia di eccedenza, positivo e massimo il prezzo base |

`price` resta il prezzo base nella fascia centrale. Tutti i prezzi sono interi nella minima unità monetaria per una unità fisica intera. 1.000.000 micro-unità = 1 unità fisica; nel laboratorio 100 unità monetarie minime = 1 unità della valuta locale. Booleani, float e prezzi nulli/negativi non sono accettati. Soglie e curva sono immutabili durante la simulazione: cambiarle richiede un nuovo scenario, non un comando politico implicito.

Scenari v2/v3 continuano senza mercati impliciti; lo scenario v4 conserva prezzi fissi. Il motore accetta v2–v5.

## Totale integrato, non prezzo iniziale × quantità

Siano `s` le micro-unità in inventario presso la controparte, `L` e `H` le soglie, `a ≥ b ≥ c > 0` i tre prezzi. Si definisce il potenziale intero:

```
V(s) = min(s,L)*a + max(0,min(s,H)-L)*b + max(0,s-H)*c
```

Per uno scambio che porta l’inventario da `s` a `t`:

```
costo = abs(V(t) - V(s)) / 1.000.000
```

L’acquisto del paese diminuisce `s`; la vendita del paese lo aumenta. Si integra l’intero intervallo attraversato: un grande acquisto non può svuotare la controparte pagando tutto al prezzo iniziale più basso. Il prezzo è marginale, non un prezzo medio garantito per qualsiasi ordine.

Alle soglie il margine acquisto usa la fascia immediatamente sotto l’inventario attuale; il margine vendita quella immediatamente sopra. Quindi, a `s=L`, l’acquisto parte da `a` e la vendita da `b`; a `s=H`, rispettivamente `b` e `c`. Il margine acquisto non è mai inferiore al margine vendita. Alle soglie il segnale resta nella fascia di equilibrio (mancanza/eccedenza pari a zero).

### Esattezza e conservazione

La divisione avviene **una sola volta dopo l’integrazione**. Se il costo richiede frazioni della minima unità monetaria, lo scambio è rifiutato: nessun arrotondamento per fascia, esecuzione parziale, credito o quantità gratuita.

Il potenziale dipende esclusivamente dall’inventario corrente. Di conseguenza:
- spezzare un ordine in più ordini eseguibili non cambia il totale;
- comprare e rivendere la stessa quantità nello stesso mercato riporta ai saldi iniziali, anche attraversando le soglie;
- un percorso chiuso nell’inventario non genera denaro;
- i fondi disponibili possono comunque impedire passaggi intermedi: non è offerto credito per rendere equivalenti percorsi non eseguibili.

La garanzia riguarda il singolo mercato e la stessa risorsa. Trasformare merci tramite ricette o trasferirle tra mercati con prezzi strutturalmente diversi può generare un margine economico reale, pagato dalla controparte: non si promette l’assenza di ogni opportunità commerciale.

## Stato e riconciliazione

Stato **v8**, motore **market-curves-1**, slot browser `regno-mondiale.diagnostic.checkpoint.v8`. Envelope del checkpoint sempre versione 1; payload v1–v7 rifiutati senza migrazione silenziosa. Gli slot precedenti non sono cancellati.

La forma dei saldi e dei contatori resta quella del mercato precedente. Per ogni mercato e risorsa:

```
inventario = inventario iniziale - bought + sold
flusso monetario netto verso la controparte = (V(inventario iniziale) - V(inventario)) / SCALE
```

La liquidità della controparte è riconciliata con la somma di questi flussi; quella del paese con i flussi opposti di tutti i suoi mercati. Le scorte provinciali restano riconciliate con produzione, consumo produttivo, spedizioni, arrivi e acquisti/vendite. Non si valuta il vecchio volume cumulativo al prezzo marginale di oggi: sarebbe una rivalutazione contabile errata.

Il ledger resta di dimensione costante rispetto al numero degli scambi. Non è uno storico completo o un sistema anti-manomissione: come prima, non si ricostruisce cronologicamente tutta la partita. Il server continua ad accettare solo checkpoint dello scenario incluso.

## Preventivo puro e conferma

`quote_trade(state, province_id, resource_id, side, quantity)` valida lo stato e i permessi e restituisce:
- quantità, lato, inventario della controparte prima/dopo;
- costo integrato esatto;
- prezzi marginali prima/dopo, segnale di pressione, mancanza ed eccedenza in micro-unità;
- `executable` e motivi di insufficienza di fondi/scorte provinciali.

Quantità invalide, mercato/risorsa sconosciuti, province straniere, inventario della controparte negativo e importi non rappresentabili causano errore. Il preventivo non modifica clock, RNG, saldi, inventari o ledger e non prenota nulla.

HTTP: POST `/api/quote` con campi esatti `province_id`, `resource_id`, `side`, `quantity`; risposta `{state, quote}` ottenuta sotto lo stesso lock. Si applicano le protezioni same-origin/sessione/limiti già esistenti. Aggiornare l’attività della sessione non modifica lo stato simulato.

`trade(..., expected_cost=None)` ricalcola sempre costo, permessi, merci e liquidità. Se `expected_cost` è fornito deve essere un intero non negativo uguale al totale attuale; altrimenti errore atomico, senza eseguire nulla. I client headless precedenti possono ometterlo e ottenere l’esecuzione ai prezzi correnti; l’interfaccia lo invia sempre. Nel JSON HTTP un campo `expected_cost` presente non può essere null, booleano o float.

La UI richiede **Calcola preventivo** prima di **Conferma scambio**, mostra il totale integrato e i margini successivi, non soltanto un prezzo iniziale. Cambiare quantità/risorsa/lato/provincia, saldi o scorte invalida il preventivo; il semplice trascorrere del tempo senza variazioni materiali non lo invalida. Una modifica da un’altra scheda che cambia il costo viene rifiutata dal backend anche se non ancora visibile nel browser. Non c’è blocco o garanzia delle disponibilità tra preventivo e conferma.

Il totale monetario viene dal motore, non da un secondo simulatore JavaScript. La UI deriva soltanto le etichette/margini correnti da soglie e inventari; utilizza testo sicuro e conferma solo importi rappresentabili come interi JavaScript sicuri. I preventivi non sono parte dei checkpoint e vengono scartati dopo ripristino/cambiamenti rilevanti.

## Fixture riproducibile

Nuova fixture `data/scenarios/diagnostic-market-curves.json`, separata e sintetica. Mantiene produzione, linee concorrenti e giacimenti precedenti; dati storici e fixture v1–v4 invariati.

Alba Nord, cereali: inizialmente 20 t, soglie 10 e 30 t; prezzi 4,00 / 2,00 / 1,00 SOL per t. Comprare 15 t costa 40,00 SOL (10 t a 2 + 5 t a 4), lascia 5 t e segnala 5 t mancanti per uscire dalla scarsità. Rivendere le stesse 15 t rende esattamente 40,00 SOL. Vendere invece 20 t all’inventario iniziale rende 30,00 SOL e lascia 40 t, con eccedenza 10 t.

Farina: scorta iniziale 10 t, soglie 5/15 t, prezzi 7,00 / 3,50 / 1,75 SOL/t. Energia: scorta iniziale 10 MWh, soglie 5/15 MWh, prezzi 2,00 / 1,00 / 0,50 SOL/MWh. Fondi invariati: Alba e Bruma 1000 unità delle rispettive valute; controparte di Alba Nord 500 SOL. Nessuna risorsa o liquidità generata dall’attivazione delle curve.

## Verifiche e seguito

231 test automatici: 204 precedenti + 24 curve/preventivi e 3 HTTP. Coprono soglie e margini, ordini che attraversano una/due fasce, andata/ritorno in entrambi i sensi, partizionamento, rifiuto dell’arrotondamento, integrazione prima della divisione, liquidità/scorte finite, tipi/permessi, guardia sui preventivi obsoleti, purezza, riconciliazione, vecchi scenari a prezzo fisso, checkpoint, trasporti, produzione, proiezione, ripresa/realtime e 60 scambi pseudocasuali con conservazione.

Chromium reale a 390px e 1440px: preventivo e conferma, scarsità/eccedenza numeriche, ritorno ai saldi iniziali, invalidazione su modifiche al form e alle scorte, slot/ripristino, anteprima produttiva, assenza di overflow/errori JavaScript. Demo di 3650 giorni con ripresa deterministica. Browser smoke eseguito localmente, non incluso nella CI.

**Prossimo incremento proposto:** introdurre soggetti economici espliciti (almeno famiglie e imprese aggregate), con conti separati e flussi fisici/monetari tracciati, prima di consumi autonomi, salari, tasse e budget ministeriali. La domanda effettivamente eseguita dovrà essere finanziata da fondi esistenti e i consumi registrati in un ledger, non sostituiti da sparizioni di merce o redditi inventati.

## Aggiornamento: soggetti economici

Il nuovo [contratto dei soggetti economici](ECONOMIC_ACTORS.md) introduce scenario v6, stato/slot v9, conti e magazzini separati di famiglie/imprese, consumi effettivi e carenze. `actor_id` opzionale in quote/trade seleziona il partecipante senza cambiare la curva integrata; il conto del paese non copre spese private. I contratti precedenti rimangono disponibili, senza migrazione dei vecchi checkpoint.
