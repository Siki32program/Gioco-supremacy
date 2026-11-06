# Regno Mondiale

Progetto di gioco strategico geopolitico single player per browser, in italiano: governo interno, economia profonda, diplomazia e conflitti su scala globale.

## Stato reale

Il progetto contiene documentazione di design, dati preparatori e un primo contratto di scenario con validatore e test automatici. **Non esiste ancora un'applicazione giocabile**, né un motore TypeScript o una procedura `npm` di avvio. Lo stack descritto nel GDD è una proposta.

## Da leggere

- [Design corrente v0.3](design/GDD.md): decisioni, proposte, questioni aperte e roadmap.
- [Specifiche di governo e campagna](design/specs/GOVERNO_E_CAMPAGNA.md): poteri, flussi, contratti di stato e casi di accettazione (non implementati).
- [Contratti dati scenario v1](design/specs/SCENARIO_DATA.md): schema, validazione, fixture sintetica e audit del dataset precedente.
- [Decisioni da chiarire](design/DECISIONI_APERTE.md): domande bloccanti per le prossime specifiche.
- [Design storico v0.1](design/archive/GDD-v0.1.md): conservato senza modifiche, non specifica corrente.
- [Dati](data/README.md): struttura e limiti del dataset precedente. Le sue indicazioni non incorporano ancora le nuove regole della v0.3.

## Struttura

- `design/`: documentazione.
- `data/raw/`: snapshot della fonte Banca Mondiale.
- `data/countries_2000.json`: dati intermedi (217 territori).
- `data/game/paesi_2000.json`: dataset preparatorio (193 paesi, 20 selezionabili proposti).
- `tools/`: script Python di raccolta e trasformazione.

I file sono stati recuperati dall'archivio originale presente nella repository mediante estrazione selettiva. La `.git` e il bundle annidati non sono stati importati nella cronologia corrente. Lo ZIP originale è conservato.

## Rigenerazione dati

Richiede Python 3 e la sola libreria standard:

```sh
# Offline: ricostruisce e sovrascrive il dataset di gioco dall'intermedio esistente
python3 tools/build_game_data.py

# Online: scarica e sovrascrive i dati dalla Banca Mondiale
python3 tools/build_data.py
```

Lo script online richiede accesso a `api.worldbank.org`, non disponibile nella allowlist di rete di questa sessione. Non è necessario eseguirlo per consultare il progetto.

La trasformazione offline è stata verificata in una cartella temporanea e riproduce il dataset incluso. Ciò verifica la riproducibilità, **non la validità storica o il bilanciamento**.

## Avvertenze sulla v0.3

Il JSON corrente non è ancora compatibile con lo scenario desiderato: assegna la monarchia a tutti i paesi, manca di province, filiere, valute e banche centrali e contiene governi reali incompleti. Prima del motore occorrono uno schema di scenario e regole di inizializzazione coerenti. Non usare la media degli indicatori come sostituto di un modello economico.

## Validazione scenario e test

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python tools/validate_scenario.py data/scenarios/synthetic-v1.json
.venv/bin/python -m unittest discover -s tests -v
python3 tools/audit_legacy_data.py
```

Lo scenario di prova contiene **due Stati inventati**, non il mondo storico: verifica i contratti senza inventare dati reali mancanti. I test coprono integrità dei riferimenti, quantità, governi, controllo territoriale, valute e conversione del solo paese giocatore. Non esiste ancora una simulazione economica o una campagna giocabile. Audit e validazione non modificano i dati.
