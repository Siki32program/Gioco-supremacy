# Dati preparatori – Fase 2 (anno 2000)

> Questo dataset è precedente al GDD v0.3 e non è ancora uno scenario completo per il motore. Il contratto corrente è in `schema/scenario-v21.schema.json`; `scenarios/diagnostic-commitments.json` è la fixture tecnica corrente, completamente inventata. La versione v1 è conservata per validazione e riferimenti storici. Vedere `design/specs/SCENARIO_DATA.md` per validazione e audit.

## File
- `raw/worldbank_1998_2002.json` – dati grezzi scaricati dalla Banca Mondiale (audit).
- `countries_2000.json` – tutti i 217 territori della Banca Mondiale, normalizzati.
- `game/paesi_2000.json` – **193 stati sovrani**, dati preparatori, non ancora compatibili con il nuovo contratto scenario.

## Come rigenerare
    python3 tools/build_data.py        # scarica i dati grezzi
    python3 tools/build_game_data.py   # produce i dati di gioco

## Struttura di un paese (game/paesi_2000.json)
- `dati_grezzi_2000`: valori reali (o stimati, vedi `campi_stimati`).
- `indicatori_gioco`: i 10 indicatori di gioco su scala 0–100.
- `indice_stabilita`: media dei 10 indicatori.
- `difficolta_proposta`: Facile / Medio / Difficile, per tercili dell'indice.
- `giocabile_inizio`: true per i 20 paesi giocabili.
- `forma_governo_reale_2000`: solo per i 20 giocabili (classificazione manuale).

## Limiti noti
1. **Valori mancanti**: stimati con la mediana regionale. I campi stimati sono elencati in `campi_stimati`.
2. **Taiwan e Città del Vaticano** non sono nel dataset della Banca Mondiale: da aggiungere a mano.
3. **Forma di governo reale** è classificata a mano solo per i 20 giocabili. Per gli altri 173 paesi resta `null` (da completare).
4. **Indicatori non disponibili** nella Banca Mondiale: l'indicatore "sicurezza" usa gli omicidi per 100.000 abitanti, con copertura incompleta.
5. **Partiti parlamentari** (5 per paese) non sono ancora definiti: saranno nella Fase 4.
6. Le formule di normalizzazione sono **proposte di bilanciamento**, da tarare in fase di test.

## Scenario sintetico e rete logistica corrente

`scenarios/synthetic-v2.json` usa `schema/scenario-v2.schema.json`, aggiunge le tratte con modalità, risorse ammesse, capacità e durata. Era la fixture di motore/demo/pannello in quell’incremento, non un dataset storico globale. La versione v1 resta invariata per compatibilità del validatore. Specifiche: [rete logistica](../design/specs/CONFIGURABLE_LOGISTICS.md).

## Giacimenti finiti — fixture v3

`scenarios/synthetic-v3.json` aggiunge il minerale di ferro, un giacimento e un impianto estrattivo con energia iniziale esplicita. Il contratto `schema/scenario-v3.schema.json` richiede `primary_sources`; non esistono riserve implicite o rinnovabili. Le fixture v1/v2 restano inalterate. Specifiche: [approvvigionamento primario](../design/specs/PRIMARY_SUPPLY.md).

## Fixture direttive (contratto scenario v3 invariato)

`scenarios/diagnostic-directives.json` estende la fixture v3 in un nuovo file con una seconda macinazione concorrente per il mulino di Alba Nord. Era la fixture di pannello/demo in quell’incremento; tutte le versioni precedenti sono conservate. L'attività/priorità è nello stato di partita, non modifica i dati dello scenario. Vedere [direttive produttive](../design/specs/PRODUCTION_DIRECTIVES.md).

## Primo mercato locale (contratto precedente)

`scenarios/diagnostic-market.json` usa il nuovo `schema/scenario-v4.schema.json`: fondi paese e controparti provinciali espliciti, inventari in micro-unità e prezzi nella minima unità monetaria. Il checkpoint di questo incremento è `schema/engine-state-v7.schema.json`. Fixture e schemi precedenti restano invariati. [Specifiche](../design/specs/LOCAL_MARKET.md).

