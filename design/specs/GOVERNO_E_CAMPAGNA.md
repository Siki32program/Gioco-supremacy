# Specifica funzionale — Governo e continuità della campagna

Versione 0.1 — 6 novembre 2026. Riferimento: GDD v0.3.

Questo è il prossimo passo di progettazione dopo l'approvazione dei quattro punti. Non è codice eseguito o una funzionalità già disponibile. Le regole confermate sono vincolanti; i flussi e i contratti qui proposti sono una base implementativa da validare. Nessuna formula numerica non approvata viene presentata come scelta del committente.

## 1. Matrice dei poteri

| Materia | Autorità confermata | Flusso | Limiti/conseguenze |
|---|---|---|---|
| Guerra | Sovrano, senza voto parlamentare | Ordine diretto al sistema estero/militare | Logistica, costi, reazioni, trattati esistenti; non un'autorizzazione parlamentare |
| Trattati | Sovrano, senza ratifica parlamentare interna | Proposta/accettazione diplomatica | La controparte può rifiutare; obblighi e risorse restano reali |
| Nomine ministeriali | Sovrano, senza fiducia preventiva | Scelta e insediamento | Reazioni di partiti e popolazione non annullano automaticamente la nomina |
| Primo ministro | Nomina libera del sovrano | Scelta e insediamento, anche senza sostegno della maggioranza | Collaborazione parlamentare distinta dal diritto alla carica |
| Riforme costituzionali | Sovrano, senza voto obbligatorio | Atto diretto con applicazione delle conseguenze | Instabilità e tempi materiali distinti dall'autorizzazione |
| Politiche delegate | Ministro competente | Decisione autonoma anche importante | Revoca del giocatore con costo politico; nessuna appropriazione delle prerogative esclusive |
| Tasse, bilancio e leggi ordinarie | Non definita dalle ultime risposte | Processo parlamentare proposto | Non implementare l'approvazione automatica come default |
| Revoca del primo ministro, sfiducia, scioglimento | Da chiarire | Nessun flusso definitivo | Non inferire la revoca libera dalla sola nomina libera |

La coalizione misura il sostegno parlamentare, non l'ammissibilità della scelta del primo ministro. La fiducia preventiva della v0.1 è superata. La sfiducia successiva è un'altra meccanica e rimane da decidere.

## 2. Nomina e coalizioni — flusso operativo proposto

1. Il sovrano seleziona una persona idonea per l'incarico. Età minima, incompatibilità e generazione dei candidati sono parametri ancora aperti.
2. Il sistema verifica riferimenti e validità dello stato, non il gradimento dei partiti.
3. La nomina aggiorna incarico e titolare in un'unica transizione; non viene creato un turno di fiducia.
4. Eventuali incarichi incompatibili vengono risolti secondo una regola esplicita, non duplicati.
5. I partiti ricalcolano sostegno e disponibilità a cooperare; l'interfaccia spiega le reazioni.

Coalizione proposta: insieme di partiti con accordo politico, seggi e sostegno per materia. Una maggioranza contraria al primo ministro può ostacolare le materie parlamentari, senza impedire la sua nomina. Elezioni e uscita di un partito aggiornano la coalizione; non rimuovono automaticamente il primo ministro finché non è definita la regola di cessazione.

Il primo ministro coordina le proposte ministeriali secondo un mandato da specificare: non gli si attribuisce implicitamente veto sulle decisioni del sovrano.

## 3. Autonomia e annullamento — flusso proposto

Ogni atto ministeriale registra autore, ministero, paese, motivazione, politica modificata, risorse impegnate, data, stato ed effetti previsti. I ministri non dichiarano autonomamente guerre, firmano trattati, nominano titolari o riformano la costituzione: possono suggerire questi atti al sovrano.

Stati proposti dell'atto: `proposto`, `in_esecuzione`, `completato`, `revocato`. Un atto autonomo non richiede sempre il passaggio per `proposto`; il preavviso deve essere definito per categoria.

Prima della revoca mostrare costo politico e conseguenze stimate. Alla conferma: interrompere gli effetti futuri revocabili, applicare il costo una sola volta e conservare spese già effettuate ed effetti irreversibili. Una seconda richiesta sullo stesso atto non deve addebitare un secondo costo. Formula e intensità del costo sono aperte.

