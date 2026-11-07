"""Bounded diagnostic controls, not constitutional or ministerial political powers."""
from copy import deepcopy
import hashlib
import json

DOMAINS = {'procurement': 'ministries', 'distribution': 'public_distribution', 'freight': 'public_freight'}
MAX_CHANGES = 64


def initialize_public_controls(scenario):
    return {kind: {key: {'enabled': True, 'priority': 3, 'daily_budget': definition['daily_budget']}
                   for key, definition in scenario.get(domain, {}).items()}
            for kind, domain in DOMAINS.items()}


def controlled_provinces(scenario, kind, key):
    definition = scenario[DOMAINS[kind]][key]
    ids = ([definition['origin_ministry_id'], definition['destination_ministry_id']] if kind == 'freight'
           else [key])
    return [scenario['ministries'][mid]['province_id'] for mid in ids]


def editable(state, kind, key):
    player = state['control']['player_country_id']
    provinces = {p['id']: p for p in state['scenario']['provinces']}
    return all(provinces[pid]['sovereign_country_id'] == player and provinces[pid]['controller_country_id'] == player
               for pid in controlled_provinces(state['scenario'], kind, key))


def validate_public_controls(state):
    defaults = initialize_public_controls(state['scenario'])
    actual = state['public_controls']
    if set(actual) != set(defaults) or any(set(actual[k]) != set(defaults[k]) for k in defaults):
        return ['public_controls: exact domain/plan IDs required']
    errors = []
    for kind, entries in actual.items():
        for key, setting in entries.items():
            if (type(setting['enabled']) is not bool or type(setting['priority']) is not int
                    or not 1 <= setting['priority'] <= 5 or type(setting['daily_budget']) is not int
                    or not 0 <= setting['daily_budget'] <= defaults[kind][key]['daily_budget']):
                errors.append(f'public_controls.{kind}.{key}: invalid bounded setting')
            from engine.politics import governed
            if not editable(state, kind, key) and not governed(state, kind, key) and setting != defaults[kind][key]:
                errors.append(f'public_controls.{kind}.{key}: foreign controls must remain default')
    return errors


def ordered_public_plans(state, kind):
    definitions = state['scenario'].get(DOMAINS[kind], {})
    return sorted(definitions.items(), key=lambda item: (state['public_controls'][kind][item[0]]['priority'], item[0]))


def set_public_controls(state, changes):
    """Atomic batch. Settings affect future stages, never rewrite past ledgers."""
    from engine.core import _require
    _require(state)
    if type(changes) is not list or not 1 <= len(changes) <= MAX_CHANGES:
        raise ValueError('Da 1 a 64 modifiche operative richieste.')
    result, seen = deepcopy(state), set()
    for change in changes:
        if type(change) is not dict or set(change) != {'kind', 'id', 'enabled', 'priority', 'daily_budget'}:
            raise ValueError('Campi del controllo pubblico non validi.')
        kind, key = change['kind'], change['id']
        if (type(kind) is not str or type(key) is not str or kind not in DOMAINS
                or key not in result['public_controls'][kind]):
            raise ValueError('Dominio o piano pubblico sconosciuto.')
        if (kind, key) in seen:
            raise ValueError('Un solo aggiornamento per piano nel gruppo.')
        seen.add((kind, key))
        from engine.politics import governed
        if governed(state, kind, key):
            raise ValueError('Piano affidato a un ministro: usa l’annullamento politico, non il controllo diagnostico.')
        if not editable(state, kind, key):
            raise ValueError('Puoi regolare solo piani pubblici interni controllati.')
        setting = {k: change[k] for k in ('enabled', 'priority', 'daily_budget')}
        maximum = state['scenario'][DOMAINS[kind]][key]['daily_budget']
        if (type(setting['enabled']) is not bool or type(setting['priority']) is not int
                or not 1 <= setting['priority'] <= 5 or type(setting['daily_budget']) is not int
                or not 0 <= setting['daily_budget'] <= maximum):
            raise ValueError('Attività booleana, priorità intera 1–5 e budget entro il massimale richiesti.')
        result['public_controls'][kind][key] = setting
    _require(result)
    return result


def public_control_basis(state, changes):
    """Optimistic concurrency fingerprint; not a permission or financial quote."""
    payload = json.dumps([state, changes], sort_keys=True, separators=(',', ':'), allow_nan=False)
    return hashlib.sha256(payload.encode('utf-8')).hexdigest()


def preview_public_controls(state, changes):
    """Conditional one-day draft preview. Does not apply changes to caller state."""
    from engine.directives import preview_day
    proposed = set_public_controls(state, changes)
    return {'basis': public_control_basis(state, changes),
            'controls': proposed['public_controls'], 'preview': preview_day(proposed)}
