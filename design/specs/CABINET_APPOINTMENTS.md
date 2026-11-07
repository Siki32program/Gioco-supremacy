# Composizione del governo e nomine sovrane

## Contratto corrente

Motore `cabinet-appointments-1`, stato e slot **v20**, scenario **v16**. La nuova fixture sintetica `diagnostic-cabinet-appointments.json` è il default CLI del pannello:

```bash
python -m web.server --port 8000
python -m engine.demo --scenario data/scenarios/diagnostic-cabinet-appointments.json --days 3650 --seed 42
```

Il costruttore Python `DiagnosticServer` e la demo senza `--scenario` conservano il loro precedente default v14 per compatibilità dei chiamanti. Il costruttore può ricevere esplicitamente la nuova fixture; il pannello CLI la seleziona già. CI verifica demo v14, v15 e v16.

Gli scenari v2–v15 restano supportati. Senza roster di scenario, il nuovo stato cabinet è vuoto, i ministri precedenti restano fissi e le decisioni hanno `officeholder_id: null`. Nessun candidato o incarico viene inventato durante il caricamento. I payload di stato precedenti a v20 sono rifiutati, senza migrazione automatica; envelope v1 invariato. Tutti i JSON precedenti restano intatti.

Questo incremento implementa **titolari dei portafogli e loro nomina/sostituzione**, non premier, coalizioni, fiducia, revoca del premier o sfiducia parlamentare. Non introduce vincoli sulle competenze sovrane confermate: guerra, trattati, nomine e riforme costituzionali. La nomina libera del Presidente del Consiglio resta un requisito del governo completo, non viene subordinata a una votazione preventiva.

## Roster e portafogli

Scenario v16 aggiunge:

- `cabinet.candidates[id]`: nome e paese della persona;
- `cabinet.initial_holders[portfolio_id]`: titolare iniziale di ciascun portafoglio configurato in `ministerial_governance.ministers`.

I vecchi ID ministeriali sono ora ID stabili di **portafoglio**, non identità della persona. Nella fixture v16 le etichette diventano Approvvigionamenti, Assistenza e Logistica; regole, profili, soglie, cadenze, contratti e massimali sono identici alla v15. Le persone sono identità separate: Elena Riva, Marco Serra, Nora Costa, Lucia Ferri e Paolo Lago per Alba; Iris Neve per Bruma. La presenza nel roster non implica un incarico: Bruma in questa fixture non ha portafogli operativi configurati.

Ogni portafoglio configurato ha esattamente un titolare iniziale, candidato esistente dello stesso paese. Sono ammesse fino a 256 persone e 64 portafogli autonomi. Il laboratorio non gestisce incarichi vacanti, candidati creati liberamente o nomine internazionali: il roster e il paese sono il perimetro dei contenuti disponibili, non una nuova regola costituzionale di eleggibilità. Non vengono introdotti partiti, requisiti di qualificazione o gradimento parlamentare.

Una persona **può cumulare più portafogli** dello stesso paese: non è stato inventato un limite sovrano di un incarico per persona. I profili operativi appartengono ancora al portafoglio, non al candidato: questa prima composizione del governo non attribuisce bonus, qualità personali, appartenenze o programmi politici diversi. Nominare Lucia invece di Paolo cambia titolare e responsabilità, non prezzi, capacità o disponibilità finanziarie.

## Nomina e autorizzazioni

`appoint_minister(state, portfolio_id, candidate_id)` è atomico e restituisce una copia validata. Richiede:

1. portafoglio e candidato esistenti nel roster dello scenario;
2. portafoglio del paese selezionato, con piano in province domestiche sovrane/controllate (entrambi gli estremi per il trasporto);
3. candidato del paese del portafoglio;
4. persona diversa dal titolare già in carica.