## Curve locali di prezzo (contratto precedente)

`scenarios/diagnostic-market-curves.json` usa `schema/scenario-v5.schema.json`: prezzi marginali a tre fasce dipendenti dall’inventario, soglie di scarsità/eccedenza esplicite. Lo stato di questo incremento è `schema/engine-state-v8.schema.json`; payload e slot precedenti non migrati automaticamente. Tutti gli schemi e le fixture precedenti restano invariati. Il motore accetta scenari v2–v5. [Specifiche, contabilità integrata ed esempi](../design/specs/LOCAL_PRICE_CURVES.md).

## Soggetti economici (contratto precedente)

`scenarios/diagnostic-actors.json` e `schema/scenario-v6.schema.json` aggiungono famiglie e imprese aggregate con conti, inventari e fabbisogni espliciti. Stato di questo incremento `schema/engine-state-v9.schema.json`, senza migrazione automatica dei payload precedenti. Gli scenari v2–v5 restano utilizzabili, senza soggetti impliciti. [Contratto dei soggetti](../design/specs/ECONOMIC_ACTORS.md).

## Produzione delle imprese (contratto precedente)

`scenarios/diagnostic-enterprise-production.json` usa `schema/scenario-v7.schema.json`: assegnazioni esplicite delle linee manifatturiere a imprese locali e destinatari dei costi operativi. Stato di questo incremento `schema/engine-state-v10.schema.json`, senza migrazione automatica dei payload precedenti; scenari v2–v7 supportati. Fixture precedenti intatte. [Contratto e conservazione](../design/specs/ENTERPRISE_PRODUCTION.md).

## Lavoro e salari (contratto precedente)

`scenarios/diagnostic-employment.json` usa `schema/scenario-v8.schema.json`: contratti salariali per linee manifatturiere già assegnate e capacità giornaliera delle famiglie. Stato di questo incremento `schema/engine-state-v11.schema.json`; payload precedenti non migrati automaticamente. Gli scenari v2–v7 non ricevono contratti impliciti e restano utilizzabili. Fixture e schemi precedenti intatti. [Contratto del lavoro finanziato](../design/specs/FUNDED_EMPLOYMENT.md).

## Acquisti essenziali (contratto precedente)

`scenarios/diagnostic-household-purchases.json` usa `schema/scenario-v9.schema.json`: budget giornalieri e panieri ordinati di famiglie, lotti e prezzi marginali massimi espliciti. Stato di questo incremento `schema/engine-state-v12.schema.json`; payload precedenti non migrati automaticamente. Scenari v2–v8 supportati senza piani impliciti; dotazioni iniziali e contratti precedenti preservati. [Specifiche degli acquisti essenziali](../design/specs/HOUSEHOLD_PURCHASES.md).

## Scambi autonomi delle imprese (contratto precedente)

`scenarios/diagnostic-enterprise-trading.json`, `schema/scenario-v10.schema.json` e `schema/engine-state-v13.schema.json`: piani immutabili di approvvigionamento/vendita con budget, riserve, obiettivi, lotti e prezzi. Default del precedente incremento; scenari v2–v9 supportati senza piani impliciti, nessuna migrazione dei vecchi checkpoint. Le dotazioni e i contratti della fixture precedente sono preservati. [Contratto](../design/specs/ENTERPRISE_TRADING.md).

## Fiscalità e tesoreria (contratto precedente)

`scenarios/diagnostic-fiscal-treasury.json`, `schema/scenario-v11.schema.json` e `schema/engine-state-v14.schema.json`: aliquote per paese sui salari e sugli incassi lordi, trattenute conservative e tesorerie separate inizialmente vuote. Default del precedente incremento; scenari v2–v10 senza imposte implicite. Stesse dotazioni/contratti/piani della fixture v10, nessuna migrazione automatica dei checkpoint. [Contratto](../design/specs/FISCAL_TREASURY.md).

## Budget e forniture pubbliche (contratto precedente)

