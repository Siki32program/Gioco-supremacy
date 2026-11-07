# Distribuzione finanziata delle riserve — contratto corrente

## Versioni e ambito

Scenario **v13**, stato **v16**, motore `public-distribution-1`, slot browser `regno-mondiale.diagnostic.checkpoint.v16`. Envelope v1 invariato; payload precedenti rifiutati senza migrazione. Gli scenari v2–v12 restano utilizzabili senza distribuzioni implicite. La nuova fixture di default `diagnostic-public-distribution.json` aggiunge soltanto un piano di distribuzione alla fixture ministeriale: dotazioni, contratti, aliquote, budget di procurement e piani privati restano invariati. Tutti i JSON precedenti sono preservati.

Sono aiuti **in natura** da scorte già acquistate, non merci create o redditi monetari inventati. Solo consegne locali nella provincia del dicastero. Non implementa spedizioni pubbliche interprovinciali, distribuzione agli arretrati, diritto automatico al sussidio, costi politici, modifiche dei budget, votazioni o nuove competenze costituzionali. Nessun bonus a consenso/produzione/salute deriva automaticamente dalla distribuzione.

## Politica di scenario

`public_distribution[ministry_id]` richiede un dicastero esistente e:

- `daily_budget`: tetto lordo giornaliero dei **servizi di distribuzione**, separato dal tetto di acquisto delle merci;
- `reserves`: scorta minima da conservare per ciascuna risorsa distribuibile;
- `deliveries[delivery_id]`: contratti e priorità di consegna.

Ogni consegna dichiara `household_id`, `resource_id`, `provider_id`, `daily_limit`, `lot_size`, `fee_per_lot`. Budget, riserve, limite e tariffa sono interi non negativi; lotto intero positivo. Booleani/float e campi mancanti/ignoti sono rifiutati. Una tariffa **esplicitamente zero** è valida; non esiste un default gratuito per un campo omesso.

La famiglia deve avere un bisogno positivo della risorsa e risiedere nella stessa provincia del dicastero. Il prestatore è un'impresa locale esplicita. Le risorse devono essere approvvigionabili dai contratti del dicastero; `reserves` contiene esattamente le risorse delle consegne. Non si possono duplicare coppie famiglia/risorsa nel medesimo piano. Piani diversi possono concorrere per lo stesso bisogno, che viene ricontrollato dopo ogni consegna.

Dicasteri e consegne sono ordinati per ID, non per l'ordine delle chiavi JSON o il controllo umano/AI. È una priorità deterministica dichiarata, **non** un razionamento equo, un'asta o un criterio demografico implicito. Gli altri paesi non ricevono risorse nascoste.

## Fase giornaliera e limiti

La distribuzione avviene **dopo** gli acquisti essenziali delle famiglie e **prima** del loro consumo. Produzione, imposte, acquisti pubblici, vendite private e acquisti essenziali mantengono il loro ordine precedente. La famiglia usa prima scorte proprie e mercato finanziato: l'aiuto copre solo il bisogno ancora mancante.

Per ciascuna consegna:

`shortfall = max(0, daily_need - household_stock)`

`available = min(shortfall, daily_limit, max(0, ministry_stock - protected_reserve))`

Si consegna il massimo multiplo di lotto compatibile con `available` e il residuo del budget di servizio. Il costo è il numero intero di lotti per `fee_per_lot`; niente arrotondamenti o cicli per micro-unità. Con tariffa zero, il limite finanziario non restringe i lotti; restano tutti i vincoli fisici e quantitativi.

Non si recuperano i bisogni insoddisfatti dei giorni precedenti, non si accumulano merci in casa oltre il fabbisogno corrente e non si preleva la riserva protetta. Lotto troppo grande, fondi insufficienti o magazzino vuoto possono lasciare carenze reali. Le consegne successive ricontrollano il nuovo inventario della famiglia: nessun doppio aiuto da dicasteri concorrenti.

Il residuo finanziario è fissato a `min(distribution_budget, treasury.cash)` all'inizio di ciascun dicastero. Si sottrae il costo **lordo** di ogni servizio, senza ripristinare il plafond con la relativa ritenuta. Nessun anticipo, credito o prelievo dal conto diagnostico del mercato. I dicasteri successivi vedono la cassa effettiva rimasta. Il budget inutilizzato non si accumula come ulteriore autorizzazione.

## Trasferimento e servizio

In un unico passo del dispatcher:

1. la merce esce dal magazzino pubblico;
2. entra nel magazzino della famiglia, registrata in `public_aid`;
3. la tesoreria paga la tariffa all'impresa di servizio;
4. l'impresa registra `distribution_received` lordo e versa subito l'imposta dovuta sulla base cumulativa;
5. il consumo ordinario usa le scorte così aggiornate e registra la carenza residua.

L'aiuto in natura non è un salario o un incasso monetario tassabile della famiglia. I compensi di servizio sono invece incassi lordi dell'impresa: la base diventa `sum(received) + operating_received + public_received + distribution_received`, conservando le frazioni fiscali fra fonti diverse e salvataggi.