La nomina costa **zero capitale politico**, anche se il conto politico è già a zero, e non richiede fiducia preventiva. Nessun importo monetario viene pagato. Nominare di nuovo la stessa persona allo stesso incarico è un errore senza effetti, non una fonte di record duplicati. ID booleani, liste, null e riferimenti sconosciuti sono rifiutati. I portafogli esteri restano di sola lettura e mantengono i titolari iniziali: in questo incremento l'AI esegue le politiche esistenti ma non rimpasta autonomamente i governi.

**Non è un annullamento di decisione.** Cambiare titolare conserva integralmente:

- controlli e decisioni pubbliche applicate, inclusa un'eventuale sospensione degli acquisti;
- capitale politico, costi di annullamento e carenze già maturate;
- calendario e data dell'ultimo riesame;
- tesorerie, scorte, contratti, imposte, carichi in viaggio e capacità;
- tempo, progresso frazionario e sequenza casuale.

Per revocare una decisione economica già in vigore si usa ancora l'annullamento politico, con il suo costo. Il sovrano può annullare la decisione corrente del portafoglio anche se nel frattempo il suo autore ha lasciato l'incarico: il cambio di persona non cancella la decisione e non la rende immune. Non si reinterpreta questa distinzione come un costo o un veto sulle nomine.

## Autori delle decisioni e calendario

Ogni nuova decisione conserva `officeholder_id`, cioè la persona titolare al momento del riesame. `minister_id` continua a identificare il portafoglio stabile. Le decisioni vecchie non cambiano autore quando cambia il titolare.

La giornata economica e il riesame sono atomici: una nomina registrata dopo il completamento del giorno D vale per i riesami dal giorno D+1. Una nomina al giorno 0 precede il primo riesame del giorno 1. Più nomine nello stesso giorno sono ordinate per ID e l'ultima determina il titolare per il riesame successivo. Non ci sono nomine intercalate all'interno di una giornata già in risoluzione.

Le nomine **non anticipano né rinviano** i riesami. Se un portafoglio viene assegnato a Lucia al giorno 1 e il prossimo riesame è al giorno 8, Lucia non genera una nuova decisione al giorno 2 solo perché è stata nominata. Al giorno 8 la regola del portafoglio viene eseguita normalmente; se produce un cambiamento, la nuova decisione è attribuita a Lucia. Se il profilo non cambia, non si genera un record di decisione duplicato.

## Registri, conservazione e validazione

`state.cabinet` contiene:

- `holders`: composizione applicata;
- `next_id`: ID monotono delle nomine;
- `history`: record con portafoglio, titolare prima/dopo e giorno della nomina.

Lo storico conserva fino a 200 nomine. Si eliminano soltanto record che non sono più l'ultima nomina del proprio portafoglio: la composizione corrente resta verificabile anche dopo compattazione e gli ID non ricominciano da uno. La UI mostra le ultime cinque nomine per portafoglio. Non esiste ancora una funzione di ritorno al vecchio governo: ripristinare una persona è una nuova nomina sovrana, con nuovo record e senza rollback economico.

La validazione controlla riferimenti e paesi, ID interi stretti e ordinati, calendario non decrescente, catena dei titolari, corrispondenza fra registro e composizione corrente e immutabilità dei portafogli esteri. Con storico delle nomine completo controlla anche che l'autore di ogni decisione fosse effettivamente titolare al riesame. Dopo compattazione, per decisioni lontane nel passato non ricostruisce termini d'incarico ormai eliminati: controlla l'esistenza e il paese dell'autore senza fingere un replay autenticato. Anche qui il checksum dei salvataggi è integrità, non autenticazione.

La compattazione del registro delle nomine è indipendente da quella delle decisioni: non riscrive gli autori storici, i costi politici o gli snapshot economici. Le persone restano nel roster immutabile di scenario e i riferimenti storici continuano a essere risolvibili.

## Anteprima e interfaccia

La sezione **Composizione del governo** mostra titolare, portafoglio, piano, candidati del paese e registro. Una selezione crea soltanto una bozza. Si possono scartare le bozze senza inviare comandi al motore; avanzamenti ordinari conservano le selezioni ma invalidano l'anteprima.

