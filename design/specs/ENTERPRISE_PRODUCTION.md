# Produzione delle imprese — enterprise-production-1

## Ambito

Le linee manifatturiere possono essere assegnate esplicitamente a imprese dello scenario. Input e output appartengono al loro magazzino, e i costi operativi sono sostenuti dal loro conto. Le linee non assegnate conservano il precedente magazzino provinciale. Le estrazioni primarie restano nel modello provinciale: questa estensione riguarda soltanto la manifattura.

Non esiste un comando per cambiare la proprietà durante la partita. L’assegnazione è un dato immutabile della fixture, non una nazionalizzazione/privatizzazione o una nuova competenza del sovrano. Attivazione, sospensione e priorità restano controlli diagnostici, non direttive politiche su imprese private. Salari, occupazione, tasse, acquisti/vendite automatici e bilanci ministeriali non sono ancora implementati.

## Scenario v7 e stato v10

`scenario-v7.schema.json` estende v6 con la mappa obbligatoria:

```
enterprise_production[province_id][recipe_id] = {
    actor_id: ID impresa titolare,
    fee_per_batch: costo operativo intero non negativo,
    fee_recipient_id: ID impresa destinataria dei servizi
}
```

La provincia e la linea manifatturiera devono esistere. Titolare e destinatario devono essere **imprese distinte della stessa provincia**: non famiglie, non paesi, non soggetti esteri. Questo mantiene il pagamento nella stessa valuta. Booleani, float e costi negativi sono rifiutati. Il costo zero è ammesso esplicitamente, senza richiedere liquidità per quella voce. Linee/province assenti dalla mappa rimangono provinciali; non vengono creati impianti o capacità aggiuntive.

La voce rappresenta un corrispettivo sintetico per servizi produttivi, non una tassa o uno stipendio. Il destinatario è esplicito: il denaro non scompare in un costo astratto. La tariffa è in unità monetarie minime per lotto intero, con la convenzione del laboratorio di 100 unità minime per unità della valuta. Non è un prezzo storico calibrato.

Stato **v10 / enterprise-production-1**. Ogni soggetto aggiunge mappe esatte su tutte le risorse `production_consumed`, `production_produced` e scalari interi non negativi `operating_paid`, `operating_received`. I consumi delle famiglie (`consumed`) restano separati dagli input delle ricette.

Slot `regno-mondiale.diagnostic.checkpoint.v10`. Envelope versione 1 invariato; payload v1–v9 rifiutati senza migrazione automatica, slot precedenti non cancellati. Motore compatibile con scenari v2–v7: quelli precedenti non ricevono assegnazioni implicite. Vecchi schemi, fixture e dati storici preservati.

## Pianificazione della giornata

L’ordine generale resta consegne → produzione/estrazione → consumi domestici → giorno completato. Nella produzione di ogni provincia:

1. Si copiano le scorte di apertura provinciali e di ogni soggetto, la loro liquidità e la capacità infrastrutturale condivisa.
2. Si ordinano tutte le linee per priorità, poi estrazione prima della manifattura ai pareggi, infine ID stabile, come prima.
3. Una linea assegnata usa soltanto input e liquidità del titolare. I lotti sono limitati da attività, capacità nominale, infrastrutture, input propri e `liquidità disponibile // costo per lotto` quando il costo è positivo.
4. Si riservano solo risorse/capacità/costi dei lotti realmente eseguibili. Una linea bloccata o sospesa non prenota budget inutilizzato e non paga.
5. Output fisici e incassi operativi vengono accreditati **alla fine del ciclo produttivo provinciale**. Nessuna cascata di merci o di incassi nello stesso giorno: un’impresa destinataria dei servizi può finanziare altre linee con questi nuovi incassi soltanto dal giorno successivo.

Più linee della stessa impresa condividono scorte e liquidità di apertura. Imprese differenti e linee provinciali non condividono input o conti, ma competono per le stesse infrastrutture. Dare priorità a una linea provinciale può impedire la produzione dell’impresa e viceversa; la proprietà non dà una priorità nascosta.

Se una linea si ferma per carenza di denaro o input, non riceve credito, sussidi, input pubblici o acquisti automatici. Non accumula lotti da recuperare. Un acquisto esplicito sul mercato locale può rifornire l’impresa, pagato con i suoi fondi; i costi e le disponibilità vengono verificati nuovamente. Per vendere il prodotto bisogna selezionare l’impresa, non il paese. La logistica resta sul magazzino provinciale: trasporti privati e trasferimenti diretti tra soggetti non sono ancora disponibili.

## Contabilità e conservazione

I contatori di produzione provinciali `batches`, `last_day_batches`, `consumed` e `produced` rimangono **territoriali**, includendo anche le linee delle imprese. Le scorte `production.stocks` rimangono invece del magazzino provinciale. La UI chiarisce questa distinzione: non è corretto dedurre il saldo provinciale sottraendo indiscriminatamente tutti gli input territoriali.

Per un soggetto:

```
scorte = iniziali + acquisti - vendite - consumi domestici
         - input produttivi propri + output produttivi propri
cash = iniziale - pagamenti mercato + incassi mercato
       - costi operativi pagati + corrispettivi operativi ricevuti
```

