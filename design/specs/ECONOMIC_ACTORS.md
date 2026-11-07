# Famiglie e imprese aggregate — actors-1

## Incremento e confini

Il laboratorio distingue ora conto del paese, controparti dei mercati, famiglie aggregate e imprese commerciali aggregate. Ogni soggetto ha fondi, magazzino e contatori propri, inizializzati esplicitamente nello scenario. Nessuna riclassificazione silenziosa dei vecchi magazzini o del conto del paese.

Le famiglie consumano ogni giorno dalle proprie disponibilità; il fabbisogno non soddisfatto è registrato. Le imprese possono comprare/vendere risorse col proprio conto. **Gli impianti provinciali rimangono nel modello diagnostico precedente**, non sono attribuiti alle nuove imprese: queste non producono, non assumono, non pagano salari e non possiedono le infrastrutture provinciali. È una fondazione contabile, non un modello economico completo.

Gli scambi manuali dei soggetti sono controlli del laboratorio, non poteri costituzionali del sovrano sulle imprese private. Non si implementano ancora acquisti autonomi, trasferimenti tra soggetti, sussidi, tasse, stipendi, credito, inflazione, bilancio pubblico o nuove competenze ministeriali. Le carenze non causano ancora mortalità, rivolte, penalità produttive o una sconfitta.

## Scenario v6, checkpoint v9

Nuovo schema `scenario-v6.schema.json`, che conserva i mercati a curve di v5 e aggiunge la mappa obbligatoria `economic_actors[actor_id]`:

- `name`: nome visualizzato, non vuoto;
- `kind`: `households` o `enterprise`;
- `province_id`: provincia esistente, che determina paese e valuta;
- `cash`: intero non negativo nella minima unità monetaria;
- `stocks`: risorsa → quantità iniziale intera non negativa in micro-unità;
- `daily_consumption`: risorsa → fabbisogno giornaliero intero non negativo in micro-unità. Per le imprese deve essere vuoto.

Tutte le risorse devono essere note; ID soggetto non vuoti. Booleani e float non sono accettati come quantità o importi. I fabbisogni sono parametri sintetici del gruppo, non valori per abitante ricavati dai dati demografici.

Stato corrente **v9 / actors-1**; `actors[actor_id]` contiene `cash` e mappe esatte su tutte le risorse: `stocks`, `bought`, `sold`, `paid`, `received`, `consumed`, `unmet`, `last_consumed`. La dimensione del ledger non cresce col numero degli scambi o dei giorni.

Slot browser `regno-mondiale.diagnostic.checkpoint.v9`. Envelope invariato, payload v1–v8 rifiutati esplicitamente senza migrazione automatica. Gli slot precedenti restano intatti. Schemi, fixture e dati storici precedenti non modificati; il motore accetta scenari v2–v6, con zero soggetti impliciti negli scenari v2–v5.

## Scambio col partecipante corretto

`quote_trade(..., actor_id=None)` e `trade(..., expected_cost=None, actor_id=None)` conservano la modalità precedente quando `actor_id` è omesso/null: conto del paese e magazzino provinciale. Quando presente, deve identificare un soggetto della stessa provincia; valgono anche i controlli di sovranità e controllo territoriale del giocatore.

La risorsa acquistata entra **solo** nel magazzino del soggetto, e il costo è pagato **solo** dal suo conto. La vendita richiede sue merci e liquidità della controparte. Nessuna integrazione dal conto del paese, da altri soggetti o dal magazzino provinciale. La disponibilità economica e fisica resta finita. Prezzi e totali sono quelli della [curva integrata del mercato](LOCAL_PRICE_CURVES.md), condivisa da tutti i partecipanti: uno scambio delle famiglie può cambiare il prezzo affrontato dal paese o dall’impresa.

I POST `/api/quote` e `/api/command` con `action: trade` accettano il campo opzionale `actor_id`. Campi sconosciuti sono rifiutati. Il preventivo restituisce il partecipante, non modifica lo stato simulato e non prenota risorse. La UI invia sempre il totale atteso; il backend ricalcola costi, disponibilità e permessi prima della conferma atomica. Un soggetto insolvente non riceve credito implicito.

Non si possono ancora spostare direttamente merci tra magazzino pubblico e soggetti, o tra soggetti/province. È possibile solo vendere/acquistare attraverso una controparte locale configurata, con veri flussi di pagamento. Non si aggiungono canali di trasferimento privi di prezzo o logistica.

## Consumo e carenza

Dispatcher di una giornata completata:

1. consegne logistiche ai magazzini provinciali;
2. produzione/estrazione provinciali secondo le direttive;
3. consumo dei soggetti dai rispettivi magazzini;
4. incremento del giorno completato.

Per soggetto e risorsa: `effettivo = min(fabbisogno, scorte proprie)`. Si sottrae `effettivo` dalle scorte, si incrementa `consumed`, si incrementa `unmet` di `fabbisogno - effettivo` e si sostituisce `last_consumed` con `effettivo`.

Nessuna scopertura del magazzino e nessuna frazione perduta: anche consumi parziali di una micro-unità sono esatti. Il deficit cumulato resta uno storico, **non un arretrato da consumare tutto in seguito**. Comprare dopo una carenza permette solo il consumo dei giorni successivi. La manifattura provinciale non alimenta automaticamente le famiglie né può usare input dell’impresa. Il fabbisogno non dà luogo a un acquisto automatico o a un reddito inventato.

