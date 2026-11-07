"""Finite primary extraction, exact quantities and bounded per-source ledgers."""
from engine.production import units, whole_capacity


def initialize_supply(scenario):
    return {s['id']: {'remaining': units(s['reserve']), 'extracted': 0,
                      'batches': 0, 'last_day_batches': 0}
            for s in scenario.get('primary_sources', [])}


def plan_primary_source(state, source, available, remaining_capacity, incoming, enabled=True):
    """Plan one source within the province's shared, priority-ordered budget."""
    ledger = state['production']
    pid = source['province_id']
    record = state['supply'][source['id']]
    output = units(source['output_per_batch'])
    count = min(whole_capacity(source['batches_per_day_capacity']), record['remaining'] // output) if enabled else 0
    for iid in source['required_infrastructure_ids']:
        count = min(count, remaining_capacity.get(iid, 0))
    for item in source['inputs']:
        count = min(count, available[item['resource_id']] // units(item['amount']))
    for iid in source['required_infrastructure_ids']:
        remaining_capacity[iid] = remaining_capacity.get(iid, 0) - count
    for item in source['inputs']:
        rid, quantity = item['resource_id'], units(item['amount']) * count
        available[rid] -= quantity
        ledger['consumed'][pid][rid] += quantity
    quantity = output * count
    record['remaining'] -= quantity
    record['extracted'] += quantity
    record['batches'] += count
    record['last_day_batches'] = count
    incoming[source['resource_id']] += quantity
    ledger['produced'][pid][source['resource_id']] += quantity


def validate_supply(state):
    expected = initialize_supply(state['scenario'])
    actual = state['supply']
    if set(actual) != set(expected):
        return ['supply: source IDs mismatch']
    errors = []
    for source in state['scenario'].get('primary_sources', []):
        record = actual[source['id']]
        if any(type(value) is not int or value < 0 for value in record.values()):
            errors.append('supply: expected nonnegative integer counters')
            continue
        total, last = record['batches'], record['last_day_batches']
        cap = whole_capacity(source['batches_per_day_capacity'])
        extracted = total * units(source['output_per_batch'])
        if (record['extracted'] != extracted
                or record['remaining'] != units(source['reserve']) - extracted):
            errors.append(f'supply.{source["id"]}: reserve/extraction ledger mismatch')
        if total > cap * state['clock']['days_elapsed'] or last > min(total, cap):
            errors.append(f'supply.{source["id"]}: capacity exceeded')
    return errors