La disponibilità di cassa non è una regola di autorizzazione politica: debito, credito o default devono essere risolti dal modello economico, non da denaro creato per rendere possibile l'ordine.

## 4. Identità personale e punteggio diplomatico

**Confermato:** diventare re di un altro Stato richiede un invito ottenuto attraverso diplomazia; un punteggio più alto aumenta l'interesse degli Stati.

**Contratto proposto:** un `punteggio_attrattivita_sovrano` personale e distinto dall'indice di stabilità del paese, dall'abilità AI e dai rapporti bilaterali. Scala proposta 0–100, non ancora approvata.

Componenti candidate: risultati di governo su un periodo documentato, affidabilità nel rispettare trattati, reputazione internazionale e legittimità. Pesi, memoria storica, normalizzazione e penalità restano aperti. Non usare automaticamente la media dei dieci indicatori: favorirebbe soltanto chi governa paesi già ricchi e confonderebbe persona e Stato.

La diplomazia può coltivare relazioni e aprire interlocuzioni con potenziali ospitanti. Un punteggio alto non deve consentire di selezionare arbitrariamente un qualsiasi Stato o rimuoverne il governo per magia.

### Regola verificabile proposta per gli inviti

Separare:

1. **Idoneità dello Stato:** esistenza, indipendenza, disponibilità politica ad accogliere un sovrano, eventuali vincoli istituzionali.
2. **Interesse:** funzione del punteggio personale, delle relazioni e della compatibilità politica.
3. **Invito:** offerta diplomatica con condizioni, durata e soggetto proponente.
4. **Insediamento:** esito di un'offerta accettata e ancora valida.

A parità di tutti gli altri fattori, aumentando il punteggio non deve diminuire la probabilità/interesse di ciascuno Stato idoneo. Non si garantisce che ogni singola estrazione casuale produca più inviti: l'effetto positivo deve essere misurabile e spiegato nella UI. Frequenza, casualità, soglie e numero massimo di offerte sono aperti; non fissare numeri arbitrari nel motore.

Per repubbliche o monarchie già occupate va definito chi può invitare e con quale transizione interna. Nessuna conversione automatica di tutti gli Stati stranieri: la forma di governo reale resta fino a un evento valido nello scenario.

## 5. Macchina a stati della campagna — proposta

| Stato | Significato | Transizioni previste |
|---|---|---|
| `regnante` | Il personaggio controlla un paese | Perdita del trono → `senza_trono`; eventuale trasferimento concordato → nuovo insediamento |
| `senza_trono` | Nessun paese direttamente controllato | Invito valido accettato → `insediamento`; conclusione secondo condizioni da approvare |
| `insediamento` | Transazione di trasferimento in corso | Validazione riuscita → `regnante`; fallimento → ripristino dello stato precedente |
| `conclusa` | Sconfitta/fine della campagna | Riepilogo, nessun comando di governo |

Gli inviti sono oggetti separati: possono coesistere e scadere senza cambiare automaticamente lo stato della campagna. Il periodo senza trono è una proposta necessaria per rappresentare la continuità, non una durata o un diritto al recupero già approvati. Azioni disponibili in esilio, prosecuzione del tempo, scadenza ultima e possibilità di rifiutare restano da decidere.

### Transazione di cambio trono proposta

- Verificare che l'invito sia aperto, destinato al personaggio e ancora valido; verificare che lo Stato esista e che siano soddisfatte le condizioni istituzionali.
- Registrare l'uscita dal vecchio incarico, se ancora esistente, e l'insediamento nel nuovo.
- Cambiare il solo collegamento di controllo giocatore/paese e gli incarichi istituzionali previsti. Il precedente Stato prosegue con AI secondo le regole della propria forma di governo; niente reset mondiale.
- **Non trasferire automaticamente** tesoro pubblico, province, scorte, eserciti, debito o trattati del vecchio Stato al nuovo. Eventuali beni personali richiedono una specifica separata.
- Mantenere la storia personale e registrare origine, destinazione, data e motivo; l'invito diventa consumato e non è riutilizzabile.
- Applicare la transazione interamente o non applicarla; mai lasciare due paesi controllati o una campagna a metà trasferimento.

## 6. Contratti di stato minimi — proposta, indipendente dal linguaggio

