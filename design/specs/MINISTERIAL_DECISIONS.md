# Primo ciclo autonomo dei ministri

## Stato dell'incremento

Motore `ministerial-decisions-1`, stato/slot **v19**, scenario **v15**. Nuova fixture sintetica `diagnostic-ministerial-decisions.json`; vecchi scenari e schemi JSON intatti. Gli scenari v2–v14 inizializzano una politica vuota e mantengono i controlli diagnostici precedenti. Payload di stato v18 e precedenti rifiutati senza conversione implicita; envelope save v1 invariato.

Avvio del pannello corrente:

```bash
python -m web.server --port 8000
# equivalente esplicito:
python -m web.server --scenario diagnostic-ministerial-decisions.json --port 8000
```

Il default CLI è ora il laboratorio politico. Il costruttore Python `DiagnosticServer` conserva il precedente default `diagnostic-public-freight.json` per compatibilità dei chiamanti; può ricevere esplicitamente la nuova fixture. Anche la demo headless mantiene il suo default precedente: usare `--scenario data/scenarios/diagnostic-ministerial-decisions.json` per includere il nuovo ciclo. Entrambe sono verificate in CI.

È una prima meccanica politica operativa, non un governo parlamentare completo. Non implementa coalizioni, premier, fiducia, nomine interattive, personalità o partiti. I ministri iniziali e i loro portafogli sono dichiarati nello scenario, non nominati automaticamente da un parlamento. Guerra, trattati, nomine e riforme costituzionali non ricevono alcun nuovo vincolo o costo da questo incremento. La nomina libera del premier da parte del sovrano e le altre competenze già confermate restano requisiti del successivo governo completo.

## Parametri espliciti, nessun bonus

`ministerial_governance.countries[country_id]` dichiara:

- `initial_capital`: capitale politico iniziale intero non negativo;
- `cancellation_cost`: costo intero positivo per ciascun annullamento.

È una risorsa **distinta dalla moneta e dal punteggio personale**: non entra in tesoreria, prezzi, salari, imposte, score o inviti al trono. Non si rigenera automaticamente in questo incremento. L'esaurimento impedisce solo ulteriori annullamenti: non causa sconfitta e non blocca competenze sovrane estranee a questa meccanica. I valori del laboratorio (100 iniziali e 10 per annullamento, per entrambi gli Stati) sono parametri sintetici di test, non bilanciamento approvato o caratteristiche storiche.

`ministerial_governance.ministers[id]` dichiara nome, paese, dominio (`procurement`, `distribution`, `freight`), piano affidato, deposito monitorato, risorsa, soglia `low_stock`, intervallo di riesame 1–365 giorni e due profili completi `normal`/`urgent` con attività, priorità e budget operativo. Ogni piano ha al massimo un ministro; sono ammessi fino a 64 portafogli autonomi. Piano e monitor devono essere domestici sovrani/controllati; la risorsa deve appartenere alle scorte del deposito. Ogni profilo resta entro il massimale originale del proprio piano.

Non si inventano fornitori, scorte, prestiti, nuove tariffe o maggiori massimali. Questi ministri cambiano impostazioni operative entro contratti preesistenti: non approvano leggi di bilancio o modifiche di aliquote.

## Calendario e regola di decisione

I riesami avvengono ai giorni `1 + n * review_interval_days`. Sono eseguiti **all'inizio della giornata, prima degli arrivi e di tutte le fasi economiche**, in ordine deterministico per ID del ministro. Il segnale è la scorta disponibile alla chiusura della giornata precedente: le merci in transito non vengono contate come disponibili e gli arrivi della giornata in corso non anticipano la revisione.

- Scorta osservata **inferiore** alla soglia: profilo `urgent`.
- Scorta osservata **uguale o superiore**: profilo `normal`.
- Se il profilo coincide già con le impostazioni applicate, si aggiorna la data di riesame ma non si emette una decisione duplicata.

