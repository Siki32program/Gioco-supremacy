# Regno Mondiale

Progetto di gioco strategico geopolitico single player per browser, in italiano: governo interno, economia profonda, diplomazia e conflitti su scala globale.

## Stato reale

Il progetto contiene documentazione di design, contratti dati validati e un motore Python iniziale con tempo deterministico, produzione giornaliera e persistenza. **Non esiste ancora una campagna giocabile completa**. È disponibile un pannello diagnostico browser collegato al motore Python, senza build npm. Lo stack descritto nel GDD è una proposta.

## Da leggere

- [Design corrente v0.3](design/GDD.md): decisioni, proposte, questioni aperte e roadmap.
- [Specifiche di governo e campagna](design/specs/GOVERNO_E_CAMPAGNA.md): poteri, flussi, contratti di stato e casi di accettazione (non implementati).
- [Rendiconto osservato delle consegne](design/specs/DELIVERY_AUDIT.md): bisogno, scorte, lotti, attività, budget e liquidità; scenario corrente invariato v21 e stato/slot v27.
- [Verifica degli impegni e ritiro del sostegno](design/specs/COMMITMENTS.md): criteri operativi/risultati, avvisi e tempo per correggere; scenario del relativo incremento v21 e stato/slot v26.
- [Proposte e accordi di coalizione](design/specs/COALITIONS.md): il sovrano propone, i partiti rispondono secondo condizioni esplicite; scenario del relativo incremento v20 e stato/slot v25.
- [Prima rappresentanza parlamentare](design/specs/PARLIAMENT.md): partiti e seggi espliciti, conteggi senza fiducia o coalizioni automatiche; scenario del relativo incremento v19 e stato/slot v24.
- [Ciclo sovrano del premier](design/specs/PREMIER_CYCLE.md): nomina, revoca libera e sostituzione gratuita; scenario del relativo incremento v18 e stato v23, sfiducia rimandata al Parlamento.
- [Presidente del Consiglio: primo incarico](design/specs/PRIME_MINISTER.md): nomina iniziale libera e quadro unitario del governo; scenario di questo incremento v18 e stato v22.
- [Programmi economici dei candidati](design/specs/CANDIDATE_PROGRAMS.md): indirizzi distinti, applicazione ai riesami e confronto condizionato tra titolari; scenario di questo incremento v17 e stato v21.
- [Composizione del governo e nomine](design/specs/CABINET_APPOINTMENTS.md): titolari, nomine sovrane senza fiducia preventiva, registro e autori storici; scenario di questo incremento v16 e stato v20.
- [Decisioni autonome dei ministri](design/specs/MINISTERIAL_DECISIONS.md): riesami motivati e annullamento con costo di capitale politico; stato di questo incremento v19, scenario v15.
- [Controlli operativi pubblici](design/specs/PUBLIC_CONTROLS.md): budget entro massimali, attività, priorità e anteprime di bozze; stato di questo incremento v18.
- [Trasporto delle riserve pubbliche](design/specs/PUBLIC_FREIGHT.md): depositi, viaggi reali e capacità condivisa; stato di questo incremento v17.
- [Distribuzione delle riserve](design/specs/PUBLIC_DISTRIBUTION.md): aiuti locali verso carenze reali, riserve e servizi finanziati; stato di questo incremento v16.
- [Budget e forniture pubbliche](design/specs/MINISTERIAL_PROCUREMENT.md): spese finanziate, contratti e riserve fisiche; stato di questo incremento v15.
- [Imposte alla fonte e tesoreria](design/specs/FISCAL_TREASURY.md): aliquote esplicite, trasferimenti conservativi e conti pubblici separati; stato di questo incremento v14.
- [Scambi autonomi delle imprese](design/specs/ENTERPRISE_TRADING.md): approvvigionamenti e vendite con riserve, budget e limiti; stato di questo incremento v13.
- [Acquisti essenziali delle famiglie](design/specs/HOUSEHOLD_PURCHASES.md): domanda autonoma finanziata, budget/prezzi/lotti, stato di questo incremento v12.
- [Lavoro e salari finanziati](design/specs/FUNDED_EMPLOYMENT.md): contratti sintetici, capacità lavorativa condivisa e paghe dai fondi delle imprese, stato v11.
- [Produzione delle imprese](design/specs/ENTERPRISE_PRODUCTION.md): linee assegnate, input/output privati e costi operativi finanziati, stato v10.
- [Famiglie e imprese aggregate](design/specs/ECONOMIC_ACTORS.md): conti/magazzini separati, consumi e carenze, stato v9.
- [Domanda, offerta e prezzi locali](design/specs/LOCAL_PRICE_CURVES.md): curve di prezzo sulle scorte, preventivi integrati e stato v8.
- [Direttive produttive e anteprima](design/specs/PRODUCTION_DIRECTIVES.md): attività, priorità, pianificatore condiviso e stato v6.
- [Approvvigionamento primario](design/specs/PRIMARY_SUPPLY.md): giacimenti finiti, input, capacità condivisa e contabilità stato v5.
- [Rete logistica configurabile](design/specs/CONFIGURABLE_LOGISTICS.md): scenario v2, tratte/modalità, capacità e durate dai dati, stato v4.
- [Trasporto provinciale](design/specs/TRANSPORT.md): merci in viaggio, capacità, consegne e contabilità stato v3.
- [Osservatorio browser](design/specs/DIAGNOSTIC_UI.md): pannello, API, sessioni, salvataggi e limiti.
- [Produzione giornaliera e contabilità](design/specs/DAILY_PRODUCTION.md): input/output, capacità condivise, scorte e contabilità.
- [Fondazioni motore e salvataggi](design/specs/ENGINE_FOUNDATION.md): calendario, pausa, velocità, RNG e persistenza deterministica.
- [Contratti dati scenario v1](design/specs/SCENARIO_DATA.md): schema, validazione, fixture sintetica e audit del dataset precedente.
- [Decisioni da chiarire](design/DECISIONI_APERTE.md): domande bloccanti per le prossime specifiche.
- [Design storico v0.1](design/archive/GDD-v0.1.md): conservato senza modifiche, non specifica corrente.
- [Dati](data/README.md): struttura e limiti del dataset precedente. Le sue indicazioni non incorporano ancora le nuove regole della v0.3.