Stessa regola per ogni paese e soggetto, indipendentemente dal controllo umano/AI. Il giorno non trasferisce né crea denaro. L’anteprima pura del prossimo giorno include consumi e variazioni delle scorte dei soggetti, calcolati dallo stesso dispatcher.

## Riconciliazione

Per soggetto e risorsa:

```
scorte = iniziali + bought - sold - consumed
consumed + unmet = giorni completati * fabbisogno giornaliero
cash = cash iniziale - somma(paid) + somma(received)
```

Il consumo dell’ultimo giorno non supera fabbisogno o consumo cumulato. Merci non quotate nel mercato locale non possono avere contatori di scambio/pagamento. Volumi e pagamenti devono essere entrambi presenti o entrambi nulli; i pagamenti cumulati sono limitati dai prezzi minimo/massimo della curva per quei volumi.

Per la controparte, l’inventario include i flussi di **tutti** i partecipanti:

```
scorte mercato = iniziali - acquisti paese + vendite paese
                - acquisti soggetti + vendite soggetti
D = (V(inventario iniziale) - V(inventario corrente)) / SCALE
A = somma(paid soggetti - received soggetti)
cash mercato = iniziale + somma_risorse(D)
cash paese = iniziale - somma_mercati_risorse(D - A)
```

Il potenziale `V` è quello della curva di prezzo. Questa separazione evita di addebitare al paese gli acquisti dei soggetti o di rivalutare retroattivamente i loro volumi al prezzo corrente. Nei vecchi scenari `A=0`, mantenendo il comportamento precedente.

La riconciliazione della produzione provinciale continua a usare soltanto acquisti/vendite del paese: le scorte dei soggetti non sono sommate o consumate due volte. In assenza di trasporti in viaggio, il totale fisico per risorsa comprende magazzini provinciali, controparti, soggetti e consumi delle famiglie già registrati, correggendo per input/output delle ricette. Le merci in transito restano nel ledger logistico separato. Il denaro totale è la somma dei conti del paese, delle controparti e dei soggetti, separatamente per valuta; nessun cambio implicito.

La validazione è contabile, non replay cronologico o autenticazione anti-manomissione. Come prima, modifiche locali coerenti dell’intero scenario/checkpoint non costituiscono una prova della storia reale delle azioni.

## Fixture e UI

Nuova fixture sintetica separata `diagnostic-actors.json`:

- Famiglie di Alba Nord: 100 SOL, 2 t farina, fabbisogno 1 t/giorno.
- Impresa commerciale di Alba Nord: 200 SOL e 5 t cereali, nessun consumo domestico o produzione propria.
- Famiglie di Bruma Centro: 100 unità della valuta locale, 2 t farina e fabbisogno 1 t/giorno, senza mercato locale configurato.

Fondi e merci iniziali dei soggetti sono dotazioni esplicite della nuova fixture, non bonus condizionati al giocatore o creazione durante la simulazione. Mercato, magazzini e impianti provinciali mantengono le precedenti dotazioni.

La sezione Mercato mostra le schede dei soggetti della provincia selezionata anche se non esiste un mercato. Il form permette di scegliere chi paga e riceve: paese, famiglie o impresa. Mostra disponibilità del partecipante selezionato, mentre il conto del paese resta visibile separatamente. Le schede riportano saldo, scorte, consumo e carenza cumulati, ultimo consumo e fabbisogno giornaliero. La metrica superiore dei cereali si riferisce ai soli magazzini provinciali, non al patrimonio dei privati.

Esempio: selezionando le famiglie e comprando 1 t farina, il loro conto passa da 100 a 96,50 SOL, il magazzino da 2 a 3 t, il conto del paese resta 1000 SOL. Dopo 4 giorni senza altri acquisti: 3 t consumate, 1 t di fabbisogno non soddisfatto. Un ripristino riporta anche questi contatori allo stato salvato.

## Verifiche e prossimo passo

253 test automatici: 231 precedenti, 20 test dei soggetti e 2 HTTP. Copertura di isolamento di fondi/magazzini, controparti condivise, quote pure/obsolete, assenza di salvataggi finanziari impliciti, conservazione monetaria/fisica, consumi parziali/carenze, nessun recupero arretrati, simmetria AI, checkpoint/ripresa/realtime, anteprima, configurazioni e ledger alterati, compatibilità degli scenari precedenti.

Browser Chromium locale a 390px/1440px: selezione partecipante, acquisto delle famiglie senza addebito al paese, vendita dell’impresa, consumo e carenza, slot/ripristino, anteprima, schede straniere in sola lettura, assenza di errori JS/overflow. Demo 3650 giorni con ripresa deterministica, validazione di tutte le fixture e controlli CI. Lo smoke browser è locale, non una dipendenza CI.

**Prossimo incremento proposto:** collegare linee produttive esplicitamente configurate a imprese, con input/output e costi effettivamente sostenuti dai loro conti. Solo dopo questa separazione saranno sensati salari finanziati, acquisti autonomi e successivamente tasse/budget ministeriali. Proprietà, rapporti di lavoro e autorità politica non vanno dedotti dal semplice controllo diagnostico di un soggetto.

## Aggiornamento: produzione d’impresa

La [produzione delle imprese](ENTERPRISE_PRODUCTION.md) aggiunge assegnazioni esplicite, input/output privati e costi operativi con destinatari dichiarati. Contratto corrente: scenario v7, stato/slot v10; nessuna migrazione automatica. Le linee non assegnate restano provinciali e i contatori di produzione territoriali includono tutti i titolari. Non si introducono ancora salari o imposte.
