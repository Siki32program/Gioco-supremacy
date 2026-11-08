# Attuazione degli impegni e reazione dei partiti

## Scelte confermate

L'utente ha scelto **criteri espliciti per impegno**, distinguendo politiche operative e risultati effettivi, e **avviso seguito da ritiro** se il problema persiste oltre il tempo disponibile. Il ritiro riguarda il sostegno, non la carica del premier: nessuna sfiducia, decadenza o penalità aggiuntiva di capitale politico.

Scenario **v21**, fixture `diagnostic-commitments.json`; stato/slot **v26**, motore `commitments-1`. Vecchi JSON immutati; scenari v2–v21 supportati, payload precedenti a v26 rifiutati senza migrazione implicita. CLI web aggiornata; costruttore programmatico server e default demo headless precedenti conservati.

```bash
python -m web.server --port 8000
python -m unittest tests.test_commitments tests.test_commitments_web -v
python -m engine.demo --scenario data/scenarios/diagnostic-commitments.json --days 3650 --seed 42
```

## Regole di scenario

`coalition_commitments[country]` richiede un paese con regole di coalizione e dichiara:

- `review_interval_days`: intervallo positivo fra verifiche, relativo al giorno di firma;
- `grace_days`: tempo positivo dopo il primo avviso;
- `criteria[topic][option]`: esattamente un criterio per ogni opzione di ogni tema dell'accordo.

Tempi interi stretti entro3650 giorni, non costanti costituzionali del gioco. Criteri disponibili nel primo incremento:

1. **Politica**: `{kind:'policy',domain,plan_id,enabled}` osserva se un piano domestico di procurement/distribuzione/trasporto è attivo o disattivo **alla verifica**. Non prova che sia rimasto tale ogni giorno, né promette che produca risultati.
2. **Risultato**: `{kind:'distribution',plan_id,resource_id,minimum}` osserva le unità realmente distribuite nel periodo da un piano domestico a destinatari reali, attraverso il ledger economico. Soglia positiva in unità intere del motore; il pannello espone il target in unità della risorsa. Non contano budget autorizzati, beni soltanto acquistati/in magazzino, merci in viaggio o distribuzioni precedenti alla firma.

Sono verificati paesi, piani, risorse effettivamente consegnabili dal piano, copertura esatta di topic/opzioni e tipi stretti. Non vengono inventati piani per soddisfare gli impegni. Altri risultati, come infrastrutture costruite o arrivi logistici, non sono ancora tipi di criterio: non si spacciano impostazioni operative per infrastrutture realizzate.

Ogni partito aderente verifica soltanto i temi che ha richiesto esplicitamente nell'accordo; non gli vengono attribuite priorità ulteriori. Un partito senza requisiti non riceve condizioni implicite. I partiti che avevano rifiutato la proposta non sono monitorati come sostenitori.

## Fixture

Il nuovo scenario conserva esattamente tutti i dati economici, persone/programmi, ministeri, governi, partiti e condizioni di adesione di v20, aggiungendo solo identità/versione e criteri di attuazione.

- Verifiche ogni7 giorni dalla firma, tolleranza7 giorni dopo l'avviso.
- Aiuti mirati: distribuzione `ALBA_FOOD` attiva alla verifica.
- Estensione degli aiuti: almeno100000 micro-unità di farina (**0,1 t**) realmente distribuite da `ALBA_FOOD` in ogni periodo.
- Priorità locale: piano di trasporto `ALBA_FLOUR_SOUTH` disattivo alla verifica.
- Collegamenti fra province: lo stesso piano attivo alla verifica, non una promessa di nuove infrastrutture.

La soglia assoluta di aiuti è un esempio autoriale, non un giudizio generale sul benessere: può mancare per scarsità, fondi insufficienti oppure perché gli acquisti privati hanno già coperto i bisogni e quindi non esistono carenze residue da assistere. Non si creano bisogni o beni per soddisfare una promessa. Il programma va scelto conoscendone i criteri; il laboratorio non certifica che ogni promessa sia sostenibile o sensata in ogni situazione.

Con aiuti estesi e collegamenti, Sociale/Territoriale accettano55 seggi. Nella simulazione corrente: Sociale avvisato al giorno7 per0 aiuti su0,1t richieste; resta sostenitore. Al giorno14, se il risultato manca ancora, ritira35 seggi: restano20. Il partito territoriale può ricevere un proprio avviso se il ministro cambia la politica logistica, poi ritirare i propri20 seggi. Il premier resta in carica anche a sostegno0.

## Ordine e reazioni

La verifica avviene **a giornata conclusa**, dopo decisioni ministeriali, consegne, produzione, acquisti, distribuzione e consumi, con giorno trascorso già incrementato. Prima verifica per accordo firmato al giornoD: `D+intervallo`. Il contatore delle distribuzioni alla firma è la baseline: si osserva solo il nuovo flusso `(D,D+intervallo]`.

Per ogni partito:

- `supporting`: tutte le proprie condizioni rispettate o prima verifica non ancora giunta;
- `warned`: primo esito negativo; sostiene ancora il governo, con giorno dell'avviso e termine dichiarati;
- un esito positivo cancella l'avviso, aprendo una nuova tolleranza soltanto in caso di una futura violazione;
- se una verifica è ancora negativa a partire da `avviso+grace_days`, passa a `withdrawn`.

