"""Observed commitments, warnings and withdrawal; never a confidence vote."""
from copy import deepcopy
from engine.delivery_audit import outcome_baseline, outcome_explanation, validate_window, validate_outcome_baseline


def definition(scenario):
    return scenario.get('coalition_commitments', {})


def validate_commitment_definition(scenario):
    from engine.public_controls import DOMAINS, controlled_provinces
    errors = []
    provinces = {p['id']: p for p in scenario['provinces']}
    for cid, rules in definition(scenario).items():
        coalition = scenario.get('coalition_rules', {}).get(cid)
        if coalition is None:
            errors.append('commitments: coalition rules required')
            continue
        if any(type(rules[k]) is not int for k in ('review_interval_days', 'grace_days')):
            errors.append('commitments: strict integer timing required')
        if set(rules['criteria']) != set(coalition['topics']):
            errors.append('commitments: exact topic coverage required')
        for tid, options in rules['criteria'].items():
            if tid not in coalition['topics'] or set(options) != set(coalition['topics'][tid]['options']):
                errors.append('commitments: exact option coverage required')
            for criterion in options.values():
                kind = criterion['domain'] if criterion['kind'] == 'policy' else 'distribution'
                key = criterion['plan_id']
                if key not in scenario.get(DOMAINS[kind], {}):
                    errors.append('commitments: known plan required')
                    continue
                if any(provinces[p]['sovereign_country_id'] != cid for p in controlled_provinces(scenario, kind, key)):
                    errors.append('commitments: domestic plan required')
                if criterion['kind'] == 'distribution':
                    policy = scenario['public_distribution'][key]
                    resources = {d['resource_id'] for d in policy['deliveries'].values()}
                    if criterion['resource_id'] not in resources or type(criterion['minimum']) is not int:
                        errors.append('commitments: delivered resource and strict integer target required')
    return errors


def _criteria(state, cid, agreement):
    rules = definition(state['scenario'])[cid]
    return {tid: rules['criteria'][tid][oid] for tid, oid in agreement['terms'].items()}


def _quantity(state, criterion):
    return state['distributions'][criterion['plan_id']]['distributed'][criterion['resource_id']]


def initialize_monitoring(state, cid):
    if cid not in definition(state['scenario']):
        return
    from engine.coalition import responses
    agreement = state['coalition']['agreements'][cid]
    criteria = _criteria(state, cid, agreement)
    decisions = responses(state['scenario'], cid, agreement['parties'], agreement['terms'])
    state['coalition']['monitoring'][cid] = {
        'agreement_id': agreement['id'], 'start_day': agreement['day'], 'last_review_day': agreement['day'],
        'baselines': {tid: _quantity(state, c) for tid, c in criteria.items() if c['kind'] == 'distribution'},
        'diagnostic_baselines': {tid: outcome_baseline(state, c) for tid, c in criteria.items() if c['kind'] == 'distribution'},
        'parties': {pid: {'status': 'supporting', 'warning_day': None, 'withdrawn_day': None, 'checks': {}}
                    for pid, d in decisions.items() if d['accepted']}}


def _active(state, cid, agreement):
    from engine.coalition import _office_event
    event = _office_event(state, cid)
    return (state['prime_minister']['holders'][cid] == agreement['premier_id']
            and (event['id'] if event else 0) == agreement['premier_event_id'])


def review_commitments_day(state):
    day = state['clock']['days_elapsed']
    for cid, monitor in state['coalition']['monitoring'].items():
        agreement = state['coalition']['agreements'][cid]
        rules = definition(state['scenario'])[cid]
        if not _active(state, cid, agreement) or day != monitor['last_review_day'] + rules['review_interval_days']:
            continue
        criteria = _criteria(state, cid, agreement)
        checks = {}
        for tid, c in criteria.items():
            explanation = None
            if c['kind'] == 'policy':
                actual = state['public_controls'][c['domain']][c['plan_id']]['enabled']
                required = c['enabled']
                met = actual == required
            else:
                actual = _quantity(state, c) - monitor['baselines'][tid]
                required = c['minimum']
                met = actual >= required
                explanation = outcome_explanation(state, c, monitor['diagnostic_baselines'][tid], monitor['last_review_day']+1, day)
                monitor['baselines'][tid] = _quantity(state, c)
                monitor['diagnostic_baselines'][tid] = outcome_baseline(state, c)
            checks[tid] = {'kind': c['kind'], 'actual': actual, 'required': required, 'met': met, 'explanation': explanation}
        for pid, party in monitor['parties'].items():
            topics = state['scenario']['coalition_rules'][cid]['parties'][pid]['requirements']
            party['checks'] = {tid: deepcopy(checks[tid]) for tid in topics}
            if party['status'] == 'withdrawn':
                continue
            if all(check['met'] for check in party['checks'].values()):
                party['status'], party['warning_day'] = 'supporting', None
            elif party['warning_day'] is None:
                party['status'], party['warning_day'] = 'warned', day
            elif day >= party['warning_day'] + rules['grace_days']:
                party['status'], party['withdrawn_day'] = 'withdrawn', day
        monitor['last_review_day'] = day