Input/output e corrispettivi produttivi attesi sono ricostruiti dai lotti cumulativi delle linee assegnate, usando quantità delle ricette e tariffa dello scenario. Devono coincidere esattamente con i ledger dei soggetti. Il costo pagato da ogni impresa ha un incasso uguale presso il destinatario configurato. Il mercato e il conto del paese non sono coinvolti nel pagamento dei servizi.

Per il saldo provinciale si considerano soltanto input/output delle linee provinciali e dell’estrazione, più i precedenti flussi di trasporto e compravendita del paese. I contatori territoriali sono comunque validati su tutte le linee, così come i limiti infrastrutturali condivisi. Non si sommano due volte gli output presenti nei magazzini delle imprese.

La conservazione fisica complessiva comprende scorte provinciali, private, controparti, merci in transito e consumi domestici registrati, correggendo gli input/output delle trasformazioni. I pagamenti operativi spostano denaro esistente, non ne emettono. La validazione resta contabile, non un replay anti-manomissione dell’intera storia della partita.

## Anteprima e pannello

Nessuna nuova API di comando: le assegnazioni sono nello scenario e i comandi di mercato/direttiva mantengono la propria semantica. L’anteprima pura calcolata dal dispatcher espone per ciascun soggetto variazione del conto, costi pagati/ricevuti e output produttivi previsti, oltre a consumi domestici e variazioni delle scorte già disponibili.

Il pannello mostra titolare, destinatario e tariffa per lotto sulle linee assegnate; le schede delle imprese espongono input/output propri e corrispettivi cumulativi. Il riepilogo della farina prodotta include tutta la produzione territoriale, anche se la merce rimane privata. I preventivi di mercato si invalidano dopo variazioni dei saldi o degli inventari produttivi, come prima.

## Fixture riproducibile

Nuova fixture separata `diagnostic-enterprise-production.json`:

- **MILLING** in Alba Nord assegnata a `ALBA_ENTERPRISE`, ora denominata Impresa molitoria di Alba Nord.
- Dotazione esplicita: 200 SOL, 10 t cereali e 2 MWh energia.
- Servizi: 0,10 SOL per lotto a `ALBA_SERVICES`, impresa locale distinta con saldo iniziale zero.
- **SECOND_MILLING** rimane provinciale. Capacità MILL condivisa: 5 lotti/giorno.
- Famiglie, miniera e mercati mantengono i parametri della fixture precedente; la nuova dotazione d’impresa non modifica i file storici.

Primo giorno con priorità di default: il mulino produce 5 lotti, consuma dal proprio magazzino 5 t cereali e 0,5 MWh, riceve 4 t farina e paga 0,50 SOL. Il conto scende a 199,50 SOL, quello dei servizi sale a 0,50 SOL. Le scorte provinciali di Alba Nord e il conto del paese rimangono invariati. La farina si vende solo scegliendo l’impresa nel form di mercato.

Dopo due giorni l’impresa ha esaurito i propri cereali, prodotto 8 t farina e pagato 1 SOL; dal terzo giorno la linea si arresta e l’altra può usare la capacità liberata. Un acquisto finanziato di cereali permette la ripresa dal ciclo successivo. Le famiglie non consumano automaticamente questa farina privata, né quella provinciale.

## Verifiche e prossimo passo

273 test complessivi: 253 precedenti, 19 test della produzione d’impresa e 1 integrazione HTTP aggiuntiva. Il test HTTP del primo giorno è aggiornato alla nuova fixture e verifica l’accredito privato, non pubblico. Copertura: risorse proprie, costi finanziati e trasferimenti, capacità condivisa, priorità, lotti limitati dalla cassa, assenza di salvataggi finanziari impliciti, acquisto/ripresa e vendita output, sospensione, più linee dello stesso titolare, nessuna cascata fisica/monetaria, tariffe zero, configurazioni errate, ledger alterati, simmetria rispetto al controllo umano/AI, preview pura, checkpoint/realtime e conservazione complessiva.

Chromium locale a 390px e 1440px: titolare/tariffa, anteprima di conto/output, primo giorno produttivo, vendita privata senza addebito pubblico, salvataggio/ripristino dei costi, concorrenza tramite priorità, nessun overflow o errore JavaScript. Demo 3650 giorni con ripresa deterministica, validazione delle fixture precedenti e correnti, audit dei dati storici e sintassi JS.

**Prossimo incremento proposto:** salari esplicitamente finanziati da imprese verso famiglie, con fabbisogno di lavoro e contratti sintetici dichiarati nello scenario, senza emissione automatica di redditi. Non si deducono da questo laboratorio diritti di proprietà, legislazione del lavoro o poteri ministeriali; tasse e bilanci pubblici richiedono ancora un modello distinto.

## Aggiornamento: lavoro e salari

Il contratto corrente [Lavoro e salari finanziati](FUNDED_EMPLOYMENT.md) aggiunge scenario v8, stato/slot v11, capacità lavorativa condivisa e paghe per lotto da imprese a famiglie. Il budget d’impresa copre insieme servizi e salari; il conto del paese non finanzia le retribuzioni. Nessuna migrazione automatica dei checkpoint precedenti o modifica politica dei contratti.
