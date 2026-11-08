"""Local in-kind relief from finite reserves, with funded delivery contracts."""
from engine.delivery_audit import observe_delivery
from engine.fiscal import collect_actor_taxes
from engine.public_controls import ordered_public_plans


def initialize_distributions(scenario):
    return {mid: {'distributed': {r['id']: 0 for r in scenario['resources']},
                  'spent': 0, 'last_spent': 0,
                  'deliveries': {did: {k: 0 for k in ('quantity', 'paid', 'last_quantity', 'last_paid', 'last_shortfall')}
                                 for did in policy['deliveries']}}
            for mid, policy in scenario.get('public_distribution', {}).items()}


def choose_relief(available, lot_size, fee_per_lot, budget):
    lots = available // lot_size
    if fee_per_lot:
        lots = min(lots, budget // fee_per_lot)
    return lots * lot_size, lots * fee_per_lot


def distribute_day(state):
    """After private essential purchases, before consumption. No arrears catch-up.

    Ministry and delivery IDs are explicit deterministic priority. Budget is
    captured once per ministry; provider tax does not replenish its gross ceiling.
    A declared zero service fee is allowed, never an implicit free-service default.
    """
    for mid, policy in ordered_public_plans(state, 'distribution'):
        record = state['distributions'][mid]
        ministry = state['ministries'][mid]
        country = state['scenario']['ministries'][mid]['country_id']
        treasury = state['treasury'][country]
        control = state['public_controls']['distribution'][mid]
        opening_budget, opening_cash = control['daily_budget'], treasury['cash']
        remaining = min(opening_budget, opening_cash)
        record['last_spent'] = 0
        for did, delivery in sorted(policy['deliveries'].items()):
            ledger = record['deliveries'][did]
            ledger['last_quantity'] = ledger['last_paid'] = 0
            aid, rid = delivery['household_id'], delivery['resource_id']
            household = state['actors'][aid]
            need = state['scenario']['economic_actors'][aid]['daily_consumption'][rid]
            shortfall = max(0, need - household['stocks'][rid])
            ledger['last_shortfall'] = shortfall
            available = min(shortfall, delivery['daily_limit'],
                            max(0, ministry['stocks'][rid] - policy['reserves'][rid]))
            if not control['enabled']:
                available = 0
            quantity, fee = choose_relief(available, delivery['lot_size'], delivery['fee_per_lot'], remaining)
            observe_delivery(state, mid, did, stock=ministry['stocks'][rid], enabled=control['enabled'],
                             budget=opening_budget-record['last_spent'], cash=opening_cash-record['last_spent'],
                             shortfall=shortfall, quantity=quantity, paid=fee)
            if not quantity:
                continue
            provider = state['actors'][delivery['provider_id']]
            ministry['stocks'][rid] -= quantity
            record['distributed'][rid] += quantity
            household['stocks'][rid] += quantity
            household['public_aid'][rid] += quantity
            treasury['cash'] -= fee
            treasury['distribution_paid'] += fee
            remaining -= fee
            provider['cash'] += fee
            provider['distribution_received'] += fee
            record['spent'] += fee
            record['last_spent'] += fee
            ledger['quantity'] += quantity
            ledger['paid'] += fee
            ledger['last_quantity'] = quantity
            ledger['last_paid'] = fee
            collect_actor_taxes(state, delivery['provider_id'])


def validate_distributions(state):
    definitions = state['scenario'].get('public_distribution', {})
    actual = state['distributions']
    if set(actual) != set(definitions) or set(state['ministries']) != set(state['scenario'].get('ministries', {})):
        return ['distributions: ministry IDs mismatch']
    resources = {r['id'] for r in state['scenario']['resources']}
    errors = []
    for mid, record in actual.items():
        if set(record['distributed']) != resources or set(record['deliveries']) != set(definitions[mid]['deliveries']):
            errors.append(f'distributions.{mid}: resource/delivery IDs mismatch')
        values = [record['spent'], record['last_spent'], *record['distributed'].values()]
        values += [v for delivery in record['deliveries'].values() for v in delivery.values()]
        if any(type(v) is not int or v < 0 for v in values):
            errors.append(f'distributions.{mid}: nonnegative JSON integers required')
    if errors:
        return errors
    received = {aid: {rid: 0 for rid in resources} for aid in state['actors']}
    fees = {aid: 0 for aid in state['actors']}
    days = state['clock']['days_elapsed']
    for mid, record in actual.items():
        policy = definitions[mid]
        quantities = {rid: 0 for rid in resources}
        total = last_total = 0
        for did, ledger in record['deliveries'].items():
            delivery = policy['deliveries'][did]
            aid, rid = delivery['household_id'], delivery['resource_id']
            need = state['scenario']['economic_actors'][aid]['daily_consumption'][rid]
            lot, fee = delivery['lot_size'], delivery['fee_per_lot']
            q, paid, last_q, last_paid, shortfall = (ledger[k] for k in ('quantity', 'paid', 'last_quantity', 'last_paid', 'last_shortfall'))
            daily_max = min(need, delivery['daily_limit']) // lot * lot
            if (q % lot or last_q % lot or q > days * daily_max
                    or last_q > min(q, shortfall, min(1, days) * daily_max)
                    or shortfall > min(1, days) * need or last_paid > paid
                    or paid != q // lot * fee or last_paid != last_q // lot * fee):
                errors.append(f'distributions.{mid}.{did}: invalid quantity/fee ledger')
            quantities[rid] += q
            received[aid][rid] += q
            fees[delivery['provider_id']] += paid
            total += paid
            last_total += last_paid
        if (record['distributed'] != quantities or record['spent'] != total or record['last_spent'] != last_total
                or total > days * policy['daily_budget'] or last_total > min(1, days) * policy['daily_budget']):
            errors.append(f'distributions.{mid}: distribution/budget reconciliation mismatch')
    for aid, record in state['actors'].items():
        if record['public_aid'] != received[aid] or record['distribution_received'] != fees[aid]:
            errors.append(f'actors.{aid}: relief/provider ledger mismatch')
        need = state['scenario']['economic_actors'][aid]['daily_consumption']
        if any(q > days * need.get(rid, 0) for rid, q in received[aid].items()):
            errors.append(f'actors.{aid}: aid exceeds cumulative daily needs')
    return errors
