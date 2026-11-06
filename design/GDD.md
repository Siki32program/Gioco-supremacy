# Regno Mondiale — Documento di design v0.3

Data: 6 novembre 2026. Stato: consolidamento del design, non specifica eseguibile.

Questa versione integra le quattro risposte successive del committente e sostituisce la v0.2. Le precedenti sono conservate in `design/archive/` come riferimento storico, non come specifica concorrente. Le risposte del committente prevalgono sulla bozza precedente. Nessuna meccanica descritta qui è già implementata, salvo la preparazione dei dati indicata nel README.

## 1. Legenda e vincoli

- **Confermato**: richiesto nelle risposte o già previsto nella v0.1 senza conflitto con esse.
- **Proposta tecnica/design**: raccomandazione dell'agente, da validare; non è una decisione del committente.
- **Aperto**: dettaglio necessario prima di implementare il relativo sistema.

Non si introducono silenziosamente i default non confermati della v0.1: numero dei partiti, legislatura, nomi reali/fittizi, slot di salvataggio ed esportazione restano aperti.

## 2. Identità del gioco — confermato

Gioco single player per browser desktop, in italiano, con inizio il 1° gennaio 2000 e storia alternativa successiva. Unisce due esperienze centrali, senza ridurne una a un accessorio:

1. Simulazione politica, economica e istituzionale profonda.
2. Strategia geopolitica globale, diplomazia e conquista territoriale.

La geografia può essere semplificata, ma deve avere **province**, confini modificabili, occupazioni, annessioni e stati fantoccio. La semplificazione geografica non elimina questi sistemi.

Il giocatore interpreta un sovrano: solo il paese effettivamente controllato dal giocatore parte come monarchia parlamentare; gli altri mantengono la propria forma di governo reale di riferimento. La regola si applica alla creazione della partita, non automaticamente a ogni paese selezionabile o conquistato.

La campagna non ha vittoria obbligatoria e mantiene bilanci decennali. La trasformazione in repubblica non implica necessariamente la fine: può portare il personaggio a diventare re di un altro Stato. Il trasferimento richiede un invito diplomatico: un punteggio personale più alto aumenta l’interesse degli Stati. Non è un trasferimento libero o garantito.

## 3. Esperienza e ciclo di gioco

**Confermato:** governo interno e strategia globale devono entrambi essere profondi. La risposta sulle attività più frequenti non stabilisce una graduatoria tra tutte le singole attività elencate.

**Proposta di ciclo:** osservare paese e mondo → fissare obiettivi → decidere o delegare → negoziare consenso e accordi → avanzare il tempo → leggere conseguenze e correggere la strategia.

La UI deve mostrare collegamenti causali fra decisioni e risultati, distinguendo valori osservati da previsioni. Previsioni numeriche, intervalli stimati e descrizioni qualitative sono tutti richiesti; non equivalgono a esiti certi.

**Aperto:** quali due attività specifiche debbano occupare più tempo tra bilancio, ministri, parlamento, diplomazia e guerra; quanto rendere visibili fedeltà, intrighi e informazioni segrete.

## 4. Sovrano e istituzioni

### Decisioni confermate

- Il sovrano decide da solo su **guerra, trattati, nomine e riforme costituzionali**. Questi atti non richiedono approvazione parlamentare.
- Il primo ministro viene nominato liberamente dal sovrano. Esistono parlamento e coalizioni, ma non selezionano il primo ministro al posto del giocatore.
- La fiducia preventiva alle nomine della v0.1 è superata: non può bloccare una prerogativa esclusiva.
- Le decisioni mantengono effetti economici, politici e diplomatici: autorità decisionale non significa disponibilità illimitata di risorse o accettazione automatica di un trattato da parte dell'altro Stato.
- Nessun evento medico o personale del re; resta la continuità politica su un altro trono.

### Specifiche operative e punti aperti

Vedere [Governo e campagna](specs/GOVERNO_E_CAMPAGNA.md) per matrice dei poteri, flussi, stato ed esempi verificabili.

Tasse e bilancio non sono inclusi fra le prerogative esclusive confermate: processo parlamentare proposto, da validare. Restano aperti revoca del primo ministro, scioglimento, sfiducia successiva alle nomine, formazione delle coalizioni, partiti e sistema elettorale. La vecchia soglia di sfiducia superiore ai quattro quinti è un retaggio da riconfermare, non un veto alle nomine reintrodotto implicitamente.

