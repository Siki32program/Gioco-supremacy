# Osservatorio — pannello diagnostico browser

6 novembre 2026. Primo adattatore HTTP al motore di riferimento Python. Non è la campagna globale né un backend multiplayer pronto per produzione.

## Avvio

Dalla radice, con le dipendenze Python già installate:

```sh
.venv/bin/python -m web.server --port 8000
```

Il server ascolta su `0.0.0.0`, funziona tramite l'anteprima proxata di Arena e non richiede Node o dipendenze frontend. HTML, CSS e JavaScript sono locali, senza CDN, font remoti o richieste browser verso localhost. Il frontend usa URL `/api/...` relativi allo stesso host.

## Funzioni disponibili

- Data, giorni completati, pausa, velocità 1x/2x/3x e progresso frazionario.
- Avanzamento manuale di uno o trenta giorni **solo in pausa**.
- Tre province selezionabili in uno schema di adiacenza, non una mappa geografica.
- Magazzino per risorsa: scorte, consumi e produzione cumulativa nella rispettiva unità fisica.
- Capacità di linea/infrastruttura e lotti completati, totali e nell'ultima giornata.
- Slot manuale nel `localStorage` del browser; ripristino esplicito, nessun autosalvataggio.
- Export/download e import di un checkpoint JSON identico al formato su file del motore. Nessun passaggio attraverso calcoli JavaScript: si conserva il testo del checkpoint e si valida sul server.
- Reset con conferma; non cancella lo slot locale.

La UI e le sue schede riepilogative sono specifiche per la fixture Alba/Bruma. L'esempio di ricetta visibile descrive la macinazione della fixture anche quando si osserva una provincia senza linee: il pannello segnala separatamente l'assenza di produzione locale. Non è un generatore universale di UI per scenari arbitrari.

## Responsabilità e tempo

Python è l'unica autorità della simulazione. Il browser trasmette comandi, non calcola output produttivi. I tick provengono da intervalli di tempo interi misurati con `performance.now`, inviati circa ogni 250 ms, al massimo 2000 ms per richiesta. Le richieste sono serializzate per evitare che una risposta vecchia sovrascriva quella di un comando successivo. Un tick in volo non accumula una coda di altri tick.

Il pannello mette in pausa all'apertura e quando la pagina diventa nascosta. Nessun recupero del tempo offline. Il server non avanza autonomamente quando non riceve tick. Rallentamenti o richieste fallite possono rallentare il tempo reale: il contratto diagnostico privilegia assenza di catch-up non controllato, non sincronizzazione wall-clock perfetta. Le funzioni headless restano disponibili per verificare la sequenza esatta.

Più schede con lo stesso token possono inviare comandi alla stessa sessione: usare una sola scheda attiva per simulazione. Non esiste ancora elezione di un leader fra schede.

## Sessione e persistenza

Ogni sessione mantiene lo stato in memoria server. Cookie HttpOnly/SameSite=Strict come fallback; il frontend conserva inoltre un token casuale in `sessionStorage` e lo trasmette nell'header `X-Regno-Session`. Questo permette il funzionamento in anteprime incorporate in cui i cookie di terze parti sono bloccati. Il token resta nello stesso origin e non è inserito negli URL.

Sessioni inattive oltre un'ora scadono; limite 128 sessioni, espulsione della meno recente se raggiunto. Un riavvio del server perde le sessioni: lo slot locale o il file esportato sono i soli backup persistenti. Anche cambio origin dell'anteprima o cancellazione dei dati browser può rendere indisponibile lo slot: esportare il file per conservarlo fuori dal browser. Se `localStorage` non è disponibile, viene mostrato l'errore e resta l'export su file.

Non è stato scelto un sistema definitivo di slot/salvataggi della campagna: questo singolo slot manuale è una convenzione del laboratorio.

## API e limiti

- `GET /api/state`: snapshot stato v6.
- `GET /api/export`: envelope checkpoint v1 con payload stato v6 e checksum.
- `POST /api/command`: `pause`, `speed`, `tick`, `step`, `reset` con campi esatti.
- `POST /api/import`: checkpoint; validazione condivisa con la persistenza su file, checksum e controllo di corrispondenza con la fixture inclusa.

Import/command falliti non aggiornano lo stato. Richieste JSON limitate a 1 MB, tick a 2000 ms e step a 30 giorni. JSON duplicato, non finito e versioni non supportate vengono rifiutati. Importare uno scenario diverso, anche valido, è deliberatamente escluso da questo adattatore.

Header personalizzato obbligatorio sui POST e controllo dell'Origin quando presente. Nessun CORS aperto. CSP per risorse locali, `nosniff`, risposte non memorizzate in cache. Nessun blocco iframe incompatibile con la preview. File statici serviti da una allowlist, non dalla radice della repository; dati visualizzati con `textContent`.

