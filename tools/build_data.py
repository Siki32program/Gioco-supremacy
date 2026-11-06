#!/usr/bin/env python3
"""
Fase 2 - Raccolta e formalizzazione dei dati del 2000.

Scarica da API pubblica della Banca Mondiale (World Bank Open Data) gli indicatori
per ogni paese, usando la finestra 1998-2002 e scegliendo il dato disponibile
più vicino al 2000 (fallback). Produce:
  - data/raw/worldbank_1998_2002.json   (dati grezzi, per audit)
  - data/countries_2000.json            (dati normalizzati per il gioco)

Uso: python3 tools/build_data.py
"""
import json
import os
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "data", "raw")
OUT_FILE = os.path.join(ROOT, "data", "countries_2000.json")

BASE = "https://api.worldbank.org/v2"

# Fonte WB per indicatore (2 = World Development Indicators, 3 = WGI)
SOURCE = {"GOV_WGI_PV.EST": 3}

# Indicatore interno -> codice World Bank
INDICATORS = {
    "pil_usd": "NY.GDP.MKTP.CD",          # PIL (USD correnti)
    "pil_pro_capite_usd": "NY.GDP.PCAP.CD",
    "popolazione": "SP.POP.TOTL",
    "crescita_popolazione_pct": "SP.POP.GROW",
    "inflazione_pct": "FP.CPI.TOTL.ZG",
    "disoccupazione_pct": "SL.UEM.TOTL.ZS",
    "debito_pubblico_pct_pil": "GC.DOD.TOTL.GD.ZS",
    "spesa_sanitaria_pct_pil": "SH.XPD.CHEX.GD.ZS",
    "spesa_istruzione_pct_pil": "SE.XPD.TOTL.GD.ZS",
    "speranza_vita_anni": "SP.DYN.LE00.IN",
    "alfabetizzazione_pct": "SE.ADT.LITR.ZS",
    "gini": "SI.POV.GINI",
    "omicidi_per_100k": "VC.IHR.PSRC.P5",
    "stabilita_politica_wgi": "GOV_WGI_PV.EST",  # WGI stabilità politica, range circa -2.5..+2.5 (fonte 3)
    "commercio_pct_pil": "NE.TRD.GNFS.ZS",
}


def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "regno-mondiale-data/0.2"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def fetch_countries():
    url = f"{BASE}/country?format=json&per_page=400"
    _, items = get_json(url)
    countries = []
    for c in items:
        # Gli aggregati (es. "Mondo", "Europa") hanno region.id == "NA"
        if c["region"]["id"] == "NA":
            continue
        countries.append({
            "iso3": c["id"],
            "iso2": c["iso2Code"],
            "nome_it": c["name"],
            "regione": c["region"]["value"],
            "reddito": c["incomeLevel"]["value"],
            "capitale": c["capitalCity"],
            "lon": float(c["longitude"]) if c["longitude"] else None,
            "lat": float(c["latitude"]) if c["latitude"] else None,
        })
    return countries


def fetch_indicator(code):
    url = f"{BASE}/country/all/indicator/{code}?date=1998:2002&source={SOURCE.get(code, 2)}&format=json&per_page=20000"
    resp = get_json(url)
    if len(resp) < 2 or not resp[1]:
        print(f"    ATTENZIONE: nessun dato per {code} -> {resp[0] if resp else ''}")
        return {}
    rows = resp[1]
    out = {}
    for r in rows or []:
        iso3 = r["countryiso3code"]
        if not iso3 or r["value"] is None:
            continue
        year = int(r["date"])
        # Tieni il valore più vicino al 2000
        if iso3 not in out or abs(year - 2000) < abs(out[iso3]["anno"] - 2000):
            out[iso3] = {"valore": r["value"], "anno": year}
    return out


def main():
    os.makedirs(RAW_DIR, exist_ok=True)
    countries = fetch_countries()
    raw = {"scaricato_il": datetime.now(timezone.utc).isoformat(), "indicatori": {}}
    for nome, code in INDICATORS.items():
        print(f"  scarico {nome} ({code})...", flush=True)
        raw["indicatori"][nome] = {"codice": code, "dati": fetch_indicator(code)}
    with open(os.path.join(RAW_DIR, "worldbank_1998_2002.json"), "w", encoding="utf-8") as f:
        json.dump(raw, f, ensure_ascii=False, indent=1)

    result = []
    for c in countries:
        entry = dict(c)
        entry["dati"] = {}
        entry["anni_dati"] = {}
        for nome in INDICATORS:
            d = raw["indicatori"][nome]["dati"].get(c["iso3"])
            entry["dati"][nome] = round(d["valore"], 3) if d else None
            entry["anni_dati"][nome] = d["anno"] if d else None
        result.append(entry)

    result.sort(key=lambda x: x["nome_it"])
    payload = {
        "versione_schema": 1,
        "anno_riferimento": 2000,
        "fonte": "World Bank Open Data (API pubblica), finestra 1998-2002, valore più vicino al 2000",
        "paesi_totali": len(result),
        "paesi": result,
    }
    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)

    # Report di copertura
    print(f"Paesi: {len(result)}")
    for nome in INDICATORS:
        mancanti = sum(1 for p in result if p["dati"][nome] is None)
        print(f"  {nome:28s} mancanti: {mancanti}")


if __name__ == "__main__":
    main()
