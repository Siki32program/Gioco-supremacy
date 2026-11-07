# Acquisti essenziali delle famiglie — household-purchases-1

## Ambito

Le famiglie possono acquistare autonomamente il fabbisogno essenziale mancante per il consumo della giornata, usando esclusivamente i propri fondi e un mercato locale finito. Il ciclo collega redditi, prezzi, scorte e consumo: un salario consente di pagare, ma non crea merci né garantisce che siano disponibili o convenienti.

I piani sono dati immutabili dello scenario, non ordini del sovrano sui bilanci privati. Nessuna API di modifica dei piani, tassa, sussidio, credito o trasferimento implicito dal paese. Le imprese non acquistano o vendono ancora autonomamente. I consumi domestici non provocano ancora mortalità, rivolte o penalità produttive.

Non si compra per ricostituire una riserva arbitraria, speculare, compensare carenze storiche o accumulare più giorni di scorte. Il fabbisogno del giorno viene prima confrontato con il magazzino proprio; le scorte esistenti evitano ordini inutili. Le carenze residue restano nel ledger `unmet`, come prima.

## Scenario v9

`scenario-v9.schema.json` estende v8 con una mappa obbligatoria `household_purchases[actor_id]`:

```
{
  daily_budget: intero non negativo nella minima unità monetaria,
  basket: [
    { resource_id, lot_size, max_unit_price },
    ...
  ]
}
```

- Il soggetto deve esistere ed essere `households`.
- Il paniere è una lista non vuota con risorse uniche, già presenti con fabbisogno giornaliero strettamente positivo nel soggetto.
- `lot_size` è un intero positivo in micro-unità fisiche; `max_unit_price` è un intero positivo nella minima unità monetaria per una unità fisica intera.
- Il budget giornaliero è condiviso tra tutte le risorse del paniere. L’ordine della lista è la priorità di spesa, non un ordine alfabetico nascosto.
- Booleani, float, risorse sconosciute/duplicate e piani per imprese sono rifiutati. Budget zero è ammesso e impedisce spesa automatica.
- Un piano può riferirsi a una provincia senza mercato o a una risorsa non quotata localmente: il bisogno rimane reale, ma l’acquisto è indisponibile, non viene inventata una controparte.

I gruppi senza piano non ricevono autonomia implicita. Gli scenari v2–v8 restano supportati e immutati; il motore accetta v2–v9. Capacità lavorativa, salari e dotazioni iniziali non sono cambiati dalla sola introduzione del piano.

## Ordine di una giornata

1. Consegne ai magazzini provinciali.
2. Produzione/estrazione, con accredito degli output e dei corrispettivi/salari secondo i contratti esistenti.
3. **Acquisti essenziali delle famiglie**, in ordine stabile crescente di ID soggetto, indipendente da paese umano/AI e dall’ordine delle chiavi JSON.
4. Consumo domestico dai magazzini propri e registrazione delle carenze.
5. Incremento del giorno completato.

Per ogni famiglia, il limite disponibile è `min(daily_budget, cash corrente)`, quindi include i salari effettivamente ricevuti dal ciclo produttivo appena concluso. Per ciascuna risorsa del paniere, nell’ordine configurato:

```
mancante = max(0, fabbisogno del giorno - magazzino proprio)
```

Si sceglie la massima quantità acquistabile che sia contemporaneamente:

- multiplo di `lot_size`;
- non superiore al mancante o alle scorte della controparte;
- pagabile con fondi propri e budget giornaliero residuo;
- interamente entro il prezzo marginale massimo configurato;
- liquidabile esattamente nella minima unità monetaria, senza arrotondamenti.

Si effettua al massimo un ordine aggregato per risorsa/soggetto/giorno. La spesa effettiva riduce budget residuo e conto; la merce entra nel magazzino prima del consumo. Se il residuo del fabbisogno è più piccolo di un lotto, non si sovracompra: rimane una carenza. Non esiste un recupero automatico dei fabbisogni dei giorni passati.

I soggetti competono sulle scorte e sui prezzi aggiornati dopo ogni ordine. L’ordine per ID è una convenzione deterministica del laboratorio, non un’asta, una ripartizione proporzionale o una promessa di equità distributiva. Non esistono corsie preferenziali per il giocatore. Province senza mercato, liquidità insufficiente e prezzi eccessivi sono limiti reali anche per l’AI.

## Prezzo, lotti e precisione

Il totale usa lo stesso potenziale integrato `V` del [mercato a curve di prezzo](LOCAL_PRICE_CURVES.md):

```
costo = (V(scorte mercato) - V(scorte mercato - quantità)) / SCALE
```