## 5. Ministri e delega — confermato

Restano gli undici ministeri: Economia, Esercito, Marina, Interni, Istruzione, Industria, Agricoltura, Sanità, Affari Esteri, Giustizia, Comunicazioni.

I ministri hanno competenza, ideologia, età, fedeltà, reputazione e bravura/esperienza. Possono cambiare autonomamente anche politiche importanti. Il giocatore può annullarne le decisioni pagando un costo politico. Direttive ignorate, licenziamenti e conflitti ideologici hanno conseguenze; scandali, dimissioni e intrighi restano possibili.

**Proposta:** registrare ogni decisione autonoma con motivazione, previsione, data di efficacia e costo di revoca. Separare l'annullamento degli effetti futuri dalla reversibilità degli effetti già prodotti: annullare una politica non restituisce automaticamente risorse già spese.

**Aperto:** limiti di spesa/delega, preavviso e urgenze, formula del costo politico, rapporti col primo ministro, calcolo della bravura e reclutamento. La specifica dell'autonomia deve impedire ordini contraddittori sullo stesso budget.

## 6. Economia — profondità confermata

Sono necessari aliquote fiscali, budget ministeriali, filiere produttive, prezzi, infrastrutture, scambi per singola risorsa, valute e banche centrali. Non basta modificare direttamente dieci punteggi.

**Modello proposto:**

- Province: popolazione, infrastrutture, capacità produttiva, risorse e controllo territoriale.
- Produzione: ricette di input/output, capacità, occupazione e vincoli logistici.
- Mercati: offerta, domanda, scorte, prezzi e commercio soggetto a trasporto, dazi ed embarghi.
- Stato: entrate, spese autorizzate/impegnate, cassa, deficit e servizio del debito.
- Moneta: valuta di denominazione, banca centrale, tasso di riferimento e cambio; regole esplicite per unioni monetarie.
- Trasmissione: politiche e decisioni modificano i fondamentali; gli indicatori di sintesi vengono derivati e non manipolati arbitrariamente.

La bancarotta può essere ristrutturata con molto tempo e risorse: **non è più una sconfitta automatica**. Vanno modellati negoziazione, costo e percorso di recupero.

**Aperto:** catalogo iniziale delle risorse e ricette, attori pubblici/privati, modello di prezzo e commercio, credito e creditori, euro/unioni monetarie al 2000, autonomia delle banche centrali, cambio e condizioni della ristrutturazione. Nessuno di questi dettagli è già approvato.

## 7. Indicatori e crisi

Restano i dieci indicatori con uguale peso: consenso, PIL, debito, inflazione, disoccupazione, istruzione, sanità, sicurezza, popolazione e benessere. La stabilità è la loro media su scala 0–100. Il bilancio decennale mostra andamento e principali cause.

Le formule attuali sono **proxy iniziali da rivedere**, non leggi della simulazione: stabilità WGI non equivale a consenso, deflazione e crescita demografica richiedono trattamenti più articolati, PIL e benessere condividono componenti. Il peso uguale non autorizza a ignorare crisi specifiche: una media buona non deve cancellare automaticamente un default o un collasso istituzionale.

Il colpo di Stato può essere contrastato con l'esercito. **Proposta:** fasi di minaccia, schieramento delle forze, risposta e risoluzione, con fedeltà militare e costi, anziché un tiro casuale istantaneo. Non si assume che tutto l'esercito obbedisca sempre al sovrano.

**Aperto:** soglie e tempi delle crisi, condizioni finali di sconfitta, esito del golpe fallito/riuscito e opportunità di trasferimento del sovrano.

## 8. Diplomazia e mondo

Restano relazioni bilaterali 0–100, trattati pubblici e segreti, alleanze, organizzazioni, sanzioni, tregue e negoziati. I paesi computer perseguono sicurezza, crescita e prestigio secondo governo, ideologia, interessi e relazioni.

**Regola AI approvata:** stessa contabilità, disponibilità di risorse e regole fondamentali del giocatore, senza bonus nascosti. Separare:

1. difficoltà strutturale di governare un paese;
2. abilità decisionale della sua leadership;
3. eventuale impostazione generale di difficoltà.

