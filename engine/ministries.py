"""Funded local public procurement; delivered reserves, not free public effects."""
from math import gcd
from engine.production import SCALE
from engine.fiscal import collect_actor_taxes
from engine.public_controls import ordered_public_plans


def initialize_ministries(scenario):
    return {mid: {'stocks': {r['id']: 0 for r in scenario['resources']},
                  'spent': 0, 'last_spent': 0,
                  'orders': {oid: {k: 0 for k in ('bought', 'paid', 'last_bought', 'last_paid')}
                             for oid in definition['orders']}}
            for mid, definition in scenario.get('ministries', {}).items()}


def choose_delivery(available, lot, price, budget):
    """Largest exact-cent lot multiple in O(log SCALE), without rounding/search."""
    exact_lot = lot * (SCALE // gcd(lot * price, SCALE))
    quantity = min(available, budget * SCALE // price) // exact_lot * exact_lot
    return quantity, quantity * price // SCALE


def procure_day(state):
    """After production taxes, before private sales and household purchases.

    Stable ministry/order IDs define diagnostic priority, independent of control.
    Daily ceilings are not allocations, escrow, entitlements or debt. Unused
    ceilings expire; no minister can spend money that is not in the treasury.
    """
    for mid, definition in ordered_public_plans(state, 'procurement'):
        record = state['ministries'][mid]
        treasury = state['treasury'][definition['country_id']]
        control = state['public_controls']['procurement'][mid]
        remaining = min(control['daily_budget'], treasury['cash']) if control['enabled'] else 0
        record['last_spent'] = 0
        for oid, order in sorted(definition['orders'].items()):
            ledger = record['orders'][oid]
            ledger['last_bought'] = ledger['last_paid'] = 0
            supplier = state['actors'][order['supplier_id']]
            rid = order['resource_id']
            available = min(order['daily_limit'], max(0, order['target_stock'] - record['stocks'][rid]),
                            max(0, supplier['stocks'][rid] - order['supplier_reserve']))
            from engine.public_freight import inbound_quantity
            available = min(available, max(0, order['target_stock'] - record['stocks'][rid] - inbound_quantity(state, mid, rid)))
            quantity, cost = choose_delivery(available, order['lot_size'], order['unit_price'], remaining)
            if not quantity:
                continue
            treasury['cash'] -= cost
            treasury['procurement_paid'] += cost
            remaining -= cost  # Gross budget; same-order tax is not reusable here.
            supplier['stocks'][rid] -= quantity
            supplier['public_sold'][rid] += quantity
            supplier['public_received'] += cost
            supplier['cash'] += cost
            record['stocks'][rid] += quantity
            record['spent'] += cost
            record['last_spent'] += cost
            ledger['bought'] += quantity
            ledger['paid'] += cost
            ledger['last_bought'] = quantity
            ledger['last_paid'] = cost
            collect_actor_taxes(state, order['supplier_id'])


def validate_ministries(state):
    definitions = state['scenario'].get('ministries', {})
    actual = state['ministries']
    if set(actual) != set(definitions):
        return ['ministries: ministry IDs mismatch']
    resources = {r['id'] for r in state['scenario']['resources']}
    errors = []
    for mid, record in actual.items():
        if set(record['stocks']) != resources or set(record['orders']) != set(definitions[mid]['orders']):
            errors.append(f'ministries.{mid}: resource/order IDs mismatch')
        values = [record['spent'], record['last_spent'], *record['stocks'].values()]
        values += [v for order in record['orders'].values() for v in order.values()]
        if any(type(v) is not int or v < 0 for v in values):
            errors.append(f'ministries.{mid}: nonnegative JSON integers required')
    if errors:
        return errors
    supplied = {aid: {rid: 0 for rid in resources} for aid in state['actors']}
    received = {aid: 0 for aid in state['actors']}
    days = state['clock']['days_elapsed']
    for mid, record in actual.items():
        definition = definitions[mid]
        stocks = {rid: 0 for rid in resources}
        total = last_total = 0
        distributed = state['distributions'].get(mid, {}).get('distributed', {})
        sent = {rid: sum(o['quantity'] for o in state['public_freight']['orders'] if o['origin_ministry_id'] == mid and o['resource_id'] == rid) for rid in resources}
        arrived = {rid: sum(o['quantity'] for o in state['public_freight']['orders'] if o['destination_ministry_id'] == mid and o['resource_id'] == rid and o['status'] == 'delivered') for rid in resources}
        for oid, ledger in record['orders'].items():
            order = definition['orders'][oid]
            rid, aid = order['resource_id'], order['supplier_id']
            q, paid = ledger['bought'], ledger['paid']
            last_q, last_paid = ledger['last_bought'], ledger['last_paid']
            per_day = order['daily_limit'] // order['lot_size'] * order['lot_size']
            if (q % order['lot_size'] or last_q % order['lot_size']
                    or q > min(order['target_stock'] + distributed.get(rid, 0) + sent[rid], days * per_day)
                    or last_q > min(q, min(1, days) * per_day)
                    or q * order['unit_price'] != paid * SCALE
                    or last_q * order['unit_price'] != last_paid * SCALE
                    or last_paid > paid):
                errors.append(f'ministries.{mid}.{oid}: invalid delivery/payment ledger')
            stocks[rid] += q
            total += paid
            last_total += last_paid
            supplied[aid][rid] += q
            received[aid] += paid
        stocks = {rid: q - distributed.get(rid, 0) - sent[rid] + arrived[rid] for rid, q in stocks.items()}
        if (record['stocks'] != stocks or record['spent'] != total or record['last_spent'] != last_total
                or total > days * definition['daily_budget']
                or last_total > min(1, days) * definition['daily_budget']):
            errors.append(f'ministries.{mid}: stock/budget reconciliation mismatch')
    for aid, record in state['actors'].items():
        if record['public_sold'] != supplied[aid] or record['public_received'] != received[aid]:
            errors.append(f'actors.{aid}: public supplier ledger mismatch')
    return errors
