# Atlante del Potere

Simulatore geopolitico **in italiano**, tutto nel browser, senza servizi esterni, senza account, senza pubblicità.
Ispirato ai grandi simulatori geopolitici ma **non un clone**: mappa del mondo in SVG, 36 paesi giocabili,
164 paesi gestiti dall'IA offline, 36 settori economici, circa 130 aziende fittizie, elezioni, leggi,
diplomazia, guerre strategiche e un percorso da Capo di Stato o da Amministratore Delegato.

> Uso personale. Nessun dato lascia il tuo computer: la partita si salva solo nel `localStorage` del browser.

---

## Come si avvia

### Modo 1 — doppio clic (consigliato)

Apri **`gioco-offline.html`** con un browser qualsiasi (Chrome, Edge, Firefox, Safari, Brave).
È un unico file da ~400 KB, con tutto dentro (CSS, motore, mappa, dati): funziona anche senza connessione.

### Modo 2 — server locale (per sviluppo)

```bash
node server.js            # apre http://localhost:8080
# oppure
python3 -m http.server 8080
```

Non servono né `npm install` né dipendenze: il gioco è composto da soli file statici.

### Modo 3 — test automatici

```bash
node tests/run.js         # 43 controlli: avvio, 20 anni di simulazione, azioni, eventi, elezioni, prestazioni
node tests/ai_test.js     # 12 controlli sull'IA dei paesi, diplomazia, opposizione, stabilità
node tests/ext_test.js    # 39 controlli su organizzazioni, trattati, sanzioni, guerre tattiche
npm test                  # esegue tutti e tre i file di test
```

---

## Come si gioca

1. **Scegli il ruolo**
   - **Capo di Stato**: governi uno dei 36 paesi giocabili. Tasse, spese, leggi, diplomazia, difesa.
   - **Amministratore Delegato**: parti alla guida di un'azienda fittizia e la fai crescere.
2. **Scegli la difficoltà** (Facile / Normale / Difficile) — modificabile in qualsiasi momento dalla barra in alto.
3. **Premi ▶** e il tempo scorre. Scorciatoie: `Spazio` pausa/riprendi, `1`-`4` velocità, `0` o `P` pausa, `M` oppure il pulsante **+1 mese**.
4. **Mappa**: trascina per spostarti, rotella per lo zoom, clicca un paese per i dettagli e le azioni.
   Il menu sopra la mappa cambia la colorazione: amicizia, economia, stabilità, popolarità, libertà...
5. **Non c'è un finale**: puoi restare al potere, far crescere il paese, arricchirti, perdere le elezioni e
   riprovarci, essere deposto da un colpo di Stato, comprare aziende e candidarti alla guida del paese.

### Capo di Stato — schede

| Scheda | Cosa contiene |
|---|---|
| Panoramica | KPI del paese, variazioni dell'ultimo mese, governo, partiti, elezioni in arrivo, eventi |
| Economia | Settori, crescita potenziale, inflazione, disoccupazione, debito, bilancio, grafici storici |
| Tasse e bilancio | 8 tasse con effetto immediato su gettito e popolarità; 9 voci di spesa |
| Società | Istruzione, sanità, welfare, libertà, disuguaglianza, povertà, ambiente, energia |
| Leggi | 17 riforme con voto del parlamento e costo politico |
| Esteri | Relazioni con tutti i paesi, organizzazioni internazionali, accordi |
| Diplomazia | Trattati (alleanza, patto commerciale, ricerca, energia, missione di pace), aiuti economici, pressioni, sanzioni mirate, mediazioni |
| Organizzazioni | ONU, UE, NATO, BRICS, OPEC+, ASEAN, Mercosur, Unione Eurasiatica, Patto Pacifico: adesione, uscita, voti pesati, sanzioni collettive, fondazione di nuove organizzazioni, cronologia |
| Difesa tattica | 4 fronti (Nord, Centro, Sud, Marittimo), 5 tipi di unità, spostamenti, rinforzi, logistica, morale, occupazione, log di battaglia |
| Turismo | Attrattiva, arrivi, ricavi |
| Patrimonio | Contanti, beni di lusso, investimenti, fondazione |
| Classifiche | Graduatorie mondiali: PIL, crescita, sviluppo, debito, patrimonio del giocatore |

### Amministratore Delegato — schede

