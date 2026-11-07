# Direttive produttive e anteprima — incremento 1

7 novembre 2026. Motore `directives-1`, payload stato v6, contratti scenario v2/v3 invariati. Nuovi moduli/API in `engine/directives.py`, pianificatore unificato in `engine/production.py`, pannello **Direttive**.

## Confine rispetto al gioco politico

Sono controlli diagnostici per il ciclo produttivo esistente, non leggi economiche né direttive ai ministri. Non esistono ancora proprietà delle imprese, autonomia ministeriale, revoca di decisioni politiche, costi di consenso o legittimità. Non si presume che un futuro sovrano possa gestire ogni impresa privata senza limiti.

Ogni impostazione ha effetto sulla prossima giornata completata. Un ordine non fa avanzare il tempo, non rilancia la produzione già risolta e non rimborsa consumi. Sospendere una miniera conserva la riserva non estratta, ma non restituisce il minerale e l'energia già usati. Riprendere non recupera automaticamente i lotti mancati.

## Contratto persistente

`directives[province_id]` contiene due spazi di ID separati:

- `manufacturing[recipe_id]` per ciascuna linea installata;
- `primary[source_id]` per ciascuna fonte naturale della provincia.

Ogni voce ha `enabled` booleano e `priority` intero da 1 (alta) a 5 (bassa). Default: tutte attive, priorità 2 per estrazione, 3 per manifattura. Questo riproduce il comportamento precedente senza modificare scenario o contatori.

Il validatore impone riferimenti esatti a province e linee, tipi stretti e intervalli; niente impostazioni per impianti inesistenti. Nei paesi non controllati le impostazioni diagnostiche restano ai default finché non esisterà un'AI capace di modificarle. Il sistema produttivo applica comunque gli stessi limiti fisici a tutti i paesi.

Il comando pubblico è puro:

```python
set_directive(state, province_id, kind, line_id, enabled, priority)
```

Sono modificabili soltanto linee di province sia sovrane sia controllate dal paese giocatore. Identificatori, permessi e parametri vengono validati prima di creare il nuovo stato. Errori non aggiornano l'ingresso. Applicare due volte la stessa impostazione è idempotente e non crea spese o eventi duplicati.

## Pianificatore unificato

Per ogni provincia, fonti primarie e linee manifatturiere competono per gli stessi input di apertura e la stessa capacità infrastrutturale.

Ordine: `priorità numerica crescente → estrazione prima della manifattura a parità → ID crescente`. Il tie-break è deterministico e indipendente dall'ordine degli array JSON. La precedenza fissa dell'estrazione viene quindi superata quando una linea manifatturiera riceve una priorità più alta.

Una linea sospesa produce zero lotti, non prenota input o capacità e imposta a zero il proprio consuntivo dell'ultima giornata. I contatori cumulativi restano intatti. Se una linea prioritaria non può produrre, non trattiene risorse inutilizzate: il resto del budget rimane disponibile alle altre.

Le priorità non moltiplicano capacità, scorte o riserve e non trasferiscono materiali da altre province. Le consegne avvengono prima delle prenotazioni; tutti gli output vengono accreditati alla fine e non sono utilizzabili da altre linee nella stessa giornata. La riconciliazione continua a usare contatori e capacità nominali storiche: un cambio di impostazione non rende illegali i lotti prodotti prima della modifica.

## Fixture del pannello

`data/scenarios/diagnostic-directives.json` è una nuova fixture sintetica con contratto scenario v3. Parte dalla fixture v3 e aggiunge una seconda lavorazione in Alba Nord, senza cambiare i file precedenti:

| Lavorazione | Input per lotto | Output per lotto | Capacità nominale |
|---|---|---|---|
| MILLING, macinazione | 1 t cereali + 0,10 MWh | 0,8 t farina | 5 lotti/giorno |
| SECOND_MILLING, macinazione intensiva | 1 t cereali + 0,15 MWh | 1 t farina | 5 lotti/giorno |

Entrambe usano lo stesso mulino, che ha **5 lotti/giorno totali**, non dieci. Ai default vince MILLING per ID: 4 t farina e 0,5 MWh consumati. Portando SECOND_MILLING a priorità 1 si ottengono 5 t farina consumando 0,75 MWh. È una scelta sintetica fra resa e consumo, non un prezzo o un bilanciamento economico storico.

La miniera finita di Alba Sud rimane separata, con riserva e input espliciti. Le impostazioni per ciascun impianto e i relativi scambi possono essere osservati senza implicare un sistema ministeriale già implementato.

## Anteprima pura

`preview_day(state)` calcola un passo su una copia mediante lo stesso motore usato per il gioco. Non modifica stato, tempo, scorte, riserve, ordini, RNG o salvataggi reali. Restituisce:

