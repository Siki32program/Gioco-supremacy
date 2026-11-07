# Lavoro e salari finanziati — employment-1

## Ambito

Le imprese possono avere contratti sintetici che associano una linea manifatturiera già assegnata a un gruppo di famiglie della stessa provincia. Per ogni lotto effettivamente prodotto servono una quantità dichiarata di lavoro e una paga dichiarata. Il salario viene trasferito dal conto dell’impresa alle famiglie: non è reddito creato automaticamente, una sovvenzione o un anticipo del paese.

Il modello è di **lavoro e paga per lotto prodotto**. Non rappresenta contratti reali, ore o persone, stipendio mensile garantito, ferie, malattia, costo del licenziamento, contributi, contrattazione o legislazione del lavoro. La capacità è espressa in unità-lavoro astratte per giorno; non è ricavata automaticamente da popolazione o occupazione storica. Capacità inutilizzata non equivale al tasso di disoccupazione del paese.

Contratti, capacità e tariffe sono dati immutabili dello scenario. Non esistono comandi di assunzione, licenziamento, modifica salariale o modifica politica del contratto. Attività e priorità restano controlli diagnostici, non nuove competenze del sovrano sulle imprese private. Non si introducono tasse, previdenza, bilancio pubblico, credito o acquisti automatici delle famiglie.

## Scenario v8

`scenario-v8.schema.json` estende v7:

- Ogni `economic_actors[actor_id]` aggiunge `labor_capacity_per_day`, intero non negativo. Solo `households` può avere capacità positiva; per `enterprise` deve essere zero.
- Nuova mappa obbligatoria `employment[province_id][recipe_id]` con campi esatti:
  - `household_id`: gruppo di famiglie della stessa provincia;
  - `labor_per_batch`: intero strettamente positivo, unità-lavoro per lotto;
  - `wage_per_batch`: intero strettamente positivo nella minima unità monetaria, paga per lotto, non per unità-lavoro.
- Il contratto è ammesso solo su una linea manifatturiera già assegnata tramite `enterprise_production`. Provincia, linea e soggetto devono esistere. Il datore di lavoro è il titolare della linea, non il destinatario dei servizi operativi.
- Booleani, float, paghe nulle/negative e fabbisogni di lavoro nulli/negativi sono rifiutati. La capacità delle famiglie può essere zero: in quel caso la linea non trova lavoro e non produce.

Un gruppo può rifornire più linee e più imprese, ma la sua capacità giornaliera è unica e condivisa. Non sono ammessi contratti con famiglie di altre province o paesi, evitando trasferimenti valutari impliciti.

Le linee senza contratto mantengono il comportamento precedente: **non sono implicitamente coperte dal nuovo modello del lavoro**. L’estrazione e le linee provinciali non ricevono contratti salariali in questo incremento. Non è ancora un conto occupazionale completo di tutta l’economia.

Il motore accetta scenari v2–v8. Negli scenari precedenti non vengono creati contratti, salari o capacità lavorative impliciti. Schemi, fixture e dataset precedenti restano invariati.

## Pianificazione e pagamento

All’inizio del ciclo produttivo provinciale si fissano scorte e liquidità disponibili per ogni soggetto e capacità lavorativa residua di ogni famiglia. Si azzerano i soli contatori dell’ultimo giorno, non quelli cumulativi.

L’ordine delle linee resta priorità, tipo e ID stabile. Per una linea con contratto, i lotti sono limitati congiuntamente da:

```
lotti nominali, attività, infrastrutture, input propri,
liquidità d’apertura residua // (servizi per lotto + salario per lotto),
capacità lavorativa residua // lavoro per lotto
```

Il limite monetario usa il **costo combinato**, non due controlli indipendenti su servizi e salari che potrebbero spendere due volte la stessa liquidità. Si prenotano input, lavoro, capacità e denaro soltanto per i lotti effettivamente eseguibili, dopo tutti i vincoli. Una linea bloccata non sottrae lavoro alle altre.

Per ogni lotto eseguito si addebitano al titolare i servizi e il salario; il salario viene accreditato al gruppo di famiglie, il corrispettivo dei servizi al destinatario già configurato. Input e output restano nel magazzino dell’impresa, come in [Produzione delle imprese](ENTERPRISE_PRODUCTION.md).

