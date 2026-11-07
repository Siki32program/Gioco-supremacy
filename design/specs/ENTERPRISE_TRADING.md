# Scambi autonomi delle imprese — contratto corrente

## Ambito e compatibilità

Scenario **v10**, stato **v13**, motore `enterprise-trading-1`, slot browser `regno-mondiale.diagnostic.checkpoint.v13`. Envelope di persistenza v1 invariato: i payload precedenti sono rifiutati, non migrati. Gli scenari v2–v9 restano supportati senza introdurre piani impliciti; gli schemi e le fixture precedenti restano intatti.

Default demo e pannello: `data/scenarios/diagnostic-enterprise-trading.json`. Stesse dotazioni, prezzi, fabbisogni, capacità e contratti della fixture degli acquisti essenziali; aggiunge soltanto il piano di Alba Enterprise. Per riprodurre il laboratorio precedente: `python -m web.server --scenario diagnostic-household-purchases.json`.

È un laboratorio economico sintetico, non una campagna mondiale completa né una nuova competenza politica del sovrano sulle imprese private. Nessuna tassa, credito, valuta creata, migrazione, approvvigionamento estero o rifornimento gratuito del mercato.

## Piano immutabile nello scenario

`enterprise_trading[actor_id]` richiede:

- `daily_budget`: spesa massima giornaliera complessiva per gli input, intero non negativo in unità monetarie minori;
- `cash_reserve`: soglia sotto cui gli acquisti autonomi non possono portare il conto;
- `purchases`: lista ordinata con `resource_id`, `target_stock` (obiettivo di inventario, non quantità da comprare ogni giorno), `lot_size`, `max_unit_price`;
- `sales`: lista ordinata con `resource_id`, `reserve_stock` (inventario da non vendere), `daily_limit`, `lot_size`, `min_unit_price`.

Quantità in micro-unità; prezzi marginali in centesimi per unità intera. Obiettivi/riserve/limiti possono essere zero; lotto e prezzo devono essere positivi. Booleani e float non sono interi accettabili. Solo imprese esistenti; acquisti esclusivamente di input e vendite esclusivamente di output delle ricette assegnate all'impresa. Risorse uniche e disgiunte fra le due liste: niente strategia autonoma compra/rivendi sulla stessa risorsa. Liste vuote e piano complessivo vuoto sono validi.

La riserva di cassa vincola **solo gli acquisti**, non è un deposito vincolato o una garanzia di pagamento dei salari/servizi. La riserva di scorte vincola **solo le vendite autonome**, non la produzione o i controlli manuali diagnostici. Nessun comando API modifica i piani privati.

## Ordine giornaliero

1. Consegne già finanziate.
2. Acquisti degli input delle imprese.
3. Produzione e relativi pagamenti di servizi e salari secondo i contratti esistenti.
4. Vendite delle eccedenze delle imprese.
5. Acquisti essenziali delle famiglie.
6. Consumo delle famiglie e avanzamento del contatore dei giorni.

In ciascuna fase autonoma le imprese sono ordinate per ID, indipendentemente dal controllo umano/IA e dall'ordine delle chiavi JSON. La priorità delle risorse è l'ordine esplicito della lista. È una regola diagnostica deterministica, **non** un'asta o una promessa di ripartizione equa. La precedenza di fase fra approvvigionamenti industriali e domanda delle famiglie è esplicita; in futuro occorrerà progettare una politica distributiva se desiderata.

La disponibilità per gli acquisti è `min(daily_budget, max(0, cash-cash_reserve))`. Si copre soltanto `max(0,target_stock-stock)`; niente acquisto fino a colmare automaticamente un budget residuo. Si vende al massimo `min(daily_limit,max(0,stock-reserve_stock))`. Il saldo residuo condiviso viene aggiornato dopo ogni acquisto, e scorte/liquidità della controparte dopo ogni operazione. Budget inutilizzato non si accumula. Gli incassi delle vendite possono finanziare gli acquisti **dal giorno successivo**, non retroattivamente; la controparte può usare i proventi degli acquisti già conclusi per pagare le vendite della fase seguente.

Il mercato è sempre quello locale già configurato nella provincia del soggetto. Mercato/risorsa assente, scorte o liquidità insufficienti, prezzi fuori limite, lotti incompatibili o costo non esatto possono ridurre o azzerare lo scambio, non creano merci o debito. Non si inventano ordini di trasporto o nuove controparti.

## Prezzi e solver esatto

Gli acquisti riusano `choose_purchase`; le vendite usano `choose_sale`. Entrambi scelgono il **massimo multiplo di lotto fattibile** senza superare i vincoli, integrando la curva tramite `inventory_value_numerator`. Il cap di acquisto e il floor di vendita valgono per **ogni prezzo marginale attraversato**, non solo per il prezzo medio.

