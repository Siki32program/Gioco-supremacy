# Controlli operativi pubblici — contratto corrente

## Ambito e compatibilità

Stato **v18**, motore `public-controls-1`, slot browser `regno-mondiale.diagnostic.checkpoint.v18`. Lo scenario resta **v14**, con gli stessi dati e la stessa fixture `diagnostic-public-freight.json`: non sono necessarie nuove dotazioni o politiche di scenario. Gli schemi/fixture JSON precedenti restano intatti. Envelope v1 invariato; payload di stato precedenti rifiutati senza migrazione automatica.

Gli scenari v2–v14 sono supportati. Le collezioni operative sono vuote se mancano i relativi piani di scenario. Tutti i piani esistenti iniziano attivi, priorità 3, budget operativo uguale al precedente tetto: a impostazioni iniziali il ciclo economico è invariato.

Questa è **configurazione diagnostica**, non legislazione di bilancio o attribuzione di nuovi poteri politici. Non implementa nomine di ministri, fiducia parlamentare, autonomia decisionale politica, costi di annullamento o modifica di aliquote. Non limita le competenze sovrane già concordate su guerra, trattati, nomine e riforme costituzionali. I piani privati delle famiglie/imprese e i contratti pubblici non diventano modificabili.

## Stato dei controlli

`state.public_controls` ha tre domini:

- `procurement[ministry_id]`: acquisti di quel dicastero;
- `distribution[ministry_id]`: distribuzione locale di quel piano;
- `freight[plan_id]`: trasporto fra depositi di quel piano.

Ogni voce contiene:

- `enabled`: booleano;
- `priority`: intero da 1 (alta) a 5 (bassa);
- `daily_budget`: intero non negativo in unità monetarie minori, non superiore al `daily_budget` del piano nello scenario.

Il tetto originale resta **massimale autorizzato** immutabile; il controllo è una restrizione operativa. Non crea assegnazioni di cassa, non permette di alzare i massimali, spostare liquidità o finanziare debito. Non si modificano fornitori, destinatari, tariffe, prezzi, risorse, lotti, riserve, target, tratte o durate. I tre tetti rimangono distinti e tutti attingono alla medesima tesoreria reale.

## Autorizzazioni e simmetria

Si possono modificare soltanto piani interni del paese selezionato, in province sia sovrane sia controllate da quel paese. Per il trasporto devono esserlo entrambi i depositi. I piani esteri sono di sola lettura e devono conservare i valori iniziali anche nei checkpoint: la validazione impedisce di introdurre impostazioni estere alterate tramite importazione.

L'AI conserva in questo incremento i piani iniziali, senza adattamento politico automatico o bonus. Tutti i piani, umani o AI, sono comunque eseguiti dallo stesso dispatcher con gli stessi vincoli fisici, finanziari, fiscali e infrastrutturali. Il vincolo di modifica è un'autorizzazione del pannello diagnostico, non una regola di competenza istituzionale o una nuova legge internazionale.

## Esecuzione e storia contabile

Nella propria fase, i piani vengono ordinati per `(priority, ID)`. A parità di priorità il comportamento precedente per ID è preservato. La priorità cambia la precedenza fra piani della **stessa fase**: non sposta i trasporti prima del procurement, non anticipa la distribuzione rispetto agli acquisti privati e non cambia l'ordine dei contratti all'interno di un piano. Le priorità non rappresentano equa ripartizione o un'asta.

Disattivare procurement/distribuzione azzera o ricalcola comunque i campi diagnostici dell'ultimo giorno al prossimo dispatcher, ma non cancella scorte, spesa, carenze o altri cumulati. Le nuove operazioni vengono fermate. Disattivare un piano di trasporto **non cancella i carichi già in viaggio**: arrivano alle date stabilite e sono già stati pagati, senza rimborso o nuovo addebito.

Un tetto zero non equivale necessariamente a disattivazione: un contratto di distribuzione/trasporto con tariffa esplicitamente zero può ancora operare a costo zero. `enabled=false` ferma anche questi contratti. Procurement ha sempre prezzo positivo, quindi budget zero impedisce gli acquisti.

Le impostazioni si applicano ai prossimi stadi atomici, senza modificare tempo, progresso frazionario, RNG o storia. Non ci sono comandi intercalati dentro una giornata. La validazione dei ledger passati usa i **massimali originali**, non il nuovo tetto: ridurre oggi il budget non rende invalida una spesa legittima di ieri. Non viene ricostruita una storia autenticata dei controlli passati.

## API e atomicità

`set_public_controls(state, changes)` restituisce una nuova copia validata. Il batch richiede da 1 a 64 modifiche, ciascuna con esattamente `kind`, `id`, `enabled`, `priority`, `daily_budget`. Duplicati per dominio/ID, riferimenti sconosciuti, booleani/float al posto di interi, budget oltre cap e piani esteri sono rifiutati. Se una sola voce non è valida, nessuna parte del gruppo viene applicata.

HTTP:

