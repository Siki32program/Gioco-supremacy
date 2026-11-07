# Imposte alla fonte e tesoreria separata — contratto corrente

## Versioni e ambito

Scenario **v11**, stato **v14**, motore `fiscal-treasury-1`, slot browser `regno-mondiale.diagnostic.checkpoint.v14`. Envelope salvataggi v1 invariato; payload precedenti rifiutati senza migrazione automatica. Scenari v2–v10 ancora supportati, con aliquote implicite **zero** e tesorerie vuote: nessuna fiscalità aggiunta retroattivamente alle vecchie fixture.

Default demo e pannello: `data/scenarios/diagnostic-fiscal-treasury.json`. Stesse dotazioni iniziali, prezzi, contratti, piani di famiglie e imprese della fixture v10; aggiunge solo aliquote fiscali esplicite. I file JSON precedenti restano intatti. Il pannello può ancora avviare le fixture precedenti con `--scenario diagnostic-enterprise-trading.json` o `--scenario diagnostic-household-purchases.json`.

È il primo conto fiscale conservativo, **non un bilancio pubblico completo**. Non implementa ministeri, approvazione parlamentare, decreti fiscali, spesa, sussidi, credito, debito, insolvenza fiscale, IVA, deduzioni, profitti imponibili, cambio valuta o nuovi poteri del sovrano. Le aliquote sono dati immutabili dello scenario, non controlli politici disponibili al giocatore.

## Politica dichiarata e giurisdizione

`fiscal_policy[country_id]` richiede esattamente gli ID di tutti i paesi, compresi quelli AI. Ogni paese specifica:

- `wage_rate_bps`: imposta sui salari lordi ricevuti dalle famiglie;
- `enterprise_receipts_rate_bps`: imposta sugli **incassi lordi**, non sugli utili, ricevuti dalle imprese per vendite di merci e servizi operativi.

Aliquote intere da 0 a 10000 punti base (100 bps = 1%); booleani, float, campi ignoti e paesi mancanti/estranei sono rifiutati. Aliquote 0% e 100% sono ammesse.

La giurisdizione è il `sovereign_country_id` della provincia del soggetto. La regola è identica per giocatore e AI e non dipende dal paese selezionato, dall'ordine JSON o dalla controparte. Non simula residenza individuale, beneficiari esteri o regimi d'occupazione: è un'attribuzione territoriale esplicita del laboratorio attuale. Ogni incasso resta nella valuta locale del paese; non si aggregano le tesorerie di valute diverse in un saldo pubblico spendibile.

Non sono imponibili risparmi iniziali, inventari, acquisti, incassi del paese o della controparte di mercato astratta, vendite manuali delle famiglie o trasferimenti inesistenti. La controparte di mercato non è un'impresa privata con ID fiscale nel modello attuale. Un'impresa paga sugli incassi anche se sostiene costi maggiori e perde denaro: **nessuna pretesa di essere un'imposta sul profitto**. Vendere e ricomprare non genera rimborsi.

## Calcolo cumulativo esatto

Per ciascun soggetto e ciascuna categoria:

`imposta_cumulata = (base_cumulata * aliquota_bps) // 10000`

Il prelievo corrente è la differenza fra imposta cumulata dovuta e già pagata. Le basi sono i ledger lordi già riconciliati:

- famiglie: `wages_received`;
- imprese: `sum(received.values()) + operating_received`.

Le due basi non si mescolano e i contribuenti non vengono aggregati prima dell'arrotondamento. Le frazioni di centesimo restano nella base cumulativa; non vengono azzerate alla fine della giornata o al salvataggio. Suddividere una vendita o riprendere un checkpoint non cambia il tributo totale a parità di incassi. L'arrotondamento all'intero inferiore è una regola fiscale esplicita, distinta dall'esattezza al centesimo del prezzo commerciale: nessun prezzo del mercato viene arrotondato.

Con aliquote fino al 100%, l'incremento d'imposta non supera il nuovo incasso lordo. Non si recuperano arretrati dai vecchi risparmi, non si creano debiti fiscali e non si riduce silenziosamente una somma dovuta in base alla liquidità. Un'incoerenza interna genera errore, non condono o moneta.

## Punti di applicazione e flussi

Ordine giornaliero:

1. Consegne.
2. Acquisti industriali, con le regole esistenti.
3. Produzione e regolamento lordo di servizi e salari.
4. Trattenute su servizi e salari, **prima** di vendite industriali e acquisti delle famiglie.
5. Vendite industriali, con trattenuta immediata su ogni incasso.
6. Acquisti essenziali e consumo delle famiglie.

Il motore di produzione separa già cassa disponibile e incassi in entrata: salari e servizi ricevuti non possono finanziare altre linee nella stessa fase produttiva. Gli incassi lordi sono quindi ancora disponibili al confine della fase, quando vengono tassati. Nessun comando pubblico può intercalarsi nel dispatcher o utilizzare uno stato intermedio non tassato. I pagamenti del datore/committente restano **lordi**, la cassa finale del destinatario è netta. Nessun costo fiscale aggiuntivo viene addebitato al pagatore.

