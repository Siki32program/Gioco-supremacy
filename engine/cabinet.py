"""Sovereign appointments: personnel changes, never a rollback of public policy."""
from copy import deepcopy

HISTORY_LIMIT = 200


def definition(scenario):
    return scenario.get('cabinet', {'candidates': {}, 'initial_holders': {}})


def initialize_cabinet(scenario):
    return {'holders': deepcopy(definition(scenario)['initial_holders']), 'next_id': 1, 'history': []}


def current_holder(state, portfolio_id):
    return state['cabinet']['holders'].get(portfolio_id)


def validate_cabinet_definition(scenario):
    from engine.politics import governance
    config, portfolios = definition(scenario), governance(scenario)['ministers']
    countries = {c['id'] for c in scenario['countries']}
    errors = []
    if set(config['initial_holders']) != set(portfolios):
        errors.append('cabinet: exact initial holder for every configured portfolio required')
    for candidate in config['candidates'].values():
        if candidate['country_id'] not in countries:
            errors.append('cabinet: candidate country must exist')
    for mid, cid in config['initial_holders'].items():
        candidate, portfolio = config['candidates'].get(cid), portfolios.get(mid)
        if candidate is None or portfolio is None or candidate['country_id'] != portfolio['country_id']:
            errors.append('cabinet: initial holder must be a known domestic candidate')
    return errors


def validate_cabinet(state):
    from engine.politics import governance
    config, cabinet = definition(state['scenario']), state['cabinet']
    portfolios = governance(state['scenario'])['ministers']
    errors, latest, ids = [], {}, []
    days, player = state['clock']['days_elapsed'], state['control']['player_country_id']
    if set(cabinet['holders']) != set(config['initial_holders']):
        return ['cabinet: exact portfolio IDs required']
    if type(cabinet['next_id']) is not int:
        errors.append('cabinet: strict integer counter required')
    complete = cabinet['next_id'] - 1 == len(cabinet['history'])
    last_day = -1
    for e in cabinet['history']:
        ids.append(e['id'])
        mid = e['portfolio_id']
        portfolio = portfolios.get(mid)
        if portfolio is None or mid not in config['initial_holders']:
            errors.append('cabinet: unknown appointment portfolio')
            continue
        if (type(e['id']) is not int or type(e['day']) is not int
                or e['day'] > days or e['day'] < last_day or e['before'] == e['after']):
            errors.append('cabinet: inconsistent appointment ID/calendar/change')
        last_day = e['day']
        for cid in (e['before'], e['after']):
            candidate = config['candidates'].get(cid)
            if candidate is None or candidate['country_id'] != portfolio['country_id']:
                errors.append('cabinet: appointment must reference domestic candidates')
        if portfolio['country_id'] != player:
            errors.append('cabinet: foreign appointments must remain initial')
        previous = latest.get(mid)
        if previous and e['before'] != previous['after']:
            errors.append('cabinet: broken appointment succession')
        if complete and previous is None and e['before'] != config['initial_holders'][mid]:
            errors.append('cabinet: first appointment must replace initial holder')
        latest[mid] = e
    if ids != sorted(set(ids)) or cabinet['next_id'] != (ids[-1] + 1 if ids else 1):
        errors.append('cabinet: ordered unique appointment counter required')
    for mid, initial in config['initial_holders'].items():
        expected = latest[mid]['after'] if mid in latest else initial
        if cabinet['holders'][mid] != expected:
            errors.append('cabinet: current holder does not match appointment history')
    return errors


def validate_decision_author(state, event):
    """Check identity, and chronology where the complete appointment log survives."""
    from engine.politics import governance
    config, cabinet = definition(state['scenario']), state['cabinet']
    mid = event['minister_id']
    if not config['initial_holders']:
        return [] if event['officeholder_id'] is None else ['cabinet: legacy decisions have no roster identity']
    m = governance(state['scenario'])['ministers'][mid]
    candidate = config['candidates'].get(event['officeholder_id'])
    if candidate is None or candidate['country_id'] != m['country_id']:
        return ['cabinet: decision author must be a domestic roster candidate']
    # An appointment on completed day D affects reviews from day D+1.
    # Retention may remove old terms, so never invent an authenticated replay.
    if cabinet['next_id'] - 1 == len(cabinet['history']):
        expected = config['initial_holders'][mid]
        for e in cabinet['history']:
            if e['portfolio_id'] == mid and e['day'] < event['day']:
                expected = e['after']
        if event['officeholder_id'] != expected:
            return ['cabinet: decision author does not match holder at review']
    return []


def appoint_minister(state, portfolio_id, candidate_id):
    from engine.core import _require
    from engine.politics import governance
    from engine.public_controls import editable
    _require(state)
    config = definition(state['scenario'])
    if (type(portfolio_id) is not str or type(candidate_id) is not str
            or portfolio_id not in config['initial_holders'] or candidate_id not in config['candidates']):
        raise ValueError('Portafoglio e candidato di scenario validi richiesti.')
    m = governance(state['scenario'])['ministers'][portfolio_id]
    player = state['control']['player_country_id']
    if m['country_id'] != player or not editable(state, m['kind'], m['plan_id']):
        raise ValueError('Puoi nominare soltanto titolari dei tuoi portafogli interni controllati.')
    if config['candidates'][candidate_id]['country_id'] != player:
        raise ValueError('Questo laboratorio richiede un candidato del paese del portafoglio.')
    before = current_holder(state, portfolio_id)
    if before == candidate_id:
        raise ValueError('Il candidato è già titolare di questo portafoglio.')
    result = deepcopy(state)
    cabinet = result['cabinet']
    cabinet['holders'][portfolio_id] = candidate_id
    cabinet['history'].append({'id': cabinet['next_id'], 'portfolio_id': portfolio_id,
                               'before': before, 'after': candidate_id, 'day': state['clock']['days_elapsed']})
    cabinet['next_id'] += 1
    while len(cabinet['history']) > HISTORY_LIMIT:
        latest = {e['portfolio_id']: e['id'] for e in cabinet['history']}
        index = next(i for i, e in enumerate(cabinet['history']) if latest[e['portfolio_id']] != e['id'])
        cabinet['history'].pop(index)
    # No capital cost, confirmation vote, calendar reset, policy reversal or RNG draw.
    _require(result)
    return result


def preview_appointment(state, portfolio_id, candidate_id):
    from engine.directives import preview_day
    from engine.public_controls import public_control_basis
    proposed = appoint_minister(state, portfolio_id, candidate_id)
    change = [{'portfolio_id': portfolio_id, 'candidate_id': candidate_id}]
    from engine.programs import compare_appointment
    comparison = compare_appointment(state, proposed, portfolio_id) if state['scenario']['schema_version'] >= 17 else None
    return {'comparison': comparison, 'basis': public_control_basis(state, change), 'capital_cost': 0,
            'holder': candidate_id, 'controls': proposed['public_controls'], 'preview': preview_day(proposed)}
