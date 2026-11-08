# Decisioni aperte dopo le risposte del committente

Riferimento: GDD v0.3, 6 novembre 2026. Queste domande non rimettono in discussione single player, profondità globale, province, filiere, valute, autonomia dei ministri o velocità già scelte. Servono prima di implementare i sistemi interessati; non tutte bloccano le fondazioni tecniche.

## Decisioni risolte

1. **Prerogative:** guerra, trattati, nomine e riforme costituzionali decise dal sovrano senza voto parlamentare.
2. **Primo ministro:** nominato liberamente dal sovrano; la fiducia preventiva non può bloccare le nomine.
3. **Nuovo trono:** invito diplomatico; punteggio personale più alto aumenta l'interesse degli Stati.
4. **AI:** approvate regole/contabilità comuni senza bonus nascosti e separazione fra difficoltà strutturale e competenza della leadership.

Vedere [Specifiche di governo e campagna](specs/GOVERNO_E_CAMPAGNA.md) per i flussi proposti e i futuri casi di accettazione.

## Dettagli istituzionali residui (non riaprono le decisioni sopra)

- Procedura per tasse/bilancio/leggi ordinarie; potere di scioglimento e revoca del primo ministro.
- Sfiducia successiva, partiti, durata legislatura, sistema elettorale e coalizioni.
- Formula del punteggio personale, idoneità degli Stati ospitanti, condizioni degli inviti, esilio e termine della campagna senza trono.

## Prima delle specifiche di scenario ed economia

5. Geografia semplificata: elenco degli Stati coerente con il 2000 o convenzione alternativa esplicita? Granularità provinciale uniforme o adattata a dimensione/strategia? Quali paesi selezionabili?
6. Prima lista di risorse/ricette e infrastrutture; attori privati/pubblici; modello di mercato e trasporto. Definire un catalogo iniziale gestibile senza eliminare la profondità globale.
7. Euro e altre unioni monetarie, autonomia della banca centrale e poteri monetari del sovrano; tipologia di debito, creditori e ristrutturazione.
8. Autonomia ministeriale: budget e materie delegabili, preavvisi, conflitti con il primo ministro e costi di revoca. Quanto sono visibili fedeltà e intrighi?

## Prima della campagna completa

9. Accettare/modificare la proposta di guerre a durata variabile, occupazioni separate e rinvio dell'impiego nucleare operativo; ruolo dell'aviazione.
10. Definire soglie di crisi, risposta al golpe, condizioni finali di sconfitta e regole di trasferimento del controllo.
11. Salvataggi: frequenza, slot, esportazione/importazione. Precisione temporale: valori fissi entro gli intervalli 1x e 2x già previsti.
12. Fra bilancio, ministri, parlamento, diplomazia e guerra, quali attività devono dominare il tempo del giocatore? La centralità congiunta di governo e strategia globale è già confermata.

## Ordine consigliato

Le decisioni 1–4 sono recepite e le specifiche funzionali di governo/campagna sono state prodotte. Il prossimo passo è concordare 5–7 e preparare i contratti dati prima di costruire scenario ed economia. Le decisioni successive vanno chiuse prima dei rispettivi moduli, evitando default silenziosi.

## Avanzamento tecnico: contratti dati v1

Sono disponibili schema, validatore, test, audit di sola lettura e una fixture sintetica in [SCENARIO_DATA.md](specs/SCENARIO_DATA.md). Questo completa il primo contratto tecnico, non l'approvazione delle scelte 5–7 né il popolamento storico globale. Il prossimo incremento tecnico è il motore deterministico e la persistenza su fixture, mantenendo esplicite le scelte di scenario ancora aperte.

## Avanzamento tecnico: fondazioni motore v1

Implementati stato versionato, calendario deterministico, pausa/velocità, RNG riproducibile e salvataggio locale validato. Vedere [ENGINE_FOUNDATION.md](specs/ENGINE_FOUNDATION.md). Default temporali tecnici: 4500/2500/1000 ms per giorno. Non risolvono le altre decisioni politiche o di scenario. Prossimo incremento: dispatcher giornaliero e produzione con vincoli di risorse, ancora su fixture sintetica.

## Avanzamento tecnico: produzione giornaliera

