# Proposte sovrane e adesione volontaria dei partiti

## Decisioni esplicite dell'utente

- Il **sovrano propone** l'accordo e sceglie i partiti da invitare; non impone le adesioni.
- Ogni partito risponde secondo **condizioni programmatiche esplicite**, senza casualità nascosta, con motivazioni leggibili.
- Il patto non applica automaticamente politiche economiche. Nomina/revoca del premier restano libere e gratuite; sfiducia rimandata al relativo sistema parlamentare.

## Versioni

Scenario **v20**, fixture corrente `diagnostic-coalition.json`; stato e slot **v25**, motore `coalition-1`. La nuova fixture clona integralmente economia, persone/programmi, incarichi, partiti/seggi e governi di v19. Aggiunge soltanto condizioni di adesione esplicite e identità/versione della fixture. Tutti i JSON precedenti rimangono intatti.

```bash
python -m web.server --port 8000
python tools/validate_scenario.py data/scenarios/diagnostic-coalition.json
python -m engine.demo --scenario data/scenarios/diagnostic-coalition.json --days 3650 --seed 42
python -m unittest tests.test_coalition tests.test_coalition_web -v
```

CLI web usa la nuova fixture; costruttore programmatico del server e default della demo headless restano ai precedenti default tecnici. Scenari v2–v20 supportati; quelli senza regole inizializzano `{next_id:1,proposals:{},agreements:{}}`, senza inventare partiti/accordi. Payload di stato precedenti a v25 rifiutati senza migrazione implicita; envelope save v1 invariato.

## Regole dichiarate e significato degli impegni

`scenario.coalition_rules[country]` dichiara:

- `topics`: indirizzi programmatici con etichetta e opzioni nominate;
- `parties`: esattamente i partiti della camera configurata, ciascuno con `requirements`, topic → lista di opzioni ammesse.

Il paese deve avere una camera e un incarico di premier configurati. Ogni requisito deve riferirsi a topic/opzioni esistenti; liste non vuote e senza duplicati. `{requirements:{}}` significa esplicitamente nessuna condizione aggiuntiva, non una preferenza inventata. Etichette non vuote e opzioni distinguibili. Nessuna affiliazione dei candidati o ideologia è ricavata dai nomi.

La proposta deve scegliere **esattamente un'opzione per ogni topic**, invitare almeno un partito domestico senza duplicati e riferirsi al premier attualmente in carica. Non servono partito di appartenenza, maggioranza o capitale politico disponibile. I partiti non invitati non sono contati nell'accordo proposto.

Ogni partito invitato accetta se e solo se sono soddisfatte **tutte** le sue condizioni; ogni lista di opzioni ammesse vale come alternativa sul singolo topic. Il report elenca condizioni non soddisfatte, opzione offerta e opzioni richieste. Un partito che rifiuta non viene contato nel sostegno. Nessuna estrazione RNG o bonus nascosto.

Gli impegni sono **dichiarazioni programmatiche**, non decreti economici né ordini ai ministri. L'accettazione valuta il testo strutturato offerto, non verifica la futura attuazione, sostenibilità finanziaria o compatibilità con ogni programma ministeriale. Attuazione, credibilità, costo delle concessioni, reazioni a promesse disattese e rottura dei patti non sono ancora modellati. Non si pretende che il semplice accordo realizzi aiuti o infrastrutture.

## Fixture e risultati numerici

Due temi sintetici:

- Aiuti: `TARGETED` (aiuti mirati) oppure `EXTENDED` (estensione degli aiuti).
- Logistica: `LOCAL` (priorità locale) oppure `CONNECTED` (collegamenti fra province).

Condizioni **autoriali della fixture**, non preferenze dedotte dai nomi:

- Patto Civico,45 seggi: aiuti `TARGETED`.
- Lega Sociale,35 seggi: aiuti `EXTENDED`.
- Unione Territoriale,20 seggi: logistica `CONNECTED`.

Invitando tutti: `TARGETED+CONNECTED` → Civico/Territoriale accettano, Sociale rifiuta; **65 seggi**. `EXTENDED+CONNECTED` → Sociale/Territoriale accettano, Civico rifiuta; **55 seggi**. Invitare solo Civico con il primo programma forma un accordo di **45 seggi**, comunque valido. Invitare soltanto Sociale con `TARGETED` produce rifiuto totale.

Il conteggio oltre metà mantiene il significato solo aritmetico del [Parlamento](PARLIAMENT.md): nessun quorum, voto di fiducia, diritto esclusivo a governare o vincolo alle nomine sovrane. Il premier può restare in carica senza accordo o senza maggioranza. Guerra, trattati, nomine e riforme restano competenze sovrane senza autorizzazione parlamentare.

## Proposta, accordo e incarico del premier

`propose_coalition(state,parties,terms)` è una funzione pura a copia validata. La conferma registra sempre l'ultima proposta e le informazioni necessarie a ricalcolare le risposte deterministiche.

- Con almeno un'adesione, il nuovo accordo sostituisce il precedente: il report conta solo gli aderenti al nuovo patto. La verifica mostra esplicitamente questo effetto prima di confermare. Non c'è una fusione nascosta fra patti o doppio conteggio dei seggi.
- Con rifiuto totale, la proposta è registrata ma **non distrugge un accordo precedente**. Se non c'era accordo, resta assente.
- Si conservano **ultima proposta e ultimo accordo**, non uno storico completo delle trattative. Gli ID sono monotoni e il contatore non è azzerato quando cambia il premier.

Il record contiene ID, giorno, candidati/partiti e termini offerti, più `premier_id` e `premier_event_id`. L'ID dell'atto di nomina/sostituzione identifica lo specifico incarico. Il valore0 identifica un titolare iniziale di scenario senza inventargli una data di nomina.