Il servizio è definito dalla **consegna reale locale** eseguita, non da un pagamento senza prestazione. Non si simula ancora una capacità logistica autonoma del prestatore in lavoratori/veicoli: i limiti quantitativi sono quelli dichiarati nei contratti. Non si utilizzano né si aggirano tratte interprovinciali, perché ogni destinatario e prestatore è nella stessa provincia del deposito. Un eventuale trasporto fra province richiederà un incremento separato con tempi e capacità.

La distribuzione riduce le scorte del dicastero: l'obiettivo di procurement limita il **magazzino corrente**, non gli acquisti di tutta la partita. Sono possibili rifornimenti successivi fino al target, soltanto se fornitore, budget e tesoreria li consentono. Il limite cumulativo di acquisto è aggiornato con le quantità effettivamente distribuite; non si presume più che tutta la merce acquistata sia ancora in deposito.

## Ledger, validazione e persistenza

Ogni attore possiede `public_aid` per risorsa e `distribution_received` monetario. Le famiglie riconciliano scorte e consumi includendo gli aiuti, non una seconda compravendita al mercato. I prestatori riconciliano cassa e imposte includendo i nuovi compensi.

`state.distributions[mid]` contiene:

- `distributed` cumulativo per tutte le risorse;
- `spent` e `last_spent` dei servizi;
- per consegna: `quantity`, `paid`, `last_quantity`, `last_paid`, `last_shortfall`.

I campi dell'ultimo giorno vengono azzerati o ricalcolati ogni giornata, anche senza consegne. I cumulati e gli arretrati di carenza delle famiglie non vengono cancellati. Al giorno zero non esistono consegne o costi di distribuzione.

La riconciliazione pubblica è:

`treasury.cash = wage_tax_received + receipts_tax_received - procurement_paid - distribution_paid`

`ministry_stock = goods_procured - goods_distributed`

Validazione: ID/tipi stretti, lotti, corrispondenza esatta tariffa/pagamenti, bisogni e limiti giornalieri/cumulativi, budget lordi, riconciliazione delle quantità uscite con aiuti ricevuti e dei costi con ricavi dei prestatori, magazzini ministeriali e imposte. I ledger aggregati non costituiscono replay autenticato di ogni scorta o priorità precedente; questi vincoli temporali sono applicati dal dispatcher e verificati nei test. Il checksum resta integrità, non autenticazione.

L'anteprima usa una copia dello stesso dispatcher e distingue acquisti lordi, variazioni nette dei depositi, quantità distribuite, aiuti alle famiglie, costi e cassa pubblica. Non scambia una diminuzione del deposito per una consegna di procurement negativa. La UI mostra destinatari, riserve, lotti, tariffe, prestatore, carenza prima dell'aiuto, ultimo eseguito e cumulati. Non aggiunge comandi per cambiare politiche o creare trasferimenti arbitrari.

## Fixture riproducibile

Alba Food conserva almeno **0,1 t** di farina. Può distribuire alle famiglie locali al massimo **0,5 t/giorno**, lotto **0,1 t**, costo **0,01 SOL/lotto**, prestatore Alba Services, tetto dei servizi **0,10 SOL/giorno**.

- Giorni 1–34: scorte proprie e acquisti privati coprono il fabbisogno; nessun aiuto o costo di distribuzione. La riserva pubblica raggiunge 1 t con gli acquisti già finanziati.
- Giorno 35: il mercato non copre più il bisogno. Consegna **0,5 t** per **0,05 SOL** di servizio; la famiglia consuma quella quantità e resta una carenza di 0,5 t. Deposito pubblico 0,5 t.
- Giorno 36: consegna **0,4 t** per **0,04 SOL**. Il deposito scende alla riserva protetta di 0,1 t; resta una carenza reale di 0,6 t.
- Giorno 37 e seguenti: nessuna ulteriore consegna, riserva protetta intatta. Aiuti cumulati **0,9 t**, servizi **0,09 SOL**. Nessun rifornimento o soccorso monetario nascosto.

## Verifiche e seguito

Suite precedente conservata su fixture esplicite. Test su scorte proprie/acquisti precedenti, carenze e lotti, fondi/merci insufficienti, riserva protetta, tariffe zero esplicite, ritenute dei prestatori e assenza di riciclo per aggirare il tetto, destinatari e dicasteri concorrenti, rifornimenti dopo distribuzione, ordine JSON, fisica/moneta, AI, anteprima, realtime, save e replay deterministico 3650 giorni. Solver confrontato con 600 oracoli esaustivi e grandi quantità. HTTP sul nuovo default e rifiuto di politiche/aiuti arbitrari.

Prossimo incremento proposto: **trasporto delle riserve pubbliche fra province**, usando tratte, capacità e tempi espliciti già presenti nel motore, senza teletrasporto o nuove competenze politiche implicite.

## Aggiornamento: trasporto pubblico interprovinciale

Il [contratto corrente](PUBLIC_FREIGHT.md) introduce scenario v14, stato/slot v17, viaggi domestici finanziati e capacità condivise. I depositi destinatari possono distribuire risorse previste da piani inbound senza contratti di procurement fittizi, ma solo dopo l’arrivo. I limiti alle sole risorse di acquisto nelle sezioni precedenti descrivono l’incremento v13. Nessuna migrazione dei checkpoint.