Implementati aggiornamento giornaliero, scorte provinciali, trasformazione input/output, limiti condivisi di capacità e contabilità cumulativa verificata. Vedere [DAILY_PRODUCTION.md](specs/DAILY_PRODUCTION.md). Il primo modello usa lotti interi e micro-unità, senza commercio, prezzi, estrazione primaria o bilancio. Queste sono convenzioni tecniche iniziali esplicite, non una scelta definitiva sul catalogo economico mondiale.

## Avanzamento tecnico: osservatorio browser

Disponibile il pannello diagnostico sullo scenario sintetico con controlli del tempo, scorte, consuntivi e salvataggio manuale locale/export/import. Vedere [DIAGNOSTIC_UI.md](specs/DIAGNOSTIC_UI.md). Non è una scelta definitiva dello stack browser per la campagna completa né del sistema di slot. Prossimo incremento proposto: trasporto provinciale conservativo.

## Avanzamento tecnico: trasporto provinciale

Implementati spedizioni interne adiacenti, capacità giornaliera condivisa per risorsa, merci in viaggio, consegne prima della produzione e riconciliazione delle scorte. Stato v3, senza migrazione automatica dei vecchi checkpoint. Capacità e durata fisse sono convenzioni esplicite della fixture, non il modello definitivo di commercio o logistica mondiale. Vedere [TRANSPORT.md](specs/TRANSPORT.md).

## Avanzamento tecnico: rete logistica nei dati

Implementati scenario v2, tratte con provenienza/modalità/durate/capacità per risorsa, payload stato v4 con ID tratta, selezione e limiti dinamici nel pannello. Conservati dati storici e fixture/schema v1, senza migrazioni implicite. Vedere [CONFIGURABLE_LOGISTICS.md](specs/CONFIGURABLE_LOGISTICS.md). I valori della fixture restano sintetici e non approvano un modello globale definitivo. Prossimo incremento proposto: approvvigionamento primario tracciato.

## Avanzamento tecnico: approvvigionamento primario

Implementati scenario v3 con riserve finite e input estrattivi, stato v5 con ledger per fonte, capacità condivise con manifattura e pannello Giacimenti. Fixture attiva v3; fixture e dataset precedenti preservati. Vedere [PRIMARY_SUPPLY.md](specs/PRIMARY_SUPPLY.md). Non sono ancora modellati agricoltura rinnovabile, salari o mercati. Prossimo incremento proposto: direttive diagnostiche per attività e priorità delle linee.

## Avanzamento tecnico: direttive produttive diagnostiche

Implementati attività/priorità persistenti per impianti interni, pianificazione unificata su risorse/capacità condivise, anteprima pura con lo stesso motore e fixture separata con due macinazioni concorrenti. Stato v6, scenari v2/v3 invariati. Vedere [PRODUCTION_DIRECTIVES.md](specs/PRODUCTION_DIRECTIVES.md). Non costituisce ancora una scelta sul potere del sovrano sulle imprese private o la delega ministeriale/costo politico. Prossimo incremento proposto: mercato locale e contabilità monetaria conservativa.

### Mercato locale diagnostico implementato

Disponibile il [primo mercato locale](specs/LOCAL_MARKET.md): prezzi fissi, riserve e saldi espliciti, conservazione di merci e moneta. Non risolve ancora proprietà delle imprese, competenze ministeriali, soggetti economici, tassazione o bilancio pubblico. Nessun automatismo AI o cambio valuta introdotto. Proposta successiva: domanda/offerta e prezzi locali con contabilità conservativa.

### Curve di domanda/offerta locali implementate

[Prezzi locali dipendenti dalle scorte](specs/LOCAL_PRICE_CURVES.md): soglie di scarsità/eccedenza esplicite, totale integrato sulle fasce, preventivo puro e guardia contro il cambio del totale. La domanda rappresenta il rientro verso una fascia di inventario, non ancora bisogni della popolazione o ordini autonomi. Il prossimo incremento proposto separa conti e magazzini di soggetti economici aggregati prima di consumi/salari/tasse; non definisce implicitamente competenze ministeriali o proprietà privata.

### Soggetti economici aggregati implementati

[Conti e magazzini di famiglie/imprese](specs/ECONOMIC_ACTORS.md), scambi finanziati dal partecipante e consumi/carenze delle famiglie sono disponibili nel laboratorio. Nessuna attribuzione implicita degli impianti alle imprese, né salario, sussidio, tassa o potere politico sui privati. Proposta successiva: produzione d’impresa esplicitamente configurata con propri input/output e conti, prima dei flussi salariali e dei bilanci pubblici.

