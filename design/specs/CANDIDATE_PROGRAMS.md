# Programmi economici dei candidati

## Contratto corrente

Motore `candidate-programs-1`, stato/slot **v21**, scenario **v17**. Fixture sintetica corrente `diagnostic-candidate-programs.json`, default del pannello CLI:

```bash
python -m web.server --port 8000
python -m engine.demo --scenario data/scenarios/diagnostic-candidate-programs.json --days 3650 --seed 42
```

Il costruttore Python `DiagnosticServer` e la demo senza `--scenario` mantengono i precedenti default per compatibilità dei chiamanti. La CI verifica tutte le fixture e le demo lunghe v14/v15/v16/v17. Gli scenari v2–v16 mantengono i comportamenti precedenti: le persone del roster v16 condividono ancora i profili del portafoglio, senza programmi inventati. I JSON precedenti restano intatti. I payload di stato precedenti a v21 sono rifiutati senza migrazione automatica; envelope save v1 invariato.

La nuova fixture aggiunge solamente identità del laboratorio e programmi al roster v16. Restano invariati dotazioni, contratti, prezzi configurati, imposte, massimali, riserve protette, target di scorta, infrastrutture, tratte, calendario, capitale politico e titolari iniziali. I titolari iniziali hanno programmi di continuità identici ai precedenti profili: senza nuove nomine, il comportamento economico è invariato.

## Cosa è un programma

Ogni candidato v17 dichiara `programs[portfolio_id]` per **tutti e soli** i portafogli del proprio paese. La completezza evita di trasformare l'assenza di un programma in un requisito aggiuntivo che limiti la nomina sovrana. Una persona può ancora cumulare più portafogli.

Un programma contiene:

- `label` e `description`: testo di scenario, non una valutazione storica o di merito;
- `low_stock`: soglia intera non negativa, nella scala fisica del deposito monitorato;
- `normal` e `urgent`: attività, priorità 1–5 e tetto giornaliero lordo, con tipi stretti e budget entro il massimale originale del piano.

Non può modificare deposito/risorsa monitorata, cadenza dei riesami, prezzi, fornitori, contratti, destinatari, quantità dei lotti, limiti giornalieri, riserve protette, target, percorsi, durate o imposte. Non assegna capacità, denaro, moneta, punteggio o produzione aggiuntiva. Nessuna abilità percentuale o bonus occulto del candidato: cambiano soltanto le decisioni operative autorizzate e finanziate dal normale motore.

La soglia programmatica non è un nuovo target fisico del contratto: anche se fosse superiore al target di procurement, il contratto impedirebbe di comprare oltre il target originale. Un budget è un tetto, non una garanzia di spesa o un'assegnazione di cassa. Un servizio disabilitato non opera, anche a tariffa zero; un tetto zero da solo non vieta un contratto con tariffa esplicitamente zero.

## Profili sintetici e scelte verificabili

Nel laboratorio, Elena, Marco e Nora mantengono per ogni portafoglio la continuità v16. Gli altri indirizzi sono esempi trasparenti, non ottimizzazioni garantite o un bilanciamento definitivo:

| Candidato / portafoglio | Indirizzo |
| --- | --- |
| Lucia / Approvvigionamenti | Urgenza sotto 1 t, invece di 0,5 t; acquisti entro il tetto 50, sospesi nel profilo ordinario. La riserva più ampia richiede spese reali. |
| Paolo / Approvvigionamenti | Urgenza sotto 0,2 t, tetto 35 e priorità 4; acquisti ordinari sospesi. Maggiore contenimento delle riserve e della spesa. |
| Lucia / Assistenza | Soglia 0,2 t, priorità ordinaria 2, servizio finanziato entro il massimale originale. |
| Paolo / Assistenza | Servizio ordinario sospeso; in urgenza tetto lordo di un centesimo. Riduzione concreta degli aiuti, non un risparmio senza conseguenze. |
| Lucia / Logistica | Piano ordinario attivo con tetto 10 e priorità 2; target di destinazione e capacità continuano a impedire partenze inutili o eccessive. |
| Paolo / Logistica | Nuove partenze sospese in entrambi i profili. I carichi già pagati e in viaggio arrivano regolarmente. |

Iris è nel roster di Bruma, che non ha portafogli operativi in questa fixture: il suo insieme di programmi è vuoto, non include piani di Alba. I paesi con ministri AI configurati usano gli stessi programmi, soglie, fondi e dispatcher; nessun vantaggio dipende dal fatto di essere selezionati dal giocatore.