- data/base dei giorni trascorsi e data proiettata;
- lotti previsti per ciascuna linea manifatturiera e fonte;
- variazioni delle scorte per provincia/risorsa in micro-unità;
- nota sulle condizioni della proiezione.

Include gli arrivi già previsti e considera impostazioni, scorte e infrastrutture attuali. È una proiezione esatta **condizionata a nessun ulteriore comando**, non una promessa dopo nuove spedizioni o cambi di direttiva. Non simula domanda, eventi, prezzi o decisioni politiche ancora inesistenti.

L'endpoint `GET /api/preview` restituisce `{state, preview}` sotto lo stesso lock, così la base mostrata e il risultato sono coerenti anche se un'altra scheda usa la sessione. Non aggiorna il modello server; rinnova soltanto la normale attività della sessione come gli altri GET.

Al limite del calendario la proiezione fallisce senza avanzamenti parziali. Il calcolo non richiede di togliere la pausa: per leggere il risultato con calma è consigliato mantenerla.

## UI e API

Il pannello mostra, per ciascuna linea, provincia, tipo, formula input/output, attività, priorità, pulsante **Applica**, ultimo consuntivo e prossimo risultato proiettato. Le linee straniere, se configurate, sono in sola lettura. Le formule provengono dai dati, non sono replicate come logica produttiva nel browser.

Le bozze dei form non sono direttive del motore finché non si preme Applica. I tick non ricreano i form e le bozze di altre linee restano disponibili dopo un'applicazione. Reset/import/ripristino cancellano le bozze e mostrano le impostazioni del checkpoint. Le bozze non vengono salvate.

Il pulsante **Calcola prossima giornata** usa le direttive già applicate. Qualsiasi cambiamento dello stato invalida l'anteprima, che va ricalcolata; la selezione della provincia non la invalida. Con il tempo in esecuzione i tick possono quindi renderla rapidamente obsoleta. Le variazioni sono mostrate nell'unità fisica di ogni risorsa, senza sommare grandezze incompatibili.

Esempio comando:

```json
{"action":"directive","province_id":"ALBA_NORD","kind":"manufacturing","line_id":"SECOND_MILLING","enabled":true,"priority":1}
```

Endpoint POST `/api/command`, con le stesse verifiche di sessione, Origin, header e dimensione già documentate nel pannello. Il motore decide i risultati; il frontend non calcola la produzione.

## Salvataggi e compatibilità

Schema stato v6 e motore `directives-1`; envelope checkpoint ancora v1. Sono salvate impostazioni applicate, contatori, riserve, trasporti, progresso temporale e RNG. Vecchi payload v1–v5 rifiutati senza migrazione automatica; slot browser v6 separato e vecchi slot non cancellati.

Gli scenari v2/v3 rimangono avviabili, con controlli inizializzati esplicitamente. Il pannello e la demo usano la nuova fixture; le fixture v1/v2/v3 e i dataset storici sono preservati.

## Verifiche

- **187 test Python**: 19 nuovi test di direttive/anteprima e due nuovi test HTTP.
- Sospensione/ripresa di manifattura e miniera, nessuna restituzione di consumi passati, nessun recupero dei lotti saltati.
- Priorità con effetti reali e vincoli condivisi fra fonti e manifattura; tie-break stabile.
- Permessi, parametri booleani/interi stretti, ID esatti, impostazioni salvate alterate rifiutate.
- Idempotenza, purezza, contatori storici validi dopo il cambio di direttiva.
- Equivalenza fra passi singoli/multipli/tempo reale e save/resume con impostazioni modificate.
- Anteprima ripetibile, senza mutazioni, coerente col passo successivo, con consegne incluse e calendario limite gestito.
- Chromium locale: anteprima con export del checkpoint identico prima/dopo, priorità e risultato effettivo, miniera sospesa, ripristino delle scelte, desktop e mobile 390 px senza overflow/errori JS. Verifica browser non ancora automatizzata in CI.

```sh
.venv/bin/python tools/validate_scenario.py data/scenarios/diagnostic-directives.json
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python -m engine.demo --days 3650 --seed 42
.venv/bin/python -m web.server --port 8000
```

## Prossimo incremento consigliato

Primo mercato locale con contabilità monetaria conservativa: disponibilità di cassa esplicita, prezzi dello scenario, scambi senza duplicare denaro o merci. Separare questa base da bilancio pubblico, tassazione, banche centrali ed economia globale, che richiedono modelli ulteriori. Non dichiarare la fixture una campagna completa o introdurre regole istituzionali non ancora concordate.

## Aggiornamento: mercato locale

L’incremento successivo introduce il [mercato locale](LOCAL_MARKET.md), con fixture scenario v4 e checkpoint/slot v7. Le indicazioni v6 sopra descrivono il contratto precedente; non è prevista migrazione automatica. Direttive e anteprima mantengono la propria semantica.