`scenarios/diagnostic-ministerial-procurement.json`, `schema/scenario-v12.schema.json` e `schema/engine-state-v15.schema.json`: tetti ministeriali, contratti locali e riserve pubbliche, finanziati dalla tesoreria e riconciliati con le consegne private. Default del precedente incremento; vecchi scenari v2–v11 senza ministeri impliciti, JSON precedenti intatti. Stesse dotazioni/aliquote/contratti/piani privati della fixture v11. Nessuna migrazione automatica. [Contratto](../design/specs/MINISTERIAL_PROCUREMENT.md).

## Distribuzione delle riserve (contratto precedente)

`scenarios/diagnostic-public-distribution.json`, `schema/scenario-v13.schema.json` e `schema/engine-state-v16.schema.json`: aiuti locali in natura, riserve minime e costi espliciti, con prestatori tassati e ledger riconciliati. Default del precedente incremento, scenari v2–v12 senza piani impliciti; nessuna migrazione dei checkpoint. Dotazioni/aliquote/contratti precedenti intatti: la fixture aggiunge solo la politica di distribuzione. [Contratto](../design/specs/PUBLIC_DISTRIBUTION.md).

## Trasporto delle riserve (incremento corrente)

`scenarios/diagnostic-public-freight.json`, `schema/scenario-v14.schema.json` e `schema/engine-state-v17.schema.json`: viaggi fra depositi domestici con tempi, capacità condivise e prestatori finanziati. Nuovo default demo/pannello, scenari v2–v13 senza spedizioni implicite. Si aggiungono solo un deposito vuoto e un piano: dotazioni, tratte, capacità e contratti precedenti intatti. Nessuna migrazione dei checkpoint. [Contratto](../design/specs/PUBLIC_FREIGHT.md).

## Controlli operativi (incremento corrente)

Lo scenario resta v14 e la fixture `diagnostic-public-freight.json` resta invariata. `schema/engine-state-v18.schema.json` aggiunge controlli applicati per attività, priorità e tetti operativi, inizializzati ai valori precedenti. Nessun dato di scenario nuovo, nessuna dotazione o massimale aumentato; scenari v2–v14 supportati. Payload precedenti non migrati. [Contratto](../design/specs/PUBLIC_CONTROLS.md).

## Decisioni autonome dei ministri (corrente)

Scenario v15 e stato v19: nuova fixture derivata dalla v14 senza alterare dotazioni, contratti, aliquote, massimali o infrastrutture. Aggiunge soltanto identità del laboratorio e configurazione esplicita dei portafogli/profili, calendario, capitale iniziale e costo di annullamento. Scenario v2–v14 ancora supportato con politica vuota. I JSON precedenti restano intatti. I valori politici sono sintetici e non dati storici o una formula di punteggio personale. [Contratto](../design/specs/MINISTERIAL_DECISIONS.md).

## Nomine sovrane e composizione (corrente)

Scenario v16 e stato v20: la nuova fixture aggiunge persone e titolari iniziali dei portafogli alla v15. Cambiano solo identità/etichette del laboratorio e catalogo degli incarichi: nessuna dotazione, bonus personale, aliquota, contratto, soglia, profilo, cadenza o massimale economico nuovo. Vecchi JSON intatti; scenari v2–v15 inizializzano un cabinet vuoto senza inventare roster. [Contratto](../design/specs/CABINET_APPOINTMENTS.md).

## Programmi economici dei candidati (corrente)

Scenario v17 e stato v21: catalogo di programmi completi per ogni candidato/portafoglio domestico, con soglie e profili entro i tetti originali. La nuova fixture conserva tutte le dotazioni e le regole fisiche/finanziarie della v16; gli incarichi iniziali seguono programmi di continuità. Nessun bonus personale o modifica dei vecchi JSON. Programmi e testi sono sintetici, non valutazioni storiche o bilanciamento definitivo. Scenari precedenti senza programmi personali mantengono i profili condivisi. [Contratto](../design/specs/CANDIDATE_PROGRAMS.md).

## Primo incarico del premier (corrente)

