"""Prototype domestic adjacent freight. Capacity is per resource, never mixed units."""
from copy import deepcopy
from datetime import date, timedelta
from engine.production import units

MAX_ORDERS = 1000  # bounded history until archival/ledger compaction exists


def initialize_transport():
    return {'next_id': 1, 'orders': []}


def resolve_route(state, origin, destination, resource, route_id=None):
    matches = [r for r in state['scenario']['transport_routes']
               if {r['origin'], r['destination']} == {origin, destination}
               and any(limit['resource_id'] == resource for limit in r['resource_limits'])
               and (route_id is None or r['id'] == route_id)]
    if len(matches) != 1:
        raise ValueError('Seleziona una tratta configurata univoca per questa risorsa.')
    return matches[0]


def route_capacity(route, resource):
    return next((units(item['daily_capacity']) for item in route['resource_limits']
                 if item['resource_id'] == resource), 0)


def capacity_used(state, route_id, resource, day):
    return sum(o['quantity'] for o in state['transport']['orders'] + state['public_freight']['orders']
               if o['route_id'] == route_id and o['resource_id'] == resource and o['departure_day'] == day)


def dispatch(state, origin, destination, resource, amount, route_id=None):
    from engine.core import _require
    _require(state)
    result = deepcopy(state)
    provinces = {p['id']: p for p in result['scenario']['provinces']}
    if (not isinstance(origin, str) or not isinstance(destination, str)
            or origin not in provinces or destination not in provinces
            or origin == destination or destination not in provinces[origin]['adjacent_province_ids']):
        raise ValueError('Servono due province adiacenti distinte.')
    player = state['control']['player_country_id']
    if any(provinces[pid]['controller_country_id'] != player
           or provinces[pid]['sovereign_country_id'] != player for pid in (origin, destination)):
        raise ValueError('Trasporto disponibile soltanto tra province interne controllate dal giocatore.')
    stocks = result['production']['stocks']
    if not isinstance(resource, str) or resource not in stocks[origin]:
        raise ValueError('Risorsa sconosciuta.')
    if type(amount) not in (str, int, float):
        raise ValueError('Quantità non valida.')
    quantity = units(amount)
    if quantity <= 0:
        raise ValueError('La quantità deve essere positiva.')
    if route_id is not None and not isinstance(route_id, str):
        raise ValueError('Identificativo tratta non valido.')
    route = resolve_route(result, origin, destination, resource, route_id)
    capacity = route_capacity(route, resource)
    duration = route['duration_days']
    day = result['clock']['days_elapsed']
    orders = result['transport']['orders']
    if len(orders) + len(state['public_freight']['orders']) >= MAX_ORDERS:
        raise ValueError('Limite diagnostico di 1000 spedizioni raggiunto.')
    used = capacity_used(result, route['id'], resource, day)
    if used + quantity > capacity:
        raise ValueError('Capacità giornaliera della tratta superata per questa risorsa (condivisa nei due sensi).')
    if stocks[origin][resource] < quantity:
        raise ValueError('Scorte insufficienti nella provincia di partenza.')
    try:
        date.fromisoformat(result['clock']['date']) + timedelta(days=duration)
    except OverflowError as error:
        raise ValueError('Consegna oltre il calendario supportato.') from error
    orders.append({'id': result['transport']['next_id'], 'origin': origin,
                   'destination': destination, 'resource_id': resource, 'quantity': quantity,
                   'departure_day': day, 'arrival_day': day + duration, 'status': 'in_transit',
                   'route_id': route['id']})
    result['transport']['next_id'] += 1
    stocks[origin][resource] -= quantity
    _require(result)
    return result


def deliver_day(state):
    day = state['clock']['days_elapsed'] + 1
    for order in state['transport']['orders']:
        if order['status'] == 'in_transit' and order['arrival_day'] <= day:
            state['production']['stocks'][order['destination']][order['resource_id']] += order['quantity']
            order['status'] = 'delivered'


def validate_transport(state):
    provinces = {p['id']: p for p in state['scenario']['provinces']}
    resources = {r['id'] for r in state['scenario']['resources']}
    orders = state['transport']['orders']
    errors, capacities = [], {}
    if type(state['transport']['next_id']) is not int or state['transport']['next_id'] != len(orders) + 1:
        errors.append('transport.next_id: inconsistent order sequence')
    routes = {r['id']: r for r in state['scenario']['transport_routes']}
    previous_day = -1
    for i, o in enumerate(orders):
        if any(type(o[k]) is not int for k in ('id', 'quantity', 'departure_day', 'arrival_day')):
            errors.append('transport: expected integer quantities and dates')
            continue
        if (o['id'] != i + 1 or o['quantity'] <= 0 or o['origin'] not in provinces
                or o['destination'] not in provinces or o['resource_id'] not in resources):
            errors.append('transport: invalid references, quantity or sequence')
            continue
        route = routes.get(o['route_id'])
        if (not route or {o['origin'], o['destination']} != {route['origin'], route['destination']}
                or not any(item['resource_id'] == o['resource_id'] for item in route['resource_limits'])):
            errors.append('transport: route/resource mismatch')
            continue
        origin, destination = provinces[o['origin']], provinces[o['destination']]
        player = state['control']['player_country_id']
        if (o['origin'] == o['destination'] or o['destination'] not in origin['adjacent_province_ids']
                or any(p['controller_country_id'] != player or p['sovereign_country_id'] != player
                       for p in (origin, destination))):
            errors.append('transport: invalid domestic route')
        if (o['departure_day'] > state['clock']['days_elapsed']
                or o['arrival_day'] != o['departure_day'] + route['duration_days']):
            errors.append('transport: invalid schedule')
        if o['departure_day'] < previous_day:
            errors.append('transport: departure days out of order')
        previous_day = o['departure_day']
        try:
            date.fromisoformat(state['scenario']['reference_date']) + timedelta(days=o['arrival_day'])
        except (OverflowError, ValueError):
            errors.append('transport: arrival beyond supported calendar')
        expected = 'delivered' if o['arrival_day'] <= state['clock']['days_elapsed'] else 'in_transit'
        if o['status'] != expected:
            errors.append('transport: status inconsistent with arrival day')
        key = (route['id'], o['resource_id'], o['departure_day'])
        capacities[key] = capacities.get(key, 0) + o['quantity']
        if capacities[key] > route_capacity(route, o['resource_id']):
            errors.append('transport: daily route capacity exceeded')
    return errors