Gli aggiornamenti possono essere aggregati per ragioni prestazionali, purché non creino risorse o vantaggi arbitrari. La parità di regole e la distinzione tra difficoltà strutturale e competenza della leadership sono approvate. Un eventuale selettore generale di difficoltà resta da definire e non autorizza bonus nascosti.

## 9. Province, guerra e controllo territoriale

**Confermato:** annessioni, occupazioni, stati fantoccio e cambi di confine, con province. Nessun controllo tattico diretto delle unità è richiesto nella bozza attuale.

**Proposta di modello territoriale:** distinguere sovranità legale e controllo militare di ogni provincia. Un'occupazione non è automaticamente un'annessione. Uno Stato fantoccio resta un'entità distinta legata da dipendenza politica. I trattati aggiornano sovranità e obblighi; vanno gestiti popolazione, produzione, debiti e conseguenze diplomatiche delle cessioni.

### Raccomandazione sulla guerra, richiesta al punto 14

Non imporre una durata universale di poche settimane: sarebbe poco coerente con province, logistica e occupazioni. Usare guerre strategiche a tick giornaliero:

- scontri e operazioni locali: giorni o settimane;
- guerre limitate: settimane o mesi;
- grandi guerre: mesi o anni, secondo obiettivi, forze, rifornimenti e volontà politica;
- occupazione e insurrezione: processi distinti, anche successivi alla pace.

Sono intervalli orientativi di design, non durate garantite. Decisioni: obiettivi, mobilitazione, postura offensiva/difensiva, priorità logistiche, intelligence e negoziati. La casualità limitata ±10% della v0.1 resta una base da testare, non una fonte capace da sola di ribaltare rapporti estremi.

**Proposta nucleare:** escludere l'impiego operativo dalla prima versione e dichiarare esplicitamente il limite della simulazione; definire in seguito deterrenza ed escalation. Non si tratta di una scelta già confermata.

**Aperto:** numero e confini delle province, adiacenze e rotte marittime, composizione delle forze, aviazione e relativo comando (nessun ministero dedicato nella lista attuale), basi e rifornimenti, pace/resa, resistenza, nucleare e trattamento di uno Stato completamente annesso.

## 10. Sovrano e continuità della campagna

Il giocatore può diventare re di un altro Stato dopo una trasformazione politica. **Proposta architetturale:** separare identità del personaggio, paese controllato e forma di governo; salvataggi ed eventi devono poter rappresentare un sovrano temporaneamente senza trono.

**Confermato:** accesso a un altro trono tramite invito diplomatico; a punteggio personale più alto corrisponde maggiore interesse degli Stati. **Aperto:** componenti e formula del punteggio, idoneità politica dello Stato ospitante, eventuale esilio, beni trasferibili, tempi, passaggio dei comandi, possibilità di rifiutare e momento in cui non avere più un trono diventa sconfitta. Non consentire trasferimenti arbitrari o duplicazione di eserciti e tesoro come default implicito.

## 11. Tempo, interfaccia e salvataggio

**Confermato:** pausa libera; 1x = un giorno ogni 4–5 secondi, 2x = ogni 2–3 secondi, 3x = ogni secondo. Le ambiguità dei due intervalli vanno risolte in configurazione prima del motore. Nessuna accelerazione extra approvata.

Interfaccia sobria, mappa cliccabile con province e viste tematiche. Pannelli: paese/economia, governo/parlamento, diplomazia, guerra, eventi/giornale, effetti in corso, statistiche e bilanci. Previsioni con unità, orizzonte temporale e grado di incertezza. Eventi non rigidamente scriptati sulla storia reale; tutorial previsto.

Salvataggio automatico browser previsto dalla v0.1. **Aperti:** frequenza, numero slot, esportazione/importazione e gestione backup. La risposta 18 sceglie profondità globale, non conferma queste opzioni di salvataggio.

## 12. Dati esistenti e limiti accertati