Le modifiche influenzano le operazioni della giornata che sta per iniziare, non le spese pregresse. Il budget è ancora un tetto lordo, non un trasferimento di fondi. Priorità 1–5 soltanto nella stessa fase, spareggio per ID del piano; nessun riordino delle macrofasi. Risorse, cassa, imposte, capacità, riserve, target, lotti e durate sono applicati dagli stessi dispatcher precedenti.

La regola è deliberatamente trasparente e limitata: non un'AI politica generale o una previsione ottimizzata del fabbisogno. Gli Stati AI con portafogli configurati usano esattamente la stessa regola e contabilità, senza bonus o adattamenti nascosti. Non è ancora implementata una strategia AI di annullamento delle proprie decisioni. La fixture contiene tre portafogli di Alba; i test dimostrano che, selezionando Bruma, i portafogli ora esteri continuano a operare allo stesso modo senza diventare modificabili dal giocatore.

## Rendiconto e persistenza

`state.politics` conserva:

- conti per paese: `capital`, `spent`, `cancelled_count`;
- ultima data di riesame per ciascun ministro;
- contatore monotono `next_id`;
- storico recente con ID, ministro, giorno, scorta osservata, profilo scelto, impostazioni `before`/`after`, stato `applied`/`superseded`/`cancelled` e giorno di annullamento.

Una nuova decisione rende superata la precedente decisione ancora applicata dello stesso ministro. Una decisione annullata resta tale anche dopo altri riesami: non viene riattivata o rimborsata. Lo storico è limitato a 200 voci, eliminando solo voci che non sono più l'ultima del proprio ministro. Vengono quindi preservate l'ultima decisione di ogni portafoglio e la possibilità di annullarla. Contatori ID e costi cumulativi non si azzerano con la compattazione. Il pannello mostra le ultime cinque decisioni per ministro.

La validazione controlla riferimenti, calendario, tipi interi stretti, profili, soglie, ordine ID, stati, corrispondenza fra ultima decisione e impostazioni applicate e riconciliazione `capital + spent = initial_capital`, `spent = cancelled_count * cancellation_cost`. Con storico completo i conteggi degli annullamenti devono coincidere; dopo compattazione i cumulati possono eccedere il numero di voci conservate. Non è una storia autenticata: come gli altri ledger/checksum, non ricostruisce ogni giorno del passato e non prova la provenienza di dati salvati costruiti esternamente.

## Annullamento: costo reale, effetto prospettico

È annullabile solo l'ultima decisione ancora `applied` di un proprio ministro su un piano interno controllato. Il comando è atomico su copia:

1. verifica la decisione, l'autorizzazione e il capitale sufficiente;
2. ripristina il suo snapshot `before`;
3. addebita il costo politico e aggiorna i contatori;
4. marca la decisione `cancelled` e valida l'intero stato prima del commit.

Nessuna parte viene applicata se una verifica fallisce. Non sono ammessi ID booleani/float, decisioni già annullate o superate, decisioni estere o capitale negativo. Nessun rimborso della tesoreria, ricostituzione delle scorte, recupero delle carenze, rollback del tempo o cancellazione dei carichi in viaggio. Ripristinare un piano sospeso o attivo cambia solo le operazioni future. Il vecchio snapshot può contenere un tetto più alto o più basso del corrente, ma sempre entro il massimale di scenario.

L'annullamento **non è una sospensione permanente dell'autonomia**: al prossimo riesame il ministro può adottare nuovamente un profilo. Anche se il prossimo riesame è domani, questa eventualità compare nella previsione della giornata successiva. Il costo annulla una decisione corrente, non acquista un veto perpetuo.

Per impedire l'aggiramento diretto del costo, `set_public_controls` rifiuta i piani affidati ai ministri, sia prima sia dopo il primo riesame. Il pannello diagnostico li rende di sola lettura. I piani non affidati mantengono il contratto precedente. Anche l'importazione valida le impostazioni governate rispetto al rendiconto corrente; per i portafogli esteri l'eccezione ai default diagnostici vale solo per decisioni autonome configurate e coerenti.

## Anteprima e concorrenza

