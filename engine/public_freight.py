"""Funded domestic public freight, sharing configured routes with provincial freight."""
from datetime import date, timedelta
from engine.transport import route_capacity, capacity_used, MAX_ORDERS
from engine.fiscal import collect_actor_taxes
from engine.public_controls import ordered_public_plans


def initialize_public_freight():
    return {'next_id': 1, 'orders': []}


def inbound_quantity(state, mid, resource):
    return sum(o['quantity'] for o in state['public_freight']['orders']
               if o['destination_ministry_id'] == mid and o['resource_id'] == resource and o['status'] == 'in_transit')


def deliver_public_day(state):
    day = state['clock']['days_elapsed'] + 1
    for order in state['public_freight']['orders']:
        if order['status'] == 'in_transit' and order['arrival_day'] <= day:
            state['ministries'][order['destination_ministry_id']]['stocks'][order['resource_id']] += order['quantity']
            order['status'] = 'delivered'


def dispatch_public_day(state):
    """After procurement, before private sales/relief. One order per plan/day.

    Departure uses the day currently being completed, not the previous day's
    counter. Pending inbound cargo reserves target space, but is not usable stock.
    """
    day = state['clock']['days_elapsed'] + 1
    routes = {r['id']: r for r in state['scenario']['transport_routes']}
    definitions = state['scenario'].get('ministries', {})
    for pid, plan in ordered_public_plans(state, 'freight'):
        control = state['public_controls']['freight'][pid]
        if not control['enabled']:
            continue
        orders = state['public_freight']['orders']
        if len(orders) + len(state['transport']['orders']) >= MAX_ORDERS:
            break
        origin, destination, rid = (plan[k] for k in ('origin_ministry_id', 'destination_ministry_id', 'resource_id'))
        source, target = state['ministries'][origin], state['ministries'][destination]
        route = routes[plan['route_id']]
        arrival = day + route['duration_days']
        try:
            date.fromisoformat(state['scenario']['reference_date']) + timedelta(days=arrival)
        except (OverflowError, ValueError):
            continue
        available = min(plan['daily_limit'],
                        max(0, source['stocks'][rid] - plan['origin_reserve']),
                        max(0, plan['target_stock'] - target['stocks'][rid] - inbound_quantity(state, destination, rid)),
                        max(0, route_capacity(route, rid) - capacity_used(state, route['id'], rid, day)))
        treasury = state['treasury'][definitions[origin]['country_id']]
        lots = available // plan['lot_size']
        if plan['fee_per_lot']:
            lots = min(lots, min(control['daily_budget'], treasury['cash']) // plan['fee_per_lot'])
        if not lots:
            continue
        quantity, fee = lots * plan['lot_size'], lots * plan['fee_per_lot']
        source['stocks'][rid] -= quantity
        treasury['cash'] -= fee
        treasury['freight_paid'] += fee
        provider = state['actors'][plan['provider_id']]
        provider['cash'] += fee
        provider['freight_received'] += fee
        orders.append({'id': state['public_freight']['next_id'], 'plan_id': pid,
                       'origin_ministry_id': origin, 'destination_ministry_id': destination,
                       'resource_id': rid, 'route_id': route['id'], 'quantity': quantity, 'fee': fee,
                       'departure_day': day, 'arrival_day': arrival, 'status': 'in_transit'})
        state['public_freight']['next_id'] += 1
        collect_actor_taxes(state, plan['provider_id'])


def validate_public_freight(state):
    actual = state['public_freight']
    orders = actual['orders']
    definitions = state['scenario'].get('public_freight', {})
    days = state['clock']['days_elapsed']
    routes = {r['id']: r for r in state['scenario']['transport_routes']}
    fees = {aid: 0 for aid in state['actors']}
    errors, seen, previous = [], set(), 0
    if type(actual['next_id']) is not int or actual['next_id'] != len(orders) + 1:
        errors.append('public_freight: inconsistent order sequence')
    if len(orders) + len(state['transport']['orders']) > MAX_ORDERS:
        errors.append('public_freight: combined history limit exceeded')
    for index, order in enumerate(orders):
        if any(type(order[k]) is not int for k in ('id', 'quantity', 'fee', 'departure_day', 'arrival_day')):
            errors.append('public_freight: integer quantities, fees and dates required')
            continue
        plan = definitions.get(order['plan_id'])
        if plan is None or any(order[k] != plan[k] for k in ('origin_ministry_id','destination_ministry_id','resource_id','route_id')):
            errors.append('public_freight: plan/reference mismatch')
            continue
        route = routes[plan['route_id']]
        q, day = order['quantity'], order['departure_day']
        pair = (order['plan_id'], day)
        if (order['id'] != index + 1 or not 1 <= day <= days or day < previous or pair in seen
                or q <= 0 or q % plan['lot_size'] or q > plan['daily_limit']
                or order['fee'] != q // plan['lot_size'] * plan['fee_per_lot'] or order['fee'] > plan['daily_budget']
                or order['arrival_day'] != day + route['duration_days']):
            errors.append('public_freight: invalid quantity/fee/schedule')
        seen.add(pair)
        previous = day
        try:
            date.fromisoformat(state['scenario']['reference_date']) + timedelta(days=order['arrival_day'])
        except (ValueError, OverflowError):
            errors.append('public_freight: arrival beyond supported calendar')
        expected = 'delivered' if order['arrival_day'] <= days else 'in_transit'
        if order['status'] != expected:
            errors.append('public_freight: inconsistent delivery status')
        if capacity_used(state, route['id'], order['resource_id'], day) > route_capacity(route, order['resource_id']):
            errors.append('public_freight: shared daily route capacity exceeded')
        fees[plan['provider_id']] += order['fee']
    for aid, record in state['actors'].items():
        if record['freight_received'] != fees[aid]:
            errors.append(f'actors.{aid}: public freight receipt mismatch')
    return errors