- 217 territori nella fonte, 193 paesi nel dataset di gioco e 20 contrassegnati come selezionabili.
- La selezione dei 20 è una proposta precedente, non una lista nuovamente approvata.
- Regenerazione offline del dataset di gioco verificata: coincide con il JSON incluso.
- Il dataset assegna attualmente monarchia parlamentare a tutti: incompatibile con la scelta di trasformare soltanto il paese del giocatore. Correggere nella futura inizializzazione dello scenario, non modificare indiscriminatamente i governi reali.
- Governi reali classificati solo per i 20 selezionabili; gli altri sono null.
- Province, eserciti, partiti, filiere, monete e banche centrali non sono ancora disponibili nei dati di gioco.
- Nei 193 paesi sono stimati 132 valori di debito, 93 di alfabetizzazione, 75 Gini e 66 omicidi. PIL totale assente per Corea del Nord e Sud Sudan.
- La classificazione attuale include entità successive al 2000. La geografia semplificata è consentita, ma serve una convenzione documentata: non confondere confini semplificati e indipendenze storiche.
- Nomi prevalentemente inglesi; Taiwan e Vaticano non presenti nella fonte.
- Fonte debito `GC.DOD.TOTL.GD.ZS`: copertura/definizione da verificare prima di trattarla come debito pubblico pienamente comparabile.

Non rigenerare ora i dati tramite rete né considerarli già validati per la nuova economia.

## 13. Architettura proposta

TypeScript, Vite, UI leggera (eventualmente Preact), mappa SVG/D3 e Vitest rimangono proposte, non stack già adottato. Provincia e densità della mappa richiedono una prova prestazionale prima di confermare il rendering.

Separare stato del mondo, dati dello scenario, motore puro, AI, UI e persistenza. Stato esplicito per personaggi, paesi, province, governi, risorse, mercati, valute, eserciti, trattati ed eventi. Tick giornaliero con sottosistemi aggiornabili su cadenze diverse, ordine esplicito, casualità con seed e salvataggi versionati. Valutare Web Worker dopo misure, senza sceglierlo come requisito anticipato.

Test previsti: conservazione delle risorse e del denaro salvo flussi espliciti, controllo territoriale valido, nessuna duplicazione al cambio di trono, riproducibilità da seed, salvataggio/ricaricamento equivalente, default non immediatamente terminale, reazione al golpe e transizioni politiche valide.

## 14. Roadmap aggiornata — proposta

Il primo obiettivo resta **globale e profondo**. Non viene sostituito da una versione Italia-only. Per renderlo verificabile, sviluppare per incrementi integrati su uno scenario mondiale, dichiarando cosa è ancora incompleto.

1. **Decisioni bloccanti e specifiche:** prerogative, governo, province, filiere, moneta, guerra, AI e continuità del sovrano; criteri di accettazione concordati.
2. **Scenario e contratti dati:** schema versionato; governi reali, province semplificate, monete, risorse, qualità/provenienza delle stime. Validazione automatica.
3. **Fondazioni verificabili:** motore temporale, seed, stato del mondo, persistenza e UI diagnostica minima. Benchmark sullo scenario globale.
4. **Economia e politica integrate:** filiere, logistica, mercati, bilanci, valuta/banca centrale, coalizioni e primo ministro, ministri autonomi e revoche politicamente costose. Catalogo iniziale limitato ma catene complete.
5. **Mondo strategico:** AI economico-politica, diplomazia, commercio e relazioni internazionali, con regole coerenti.
6. **Territorio e conflitto:** forze, rifornimenti, guerra, occupazione, annessione e stati fantoccio; golpe, ristrutturazione debito e cambio di trono.
7. **Campagna completa:** interfaccia rifinita, tutorial, bilanci decennali, test prolungati, accessibilità e bilanciamento.

Test, strumenti diagnostici e UI minima iniziano nelle prime fasi: non si rimandano a fine progetto. Nessuna stima temporale attendibile prima di concordare l'estensione dei dati e dei modelli.

### Criteri proposti per il primo traguardo giocabile globale

- Tutti i paesi inclusi nello scenario esistono e vengono simulati; solo quello scelto viene trasformato alla creazione della partita.
- Decisioni interne e internazionali producono effetti causali tracciabili, non soltanto bonus ai punteggi.
- Una filiera completa collega provincia, input, produzione, trasporto, mercato, tasse e bilancio; il sistema è estendibile a più risorse.
- Coalizione/primo ministro e almeno un percorso di autonomia/revoca ministeriale sono funzionanti, con costi leggibili.
- Valute e banca centrale hanno effetti economici verificabili.
- Un conflitto modifica controllo provinciale; la pace può modificare sovranità o dipendenza politica.
- Bancarotta e golpe hanno percorsi di risposta; un caso concordato permette la continuità del sovrano su un altro trono.
- Salvataggio e ricaricamento non alterano lo stato o le sequenze casuali.

Questi sono criteri da approvare, non promesse di un prototipo già presente.