La divisione deve essere esatta. Il lotto è un passo della quantità, non un obbligo di fatturare ogni passo separatamente: due passi insieme possono essere liquidabili anche se uno isolato richiederebbe mezzo centesimo. Il calcolo non arrotonda mai i singoli passi.

Il limite di prezzo vale sul **massimo prezzo marginale realmente attraversato**, non sul prezzo iniziale o sulla media dell’ordine. Ad esempio, 1 t a 3,50 SOL e 1 t a 7 SOL non sono entrambe ammissibili con limite 6 SOL/t, anche se la media è 5,25 SOL/t. Si compra soltanto la parte che non attraversa la fascia troppo cara. Un ordine che termina esattamente su una soglia usa il prezzo della fascia appena attraversata, non quello più caro del prossimo acquisto.

`choose_purchase` ispeziona al massimo tre fasce lineari. In ciascuna il numeratore del costo è `offset + coefficiente * numero_lotti`. Il budget ne limita il massimo e una congruenza modulare trova il maggior numero di lotti con importo intero. Questo evita sia cicli su milioni di micro-lotti sia una ricerca binaria errata che assuma monotona la rappresentabilità al centesimo. Non vengono introdotti vincoli artificiali di divisibilità sui piani o sulle vecchie curve di prezzo.

## Contabilità e confini di autorizzazione

Gli acquisti automatici usano gli stessi ledger `bought`, `paid`, scorte e saldi degli scambi manuali. Il commit interno condiviso con il mercato viene usato solo dopo avere verificato quantità, inventario, fondi, budget, prezzo ed esattezza. Non chiama il validatore pubblico su una giornata ancora a metà esecuzione e non usa le autorizzazioni del giocatore per decidere se un soggetto AI può spendere denaro proprio.

La funzione pubblica `trade` conserva controlli territoriali, validazione iniziale/finale, atomicità, quantità all-or-nothing e guardia sui preventivi. L’acquisto automatico pianifica una quantità parziale **prima** di eseguirla; non cambia la semantica degli ordini manuali. Un giocatore non ottiene il diritto di comandare scambi di famiglie straniere.

Per ogni pagamento: denaro alla controparte, merce alle famiglie. Nessun coinvolgimento del conto diagnostico del paese, delle scorte provinciali o delle merci di un’impresa. Se il mercato è vuoto non si consumano automaticamente gli output privati appena prodotti o quelli provinciali: occorre prima uno scambio finanziato con una controparte disponibile.

Gli acquisti consumati nello stesso giorno possono avere variazione netta delle scorte pari a zero. Per questo l’anteprima mostra separatamente flussi lordi di acquisto e consumo, non soltanto il saldo del magazzino.

## Stato v12 e validazione

Stato corrente **v12 / household-purchases-1**, slot browser `regno-mondiale.diagnostic.checkpoint.v12`. Envelope versione 1 invariato. Payload v1–v11 rifiutati senza migrazione automatica; slot precedenti non cancellati.

Ogni soggetto aggiunge mappe su tutte le risorse:

- `auto_bought`, `auto_paid`: acquisti/spesa automatici cumulativi, **sottoinsiemi** dei corrispondenti `bought` e `paid`, non flussi da sommare una seconda volta;
- `last_auto_bought`, `last_auto_paid`: ultimo ordine automatico del giorno completato;
- `last_auto_shortfall`: quantità mancante rilevata prima dell’ordine e prima del consumo;
- `last_auto_status`: `inactive`, `stock_sufficient`, `unavailable`, `limited` o `filled`.

`inactive` indica risorsa senza piano o nessun giorno ancora eseguito. `stock_sufficient` indica assenza di mancante, `unavailable` mercato/risorsa non disponibili, `limited` esecuzione inferiore al bisogno (anche zero), `filled` copertura del mancante positivo. `limited` non attribuisce una causa unica: fondi, budget, prezzo, scorte, lotto ed esattezza possono concorrere.

Il validatore verifica ID/tipi esatti, quantità in multipli del lotto, sottoinsiemi dei flussi commerciali, corrispondenza quantità/pagamenti, costi nei limiti di prezzo, quantità massime rispetto al fabbisogno, spesa massima giornaliera/cumulativa, stato coerente con piano e disponibilità del mercato, assenza di flussi automatici per imprese/risorse senza piano. I contatori dell’ultimo giorno non superano i cumulativi. Tutti i vecchi ledger di cassa, mercato, produzione, consumo e riserva restano riconciliati.

Come prima, questa è validazione contabile, non replay cronologico o autenticazione anti-manomissione. Snapshot dell’ultimo ordine restano storici anche se successivamente si esegue un acquisto manuale. La dimensione del ledger non cresce col numero dei giorni o degli ordini.

## Anteprima e pannello