### Produzione delle imprese implementata

[Linee assegnate nello scenario](specs/ENTERPRISE_PRODUCTION.md), input/output nel magazzino proprio, corrispettivi operativi finanziati dal conto dell’impresa e ricevuti da un soggetto locale esplicito. Nessuna assegnazione politica di proprietà o estensione dei poteri sui privati. Proposta successiva: salari finanziati con rapporti di lavoro e fabbisogni espliciti, prima di tasse e budget ministeriali.

### Lavoro e salari finanziati implementati

[Contratti sintetici per lotto](specs/FUNDED_EMPLOYMENT.md) con capacità lavorativa delle famiglie, pagamenti dai fondi d’impresa e ledger riconciliati. Non sono contratti giuslavoristici o nuove competenze politiche del sovrano. Nessuna emissione di redditi, anticipo pubblico, imposta o acquisto autonomo. Proposta successiva: acquisti essenziali delle famiglie secondo fabbisogno e budget, usando redditi e riserve esistenti.

### Acquisti essenziali autonomi implementati

[Piani di spesa delle famiglie](specs/HOUSEHOLD_PURCHASES.md) con bisogno mancante, budget, prezzi marginali massimi e lotti; consumo finanziato da salari/riserve e scorte finite. Nessun controllo politico dei bilanci privati, anticipo del paese o credito implicito. Proposta successiva: vendite e rifornimenti autonomi delle imprese con limiti espliciti per collegare produzione, salari e domanda senza nuove emissioni.

### Scambi autonomi delle imprese implementati

[Piani industriali locali](specs/ENTERPRISE_TRADING.md): input entro obiettivi/budget/riserva di cassa, vendite sopra riserve di scorte e sotto limiti giornalieri, prezzi marginali e lotti espliciti. Stesse regole per IA e giocatore, fondi e merci finite; priorità diagnostica deterministica, non un’asta. Non attribuisce controllo politico sui privati. Proposta successiva: contabilità fiscale conservativa con imposte esplicite e tesoreria separata, prima dei budget ministeriali.

### Prima contabilità fiscale implementata

[Imposte alla fonte e tesoreria](specs/FISCAL_TREASURY.md): aliquote di scenario esplicite per salari/incassi lordi, basi cumulative senza perdita delle frazioni, trasferimenti reali e tesoreria inizialmente vuota distinta dal conto diagnostico. Non sono imposte sugli utili, né leggi o competenze politiche già assegnate al sovrano/ministro/parlamento. Nessuna spesa, debito o aliquota modificabile via API. Proposta successiva: budget ministeriali e prime spese pubbliche finanziate, con limiti/destinatari/prestazioni espliciti e competenze politiche da trattare separatamente.

### Budget ministeriali e forniture pubbliche implementati

[Tetti di spesa e contratti locali](specs/MINISTERIAL_PROCUREMENT.md) con consegne fisiche, riserve del fornitore, prezzi/lotti/obiettivi dichiarati, tesoreria finita e tassazione degli incassi. Budget immutabili del laboratorio, non legge di bilancio né nuove competenze del sovrano, ministri o parlamento. I beni restano riserve pubbliche senza bonus o distribuzione gratuita implicita. Proposta successiva: distribuzione controllata verso carenze reali, con destinatari, priorità e costi espliciti.

### Distribuzione locale delle riserve implementata

[Aiuti in natura finanziati](specs/PUBLIC_DISTRIBUTION.md) solo per fabbisogni residui dopo il mercato, con destinatari locali, riserve, lotti, limiti, priorità dichiarata e prestatori di distribuzione espliciti. Nessuna merce creata, credito o nuova competenza politica; tariffe zero solo se dichiarate. La priorità per ID non è equo razionamento. Proposta successiva: trasferimenti delle scorte pubbliche fra province su tratte con capacità/tempi espliciti, senza teletrasporto.

### Trasporto delle riserve pubbliche implementato

[Piani di trasporto finanziati](specs/PUBLIC_FREIGHT.md) fra depositi domestici, con carichi non disponibili durante il viaggio, capacità condivise col trasporto provinciale e costi/fornitori espliciti. Prenotazioni inbound, consegne prima delle attività locali e supporto a distribuzione del deposito destinatario senza procurement fittizio. Nessuna nuova competenza politica, tratta internazionale o instradamento multi-tratta. Proposta successiva: controlli operativi di budget/priorità con anteprima, mantenendo distinta la configurazione diagnostica dai poteri istituzionali e costi politici ancora da definire.

