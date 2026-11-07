"""Royal proposals and deterministic voluntary party responses; no confidence vote."""
from copy import deepcopy


def initialize_coalition():
    return {'next_id': 1, 'proposals': {}, 'agreements': {}, 'monitoring': {}}


def definition(scenario):
    return scenario.get('coalition_rules', {})


def validate_coalition_definition(scenario):
    errors = []
    for cid, rules in definition(scenario).items():
        chamber = scenario.get('parliaments', {}).get(cid)
        if chamber is None or cid not in scenario.get('premiership', {}):
            errors.append('coalition_rules: configured parliament and premiership required')
            continue
        if set(rules['parties']) != set(chamber['parties']):
            errors.append('coalition_rules: exact chamber parties required')
        for topic in rules['topics'].values():
            labels = [label.strip().casefold() for label in topic['options'].values()]
            if not topic['label'].strip() or any(not label for label in labels) or len(labels) != len(set(labels)):
                errors.append('coalition_rules: nonblank distinct option labels required')
        for party in rules['parties'].values():
            for topic, options in party['requirements'].items():
                if topic not in rules['topics'] or set(options) - set(rules['topics'].get(topic, {}).get('options', {})):
                    errors.append('coalition_rules: known topics and allowed options required')
    return errors


def _terms(rules, parties, terms):
    if (type(parties) is not list or not parties or any(type(p) is not str for p in parties)
            or len(parties) != len(set(parties)) or set(parties) - set(rules['parties'])):
        raise ValueError('Seleziona partiti domestici distinti, almeno uno.')
    if type(terms) is not dict or set(terms) != set(rules['topics']):
        raise ValueError('Indica esattamente tutti gli indirizzi programmatici dichiarati.')
    if any(type(value) is not str or value not in rules['topics'][topic]['options'] for topic, value in terms.items()):
        raise ValueError('Opzione programmatica non valida.')


def responses(scenario, cid, parties, terms):
    rules = definition(scenario)[cid]
    _terms(rules, parties, terms)
    result = {}
    for pid in sorted(parties):
        reasons = []
        for topic, allowed in sorted(rules['parties'][pid]['requirements'].items()):
            if terms[topic] not in allowed:
                reasons.append({'topic': topic, 'proposed': terms[topic], 'allowed': sorted(allowed)})
        result[pid] = {'accepted': not reasons, 'unmet': reasons}
    return result


def _office_event(state, cid):
    return next((e for e in reversed(state['prime_minister']['history']) if e['country_id'] == cid), None)


def _describe(state, cid, record):
    if record is None:
        return None
    decisions = responses(state['scenario'], cid, record['parties'], record['terms'])
    seats = state['parliament']['seats'][cid]
    support = sum(seats[pid] for pid, d in decisions.items() if d['accepted'])
    event = _office_event(state, cid)
    current = (state['prime_minister']['holders'][cid] == record['premier_id']
               and (event['id'] if event else 0) == record['premier_event_id'])
    return {'record': deepcopy(record), 'decisions': decisions, 'accepted_seats': support,
            'over_half': support > state['scenario']['parliaments'][cid]['total_seats'] // 2,
            'current_premier': current}


def coalition_report(state):
    countries = {}
    for cid in definition(state['scenario']):
        agreement = _describe(state, cid, state['coalition']['agreements'].get(cid))
        countries[cid] = {'proposal': _describe(state, cid, state['coalition']['proposals'].get(cid)),
                          'agreement': agreement,
                          'current_support_seats': agreement['accepted_seats'] if agreement and agreement['current_premier'] else 0}
    from engine.commitments import monitoring_report
    for cid, country in countries.items():
        country['monitoring'] = monitoring_report(state, cid)
        if country['agreement'] and country['agreement']['current_premier'] and country['monitoring']:
            country['current_support_seats'] = sum(state['parliament']['seats'][cid][pid] for pid, p in country['monitoring']['parties'].items() if p['status'] != 'withdrawn')
    return {'day': state['clock']['days_elapsed'], 'countries': countries}


