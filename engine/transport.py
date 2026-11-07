"""Prototype domestic adjacent freight. Capacity is per resource, never mixed units."""
from copy import deepcopy
from datetime import date, timedelta
from engine.production import SCALE, units

CAPACITY = 10 * SCALE  # per undirected edge, resource and departure day
DURATION = 2
MAX_ORDERS = 1000  # bounded history until archival/ledger compaction exists


def initialize_transport():
    return {'next_id': 1, 'orders': []}


def dispatch(state, origin, destination, resource, amount):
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
    day = result['clock']['days_elapsed']
    orders = result['transport']['orders']
    if len(orders) >= MAX_ORDERS:
        raise ValueError('Limite diagnostico di 1000 spedizioni raggiunto.')
    edge = {origin, destination}
    used = sum(o['quantity'] for o in orders if o['departure_day'] == day
               and o['resource_id'] == resource and {o['origin'], o['destination']} == edge)
    if used + quantity > CAPACITY:
        raise ValueError('Capacità giornaliera superata: 10 unità della risorsa per tratta, condivise nei due sensi.')
    if stocks[origin][resource] < quantity:
        raise ValueError('Scorte insufficienti nella provincia di partenza.')
    try:
        date.fromisoformat(result['clock']['date']) + timedelta(days=DURATION)
    except OverflowError as error:
        raise ValueError('Consegna oltre il calendario supportato.') from error
    orders.append({'id': result['transport']['next_id'], 'origin': origin,
                   'destination': destination, 'resource_id': resource, 'quantity': quantity,
                   'departure_day': day, 'arrival_day': day + DURATION, 'status': 'in_transit'})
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
    previous_day = -1
    for i, o in enumerate(orders):
        if any(type(o[k]) is not int for k in ('id', 'quantity', 'departure_day', 'arrival_day')):
            errors.append('transport: expected integer quantities and dates')
            continue
        if (o['id'] != i + 1 or o['quantity'] <= 0 or o['origin'] not in provinces
                or o['destination'] not in provinces or o['resource_id'] not in resources):
            errors.append('transport: invalid references, quantity or sequence')
            continue
        origin, destination = provinces[o['origin']], provinces[o['destination']]
        player = state['control']['player_country_id']
        if (o['origin'] == o['destination'] or o['destination'] not in origin['adjacent_province_ids']
                or any(p['controller_country_id'] != player or p['sovereign_country_id'] != player
                       for p in (origin, destination))):
            errors.append('transport: invalid domestic route')
        if (o['departure_day'] > state['clock']['days_elapsed']
                or o['arrival_day'] != o['departure_day'] + DURATION):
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
        key = (tuple(sorted((o['origin'], o['destination']))), o['resource_id'], o['departure_day'])
        capacities[key] = capacities.get(key, 0) + o['quantity']
        if capacities[key] > CAPACITY:
            errors.append('transport: daily route capacity exceeded')
    return errors