## Struttura

- `design/`: documentazione.
- `data/raw/`: snapshot della fonte Banca Mondiale.
- `data/countries_2000.json`: dati intermedi (217 territori).
- `data/game/paesi_2000.json`: dataset preparatorio (193 paesi, 20 selezionabili proposti).
- `tools/`: script Python di raccolta e trasformazione.

I file sono stati recuperati dall'archivio originale presente nella repository mediante estrazione selettiva. La `.git` e il bundle annidati non sono stati importati nella cronologia corrente. Lo ZIP originale è conservato.

## Rigenerazione dati

Richiede Python 3 e la sola libreria standard:

```sh
# Offline: ricostruisce e sovrascrive il dataset di gioco dall'intermedio esistente
python3 tools/build_game_data.py

# Online: scarica e sovrascrive i dati dalla Banca Mondiale
python3 tools/build_data.py
```

Lo script online richiede accesso a `api.worldbank.org`, non disponibile nella allowlist di rete di questa sessione. Non è necessario eseguirlo per consultare il progetto.

La trasformazione offline è stata verificata in una cartella temporanea e riproduce il dataset incluso. Ciò verifica la riproducibilità, **non la validità storica o il bilanciamento**.

## Avvertenze sulla v0.3

Il dataset precedente `data/game/paesi_2000.json` non è ancora compatibile con lo scenario desiderato: assegna la monarchia a tutti i paesi, manca di province, filiere, valute e banche centrali e contiene governi reali incompleti. Prima del motore occorrono uno schema di scenario e regole di inizializzazione coerenti. Non usare la media degli indicatori come sostituto di un modello economico.

