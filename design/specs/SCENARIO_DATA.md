# Contratti dati dello scenario — v1

> Documento dell’incremento iniziale. Il validatore supporta ora anche scenario v2 con rete logistica esplicita; il motore corrente richiede v2. Vedere [CONFIGURABLE_LOGISTICS.md](CONFIGURABLE_LOGISTICS.md). Fixture e schema v1 sono conservati invariati.

6 novembre 2026. Implementazione tecnica iniziale di GDD v0.3; non scenario mondiale completato né salvataggio di campagna.

## Artefatti eseguibili

- `data/schema/scenario-v1.schema.json`: JSON Schema Draft 2020-12, campi espliciti, nessuna proprietà sconosciuta.
- `tools/validate_scenario.py`: validazione strutturale più integrità referenziale e vincoli fra entità; CLI con exit code 0/1.
- `data/scenarios/synthetic-v1.json`: due paesi e tre province inventati, due monete/banche centrali, tre risorse e una filiera di macinazione. Tutti i valori sono sintetici. **Non è una riduzione dell'obiettivo globale**: è una fixture per provare contratti e regressioni prima di popolare lo scenario mondiale.
- `initialize_country_control`: funzione minima per verificare la regola del paese giocatore; non crea ancora personaggi, parlamento, economia, inviti o un salvataggio completo.
- `tools/audit_legacy_data.py`: report JSON di sola lettura sui dati precedenti, senza conversione automatica.

## Modello e unità

| Entità | Responsabilità |
|---|---|
| Stato | ID stabile, nome, selezionabilità, governo di riferimento, valuta e capitale |
| Provincia | Sovranità distinta dal controllo, popolazione intera, adiacenze, scorte, infrastrutture e capacità produttiva |
| Valuta | ID, banca centrale emittente e cifre dell'unità minore; nessun cambio inventato |
| Banca centrale | Paesi aderenti e descrizione del mandato; non implementa ancora tassi o inflazione |
| Risorsa | Nome, categoria e unità fisica esplicita |
| Ricetta | Quantità di input/output per lotto e tipi di infrastrutture necessari |
| Infrastruttura | Tipo e unità della capacità; la provincia ne specifica la quantità |
| Fonte/provenienza | Identificativo della fonte, riferimento, qualità e nota |

Ogni tipo ha uno spazio di ID indipendente. Gli ID non cambiano con il nome visualizzato. I campi sono in inglese per i contratti, mentre nomi e messaggi destinati al giocatore restano in italiano.

Le scorte positive sono espresse nell'unità della risorsa; una scorta nulla si omette. Le capacità possono essere zero (impianto inattivo). Le ricette descrivono quantità per lotto, la provincia specifica lotti/giorno. Non confondere capacità con produzione effettiva. Il validatore non esegue la produzione e non verifica ancora capacità condivise, domanda, trasporto o disponibilità futura degli input.

Le ricette v1 trattano trasformazioni con almeno un input e un output. Estrazione primaria, raccolti, lavoro e risorse naturali richiederanno contratti dedicati: non creare ricette senza input fingendo che la produzione sia gratuita. L'esempio contiene scorte iniziali, non un ciclo economico autosufficiente.

## Vincoli già verificati

- Versione riconosciuta, data valida, tipi e quantità lecite, numeri finiti; chiavi JSON duplicate rifiutate dal loader.
- ID unici in ogni collezione e riferimenti esistenti, inclusa la provenienza.
- Capitale appartenente territorialmente allo Stato; controllo militare distinto e potenzialmente straniero.
- Adiacenze senza auto-collegamenti e reciproche. Nella v1 sono adiacenze astratte, non rotte navali o geometrie.
- Uno Stato usa una valuta la cui banca centrale lo include; membri di una banca usano una valuta emessa dalla stessa banca. Sono supportate unioni monetarie senza presumere la composizione dell'euro.
- Niente voci duplicate per risorsa nelle scorte/ricette, infrastruttura in provincia o ricetta produttiva.
- Produzione positiva soltanto con i tipi di infrastruttura necessari presenti e attivi.
- Almeno uno Stato selezionabile.
- Uno scenario dichiarato storico non può contenere entità marcate sintetiche. Questo controllo non certifica l'accuratezza dei dati dichiarati osservati o stimati.

## Provenienza e convenzioni non approvate

Ogni entità ha `source_ids`, qualità `observed`, `estimated` o `synthetic`, e nota obbligatoria. La v1 usa qualità a livello di entità: se mescola valori osservati e stimati, indicare `estimated` e dettagliare nella nota i campi e le fonti. Non presentare l'intera entità come osservata. Una granularità campo-per-campo è un'estensione successiva, necessaria prima di grandi importazioni miste.

Il documento contiene data di riferimento, tipo di scenario e convenzione geografica esplicita. Non si presume che gli attuali 193 paesi siano una ricostruzione storica del 2000. Numero delle province, confini, elenco degli Stati e risorse economiche definitive restano scelte aperte del design. La fixture non le decide implicitamente.

Il campo `reference_government` è il governo dello scenario, mai la conversione del giocatore. L'inizializzazione valida lo scenario, ne conserva i dati, copia i governi e modifica soltanto il paese selezionato in `parliamentary_monarchy`, con un solo controller giocatore. Questa funzione non viene usata per cambi di trono: quelli richiedono una transazione di campagna differente.

## Audit del dataset precedente

Eseguire `python3 tools/audit_legacy_data.py`. Il report distingue campi mancanti, stime e revisioni geografiche richieste. Non trasforma il vecchio JSON nel nuovo formato e non inventa province/banche/governi per ottenere un falso esito positivo.

Al momento: 193 paesi, 20 selezionabili proposti, 173 governi di riferimento mancanti, PIL totale assente per due paesi. Mancano tutti i domini provinciali, monetari e produttivi richiesti. Il dataset precedente rimane inalterato.

## Esecuzione e verifiche

Dalla radice della repository:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python tools/validate_scenario.py data/scenarios/synthetic-v1.json
.venv/bin/python -m unittest discover -s tests -v
python3 tools/audit_legacy_data.py
```

Dipendenze del validatore installate da PyPI; nessuna richiesta di rete durante validazione, audit o test. Lo schema non usa riferimenti remoti. Il report audit può essere rediretto in un file esterno se necessario; non è un dataset da versionare a ogni esecuzione.

## Prossimo incremento

Definire e implementare le fondazioni del motore: stato versionato, tempo deterministico, casualità riproducibile e salvataggio/ricaricamento, usando la fixture dichiaratamente sintetica. In parallelo preparare una proposta esplicita per convenzione geografica, catalogo economico e modello monetario prima di popolare lo scenario mondiale. Non dichiarare la fixture una prima campagna globale giocabile.

### Aggiornamento successivo

Le fondazioni deterministiche e la persistenza locale sono ora implementate; vedere [ENGINE_FOUNDATION.md](ENGINE_FOUNDATION.md). Lo scenario mondiale non è ancora popolato e le convenzioni economico-geografiche rimangono aperte.

### Approvvigionamento primario successivo

Scenario v3 con giacimenti finiti e stato v5: [PRIMARY_SUPPLY.md](PRIMARY_SUPPLY.md). Il validatore supporta v1/v2/v3; il motore supporta v2 e v3. La fixture corrente è v3, le precedenti sono conservate.