Questi accorgimenti **non sostituiscono autenticazione, HTTPS e hardening di produzione**: il token è una capability di laboratorio, il server standard Python non va esposto pubblicamente come servizio di produzione. Non implementati rate limit, account, storage durabile server, quote aggregate, controllo di concorrenza fra schede o protezione da richieste lente. I messaggi di errore tecnici provenienti dal validatore possono includere termini inglesi.

## Verifiche eseguite

- Suite Python corrente: 187 test, inclusi 22 di integrazione HTTP con server reale su porta temporanea.
- `node --check web/static/app.js` (controllo sintattico in CI; Node non serve per avviare il pannello).
- Verifica locale Chromium: connessione, giorno manuale, produzione, slot, download/export, file import, velocità 3x, pausa e ripristino. Viewport desktop 1440 e mobile 390 px senza overflow orizzontale e senza errori JavaScript.

La verifica Chromium locale non è ancora una suite browser installata in CI. I test automatici HTTP verificano isolamento sessioni, funzionamento senza cookie, protezioni Origin/header, limiti, comandi errati, corruzione dei checkpoint, import atomico e scadenza della sessione. La suite precedente su determinismo e produzione resta invariata e passa.

## Prossimo incremento

Trasferimenti provinciali conservativi con capacità e tempi di trasporto, iniziando da un contratto esplicito e testando nessuna duplicazione di risorse in viaggio o alla consegna. Non confondere trasporto con compravendita: prezzi, proprietà e pagamenti richiedono un modello successivo. Lo scenario globale e i dettagli istituzionali restano incompleti e non vengono sostituiti dalla fixture.

### Aggiornamento trasporti

Implementata la logistica interna: form di spedizione, carico, data prevista e stato delle ultime 10 spedizioni. Stato v3 e slot browser dedicato v3, senza migrazione automatica dello slot precedente. Il contratto e le verifiche aggiuntive sono in [TRANSPORT.md](TRANSPORT.md). Anche i controlli sulla quantità, sulla disponibilità e sui permessi sono eseguiti sul server.

### Aggiornamento rete configurabile

Il pannello ora legge tratte, modalità, risorse ammesse, durate e capacità dallo scenario v2; stato/checkpoint payload v4 e slot locale dedicato v4. Sono rimossi i limiti fissi dal form e dai messaggi. Vedere [CONFIGURABLE_LOGISTICS.md](CONFIGURABLE_LOGISTICS.md) per fixture corrente, vincoli e compatibilità. Il vecchio paragrafo trasporti descrive l'incremento storico v3, non il payload attuale.

### Aggiornamento giacimenti

La fixture corrente è `synthetic-v3.json`; il motore usa payload e slot browser v5. Aggiunta sezione **Giacimenti**, con riserva, input e consuntivi estrattivi. Il magazzino e il trasporto includono il minerale di ferro estratto. Specifiche e compatibilità: [PRIMARY_SUPPLY.md](PRIMARY_SUPPLY.md). I paragrafi degli incrementi v3/v4 sopra sono riferimenti storici.

### Aggiornamento direttive e anteprima

La fixture corrente è `diagnostic-directives.json` (contratto scenario v3), con payload e slot browser v6. Aggiunti controlli di attività/priorità e `GET /api/preview` per una proiezione su copia del prossimo giorno. Il server restituisce snapshot di base e anteprima coerenti sotto lock; la simulazione non viene modificata. Vedere [PRODUCTION_DIRECTIVES.md](PRODUCTION_DIRECTIVES.md). I paragrafi dei precedenti incrementi restano riferimenti storici.

## Aggiornamento: mercato locale

L’incremento successivo introduce il [mercato locale](LOCAL_MARKET.md), con fixture scenario v4 e checkpoint/slot v7. Le indicazioni v6 sopra descrivono il contratto precedente; non è prevista migrazione automatica. Direttive e anteprima mantengono la propria semantica.

## Aggiornamento: prezzi dipendenti dalle scorte

Il contratto corrente è descritto in [Domanda, offerta e prezzi locali](LOCAL_PRICE_CURVES.md): fixture scenario v5, stato/slot v8, preventivo puro del motore e prezzi marginali a tre fasce. Le versioni precedenti sopra documentate restano disponibili come contratti storici, senza migrazione automatica. Nessun consumo autonomo o nuovo soggetto economico introdotto.

## Aggiornamento: soggetti economici

Il nuovo [contratto dei soggetti economici](ECONOMIC_ACTORS.md) introduce scenario v6, stato/slot v9, conti e magazzini separati di famiglie/imprese, consumi effettivi e carenze. `actor_id` opzionale in quote/trade seleziona il partecipante senza cambiare la curva integrata; il conto del paese non copre spese private. I contratti precedenti rimangono disponibili, senza migrazione dei vecchi checkpoint.

