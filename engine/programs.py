"""Authored economic programmes: bounded policy choices, never personal bonuses."""
from copy import deepcopy


def rules_for(scenario, portfolio_id, candidate_id):
    base = scenario['ministerial_governance']['ministers'][portfolio_id]
    candidate = scenario.get('cabinet', {}).get('candidates', {}).get(candidate_id, {})
    program = candidate.get('programs', {}).get(portfolio_id)
    if program is not None:
        return deepcopy(program)
    return {'label': 'Regole del portafoglio', 'description': 'Profili comuni dello scenario precedente.',
            **{k: deepcopy(base[k]) for k in ('low_stock', 'normal', 'urgent')}}


def historical_settings(scenario, portfolio_id):
    base = scenario['ministerial_governance']['ministers'][portfolio_id]
    values = [base['normal'], base['urgent']]
    for candidate in scenario.get('cabinet', {}).get('candidates', {}).values():
        program = candidate.get('programs', {}).get(portfolio_id)
        if program is not None:
            values.extend((program['normal'], program['urgent']))
    return values


def validate_programs(scenario):
    from engine.public_controls import DOMAINS
    portfolios = scenario['ministerial_governance']['ministers']
    errors = []
    for cid, candidate in scenario['cabinet']['candidates'].items():
        expected = {mid for mid, m in portfolios.items() if m['country_id'] == candidate['country_id']}
        if set(candidate['programs']) != expected:
            errors.append(f'{cid}: exact programmes for all domestic portfolios required')
            continue
        for mid, p in candidate['programs'].items():
            m = portfolios[mid]
            cap = scenario[DOMAINS[m['kind']]][m['plan_id']]['daily_budget']
            if type(p['low_stock']) is not int:
                errors.append(f'{cid}.{mid}: integer stock threshold required')
            for profile in ('normal', 'urgent'):
                s = p[profile]
                if (type(s['enabled']) is not bool or type(s['priority']) is not int
                        or type(s['daily_budget']) is not int or s['daily_budget'] > cap):
                    errors.append(f'{cid}.{mid}: strict settings within immutable budget cap required')
    return errors


def forecast_summary(state, projected):
    """Finite, exact conditional counters over the same simulated horizon."""
    return {
        'date': projected['clock']['date'], 'day': projected['clock']['days_elapsed'],
        'treasury': {cid: {'cash': t['cash'],
                           **{key: t[key] - state['treasury'][cid][key]
                              for key in ('procurement_paid', 'distribution_paid', 'freight_paid')}}
                     for cid, t in projected['treasury'].items()},
        'ministries': {mid: {'stocks': deepcopy(m['stocks']), 'spent': m['spent'] - state['ministries'][mid]['spent']}
                       for mid, m in projected['ministries'].items()},
        'households': {aid: {'unmet': {rid: q - state['actors'][aid]['unmet'][rid] for rid, q in a['unmet'].items()},
                             'public_aid': {rid: q - state['actors'][aid]['public_aid'][rid] for rid, q in a['public_aid'].items()}}
                       for aid, a in projected['actors'].items()
                       if state['scenario']['economic_actors'][aid]['kind'] == 'households'},
        'controls': deepcopy(projected['public_controls']),
        'decisions': [deepcopy(e) for e in projected['politics']['history'] if e['id'] >= state['politics']['next_id']],
        'freight': {'departures': len(projected['public_freight']['orders']) - len(state['public_freight']['orders']),
                    'arrivals': sum(o['status'] == 'delivered' for o in projected['public_freight']['orders'])
                                - sum(o['status'] == 'delivered' for o in state['public_freight']['orders'])}}


def compare_appointment(state, proposed, portfolio_id):
    from engine.core import step_days
    from engine.cabinet import current_holder
    m = state['scenario']['ministerial_governance']['ministers'][portfolio_id]
    last_review = state['politics']['reviews'][portfolio_id]
    through_day = last_review + m['review_interval_days'] if last_review else 1
    days = through_day - state['clock']['days_elapsed']
    # The validated calendar guarantees 1..365, independent of candidate preferences.
    if not 1 <= days <= 365:
        raise ValueError('Orizzonte del prossimo riesame non valido.')
    baseline = step_days(state, days)
    alternative = step_days(proposed, days)
    result = {'days': days, 'through_day': through_day, 'portfolio_id': portfolio_id,
            'baseline_holder': current_holder(state, portfolio_id),
            'proposed_holder': current_holder(proposed, portfolio_id),
            'baseline_program': rules_for(state['scenario'], portfolio_id, current_holder(state, portfolio_id)),
            'proposed_program': rules_for(state['scenario'], portfolio_id, current_holder(proposed, portfolio_id)),
            'baseline': forecast_summary(state, baseline), 'proposed': forecast_summary(state, alternative)}

    # One more scheduled review exposes delayed tradeoffs even for a day-zero nomination.
    # Both branches keep the same timeline: at most 2 * 365 completed days.
    later_baseline = step_days(baseline, m['review_interval_days'])
    later_alternative = step_days(alternative, m['review_interval_days'])
    result['follow_up'] = {**{k: deepcopy(v) for k, v in result.items() if k not in ('baseline', 'proposed')},
                           'days': days + m['review_interval_days'],
                           'through_day': through_day + m['review_interval_days'],
                           'baseline': forecast_summary(state, later_baseline),
                           'proposed': forecast_summary(state, later_alternative)}
    return result