Incassi e output sono disponibili alla fine del ciclo produttivo provinciale. Gli incassi dei servizi di oggi non finanziano altri salari nello stesso ciclo. Le famiglie possono spendere il reddito ricevuto con un comando esplicito successivo, ma non è eseguito alcun acquisto implicito o retroattivo.

La capacità lavorativa si rinnova ogni giorno completato; non viene accumulata tra giorni. Se la linea è sospesa, non trova input/lavoro o non può pagare, non esegue quel lavoro e non paga quel salario. Non si registrano arretrati salariali per lotti mai prodotti o un obbligo di recuperare produzione futura: è il limite del contratto sintetico per lotto, non una decisione sulla tutela dei lavoratori.

Le priorità non vengono modificate per favorire chi paga di più. Due imprese che impiegano le stesse famiglie competono secondo il medesimo ordine esplicito usato per input e capacità. Le stesse regole si applicano ai paesi umani e AI.

## Stato v11 e riconciliazione

Stato corrente **v11 / employment-1**. Ogni record `actors[actor_id]` aggiunge interi non negativi:

- `wages_paid`, `wages_received`: cumulativi in unità monetarie minime;
- `labor_used`, `labor_supplied`: cumulativi in unità-lavoro;
- `last_labor_used`, `last_labor_supplied`: unità-lavoro dell’ultimo giorno completato.

Lo slot browser è `regno-mondiale.diagnostic.checkpoint.v11`; envelope dei salvataggi sempre versione 1. Payload v1–v10 rifiutati senza migrazione automatica, vecchi slot non cancellati. I campi sono presenti e a zero anche negli scenari precedenti, quando non esiste attività contrattuale.

Per ogni contratto si ricostruiscono da lotti cumulativi e dell’ultimo giorno:

```
salari pagati dal titolare = lotti cumulativi * paga per lotto
salari ricevuti dalle famiglie = lo stesso importo
lavoro usato/fornito = lotti cumulativi * lavoro per lotto
ultimo lavoro usato/fornito = ultimi lotti * lavoro per lotto
```

I ledger dei soggetti devono coincidere esattamente con le somme dei contratti. Inoltre, per ogni famiglia:

```
lavoro cumulativo fornito <= giorni completati * capacità giornaliera
ultimo lavoro fornito <= capacità giornaliera
```

Il conto di ciascun soggetto viene riconciliato includendo separatamente i salari:

```
cash = iniziale - pagamenti mercato + incassi mercato
       - servizi pagati + servizi ricevuti - salari pagati + salari ricevuti
```

Salari pagati e ricevuti coincidono contratto per contratto; il paese e il mercato non finanziano il pagamento. Le somme sono da intendere separatamente per valuta, non come aggregazione monetaria globale. I salari non trasferiscono merci né modificano i contatori fisici di consumo/produzione. Consumi domestici e carenze continuano a essere registrati soltanto dal magazzino delle famiglie.

La validazione è contabile e verifica anche i limiti di lavoro, ma non ricostruisce tutta la cronologia giorno per giorno. Come prima, non è un sistema di autenticazione o un replay anti-manomissione di uno scenario locale coerentemente modificato.

## Anteprima, UI e API

Nessuna nuova API di comando. `GET /api/preview` resta puro e calcolato dallo stesso dispatcher; per ciascun soggetto include pagamenti/incassi salariali previsti e lavoro usato/fornito per la prossima giornata, oltre a conto, output e consumi già disponibili.

Il pannello mostra lavoro e salario per lotto sulle linee contrattualizzate, contatori salariali cumulativi, lavoro usato dalle imprese, capacità e ultimo lavoro delle famiglie, capacità inutilizzata e lavoro cumulativo fornito. Il reddito non è confuso con il conto del paese o con gli incassi commerciali. Il semplice cambio di una direttiva non cancella il consuntivo del giorno precedente: il nuovo ultimo impiego arriva al prossimo giorno completato.

I preventivi commerciali già calcolati si invalidano dopo variazioni rilevanti dei soggetti, inclusi gli aggiornamenti dei saldi salariali; il backend continua a ricalcolare disponibilità e totale prima di uno scambio. I checkpoint conservano tutti i contatori salariali e lavorativi; le anteprime rimangono temporanee.

