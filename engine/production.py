"""Daily whole-batch production with exact integer micro-units.

All lines reserve opening stocks by explicit priority, then stable kind/ID order. Outputs become available
only after all reservations: no same-day cascade or resource creation loops.
"""
from fractions import Fraction

SCALE = 1_000_000


def units(value):
    scaled = Fraction(str(value)) * SCALE
    if scaled < 0 or scaled.denominator != 1:
        raise ValueError('Production quantities require at most six decimal places')
    return int(scaled)


def whole_capacity(value):
    # First production model intentionally supports whole batches, not partial ones.
    return units(value) // SCALE


def initialize_production(scenario):
    resources = sorted(item['id'] for item in scenario['resources'])
    infra = {item['id']: item for item in scenario['infrastructure_types']}
    recipes = {item['id']: item for item in scenario['recipes']}
    for recipe in recipes.values():
        for item in recipe['inputs'] + recipe['outputs']:
            units(item['amount'])
    result = {'scale': SCALE, 'stocks': {}, 'consumed': {}, 'produced': {},
              'batches': {}, 'last_day_batches': {}}
    for province in sorted(scenario['provinces'], key=lambda item: item['id']):
        pid = province['id']
        stocks = {rid: 0 for rid in resources}
        for stock in province['stocks']:
            stocks[stock['resource_id']] = units(stock['amount'])
        result['stocks'][pid] = stocks
        for key in ('consumed', 'produced'):
            result[key][pid] = {rid: 0 for rid in resources}
        for key in ('batches', 'last_day_batches'):
            result[key][pid] = {item['recipe_id']: 0 for item in province['production']}
        for installation in province['infrastructure']:
            units(installation['capacity'])
        for line in province['production']:
            whole_capacity(line['batches_per_day_capacity'])
            for iid in recipes[line['recipe_id']]['required_infrastructure_ids']:
                if infra[iid]['capacity_unit'] != 'lotti/giorno':
                    raise ValueError(f'{iid}: production v1 requires infrastructure unit lotti/giorno')
    return result