Scenario v18 e stato v22: nuova fixture derivata dalla v17 aggiungendo soltanto identità del laboratorio e incarichi iniziali espliciti (`premiership`), con Alba da assegnare e Bruma titolare di riferimento. Nessun cambiamento di programmi, portafogli, dotazioni, contratti, imposte, massimali, calendario o risorse politiche. Vecchi JSON intatti; gli scenari precedenti inizializzano il nuovo stato vuoto, senza inventare incarichi. [Contratto](../design/specs/PRIME_MINISTER.md).

## Revoca e sostituzione del premier (incremento v23)

Scenario v18 e fixture `diagnostic-prime-minister.json` invariati. Stato v23 aggiunge registro e contatore del ciclo sovrano: revoca gratuita e nuova nomina/sostituzione come confermato dall’utente, sfiducia rinviata al Parlamento. Non cambia alcun dato o parametro politico/economico di scenario. Tutti i JSON precedenti sono intatti. [Contratto](../design/specs/PREMIER_CYCLE.md).

## Rappresentanza parlamentare (incremento v24)

`schema/scenario-v19.schema.json` e `scenarios/diagnostic-parliament.json` estendono v18 con `parliaments`: camere per paese, titolo, totale e partiti con nome/seggi iniziali espliciti. Nella fixture solo Alba: 100 seggi45/35/20. Il numero dei partiti è configurabile, non costituzionalmente fissato a tre. Nessuna affiliazione dei candidati, ideologia, coalizione o preferenza di voto dedotta.

Stato/slot v24, motore `parliament-1`: rappresentanza persistita e sola lettura finché non saranno definite procedure di elezione/trasferimento. Conteggio oltre metà non è un quorum o una fiducia. Nessun effetto automatico sui poteri sovrani, sul premier, sui conti o sui regimi esteri. Vecchi JSON immutati, nessuna migrazione implicita dei vecchi stati. [Contratto](../design/specs/PARLIAMENT.md).

## Condizioni di coalizione (incremento v25)

Scenario v20 `diagnostic-coalition.json`, stato/slot v25, motore `coalition-1`: aggiunge a v19 soltanto condizioni di adesione ai programmi offerti, con tutti i dati economici, persone, incarichi, partiti/seggi e regimi esattamente preservati. Ogni partito della camera configurata dichiara requisiti su topic/opzioni note; nessuna preferenza inferita dal nome.

Il sovrano propone, i partiti rispondono deterministicamente con motivazioni, ultima proposta/ultimo accordo sono persistiti. Nessun voto di fiducia, politica applicata o bonus economico. Il sostegno riguarda lo specifico incarico, non passa automaticamente al successore. Vecchi JSON intatti e nessuna migrazione implicita dei vecchi stati. [Contratto](../design/specs/COALITIONS.md).

## Criteri di attuazione (incremento v26)

Scenario v21 `diagnostic-commitments.json`, stato/slot v26 `commitments-1`: aggiunge a v20 solo `coalition_commitments`, preservando dati economici, persone, incarichi, seggi e condizioni di adesione. Per ogni topic/opzione un criterio di impostazione operativa o distribuzione reale, con intervallo/grace espliciti. Nessun automatismo economico o sfiducia. Avviso, possibile recupero, poi ritiro alla verifica negativa dopo il termine. Baseline e reazioni persistite; vecchi JSON intatti, nessuna migrazione implicita dei vecchi stati. [Contratto](../design/specs/COMMITMENTS.md).

## Rendiconto osservato (corrente)

Nessuna nuova versione di scenario o dato economico: `diagnostic-commitments.json` resta v21. Stato/slot v27 `delivery-audit-1` aggiunge osservazioni delle distribuzioni, contatori per contratto e finestre diagnostiche per gli impegni. Nessun parametro, politica o risposta dei partiti viene cambiato. Snapshot al punto di servizio e riconciliazione con ledger reali, non attribuzione retroattiva di colpe. Vecchi JSON intatti, nessuna migrazione implicita dei payload precedenti. [Contratto](../design/specs/DELIVERY_AUDIT.md).
