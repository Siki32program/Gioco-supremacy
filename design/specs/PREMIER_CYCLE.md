# Revoca e sostituzione sovrane del premier

## Decisioni confermate dall'utente

- **Revoca libera e gratuita del sovrano**, senza autorizzazione parlamentare o costo di capitale politico.
- **Sfiducia rimandata al sistema parlamentare**: non implementata, non vietata e non interpretata come fiducia automatica.

La nomina libera senza fiducia preventiva rimane confermata. L'annullamento delle decisioni economiche dei ministri continua invece a costare capitale politico: è un'azione diversa dal cambiare il capo del governo.

## Contratto corrente e compatibilità

Motore `premier-cycle-1`, stato/slot **v23**. Lo scenario resta **v18** e la fixture corrente resta `diagnostic-prime-minister.json`, senza cambiamenti di dati, incarichi iniziali, programmi, conti, massimali o dotazioni. Nessuna nuova versione o campo di scenario è necessario: il ciclo istituzionale ora implementa le facoltà appena concordate.

```bash
python -m web.server --port 8000
python -m engine.demo --scenario data/scenarios/diagnostic-prime-minister.json --days 3650 --seed 42
```

Gli scenari v2–v18 restano supportati. Quelli senza incarichi configurati inizializzano uno stato del premier vuoto, senza inventare cariche o persone. Tutti i JSON precedenti sono intatti. Il nuovo stato aggiunge storico e contatore del ciclo; i payload precedenti a v23 sono rifiutati senza migrazione implicita, envelope save v1 invariato.

## Le tre operazioni

### Nomina su incarico vacante

`appoint_prime_minister(state, candidate_id)` assegna il ruolo vuoto a una persona del roster domestico. Vale sia per il primo incarico sia per una nuova nomina dopo una revoca. È possibile rinominare una persona già revocata, nello stesso giorno o successivamente. Una persona già ministro può essere premier senza perdere il proprio portafoglio.

Se l'incarico è occupato, questo comando non lo modifica implicitamente: si usa la revoca o la sostituzione esplicita. Questa distinzione evita che una richiesta formulata come semplice nomina diventi silenziosamente una rimozione del titolare.

### Revoca con incarico vacante

`dismiss_prime_minister(state)` rimuove il premier in carica e lascia l'incarico vacante. Non richiede un successore. Il paese continua a simulare e i ministri continuano le proprie attività: non è stata inventata una paralisi economica o una caduta automatica degli altri incarichi.

Una seconda revoca di un incarico già vacante è rifiutata senza effetti o record duplicati. La vacanza non comporta automaticamente elezioni, fiducia, sfiducia o una scadenza dell'incarico.

### Sostituzione contestuale

`replace_prime_minister(state, candidate_id)` sostituisce il premier con una persona domestica diversa, in **un solo atto atomico**. Non produce un evento intermedio di vacanza e non esegue due addebiti o due comandi.

Richiede un titolare in carica; per un incarico vuoto si usa la nomina. Sostituire una persona con sé stessa è un errore senza effetti. Non viene imposto di scegliere prima la revoca, né di aspettare una giornata fra i due incarichi.

## Costi, poteri e limiti del laboratorio

Tutte e tre le operazioni costano **zero capitale politico e zero moneta**, anche a capitale politico zero. Non richiedono fiducia preventiva, maggioranza parlamentare o un voto di autorizzazione. Non si introduce un costo indiretto per aver revocato molte volte il premier.

Le funzioni restituiscono copie validate: cambia soltanto `state.prime_minister`. Restano invariati:

- ministeri e titolari dei portafogli, programmi e politiche già in vigore;
- autori delle decisioni passate, costi politici e carenze accumulate;
- fondi, salari, imposte, contratti, prezzi, target, riserve, capacità e scorte;
- merci e servizi già pagati, carichi in viaggio e relativi arrivi;
- tempo, progresso frazionario, riesami e RNG;
- forme di governo e incarichi dei paesi esteri.

Il programma personale del nuovo premier non viene automaticamente applicato ai portafogli. Per cambiarne il titolare resta disponibile la nomina ministeriale; per annullare subito una decisione economica corrente si paga ancora il costo politico previsto. Revocare o sostituire il premier non è un rollback del governo economico.

Si opera solo sull'incarico configurato del paese selezionato. I titolari esteri restano ai dati di riferimento; nessuna nuova strategia AI di rimpasto è introdotta. Se si seleziona come proprio paese quello che ha già un titolare iniziale di scenario, ora quel titolare può essere liberamente revocato: il limite del precedente incremento al solo primo incarico è superato.

Roster domestico e incarichi configurati restano il perimetro dei contenuti disponibili, non un nuovo requisito costituzionale. Nessun nuovo vincolo alle competenze sovrane su guerra, trattati, nomine o riforme. Sfiducia, coalizioni, durata del governo e funzioni politiche ulteriori del premier non sono decise da questo incremento.

