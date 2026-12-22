# Calcio Manager

Gestionale di calcio in italiano, nel browser, per uso personale. Nessun account, nessun server esterno.

## Avvio

- **Modo semplice**: apri `index.html` nel browser.
- **Server locale**: `npm start` oppure `python3 -m http.server 8080` dentro questa cartella, poi apri `http://localhost:8080`.

## Test

```bash
npm test                    # logica di gioco
npm i --no-save jsdom && node tests/ui_smoke.mjs   # flusso dell'interfaccia (opzionale)
```

Specifica completa: [PROGETTO.md](PROGETTO.md).

## Dati

I campionati e i calendari sono in `js/data/leagues.js`, generato dai file Football.TXT di openfootball (CC0).
Per rigenerarlo scarica gli archivi (`https://codeload.github.com/openfootball/<repo>/zip/refs/heads/master`) per `italy`, `england`, `espana`, `deutschland` ed `europe`, estraili in una cartella e lancia:

```bash
node tools/build-data.mjs --src /percorso/cartella
```

## Stato

- **Fase 1**: menu, scelta del club, nome dell'allenatore, salvataggio automatico, slot manuali, esportazione e importazione JSON.
- **Fase 2**: 13 campionati con calendari e risultati reali (stagione 2026-27), classifiche calcolate dai risultati, rose generate con nomi di fantasia.
- **Fase 3**: partite minuto per minuto in tempo reale, stagione simulata per le partite senza risultato, cronologia dei risultati del club.
