# Documento di Design – Titolo di lavoro: "Regno Mondiale" (Epoca Moderna)

Versione: 0.1 (bozza di design)
Lingua: solo italiano
Piattaforma: browser desktop (versioni recenti di Chrome, Firefox, Edge, Safari)

---

## 1. Visione del gioco

Sei il re (o la regina) di una monarchia parlamentare reale. Il mondo è reale, la storia è alternativa: la partita inizia nel 2000 con la situazione geopolitica e socioeconomica reale di quell'anno, ma ogni tua decisione, insieme a quelle dei paesi controllati dal computer, fa divergere il corso degli eventi.

Il gioco non ha una fine: è una partita infinita. L'obiettivo non è conquistare il mondo ma mantenere stabilità e migliorare la condizione del tuo paese. Il progresso viene misurato con un **bilancio decennale**.

Pilastri del design:
1. **Decisioni significative**: ogni scelta ha effetti visibili, a volte ritardati nel tempo.
2. **Delega intelligente**: non puoi occuparti di tutto. I ministri gestiscono il loro campo, ma hanno ideologia, fedeltà e ambizioni proprie.
3. **Mondo vivo**: 190+ paesi computer con personalità, alleanze mutevoli e difficoltà diversa.
4. **Sessione lunga**: salvataggio automatico, velocità di tempo regolabile, nessuna fine forzata.

---

## 2. Ambientazione e avvio

- **Data di inizio**: 1 gennaio 2000.
- **Mondo**: mappa mondiale con confini reali (dati geografici pubblici, es. Natural Earth).
- **Stato iniziale del mondo**: dati economici, demografici e politici del 2000 (fonti pubbliche: Banca Mondiale, ONU, CIA World Factbook archiviato). I dati esatti del 2000 vanno raccolti in un file di configurazione.
- **Storia**: la storia reale è usata come punto di partenza. Dopo l'avvio, il mondo evolve con regole di simulazione. Possono comparire "fatti storici" (crisi, eventi di massa, cambi di governo) con probabilità legata allo stato del mondo, senza essere copioni fissi.
- **Divergenza**: il tuo paese può prendere percorsi completamente diversi da quelli reali.

### Scelta del paese
All'avvio scegli il paese da una lista. Ogni paese ha:
- un **livello di difficoltà** (Facile / Medio / Difficile), legato alle condizioni di partenza e alla qualità delle decisioni dei suoi leader computer;
- una **forma di governo iniziale** (monarchia parlamentare per tutti i paesi giocabili, per uniformità);
- **statistiche iniziali** (PIL, debito, popolazione, indicatori sociali, ecc.).

Nota: la difficoltà per paese non è fissa. Può cambiare durante la partita (es. un paese instabile può diventare stabile con una leadership migliore).

---

## 3. Il sistema di governo

### 3.1 Il re
- Ha **poteri forti**: può porre il veto sulle leggi, sciogliere il parlamento, proporre riforme costituzionali e nominare o licenziare ministri.
- Abuso di potere (veti ripetuti, scioglimenti frequenti, repressione) riduce il **consenso** e la **legittimità istituzionale**.
- Il re può cambiare forma di governo in corso d'opera (es. da monarchia parlamentare a monarchia assoluta o a repubblica). Ogni transizione richiede tempo e produce conseguenze (rivolte, crisi istituzionale, nuove alleanze o rotture).

### 3.2 Il parlamento
- Composto da **partiti** con seggi. Ogni partito ha un'ideologia (es. conservatore, liberale, socialdemocratico, verde, nazionalista, ecc.).
- Approva o respinge le leggi proposte dal re e dai ministri.
- Può **sfiduciare** un ministro solo con una **maggioranza superiore ai 4/5** dei seggi. Questo rende la sfiducia rara ma possibile.
- Elezioni generali ogni **X anni** (valore configurabile, es. 5 anni nel gioco). Il risultato cambia la composizione dei seggi.

### 3.3 Le elezioni
Sistema **misto** (scelta confermata):
- **Elezioni generali**: cambiano la composizione del parlamento e quindi la maggioranza di governo.
- **Nomina dei ministri**: il re sceglie tra i candidati proposti. Il parlamento vota la **fiducia** sul ministro. Un ministro sgradito alla maggioranza può essere bocciato.

---

## 4. Ministeri e ministri

### 4.1 Ministeri (11)
1. Economia
2. Esercito
3. Marina
4. Interni
5. Istruzione
6. Industria
7. Agricoltura
8. Sanità
9. Affari Esteri
10. Giustizia
11. Comunicazioni