## Fixture riproducibile

Nuova fixture sintetica separata `diagnostic-employment.json`, scenario v8:

- Il mulino ordinario di Alba Nord mantiene titolare, input, tariffa servizi di 0,10 SOL/lotto e capacità condivisa precedenti.
- Contratto con `ALBA_HOUSEHOLDS`: **1 unità-lavoro e 1,00 SOL per lotto**.
- Le famiglie hanno **5 unità-lavoro/giorno**. Anche le famiglie di Bruma dichiarano capacità 5, ma non hanno un contratto: nessun salario implicito. Le imprese hanno capacità di offerta di lavoro zero.
- Fondi e merci iniziali rimangono quelli della fixture v7; introdurre il contratto non crea dotazioni aggiuntive.

Primo giorno a priorità di default: 5 lotti, 4 t farina privata, 5 unità-lavoro, 5 SOL salari e 0,50 SOL servizi. Il conto dell’impresa passa da **200 a 194,50 SOL**, quello delle famiglie da **100 a 105 SOL**, quello dei servizi da **0 a 0,50 SOL**. Il conto del paese resta 1000 SOL.

Dopo due giorni il mulino ha esaurito i propri cereali: salari cumulativi 10 SOL, lavoro fornito 10 unità. Dal terzo giorno senza rifornimenti non lavora e non paga; l’ultimo impiego diventa zero, mentre i cumulativi rimangono. Le famiglie possono comunque avere carenze alimentari, anche disponendo di denaro, perché l’acquisto autonomo non è ancora implementato.

Esempio di vincolo: con 329 centesimi sul conto dell’impresa, servizi 10 e salario 100 centesimi per lotto, sono finanziabili solo 2 lotti, non 3. Il residuo di 109 centesimi resta nel conto. Esempio di lavoro: con capacità 5 e fabbisogno 2 per lotto, sono eseguibili al massimo 2 lotti e rimane 1 unità-lavoro inutilizzata.

## Verifiche e prossimo passo

298 test complessivi: 273 precedenti, 23 dedicati al lavoro e 2 integrazioni HTTP. Il test HTTP della precedente anteprima d’impresa ora attende il costo complessivo di 5,50 SOL. Copertura di pagamenti finanziati/conservativi, budget congiunto servizi/salari, minime unità monetarie, lavoro intero e condiviso tra più imprese/linee, priorità, nessun pagamento senza produzione, capacità rinnovata senza arretrati, assenza di anticipi pubblici e di cascata di incassi, spesa del reddito ricevuto, limiti e ledger alterati, configurazioni errate, scenari precedenti, simmetria AI, anteprima pura, checkpoint e realtime, conservazione fisica/monetaria con produzione e mercato.

Chromium locale a 390px/1440px: contratto e lavoro visibili, anteprima salari/conto/output, pagamento effettivo, acquisto delle famiglie, conto diagnostico del paese invariato, salvataggio/ripristino del lavoro e dei salari, sospensione senza reddito artificiale, assenza di overflow/errori JS. Demo di 3650 giorni con ripresa deterministica, validazione di tutte le fixture, audit storico e controlli CI. Il browser smoke è locale, non dipendenza CI.

**Prossimo incremento proposto:** acquisti autonomi delle famiglie per il fabbisogno essenziale, con regole di budget, prezzo e quantità esplicite e usando soltanto fondi esistenti. Ciò collegherà reddito, mercato e consumo senza acquisti gratuiti o credito implicito. Tasse, contributi e budget ministeriali restano un modello successivo distinto, non una conseguenza automatica di questi contratti diagnostici.

## Aggiornamento: acquisti essenziali

Il contratto corrente [Acquisti essenziali delle famiglie](HOUSEHOLD_PURCHASES.md) introduce scenario v9, stato/slot v12 e domanda autonoma entro fondi, budget, prezzi e lotti espliciti. I salari possono finanziare acquisti prima del consumo; niente credito, merci gratuite o piani impliciti negli scenari precedenti. L’anteprima mostra i flussi lordi e le carenze residue. Nessuna migrazione automatica dei checkpoint precedenti.