def monitoring_report(state, cid):
    monitor = state['coalition']['monitoring'].get(cid)
    if monitor is None:
        return None
    result = deepcopy(monitor)
    rules = definition(state['scenario'])[cid]
    result['active'] = _active(state, cid, state['coalition']['agreements'][cid])
    result['review_interval_days'], result['grace_days'] = rules['review_interval_days'], rules['grace_days']
    result['next_review_day'] = monitor['last_review_day'] + rules['review_interval_days'] if result['active'] else None
    return result


def validate_commitments(state):
    from engine.coalition import responses
    errors = []
    actual = state['coalition']['monitoring']
    expected = set(state['coalition']['agreements']) & set(definition(state['scenario']))
    if set(actual) != expected:
        return ['commitments: exact monitored agreements required']
    day = state['clock']['days_elapsed']
    for cid, monitor in actual.items():
        agreement = state['coalition']['agreements'][cid]
        rules = definition(state['scenario'])[cid]
        if (any(type(monitor[k]) is not int for k in ('agreement_id', 'start_day', 'last_review_day'))
                or monitor['agreement_id'] != agreement['id'] or monitor['start_day'] != agreement['day']
                or not agreement['day'] <= monitor['last_review_day'] <= day
                or (monitor['last_review_day'] - agreement['day']) % rules['review_interval_days']):
            errors.append('commitments: inconsistent agreement/calendar')
        if _active(state, cid, agreement) and day >= monitor['last_review_day'] + rules['review_interval_days']:
            errors.append('commitments: missing scheduled review')
        try:
            criteria = _criteria(state, cid, agreement)
            accepted = {pid for pid, d in responses(state['scenario'], cid, agreement['parties'], agreement['terms']).items() if d['accepted']}
        except (ValueError, KeyError):
            errors.append('commitments: invalid agreement terms')
            continue
        if set(monitor['parties']) != accepted:
            errors.append('commitments: exact accepting parties required')
        outcomes = {tid for tid, c in criteria.items() if c['kind'] == 'distribution'}
        if set(monitor['baselines']) != outcomes:
            errors.append('commitments: exact outcome baselines required')
        for tid, value in monitor['baselines'].items():
            if tid in outcomes and (type(value) is not int or value > _quantity(state, criteria[tid])):
                errors.append('commitments: invalid cumulative baseline')
        if set(monitor['diagnostic_baselines']) != outcomes:
            errors.append('commitments: exact diagnostic baselines required')
        for tid, baseline in monitor['diagnostic_baselines'].items():
            if tid not in outcomes:
                continue
            errors.extend(validate_outcome_baseline(state, criteria[tid], baseline, monitor['last_review_day']))
            if sum(values['delivered'] for values in baseline.values()) != monitor['baselines'].get(tid):
                errors.append('commitments: diagnostics baseline not reconciled')
        observed_topics = {}
        for pid, party in monitor['parties'].items():
            if pid not in accepted:
                continue
            topics = set(state['scenario']['coalition_rules'][cid]['parties'][pid]['requirements'])
            reviewed = monitor['last_review_day'] > monitor['start_day']
            if set(party['checks']) != (topics if reviewed else set()):
                errors.append('commitments: exact latest checks required')
            for tid, check in party['checks'].items():
                if tid not in criteria:
                    errors.append('commitments: unknown check topic')
                    continue
                c = criteria[tid]
                if c['kind'] == 'distribution':
                    errors.extend(validate_window(state, c, check['explanation'], monitor['last_review_day']-rules['review_interval_days']+1, monitor['last_review_day'], check['actual']))
                elif check['explanation'] is not None:
                    errors.append('commitments: outcome explanation attached to policy check')
                if tid in observed_topics and observed_topics[tid] != check:
                    errors.append('commitments: conflicting observations of same topic')
                observed_topics[tid] = check
                if c['kind'] == 'distribution' and check['actual'] > monitor['baselines'].get(tid, 0):
                    errors.append('commitments: observed deliveries exceed closing cumulative baseline')
                required = c['enabled'] if c['kind'] == 'policy' else c['minimum']
                typ = bool if c['kind'] == 'policy' else int
                if (check['kind'] != c['kind'] or type(check['actual']) is not typ
                        or type(check['required']) is not typ or check['required'] != required
                        or check['met'] != (check['actual'] == required if typ is bool else check['actual'] >= required)):
                    errors.append('commitments: inconsistent observation/threshold')
            for value in (party['warning_day'], party['withdrawn_day']):
                if value is not None and (type(value) is not int or not monitor['start_day'] < value <= monitor['last_review_day']
                                          or (value - monitor['start_day']) % rules['review_interval_days']):
                    errors.append('commitments: invalid reaction day')
            if not topics and party['status'] != 'supporting':
                errors.append('commitments: unconditional party cannot fail empty commitments')
            warning, withdrawn = party['warning_day'], party['withdrawn_day']
            met = all(c['met'] for c in party['checks'].values())
            if party['status'] == 'supporting' and (warning is not None or withdrawn is not None or not met):
                errors.append('commitments: inconsistent supporting status')
            if party['status'] == 'warned' and (warning is None or withdrawn is not None or met or monitor['last_review_day'] >= warning + rules['grace_days']):
                errors.append('commitments: inconsistent warning status')
            if party['status'] == 'withdrawn' and (warning is None or withdrawn is None or withdrawn < warning + rules['grace_days']):
                errors.append('commitments: inconsistent withdrawal status')
    return errors