### 4.2 Gestione del re
Il re gestisce direttamente:
- **Politica estera**: alleanze, trattati, dichiarazioni di guerra, ambasciate, embarghi, commercio internazionale, colonie.
- **Politica interna**: politiche sociali, tassazione, spesa pubblica, riforme costituzionali.

### 4.3 Profilo del ministro
Ogni candidato ha:

| Attributo | Descrizione |
|---|---|
| Competenza | Influisce sull'efficacia delle sue decisioni nel campo. |
| Ideologia | Posizione politica (es. liberale, conservatrice, socialista, tecnocratica). |
| Età | Influisce su durata nel ruolo e carriera. |
| Fedeltà | Verso il re. Bassa fedeltà = rischio di tradimento o intrighi. |
| Reputazione | Pubblica. Influenza il consenso dei cittadini quando il ministro è in carica. |
| Bravura (1-100) | Punteggio complessivo che cresce con l'esperienza e con i risultati. Determina la qualità dei candidati proposti. |

### 4.4 Bravura e sblocco di ministri migliori
La bravura complessiva (1-100) è calcolata da:
- **Punti prestigio** (guadagnati con successi politici);
- **Anni di governo** nel ruolo;
- **Crescita del PIL** nel suo campo;
- **Livello di istruzione** (se rilevante);
- **Situazione sociale** (indicatori del suo ministero);
- **Vittorie diplomatiche** (per Affari Esteri, e per tutti in caso di accordi conclusi).

Più la bravura sale, più i candidati proposti hanno competenza e reputazione alte.

### 4.5 Licenziamento
Puoi licenziare un ministro. Effetti:
- **Governo**: i ministri con ideologia diversa dalla sua sono più contenti; quelli con ideologia uguale si irritano.
- **Parlamento**: il licenziamento può essere contestato; se il parlamento ha una forte opposizione, la mossa costa consenso.
- **Popolazione**: il consenso varia in base alla reputazione del ministro licenziato.

