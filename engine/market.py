"""Finite local counterparties. Prices in minor currency units per whole resource unit.

Quantities and inventories use production micro-units. No credit, FX, minting,
restocking, taxation or implicit transfers. This is a diagnostic, not a budget.
"""
from copy import deepcopy

from engine.production import SCALE


def initialize_market(scenario):
    definition = scenario.get('local_market', {})
    return {
        'cash': {c['id']: definition.get('country_cash', {}).get(c['id'], 0)
                 for c in scenario['countries']},
        'venues': {pid: {'cash': venue['cash'],
                         'stock': {rid: good['stock'] for rid, good in venue['goods'].items()},
                         'bought': {rid: 0 for rid in venue['goods']},
                         'sold': {rid: 0 for rid in venue['goods']}}
                   for pid, venue in definition.get('venues', {}).items()},
    }


def validate_market(state):
    initial = initialize_market(state['scenario'])
    actual = state['market']
    errors = []
    if set(actual['cash']) != set(initial['cash']) or set(actual['venues']) != set(initial['venues']):
        return ['market: country or venue IDs mismatch']
    for pid, venue in actual['venues'].items():
        for key in ('stock', 'bought', 'sold'):
            if set(venue[key]) != set(initial['venues'][pid][key]):
                errors.append(f'market.{pid}.{key}: resource IDs mismatch')
    values = list(actual['cash'].values())
    for venue in actual['venues'].values():
        values += [venue['cash']] + [v for key in ('stock', 'bought', 'sold') for v in venue[key].values()]
    if any(type(v) is not int or v < 0 for v in values):
        errors.append('market: nonnegative integer balances required')
    if errors:
        return errors
    expected_cash = initial['cash'].copy()
    provinces = {p['id']: p for p in state['scenario']['provinces']}
    for pid, venue in actual['venues'].items():
        cash_delta = 0
        for rid, opening in initial['venues'][pid]['stock'].items():
            bought, sold = venue['bought'][rid], venue['sold'][rid]
            price = state['scenario']['local_market']['venues'][pid]['goods'][rid]['price']
            if bought * price % SCALE or sold * price % SCALE:
                errors.append('market: cumulative amounts must settle exactly')
            cash_delta += (bought - sold) * price // SCALE
            if venue['stock'][rid] != opening - bought + sold:
                errors.append(f'market.{pid}.{rid}: inventory ledger mismatch')
        expected_cash[provinces[pid]['sovereign_country_id']] -= cash_delta
        if venue['cash'] != initial['venues'][pid]['cash'] + cash_delta:
            errors.append(f'market.{pid}: cash ledger mismatch')
    if actual['cash'] != expected_cash:
        errors.append('market: country cash ledger mismatch')
    return errors


def trade(state, province_id, resource_id, side, quantity):
    """Atomic all-or-nothing spot trade; quantity is an integer of micro-units."""
    from engine.core import _require
    _require(state)
    if (not all(isinstance(v, str) for v in (province_id, resource_id, side))
            or province_id not in state['market']['venues']
            or resource_id not in state['market']['venues'][province_id]['stock']
            or side not in ('buy', 'sell')):
        raise ValueError('Mercato, risorsa o lato dello scambio non validi.')
    if type(quantity) is not int or quantity <= 0:
        raise ValueError('Quantità positiva intera in micro-unità richiesta.')
    province = next(p for p in state['scenario']['provinces'] if p['id'] == province_id)
    player = state['control']['player_country_id']
    if province['sovereign_country_id'] != player or province['controller_country_id'] != player:
        raise ValueError('Puoi scambiare solo nelle province interne controllate.')
    price = state['scenario']['local_market']['venues'][province_id]['goods'][resource_id]['price']
    cost, remainder = divmod(quantity * price, SCALE)
    if remainder:
        raise ValueError('Importo non rappresentabile nella minima unità monetaria: modifica la quantità.')
    venue = state['market']['venues'][province_id]
    stock = state['production']['stocks'][province_id][resource_id]
    if side == 'buy' and (venue['stock'][resource_id] < quantity or state['market']['cash'][player] < cost):
        raise ValueError('Scorte del mercato o liquidità del paese insufficienti.')
    if side == 'sell' and (stock < quantity or venue['cash'] < cost):
        raise ValueError('Scorte locali o liquidità del mercato insufficienti.')
    result = deepcopy(state)
    venue = result['market']['venues'][province_id]
    sign = 1 if side == 'buy' else -1
    result['production']['stocks'][province_id][resource_id] += sign * quantity
    venue['stock'][resource_id] -= sign * quantity
    result['market']['cash'][player] -= sign * cost
    venue['cash'] += sign * cost
    venue['bought' if side == 'buy' else 'sold'][resource_id] += quantity
    _require(result)
    return result
