"""Observed delivery constraints, not counterfactual blame or political rules."""
from copy import deepcopy

LOSSES = ('limit', 'stock', 'lot', 'disabled', 'budget', 'cash')
COUNTERS = ('observations', 'no_need_days', 'need', 'delivered', *LOSSES)


def empty_totals():
    return {key: 0 for key in COUNTERS}


def initialize_delivery_audit(scenario):
    return {mid: {did: {'totals': empty_totals(), 'last': None} for did in policy['deliveries']}
            for mid, policy in scenario.get('public_distribution', {}).items()}


def breakdown(snapshot, delivery, reserve):
    """Ordered, disjoint accounting of one contract's opportunity; not a causal forecast."""
    need = snapshot['shortfall']
    limited = min(need, delivery['daily_limit'])
    stocked = min(limited, max(0, snapshot['stock'] - reserve))
    lot, fee = delivery['lot_size'], delivery['fee_per_lot']
    rounded = stocked // lot * lot
    active = rounded if snapshot['enabled'] else 0
    budgeted = min(active, snapshot['budget_remaining'] // fee * lot) if fee else active
    funded = min(budgeted, snapshot['cash_remaining'] // fee * lot) if fee else budgeted
    return {'observations': 1, 'no_need_days': int(need == 0), 'need': need, 'delivered': funded,
            'limit': need - limited, 'stock': limited - stocked, 'lot': stocked - rounded,
            'disabled': rounded - active, 'budget': active - budgeted, 'cash': budgeted - funded}


def observe_delivery(state, mid, did, *, stock, enabled, budget, cash, shortfall, quantity, paid):
    snapshot = {'day': state['clock']['days_elapsed'] + 1, 'stock': stock, 'enabled': enabled,
                'budget_remaining': budget, 'cash_remaining': cash, 'shortfall': shortfall,
                'quantity': quantity, 'paid': paid}
    policy = state['scenario']['public_distribution'][mid]
    delivery = policy['deliveries'][did]
    parts = breakdown(snapshot, delivery, policy['reserves'][delivery['resource_id']])
    if parts['delivered'] != quantity:
        raise ValueError('Delivery audit must observe the native allocator without changing its result')
    record = state['delivery_audit'][mid][did]
    for key, value in parts.items():
        record['totals'][key] += value
    record['last'] = snapshot


def outcome_baseline(state, criterion):
    policy = state['scenario']['public_distribution'][criterion['plan_id']]
    return {did: deepcopy(state['delivery_audit'][criterion['plan_id']][did]['totals'])
            for did, delivery in policy['deliveries'].items() if delivery['resource_id'] == criterion['resource_id']}


def outcome_explanation(state, criterion, baseline, start, end):
    actual = state['delivery_audit'][criterion['plan_id']]
    return {'start_day': start, 'end_day': end,
            'deliveries': {did: {'totals': {key: actual[did]['totals'][key] - totals[key] for key in COUNTERS},
                                 'last': deepcopy(actual[did]['last'])} for did, totals in baseline.items()}}


def _totals_errors(totals, observations, daily_need):
    if (set(totals) != set(COUNTERS) or any(type(v) is not int or v < 0 for v in totals.values())):
        return ['delivery_audit: exact nonnegative integer counters required']
    if (totals['observations'] != observations or totals['no_need_days'] > observations
            or totals['need'] < observations - totals['no_need_days']
            or totals['need'] > (observations - totals['no_need_days']) * daily_need
            or totals['need'] != totals['delivered'] + sum(totals[key] for key in LOSSES)):
        return ['delivery_audit: inconsistent opportunity accounting']
    return []


def _snapshot_errors(snapshot, delivery, policy, day):
    errors = []
    if (snapshot is None or snapshot['day'] != day or type(snapshot['enabled']) is not bool
            or any(type(v) is not int or v < 0 for k, v in snapshot.items() if k != 'enabled')):
        return ['delivery_audit: invalid snapshot types/day']
    parts = breakdown(snapshot, delivery, policy['reserves'][delivery['resource_id']])
    if (parts['delivered'] != snapshot['quantity']
            or snapshot['paid'] != snapshot['quantity'] // delivery['lot_size'] * delivery['fee_per_lot']):
        errors.append('delivery_audit: snapshot does not match allocator')
    return errors


def validate_delivery_audit(state):
    config, actual = state['scenario'].get('public_distribution', {}), state['delivery_audit']
    if set(actual) != set(config) or any(set(actual[mid]) != set(policy['deliveries']) for mid, policy in config.items()):
        return ['delivery_audit: exact plan/delivery IDs required']
    if set(state['distributions']) != set(config) or any(set(state['distributions'][mid]['deliveries']) != set(policy['deliveries']) for mid, policy in config.items()):
        return ['delivery_audit: exact financial ledger IDs required']
    errors, days = [], state['clock']['days_elapsed']
    for mid, policy in config.items():
        opening = None
        prior_paid = 0
        next_stocks, next_needs = {}, {}
        for did, delivery in sorted(policy['deliveries'].items()):
            record = actual[mid][did]
            ledger = state['distributions'][mid]['deliveries'][did]
            need = state['scenario']['economic_actors'][delivery['household_id']]['daily_consumption'][delivery['resource_id']]
            errors.extend(_totals_errors(record['totals'], days, need))
            if record['totals']['delivered'] != ledger['quantity']:
                errors.append('delivery_audit: cumulative delivered quantity mismatch')
            if days == 0:
                if record['last'] is not None or any(record['totals'].values()):
                    errors.append('delivery_audit: empty initial observation required')
                continue
            errors.extend(_snapshot_errors(record['last'], delivery, policy, days))
            snapshot = record['last']
            if snapshot is not None:
                observed_opening = (snapshot['budget_remaining'] + prior_paid, snapshot['cash_remaining'] + prior_paid)
                if opening is not None and observed_opening != opening:
                    errors.append('delivery_audit: inconsistent captured funding envelope')
                opening = observed_opening
                rid, recipient = delivery['resource_id'], delivery['household_id']
                if rid in next_stocks and snapshot['stock'] != next_stocks[rid]:
                    errors.append('delivery_audit: inconsistent sequential reserve observations')
                if (recipient, rid) in next_needs and snapshot['shortfall'] != next_needs[(recipient, rid)]:
                    errors.append('delivery_audit: inconsistent sequential household need')
                next_stocks[rid] = snapshot['stock'] - snapshot['quantity']
                next_needs[(recipient, rid)] = snapshot['shortfall'] - snapshot['quantity']
                prior_paid += snapshot['paid']
                if (snapshot['quantity'] != ledger['last_quantity'] or snapshot['paid'] != ledger['last_paid']
                        or snapshot['shortfall'] != ledger['last_shortfall'] or snapshot['shortfall'] > need
                        or snapshot['budget_remaining'] > policy['daily_budget']):
                    errors.append('delivery_audit: latest ledger/context mismatch')
                for key, value in breakdown(snapshot, delivery, policy['reserves'][delivery['resource_id']]).items():
                    if record['totals'][key] < value:
                        errors.append('delivery_audit: cumulative counters below latest observation')
    return errors


def validate_window(state, criterion, explanation, start, end, actual_quantity):
    policy = state['scenario']['public_distribution'][criterion['plan_id']]
    expected = {did for did, d in policy['deliveries'].items() if d['resource_id'] == criterion['resource_id']}
    if (explanation is None or explanation['start_day'] != start or explanation['end_day'] != end
            or type(explanation['start_day']) is not int or type(explanation['end_day']) is not int
            or set(explanation['deliveries']) != expected):
        return ['delivery_audit: exact observed window/deliveries required']
    errors, delivered = [], 0
    for did, record in explanation['deliveries'].items():
        delivery = policy['deliveries'][did]
        need = state['scenario']['economic_actors'][delivery['household_id']]['daily_consumption'][delivery['resource_id']]
        errors.extend(_totals_errors(record['totals'], end - start + 1, need))
        errors.extend(_snapshot_errors(record['last'], delivery, policy, end))
        delivered += record['totals']['delivered']
        cumulative = state['delivery_audit'][criterion['plan_id']][did]['totals']
        if any(value > cumulative[key] for key, value in record['totals'].items()):
            errors.append('delivery_audit: window exceeds cumulative observations')
        if record['last'] is not None and record['last']['quantity'] > record['totals']['delivered']:
            errors.append('delivery_audit: window smaller than latest delivery')
    if delivered != actual_quantity:
        errors.append('delivery_audit: window does not reconcile with commitment outcome')
    return errors



def validate_outcome_baseline(state, criterion, baseline, day):
    current = outcome_baseline(state, criterion)
    if set(baseline) != set(current):
        return ['commitments: exact diagnostic delivery IDs required']
    errors = []
    policy = state['scenario']['public_distribution'][criterion['plan_id']]
    for did, values in baseline.items():
        delivery = policy['deliveries'][did]
        need = state['scenario']['economic_actors'][delivery['household_id']]['daily_consumption'][criterion['resource_id']]
        errors.extend(_totals_errors(values, day, need))
        if any(type(v) is not int or v > current[did][key] for key, v in values.items()):
            errors.append('commitments: invalid cumulative diagnostics baseline')
    return errors

def delivery_audit_report(state):
    countries = {c['id']: c['name'] for c in state['scenario']['countries']}
    plans = {}
    for mid, policy in state['scenario'].get('public_distribution', {}).items():
        cid = state['scenario']['ministries'][mid]['country_id']
        plans[mid] = {'country_id': cid, 'country_name': countries[cid],
                      'deliveries': {did: {'resource_id': d['resource_id'], 'household_id': d['household_id'],
                                           **deepcopy(state['delivery_audit'][mid][did])}
                                     for did, d in policy['deliveries'].items()}}
    return {'day': state['clock']['days_elapsed'], 'plans': plans}