| Entità | Campi minimi |
|---|---|
| Campagna | versione schema, data, seed/stato casuale, stato campagna, personaggio giocatore, paese controllato opzionale |
| Personaggio | ID stabile, incarichi, storia di governo, componenti/versione del punteggio personale |
| Istituzioni paese | ID paese, forma di governo, sovrano opzionale, primo ministro opzionale, ministri, parlamento, coalizione, regole costituzionali |
| Partito | ID, paese, ideologia, seggi, sostegno e accordi |
| Atto | ID, autore, paese, categoria, stato, effetti, date, risorse, costo di revoca e revoca già applicata |
| Invito | ID, Stato ospitante, destinatario, proponente, stato, condizioni, emissione, scadenza opzionale, motivazioni |
| Evento | ID, data, soggetti, tipo, causa, effetti e visibilità |
| Leadership AI | obiettivi, competenza decisionale, memoria; distinta dalla difficoltà strutturale |

Tutti i riferimenti devono risolversi a entità esistenti. Il salvataggio conserva inviti, stati, effetti pendenti, storia e stato casuale; la versione permette migrazioni future. Questi contratti non rendono valido automaticamente il JSON attuale e non sono ancora uno schema JSON implementato.

## 7. Ordine di elaborazione proposto

Comandi del giocatore validati sullo stato corrente → transazioni istituzionali → decisioni ministeriali/AI → risoluzione economica e militare → reazioni politiche e diplomatiche → aggiornamento punteggio personale → inviti → controllo delle condizioni terminali → eventi/UI → salvataggio.

Risolvere perdita del trono e inviti prima della verifica terminale evita una sconfitta immediata dovuta al solo ordine dei sistemi. I dettagli dipendono dalle regole ancora aperte sull'esilio. Decisioni o inviti consumati nello stesso giorno non vanno elaborati due volte; conflitti fra comandi devono avere un ordine deterministico.

## 8. Parità AI — approvata; applicazione proposta

AI e giocatore condividono contabilità, costi, risorse e validatori dei comandi. L'AI opera con le prerogative della propria forma di governo reale: non ottiene i poteri speciali del sovrano giocatore soltanto per simmetria tecnica. Le regole fondamentali sono comuni, le istituzioni possono differire.

La competenza influenza scelta degli obiettivi, valutazione e pianificazione; non moltiplica produzione o denaro. La difficoltà strutturale descrive le condizioni del paese e non è un livello di intelligenza. Un'eventuale modalità di difficoltà generale non autorizza bonus nascosti.

## 9. Casi di accettazione per l'implementazione futura

Non sono test già eseguiti: definiscono cosa verificare quando esisterà il motore.

1. Nomina di un primo ministro contrario alla maggioranza: incarico assegnato, nessun voto bloccante, reazioni tracciate.
2. Nomina ministeriale: nessuna fiducia preventiva; nessun doppio titolare nello stesso incarico.
3. Guerra/riforma: nessuna richiesta di voto, ma costi e reazioni restano applicabili.
4. Trattato respinto dalla controparte: nessun accordo attivo; il potere del sovrano non controlla l'accettazione estera.
5. Tasse/bilancio: nessun percorso automatico abilitato prima che sia definita la procedura parlamentare.
6. Revoca ministeriale ripetuta: costo una sola volta; spese già avvenute non rimborsate automaticamente.
7. Punteggio personale crescente, altri fattori fissi: interesse/probabilità non decrescenti per ogni Stato idoneo; nessun invito da Stati inesistenti.
8. Invito scaduto/consumato o destinatario errato: trasferimento rifiutato senza mutazioni parziali.
9. Trasferimento valido: stesso personaggio, un solo paese controllato, vecchio paese governato da AI, eserciti/tesoro/debiti non duplicati.
10. Salva/ricarica con inviti e atti pendenti: stato e successive estrazioni equivalenti.
11. AI senza risorse: nessuna creazione di fondi o esenzione dai costi; competenza e difficoltà strutturale restano valori distinti.
12. Trasformazione in repubblica: nessuna cancellazione automatica del personaggio; prosecuzione/termine seguono una regola esplicita, ancora da concordare.

## 10. Prossimo confine di lavoro

Preparare i contratti di scenario globale: identità degli Stati, governi reali, province, monete, risorse e provenienza dei dati. Non iniziare il popolamento completo senza una convenzione geografica e un catalogo economico concordati. Le fondazioni tecniche possono usare fixture dichiaratamente sintetiche; non vanno presentate come scenario storico completato.
