# Presidente del Consiglio — primo incarico

## Perimetro corrente

Motore `prime-minister-1`, scenario **v18**, stato/slot **v22**. Fixture sintetica `diagnostic-prime-minister.json`, nuovo default CLI del pannello:

```bash
python -m web.server --port 8000
python -m engine.demo --scenario data/scenarios/diagnostic-prime-minister.json --days 3650 --seed 42
```

Il costruttore Python `DiagnosticServer` e la demo senza `--scenario` conservano i precedenti default per compatibilità. La CI verifica anche fixture e demo lunghe precedenti. Gli scenari v2–v17 mantengono un incarico vuoto **non configurato**, senza inventare premier o roster. JSON precedenti intatti; nessuna migrazione implicita dei payload di stato precedenti alla v22; envelope save v1 invariato.

È il **primo ruolo istituzionale distinto del capo del governo**, con nomina iniziale e quadro unitario del governo, non l'intero sistema parlamentare. Non attribuisce automaticamente poteri sui ministri, iniziativa legislativa, coordinamento vincolante delle loro politiche o facoltà di nominare altri titolari. Restano disponibili le nomine ministeriali sovrane già implementate.

Revoca e sostituzione del premier, sfiducia successiva, coalizioni e durata del governo sono ancora aperte: non vengono implementate o risolte implicitamente. Dopo il primo incarico il comando di nuova nomina non è disponibile in questo incremento. Questa è **assenza di una funzione**, non una regola costituzionale di irrevocabilità o un limite appena deciso alla potestà sovrana. Prima di implementare il ciclo successivo occorre definire esplicitamente quei punti.

Non viene introdotta fiducia preventiva. Guerra, trattati, nomine e riforme costituzionali non ricevono alcun nuovo veto, autorizzazione parlamentare o costo.

## Dati espliciti di scenario

`premiership[country_id]` contiene:

- `title`: denominazione dell'incarico da mostrare;
- `initial_holder`: ID di una persona domestica del roster, oppure null se il primo incarico è da assegnare.

Le chiavi devono identificare paesi esistenti. Un titolare iniziale deve esistere nel roster e appartenere al paese dell'incarico. Non occorre configurare un incarico per ogni paese: assenza significa ruolo non modellato, non crisi costituzionale.

La fixture aggiunge soltanto identità del laboratorio e questi incarichi alla v17:

- Alba: **Presidente del Consiglio**, primo incarico inizialmente da assegnare;
- Bruma: **Capo del governo**, Iris Neve come titolare iniziale di riferimento.

Bruma conserva la propria forma di governo di scenario quando non è il paese del giocatore. L'etichetta generica del suo capo del governo non trasforma il paese in una monarchia. Come prima, solo il paese selezionato riceve la trasformazione iniziale in monarchia parlamentare, indipendente dall'assegnazione dell'incarico.

Nessuna modifica di dotazioni, soglie, programmi, profili, calendario, aliquote, contratti, prezzi, target, capacità, persone o titolari dei portafogli rispetto alla fixture v17. Le cifre e i personaggi restano sintetici, non dati storici.

## Nomina iniziale sovrana

`appoint_prime_minister(state, candidate_id)` restituisce una copia validata. Il paese è sempre quello selezionato dal giocatore; il comando non accetta un altro paese di destinazione.

Richiede un incarico configurato e non ancora assegnato e una persona esistente nel roster domestico. Il roster è il perimetro dei contenuti di questo laboratorio, non una nuova regola di eleggibilità costituzionale o un divieto generale di nomine internazionali.

La nomina:

- è decisa dal sovrano **senza fiducia preventiva, maggioranza parlamentare o patrocinio di partito**;
- costa **zero capitale politico e zero moneta**, anche a capitale politico zero;
- può riguardare una persona già ministro: il cumulo è consentito e nessun portafoglio viene riassegnato;
- non avanza il tempo, non azzera il progresso frazionario o i riesami e non consuma RNG;
- non cambia conti, scorte, carichi, capacità, aliquote, contratti o decisioni economiche in vigore;
- non applica il programma personale del premier ai portafogli: il titolare di ciascun portafoglio conserva il proprio programma e la propria autonomia;
- non causa fiducia, sfiducia o crisi automatica.

Un ID booleano, numerico, null, lista, sconosciuto o estero è rifiutato senza alcuna modifica. Doppia nomina e sostituzione di un incarico già assegnato sono rifiutate come funzioni non implementate. L'assenza di un premier non impedisce di far avanzare il laboratorio o di eseguire i piani ministeriali: non viene inventato un blocco economico per la vacanza iniziale.

## Stato e validazione

`state.prime_minister` contiene:

- `holders[country_id]`: persona in carica o null;
- `appointments[country_id]`: record della prima nomina con `candidate_id` e `day`, solo dove effettivamente avvenuta.

Non serve uno storico di rimpasti o un contatore di revoche: esiste al massimo una prima nomina per paese configurato. I titolari già assegnati nello scenario non ricevono una data di nomina inventata. I ruoli esteri restano ai valori iniziali e non vengono assegnati o cambiati dall'AI in questo incremento.

La validazione richiede le esatte chiavi degli incarichi configurati, identità domestiche valide, corrispondenza fra record e titolare, giorno intero non negativo non successivo al giorno corrente e registrazione soltanto per il primo incarico inizialmente vuoto del paese del giocatore. Un salvataggio non può introdurre un nuovo paese o alterare un titolare estero attraverso questi campi.

