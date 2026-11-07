"""Explicit scenario-authored ministerial rules; no parliament or sovereign veto limits."""
from copy import deepcopy

HISTORY_LIMIT = 200


def governance(scenario):
    return scenario.get('ministerial_governance', {'countries': {}, 'ministers': {}})


def governed(state, kind, key):
    return any(m['kind'] == kind and m['plan_id'] == key
               for m in governance(state['scenario'])['ministers'].values())


def validate_governance(scenario):
    from engine.public_controls import DOMAINS, controlled_provinces
    from engine.ministries import initialize_ministries
    config = governance(scenario)
    countries = {c['id'] for c in scenario['countries']}
    provinces = {p['id']: p for p in scenario['provinces']}
    stocks = initialize_ministries(scenario)
    errors, seen = [], set()
    if set(config['countries']) - countries:
        errors.append('ministerial_governance: unknown political country')
    for c in config['countries'].values():
        if any(type(v) is not int for v in c.values()):
            errors.append('ministerial_governance: integer capital/cost required')
    for mid, m in config['ministers'].items():
        kind, key = m['kind'], m['plan_id']
        if m['country_id'] not in config['countries']:
            errors.append(f'{mid}: political country required')
        if (kind, key) in seen:
            errors.append(f'{mid}: only one minister per operational plan')
        seen.add((kind, key))
        definition = scenario.get(DOMAINS[kind], {}).get(key)
        monitor = scenario.get('ministries', {}).get(m['monitor_ministry_id'])
        if definition is None or monitor is None:
            errors.append(f'{mid}: existing plan/monitor ministry required')
            continue
        if (monitor['country_id'] != m['country_id']
                or m['resource_id'] not in stocks[m['monitor_ministry_id']]['stocks']):
            errors.append(f'{mid}: domestic monitor and stocked resource required')
        pids = controlled_provinces(scenario, kind, key) + [monitor['province_id']]
        if any(provinces[p]['sovereign_country_id'] != m['country_id']
               or provinces[p]['controller_country_id'] != m['country_id'] for p in pids):
            errors.append(f'{mid}: domestic sovereign/controlled plans required')
        if any(type(m[k]) is not int for k in ('low_stock', 'review_interval_days')):
            errors.append(f'{mid}: integer threshold and review interval required')
        for profile in ('normal', 'urgent'):
            s = m[profile]
            if (type(s['priority']) is not int or type(s['daily_budget']) is not int
                    or s['daily_budget'] > definition['daily_budget']):
                errors.append(f'{mid}: integer settings within original budget cap required')
    return errors


def initialize_politics(scenario):
    config = governance(scenario)
    return {'countries': {cid: {'capital': c['initial_capital'], 'spent': 0, 'cancelled_count': 0}
                          for cid, c in config['countries'].items()},
            'reviews': {mid: 0 for mid in config['ministers']}, 'next_id': 1, 'history': []}


def review_ministers_day(state):
    """Review previous day's available stocks before arrivals and economic phases."""
    config, politics = governance(state['scenario']), state['politics']
    day = state['clock']['days_elapsed'] + 1
    for mid, m in sorted(config['ministers'].items()):
        if (day - 1) % m['review_interval_days']:
            continue
        politics['reviews'][mid] = day
        from engine.programs import rules_for
        from engine.cabinet import current_holder
        rules = rules_for(state['scenario'], mid, current_holder(state, mid))
        observed = state['ministries'][m['monitor_ministry_id']]['stocks'][m['resource_id']]
        profile = 'urgent' if observed < rules['low_stock'] else 'normal'
        control = state['public_controls'][m['kind']][m['plan_id']]
        after = rules[profile]
        if control == after:
            continue
        for event in politics['history']:
            if event['minister_id'] == mid and event['status'] == 'applied':
                event['status'] = 'superseded'
        politics['history'].append({'officeholder_id': current_holder(state, mid), 'id': politics['next_id'], 'minister_id': mid, 'day': day,
                                   'observed_stock': observed, 'profile': profile,
                                   'before': deepcopy(control), 'after': deepcopy(after),
                                   'status': 'applied', 'cancel_day': 0})
        politics['next_id'] += 1
        state['public_controls'][m['kind']][m['plan_id']] = deepcopy(after)
        # Never prune the latest record for any minister: it defines current policy.
        while len(politics['history']) > HISTORY_LIMIT:
            latest = {e['minister_id']: e['id'] for e in politics['history']}
            index = next(i for i, e in enumerate(politics['history']) if latest[e['minister_id']] != e['id'])
            politics['history'].pop(index)