`POST /api/appointment-preview` accetta esattamente `portfolio_id` e `candidate_id`. Restituisce stato effettivo invariato, `capital_cost: 0`, titolare proposto, controlli invariati, previsione della prossima giornata e fingerprint `basis`. La previsione include eventuali nuovi riesami con l'autore proposto, senza applicare davvero nomina o giornata.

`POST /api/command` con `action: appoint_minister`, `portfolio_id`, `candidate_id` e `preview_basis` verifica sotto lock che stato e proposta coincidano ancora con la previsione. Non basta riutilizzare un fingerprint per un altro candidato o portafoglio. Il percorso headless può chiamare direttamente la funzione; il percorso HTTP richiede la previsione prima della conferma. Non si aggiunge una nuova autorizzazione politica: il fingerprint è soltanto un controllo di concorrenza.

Modifiche del form, del tempo o della sessione in un'altra scheda invalidano la conferma. In caso di errore il pannello risincronizza lo stato, conserva le bozze ancora pertinenti e richiede una nuova previsione. Un doppio click non può registrare due volte la medesima nomina. Le anteprime dei precedenti annullamenti politici sono anch'esse invalidate da un cambio di composizione, perché la loro base include l'intero stato.

I checkpoint conservano titolari, registri e autori delle decisioni, non bozze o previsioni. Ripristino/importazione/reset puliscono le bozze. Reset ricostituisce i titolari iniziali. Nomi, etichette e contenuti dei registri sono resi come testo, senza inserire HTML dello scenario.

## Esempi verificati

- Giorno 0: nomina di Lucia agli Approvvigionamenti; nessun cambiamento di capitale, denaro o politica. Il primo riesame al giorno 1 attribuisce la decisione a Lucia.
- Giorno 1: nomina di Paolo dopo la prima decisione di Lucia. La decisione del giorno 1 resta di Lucia; il nuovo profilo ordinario del giorno 8 è adottato da Paolo.
- Giorno 8: gli acquisti sono sospesi. Nominare Lucia non li riattiva. L'annullamento della decisione di sospensione costa ancora 10 e solo allora ripristina il precedente profilo; l'acquisto successivo da 35 centesimi è prospettico, senza rimborso retroattivo.
- Lucia può essere nominata sia agli Approvvigionamenti sia all'Assistenza; nessun limite artificiale di un solo incarico.
- A capitale politico zero si possono ancora effettuare nomine; resta impossibile pagare un annullamento per cui mancano punti.

## Verifiche e seguito

Test di inizializzazione, nomine pure, capitale zero, cumulo, riferimenti/tipi, autorizzazioni, cronologia e attribuzione, assenza di bypass dell'annullamento, riesami non azzerati, anteprime pure, checkpoint, realtime, compattazione e ripresa di 3650 giorni. HTTP su previsione/conferma, conflitti e candidati diversi, duplice nomina, import/reset, campi stretti e same-origin. Browser mobile/desktop su bozze, autore previsto, conferme, costi zero, autore storico, conflitti locali/remoti, scarto, salvataggio/ripristino e costo di annullamento ancora applicato dopo sostituzione.

Prossimo incremento proposto: **profili programmatici espliciti e distinti dei candidati**, per trasformare la scelta del titolare in una scelta di indirizzo economico prevedibile, senza bonus nascosti e senza anticipare regole parlamentari ancora aperte.

## Aggiornamento: programmi dei candidati

Il [contratto corrente](CANDIDATE_PROGRAMS.md) introduce scenario v17 e stato/slot v21, default CLI `diagnostic-candidate-programs.json`. Le persone hanno programmi espliciti diversi, applicati ai riesami senza bonus o cambiamenti immediati delle politiche. La nomina include due confronti condizionati con il titolare mantenuto. Negli scenari v16 e precedenti i profili restano condivisi; le precedenti affermazioni di assenza di programmi personali descrivono quel perimetro. Nessun nuovo vincolo alle competenze sovrane o fiducia preventiva.
