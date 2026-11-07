"""Free sovereign head-of-government cycle; parliamentary confidence remains deferred."""
from copy import deepcopy

HISTORY_LIMIT = 200


def definition(scenario):
    return scenario.get('premiership', {})


def initialize_prime_minister(scenario):
    return {'holders': {cid: c['initial_holder'] for cid, c in definition(scenario).items()},
            'appointments': {}, 'next_id': 1, 'history': []}


def validate_premiership_definition(scenario):
    countries = {c['id'] for c in scenario['countries']}
    candidates = scenario.get('cabinet', {}).get('candidates', {})
    errors = []
    for cid, seat in definition(scenario).items():
        if cid not in countries:
            errors.append('premiership: existing country required')
        holder = seat['initial_holder']
        if holder is not None and (holder not in candidates or candidates[holder]['country_id'] != cid):
            errors.append('premiership: known domestic initial holder required')
    return errors


def validate_prime_minister(state):
    config, actual = definition(state['scenario']), state['prime_minister']
    if set(actual['holders']) != set(config) or set(actual['appointments']) - set(config):
        return ['prime_minister: exact configured country IDs required']
    candidates = state['scenario'].get('cabinet', {}).get('candidates', {})
    player, days = state['control']['player_country_id'], state['clock']['days_elapsed']
    errors, latest, ids, last_day = [], {}, [], -1
    if type(actual['next_id']) is not int:
        errors.append('prime_minister: strict integer counter required')
    complete = actual['next_id'] - 1 == len(actual['history'])
    for event in actual['history']:
        ids.append(event['id'])
        cid = event['country_id']
        if cid not in config:
            errors.append('prime_minister: unknown event country')
            continue
        if (type(event['id']) is not int or type(event['day']) is not int
                or event['day'] > days or event['day'] < last_day or cid != player):
            errors.append('prime_minister: inconsistent event identity/calendar/authority')
        last_day = event['day']
        before, after, action = event['before'], event['after'], event['action']
        if ((action == 'appoint' and (before is not None or after is None))
                or (action == 'dismiss' and (before is None or after is not None))
                or (action == 'replace' and (before is None or after is None or before == after))):
            errors.append('prime_minister: invalid event transition')
        for holder in (before, after):
            if holder is not None and (holder not in candidates or candidates[holder]['country_id'] != cid):
                errors.append('prime_minister: domestic roster identity required')
        old = latest.get(cid)
        expected_before = old['after'] if old else config[cid]['initial_holder']
        if (old or complete) and before != expected_before:
            errors.append('prime_minister: broken tenure succession')
        latest[cid] = event
    if ids != sorted(set(ids)) or actual['next_id'] != (ids[-1] + 1 if ids else 1):
        errors.append('prime_minister: ordered unique event IDs required')
    for cid, seat in config.items():
        event = latest.get(cid)
        expected = event['after'] if event else seat['initial_holder']
        if actual['holders'][cid] != expected:
            errors.append('prime_minister: holder does not match tenure history')
        appointment = ({'candidate_id': event['after'], 'day': event['day']}
                       if event and event['after'] is not None else None)
        record = actual['appointments'].get(cid)
        if record != appointment or (record is not None and type(record['day']) is not int):
            errors.append('prime_minister: current appointment record mismatch')
    return errors


