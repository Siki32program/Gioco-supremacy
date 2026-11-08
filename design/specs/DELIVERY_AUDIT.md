# Rendiconto osservato degli scostamenti nelle consegne

## Scopo e limiti

Come approvato dall'utente, distinguere politiche operative, fondi, scorte/limiti e assenza di bisogni **usando osservazioni nel punto di esecuzione**, non ipotesi ricavate dai saldi finali. Il risultato misurato non dimostra automaticamente una responsabilità politica del ministro attuale.

Questo incremento osserva la distribuzione pubblica e collega il rendiconto agli impegni basati su distribuzioni reali. Non introduce diagnosi causali di ogni settore economico, nuove capacità logistiche, penalità, politiche automatiche, sfiducia o limiti alle competenze sovrane. Per i criteri di politica resta la fotografia operativa già prevista; non vengono inventate motivazioni o attribuzioni d'autore.

## Versioni e avvio

**Stato/slot v27**, motore `delivery-audit-1`. Scenario corrente **v21**, fixture invariata `diagnostic-commitments.json`: nessun nuovo parametro politico/economico o versione di scenario necessari per aggiungere osservazioni. Tutti i JSON precedenti sono intatti. Scenari v2–v21 supportati, senza contratti di distribuzione inventati.

```bash
python -m web.server --port 8000
python -m unittest tests.test_delivery_audit tests.test_delivery_audit_web -v
python -m engine.demo --scenario data/scenarios/diagnostic-commitments.json --days 3650 --seed 42
```

Vecchi payload di stato rifiutati esplicitamente senza migrazione implicita; envelope save v1 invariato. Il costruttore server, i default headless e la fixture CLI restano quelli precedenti. Nessun dataset generato o salvataggio di prova entra nei dati di gioco.

## Osservazioni all'esecuzione

`distribute_day` conserva l'allocatore economico nativo: il rendiconto non decide quantità o pagamenti. Per ogni contratto e giornata, anche a quantità0, viene acquisito prima del trasferimento:

- giorno, bisogno residuo dopo acquisti privati e precedenti distribuzioni;
- scorte lorde del deposito, attività del piano;
- budget operativo e liquidità residui dell'involucro di finanziamento;
- quantità effettivamente consegnata e corrispettivo effettivamente pagato.

Budget e liquidità sono catturati **all'inizio del piano** e consumati dalle spese lorde dei contratti precedenti. Le imposte sul servizio possono rientrare in tesoreria, ma non rifinanziano lo stesso involucro nella fase: il rendiconto rispetta questa regola economica preesistente. Un servizio a tariffa0 non è classificato come bloccato solo perché budget o cassa sono0.

Le osservazioni persistono in `state.delivery_audit[plan][delivery]`: ultima fotografia e contatori cumulativi. Non si conserva un registro giornaliero illimitato. Lo spazio dipende dai contratti configurati, non dal numero di giorni simulati.

## Ripartizione ordinata e riconciliazione

Per il singolo contratto, la quantità richiesta dal bisogno residuo attraversa questi passaggi:

1. limite giornaliero del contratto;
2. scorte disponibili **sopra la riserva protetta**;
3. arrotondamento ai lotti fisici;
4. attività/disattivazione del piano;
5. budget operativo residuo;
6. liquidità catturata residua;
7. consegna effettiva.

A ogni passaggio si conta solo la riduzione rispetto al precedente. Risulta sempre:

`bisogno osservato = consegne + limite + scorte + lotti + disattivazione + budget + liquidità`.

Sono quantità nella risorsa del contratto, non importi monetari. Budget e liquidità sono distinti e mai conteggiati due volte sulla stessa porzione. `observations` conta i giorni osservati e `no_need_days` quelli senza bisogno residuo; questi ultimi non sono quantità perse.

**È una ripartizione contabile ordinata dei vincoli osservati, non una stima controfattuale.** Più vincoli possono coesistere: una porzione già attribuita alla mancanza di scorte non viene attribuita di nuovo alla disattivazione o alla cassa. La fotografia mostra comunque stato e fondi: rimuovere il primo vincolo non garantisce che gli altri consentano la consegna.

I conteggi sono per contratto. Non si sommano i bisogni di contratti diversi come se fossero famiglie o bisogni unici: opportunità di consegna possono riferirsi a bisogni sovrapposti, in particolare fra piani. Le riserve protette restano visibili nel criterio di disponibilità; non sono merce liberamente spendibile.

## Assenza di bisogno e responsabilità

Se gli acquisti privati hanno già coperto i consumi, bisogno residuo e distribuzione possono essere entrambi0. Un target assoluto di aiuti può allora non essere raggiunto **senza** un bisogno assistenziale non soddisfatto. Il rendiconto lo mostra, ma non cambia il target o la risposta del partito di nascosto.

Analogamente, piano disattivato e fondi insufficienti sono fatti operativi, non una sentenza sull'autore. Il ministro attuale può non essere chi ha deciso la politica; una nomina successiva non riscrive la fotografia. La storia delle decisioni e le motivazioni del ciclo ministeriale restano consultabili nel loro pannello, senza attribuzioni retroattive inventate dal rendiconto.