def propose_coalition(state, parties, terms):
    from engine.core import _require
    _require(state)
    cid = state['control']['player_country_id']
    if cid not in definition(state['scenario']):
        raise ValueError('Condizioni di coalizione non configurate per il tuo paese.')
    holder, event = state['prime_minister']['holders'][cid], _office_event(state, cid)
    if holder is None:
        raise ValueError('Nomina un premier prima di proporre il suo accordo di sostegno.')
    decisions = responses(state['scenario'], cid, parties, terms)
    record = {'id': state['coalition']['next_id'], 'day': state['clock']['days_elapsed'],
              'premier_id': holder, 'premier_event_id': event['id'] if event else 0,
              'parties': sorted(parties), 'terms': dict(sorted(terms.items()))}
    result = deepcopy(state)
    result['coalition']['next_id'] += 1
    result['coalition']['proposals'][cid] = record
    if any(d['accepted'] for d in decisions.values()):
        result['coalition']['agreements'][cid] = deepcopy(record)
        from engine.commitments import initialize_monitoring
        initialize_monitoring(result, cid)
    _require(result)
    return result


def validate_coalition(state):
    rules, actual = definition(state['scenario']), state['coalition']
    errors, records = [], {}
    if type(actual['next_id']) is not int:
        errors.append('coalition: strict integer counter required')
    for collection in ('proposals', 'agreements'):
        for cid, record in actual[collection].items():
            if cid not in rules or cid != state['control']['player_country_id']:
                errors.append('coalition: only configured domestic proposals allowed')
                continue
            if (any(type(record[k]) is not int for k in ('id', 'day', 'premier_event_id'))
                    or record['day'] > state['clock']['days_elapsed']
                    or record['premier_event_id'] >= state['prime_minister']['next_id']):
                errors.append('coalition: invalid ID/day/tenure reference')
            candidate = state['scenario']['cabinet']['candidates'].get(record['premier_id'])
            if candidate is None or candidate['country_id'] != cid:
                errors.append('coalition: domestic premier required')
            event = next((e for e in state['prime_minister']['history'] if e['id'] == record['premier_event_id']), None)
            if event is not None:
                if event['country_id'] != cid or event['after'] != record['premier_id'] or event['day'] > record['day']:
                    errors.append('coalition: inconsistent premier tenure')
                successor = next((e for e in state['prime_minister']['history'] if e['country_id'] == cid and e['id'] > event['id']), None)
                if successor and successor['day'] < record['day']:
                    errors.append('coalition: proposal after referenced tenure ended')
            elif record['premier_event_id'] == 0:
                first = next((e for e in state['prime_minister']['history'] if e['country_id'] == cid), None)
                if record['premier_id'] != state['scenario']['premiership'][cid]['initial_holder'] or (first and first['day'] < record['day']):
                    errors.append('coalition: inconsistent initial tenure')
            elif state['prime_minister']['history'] and state['prime_minister']['history'][0]['id'] <= record['premier_event_id']:
                errors.append('coalition: missing retained tenure reference')
            try:
                decisions = responses(state['scenario'], cid, record['parties'], record['terms'])
                if record['parties'] != sorted(record['parties']):
                    errors.append('coalition: canonical party ordering required')
                if collection == 'agreements' and not any(d['accepted'] for d in decisions.values()):
                    errors.append('coalition: agreement needs voluntary acceptance')
            except ValueError as error:
                errors.append(str(error))
            if record['id'] in records and records[record['id']] != (cid, record):
                errors.append('coalition: conflicting record ID')
            records[record['id']] = (cid, record)
    if actual['next_id'] != max(records, default=0) + 1:
        errors.append('coalition: counter must follow latest proposal')
    for cid, agreement in actual['agreements'].items():
        proposal = actual['proposals'].get(cid)
        if proposal is None or agreement['id'] > proposal['id'] or agreement['day'] > proposal['day']:
            errors.append('coalition: agreement requires latest-or-later proposal')
    for cid, proposal in actual['proposals'].items():
        if cid not in rules:
            continue
        try:
            accepted = any(d['accepted'] for d in responses(state['scenario'], cid, proposal['parties'], proposal['terms']).values())
            agreement = actual['agreements'].get(cid)
            if accepted and agreement != proposal:
                errors.append('coalition: latest accepted proposal must be agreement')
            if not accepted and agreement and agreement['id'] >= proposal['id']:
                errors.append('coalition: rejected proposal cannot replace agreement')
        except ValueError:
            pass
    return errors


def preview_coalition(state, parties, terms):
    from engine.public_controls import public_control_basis
    proposed = propose_coalition(state, parties, terms)
    return {'basis': public_control_basis(state, [{'coalition_parties': sorted(parties), 'terms': terms}]),
            'capital_cost': 0, 'coalition': coalition_report(proposed)}