| Scheda | Cosa contiene |
|---|---|
| Panoramica | Andamento dell'azienda, notizie, eventi |
| Azienda | Fatturato, costi, profitto, cassa, debito, liquidità; azioni: prezzi, ricerca, marketing, espansione, tagli, prestiti, dividendi, fondazione |
| Mercato | Acquisto e vendita di titoli, obbligazioni, aziende concorrenti |
| Carriera | Candidatura alla guida del paese, obiettivi |
| Patrimonio | Beni di lusso, investimenti, fondazione |
| Paesi | Dati dei paesi del mondo |
| Classifiche | Graduatorie mondiali |

Se perdi le elezioni o vieni deposto **non è un game over**: diventi opposizione o privato cittadino.
Da lì puoi comprare un'azienda oppure candidarti di nuovo; l'IA ti mostra il tuo consenso di opposizione.

---

## Regole del modello (semplificate e spiegabili)

- **Unità**: PIL in **miliardi di dollari**, popolazione in milioni, crescita/inflazione/disoccupazione in %,
  patrimonio personale in **milioni di dollari**.
- **Crescita**: crescita potenziale = base + convergenza dei paesi poveri + investimenti (infrastrutture, ricerca,
  istruzione) − effetto tasse + stabilità/libertà − debito alto − guerra − importazioni energetiche. Poi smoothing mensile.
- **Inflazione**: dipende da domanda, costo dell'energia (petrolio e gas), aspettative e guerra.
- **Disoccupazione**: segue il ciclo economico con inerzia; scende con crescita e investimenti.
- **Debito**: cresce con il disavanzo annuo (entrate − spese), scende con avanzi; tassi d'interesse legati a debito,
  inflazione, rating di sviluppo e guerra.
- **Popolarità**: inflazione, disoccupazione, spesa sociale, guerra, scandali.
- **Stabilità**: popolarità, disoccupazione, libertà, ordine pubblico, guerra.
- **Elezioni**: ogni mandato (4-5 anni secondo il paese) i partiti si sfidano con percentuali rumorose; se il partito
  del governo cambia, il giocatore passa all'opposizione. Soglia di sbarramento al 4%.
- **Colpo di Stato**: possibile se la stabilità crolla sotto 14, con probabilità crescente col malcontento.
- **Organizzazioni internazionali**: 9 organizzazioni con tipo (militare, economica, politica, energetica, commerciale),
  regole proprie (UE: crescita +0,55 pt, mercato unico; NATO: difesa +25%, deterrenza +30%, prontezza +6; BRICS: crescita +0,3,
  commercio; OPEC+: prezzi petroliferi; ASEAN/Mercosur/Patto Pacifico: commercio e crescita), voti pesati per PIL o uguali,
  condizioni d'ingresso (relazioni medie con i membri, costo in PIL), blocchi rivali (NATO ↔ UEE, BRICS ↔ Patto Pacifico),
  sospensioni, espulsioni, sanzioni collettive approvate a maggioranza, cronologia eventi.
- **Trattati**: alleanza militare, patto commerciale, accordo di ricerca, accordo energetico, missione di pace.
  Durata 7-10 anni, costo in PIL, soglia di relazioni per proporli, effetti mensili su crescita e relazioni.
- **Sanzioni e pressioni**: sanzioni mirate (diplomatiche, economiche, tecnologiche) con durata 2 anni;
  pressioni economiche su paesi più deboli; mediazioni per chiudere guerre tra terzi; missioni congiunte con alleati.
- **Guerra tattica**: 4 fronti (Nord, Centro, Sud, Marittimo), 5 tipi di unità (fanteria, corazzati, artiglieria, aviazione,
  marina), risoluzione giornaliera con tecnologia, prontezza, logistica, morale, occupazione, bonus difensivo e alleanze;
  vittoria oltre +58 di media sui fronti o 72% di occupazione, durata minima 45 giorni, massimo 4 anni, riparazioni al vincitore.
- **Guerra (livello strategico)**: punteggio di guerra da forze, prontezza, tecnologia, nucleare e spese militari;
  usato per i conflitti tra paesi IA e come fallback; fine per vittoria, sconfitta, stanchezza (3 anni).
- **Aziende**: fatturato = quota del settore × quota di mercato × prezzo; competitività da prezzo, tecnologia, brand,
  R&S, marketing; quote ricalcolate per gruppo paese|settore e normalizzate; bancarotta dopo 4 mesi di cassa
  negativa con debito alto. Il valore del patrimonio cresce con dividendi, stipendio, titoli e beni.
