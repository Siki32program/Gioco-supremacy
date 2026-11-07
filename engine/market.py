"""Finite local counterparties. Prices in minor currency units per whole resource unit.

Quantities and inventories use production micro-units. No credit, FX, minting,
restocking, taxation or implicit transfers. This is a diagnostic, not a budget.
"""
from copy import deepcopy

from engine.production import SCALE


def inventory_value_numerator(good, stock):
    """Integral of the marginal price curve, before division by SCALE.

    A stock-only potential makes settlement path-independent: splitting an order
    or returning to the same inventory cannot generate money. No per-band rounding.
    """
    pricing = good.get('pricing')
    if pricing is None:
        return stock * good['price']
    low, high = pricing['scarcity_below'], pricing['surplus_above']
    return (min(stock, low) * pricing['scarcity_price']
            + max(0, min(stock, high) - low) * good['price']
            + max(0, stock - high) * pricing['surplus_price'])


def marginal_prices(good, stock):
    """One-sided marginal prices at boundaries: buy ask >= sell bid."""
    pricing = good.get('pricing')
    if pricing is None:
        return {'buy': good['price'], 'sell': good['price'], 'pressure': 'fixed',
                'shortage': 0, 'surplus': 0}
    low, high = pricing['scarcity_below'], pricing['surplus_above']
    buy = (pricing['scarcity_price'] if stock <= low else
           good['price'] if stock <= high else pricing['surplus_price'])
    sell = (pricing['scarcity_price'] if stock < low else
            good['price'] if stock < high else pricing['surplus_price'])
    return {'buy': buy, 'sell': sell,
            'pressure': 'scarcity' if stock < low else 'surplus' if stock > high else 'balanced',
            'shortage': max(0, low - stock), 'surplus': max(0, stock - high)}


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
        actor_flow = 0
        participants = [state['actors'][aid]
                        for aid, definition in state['scenario'].get('economic_actors', {}).items()
                        if definition['province_id'] == pid]
        for rid, opening in initial['venues'][pid]['stock'].items():
            bought, sold = venue['bought'][rid], venue['sold'][rid]
            good = state['scenario']['local_market']['venues'][pid]['goods'][rid]
            value = inventory_value_numerator(good, opening) - inventory_value_numerator(good, venue['stock'][rid])
            if value % SCALE:
                errors.append('market: cumulative amounts must settle exactly')
            cash_delta += value // SCALE
            actor_bought = sum(a['bought'][rid] for a in participants)
            actor_sold = sum(a['sold'][rid] for a in participants)
            actor_flow += sum(a['paid'][rid] - a['received'][rid] for a in participants)
            if venue['stock'][rid] != opening - bought + sold - actor_bought + actor_sold:
                errors.append(f'market.{pid}.{rid}: inventory ledger mismatch')
        expected_cash[provinces[pid]['sovereign_country_id']] -= cash_delta - actor_flow
        if venue['cash'] != initial['venues'][pid]['cash'] + cash_delta:
            errors.append(f'market.{pid}: cash ledger mismatch')
    if actual['cash'] != expected_cash:
        errors.append('market: country cash ledger mismatch')
    return errors


def quote_trade(state, province_id, resource_id, side, quantity, actor_id=None):
    """Pure conditional quote, including inventory impact across all price bands."""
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
    participant = None
    if actor_id is not None:
        if (not isinstance(actor_id, str) or actor_id not in state['actors']
                or state['scenario']['economic_actors'][actor_id]['province_id'] != province_id):
            raise ValueError('Soggetto economico non valido per questa provincia.')
        participant = state['actors'][actor_id]
    good = state['scenario']['local_market']['venues'][province_id]['goods'][resource_id]
    venue = state['market']['venues'][province_id]
    stock_before = venue['stock'][resource_id]
    stock_after = stock_before + (-quantity if side == 'buy' else quantity)
    if stock_after < 0:
        raise ValueError('Scorte del mercato insufficienti: nessuna esecuzione parziale.')
    numerator = abs(inventory_value_numerator(good, stock_after) - inventory_value_numerator(good, stock_before))
    cost, remainder = divmod(numerator, SCALE)
    if remainder:
        raise ValueError('Importo non rappresentabile nella minima unità monetaria: modifica la quantità.')
    reasons = []
    if side == 'buy' and (participant['cash'] if participant is not None else state['market']['cash'][player]) < cost:
        reasons.append('Liquidità del soggetto insufficiente.' if participant is not None else 'Liquidità del paese insufficiente.')
    if side == 'sell':
        if (participant['stocks'][resource_id] if participant is not None else state['production']['stocks'][province_id][resource_id]) < quantity:
            reasons.append('Scorte locali insufficienti.')
        if venue['cash'] < cost:
            reasons.append('Liquidità del mercato insufficiente.')
    from engine.fiscal import quote_receipts_tax
    withholding = quote_receipts_tax(state, actor_id, cost) if side == 'sell' else 0
    return {'withholding': withholding, 'net_receipt': cost - withholding if side == 'sell' else 0,
            'actor_id': actor_id, 'province_id': province_id, 'resource_id': resource_id, 'side': side,
            'quantity': quantity, 'cost': cost, 'stock_before': stock_before,
            'stock_after': stock_after, 'prices_before': marginal_prices(good, stock_before),
            'prices_after': marginal_prices(good, stock_after),
            'executable': not reasons, 'reasons': reasons}


def trade(state, province_id, resource_id, side, quantity, expected_cost=None, actor_id=None):
    """Atomic all-or-nothing settlement. Optional quote guard prevents repricing."""
    from engine.core import _require
    quote = quote_trade(state, province_id, resource_id, side, quantity, actor_id)
    if expected_cost is not None:
        if type(expected_cost) is not int or expected_cost < 0 or expected_cost != quote['cost']:
            raise ValueError('Preventivo cambiato o non valido: ricalcolalo prima di confermare.')
    if not quote['executable']:
        raise ValueError(' '.join(quote['reasons']))
    cost = quote['cost']
    result = deepcopy(state)
    _settle_trade_in_place(result, province_id, resource_id, side, quantity, cost, actor_id)
    _require(result)
    return result


def _settle_trade_in_place(state, province_id, resource_id, side, quantity, cost, actor_id=None):
    """Trusted internal commit, AFTER feasibility/price checks on caller-owned state.

    Not an authorization boundary. Autonomous agents use their own accounts; the
    public trade entry point retains validation and player territorial permissions.
    """
    player = state['control']['player_country_id']
    venue = state['market']['venues'][province_id]
    sign = 1 if side == 'buy' else -1
    if actor_id is None:
        state['production']['stocks'][province_id][resource_id] += sign * quantity
        state['market']['cash'][player] -= sign * cost
        venue['bought' if side == 'buy' else 'sold'][resource_id] += quantity
    else:
        participant = state['actors'][actor_id]
        participant['stocks'][resource_id] += sign * quantity
        participant['cash'] -= sign * cost
        participant['bought' if side == 'buy' else 'sold'][resource_id] += quantity
        participant['paid' if side == 'buy' else 'received'][resource_id] += cost
    venue['stock'][resource_id] -= sign * quantity
    venue['cash'] += sign * cost
    if actor_id is not None and side == 'sell':
        from engine.fiscal import collect_actor_taxes
        collect_actor_taxes(state, actor_id)