### Controlli operativi pubblici implementati

[Budget entro massimali, attività e priorità](specs/PUBLIC_CONTROLS.md) con batch atomici, controlli territoriali, bozze/anteprime pure e salvataggio delle impostazioni applicate. I nuovi tetti non riscrivono i ledger passati e i carichi partiti arrivano anche dopo disattivazione. Non sono leggi di bilancio o decisioni politiche: nessun potere costituzionale o costo di annullamento è anticipato. Proposta successiva: primo ciclo autonomo dei ministri con motivazioni/rendiconti e collegamento esplicito alla richiesta di annullamento a costo di capitale politico, mantenendo intatte le competenze sovrane già confermate.

### Primo ciclo autonomo dei ministri implementato

[Riesami e decisioni ministeriali](specs/MINISTERIAL_DECISIONS.md): regole/profili/soglie di scenario, rendiconto prima/dopo, capitale politico finito distinto dalla moneta, annullamento prospettico con costo esplicito e anteprima pura. Nessun bypass diagnostico dei piani affidati, nessun rimborso delle spese o cancellazione di carichi. I ministri possono decidere di nuovo al riesame successivo. Non ancora nomine, premier, coalizioni o fiducia; nessun nuovo vincolo alle competenze sovrane. Proposta successiva: composizione del governo e nomine ministeriali con portafogli, senza introdurre fiducia preventiva o risolvere implicitamente la sfiducia ancora aperta.

### Composizione del governo e nomine ministeriali implementate

[Nomine sovrane e titolari dei portafogli](specs/CABINET_APPOINTMENTS.md): roster di scenario, nessun costo o fiducia preventiva, cumulo ammesso, registro e autore storico delle decisioni. La sostituzione non cancella le politiche in vigore né il costo del loro annullamento. I programmi operativi sono ancora del portafoglio: nessun bonus o tratto personale inventato. Premier, coalizioni, revoca del premier e sfiducia restano fuori dal perimetro; nessun nuovo vincolo alle competenze sovrane. Proposta successiva: profili programmatici espliciti e distinti dei candidati, con effetti economici prevedibili delle nomine senza bonus nascosti.

### Programmi economici distinti dei candidati implementati

[Programmi e confronto condizionato](specs/CANDIDATE_PROGRAMS.md): soglie, priorità e tetti personali espliciti entro i massimali, applicazione dal riesame senza costi di nomina o bonus di risorse. Doppio orizzonte con la stessa simulazione: cassa, spese, scorte, carenze, aiuti e trasporti. Storia validata contro il programma dell’autore, non del titolare attuale; annullamento politico ancora a costo esplicito e con snapshot precedenti anche di altri candidati. Proposta successiva: primo ruolo del Presidente del Consiglio liberamente nominato dal sovrano, senza fiducia preventiva e senza risolvere implicitamente sfiducia/durata del governo ancora aperte.

### Primo incarico del Presidente del Consiglio implementato

[Nomina iniziale e quadro del governo](specs/PRIME_MINISTER.md): scelta sovrana senza fiducia preventiva, maggioranza o costo politico, cumulo con portafogli ammesso. Incarico distinto dai ministri, nessun programma o bonus automaticamente trasferito, nessun reset di decisioni o conti. Il quadro è lettura del governo effettivo, non attribuzione di nuovi poteri al premier. Revoca/sostituzione, sfiducia, coalizioni e durata restano da definire prima del relativo ciclo successivo; l’assenza dei comandi non è una regola di irrevocabilità. Restano intatte le competenze sovrane già confermate.

### Revoca del premier confermata e implementata

Decisione esplicita dell’utente: **revoca libera e gratuita del sovrano**, con **sfiducia rimandata al sistema parlamentare**. [Ciclo sovrano](specs/PREMIER_CYCLE.md) con revoca/vacanza, nuova nomina e sostituzione contestuale, nessun costo o voto. Registro degli atti e previsioni pure; niente rollback dei ministeri o delle loro decisioni e nessun bypass del costo di annullamento economico. Il precedente limite funzionale al primo incarico è superato. Restano aperte coalizioni, durata e procedura/soglie di sfiducia: nessuna è dedotta dalla libertà di revoca. Prossimo passo: primo Parlamento sintetico con partiti e seggi espliciti, senza fiducia preventiva sulla nomina del premier.

