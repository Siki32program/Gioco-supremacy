#!/usr/bin/env python3
"""
Fase 2 - Formalizzazione dei dati di gioco (anno 2000).

Input : data/countries_2000.json   (prodotto da tools/build_data.py)
Output: data/game/paesi_2000.json  (dati pronti per il motore di gioco)

Operazioni:
  1. Esclude territori non sovrani e aggregati (es. Puerto Rico, Groenlandia).
  2. Stima i valori mancanti con la MEDIANA REGIONALE (tracciata in "stimati").
  3. Normalizza ogni indicatore su scala 0-100 (formule documentate sotto).
  4. Calcola l'indice di stabilità (media dei 10 indicatori di gioco).
  5. Assegna una difficoltà proposta per tercili dell'indice di stabilità.
  6. Segna i 20 paesi giocabili all'avvio.

Uso: python3 tools/build_game_data.py
"""
import json
import math
import os
import statistics

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IN_FILE = os.path.join(ROOT, "data", "countries_2000.json")
OUT_DIR = os.path.join(ROOT, "data", "game")
OUT_FILE = os.path.join(OUT_DIR, "paesi_2000.json")

# Territori non sovrani / non riconosciuti come stati membri ONU (codici World Bank)
NON_SOVRANI = {
    "ABW", "AIA", "ASM", "BMU", "VGB", "CYM", "CHI", "CUW", "FRO", "PYF",
    "GIB", "GRL", "GUM", "HKG", "IMN", "MAC", "MAF", "MNP", "NCL", "PRI",
    "SXM", "TCA", "VIR", "XKX", "PSE",
}

# Paesi giocabili all'avvio (20). Lista proposta, modificabile.
GIOCABILI = [
    "ITA", "FRA", "DEU", "GBR", "ESP", "POL", "USA", "CAN", "MEX", "BRA",
    "ARG", "RUS", "CHN", "IND", "JPN", "KOR", "EGY", "NGA", "ZAF", "TUR",
]

# Forma di governo REALE nel 2000 (inserita a mano, solo per i paesi giocabili).
# Nel gioco tutti i paesi giocabili partono come monarchia parlamentare.
FORMA_REALE_2000 = {
    "ITA": "Repubblica parlamentare", "FRA": "Repubblica semipresidenziale",
    "DEU": "Repubblica federale parlamentare", "GBR": "Monarchia parlamentare",
    "ESP": "Monarchia parlamentare", "POL": "Repubblica semipresidenziale",
    "USA": "Repubblica presidenziale federale", "CAN": "Monarchia parlamentare federale",
    "MEX": "Repubblica presidenziale federale", "BRA": "Repubblica presidenziale federale",
    "ARG": "Repubblica presidenziale federale", "RUS": "Repubblica semipresidenziale federale",
    "CHN": "Repubblica popolare a partito unico", "IND": "Repubblica parlamentare federale",
    "JPN": "Monarchia costituzionale parlamentare", "KOR": "Repubblica presidenziale",
    "EGY": "Repubblica presidenziale", "NGA": "Repubblica presidenziale federale",
    "ZAF": "Repubblica parlamentare", "TUR": "Repubblica parlamentare",
}

# Valori di riferimento per la normalizzazione (documentati)
# Ogni formula restituisce un valore 0-100, dove 100 = situazione ottimale.
def clamp(x, lo=0.0, hi=100.0):
    return max(lo, min(hi, x))


def scale(x, x_min, x_max):
    """Mappa linearmente [x_min, x_max] su [0, 100]."""
    return clamp((x - x_min) / (x_max - x_min) * 100.0)


# Indicatori di gioco e loro formula. Ricevono il dizionario 'd' dei dati grezzi.
FORMULE = {
    # Consenso iniziale: stabilità politica WGI (-2.5..+2.5) -> 0..100
    "consenso": lambda d: scale(d["stabilita_politica_wgi"], -2.5, 2.5),
    # PIL: log del PIL pro capite (200 USD .. 60.000 USD)
    "pil": lambda d: scale(math.log10(max(d["pil_pro_capite_usd"], 1)), math.log10(200), math.log10(60000)),
    # Debito: 0% PIL = 100, 125% PIL = 0
    "debito": lambda d: clamp(100 - d["debito_pubblico_pct_pil"] * 0.8),
    # Inflazione: 0% = 100, 20% o più = 0 (deflazione non penalizzata oltre 100)
    "inflazione": lambda d: clamp(100 - max(d["inflazione_pct"], 0) * 5),
    # Disoccupazione: 0% = 100, 25% = 0
    "disoccupazione": lambda d: clamp(100 - d["disoccupazione_pct"] * 4),
    # Istruzione: tasso di alfabetizzazione adulta (0-100)
    "istruzione": lambda d: clamp(d["alfabetizzazione_pct"]),
    # Sanità: speranza di vita 45..85 anni
    "sanita": lambda d: scale(d["speranza_vita_anni"], 45, 85),
    # Sicurezza: 0 omicidi = 100, 50 per 100k = 0
    "sicurezza": lambda d: clamp(100 - d["omicidi_per_100k"] * 2),
    # Popolazione: crescita -1% = 35, 0% = 50, +2% = 80
    "popolazione": lambda d: clamp(50 + d["crescita_popolazione_pct"] * 15),
    # Benessere: 60% PIL pro capite + 40% equità (100 - Gini)
    "benessere": lambda d: 0.6 * FORMULE_PIL(d) + 0.4 * clamp(100 - d["gini"]),
}