## Aggiornamento: produzione d’impresa

La [produzione delle imprese](ENTERPRISE_PRODUCTION.md) aggiunge assegnazioni esplicite, input/output privati e costi operativi con destinatari dichiarati. Contratto corrente: scenario v7, stato/slot v10; nessuna migrazione automatica. Le linee non assegnate restano provinciali e i contatori di produzione territoriali includono tutti i titolari. Non si introducono ancora salari o imposte.

## Aggiornamento: lavoro e salari

Il contratto corrente [Lavoro e salari finanziati](FUNDED_EMPLOYMENT.md) aggiunge scenario v8, stato/slot v11, capacità lavorativa condivisa e paghe per lotto da imprese a famiglie. Il budget d’impresa copre insieme servizi e salari; il conto del paese non finanzia le retribuzioni. Nessuna migrazione automatica dei checkpoint precedenti o modifica politica dei contratti.

## Aggiornamento: acquisti essenziali

Il contratto corrente [Acquisti essenziali delle famiglie](HOUSEHOLD_PURCHASES.md) introduce scenario v9, stato/slot v12 e domanda autonoma entro fondi, budget, prezzi e lotti espliciti. I salari possono finanziare acquisti prima del consumo; niente credito, merci gratuite o piani impliciti negli scenari precedenti. L’anteprima mostra i flussi lordi e le carenze residue. Nessuna migrazione automatica dei checkpoint precedenti.

## Aggiornamento: scambi autonomi delle imprese

Il [contratto corrente](ENTERPRISE_TRADING.md) introduce scenario v10 e stato/slot v13, nuovi default demo/pannello e acquisti/vendite industriali finanziati. I piani essenziali restano invariati; lo scenario v9 precedente resta selezionabile esplicitamente. Nessuna migrazione automatica.

## Aggiornamento: fiscalità alla fonte

Il [contratto corrente](FISCAL_TREASURY.md) introduce scenario v11, stato/slot v14 e la nuova fixture di default: trattenute sui salari e sugli incassi lordi delle imprese, tesorerie separate e previsioni lordo-imposte-netto. Le vecchie fixture restano senza imposte; nessuna migrazione dei checkpoint. Le dichiarazioni di assenza di fiscalità nelle sezioni precedenti descrivono quegli incrementi storici.

## Aggiornamento: spesa pubblica finanziata

Il [contratto corrente](MINISTERIAL_PROCUREMENT.md) introduce scenario v12, stato/slot v15, budget di scenario e acquisti pubblici con consegne reali. La tesoreria sottrae le uscite e i fornitori dichiarano incassi pubblici tassati. Nessuna migrazione dei vecchi checkpoint; fixture precedenti senza spese implicite. Le assenze di spesa descritte sopra riguardano il precedente incremento fiscale.

## Aggiornamento: distribuzione locale delle riserve

Il [contratto corrente](PUBLIC_DISTRIBUTION.md) introduce scenario v13, stato/slot v16 e aiuti in natura con costi espliciti. Le scorte ministeriali ora sottraggono le quantità distribuite; il target limita lo stock corrente e permette rifornimenti finanziati, non fissa un tetto agli acquisti di tutta la partita. Si aggiungono costi di distribuzione alla tesoreria e incassi tassati ai prestatori. Le assenze di distribuzione descritte sopra riguardano quegli incrementi precedenti. Nessuna migrazione dei checkpoint.

## Aggiornamento: trasporto pubblico interprovinciale

Il [contratto corrente](PUBLIC_FREIGHT.md) introduce scenario v14, stato/slot v17, viaggi domestici finanziati e capacità condivise. I depositi destinatari possono distribuire risorse previste da piani inbound senza contratti di procurement fittizi, ma solo dopo l’arrivo. I limiti alle sole risorse di acquisto nelle sezioni precedenti descrivono l’incremento v13. Nessuna migrazione dei checkpoint.

## Aggiornamento: controlli operativi applicabili

Il [contratto corrente](PUBLIC_CONTROLS.md) introduce stato/slot v18 sullo stesso scenario v14 e sulla stessa fixture. Budget operativi entro i massimali originali, attività e priorità sono modificabili come controlli diagnostici interni, con bozza/anteprima/applicazione. Contratti, aliquote e massimali di scenario restano immutabili; le dichiarazioni precedenti di assenza di controlli descrivono i vecchi incrementi. Nessuna migrazione dei checkpoint.

## Aggiornamento: primo ciclo politico ministeriale