def run_production_day(state):
    """Internal dispatcher stage: mutate only the caller-owned copied state."""
    from engine.supply import plan_primary_source
    scenario, economy = state['scenario'], state['production']
    recipes = {item['id']: item for item in scenario['recipes']}
    for province in sorted(scenario['provinces'], key=lambda item: item['id']):
        pid = province['id']
        available = economy['stocks'][pid].copy()
        remaining = {item['infrastructure_id']: whole_capacity(item['capacity'])
                     for item in province['infrastructure']}
        incoming = {rid: 0 for rid in available}
        assignments = scenario.get('enterprise_production', {}).get(pid, {})
        local_actors = {aid: state['actors'][aid] for aid, definition in scenario.get('economic_actors', {}).items()
                        if definition['province_id'] == pid}
        private_available = {aid: record['stocks'].copy() for aid, record in local_actors.items()}
        private_incoming = {aid: {rid: 0 for rid in available} for aid in local_actors}
        cash_available = {aid: record['cash'] for aid, record in local_actors.items()}
        cash_incoming = {aid: 0 for aid in local_actors}
        labor_remaining = {aid: scenario['economic_actors'][aid].get('labor_capacity_per_day', 0)
                           for aid in local_actors}
        for record in local_actors.values():
            record['last_labor_supplied'] = record['last_labor_used'] = 0
        employment = scenario.get('employment', {}).get(pid, {})
        directives = state['directives'][pid]
        jobs = [('primary', source['id'], source) for source in scenario.get('primary_sources', [])
                if source['province_id'] == pid]
        jobs += [('manufacturing', line['recipe_id'], line) for line in province['production']]
        jobs.sort(key=lambda job: (directives[job[0]][job[1]]['priority'],
                                  0 if job[0] == 'primary' else 1, job[1]))
        for kind, rid, line in jobs:
            directive = directives[kind][rid]
            if kind == 'primary':
                plan_primary_source(state, line, available, remaining, incoming, directive['enabled'])
                continue
            recipe = recipes[rid]
            assignment = assignments.get(rid)
            aid = assignment['actor_id'] if assignment else None
            inputs = private_available[aid] if assignment else available
            outputs = private_incoming[aid] if assignment else incoming
            contract = employment.get(rid)
            count = whole_capacity(line['batches_per_day_capacity']) if directive['enabled'] else 0
            if assignment:
                unit_cost = assignment['fee_per_batch'] + (contract['wage_per_batch'] if contract else 0)
                if unit_cost:
                    count = min(count, cash_available[aid] // unit_cost)
            if contract:
                count = min(count, labor_remaining[contract['household_id']] // contract['labor_per_batch'])
            for iid in recipe['required_infrastructure_ids']:
                count = min(count, remaining.get(iid, 0))
            for item in recipe['inputs']:
                count = min(count, inputs[item['resource_id']] // units(item['amount']))
            economy['last_day_batches'][pid][rid] = count
            economy['batches'][pid][rid] += count
            if assignment:
                cost = count * assignment['fee_per_batch']
                recipient = assignment['fee_recipient_id']
                cash_available[aid] -= cost
                cash_incoming[recipient] += cost
                local_actors[aid]['operating_paid'] += cost
                local_actors[recipient]['operating_received'] += cost
                if contract:
                    household_id = contract['household_id']
                    wages = count * contract['wage_per_batch']
                    work = count * contract['labor_per_batch']
                    cash_available[aid] -= wages
                    cash_incoming[household_id] += wages
                    labor_remaining[household_id] -= work
                    local_actors[aid]['wages_paid'] += wages
                    local_actors[aid]['labor_used'] += work
                    local_actors[aid]['last_labor_used'] += work
                    local_actors[household_id]['wages_received'] += wages
                    local_actors[household_id]['labor_supplied'] += work
                    local_actors[household_id]['last_labor_supplied'] += work
            for iid in recipe['required_infrastructure_ids']:
                remaining[iid] = remaining.get(iid, 0) - count
            for item in recipe['inputs']:
                resource = item['resource_id']
                quantity = units(item['amount']) * count
                inputs[resource] -= quantity
                if assignment:
                    local_actors[aid]['production_consumed'][resource] += quantity
                economy['consumed'][pid][resource] += quantity
            for item in recipe['outputs']:
                resource = item['resource_id']
                quantity = units(item['amount']) * count
                outputs[resource] += quantity
                if assignment:
                    local_actors[aid]['production_produced'][resource] += quantity
                economy['produced'][pid][resource] += quantity
        for aid, record in local_actors.items():
            record['stocks'] = {rid: private_available[aid][rid] + private_incoming[aid][rid] for rid in available}
            record['cash'] = cash_available[aid] + cash_incoming[aid]
        economy['stocks'][pid] = {rid: available[rid] + incoming[rid] for rid in available}


def validate_production(state):
    """Reconcile cumulative recipe batches, ledger and stocks, without replay."""
    try:
        initial = initialize_production(state['scenario'])
    except ValueError as error:
        return [str(error)]
    actual = state['production']
    errors = []
    if type(actual['scale']) is not int or actual['scale'] != SCALE:
        errors.append('production.scale: expected integer micro-unit scale')
    recipes = {item['id']: item for item in state['scenario']['recipes']}
    for key in ('stocks', 'consumed', 'produced', 'batches', 'last_day_batches'):
        if set(actual[key]) != set(initial[key]):
            errors.append(f'production.{key}: province IDs mismatch')
            continue
        for pid, expected_map in initial[key].items():
            if set(actual[key][pid]) != set(expected_map):
                errors.append(f'production.{key}.{pid}: resource/recipe IDs mismatch')
            if any(type(n) is not int or n < 0 for n in actual[key][pid].values()):
                errors.append(f'production.{key}.{pid}: expected nonnegative integers')
    if errors:
        return errors
    days = state['clock']['days_elapsed']
    for province in state['scenario']['provinces']:
        pid = province['id']
        consumed = {rid: 0 for rid in initial['stocks'][pid]}
        produced = consumed.copy()
        owned_consumed, owned_produced = consumed.copy(), consumed.copy()
        assignments = state['scenario'].get('enterprise_production', {}).get(pid, {})
        last_infra = {item['infrastructure_id']: 0 for item in province['infrastructure']}
        total_infra = last_infra.copy()
        for line in province['production']:
            rid = line['recipe_id']
            total, last = actual['batches'][pid][rid], actual['last_day_batches'][pid][rid]
            limit = whole_capacity(line['batches_per_day_capacity'])
            if total > days * limit or last > min(total, limit) or (days == 0 and last):
                errors.append(f'production.batches.{pid}.{rid}: exceeds elapsed capacity')
            for iid in recipes[rid]['required_infrastructure_ids']:
                last_infra[iid] = last_infra.get(iid, 0) + last
                total_infra[iid] = total_infra.get(iid, 0) + total
            for direction, target in (('inputs', consumed), ('outputs', produced)):
                for item in recipes[rid][direction]:
                    quantity = units(item['amount']) * total
                    target[item['resource_id']] += quantity
                    if rid in assignments:
                        (owned_consumed if direction == 'inputs' else owned_produced)[item['resource_id']] += quantity
        for source in state['scenario'].get('primary_sources', []):
            if source['province_id'] != pid:
                continue
            record = state['supply'][source['id']]
            for item in source['inputs']:
                consumed[item['resource_id']] += units(item['amount']) * record['batches']
            produced[source['resource_id']] += record['extracted']
            for iid in source['required_infrastructure_ids']:
                last_infra[iid] = last_infra.get(iid, 0) + record['last_day_batches']
                total_infra[iid] = total_infra.get(iid, 0) + record['batches']
        for installation in province['infrastructure']:
            iid, capacity = installation['infrastructure_id'], whole_capacity(installation['capacity'])
            if last_infra[iid] > capacity or total_infra[iid] > capacity * days:
                errors.append(f'production.{pid}.{iid}: shared infrastructure capacity exceeded')
        for order in state.get('transport', {}).get('orders', []):
            rid = order['resource_id']
            if order['origin'] == pid:
                initial['stocks'][pid][rid] -= order['quantity']
            if order['destination'] == pid and order['status'] == 'delivered':
                initial['stocks'][pid][rid] += order['quantity']
        venue = state['market']['venues'].get(pid)
        if venue:
            for rid in venue['stock']:
                initial['stocks'][pid][rid] += venue['bought'][rid] - venue['sold'][rid]
        for rid, opening in initial['stocks'][pid].items():
            if (actual['consumed'][pid][rid] != consumed[rid]
                    or actual['produced'][pid][rid] != produced[rid]
                    or actual['stocks'][pid][rid] != opening - consumed[rid] + produced[rid] + owned_consumed[rid] - owned_produced[rid]):
                errors.append(f'production.{pid}.{rid}: stock/recipe ledger mismatch')
    return errors