Nessuna nuova API di comando. `GET /api/preview` calcola la prossima giornata con lo stesso dispatcher e resta puro. Per ciascun soggetto include `auto_bought`, `auto_paid`, `auto_shortfall`, `auto_status` della giornata prevista e `unmet_delta`, oltre ai precedenti flussi di salari, lavoro, output e consumo. Più famiglie competono anche nell’anteprima: non si quotano tutte sulla stessa scorta iniziale inesauribile.

Le schede mostrano budget, ordine delle risorse del piano, lotto, prezzo massimo, stato e mancante dell’ultima giornata, acquisto/spesa ultimi e cumulativi. L’anteprima distingue acquisti, consumo e carenza residua. Il form commerciale manuale rimane disponibile nei limiti territoriali precedenti. Cambiamenti a saldi/scorte invalidano i preventivi come prima. Salvataggio, import/export e ripristino includono i nuovi contatori.

## Fixture riproducibile

Nuova fixture `diagnostic-household-purchases.json`, distinta e sintetica. Le dotazioni sono identiche alla precedente fixture salariale: nessuna aggiunta di fondi o merci.

Piano delle famiglie di Alba Nord e Bruma Centro:

- budget massimo **7 unità della valuta locale/giorno** (7 SOL ad Alba);
- farina, fabbisogno **1 t/giorno**, acquisti in lotti di **0,1 t**;
- prezzo marginale massimo **7 unità della valuta locale/t**.

Alba dispone di un mercato; Bruma no. Le famiglie iniziano con 2 t proprie e le usano nei primi due giorni, senza acquisti. In Alba ricevono 10 SOL di salari in questi due giorni; dal terzo non hanno più scorte alimentari proprie e il mulino non ha più cereali, quindi non ricevono nuovi salari finché non viene rifornito.

Il terzo giorno le famiglie di Alba comprano **1 t farina a 3,50 SOL**, la consumano e non registrano carenze. Il loro conto passa da 110 a **106,50 SOL**; il conto del paese resta invariato. La scorta propria finale resta zero: acquisto e consumo sono entrambi reali, non un’assenza di attività.

Dopo i primi 5 t acquistati il mercato entra nella fascia di scarsità: dal giorno 8 un ordine da 1 t costa **7 SOL**. Le 10 t iniziali della controparte permettono 10 acquisti giornalieri (giorni 3–12), spesa totale **52,50 SOL**. Il giorno 13 il mercato è vuoto: niente rifornimento gratuito, carenza 1 t e fondi residui delle famiglie **57,50 SOL**. Le famiglie di Bruma registrano indisponibilità dal giorno 3; non hanno un canale nascosto di acquisto.

## Verifiche e seguito

324 test complessivi: 298 precedenti, 24 acquisti essenziali e 2 HTTP. Il precedente test HTTP del consumo dopo quattro giorni ora verifica gli acquisti reali e l’assenza di carenza ad Alba. Copertura di scorte proprie/no accumulo, bisogno parziale, budget giornaliero condiviso/rinnovato, salari appena ricevuti, nessun anticipo/credito, cap marginale e soglie, esaurimento/scarsità, lotti e centesimi, 600 confronti con un oracolo esaustivo, quantità molto grandi senza iterazioni per lotto, paniere ordinato e concorrenza per ID, simmetria AI con permessi manuali invariati, niente recupero arretrati, preview pura, checkpoint/realtime, configurazioni e ledger alterati, conservazione monetaria/fisica con produzione e mercato.

Chromium locale a 390px/1440px: niente acquisti nei primi due giorni, anteprima dei flussi lordi, acquisto/consumo autonomi, prezzi in scarsità, esaurimento, conto del paese invariato, salvataggio/ripristino e indisponibilità del mercato straniero. Nessun overflow o errore JavaScript. Demo 3650 giorni con ripresa deterministica, fixture precedenti e corrente validate, audit storico, sintassi JS e CI. Lo smoke browser è locale, non dipendenza CI.

**Prossimo incremento proposto:** vendite e rifornimenti autonomi delle imprese secondo riserve, budget e limiti di prezzo espliciti. Servirà a collegare la domanda finanziata delle famiglie al magazzino e al capitale circolante dei produttori, senza creare denaro, input o output extra. Mercati internazionali, tasse e bilanci ministeriali restano incrementi distinti.

## Aggiornamento: scambi autonomi delle imprese

Il [contratto corrente](ENTERPRISE_TRADING.md) introduce scenario v10 e stato/slot v13, nuovi default demo/pannello e acquisti/vendite industriali finanziati. I piani essenziali restano invariati; lo scenario v9 precedente resta selezionabile esplicitamente. Nessuna migrazione automatica.