Il [contratto corrente](MINISTERIAL_DECISIONS.md) introduce scenario v15 e stato/slot v19. Il pannello CLI usa la nuova fixture `diagnostic-ministerial-decisions.json`. I piani affidati ai ministri non sono più editabili dai controlli diagnostici: si annullano decisioni correnti con costo esplicito di capitale politico, anteprima e conferma. I vecchi scenari mantengono la configurazione diagnostica; la vecchia descrizione di assenza di politica si riferisce al precedente incremento. Nessun cambiamento ai poteri sovrani, ai contratti o ai massimali originali.

## Aggiornamento: composizione del governo e nomine

Il [contratto corrente](CABINET_APPOINTMENTS.md) introduce scenario v16 e stato/slot v20. Il default CLI è `diagnostic-cabinet-appointments.json`: persone separate dai portafogli, nomine senza costo o fiducia preventiva, titolari e autori storici persistenti. I vecchi scenari mantengono ministri fissi senza roster. Nessuna politica è annullata dalla sostituzione e nessun riesame viene riavviato. Le precedenti affermazioni di assenza di nomine interattive descrivono l’incremento v19. Premier, coalizioni e sfiducia restano fuori dal perimetro.

## Aggiornamento: programmi dei candidati

Il [contratto corrente](CANDIDATE_PROGRAMS.md) introduce scenario v17 e stato/slot v21, default CLI `diagnostic-candidate-programs.json`. Le persone hanno programmi espliciti diversi, applicati ai riesami senza bonus o cambiamenti immediati delle politiche. La nomina include due confronti condizionati con il titolare mantenuto. Negli scenari v16 e precedenti i profili restano condivisi; le precedenti affermazioni di assenza di programmi personali descrivono quel perimetro. Nessun nuovo vincolo alle competenze sovrane o fiducia preventiva.

## Aggiornamento: primo incarico del Presidente del Consiglio

Il [contratto corrente](PRIME_MINISTER.md) introduce scenario v18, stato/slot v22 e default CLI `diagnostic-prime-minister.json`. Nomina iniziale libera e gratuita senza fiducia preventiva, distinta dai portafogli, con quadro unitario del governo. Nessun effetto automatico sui programmi o sui conti; ruoli esteri e JSON precedenti preservati. Le precedenti affermazioni di assenza del ruolo del premier descrivono il vecchio incremento. Revoca, sostituzione, sfiducia e durata del governo restano aperte.

## Aggiornamento: ciclo sovrano del premier

Il [contratto corrente](PREMIER_CYCLE.md) introduce stato/slot v23 sullo stesso scenario v18. L’utente ha confermato revoca libera e gratuita e rinvio della sfiducia al sistema parlamentare: sono ora disponibili revoca con vacanza, nuova nomina e sostituzione contestuale, senza effetti sui ministeri o sui conti. Il precedente limite al solo primo incarico e le indicazioni che la revoca fosse ancora aperta descrivono l’incremento v22 e sono superati. Sfiducia, coalizioni e durata non sono implementate qui.

## Aggiornamento: prima rappresentanza parlamentare

Il [contratto del Parlamento](PARLIAMENT.md) porta la fixture corrente a scenario19 e lo stato/slot a24, con partiti e seggi espliciti e report puro. Le regole del ciclo sovrano restano invariate: nomina/revoca libere e gratuite, nessun requisito di maggioranza. Le precedenti indicazioni di versione in questo documento descrivono il relativo incremento. Il Parlamento non deduce coalizioni, fiducia o sfiducia dalla rappresentanza; non cambia risorse o regimi esteri.

## Aggiornamento: primi accordi espliciti

Il [contratto degli accordi](COALITIONS.md) introduce scenario20/stato e slot25: il sovrano propone, i partiti rispondono secondo condizioni esplicite concordate dall’utente. Il sostegno non è dedotto dai seggi e non applica politiche o vincoli alle nomine/revoca gratuite. Le precedenti versioni indicate descrivono il relativo incremento. La sfiducia e l’attuazione delle promesse restano fuori dal perimetro.

## Aggiornamento: attuazione e reazioni

Il [contratto degli impegni](COMMITMENTS.md) introduce scenario21/stato e slot26. L’utente ha scelto criteri espliciti per impegno e avviso seguito da possibile ritiro: sono ora osservate impostazioni operative e distribuzioni reali, senza attuazione automatica delle politiche, sfiducia o caduta del premier. Le precedenti versioni/indicazioni che non esistessero reazioni descrivono il relativo incremento. Credibilità, penalità e regole costituzionali restano aperte.

## Aggiornamento: rendiconto osservato

Il [contratto del rendiconto](DELIVERY_AUDIT.md) porta stato/slot a27 senza cambiare lo scenario21. Osservazioni al punto di servizio e finestre congelate spiegano gli scostamenti degli impegni di distribuzione, senza ricostruzioni dal saldo finale, attribuzioni automatiche di responsabilità o cambi alle reazioni già concordate. Le indicazioni di versione precedenti descrivono il relativo incremento.
