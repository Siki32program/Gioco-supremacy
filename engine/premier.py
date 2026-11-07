"""First head-of-government appointment; dismissal/confidence remain unspecified."""
from copy import deepcopy


def definition(scenario):
    return scenario.get('premiership', {})


def initialize_prime_minister(scenario):
    return {'holders': {cid: c['initial_holder'] for cid, c in definition(scenario).items()},
            'appointments': {}}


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
    errors = []
    for cid, seat in config.items():
        holder, record = actual['holders'][cid], actual['appointments'].get(cid)
        if record is None:
            if holder != seat['initial_holder']:
                errors.append('prime_minister: holder must match initial seat or appointment')
        elif (cid != player or seat['initial_holder'] is not None
              or record['candidate_id'] != holder or type(record['day']) is not int or record['day'] > days):
            errors.append('prime_minister: only one first appointment of own vacant initial seat allowed')
        if holder is not None and (holder not in candidates or candidates[holder]['country_id'] != cid):
            errors.append('prime_minister: domestic roster identity required')
    return errors


def appoint_prime_minister(state, candidate_id):
    from engine.core import _require
    _require(state)
    country = state['control']['player_country_id']
    config = definition(state['scenario'])
    if country not in config:
        raise ValueError('Nessun incarico di capo del governo configurato per questo paese.')
    if type(candidate_id) is not str:
        raise ValueError('ID candidato testuale richiesto.')
    candidate = state['scenario'].get('cabinet', {}).get('candidates', {}).get(candidate_id)
    if candidate is None or candidate['country_id'] != country:
        raise ValueError('Candidato del roster domestico richiesto.')
    if state['prime_minister']['holders'][country] is not None:
        raise ValueError('Primo incarico già assegnato: sostituzione e revoca del premier non ancora implementate.')
    result = deepcopy(state)
    result['prime_minister']['holders'][country] = candidate_id
    result['prime_minister']['appointments'][country] = {'candidate_id': candidate_id, 'day': state['clock']['days_elapsed']}
    _require(result)
    return result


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
                          'portfolios': portfolios, 'treasury': deepcopy(state['treasury'].get(cid)),
                          'political_account': deepcopy(state['politics']['countries'].get(cid))}
    return {'day': state['clock']['days_elapsed'], 'date': state['clock']['date'], 'countries': countries}


def preview_prime_minister(state, candidate_id):
    from engine.public_controls import public_control_basis
    proposed = appoint_prime_minister(state, candidate_id)
    return {'basis': public_control_basis(state, [{'prime_minister': candidate_id}]),
            'capital_cost': 0, 'government': government_report(proposed)}