Il record indica un giorno completato, come le nomine ministeriali. Al giorno 0 la nomina è registrata senza simulare una giornata. Nessuna modifica delle forme di governo dentro `state.control`: la validazione istituzionale iniziale rimane quella precedente.

## Quadro del governo

`government_report(state)` è una lettura pura, senza simulazione o mutazioni, e restituisce per ogni incarico configurato:

- titolo, titolare e record di prima nomina, se esiste;
- portafogli del paese con persona titolare, programma, piano, controlli effettivi, prossimo riesame e ultima decisione conservata;
- tesoreria e conto politico effettivi, se configurati;
- giorno e data della lettura.

Le strutture restituite sono copie: modificare il report non altera lo stato. L'ultima decisione può avere un autore diverso dal ministro attuale e il programma attuale può essere in attesa del prossimo riesame: il quadro distingue programmi e controlli applicati. È rendiconto e visibilità, non una nuova competenza politica di coordinamento o un'autorità del premier sulle decisioni sovrane.

`GET /api/government` restituisce `state` invariato e `government`. La UI mostra già il quadro dai dati correnti; **Aggiorna quadro del governo** risincronizza con l'endpoint senza avanzare tempo o applicare politiche. Il report riflette anche le successive nomine ministeriali e gli annullamenti economici, che non rimuovono o sostituiscono il premier.

## Bozza, verifica e conferma

`POST /api/prime-minister-preview` accetta esattamente `candidate_id`. Restituisce stato effettivo invariato, `capital_cost: 0`, quadro del governo proposto e fingerprint `basis`. Non è una proiezione economica: la nomina ha effetti istituzionali soltanto, quindi non si simulano bonus, nuovi programmi o giornate future.

`POST /api/command` con `action: appoint_prime_minister`, `candidate_id` e `preview_basis` verifica sotto lock il fingerprint di stato e candidato. Cambiamenti di tempo, candidato o sessione da un'altra scheda invalidano la conferma. L'API non accetta campi come `confidence`, costi o un paese alternativo. Il controllo di concorrenza non è un'approvazione politica o una votazione preventiva; la funzione headless può essere chiamata direttamente.

La UI consente selezione, verifica, conferma e scarto della bozza. Modificare il candidato non nomina nessuno. A incarico assegnato mostra il titolare e il limite funzionale dell'incremento, senza fingere una procedura di revoca. In caso di conflitto risincronizza lo stato e richiede una nuova verifica, oppure mostra l'incarico già assegnato da un'altra richiesta. Il doppio click non può creare una seconda prima nomina.

Checkpoint ed export salvano l'incarico e il suo record, non bozze o previsioni. Ripristino/importazione/reset puliscono le bozze; il reset recupera gli incarichi iniziali (Alba vuota, Bruma Iris). Gli slot v21 e precedenti non vengono importati automaticamente come v22.

## Esempi verificati

- Alba al giorno 0: nessun premier nominato, Elena/Marco/Nora restano ai rispettivi portafogli e i ministeri possono già operare.
- Nomina di Lucia al giorno 7: costo zero; conti, politiche, portafogli e prossimo riesame restano identici. Lucia non trasferisce automaticamente il proprio programma di riserva estesa agli Approvvigionamenti ancora affidati a Elena.
- Nomina di Elena a capitale zero: valida; Elena resta anche titolare degli Approvvigionamenti. Nessun vincolo artificiale di esclusività dell'incarico.
- Report dopo una successiva nomina ministeriale di Lucia: mostra il premier invariato e il nuovo titolare del portafoglio con il suo programma, separatamente dai controlli ancora in vigore.
- Un annullamento economico continua a costare 10 nella fixture; la prima nomina del premier non lo rimborsa e non lo ostacola.

## Verifiche e prossimi punti aperti

Test engine/HTTP su inizializzazione e forme di governo, nomina pura/gratuita/capitale zero/cumulo, identità e tipi, primi incarichi propri vs riferimenti esteri, duplicati/sostituzioni non implementate, report senza alias, assenza di bonus o programmi automatici, autonomia dei ministeri, annullamento, checkpoint/realtime e ripresa 3650 giorni. UI mobile/desktop su bozze pure, cambio candidato, scarto, invalidazioni locali/remoto, conferma, cumulo, quadro aggiornato senza mutazioni e slot prima/dopo nomina.

Prima del ciclo successivo restano da definire **revoca del premier, sfiducia parlamentare e durata del governo**. La nomina libera del sovrano è già confermata e non va riaperta come requisito di fiducia preventiva; le altre scelte non sono state dedotte dall'assenza dei relativi comandi.

## Aggiornamento: ciclo sovrano del premier

Il [contratto corrente](PREMIER_CYCLE.md) introduce stato/slot v23 sullo stesso scenario v18. L’utente ha confermato revoca libera e gratuita e rinvio della sfiducia al sistema parlamentare: sono ora disponibili revoca con vacanza, nuova nomina e sostituzione contestuale, senza effetti sui ministeri o sui conti. Il precedente limite al solo primo incarico e le indicazioni che la revoca fosse ancora aperta descrivono l’incremento v22 e sono superati. Sfiducia, coalizioni e durata non sono implementate qui.