### Prima rappresentanza parlamentare implementata

[Parlamento sintetico](specs/PARLIAMENT.md): dati espliciti di camere/partiti/seggi, report puro e pannello, stato24/scenario19. La fixture ha tre partiti fittizi45/35/20 su100: contenuto di prova, non numero/tipo di partiti costituzionalmente imposto. Conteggi aritmetici non definiscono quorum, sostegno, fiducia o obbligo di coalizione. Nessun effetto su nomine/revoca gratuite, competenze sovrane, economia o regimi esteri.

Restano aperti **numero/tipo dei partiti nel mondo di gioco, affiliazioni, elezioni/legislatura, attori e regole degli accordi di coalizione, procedura e conseguenze della sfiducia**. La nomina iniziale non richiede fiducia preventiva e la revoca sovrana resta libera/gratuita. Prossimo passo consigliato: definire e implementare sostegno politico e coalizioni esplicite, senza scambiarli per autorizzazioni parlamentari alla nomina o introdurre sfiducia automatica.

### Proposte sovrane e adesione volontaria implementate

Decisioni esplicite dell’utente: **il sovrano propone, i partiti aderiscono secondo condizioni programmatiche esplicite**, senza tiri casuali nascosti o adesioni imposte. [Primi accordi](specs/COALITIONS.md), scenario20/stato25: verifica/conferma, risposte motivate, seggi, ultima proposta e ultimo accordo persistiti. Nuovo accordo accettato sostituisce il precedente; rifiuto totale conserva un patto precedente. Sostegno riferito allo specifico incarico del premier, senza trasferimento/rinascita automatici dopo revoca/sostituzione/rinomina.

Gli impegni non applicano politiche economiche. Restano aperti **attuazione e sostenibilità delle promesse, credibilità, conseguenze/ritiro del sostegno, costi di rottura, sfiducia, elezioni e durata**. Nessun vincolo alle competenze sovrane, nessuna fiducia preventiva o sfiducia automatica. Passo consigliato: concordare attuazione e reazioni dei partiti, distinguendo ritiro del sostegno da eventuale caduta del premier.

### Verifica degli impegni e reazioni implementate

Scelte esplicite dell’utente: **criteri per impegno misti fra politiche operative e risultati**, **avviso con tempo per correggere prima del ritiro**. [Attuazione](specs/COMMITMENTS.md), scenario21/stato26: fotografia operativa o flussi reali successivi alla firma, cadenze/soglie esplicite, avviso ancora sostenitore, recupero che cancella l’avviso, ritiro persistente senza caduta del premier. Nessun costo politico aggiuntivo, bonus o politica economica applicata dal monitoraggio. Cambiare premier sospende vecchie verifiche; un nuovo accordo accettato apre un nuovo ciclo, non un rientro automatico nel vecchio patto.

Restano aperti credibilità e memoria delle promesse ripetute, rendiconto delle cause, penalità di rottura, sfiducia, elezioni/durata. La rinegoziazione continua a seguire le condizioni esplicite: non si pretende di aver già risolto l’incentivo a promettere di nuovo senza memoria di credibilità. Passo consigliato: rendiconto causale degli scostamenti, prima di inventare ulteriori penalità o regole costituzionali.

### Rendiconto degli scostamenti implementato

Approvato dall’utente il [rendiconto osservato](specs/DELIVERY_AUDIT.md): fotografie al momento della distribuzione e contatori per bisogno/limite/scorte/lotti/attività/budget/liquidità, con finestre congelate delle verifiche. Stato27 sullo stesso scenario21 invariato. Nessuna attribuzione automatica al ministro, nuova penalità o modifica alla risposta dei partiti; assenza di bisogno distinta da carenza di mezzi. Ripartizione ordinata per contratto, non prova controfattuale o aggregato di bisogni unici. Nessuna nuova regola costituzionale.

Prossimo passo consigliato: confronto condizionato di interventi alternativi attraverso l’economia nativa, con risultati e conti, senza garanzie di esito o poteri inventati. Credibilità, costi di rottura, sfiducia ed elezioni restano scelte separate ancora aperte.