Il sostegno corrente vale soltanto se candidato e incarico corrispondono ancora al premier attuale. Revoca o sostituzione fanno cessare l'applicabilità del vecchio patto **senza modificare o cancellare i suoi record**. Rinominare successivamente la stessa persona non riattiva l'accordo: serve una nuova proposta accettata. Il cambio dei soli ministri non trasferisce né azzera il patto, che resta riferito al premier.

Nessuna scadenza automatica, elezione, sfiducia, rimozione del premier o cambio ministeriale deriva dai seggi. Non sono ancora implementati un comando di scioglimento manuale del patto o il ritiro autonomo del sostegno per violazione degli impegni: non viene trasformata questa assenza in una regola costituzionale di irrevocabilità del patto.

## Conservazione e validazione

Proporre ha costo0 nel primo incremento: non si inventano una tassa di negoziazione, emissioni di capitale politico o bonus di coalizione. Nessun costo di rottura ancora definito. Cambia **soltanto** `state.coalition`; sono invariati:

- premier, ministri, programmi personali, controlli e decisioni già in vigore;
- capitale politico, denaro, entrate/spese, fondi, prezzi e salari;
- scorte, produzione, forniture, distribuzione e carichi in viaggio;
- giorni, progressi temporali, riesami e RNG;
- seggi, forme di governo e incarichi degli altri paesi.

Annullare una decisione economica rimane distinto e continua a costare il capitale politico previsto dal [ciclo ministeriale](MINISTERIAL_DECISIONS.md). Un patto non è un bypass dei controlli o un reset delle politiche.

La validazione controlla paesi/partiti/topic/opzioni, tipi interi stretti, ID e contatore, calendario, candidato domestico, riferimento all'incarico e coerenza fra proposta e accordo. Le risposte non sono campi arbitrari accettati dal client: sono ricalcolate dalle regole, e un accordo deve avere almeno un'adesione. Non si accettano nomine o adesioni estere via un parametro paese.

Il registro del premier è limitato a200 atti: se un riferimento storico è stato compattato si può controllare soltanto la coerenza residua, non autenticare tutta la cronologia perduta. Due atti nello stesso giorno non hanno un timestamp subgiornaliero comune fra i due registri; le API garantiscono l'ordine degli atti reali sotto lock, il solo payload non prova una cronologia intragiornaliera. Checksum/fingerprint sono integrità e concorrenza, non autenticazione.

## Report, HTTP e UI

- `coalition_report(state)` è puro: ultima proposta, risposte e motivazioni, ultimo accordo, seggi aderenti e applicabilità al premier corrente. Restituisce strutture indipendenti.
- `GET /api/coalition` restituisce `{state,coalition}` senza avanzare la simulazione.
- `POST /api/coalition-preview` accetta esattamente `{parties,terms}`: risposte previste, costo0, accordo risultante e fingerprint; nessun atto è applicato.
- Comando `propose_coalition` richiede esattamente partiti, termini e `preview_basis` oltre ad `action`.

La verifica lega **stato intero, invitati e termini**; l'ordine degli invitati non cambia il significato della proposta. Cambi di tempo, incarico, accordo o bozza invalidano la conferma. Ricalcolo e commit sono sotto lock; doppie conferme e richieste superate non producono effetti parziali. Vincoli di origine/sessione e campi/tipi restano rigorosi. Le funzioni headless non richiedono una verifica HTTP.

Il pannello mostra condizioni prima di proporre, scelta di invitati e impegni, verifica separata, risposte motivate, seggi dopo conferma, accordo effettivo e suo riferimento al premier. Mostra gli impegni dell'accordo, non solo quelli della bozza corrente. Scarto non cambia lo stato. I testi sono inseriti come testo DOM, non HTML.

Slot v25/export conservano proposta, accordo e contatore, non bozze o verifiche. Importazione/ripristino/reset cancellano le bozze; reset ricrea premier/partiti iniziali e nessun patto. Importazioni web restano limitate alla fixture servita.

## Verifiche e seguito

14 test engine +4 HTTP aggiunti ai553 precedenti: adesioni/rifiuti/alternative/minoranze, rifiuto totale che conserva il patto, sostituzione esplicita dell'accordo, purezza e conservazione di tutti gli altri campi, capitale zero, riferimenti/candidati/tipi/opzioni invalidi, assenza di imposizione estera, premier iniziale, cambio/rinomina e compattazione senza riattivazione, checkpoint/realtime/ripresa3650, fingerprint diversi o superati, duplicati e API rigorose.

Chromium390/1440: bozze/scarto, motivazioni e65 seggi, invalidazione termini/tempo/remoto, conferma, rifiuto totale, sostituzione premier e sostegno0 con record preservato, slot25/ripristino, nessun errore JS/overflow. Fixture20 e demo3650 aggiunte in CI; dati precedenti intatti.

Prossimo passo consigliato: concordare **attuazione degli impegni e reazione dei partiti**, distinguendo promessa, politiche effettive e disponibilità finanziaria. Eventuale ritiro del sostegno non deve diventare sfiducia o caduta automatica del premier senza una scelta esplicita sulle relative regole, ancora aperte.

## Aggiornamento: attuazione e reazioni

Il [contratto degli impegni](COMMITMENTS.md) introduce scenario21/stato e slot26. L’utente ha scelto criteri espliciti per impegno e avviso seguito da possibile ritiro: sono ora osservate impostazioni operative e distribuzioni reali, senza attuazione automatica delle politiche, sfiducia o caduta del premier. Le precedenti versioni/indicazioni che non esistessero reazioni descrivono il relativo incremento. Credibilità, penalità e regole costituzionali restano aperte.