Ogni vendita privata al mercato, manuale o automatica, prima regola il corrispettivo lordo secondo la curva e poi trasferisce il prelievo dal venditore alla tesoreria. Le vendite manuali possono generare entrate anche al giorno zero: non è un tributo sul tempo trascorso. Il mercato paga il lordo, non il netto.

Il preventivo puro espone `cost` lordo, `withholding` e `net_receipt`. `expected_cost` continua a controllare il **lordo**; autorizzazione territoriale, scorte, liquidità della controparte e atomicità rimangono invariate. La UI mostra chiaramente lordo, imposta e netto. Le altre transazioni hanno trattenuta zero.

## Tesoreria e riconciliazione

Ogni paese ha `state.treasury[country_id]` con:

- `cash`;
- `wage_tax_received`;
- `receipts_tax_received`.

La tesoreria parte da **zero**: il saldo già esistente in `market.cash` non viene copiato, rinominato o duplicato. Quest'ultimo resta un conto diagnostico per gli scambi del paese, non la nuova tesoreria. Nessun metodo/API permette di spendere le entrate, trasferirle a quel conto o modificare le aliquote.

Ogni soggetto ha `wage_tax_paid` e `receipts_tax_paid` cumulativi. La cassa privata viene riconciliata con i ledger lordi di scambi, produzione, servizi e salari, **meno** queste imposte. Per il paese, `cash` è esattamente la somma delle due entrate, che coincidono con la somma delle imposte dovute dai soggetti nella giurisdizione. Tipi/chiavi stretti e aliquote ricostruiscono il dovuto dalle basi, non da un importo fiscale liberamente dichiarato.

Le imposte non toccano merci, riserve, prezzi o ledger lordi della controparte. Conservazione verificata per valuta: denaro privato + controparti + conti diagnostici + tesorerie resta invariato. Nessuna emissione o sparizione. Il checksum dei checkpoint resta integrità, non autenticazione della storia.

Non ci sono contatori fiscali “ultimo giorno” ambigui dopo uno scambio manuale: l'anteprima espone differenze dei cumulati per il prossimo giorno e `treasury_delta` per paese. I saldi pubblici e le aliquote sono mostrati separatamente per valuta; l'anteprima presenta salari/incassi lordi, imposte e variazioni nette senza mutare stato o RNG.

## Esempio della fixture

Entrambi i paesi hanno 10% sui salari e 5% sugli incassi industriali. Bruma non riceve redditi imponibili nella dotazione corrente, quindi la sua tesoreria rimane vuota: nessun bonus per l'AI.

Giorno 1 ad Alba:

- salari lordi 5 SOL → imposta 0,50 SOL → famiglie 100 → **104,50 SOL**;
- servizi lordi 0,50 SOL → imposta 0,02 SOL, con frazione conservata → servizi **0,48 SOL**;
- vendita industriale lorda 10,50 SOL → imposta 0,52 SOL → impresa **204,48 SOL** dopo costi e vendita;
- tesoreria **1,04 SOL** = 0,50 salari + 0,54 incassi;
- conto diagnostico del paese invariato.

Giorno 2: cumulati 1 SOL di imposta salariale, 1,05 SOL di imposta sulle vendite dell'impresa e 0,05 SOL sui servizi. Tesoreria totale **2,10 SOL**. Le frazioni del giorno precedente non sono state perse.

Vendita manuale di 1 t farina dopo il primo giorno: lordo 3,50 SOL, prelievo incrementale 0,18 SOL, netto 3,32 SOL. Il prelievo è 0,18 e non sempre il 5% troncato del singolo ordine, perché include la frazione cumulata precedente.

## Verifiche e seguito

Suite precedente preservata sulle rispettive fixture esplicite. Test su 0%/100%, assenza di reddito, incassi in perdita, servizi e vendite nella stessa base, frazioni cumulative, ordine spezzato e checkpoint, ritenuta manuale al giorno zero, lordo/netto e guardia del preventivo, finanziamento dei consumi al netto, paesi e valute differenti, simmetria AI, conservazione, preview pura, realtime, replay deterministico 3650 giorni e alterazioni di aliquote/saldi/ledger. 600 confronti interi su basi grandi per i prelievi incrementali. HTTP sul nuovo default e rifiuto di comandi fiscali/spese non implementati.

Prossimo incremento proposto: **budget ministeriali e prime spese pubbliche finanziate**, con limiti, destinatari e prestazioni espliciti, mantenendo distinta la configurazione diagnostica dalle competenze politiche ancora da definire. Nessun ministero o potere di spesa viene anticipato in questo incremento.

## Aggiornamento: spesa pubblica finanziata

Il [contratto corrente](MINISTERIAL_PROCUREMENT.md) introduce scenario v12, stato/slot v15, budget di scenario e acquisti pubblici con consegne reali. La tesoreria sottrae le uscite e i fornitori dichiarano incassi pubblici tassati. Nessuna migrazione dei vecchi checkpoint; fixture precedenti senza spese implicite. Le assenze di spesa descritte sopra riguardano il precedente incremento fiscale.