Non si crea una giustificazione politica automatica per ogni carenza: gli avvisi/ritiri continuano a usare gli stessi criteri concordati. Resta al giocatore interpretare l'esito e scegliere gli strumenti già disponibili, compreso l'annullamento di decisioni al costo politico previsto.

## Periodo esatto dell'impegno

Per ogni criterio di risultato, alla firma dell'accordo vengono salvate anche le baseline dei contatori diagnostici dei contratti che consegnano quella risorsa. Al controllo si memorizzano:

- inizio/fine del periodo effettivamente verificato;
- differenza dei contatori per contratto;
- ultima fotografia del periodo, copiata e indipendente dai giorni successivi.

Le consegne del periodo si riconciliano con l'esito numerico dell'impegno. Nessun credito per giorni precedenti alla firma. Un accordo firmato al giorno3 e verificato dopo7 giorni mostra **4–10**, non1–10.

Il rapporto di una verifica passata non consulta la fotografia corrente per ricostruire il passato. Se oggi è il giorno12, il controllo4–10 continua a mostrare la fotografia del giorno10; il pannello generale può invece mostrare l'ultima operazione del12, con date distinte. Al controllo seguente si sostituisce la finestra, non si conserva uno storico illimitato di rendiconti.

Un nuovo accordo accettato prende nuove baseline. Un rifiuto totale le conserva. Il cambio del premier sospende i vecchi controlli come prima; non cancella le osservazioni. Salvataggi/ripristini a metà periodo conservano baseline, finestra già verificata e avvisi, senza azzerare i termini.

## Validazione e integrità

Il contratto JSON richiede contatori e fotografie con campi esatti. Semantica aggiuntiva:

- ID di piani/contratti identici alla configurazione;
- interi non negativi stretti e attività booleana;
- osservazioni giornaliere, assenza di bisogno e bisogni coerenti con i massimi del contratto;
- riconciliazione delle quantità cumulative con i ledger reali;
- ultima fotografia coerente con allocatore, quantità, pagamento e carenza dell'ultimo giorno;
- involucro budget/cassa e scorte coerenti fra contratti sequenziali dello stesso piano;
- riduzioni cumulative non inferiori all'ultima osservazione;
- baseline e finestre limitate ai contatori cumulativi reali, date e contratti esatti;
- consegne di finestra identiche all'esito misurato dell'impegno.

Questo verifica coerenza e conservazione, **non autentica tutto il passato**: senza il registro completo degli stati intermedi non prova ogni scorta o saldo storico iniziale. Checksum e fingerprint restano strumenti d'integrità/concorrenza, non autenticazione o un sistema anti-cheat.

## Report, API e interfaccia

`delivery_audit_report(state)` restituisce copie indipendenti di contatori/fotografie, con giorno, paese, risorsa e destinatario. `GET /api/delivery-audit` restituisce `{state,delivery_audit}` sotto lock, senza simulare, spendere o modificare nulla. Non esiste un comando per alterare cause, esiti o contatori.

Il pannello **Rendiconto · vincoli osservati** mostra il cumulativo e l'ultima fotografia; accanto ai risultati degli impegni compare la finestra congelata della verifica. Valori fisici in unità della risorsa, fondi residui in centesimi. Nessuna causa inventata prima della prima giornata o per scenari senza distribuzione.

Aggiornare il report non invalida una bozza di accordo valida se lo stato è invariato. Importazione/reset/ripristino mantengono le protezioni già esistenti. I regimi esteri e il governo non cambiano consultando un riferimento estero. Nomine, revoca, guerra, trattati e riforme restano competenze sovrane senza autorizzazione parlamentare.

## Verifiche e seguito

10 test engine +3 HTTP aggiunti ai586 precedenti. Confronto combinatorio con l'allocatore nativo per limiti/scorte/lotti/costi/budget/cassa/attività, incluse tariffe0; confronto con un percorso di controllo senza osservatore per provare che gli altri campi economici non cambiano; consegne reali e contratti multipli; periodo successivo alla firma/fotografia congelata; tipi/ID/ledger/date/algebra/finestre alterati rifiutati senza crash; copie pure, API sola lettura, checkpoint/realtime/ripresa3650.

Browser390/1440: nessun dato inventato all'inizio, refresh puro e bozza preservata,7giorni senza bisogno residuo, finestra1–7 congelata mentre il rapporto generale passa al giorno8, finestra8–14 al controllo successivo, avvisi/ritiri e capitale invariati, slot27/ripristino, nessun errore JS/overflow. Tutti i22 scenari validi,8demo3650 deterministiche, vecchi JSON intatti.

Prossimo passo consigliato: **confrontare interventi alternativi con anteprime condizionate**, usando l'economia nativa per mostrare cosa cambierebbe nei risultati e nei conti, senza trasformare una previsione in promessa garantita o introdurre nuove competenze sovrane. Reputazione, costi di rottura e sfiducia richiedono scelte esplicite separate.