Per una vendita terminante esattamente sulla soglia conta il prezzo immediatamente **sotto** lo stock finale; per l'acquisto conta quello immediatamente **sopra** lo stock finale. Si esaminano al massimo tre fasce affini. Per ogni fascia, limiti di quantità, liquidità e prezzo delimitano gli interi candidati; gcd e inverso modulare risolvono l'esatta rappresentabilità in centesimi. Nessun ciclo proporzionale al numero di micro-lotti, arrotondamento, tolleranza o ricerca binaria basata su una falsa monotonicità della divisibilità.

Il commit usa lo stesso `_settle_trade_in_place` del mercato manuale. Non cambia quote, guardia `expected_cost`, autorizzazione territoriale o atomicità dei comandi manuali. Le transazioni automatiche pianificano una quantità parziale **prima** di eseguire lo scambio.

## Contabilità, anteprima e persistenza

Ogni soggetto possiede quattro mappe cumulative `firm_bought`, `firm_paid`, `firm_sold`, `firm_received`, e le corrispondenti `last_firm_*`. Inizializzate a zero per tutte le risorse; le mappe dell'ultimo giorno vengono azzerate alla fase pertinente di ogni giornata completata. Gli scambi manuali alimentano soltanto i ledger generali già esistenti, non questi sottoinsiemi automatici.

Validazione: chiavi/tipi stretti, risorse configurate, soggetti autorizzati, lotti, coppie quantità/importo, sottoinsiemi dei ledger generali/cumulativi, limiti giornalieri e cumulativi, budget e bounds monetari dei prezzi. Giorno zero e risorse senza piano non ammettono movimenti automatici. La riconciliazione generale di cassa, scorte, produzione, salari e controparti resta obbligatoria. Questi sono vincoli contabili necessari, **non** replay autenticato della sequenza storica: i soli aggregati non provano il rispetto di ogni precedente riserva o prezzo marginale. Il runtime li applica all'esecuzione; il checksum non è autenticazione.

L'anteprima usa lo stesso dispatcher su copia, non modifica tempo, risorse o RNG. Espone i quattro flussi lordi dell'ultimo giorno, anche quando acquisti, produzione e vendite compensano la variazione netta di magazzino. Il pannello mostra piano, lotti, riserve, limiti, ultimo scambio e cumulati, senza introdurre pulsanti di controllo politico sulle imprese.

## Fixture riproducibile

Impresa Alba: budget input 12 SOL/giorno, riserva cassa 20 SOL; obiettivi 10 t grano e 2 unità energia, lotti 1, cap rispettivamente 4 e 2 SOL. Farina: riserva 1 t, limite vendita 5 t/giorno, lotto 1 t, minimo 1,75 SOL/t.

- Giorno 1: gli input iniziali bastano, quindi nessun acquisto. Cinque lotti di produzione consumano 5 t grano e 0,5 energia, producono 4 t farina, pagano 5 SOL di salari e 0,50 SOL di servizi. Vende 3 t farina per 10,50 SOL e ne conserva 1 t. Conto impresa 200 → **205 SOL**. Il paese non finanzia nulla.
- Giorno 2: compra 5 t grano per 10 SOL; il deficit energia è 0,5, inferiore al lotto 1, quindi non compra energia. Produce ancora 4 t farina e vende 4 t per 10,50 SOL attraversando la soglia di eccedenza. Conto finale **200 SOL**.
- Giorno 3: compra 5 t grano e 1 energia per 11 SOL. La domanda essenziale delle famiglie inizia dopo l'esaurimento delle loro scorte proprie. La disponibilità e i prezzi riflettono le vendite industriali reali, non un rifornimento gratuito.
- A lungo termine gli input del mercato restano finiti: quando mancano, la produzione si ferma; nessuna garanzia artificiale di equilibrio o di attività perpetua.

## Verifica e prossimo incremento

Test del solver contro 600 oracoli esaustivi, soglie esatte, quantità enormi, budget condiviso, prezzi massimi/minimi, riserve, lotti, target non cumulativi, controparti prive di fondi/merci, mercati assenti, imprese concorrenti e ordine stabile, simmetria giocatore/IA, conservazione, checkpoint, realtime, anteprima e ledger/configurazioni alterati. Test HTTP sul nuovo default; la suite HTTP precedente continua sulla sua fixture v9 esplicita.

Prossimo incremento proposto: primi conti fiscali conservativi, separando imposte esplicite e tesoreria pubblica dai conti privati, prima di budget ministeriali e decisioni politiche. Aliquote e competenze devono essere dichiarate, non dedotte da questi controlli diagnostici.

## Aggiornamento: fiscalità alla fonte

Il [contratto corrente](FISCAL_TREASURY.md) introduce scenario v11, stato/slot v14 e la nuova fixture di default: trattenute sui salari e sugli incassi lordi delle imprese, tesorerie separate e previsioni lordo-imposte-netto. Le vecchie fixture restano senza imposte; nessuna migrazione dei checkpoint. Le dichiarazioni di assenza di fiscalità nelle sezioni precedenti descrivono quegli incrementi storici.