## Registro del ciclo

`state.prime_minister` conserva:

- `holders`: titolare attuale o null per ogni paese configurato;
- `appointments`: record dell'incarico **attualmente occupato dopo un atto del giocatore**, con candidato e giorno; viene tolto quando l'incarico è revocato;
- `next_id`: ID monotono del prossimo atto;
- `history`: atti `appoint`, `dismiss`, `replace`, con paese, giorno e titolare `before`/`after`.

Gli incarichi iniziali di riferimento non ricevono date di nomina inventate. Una revoca resta leggibile nello storico anche se non esiste più un record di incarico corrente; una successiva nomina è un nuovo atto, non la cancellazione della revoca passata.

Lo storico è limitato a **200 atti**, conservando l'ultimo di ogni paese che abbia avuto atti. La compattazione non azzera gli ID né cambia il titolare corrente. La UI mostra gli ultimi cinque atti per paese; il report restituisce lo storico recente disponibile.

La validazione controlla tipi interi stretti, paesi e candidati, autorità del giocatore, calendario ordinato, ID univoci/monotoni, forme delle transizioni e catena dei titolari. Con storico completo la prima transizione deve partire dall'incarico iniziale; con storico compattato la porzione conservata deve essere coerente al proprio interno. L'ultimo atto deve corrispondere a `holders` e al record di incarico corrente, o alla sua assenza per vacanza. Non è un replay autenticato e non ricostruisce termini d'incarico eliminati.

## API, bozza e conferma

Nomine su vacanza continuano a usare gli endpoint precedenti:

- `POST /api/prime-minister-preview` con il solo `candidate_id`;
- comando `appoint_prime_minister` con candidato e `preview_basis`.

Per i cambi su incarico occupato:

- `POST /api/premier-change-preview` accetta esattamente `action` (`dismiss` oppure `replace`) e `candidate_id` (null per revoca, ID per sostituzione);
- comando `change_prime_minister` accetta esattamente `change`, `candidate_id` e `preview_basis`, oltre al campo `action` del comando HTTP.

L'anteprima restituisce stato effettivo invariato, costo zero, quadro proposto e fingerprint di **stato, tipo di atto e candidato**. Non simula giornate future né applica l'atto. Un fingerprint di revoca non può autorizzare una sostituzione, e quello per una persona non vale per un'altra.

La conferma viene verificata sotto lock. Cambi di stato, tempo o candidato, anche da un'altra scheda della sessione, invalidano la previsione; richieste duplicate o ormai inapplicabili sono rifiutate senza modifiche parziali. L'interfaccia risincronizza lo stato dopo l'errore. Questo controllo è concorrenza tecnica, non approvazione politica. Le funzioni headless possono essere chiamate direttamente.

La UI offre verifica separata di revoca e sostituzione, conferma esplicita con costo zero, scarto della bozza, storico e nuova nomina quando l'incarico è vuoto. Se si seleziona il titolare già in carica, la sostituzione è disabilitata. Il quadro del governo rimane una lettura pura con incarico, registro, ministri e conti effettivi.

Checkpoint/export conservano composizione e atti, non le bozze. Importazione/ripristino/reset puliscono le bozze e invalidano le verifiche. Il reset ricrea gli incarichi iniziali e azzera lo storico del ciclo, come il resto della simulazione.

## Verifiche e seguito

Test engine/HTTP di revoca, vacanza, nuova nomina, rinomina, sostituzione atomica, capitale zero e cumulo, autorità propria/estera, candidati/tipi/transizioni/date invalidi, duplicati, fingerprint cambiati o superati, assenza di effetti economici e di bypass del costo di annullamento, report, compattazione, checkpoint/realtime e ripresa 3650 giorni. Browser 390/1440 su verifica pura, scarto, invalidazione locale/remota, conferme, storico, conservazione dei conti e slot v23.

Prossimo passo consigliato: primo **Parlamento sintetico con partiti e seggi espliciti**, distinguendo rappresentanza e coalizioni dalla nomina libera del premier. La sfiducia potrà essere integrata nel relativo sistema dopo averne definite soglie e procedura; non è introdotta automaticamente da maggioranze o perdite di seggi.

## Aggiornamento: prima rappresentanza parlamentare

Il [contratto del Parlamento](PARLIAMENT.md) porta la fixture corrente a scenario19 e lo stato/slot a24, con partiti e seggi espliciti e report puro. Le regole del ciclo sovrano restano invariate: nomina/revoca libere e gratuite, nessun requisito di maggioranza. Le precedenti indicazioni di versione in questo documento descrivono il relativo incremento. Il Parlamento non deduce coalizioni, fiducia o sfiducia dalla rappresentanza; non cambia risorse o regimi esteri.