- `POST /api/minister-preview` accetta esattamente `decision_id`. Restituisce stato effettivo invariato, costo, capitale residuo proposto, controlli proposti, previsione condizionata della prossima giornata e fingerprint `basis`.
- `POST /api/command` con `action: cancel_minister_decision`, `decision_id`, `preview_basis` richiede il fingerprint corrente di stato **e ID decisione**, verificato sotto lock.
- La funzione headless `cancel_minister_decision` può essere usata direttamente; l'API HTTP richiede invece l'anteprima prima dell'annullamento.

Il fingerprint è concorrenza ottimistica, non firma o permesso politico. Cambiamenti nella stessa pagina o in un'altra scheda della sessione rendono obsoleta la previsione. In tal caso nessun costo o ripristino viene applicato; si ricalcola prima di confermare. Anteprime e selezioni non vengono salvate. Ripristino, importazione e reset le puliscono.

La previsione usa le stesse funzioni di annullamento e avanzamento del motore su copia: non consuma capitale, scorte, cassa, casualità o tempo nello stato effettivo. Include tesorerie, procurement, distribuzione, trasporti, carenze delle famiglie e nuovi riesami ministeriali della prossima giornata. Anche la normale anteprima della giornata include e visualizza i riesami previsti, senza farli diventare decisioni già applicate.

## Esempio del laboratorio

Giorno 0: capitale Alba 100, nessuna decisione emessa, contabilità e dotazioni economiche identiche alla fixture v14.

Giorno 1: i tre ministri osservano riserve iniziali zero e adottano il profilo urgenza con priorità 1, senza spendere capitale politico o creare fondi. La tesoreria paga solo gli acquisti/servizi effettivamente eseguiti dai dispatcher.

Annullamento della decisione logistica #1: anteprima costo 10 e capitale residuo 90; solo dopo conferma si ripristina il precedente profilo con priorità 3. Le spese e le merci già partite restano identiche. Un secondo annullamento della stessa decisione viene rifiutato.

Questo ha effetti economici reali: dal giorno 8 gli acquisti non proseguono automaticamente verso il vecchio target di 1 t. Annullare la nuova decisione di sospensione costa 10 e ripristina il profilo urgente precedente; a cassa/scorte invariate il giorno successivo torna acquistabile il lotto da 35 centesimi. Nessuna spesa del giorno 8 viene recuperata retroattivamente.

Giorno 8: con le scorte del percorso standard il profilo approvvigionamenti diventa ordinario e sospende gli acquisti con budget zero anziché 50; il deposito Sud ha raggiunto 0,2 t, quindi la logistica ordinaria sospende nuove partenze. L'annullamento non impedisce questo nuovo riesame. In condizioni diverse la regola può scegliere ancora urgenza: l'esito non è una sequenza di eventi predeterminata per data.

## Verifiche e seguito

Test engine/HTTP su parametri, soglie, calendario, registri, profili, autorizzazioni, capitale insufficiente, doppi annullamenti, dati salvati incoerenti, assenza di bypass diagnostico, anteprime pure, concorrenza, compattazione e riesami successivi. Simmetria economica dei ministri passando il controllo al paese estero. Checkpoint/realtime e simulazione 3650 giorni con ripresa intermedia e annullamento già effettuato. Browser mobile/desktop: rendiconto, anteprima, conferma, costo 100→90→80, nessun rimborso, invalidazione/conflitto, arrivi, slot v19 e successivi profili ordinari.

Prossimo incremento proposto: composizione del governo e nomine ministeriali con portafogli espliciti, mantenendo le competenze sovrane confermate e senza inventare requisiti di fiducia preventiva o regole di sfiducia non ancora concordate.

## Aggiornamento: composizione del governo e nomine

Il [contratto corrente](CABINET_APPOINTMENTS.md) introduce scenario v16 e stato/slot v20. Il default CLI è `diagnostic-cabinet-appointments.json`: persone separate dai portafogli, nomine senza costo o fiducia preventiva, titolari e autori storici persistenti. I vecchi scenari mantengono ministri fissi senza roster. Nessuna politica è annullata dalla sostituzione e nessun riesame viene riavviato. Le precedenti affermazioni di assenza di nomine interattive descrivono l’incremento v19. Premier, coalizioni e sfiducia restano fuori dal perimetro.