## Nomina, entrata in effetto e storia

La nomina resta gratuita, senza fiducia preventiva e possibile anche a capitale politico zero. Modifica soltanto composizione e registro degli incarichi: **non applica immediatamente il programma**, non cancella controlli o decisioni in vigore e non riavvia il calendario.

Al riesame già previsto, prima degli arrivi e delle fasi economiche, il titolare osserva le scorte disponibili alla chiusura precedente. Se la scorta è inferiore alla soglia del **suo** programma sceglie `urgent`, altrimenti `normal`, inclusa l'uguaglianza alla soglia. Il profilo può differire da quello che avrebbe adottato il precedente titolare, con conseguenze reali su cassa, scorte e servizi.

Come prima, se le impostazioni coincidono già con quelle applicate, il riesame non emette una decisione duplicata. Un nuovo titolare può quindi mantenere una politica precedentemente adottata da un altro autore: la politica vecchia resta attribuita all'autore originale. La data di riesame viene comunque aggiornata.

Ogni decisione storica conserva il proprio `officeholder_id`. Profilo e soglia sono ricavati dal programma immutabile di **quell'autore** nel portafoglio, mai dal programma del titolare corrente. Il salvataggio contiene l'intero scenario, quindi le definizioni programmatiche restano disponibili anche dopo sostituzioni o compattazioni dei registri. Per gli scenari precedenti valgono i profili comuni precedenti.

Lo snapshot `before` di una nuova decisione può provenire da un altro candidato. La validazione ammette i profili legittimi di tutti i programmi domestici di quel portafoglio, oltre ai profili iniziali, ma richiede che `after` sia precisamente il profilo scelto dal programma dell'autore, coerente con la scorta osservata. I tipi, i massimali e la corrispondenza con la politica corrente restano controllati.

L'annullamento a costo politico continua a ripristinare lo snapshot precedente, anche se apparteneva a un altro candidato. Non viene trasformato nel programma corrente, non rimborsa spese e non ritira merci in viaggio. Il prossimo riesame potrà poi adottare una nuova decisione del titolare corrente.

La nomina e un successivo riesame possono legittimamente cambiare indirizzo senza pagare un annullamento: sono una nuova decisione futura, non un rollback della vecchia. Per ottenere subito il ripristino di una decisione corrente si usa invece l'annullamento con il costo esplicito. Non sono introdotti costi indiretti o limiti artificiali sulle nomine sovrane.

## Previsioni comparative: due percorsi, due orizzonti

L'endpoint esistente `POST /api/appointment-preview`, con i soli ID di portafoglio e candidato, mantiene l'anteprima della prossima giornata e aggiunge `comparison` negli scenari v17. Negli scenari precedenti `comparison` resta null.

Il confronto esegue lo stesso motore su due copie dello stesso stato:

1. **mantenere il titolare**;
2. **nominare il candidato**, senza cambiare altri comandi futuri.

Entrambi i percorsi includono tutti i riesami e le fasi economiche ordinarie, con i medesimi fondi e vincoli. Non si moltiplica un delta giornaliero e non si applicano effetti teorici fuori dalla simulazione.

Il primo orizzonte termina alla chiusura del **prossimo riesame** del portafoglio; il secondo, `follow_up`, alla chiusura del **riesame seguente**. Il secondo rende visibili effetti ritardati anche nominando al giorno 0, quando il primo riesame può scegliere lo stesso profilo urgente per entrambi i titolari. La cadenza non è modificabile dai candidati. Con intervalli configurabili 1–365 giorni, il confronto avanza al massimo 730 giorni per percorso. Il client non può richiedere un orizzonte arbitrario tramite il body.

Per ciascun orizzonte la risposta riporta:

- giorno, data e giorni effettivamente simulati;
- cassa finale e spesa lorda nel periodo per acquisti, distribuzione e trasporti;
- scorte finali dei depositi e spesa di procurement nel periodo;
- carenze aggiunte e aiuti ricevuti dalle famiglie nel periodo;
- numero di partenze e arrivi pubblici nel periodo;
- controlli finali e decisioni nuove ancora presenti nel registro recente.

Il pannello confronta i due titolari in tabelle con unità fisiche e valuta. La cassa finale è netta dei normali flussi fiscali; non si presume che una spesa lorda aggiuntiva riduca la tesoreria dello stesso importo se parte torna come imposta. Il confronto non costituisce una garanzia oltre gli orizzonti dichiarati e non simula ulteriori scelte del giocatore. Non è un intervallo probabilistico: il laboratorio è deterministico e le stime sono condizionate allo stato noto e all'assenza di nuovi comandi.