def change_prime_minister(state, action, candidate_id=None):
    from engine.core import _require
    _require(state)
    country = state['control']['player_country_id']
    if country not in definition(state['scenario']):
        raise ValueError('Nessun incarico di capo del governo configurato per questo paese.')
    if type(action) is not str or action not in ('appoint', 'dismiss', 'replace'):
        raise ValueError('Azione del premier non valida.')
    before = state['prime_minister']['holders'][country]
    if action == 'dismiss':
        if candidate_id is not None or before is None:
            raise ValueError('La revoca richiede un premier in carica e nessun candidato.')
    else:
        if type(candidate_id) is not str:
            raise ValueError('ID candidato testuale richiesto.')
        candidate = state['scenario'].get('cabinet', {}).get('candidates', {}).get(candidate_id)
        if candidate is None or candidate['country_id'] != country:
            raise ValueError('Candidato del roster domestico richiesto.')
        if action == 'appoint' and before is not None:
            raise ValueError('Incarico già assegnato: usa la sostituzione contestuale o la revoca.')
        if action == 'replace' and (before is None or before == candidate_id):
            raise ValueError('La sostituzione richiede un premier in carica e un candidato diverso.')
    result = deepcopy(state)
    office = result['prime_minister']
    office['holders'][country] = candidate_id
    if candidate_id is None:
        office['appointments'].pop(country, None)
    else:
        office['appointments'][country] = {'candidate_id': candidate_id, 'day': state['clock']['days_elapsed']}
    office['history'].append({'id': office['next_id'], 'country_id': country, 'action': action,
                              'before': before, 'after': candidate_id, 'day': state['clock']['days_elapsed']})
    office['next_id'] += 1
    while len(office['history']) > HISTORY_LIMIT:
        latest = {e['country_id']: e['id'] for e in office['history']}
        index = next(i for i, e in enumerate(office['history']) if latest[e['country_id']] != e['id'])
        office['history'].pop(index)
    _require(result)
    return result


def appoint_prime_minister(state, candidate_id):
    return change_prime_minister(state, 'appoint', candidate_id)


def dismiss_prime_minister(state):
    return change_prime_minister(state, 'dismiss')


def replace_prime_minister(state, candidate_id):
    return change_prime_minister(state, 'replace', candidate_id)


def government_report(state):
    """Read-only institutional overview, not a transfer of royal competencies."""
    from engine.politics import governance
    from engine.cabinet import current_holder
    from engine.programs import rules_for
    countries = {}
    for cid, seat in definition(state['scenario']).items():
        portfolios = {}
        for mid, m in governance(state['scenario'])['ministers'].items():
            if m['country_id'] != cid:
                continue
            reviews = state['politics']['reviews'][mid]
            event = next((e for e in reversed(state['politics']['history']) if e['minister_id'] == mid), None)
            portfolios[mid] = {'name': m['name'], 'holder': current_holder(state, mid),
                               'kind': m['kind'], 'plan_id': m['plan_id'],
                               'program': rules_for(state['scenario'], mid, current_holder(state, mid)),
                               'controls': deepcopy(state['public_controls'][m['kind']][m['plan_id']]),
                               'next_review_day': reviews + m['review_interval_days'] if reviews else 1,
                               'latest_decision': deepcopy(event)}
        countries[cid] = {'title': seat['title'], 'holder': state['prime_minister']['holders'][cid],
                          'appointment': deepcopy(state['prime_minister']['appointments'].get(cid)),
                          'history': [deepcopy(e) for e in state['prime_minister']['history'] if e['country_id'] == cid],
                          'portfolios': portfolios, 'treasury': deepcopy(state['treasury'].get(cid)),
                          'political_account': deepcopy(state['politics']['countries'].get(cid))}
    return {'day': state['clock']['days_elapsed'], 'date': state['clock']['date'], 'countries': countries}


def preview_prime_minister(state, candidate_id):
    from engine.public_controls import public_control_basis
    proposed = appoint_prime_minister(state, candidate_id)
    return {'basis': public_control_basis(state, [{'prime_minister': candidate_id}]),
            'capital_cost': 0, 'government': government_report(proposed)}


def preview_premier_change(state, action, candidate_id=None):
    from engine.public_controls import public_control_basis
    proposed = change_prime_minister(state, action, candidate_id)
    return {'basis': public_control_basis(state, [{'premier_action': action, 'candidate_id': candidate_id}]),
            'capital_cost': 0, 'government': government_report(proposed)}