## Validazione scenario e test

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python tools/validate_scenario.py data/scenarios/diagnostic-household-purchases.json
.venv/bin/python tools/validate_scenario.py data/scenarios/diagnostic-enterprise-trading.json
.venv/bin/python tools/validate_scenario.py data/scenarios/diagnostic-fiscal-treasury.json
.venv/bin/python tools/validate_scenario.py data/scenarios/diagnostic-ministerial-procurement.json
.venv/bin/python tools/validate_scenario.py data/scenarios/diagnostic-public-distribution.json
.venv/bin/python tools/validate_scenario.py data/scenarios/diagnostic-public-freight.json
.venv/bin/python -m unittest discover -s tests -v
python3 tools/audit_legacy_data.py
```

Lo scenario di prova contiene **due Stati inventati**, non il mondo storico: verifica i contratti senza inventare dati reali mancanti. I test coprono integrità dei riferimenti, quantità, governi, controllo territoriale, valute e conversione del solo paese giocatore. Esiste una prima produzione con scorte e capacità, un mercato locale diagnostico, ma non ancora bilancio pubblico o una campagna giocabile. Audit e validazione non modificano i dati.

## Motore di base — diagnostica senza interfaccia

Dopo aver installato `requirements-dev.txt`:

```sh
.venv/bin/python -m engine.demo --days 3650 --seed 42
```

La demo avanza ogni giornata, trasforma gli input disponibili in output e verifica che salvare/caricare conservi scorte, contabilità, progresso temporale e sequenza casuale. Usa un file temporaneo e non lascia salvataggi nella repository. **Include un mercato locale diagnostico a prezzi legati alle scorte; include un primo ciclo politico ministeriale nella fixture v15, ma non un governo parlamentare completo o la guerra.** Lo stato è ora v27: i checkpoint v1–v26 vengono rifiutati esplicitamente, senza conversioni silenziose. La persistenza headless è locale su file; il pannello offre uno slot manuale nel browser. Autosalvataggio e migrazioni non sono ancora implementati. I default tecnici 1x/2x/3x sono 4500/2500/1000 ms per giorno, all'interno degli intervalli di design.

## Osservatorio nel browser

```sh
.venv/bin/python -m web.server --port 8000
```

Aprire la porta 8000 o la live preview. Il pannello consente pausa/velocità, avanzamento manuale, osservazione di province/scorte/produzione, uno slot manuale nel browser ed export/import JSON. Nessuna dipendenza frontend o risorsa remota.

**Sessioni temporanee in memoria:** il riavvio del server o un'ora di inattività perde lo stato non salvato. Esportare il file per un backup durabile. La fixture è sintetica, non è la campagna globale; il server diagnostico non è destinato a hosting pubblico di produzione. Consultare [limiti e funzionamento](design/specs/DIAGNOSTIC_UI.md).

## Rete logistica della fixture

La sezione **Logistica interna** legge le tratte da `data/scenarios/diagnostic-public-freight.json`: strada per cereali (10 t/giorno) e farina (4 t/giorno), viaggio di due giorni; rete elettrica per energia (8 MWh/giorno), viaggio di un giorno. Ogni limite è condiviso nei due sensi per la singola risorsa. Il pannello mostra capacità residua, scorte e modalità disponibili.

Il motore non assegna più automaticamente una capacità o una durata alle adiacenze: una tratta deve essere configurata e ammettere la risorsa. Non è ancora commercio internazionale e non comporta prezzi o pagamenti. Le merci vengono addebitate subito e accreditate una sola volta, prima della produzione nel giorno di arrivo.

Lo slot browser usa la versione v27; checkpoint precedenti non migrati automaticamente. La fixture v1 resta invariata per la validazione storica dei contratti, ma il motore accetta scenari v2 senza fonti, v3 con giacimenti espliciti, v4 con mercati locali a prezzi fissi, v5 con curve di prezzo sulle scorte, v6 con soggetti economici espliciti, v7 con linee manifatturiere assegnate, v8 con contratti di lavoro espliciti, v9 con piani di acquisto delle famiglie, v10 con scambi autonomi delle imprese, v11 con imposte alla fonte e tesoreria separata, v12 con budget/forniture pubbliche, v13 con distribuzione locale delle riserve v14 con trasporti pubblici finanziati v15 con decisioni autonome dei ministri e capitale politico v16 con nomine sovrane e titolari dei portafogli v17 con programmi economici distinti dei candidati v18 con il primo incarico del Presidente del Consiglio v19 con partiti e rappresentanza parlamentare espliciti v20 con condizioni di adesione agli accordi e v21 con criteri di attuazione e reazioni dei partiti. Dettagli nel [contratto aggiornato](design/specs/CONFIGURABLE_LOGISTICS.md).

## Approvvigionamento primario

La fixture corrente mantiene la fonte primaria introdotta da v3: una miniera sintetica in Alba Sud: 30 t di minerale di ferro, massimo 2 t/giorno, consumo di 0,2 MWh per tonnellata. Il giacimento si esaurisce dopo 15 giorni di attività senza interruzioni, senza rigenerare risorse. Input e infrastrutture sono condivisi con le altre linee; gli output sono disponibili a fine giornata.

La sezione **Giacimenti** mostra riserva, estratto, input e consuntivi. Il minerale può poi essere spedito sulla strada di Alba. Lotti, riserva residua e contabilità sono salvati nel checkpoint. Fixture v1/v2 e dati storici sono preservati. [Contratto e limiti](design/specs/PRIMARY_SUPPLY.md).

## Direttive e anteprima della prossima giornata

Il pannello **Direttive** consente di sospendere/riprendere le linee e impostare priorità da 1 (alta) a 5 (bassa). Le impostazioni si applicano dal prossimo giorno e sono salvate nel checkpoint. Sono controlli diagnostici, non un sistema ministeriale o un costo politico già implementato.

La fixture corrente del pannello `diagnostic-commitments.json` mantiene una macinazione intensiva che compete con quella ordinaria per i cinque lotti/giorno del mulino: più farina per lotto, ma più energia consumata. Le fixture precedenti restano immutate.

**Calcola prossima giornata** mostra lotti e variazioni di scorte, incluse le consegne, senza modificare tempo, risorse o RNG. Usa solo le impostazioni già applicate; cambiamenti successivi invalidano l'anteprima. Stato e slot browser v27, senza migrazione automatica dei vecchi checkpoint. [Specifiche e limiti](design/specs/PRODUCTION_DIRECTIVES.md).

## Primo mercato locale

La sezione **Mercato** permette acquisti e vendite nella provincia selezionata, con scorte e liquidità finite, prezzi espliciti legati alle scorte e preventivo integrato esatto al centesimo. Nessun credito, rifornimento gratuito del mercato o arrotondamento nascosto. Il conto è diagnostico, non ancora un bilancio pubblico. Fixture corrente del pannello scenario v21 e stato v27; i contratti precedenti rimangono disponibili. [Contratto corrente delle curve di prezzo](design/specs/LOCAL_PRICE_CURVES.md), con [contabilità e limiti di base](design/specs/LOCAL_MARKET.md).

### Come provare scarsità ed eccedenza

In Alba Nord, scegli **Cereali**, quantità **15**, **Acquista dal mercato** e premi **Calcola preventivo**: il costo è **40,00 SOL**, non 30,00, perché parte dell’ordine attraversa la soglia di scarsità. Confermando restano 5 t nel mercato e il prezzo marginale sale. Rivendere le stesse 15 t riporta esattamente ai saldi iniziali. Il preventivo è puro e non riserva merci; la conferma ricalcola il prezzo e rifiuta un totale diventato obsoleto. La curva del mercato dipende dall’inventario della controparte; le famiglie con piano essenziale generano anche domanda finanziata effettiva. Le imprese non scambiano ancora autonomamente.

## Famiglie e imprese aggregate

Nella sezione **Mercato**, scegli il soggetto che paga e riceve. Famiglie e impresa commerciale hanno conti e magazzini propri, senza accesso implicito al conto del paese. Le famiglie consumano dal proprio magazzino a fine giornata; il fabbisogno non soddisfatto resta registrato. L’anteprima include i consumi previsti. Non sono ancora implementati tasse, acquisti autonomi delle imprese o trasferimenti di proprietà durante la partita. [Contratto e esempio riproducibile](design/specs/ECONOMIC_ACTORS.md).

## Produzione delle imprese

La fixture assegna il mulino ordinario all’**Impresa molitoria di Alba Nord**: usa input propri, deposita la farina nel proprio magazzino e paga servizi operativi a un’altra impresa esplicitamente configurata. Le altre linee e la miniera restano provinciali. Scorte, liquidità e capacità condivisa limitano i lotti; nessun credito. Gli scambi autonomi sono descritti sotto. Il primo giorno produce 4 t farina private e trasferisce 0,50 SOL ai servizi, lasciando invariato il conto del paese. [Specifiche, contabilità ed esempio](design/specs/ENTERPRISE_PRODUCTION.md).

## Lavoro e salari finanziati

Il mulino assegnato all’impresa impiega le famiglie di Alba Nord con un contratto sintetico di **1 unità-lavoro e 1 SOL per lotto**. Le famiglie offrono 5 unità-lavoro al giorno, condivise tra tutti i datori di lavoro. Servizi e salari devono essere pagabili insieme dal conto dell’impresa: nessun anticipo del paese o reddito creato automaticamente.

Nella fixture di lavoro v8, prima di vendite autonome e fiscalità: l’impresa passa da 200 a **194,50 SOL**, le famiglie da 100 a **105 SOL**, i servizi ricevono **0,50 SOL**. La produzione e i consumi rimangono nei rispettivi magazzini. Contratti e capacità sono parametri dello scenario, non politiche salariali o contratti reali. [Regole, conservazione e limiti](design/specs/FUNDED_EMPLOYMENT.md).

## Acquisti essenziali delle famiglie

Le famiglie con piano comprano soltanto il fabbisogno giornaliero mancante prima del consumo, da una controparte locale e con fondi propri, entro budget, prezzi massimi e lotti espliciti. Nella fixture degli acquisti essenziali v9 usano le 2 t iniziali nei primi due giorni; il terzo comprano e consumano 1 t di farina per **3,50 SOL**, senza prelevare fondi del paese. L’anteprima mostra sia acquisto sia consumo anche quando il saldo fisico finale è zero.

Prezzi in scarsità, mercato esaurito e denaro insufficiente possono lasciare carenze reali. Nessun acquisto gratuito o recupero automatico degli arretrati. [Regole, esattezza e limiti](design/specs/HOUSEHOLD_PURCHASES.md).

### Scambi autonomi delle imprese

Il default del precedente incremento è `diagnostic-enterprise-trading.json`: approvvigionamenti prima della produzione, vendite dopo salari/servizi e prima degli acquisti essenziali. Obiettivi di inventario, riserve, budget, lotti e prezzi marginali vincolano gli scambi, sempre con merci e fondi reali. I ricavi finanziano input dal giorno successivo; nessun credito o sostegno pubblico implicito. Contatori separati, flussi lordi nell’anteprima e piani leggibili nell’interfaccia. Stato/slot v13, senza migrazione. [Contratto completo](design/specs/ENTERPRISE_TRADING.md). Per il laboratorio precedente: `python -m web.server --scenario diagnostic-household-purchases.json`.

### Imposte alla fonte e tesoreria

Il default dell’incremento fiscale v11 è `diagnostic-fiscal-treasury.json`: aliquote dichiarate del 10% sui salari e 5% sugli incassi lordi delle imprese (non utili), con trattenute finanziate dai pagamenti reali e tesoreria inizialmente vuota. Nessuna imposta sui risparmi iniziali, moneta creata, credito o spesa pubblica implicita. Conto diagnostico di mercato e tesoreria sono distinti. Preventivi e anteprime mostrano lordo, imposte e netto; i cumulati conservano le frazioni di centesimo fra pagamenti e salvataggi. Stato/slot v14 senza migrazione; vecchie fixture disponibili senza nuove imposte. [Contratto fiscale e limiti](design/specs/FISCAL_TREASURY.md).

### Budget ministeriali e forniture pubbliche

Il default dell’incremento ministeriale v12 è `diagnostic-ministerial-procurement.json`: tetti giornalieri lordi, contratti con imprese locali, prezzi/lotti/riserve e obiettivi di magazzino espliciti. Si paga solo dalla tesoreria esistente, in cambio di merci reali; i ricavi dei fornitori sono tassati. I beni restano in riserve pubbliche separate, senza distribuzione o bonus automatici. Il primo giorno il dicastero alimentare compra 0,1 t per 0,35 SOL; dopo entrate e spesa, la tesoreria contiene 0,53 SOL. Budget di scenario, non nuove competenze politiche. Stato/slot v15, nessuna migrazione. [Contratto, priorità e limiti](design/specs/MINISTERIAL_PROCUREMENT.md).

### Distribuzione controllata delle riserve

Il default dell’incremento v13 è `diagnostic-public-distribution.json`: consegne solo alle famiglie locali con fabbisogno residuo dopo gli acquisti privati, prima del consumo. Riserva minima, destinatari, limite, lotto, priorità per ID e costo di servizio sono espliciti. Le merci escono dal deposito pubblico, i compensi vanno a un’impresa locale e sono tassati; nessun credito, stockpiling o recupero automatico degli arretrati. Nella fixture v13 il primo aiuto arriva al giorno 35: 0,5 t per 0,05 SOL di distribuzione. Stato/slot v16 senza migrazione. [Contratto e limiti](design/specs/PUBLIC_DISTRIBUTION.md).

### Trasporto delle riserve fra province

Il default è ora `diagnostic-public-freight.json`: piani domestici fra depositi ministeriali su tratte esistenti, con riserve, target inclusivo dell’inbound, lotti e costi finanziati. Merci non disponibili durante il viaggio; consegne prima delle attività locali del giorno di arrivo. Capacità per risorsa/giorno condivisa con il trasporto provinciale nei due sensi. Nella fixture partono 0,1 t ai giorni 2 e 3 e arrivano ai giorni 4 e 5, costo totale 0,02 SOL. Stato/slot v17 senza migrazione. [Contratto e limiti](design/specs/PUBLIC_FREIGHT.md).

### Controlli operativi di budget e priorità

La fixture rimane scenario v14, senza nuove dotazioni. Stato/slot v18: procurement, distribuzione e trasporto hanno controlli di attività, priorità 1–5 e budget operativo entro il massimale di scenario. Solo piani interni controllati. Il pannello consente bozze, anteprima pura, applicazione atomica e scarto; un cambio di stato invalida l’anteprima. Le modifiche sono prospettiche: nessuna riscrittura di spese o cancellazione di carichi in viaggio. I checkpoint salvano i controlli applicati, non le bozze. Configurazione diagnostica, non nuove competenze politiche. [Contratto e limiti](design/specs/PUBLIC_CONTROLS.md).

### Ministri autonomi e annullamenti politici

Il pannello avviato con `python -m web.server` usa ora `diagnostic-ministerial-decisions.json` (scenario v15, stato/slot v19). Tre ministri sintetici riesaminano i piani ogni 7 giorni sulla base delle scorte disponibili alla chiusura precedente: soglia esplicita, profilo ordinario/urgenza e rendiconto prima/dopo. Nessuna nuova dotazione economica o maggiorazione dei massimali rispetto alla fixture v14.

Il paese dispone nel laboratorio di 100 punti di capitale politico e annullare una decisione corrente costa 10, con anteprima pura e conferma protetta da conflitti di sessione. L'annullamento ripristina le impostazioni precedenti, senza rimborsi o cancellazione di consegne in viaggio; il ministro può decidere nuovamente al riesame successivo. I piani governati non sono modificabili dal controllo diagnostico, per evitare un bypass gratuito. Nessuna rigenerazione automatica del capitale in questo primo incremento.

Sono ministri e portafogli iniziali di scenario, non ancora nomine interattive, premier, coalizioni o fiducia. Le competenze sovrane confermate restano intatte. [Contratto, parametri e limiti](design/specs/MINISTERIAL_DECISIONS.md).

```bash
python -m engine.demo --scenario data/scenarios/diagnostic-ministerial-decisions.json --days 3650 --seed 42
```

### Composizione del governo e nomine sovrane (corrente)

Il default CLI di `python -m web.server` è ora `diagnostic-cabinet-appointments.json`, scenario v16 e stato/slot v20. Puoi nominare un titolare dei portafogli dal roster domestico, senza costo di capitale politico o fiducia preventiva, anche a capitale zero. È possibile cumulare più portafogli. Bozza, previsione e conferma sono separate e protette da conflitti di sessione; il registro conserva le nomine applicate.

Cambiare titolare non modifica politiche in vigore, spese, scorte, carichi, costi politici o calendario dei riesami: non è un bypass dell’annullamento. Le vecchie decisioni conservano il proprio autore; le nuove riportano il titolare al riesame. I candidati non hanno ancora programmi o bonus differenti: i profili operativi appartengono al portafoglio. Premier, coalizioni e sfiducia restano fuori da questo incremento. [Contratto e limiti](design/specs/CABINET_APPOINTMENTS.md).

```bash
python -m engine.demo --scenario data/scenarios/diagnostic-cabinet-appointments.json --days 3650 --seed 42
```

Gli scenari precedenti restano disponibili senza roster inventati. I vecchi payload di stato non vengono migrati implicitamente. La demo senza `--scenario` e il costruttore Python `DiagnosticServer` conservano i rispettivi default precedenti; il default CLI del pannello è invece aggiornato.

### Programmi economici dei candidati (corrente)

`python -m web.server` usa ora `diagnostic-candidate-programs.json` (scenario v17, stato/slot v21). I candidati dichiarano per ogni portafoglio domestico soglie, priorità, attività e tetti operativi distinti: nessun bonus o nuova risorsa, nessun superamento dei massimali esistenti. I titolari iniziali conservano l’economia precedente; i programmi alternativi rendono la nomina una scelta di indirizzo reale.

La nomina resta gratuita e non riscrive politiche in vigore. Il programma agisce al successivo riesame, senza modificarne la data. L’anteprima confronta mantenere il titolare oppure nominare il candidato, fino al prossimo riesame e a quello seguente: cassa finale, spese, scorte, carenze, aiuti e trasporti usando la stessa simulazione. Stime condizionate, non promesse oltre l’orizzonte o intervalli probabilistici. Al giorno 8, per esempio, Lucia può finanziare un lotto reale da 35 centesimi e portare la riserva da 0,5 a 0,6 t dove Elena sospenderebbe gli acquisti.

Le vecchie decisioni restano validate contro il programma del loro autore, anche dopo sostituzioni e annullamenti. Vecchie fixture intatte, nessun roster o programma aggiunto agli scenari precedenti. [Contratto completo](design/specs/CANDIDATE_PROGRAMS.md).

```bash
python -m engine.demo --scenario data/scenarios/diagnostic-candidate-programs.json --days 3650 --seed 42
```

### Primo incarico del Presidente del Consiglio (incremento v22)

Nell’incremento v22 `python -m web.server` usava `diagnostic-prime-minister.json` (scenario v18, stato/slot v22). Il sovrano può assegnare il primo incarico dal roster domestico **senza fiducia preventiva o costo politico**, anche a capitale zero o a una persona già ministro. Il ruolo è distinto dai portafogli: non applica automaticamente il programma personale del premier, non azzera riesami o politiche e non crea bonus.

Il quadro del governo riunisce titolare, ministri, programmi, controlli applicati, prossimi riesami, ultime decisioni e conti effettivi. `GET /api/government` e il pulsante di aggiornamento sono letture pure. Selezione/verifica/conferma della nomina sono separate e protette da conflitti di sessione; checkpoint e reset conservano/ripristinano gli incarichi appropriati.

È solo la nomina iniziale: revoca, sostituzione, sfiducia, coalizioni e durata del governo restano aperte, non introdotte implicitamente. L’assenza dei relativi comandi non è una regola di irrevocabilità. I paesi esteri mantengono titolari e governi iniziali; gli scenari precedenti non ricevono premier inventati. [Contratto completo](design/specs/PRIME_MINISTER.md).

```bash
python -m engine.demo --scenario data/scenarios/diagnostic-prime-minister.json --days 3650 --seed 42
```

### Revoca e sostituzione gratuite del premier

Confermate dall’utente la **revoca sovrana libera e gratuita** e la **sfiducia rimandata al sistema parlamentare**. Nell’incremento v23 il pannello usava la fixture scenario v18; ora il Parlamento la estende alla v19 e lo stato/slot è v24. Puoi revocare lasciando l’incarico vacante, nominare nuovamente (anche la stessa persona) oppure sostituire contestualmente il premier in un solo atto. Nessun costo, voto preventivo o limite di capitale politico.

Gli atti non cambiano ministeri, programmi, decisioni in vigore, conti, scorte, carichi o riesami. Il costo per annullare una decisione economica resta distinto e invariato. Lo storico del ciclo conserva fino a 200 atti, ID monotoni e l’ultimo atto per paese; bozze e verifiche restano separate dalla conferma e protette da conflitti di sessione. [Contratto completo](design/specs/PREMIER_CYCLE.md).

Nessuna sfiducia, coalizione o scadenza del governo è stata introdotta. Vecchi JSON immutati e nessuna migrazione implicita dei payload di stato precedenti.

### Primo Parlamento sintetico (incremento v24)

Nell’incremento v24 `python -m web.server` apriva `diagnostic-parliament.json` (**scenario v19, stato/slot v24**). La rappresentanza di Alba dichiara 100 seggi: Patto Civico45, Lega Sociale35, Unione Territoriale20. Questi tre partiti sono contenuti sintetici configurabili, non un numero imposto al gioco né programmi/ideologie dedotti dai nomi.

Il pannello e `GET /api/parliament` mostrano i seggi e quanti mancano a ciascun partito per superare metà (51 nella fixture). È un conteggio aritmetico, **non una regola di fiducia, un quorum o un limite alle nomine sovrane**. Nessun sostegno al governo, coalizione, elezione, scadenza o sfiducia automatici. Il ciclo gratuito del premier e le decisioni economiche rimangono invariati.

Seggi salvati e validati, lettura pura, vecchi dati intatti e regimi esteri conservati. Gli scenari senza dati parlamentari non ricevono camere inventate. [Contratto completo e limiti](design/specs/PARLIAMENT.md).

```bash
python -m engine.demo --scenario data/scenarios/diagnostic-parliament.json --days 3650 --seed 42
```

### Proposte sovrane e adesione volontaria (incremento v25)

Nell’incremento v25 `python -m web.server` apriva `diagnostic-coalition.json` (**scenario v20, stato/slot v25**). Come confermato dall’utente, il sovrano propone e ogni partito decide secondo condizioni programmatiche esplicite: nessuna adesione imposta, affiliazione dedotta o casualità nascosta. La verifica mostra accettazioni/rifiuti motivati e seggi prima della conferma.

Nella fixture si possono ottenere65 o55 seggi con programmi diversi, oppure accordi di minoranza. Un nuovo accordo accettato sostituisce il precedente; un rifiuto totale registra il tentativo senza cancellare un patto già accettato. Il sostegno è riferito allo specifico incarico del premier: sostituzione/revoca o successiva rinomina della stessa persona non lo trasferiscono né riattivano.

Gli impegni sono dichiarazioni politiche: **nessuna politica economica applicata automaticamente, nessun bonus o costo di rottura inventato**. Nomina e revoca restano gratuite senza fiducia preventiva; nessuna sfiducia o caduta automatica. Attuazione/credibilità e reazioni alle promesse disattese restano da concordare. Ultima proposta e ultimo accordo persistiti, non storico completo delle trattative. [Contratto e limiti](design/specs/COALITIONS.md).

```bash
python -m engine.demo --scenario data/scenarios/diagnostic-coalition.json --days 3650 --seed 42
```

### Attuazione degli impegni e reazione dei partiti (incremento v26)

`python -m web.server` apre `diagnostic-commitments.json` (**scenario v21, stato/slot v26**). Come scelto dall’utente, ogni impegno ha un criterio esplicito di politica operativa o risultato reale. Nel primo laboratorio: attività dei piani e quantità di aiuti realmente distribuite, con soglie e tempi visibili prima della firma. Nessuna politica viene applicata automaticamente.

Alla verifica negativa il partito **avvisa ma continua a sostenere**; se il problema persiste alla verifica dopo il termine dichiarato, ritira i propri seggi. Un controllo positivo cancella l’avviso. Dopo il ritiro non c’è rientro automatico: serve un nuovo accordo accettato. Il ritiro non è sfiducia, non rimuove il premier e non aggiunge costi o limiti alle competenze sovrane.

La fixture usa7 giorni fra verifiche e7 giorni dopo l’avviso: parametri configurabili, non una durata universale. Scarsità, fondi o assenza di bisogni residui possono impedire il risultato promesso; la verifica non crea merci per soddisfarlo. Stato e calendario sono conservati nei checkpoint anche a metà avviso; scenari precedenti senza monitoraggi retroattivi. [Contratto e limiti](design/specs/COMMITMENTS.md).

```bash
python -m engine.demo --scenario data/scenarios/diagnostic-commitments.json --days 3650 --seed 42
```

### Rendiconto osservato delle consegne (corrente)

Il pannello mantiene `diagnostic-commitments.json` (**scenario v21 invariato, stato/slot v27**, motore `delivery-audit-1`). Durante ogni distribuzione registra bisogno residuo, scorte, attività e fondi disponibili, non ricostruisce le cause dai saldi finali. Distingue limite giornaliero, riserve/scorte, lotti, disattivazione, budget e liquidità; conta anche i giorni senza bisogno residuo.

Il rendiconto è **per contratto e con ripartizione ordinata**, non una stima controfattuale o una colpa attribuita al ministro. Vincoli diversi possono coesistere; togliere il primo non garantisce il risultato. I risultati degli impegni mostrano la finestra esatta della verifica, congelata anche se il rapporto generale viene aggiornato ai giorni successivi.

`GET /api/delivery-audit` e pannello sono letture pure. Nessun effetto su economia, politiche, avvisi, ritiri o poteri sovrani. Checkpoint conservano fotografie, contatori e baseline; scenari senza distribuzione non ricevono cause inventate. Vecchi JSON intatti e nessuna migrazione implicita dei vecchi stati. [Contratto e limiti](design/specs/DELIVERY_AUDIT.md).