- **Eventi**: 14 eventi interattivi con scelte (scioperi, siccità, inflazione, offerte di acquisto, crisi di prodotto, catastrofi, banche, ONU) più notizie e decisioni minori generate dal motore; frequenza regolata dalla difficoltà.
- **IA offline**: i paesi gestiscono bilancio, diplomazia (accordi, tensioni, paci), le aziende concorrenti investono
  e falliscono, l'opposizione guadagna consenso. Tutto deterministico con RNG con seme: nessuna chiamata di rete.

### Paesi giocabili (36)

Italia, Francia, Germania, Spagna, Regno Unito, Polonia, Paesi Bassi, Svezia, Svizzera, Ucraina, Russia, Turchia,
Stati Uniti, Canada, Messico, Brasile, Argentina, Cile, Colombia, Cina, Giappone, India, Corea del Sud, Indonesia,
Australia, Arabia Saudita, Iran, Israele, Pakistan, Vietnam, Singapore, Egitto, Sudafrica, Nigeria, Etiopia, Marocco.
Gli altri 164 paesi del mondo sono presenti sulla mappa e gestiti dall'IA.

I leader, i partiti e le aziende sono **fittizi**; i paesi e i dati di partenza sono quelli reali (con arrotondamenti e
semplificazioni).

---

## Salvataggio

- **Autosave** nel `localStorage` del browser (chiave `atlante_potere_save_v1`) a ogni pausa, mese avanzato o `beforeunload`.
- Dalla schermata iniziale o dal menu: **Continua**, **Esporta JSON**, **Importa JSON**.
- Nessun dato viene inviato a nessun server.

---

## Struttura del progetto

```
index.html             pagina del gioco (file statici)
gioco-offline.html     versione tutto-in-uno, apribile con doppio clic
css/style.css          tema scuro "control room"
data/geo.js            mappa del mondo in SVG (177 poligoni + 29 micro-stati)
data/countries.js      36 paesi giocabili + 164 paesi IA + 36 settori
js/util.js             utilità: RNG con seme, formattazione italiana, date
js/data.js             configurazione: tasse, spese, leggi, partiti, organizzazioni, difficoltà, nomi
js/engine.js           motore: economia, politica, elezioni, guerre, aziende, giocatore
js/events.js           eventi e scelte (paesi, aziende, mondo)
js/actions.js          azioni del giocatore (tasse, spese, leggi, diplomazia, CEO, patrimonio, ordini tattici)
js/orgs.js             organizzazioni internazionali dinamiche (adesioni, voti, sanzioni, effetti, IA)
js/diplomacy.js        trattati, aiuti, pressioni, mediazioni, sanzioni mirate, missioni congiunte
js/war.js              conflitti tattici: 4 fronti, unità, logistica, morale, occupazione, log
js/ai.js               IA offline: paesi, diplomazia, aziende concorrenti, opposizione, organizzazioni
js/ui.js               interfaccia: schermata iniziale, mappa, schede, notiziario, salvataggi
js/ui2.js              schede estese: Diplomazia, Organizzazioni, Difesa tattica
tools/gen_countries.js generatore deterministico di data/countries.js
tools/build_offline.js crea gioco-offline.html
tools/serve.py         server statico alternativo (Python)
server.js              server statico minimale (Node, zero dipendenze)
tests/run.js           test end-to-end del motore (43 controlli)
tests/ai_test.js       test dell'IA e della stabilità (12 controlli)
tests/ext_test.js      test di organizzazioni, trattati, sanzioni e guerre tattiche (39 controlli)
```

### Rigenerare i file

```bash
node tools/gen_countries.js     # riscrive data/countries.js (stessi dati, deterministico)
node tools/build_offline.js     # ricrea gioco-offline.html
node tests/run.js && node tests/ai_test.js && node tests/ext_test.js
```

---

## Limiti noti e scelte

- La mappa è stilizzata a bassa risoluzione (poligoni semplificati) per restare leggera.
- Singapore, Malta e altri micro-stati sono rappresentati da punti.
- Non ci sono battaglie tattiche urbane, spionaggio avanzato o mercato azionario in tempo reale: il focus è
  strategico e leggibile, non una simulazione finanziaria.
- Nessuna connessione a Internet è necessaria in nessun momento.
