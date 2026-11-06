# Fondazioni del motore e persistenza — v1

> Documento dell’incremento precedente: il motore corrente usa stato v2 e produzione giornaliera. Vedere [DAILY_PRODUCTION.md](DAILY_PRODUCTION.md). I limiti sotto descrivono foundation-1; lo schema v1 è conservato come riferimento, non caricato dal motore corrente.

6 novembre 2026. Incremento tecnico dopo i contratti di scenario. Codice Python eseguibile senza server, non applicazione browser né campagna completa. TypeScript/Vite restano proposte per il prodotto browser; questa implementazione fornisce un riferimento verificabile e contratti JSON portabili, non una decisione di usare Python nel browser.

## Cosa esiste

- `engine/core.py`: stato iniziale, validazione, calendario, pausa, velocità, avanzamento esplicito e casualità deterministica.
- `data/schema/engine-state-v1.schema.json`: forma dello stato foundation-1. Include scenario e controllo iniziale; la validazione semantica richiama il contratto scenario.
- `engine/persistence.py`: salvataggio/caricamento JSON con versione, checksum e sostituzione atomica del file.
- `engine/demo.py`: diagnostica riproducibile, confronta esecuzione continua e ripresa da checkpoint temporaneo.
- `tests/test_engine.py`: regressioni sul motore e sulla persistenza.

## Stato e funzioni pure

`create_state(scenario, player_country_id, seed)` valida lo scenario, lo copia, inizializza soltanto il paese scelto come monarchia e parte in pausa. Il controllo conserva le forme di governo degli altri Stati. Lo stato contiene versione, scenario incorporato, controllo, calendario e generatore casuale. Non contiene ancora personaggio, parlamento, inviti o stato economico mutabile.

Le transizioni restituiscono copie e non modificano gli argomenti. Tutti gli ingressi pubblici sono validati. Il validatore rifiuta versioni sconosciute, controllo incoerente, date non compatibili con i giorni trascorsi, numeri non finiti e parametri numerici di tipo booleano o decimale dove sono richiesti interi.

Nella v1 il controllo deve coincidere con l'inizializzazione: non usare questo stato per una riforma o un cambio di trono. Quel modulo richiederà evoluzione esplicita di schema e validatore.

## Tempo deterministico

Il motore non legge orologio di sistema, fuso orario o data locale. Il chiamante fornisce millisecondi interi trascorsi a `advance_elapsed`.

Default tecnici scelti entro gli intervalli già previsti dal design:

| Velocità | Millisecondi reali per giorno | Unità di progresso per ms |
|---|---:|---:|
| 1x | 4500 | 10 |
| 2x | 2500 | 18 |
| 3x | 1000 | 45 |

Un giorno contiene 45000 unità intere. Questo evita errori in virgola mobile e conserva la frazione di giorno cambiando velocità. Elaborare 1000 + 2000 ms equivale a elaborare 3000 ms alla stessa velocità. Il residuo è incluso nel salvataggio.

In pausa il tempo reale fornito viene ignorato: nessun recupero offline o arretrato alla ripresa. `set_paused` e `set_speed` sono comandi espliciti. `step_days` è invece una funzione diagnostica senza tempo reale che avanza anche in pausa: non deve essere confusa con il normale percorso UI.

Il calendario usa date gregoriane ISO, anni 1–9999, inclusi gli anni bisestili. Un avanzamento oltre il calendario supportato fallisce senza mutare l'ingresso.

**Limite importante:** poiché non esistono ancora sottosistemi quotidiani, l'avanzamento di N giorni aggiorna il calendario in blocco. Non simula N giornate economiche o politiche. Prima di introdurre produzione/eventi occorre un dispatcher giornaliero ordinato e test di equivalenza fra avanzamento in blocco e passo singolo. Nessun evento fittizio viene creato per riempire i tick.

## Casualità versionata

Algoritmo `xorshift32-v1`, seed e stato interi da 1 a 4294967295, contatore estrazioni persistito. `draw_u32` restituisce nuovo stato e valore intero. Il tempo non consuma estrazioni implicitamente.

Vettore di riferimento dal seed 1: 270369, 67634689, 2647435461, 307599695, 2398689233. La sequenza è indipendente dal generatore globale Python ed è portabile in TypeScript con operazioni uint32 equivalenti. Non è crittografia e non è ancora una funzione per probabilità o campionamento senza bias; queste API richiederanno specifiche e test successivi.

## Salvataggi

Envelope: `save_version=1`, `checksum_algorithm=sha256`, `checksum`, `state`. Il checksum è calcolato sullo stato JSON canonico con chiavi ordinate, UTF-8, senza spazi superflui e senza NaN/Infinity.

- Prima di scrivere si valida lo stato.
- File temporaneo nella stessa directory, flush e fsync del file, poi `os.replace`.
- Un errore prima della sostituzione conserva il salvataggio precedente e ripulisce il temporaneo.
- Il caricamento rifiuta JSON malformato/chiavi duplicate, versioni sconosciute, checksum errati e stati semanticamente incoerenti anche con checksum ricalcolato.
- Lo scenario incorporato evita dipendenze da modifiche future ai file di origine durante la ripresa.

Il checksum rileva corruzione, **non autentica il file né impedisce modifiche intenzionali**. Il formato canonico implementato è quello di questa versione Python: interoperabilità numerica cross-language da verificare prima di adottarlo nel client browser.

La sostituzione è atomica sul filesystem supportato; non si promette durabilità assoluta in caso di interruzione elettrica (directory non sincronizzata). Nessun locking fra più processi. Non caricare file non fidati illimitati: quote/dimensioni massime non sono ancora implementate.

Non esistono ancora autosalvataggio browser, IndexedDB, selezione slot, migrazioni o import UI. Percorsi di salvataggio locali sono espliciti; la cartella destinazione deve già esistere. Le versioni future vengono rifiutate invece di tentare conversioni silenziose.

## Eseguire e verificare

```sh
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python -m engine.demo --days 3650 --seed 42
```

La demo usa la fixture sintetica e un checkpoint in una directory temporanea automaticamente rimossa. Non genera salvataggi o dati pesanti nella repository. Riporta data, residuo temporale, stato delle estrazioni e `resume_matches_continuous`.

La suite verifica pausa, velocità, cambio velocità, anni bisestili, avanzamento frazionato, overflow, purezza, sequenza casuale nota, salvataggio identico a parità di stato, ripresa equivalente, corruzione, versioni errate e fallimento della scrittura.

## Prossimo incremento

Introdurre il dispatcher giornaliero e il primo sottosistema di produzione su fixture: input consumati, output prodotti e vincoli di capacità/scorte, con contabilità tracciabile e test di non-creazione arbitraria delle risorse. Nessun prezzo, mercato globale o bilancio pubblico va dichiarato implementato soltanto perché esiste la produzione. In parallelo resta necessaria una proposta esplicita per popolare lo scenario mondiale.