### 4.6 Autonomia del ministro
Il ministro decide autonomamente nel suo campo (es. il ministro dell'Istruzione decide la politica scolastica quotidiana). Può chiederti **direttive** su questioni rilevanti. Puoi accettare o ignorare la sua richiesta. Se la ignori troppo spesso, la fedeltà cala.

### 4.7 Eventi legati ai ministri
- Scandali, dimissioni, tradimenti, intrighi, conflitti con altri ministri.
- Nessun evento medico o personale del re (scelta confermata).

---

## 5. Indicatori del paese

Dieci indicatori, **tutti con peso uguale** (decisione di design: 10% ciascuno), su scala 0–100:

1. **Consenso** – quanto la popolazione sostiene il governo.
2. **PIL** – crescita e livello assoluto (normalizzato).
3. **Debito** – più basso è, meglio è (scala invertita).
4. **Inflazione** – più bassa è, meglio è (scala invertita).
5. **Disoccupazione** – più bassa è, meglio è (scala invertita).
6. **Istruzione** – livello e accesso.
7. **Sanità** – copertura e qualità.
8. **Sicurezza** – criminalità, ordine pubblico, terrorismo.
9. **Popolazione** – crescita, invecchiamento, migrazione (scala normalizzata).
10. **Benessere** – indice composito (reddito medio, qualità della vita, disuguaglianza).

**Indice di stabilità generale** = media dei dieci indicatori. È il numero che il gioco usa per il bilancio decennale.

### Crisi, rivolte e colpi di stato
- Gli eventi avvengono quando **uno o più indicatori scendono sotto soglie critiche**. Non c'è una formula fissa: più un indicatore è basso, più aumenta la probabilità di eventi negativi.
- Gli eventi tipici:
  - **Crisi** (es. recessione, scandalo, scioperi);
  - **Rivolte** (proteste di massa, con costi economici e di sicurezza);
  - **Colpo di stato** (cambio di governo forzato da militari o gruppi d'opposizione);
  - **Perdita del potere** (il parlamento ottiene l'abdicazione o un referendum sulla monarchia).

---

## 6. Tempo e velocità

- **Pausa**: il giocatore può fermare il tempo in qualunque momento.
- **Velocità**:
  - 1x: 1 giorno di gioco ogni 4–5 secondi reali;
  - 2x: 1 giorno ogni 2–3 secondi reali;
  - 3x: 1 giorno ogni 1 secondo reale.
- **Scadenze delle decisioni**: le decisioni con effetti ritardati sono visibili nel pannello "Effetti in corso" con data prevista.
- **Bilancio decennale**: al termine di ogni decennio di gioco compare un riepilogo con grafici, eventi principali, variazioni degli indicatori e bravura dei ministri.

---

## 7. Fine partita

- **Partita infinita**: non esiste una vittoria o una fine automatica.
- **Sconfitta**: avviene con una **rivoluzione** o una **crisi gravissima** (indice di stabilità sotto soglia critica per un periodo prolungato, o perdita del potere). Al termine compare una schermata di sintesi e si può ricominciare.
- **Bilanci**: ogni decennio, più il bilancio finale in caso di sconfitta.

---

## 8. Relazioni internazionali

### 8.1 Punteggio di relazione
Ogni coppia di paesi ha un punteggio di relazione **0–100**:
- 0–20: ostilità aperta;
- 21–40: tensione;
- 41–60: neutralità;
- 61–80: amicizia;
- 81–100: alleanza molto solida.

I punteggi influenzano guerre, alleanze, accordi commerciali e la probabilità di sanzioni.

### 8.2 Trattati e accordi
- **Trattati pubblici**: commerciali, di pace, di difesa, culturali, scientifici.
- **Accordi segreti**: visibili solo parzialmente, con rischio di scoperta (scandali, fughe di notizie).
- **Tregue e armistizi**: fasi di congelamento di un conflitto con condizioni negoziabili.

### 8.3 Alleanze e organizzazioni
- **Alleanze**: bilaterali o multilaterali, senza limite di partecipanti. Settori: economico, militare, istruzione, ambientale, tecnologico, ecc.
- **Organizzazioni**: strutture permanenti (es. unione doganale, alleanza militare, consorzio educativo). Ciascuna ha **vantaggi** (benefici economici, sicurezza, prestigio) e **svantaggi** (costi di adesione, vincoli, possibile disaccordo tra membri).
- Le organizzazioni possono essere create dal giocatore o dai paesi computer.

### 8.4 Comportamento dei paesi computer
- Decidono in base a **ideologia**, **convenienza** e **relazioni**.
- Un paese più debole può allearsi con uno più forte per sicurezza o interesse economico.
- Ogni paese ha una **personalità/ideologia** che può cambiare nel tempo (es. dopo elezioni, crisi, cambi di governo).
- Logica decisionale **avanzata**: ogni paese valuta obiettivi (sicurezza, crescita, prestigio), minacce (vicini ostili, crisi) e opportunità (accordi vantaggiosi, instabilità altrui).

### 8.5 Difficoltà dei paesi computer
- Tre livelli per paese: **Facile**, **Medio**, **Difficile**.
- La difficoltà riguarda la **qualità delle decisioni** del paese computer, non solo il suo potere.
- La difficoltà può cambiare durante la partita in base alla leadership e alla stabilità.
- **La bravura del tuo paese dipende solo dalle tue scelte.** Il gioco non modifica artificialmente i tuoi numeri.

---

## 9. Guerra

- **Dichiarazione**: puoi sempre dichiarare guerra. Ha costi: calo di reputazione internazionale, rischio di sanzioni, alleanze che si spezzano, crisi interna possibile.
- **Risoluzione**: la guerra è **veloce** (ordine di pochi giorni o settimane di gioco per un conflitto medio), basata su:
  - forze armate (quantità e qualità);
  - logistica e risorse economiche;
  - morale e stabilità interna;
  - alleati e relazioni;
  - **le tue decisioni** (strategia, mobilitazione, intelligence, diplomazia da campo).
- **Scelte del giocatore**: durante la guerra puoi scegliere tra opzioni (es. attacco concentrato o difesa, mobilitazione totale o parziale, offerta di tregua). Le scelte modificano probabilità e costi, senza controllo tattico diretto.
- **Esito**: si basa su un calcolo con un **elemento di casualità limitato** (variazione ±10%).
- **Conclusione**: si conclude con un armistizio, un trattato di pace o una resa. Le condizioni sono negoziabili.

---

## 10. Eventi casuali e imprevisti

- Eventi **casuali** con frequenza bassa: non devono rovinare la partita ma devono creare sorprese.
- Tipi di eventi:
  - **Economici**: crisi finanziarie, scoperte tecnologiche, calamità naturali;
  - **Politici**: scandali, colpi di scena parlamentari, proteste;
  - **Internazionali**: incidenti diplomatici, cambi di governo altrui, attacchi informatici;
  - **Ministeriali**: intrighi, dimissioni, tradimenti.
- Ogni evento ha **probabilità** e **condizioni** (es. "più è basso il consenso, più è probabile una protesta").
- Le notizie vengono riportate in un **giornale** (pannello dedicato) che riassume gli eventi principali nel mondo.

---

## 11. Economia

- **Livello di complessità**: medio-alto.
- **Componenti**:
  - Bilancio statale (entrate da tasse, spesa pubblica, debito);
  - Commercio internazionale (esportazioni, importazioni, dazi, embarghi);
  - Risorse (energia, materie prime, cibo) con disponibilità e prezzi variabili;
  - Industria e agricoltura come settori produttivi.
- **Debito pubblico**: rilevante. Un debito troppo alto può portare alla bancarotta (crisi gravissima = sconfitta).

---

## 12. Interfaccia

- **Stile**: minimalista, a pannelli, tipografia leggibile, colori sobri.
- **Mappa**: cliccabile. Cliccando su un paese si apre il pannello di relazione e informazioni.
- **Pannelli principali**:
  - Dashboard (indicatori, stabilità, data, velocità);
  - Governo (ministri, candidati, parlamento);
  - Politica estera (relazioni, alleanze, organizzazioni, trattati);
  - Eventi e giornale;
  - Statistiche e grafici;
  - Bilanci decennali.
- **Tutorial**: guida passo passo che spiega le decisioni, gli indicatori, i ministri, le alleanze, il tempo e la sconfitta.
- **Lingua**: solo italiano.

---

## 13. Salvataggio

- **Salvataggio automatico** in tempo reale (ogni giorno di gioco, o ogni N secondi) nel browser (localStorage / IndexedDB).
- Un solo slot automatico. Possibilità di esportare/importare il salvataggio come file per backup (scelta tecnica di default, da confermare).

---

## 14. Architettura tecnica (proposta)

- **Linguaggio**: TypeScript (tipizzazione forte, adatto a una simulazione complessa).
- **Build**: Vite (sviluppo rapido e build statica).
- **Rendering mappa**: SVG con D3-geo (proiezione mondiale, poligoni per paese, interattività nativa).
- **UI**: HTML/CSS con componenti semplici (nessun framework pesante; eventualmente Preact per i pannelli).
- **Dati**: file JSON esterni per paesi, ministri, eventi, parametri di bilanciamento (modificabili senza toccare il codice).
- **Simulazione**: motore a turni giornalieri, con passo fisso di simulazione e rendering separato dal calcolo.
- **Salvataggio**: serializzazione JSON dello stato di gioco, con versione dello schema.
- **Test**: unit test sul motore di simulazione (Vitest).
- **Hosting**: statico (qualsiasi servizio di hosting statico).

### Moduli principali
1. `engine/` – motore di simulazione (tempo, indicatori, eventi, relazioni, guerra).
2. `ai/` – logica decisionale dei paesi computer.
3. `governo/` – ministri, parlamento, elezioni, sfiducia.
4. `estero/` – trattati, alleanze, organizzazioni, guerre.
5. `data/` – dati di partenza (paesi, ministri, eventi).
6. `ui/` – mappa e pannelli.
7. `save/` – salvataggio e caricamento.

---

## 15. Dati da raccogliere (fase successiva)

- Dati 2000 per ogni paese: PIL, popolazione, debito, inflazione, disoccupazione, istruzione, sanità, sicurezza, forma di governo.
- Lista dei paesi (circa 190–195), con confini e capitali.
- Partiti politici di riferimento per paese (versione semplificata e fittizia dove necessario).
- Eventi storici di riferimento per il periodo 2000–2026.

---

## 16. Domande aperte per le prossime fasi

1. Quanti partiti parlamentari per paese? (proposta: 4–6)
2. Quanti anni dura una legislatura? (proposta: 5)
3. Quanti paesi giocabili all'avvio? (proposta: 20–30, con tutti gli altri come computer)
4. Quanti giorni dura, in media, una guerra? (proposta: 2–6 settimane di gioco)
5. Il giornale è un pannello testuale o ha elementi grafici?

---

## 17. Roadmap

- **Fase 1 – Design** (questo documento) ✅
- **Fase 2 – Dati**: raccolta e formalizzazione dei dati del 2000.
- **Fase 3 – Motore**: tempo, indicatori, eventi, parametri di bilanciamento.
- **Fase 4 – Governo**: ministri, parlamento, elezioni.
- **Fase 5 – Estero**: relazioni, trattati, alleanze, organizzazioni, guerra.
- **Fase 6 – AI**: paesi computer.
- **Fase 7 – Interfaccia e mappa**.
- **Fase 8 – Tutorial, salvataggio, bilanci decennali**.
- **Fase 9 – Bilanciamento e test.**