Se il termine cade fra due verifiche, il ritiro avviene alla prima **verifica negativa** successiva, non con una punizione nascosta a metà giornata. Il criterio politico è una fotografia alla verifica; non prova continuità fra i controlli. Un risultato è il flusso dell'ultimo periodo, non una promessa di reddito futuro. Nuovi controlli restano disponibili anche dopo il ritiro, ma un esito positivo non riporta automaticamente il partito nel patto.

I ritirati non contano più nel sostegno corrente. La composizione dell'accordo e le adesioni originarie restano leggibili: seggi inizialmente aderenti e seggi ancora sostenitori sono due quantità distinte.

## Nuovi accordi, incarico e limiti

Una proposta accettata crea un nuovo accordo e una nuova baseline, con nuovi tempi e valutazioni. Un rifiuto totale conserva accordo e verifiche precedenti. Il rientro dopo ritiro richiede un nuovo accordo accettato; non avviene per il solo trascorrere del tempo. Nel primo modello l'adesione alla rinegoziazione continua a dipendere dalle condizioni programmatiche dichiarate, **non è ancora implementata una memoria di credibilità** che scoraggi promesse ripetute. Non si pretende di aver risolto tale incentivo.

Revoca/sostituzione del premier sospendono i controlli del vecchio incarico, senza cancellare osservazioni o inventare ritiri. Rinomina della stessa persona non riattiva il patto. Sostegno0 non blocca nomine, revoca, guerra, trattati o riforme e non costituisce un voto di sfiducia. Elezioni, legislatura, quorum, sfiducia e conseguenze costituzionali restano da concordare.

Monitorare non applica politiche: i ministri continuano autonomamente a decidere e il sovrano mantiene gli strumenti già esistenti, con i loro costi. In particolare annullare una decisione economica mantiene il costo politico distinto; nessun comando di verifica consente di aggirarlo. Nessuna moneta, scorta, entrata, produzione, capacità, risorsa o capitale politico viene creata o sottratta dalla verifica.

## Stato, validazione e report

`state.coalition.monitoring[country]` conserva accordo di riferimento, giorno iniziale, ultimo controllo, baseline cumulative dei risultati e partiti con stato, giorni di avviso/ritiro e ultime osservazioni per tema. Lo spazio è limitato alla composizione e ai criteri dell'ultimo accordo: **non** è uno storico completo dei controlli.

La validazione controlla insieme di accordi monitorati, aderenti, riferimenti, calendario/cadenza, avvisi e ritiri, tipi di osservazioni, soglie e coerenza matematica degli esiti, baseline non superiori ai ledger reali, osservazioni di risultati non superiori alla baseline cumulativa e coerenza fra partiti sullo stesso tema. Non può autenticare ogni fotografia storica rispetto a politiche intragiornaliere ormai cambiate o ricostruire tutte le baseline scartate: nessuna pretesa di replay completo/anti-cheat. Checksum e fingerprint non sono autenticazione.

`coalition_report` e `GET /api/coalition` restano puri, con monitoraggio, prossimo controllo, stato dei partiti e sostegno corrente aggiornato. La preview della proposta espone il nuovo calendario senza applicarlo. **Non è una previsione economica futura né una garanzia di mantenere quei seggi**: le valutazioni dipenderanno dai fatti futuri. Non esiste un endpoint per forzare esiti, adesioni, tempi o soglie a partita in corso.

L'interfaccia mostra criteri/soglie/tempi prima della firma, esiti osservato/richiesto, avvisi/termine e ritiro. Salvataggio/export conservano baseline, stato e calendario; ripristino a metà avviso non azzera il termine. Reset e nuovo accordo accettato hanno le rispettive inizializzazioni esplicite. Gli scenari precedenti non ricevono monitoraggi retroattivi.

## Verifiche e seguito

11 test engine e4 HTTP nuovi sui571 precedenti (aggiornata una sola aspettativa di reset per il nuovo campo). Avviso→ritiro, tolleranza non multipla dell'intervallo, recupero, risultati successivi alla firma, conservazione di tutti i campi economici/istituzionali, patto nuovo/rifiuto, premier sostituito, realtime/checkpoint/ripresa3650, riferimenti/tipi/soglie/calendari/esiti fabbricati e comandi abusivi. Chromium390/1440 su criteri prima della firma, verifica pura, avviso7giorni, ritiro14giorni senza caduta/costi, slot26/ripristino e sospensione dopo cambio premier.

Prossimo passo consigliato: **rendiconto dell'attuazione con cause degli scostamenti**, distinguendo scelte ministeriali, carenza di fondi/scorte e assenza di bisogno. Prima di reputazione, penalità di rottura o sfiducia, chiarire separatamente le loro regole: non dedurle dal semplice ritiro del sostegno.

## Aggiornamento: rendiconto osservato

Il [contratto del rendiconto](DELIVERY_AUDIT.md) porta stato/slot a27 senza cambiare lo scenario21. Osservazioni al punto di servizio e finestre congelate spiegano gli scostamenti degli impegni di distribuzione, senza ricostruzioni dal saldo finale, attribuzioni automatiche di responsabilità o cambi alle reazioni già concordate. Le indicazioni di versione precedenti descrivono il relativo incremento.
