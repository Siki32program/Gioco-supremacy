# Trasporto provinciale — incremento tecnico 1

> Riferimento storico di transport-1/stato v3. La configurazione corrente è nello scenario v2, con stato v4 e nessuna durata/capacità di default: vedere [CONFIGURABLE_LOGISTICS.md](CONFIGURABLE_LOGISTICS.md).

7 novembre 2026. Implementazione in `engine/transport.py`, integrata nel motore e nell'osservatorio. Stato corrente v3, `engine_version=transport-1`; scenario v1 ed envelope salvataggio v1 invariati. Il branch di lavoro è quello della sessione Arena; integrazione su main tramite PR verificata.

## Scope e convenzioni della fixture

Il trasferimento non è una compravendita: nessuna valuta, prezzo, pagamento o cambio di proprietà viene introdotto implicitamente. Sono permessi solo ordini fra province distinte, adiacenti, sovrane e controllate dal paese giocatore. Nella fixture questo significa Alba Nord ↔ Alba Sud. Bruma non è una fonte di risorse liberamente prelevabile.

Convenzioni tecniche iniziali, non regole definitive approvate per il mondo intero:

- durata di due giorni di simulazione per tratta;
- capacità di 10 unità fisiche **della singola risorsa** per tratta non orientata e giorno di partenza, condivisa nei due sensi;
- ogni risorsa ha un limite indipendente: non si sommano tonnellate e MWh come se fossero equivalenti;
- nessun costo, perdita, cancellazione, percorso multitraccia o blocco bellico;
- massimo 1000 ordini per stato, inclusi quelli consegnati. Nessuna crescita infinita nascosta: al limite gli ordini nuovi sono rifiutati. Archivio/compattazione da implementare prima di una campagna lunga.

Energia è trasferibile in questo laboratorio con la stessa astrazione per risorsa: non si presume che un MWh viaggi su camion o che esista già una rete elettrica. Una futura rete specifica dovrà sostituire l'astrazione.

## Transazione di partenza

`dispatch(state, origin, destination, resource, amount)` restituisce una copia validata:

1. Valida stato, riferimenti, adiacenza, permessi, risorsa, quantità positiva e precisione fino a sei decimali.
2. Controlla scorte disponibili e capacità residua della tratta/risorsa per il giorno.
3. Verifica che la data di arrivo rientri nel calendario supportato.
4. Sottrae immediatamente la quantità dal magazzino origine.
5. Crea un ordine con ID monotono, giorno di partenza, giorno previsto di arrivo e stato `in_transit`.

Un errore non modifica l'ingresso, non riserva capacità e non consuma un ID. L'ordine resta visibile nel salvataggio. Le merci non sono più disponibili alla produzione dell'origine, ma non sono ancora disponibili alla destinazione.

## Ordine giornaliero

Lo stesso dispatcher usato da passi manuali e tempo reale esegue:

1. Avanzamento della data.
2. Consegna degli ordini in arrivo, accredito destinazione e passaggio a `delivered`.
3. Produzione giornaliera, che può usare le merci appena arrivate.
4. Incremento dei giorni completati.

Partenza nel giorno trascorso 0 → nessuna consegna dopo un passo → consegna al secondo passo. Lo stato `delivered` impedisce un secondo accredito nei giorni successivi. Pausa e frazioni di giorno non consegnano merci. Nessuna estrazione casuale è consumata.

## Contabilità e validazione

La precedente equazione provinciale diventa, per ciascuna risorsa:

`scorte = iniziali − consumi + produzione − tutte le partenze + consegne ricevute`

Le merci in transito sono contabilizzate negli ordini, non nei magazzini. Globalmente:

`somma magazzini + merci in transito = scorte iniziali − consumi + produzione`

Non si sommano risorse diverse. La validazione controlla ID monotoni, riferimenti, permessi statici della fixture, capacità condivisa, quantità intere in micro-unità, date, ordine cronologico delle partenze, stato coerente con la scadenza e riconciliazione con il ledger produttivo. Non riproduce integralmente la storia per dimostrare che un file intenzionalmente riscritto con checksum ricalcolato fosse eseguibile giorno per giorno. Il checksum non è autenticazione.

Quando saranno introdotti conquiste o cambi di sovrano serviranno regole esplicite per ordini già in viaggio: il validatore attuale presume istituzioni e controllo territoriale invariati, come il resto del motore diagnostico.

## Persistenza e compatibilità

Payload stato v3 richiesto; i vecchi checkpoint v1/v2 sono rifiutati, non convertiti silenziosamente. Gli schemi precedenti restano riferimenti storici. Lo slot locale usa la chiave v3 e non cancella lo slot v2, ma non lo importa automaticamente.

Il checkpoint conserva ordini, ID successivo, scorte, contabilità, calendario, frazione di giorno e RNG. La ripresa durante il viaggio deve produrre gli stessi accrediti dell'esecuzione continua.

## Pannello e API

Il form **Logistica interna** consente partenza, destinazione interna adiacente, risorsa e quantità. Mostra numero di spedizioni in viaggio e ultime dieci spedizioni, con tratta, carico nell'unità corretta, data di consegna e stato. Tutto lo storico, fino al limite, rimane nel checkpoint. Il motore può spedire anche mentre il tempo è attivo: ogni comando è serializzato e attribuito al giorno corrente.

Comando API:

```json
{"action":"dispatch","origin":"ALBA_NORD","destination":"ALBA_SUD","resource":"GRAIN","amount":"5"}
```

La stringa mantiene esatta la quantità decimale dell'input browser. Endpoint, header di sessione, controllo Origin e limiti del server diagnostico restano quelli di [DIAGNOSTIC_UI.md](DIAGNOSTIC_UI.md). Rifiuti e messaggi non modificano lo stato; il browser visualizza il motivo.

## Verifiche

- 118 test Python complessivi: 18 dedicati al trasporto e un ulteriore test HTTP per spedizione/consegna/rifiuto atomico.
- Conservazione globale per risorsa durante produzione e viaggio, capacità nei due sensi, quantità minime, scorte insufficienti, tratte illegali, overflow calendario, limite storico.
- Consegna esattamente una volta, disponibilità alla produzione nel giorno di arrivo, pausa, equivalenza passi multipli/singoli/tempo reale, nessuna alterazione del RNG.
- Salvataggio in transito e ripresa equivalente, rifiuto di ordini alterati e nessuna mutazione su errore.
- `node --check web/static/app.js`.
- Verifica Chromium locale: form spedizione, stato in viaggio al primo giorno, consegna al secondo, scorte destinazione, ripristino dello slot durante il viaggio e viewport mobile 390 px senza overflow o errori JS. Questa verifica browser non è ancora automatizzata in CI.

## Esecuzione

```sh
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python -m web.server --port 8000
```

Il pannello resta un laboratorio su dati inventati, non una campagna globale completa.

## Prossimo incremento consigliato

Rendere la configurazione logistica data-driven nello scenario (durate, capacità e modalità per tratta/risorsa), con schema e test; togliere così i parametri fissi della fixture prima di estendere la rete. Introdurre poi approvvigionamento primario e mercati con specifiche separate, senza generare risorse gratuite per tenere attiva la produzione.