## Purezza, concorrenza e interfaccia

Visualizzare o selezionare un programma non modifica lo stato. Le tabelle comparative non applicano nomina, spese, scorte, capitale, casualità o tempo. Le impostazioni immediatamente restituite in `controls` rimangono quelle in vigore, distinte dai controlli risultanti nelle simulazioni future.

Nome/descrizione, soglia e profili del titolare e del candidato vengono mostrati già nel form; le schede dei ministri mostrano il programma del titolare corrente. Le decisioni storiche mostrano invece la soglia dell'autore originario. Le stringhe sono rese come testo, non HTML.

La conferma conserva la protezione sotto lock del precedente fingerprint di stato e proposta: cambiare candidato, avanzare il tempo, fare altri comandi o modificare la sessione da un'altra scheda invalida tutte le previsioni. Il server non accetta programmi, tetti o intervalli inviati nel body: si possono soltanto selezionare i candidati dichiarati. Le bozze restano locali e scartabili, le impostazioni applicate e il roster sono salvati nello slot v21. Import/reset/ripristino puliscono le bozze e le previsioni; nessuna migrazione implicita degli slot precedenti.

Non si introduce un nuovo permesso politico o requisito di fiducia: il fingerprint è un controllo di concorrenza. Premier, coalizioni, sfiducia, partiti, abilità personali, nuove tasse e poteri su guerra/trattati/riforme non sono implementati da questo incremento.

## Esempio numerico riproducibile

Fixture corrente, giorno 7, portafoglio Approvvigionamenti:

- Elena al riesame del giorno 8 osserva 0,5 t, uguale alla sua soglia: sceglie il profilo ordinario e non compra. Scorta finale 0,5 t.
- Lucia osserva la medesima scorta, inferiore alla propria soglia di 1 t: mantiene il profilo urgente. Il normale dispatcher compra 0,1 t per **35 centesimi lordi**, se finanziato e disponibile. Scorta finale 0,6 t e meno cassa residua, con tassazione normale del fornitore.
- L'anteprima mostra questi risultati ma lo stato resta al giorno 7, ancora con Elena. Confermare la nomina non cambia subito cassa o riserve. Avanzare realmente al giorno 8 riproduce i numeri previsti.
- Poiché il profilo urgente era già applicato dal precedente riesame, Lucia può mantenerlo senza emettere una nuova decisione duplicata. Il diverso indirizzo è osservabile confrontando ciò che Elena avrebbe deciso.

La validazione verifica anche il caso opposto: ridurre l'assistenza conserva cassa ma può aumentare le carenze; sospendere la logistica impedisce nuove consegne ma non annulla quelle in transito. Non esiste un programma genericamente migliore sotto ogni indicatore.

## Verifiche e seguito

Test engine/HTTP su programmi completi e domestici, tipi e massimali, continuità predefinita, scelte diverse finanziate, effetti rinviati, autori e snapshot tra candidati, annullamento, trasporti/aiuti reali, target immutabili, simmetria con paesi AI, orizzonti 1–730, purezza e riproduzione del confronto, checkpoint/realtime/ripresa 3650 giorni, compattazione e compatibilità. Browser mobile/desktop su profili, doppio orizzonte, bozze pure, invalidazione per candidato e stato, conflitti remoti, nomina gratuita, numeri reali uguali alla previsione, scarto e slot v21.

Prossimo incremento proposto: primo ruolo del **Presidente del Consiglio liberamente nominato dal sovrano**, mantenendo distinta la scelta del premier dalle regole di sfiducia e durata del governo ancora aperte, senza introdurre fiducia preventiva.

## Aggiornamento: primo incarico del Presidente del Consiglio

Il [contratto corrente](PRIME_MINISTER.md) introduce scenario v18, stato/slot v22 e default CLI `diagnostic-prime-minister.json`. Nomina iniziale libera e gratuita senza fiducia preventiva, distinta dai portafogli, con quadro unitario del governo. Nessun effetto automatico sui programmi o sui conti; ruoli esteri e JSON precedenti preservati. Le precedenti affermazioni di assenza del ruolo del premier descrivono il vecchio incremento. Revoca, sostituzione, sfiducia e durata del governo restano aperte.