- `POST /api/command` con `action: public_controls` e `changes` applica il gruppo; il campo opzionale `preview_basis` richiede che stato e batch coincidano ancora con l’anteprima;
- `POST /api/public-preview` con il solo campo `changes` valida la bozza e proietta la prossima giornata su copia, senza applicarla alla sessione;
- l'anteprima restituisce `state` effettivo invariato, fingerprint `basis` di stato e batch, `controls` proposti e `preview` condizionata alla bozza.

Le protezioni same-origin/header, limiti del body e lock di sessione rimangono quelli degli altri comandi. L'API headless può applicare un batch valido senza aver chiamato l'anteprima; il percorso dell'interfaccia richiede invece un'anteprima corrente prima di abilitare Applica. Non si introduce un'autorizzazione finanziaria derivante dall'anteprima: ogni operazione resta validata al momento dell'applicazione e poi finanziata solo quando viene eseguita.

## Interfaccia: bozza, previsione e applicazione

La sezione **Controlli operativi** mostra attività, priorità e budget in centesimi con valuta e massimale. I piani esteri sono disabilitati nel form. I pannelli dei piani distinguono il massimale di scenario dai controlli effettivamente applicati.

Modificare il form crea soltanto una **bozza locale**. `Prevedi la bozza` mostra tesorerie, procurement, aiuti, partenze/arrivi e carenze delle famiglie usando il medesimo dispatcher del motore. Nessun commit, consumo, incasso, casualità o tempo viene anticipato. `Applica la bozza` viene abilitato solo se l'anteprima coincide ancora con stato e campi correnti.

Qualsiasi cambiamento dello stato, avanzamento temporale o modifica del form invalida l'anteprima. Le bozze restano visibili durante i normali aggiornamenti, ma vanno ricalcolate prima di applicarle. È consigliato lavorare in pausa. `Scarta modifiche` ripristina i valori applicati senza alcun comando al motore.

I checkpoint conservano solo i controlli **applicati**, non bozze o anteprime. Importazione, ripristino e reset puliscono le bozze; il reset ripristina i valori iniziali. I batch del pannello restano soggetti al limite 64, non sono una modifica indiscriminata di tutti gli eventuali piani di uno scenario futuro.

## Esempi riproducibili

Fixture corrente: Alba Food ha massimale procurement 50 centesimi e una consegna minima di 0,1 t farina per 35 centesimi.

- Bozza budget 34: anteprima senza acquisto; lo stato effettivo conserva ancora budget 50 e nessuna spesa viene cambiata.
- Applicazione budget 34: nessun cambiamento immediato di denaro, scorte, data o scenario. Al prossimo giorno non si compra il lotto da 35.
- Nuova bozza/applicazione budget 35: al giorno successivo si può acquistare il lotto se scorte e cassa lo permettono.
- Se due dicasteri competono per gli stessi 52 centesimi disponibili, la priorità più alta decide chi esegue il primo ordine da 35; non crea un secondo finanziamento.
- Un carico pubblico partito al giorno 2 arriva al giorno 4 anche se il piano viene disattivato nel frattempo; nessuna nuova partenza finché rimane disattivato.
- Un budget 51 per Alba Food è rifiutato: il controllo non può superare il massimale 50 senza un futuro meccanismo politico/configurativo esplicito.

## Verifiche e seguito

Suite precedente invariata a impostazioni iniziali. Test di default, batch atomici e tipi/limiti, autorizzazioni estere anche da checkpoint, priorità nelle tre fasi, riduzioni prospettiche senza riscrittura della storia, arrivi dopo disattivazione, stop dei servizi gratuiti, ripresa senza recupero arretrati, purezza/uguaglianza dell'anteprima con esecuzione, checkpoint/realtime/replay 3650 giorni e vecchi payload rifiutati. HTTP verifica preview/apply/reset/import, input errati e same-origin. Chromium mobile/desktop verifica bozze, anteprima pura, applicazione, invalidazione su step, conservazione/scarto del form, cap, ripristino e rifiuto/ricalcolo dopo modifica concorrente della sessione.

Prossimo incremento proposto: **primo ciclo decisionale autonomo dei ministri**, con motivazioni e rendiconto delle decisioni, distinguendo i controlli diagnostici dalla meccanica politica già richiesta di annullamento a costo di capitale politico. Parametri, ambito e competenze devono restare espliciti, senza estendere implicitamente vincoli alle competenze sovrane.

## Aggiornamento: primo ciclo politico ministeriale

Il [contratto corrente](MINISTERIAL_DECISIONS.md) introduce scenario v15 e stato/slot v19. Il pannello CLI usa la nuova fixture `diagnostic-ministerial-decisions.json`. I piani affidati ai ministri non sono più editabili dai controlli diagnostici: si annullano decisioni correnti con costo esplicito di capitale politico, anteprima e conferma. I vecchi scenari mantengono la configurazione diagnostica; la vecchia descrizione di assenza di politica si riferisce al precedente incremento. Nessun cambiamento ai poteri sovrani, ai contratti o ai massimali originali.