def validate_politics(state):
    from engine.public_controls import initialize_public_controls
    config, p = governance(state['scenario']), state['politics']
    errors = []
    if set(p['countries']) != set(config['countries']) or set(p['reviews']) != set(config['ministers']):
        return ['politics: exact configured country/minister IDs required']
    days = state['clock']['days_elapsed']
    if type(p['next_id']) is not int:
        errors.append('politics: integer next_id required')
    for cid, c in p['countries'].items():
        base = config['countries'][cid]
        if (any(type(v) is not int for v in c.values())
                or c['capital'] + c['spent'] != base['initial_capital']
                or c['spent'] != c['cancelled_count'] * base['cancellation_cost']):
            errors.append(f'politics.{cid}: finite political capital must reconcile')
    for mid, m in config['ministers'].items():
        expected = 0 if days == 0 else 1 + ((days - 1) // m['review_interval_days']) * m['review_interval_days']
        if type(p['reviews'][mid]) is not int or p['reviews'][mid] != expected:
            errors.append(f'politics.{mid}: review calendar mismatch')
    latest, ids, cancelled = {}, [], {cid: 0 for cid in config['countries']}
    defaults = initialize_public_controls(state['scenario'])
    for e in p['history']:
        ids.append(e['id'])
        m = config['ministers'].get(e['minister_id'])
        if m is None:
            errors.append('politics: unknown decision minister')
            continue
        from engine.cabinet import validate_decision_author
        errors.extend(validate_decision_author(state, e))
        from engine.programs import rules_for, historical_settings
        rules = rules_for(state['scenario'], e['minister_id'], e['officeholder_id'])
        allowed = [defaults[m['kind']][m['plan_id']], *historical_settings(state['scenario'], e['minister_id'])]
        expected_profile = 'urgent' if e['observed_stock'] < rules['low_stock'] else 'normal'
        if (any(type(e[k]) is not int for k in ('id', 'day', 'observed_stock', 'cancel_day'))
                or e['day'] > days or (e['day'] - 1) % m['review_interval_days']
                or e['profile'] != expected_profile or e['after'] != rules[e['profile']]
                or e['before'] not in allowed or e['before'] == e['after']):
            errors.append('politics: inconsistent decision/rule/profile')
        for s in (e['before'], e['after']):
            if type(s['priority']) is not int or type(s['daily_budget']) is not int:
                errors.append('politics: strict integer decision settings required')
        if e['status'] == 'cancelled':
            cancelled[m['country_id']] += 1
            if not e['day'] <= e['cancel_day'] <= days:
                errors.append('politics: cancellation calendar mismatch')
        elif e['cancel_day'] != 0:
            errors.append('politics: only cancelled records have cancellation day')
        old = latest.get(e['minister_id'])
        if old and (old['day'] >= e['day'] or old['status'] == 'applied'):
            errors.append('politics: obsolete decisions cannot remain applied')
        latest[e['minister_id']] = e
    if ids != sorted(set(ids)) or p['next_id'] != (ids[-1] + 1 if ids else 1):
        errors.append('politics: ordered unique decision IDs required')
    if p['next_id'] - 1 < len(ids) or (not config['ministers'] and (ids or p['next_id'] != 1)):
        errors.append('politics: decision counter mismatch')
    for cid, count in cancelled.items():
        total = p['countries'][cid]['cancelled_count']
        if (count > total or total >= p['next_id']
                or (len(ids) == p['next_id'] - 1 and count != total)
                or (not any(m['country_id'] == cid for m in config['ministers'].values()) and total)):
            errors.append('politics: cancellation counter mismatch')
    for mid, m in config['ministers'].items():
        e = latest.get(mid)
        expected = defaults[m['kind']][m['plan_id']] if e is None else e['before'] if e['status'] == 'cancelled' else e['after']
        if (e and e['status'] == 'superseded') or state['public_controls'][m['kind']].get(m['plan_id']) != expected:
            errors.append(f'politics.{mid}: current policy does not match latest decision')
    return errors


def cancel_minister_decision(state, decision_id):
    from engine.core import _require
    from engine.public_controls import editable
    _require(state)
    if type(decision_id) is not int or decision_id < 1:
        raise ValueError('ID decisione intero positivo richiesto.')
    event = next((e for e in state['politics']['history'] if e['id'] == decision_id), None)
    if event is None or event['status'] != 'applied':
        raise ValueError('Solo una decisione corrente e non già annullata può essere annullata.')
    m = governance(state['scenario'])['ministers'][event['minister_id']]
    if m['country_id'] != state['control']['player_country_id'] or not editable(state, m['kind'], m['plan_id']):
        raise ValueError('Puoi annullare solo decisioni dei tuoi ministri su piani interni controllati.')
    cost = governance(state['scenario'])['countries'][m['country_id']]['cancellation_cost']
    if state['politics']['countries'][m['country_id']]['capital'] < cost:
        raise ValueError('Capitale politico insufficiente: nessun annullamento applicato.')
    result = deepcopy(state)
    record = next(e for e in result['politics']['history'] if e['id'] == decision_id)
    record.update(status='cancelled', cancel_day=state['clock']['days_elapsed'])
    account = result['politics']['countries'][m['country_id']]
    account['capital'] -= cost
    account['spent'] += cost
    account['cancelled_count'] += 1
    result['public_controls'][m['kind']][m['plan_id']] = deepcopy(event['before'])
    _require(result)
    return result


def preview_minister_cancellation(state, decision_id):
    from engine.directives import preview_day
    from engine.public_controls import public_control_basis
    proposed = cancel_minister_decision(state, decision_id)
    country = state['control']['player_country_id']
    return {'basis': public_control_basis(state, [{'cancel_decision': decision_id}]),
            'cost': state['politics']['countries'][country]['capital'] - proposed['politics']['countries'][country]['capital'],
            'capital_after': proposed['politics']['countries'][country]['capital'],
            'controls': proposed['public_controls'], 'preview': preview_day(proposed)}
