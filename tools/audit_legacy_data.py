#!/usr/bin/env python3
"""Read-only readiness audit. Never converts estimates into observed facts."""
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def audit():
    document = json.loads((ROOT / 'data/game/paesi_2000.json').read_text(encoding='utf-8'))
    countries = document['paesi']
    return {
        'dataset': 'data/game/paesi_2000.json',
        'countries': len(countries),
        'playable_proposed': sum(country['giocabile_inizio'] for country in countries),
        'missing_reference_government': [country['id'] for country in countries
                                         if not country.get('forma_governo_reale_2000')],
        'missing_total_gdp': [country['id'] for country in countries
                              if country.get('pil_usd_correnti') is None],
        'estimated_fields_count': dict(sorted(Counter(
            field for country in countries for field in country['campi_stimati']
        ).items())),
        'requires_explicit_geography_review': [country['id'] for country in countries
                                               if country['id'] in {'SSD', 'SRB', 'MNE', 'TLS'}],
        'missing_scenario_domains': ['provinces', 'currencies', 'central_banks',
                                     'resources', 'recipes', 'infrastructure_types'],
        'ready_as_scenario_v1': False,
        'note': 'Audit dei dati preparatori, non validazione dello scenario storico. '
                'Non vengono inventati governi, confini o valori mancanti.',
    }


if __name__ == '__main__':
    print(json.dumps(audit(), ensure_ascii=False, indent=2))