def FORMULE_PIL(d):
    return FORMULE["pil"](d)


# Mappa dei campi grezzi usati dalle formule (chiave = nome nel dataset grezzo)
CAMPI_GREZZI = [
    "stabilita_politica_wgi", "pil_pro_capite_usd", "debito_pubblico_pct_pil",
    "inflazione_pct", "disoccupazione_pct", "alfabetizzazione_pct",
    "speranza_vita_anni", "omicidi_per_100k", "crescita_popolazione_pct", "gini",
]


def mediana(valori):
    return statistics.median(valori) if valori else None


def main():
    with open(IN_FILE, encoding="utf-8") as f:
        src = json.load(f)

    sovrani = [p for p in src["paesi"] if p["iso3"] not in NON_SOVRANI]

    # 1) Mediane regionali e globali per i campi mancanti
    mediane_reg, mediane_glob = {}, {}
    for campo in CAMPI_GREZZI:
        mediane_glob[campo] = mediana([p["dati"][campo] for p in sovrani if p["dati"].get(campo) is not None])
        for reg in {p["regione"] for p in sovrani}:
            vals = [p["dati"][campo] for p in sovrani
                    if p["regione"] == reg and p["dati"].get(campo) is not None]
            mediane_reg[(reg, campo)] = mediana(vals)

    paesi_out = []
    for p in sovrani:
        grezzi = {}
        stimati = []
        for campo in CAMPI_GREZZI:
            valore = p["dati"].get(campo)
            if valore is None:
                valore = mediane_reg.get((p["regione"], campo)) or mediane_glob[campo]
                stimati.append(campo)
            grezzi[campo] = valore
        # Campi che non sono nelle formule ma servono nel gioco
        grezzi["crescita_popolazione_pct"] = grezzi["crescita_popolazione_pct"]

        indicatori = {nome: round(f(grezzi), 1) for nome, f in FORMULE.items()}
        indice = round(statistics.mean(indicatori.values()), 1)

        paesi_out.append({
            "id": p["iso3"],
            "nome": p["nome_it"],
            "regione": p["regione"],
            "reddito_wb": p["reddito"],
            "capitale": p["capitale"],
            "coordinate": {"lat": p["lat"], "lon": p["lon"]},
            "popolazione": int(p["dati"]["popolazione"]) if p["dati"]["popolazione"] else None,
            "pil_usd_correnti": p["dati"]["pil_usd"],
            "forma_governo_reale_2000": FORMA_REALE_2000.get(p["iso3"]),
            "forma_governo_iniziale_gioco": "Monarchia parlamentare",
            "giocabile_inizio": p["iso3"] in GIOCABILI,
            "dati_grezzi_2000": grezzi,
            "indicatori_gioco": indicatori,
            "indice_stabilita": indice,
            "campi_stimati": stimati,
        })

    # 2) Difficoltà proposta per tercili dell'indice di stabilità
    ordinati = sorted(paesi_out, key=lambda x: x["indice_stabilita"])
    n = len(ordinati)
    for i, p in enumerate(ordinati):
        if i < n / 3:
            p["difficolta_proposta"] = "Difficile"
        elif i < 2 * n / 3:
            p["difficolta_proposta"] = "Medio"
        else:
            p["difficolta_proposta"] = "Facile"

    paesi_out.sort(key=lambda x: x["nome"])

    os.makedirs(OUT_DIR, exist_ok=True)
    payload = {
        "versione_schema": 1,
        "anno_riferimento": 2000,
        "fonti": [
            "World Bank Open Data (indicatori economici e sociali, finestra 1998-2002)",
            "World Bank WGI (stabilità politica)",
            "Forma di governo reale 2000: classificazione manuale per i paesi giocabili",
        ],
        "formule": "Vedi tools/build_game_data.py (dizionario FORMULE)",
        "paesi_totali": len(paesi_out),
        "paesi_giocabili": sum(1 for p in paesi_out if p["giocabile_inizio"]),
        "paesi": paesi_out,
    }
    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)

    # Report
    print(f"Paesi sovrani nel dataset: {len(paesi_out)}")
    print(f"Paesi giocabili all'avvio: {payload['paesi_giocabili']}")
    tier = {}
    for p in paesi_out:
        tier[p["difficolta_proposta"]] = tier.get(p["difficolta_proposta"], 0) + 1
    print("Difficoltà proposta:", tier)
    print("\nGiocabili:")
    for p in paesi_out:
        if p["giocabile_inizio"]:
            print(f"  {p['nome']:22s} indice={p['indice_stabilita']:5.1f}  "
                  f"difficoltà={p['difficolta_proposta']:9s} stimati={len(p['campi_stimati'])}")


if __name__ == "__main__":
    main()
