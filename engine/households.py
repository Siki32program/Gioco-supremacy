"""Budgeted essential purchases from finite local markets, before consumption.

Policies are immutable scenario data, not sovereign control over private budgets.
All amounts are integer micro-units or minor currency units; no credit/rounding.
"""
from math import gcd

from engine.market import inventory_value_numerator, _settle_trade_in_place
from engine.production import SCALE


def choose_purchase(good, stock, shortfall, lot_size, budget, max_unit_price):
    """Largest affordable, exactly settleable lot multiple, within the price cap.

    At most three linear price bands are inspected. A modular congruence finds
    exact-cent orders without looping over micro-lots or assuming feasibility is
    monotone with rounding. Boundary prices use the band ABOVE the final stock,
    i.e. the highest marginal price actually traversed by the purchase.
    """
    max_lots = min(stock, shortfall) // lot_size
    if max_lots <= 0 or budget <= 0:
        return 0, 0
    pricing = good.get('pricing')
    if pricing:
        low, high = pricing['scarcity_below'], pricing['surplus_above']
        bands = [(0, low - 1, pricing['scarcity_price']),
                 (low, high - 1, good['price']), (high, stock, pricing['surplus_price'])]
    else:
        bands = [(0, stock, good['price'])]
    opening = inventory_value_numerator(good, stock)
    best_lots, best_cost = 0, 0
    for end_min, end_max, price in bands:
        if price > max_unit_price:
            continue
        lower = max(1, (stock - end_max + lot_size - 1) // lot_size)
        upper = min(max_lots, (stock - end_min) // lot_size)
        if lower > upper:
            continue
        coefficient = lot_size * price
        offset = opening - inventory_value_numerator(good, stock - lower * lot_size) - coefficient * lower
        upper = min(upper, (budget * SCALE - offset) // coefficient)
        if lower > upper:
            continue
        divisor = gcd(coefficient, SCALE)
        if offset % divisor:
            continue
        modulus = SCALE // divisor
        residue = 0 if modulus == 1 else ((-offset // divisor) * pow(coefficient // divisor, -1, modulus)) % modulus
        lots = upper - (upper - residue) % modulus
        if lots >= lower and lots > best_lots:
            best_lots = lots
            best_cost = (offset + coefficient * lots) // SCALE
    return best_lots * lot_size, best_cost


def purchase_essentials_day(state):
    """Internal dispatcher stage on caller-owned state, after payroll settlement.

    Sort actor IDs (not player/AI control); basket order is explicit priority.
    No validation of a half-completed day via the public manual trade API.
    """
    policies = state['scenario'].get('household_purchases', {})
    for record in state['actors'].values():
        for key in ('last_auto_bought', 'last_auto_paid', 'last_auto_shortfall'):
            record[key] = {rid: 0 for rid in record['stocks']}
        record['last_auto_status'] = {rid: 'inactive' for rid in record['stocks']}
    for aid in sorted(policies):
        policy = policies[aid]
        definition = state['scenario']['economic_actors'][aid]
        record = state['actors'][aid]
        pid = definition['province_id']
        venue = state['market']['venues'].get(pid)
        goods = state['scenario'].get('local_market', {}).get('venues', {}).get(pid, {}).get('goods', {})
        remaining_budget = min(policy['daily_budget'], record['cash'])
        for item in policy['basket']:
            rid = item['resource_id']
            shortfall = max(0, definition['daily_consumption'][rid] - record['stocks'][rid])
            record['last_auto_shortfall'][rid] = shortfall
            if not shortfall:
                record['last_auto_status'][rid] = 'stock_sufficient'
                continue
            if venue is None or rid not in goods:
                record['last_auto_status'][rid] = 'unavailable'
                continue
            quantity, cost = choose_purchase(goods[rid], venue['stock'][rid], shortfall,
                                             item['lot_size'], remaining_budget, item['max_unit_price'])
            if quantity:
                _settle_trade_in_place(state, pid, rid, 'buy', quantity, cost, aid)
                remaining_budget -= cost
                record['auto_bought'][rid] += quantity
                record['auto_paid'][rid] += cost
                record['last_auto_bought'][rid] = quantity
                record['last_auto_paid'][rid] = cost
            record['last_auto_status'][rid] = 'filled' if quantity == shortfall else 'limited'


def validate_household_purchases(state):
    errors = []
    days = state['clock']['days_elapsed']
    policies = state['scenario'].get('household_purchases', {})
    for aid, record in state['actors'].items():
        if set(record['last_auto_status']) != set(record['stocks']):
            errors.append(f'actors.{aid}: automatic status resource IDs mismatch')
            continue
        policy = policies.get(aid)
        basket = {item['resource_id']: item for item in policy['basket']} if policy else {}
        for rid in record['stocks']:
            bought, paid = record['auto_bought'][rid], record['auto_paid'][rid]
            last, spent = record['last_auto_bought'][rid], record['last_auto_paid'][rid]
            missing, status = record['last_auto_shortfall'][rid], record['last_auto_status'][rid]
            if rid not in basket or days == 0:
                if bought or paid or last or spent or missing or status != 'inactive':
                    errors.append(f'actors.{aid}.{rid}: inactive automatic purchase ledger must be empty')
                continue
            item = basket[rid]
            need = state['scenario']['economic_actors'][aid]['daily_consumption'][rid]
            if (bought > record['bought'][rid] or paid > record['paid'][rid]
                    or bought > days * (need // item['lot_size']) * item['lot_size'] or last > min(bought, missing) or missing > need
                    or spent > paid or bought % item['lot_size'] or last % item['lot_size']
                    or bool(bought) != bool(paid) or bool(last) != bool(spent)
                    or paid * SCALE > bought * item['max_unit_price']
                    or spent * SCALE > last * item['max_unit_price']):
                errors.append(f'actors.{aid}.{rid}: invalid automatic volume/payment ledger')
            pid = state['scenario']['economic_actors'][aid]['province_id']
            available = rid in state['scenario'].get('local_market', {}).get('venues', {}).get(pid, {}).get('goods', {})
            expected_status = ('stock_sufficient' if missing == 0 else 'unavailable' if not available
                               else 'filled' if last == missing else 'limited')
            if available:
                good = state['scenario']['local_market']['venues'][pid]['goods'][rid]
                minimum = good.get('pricing', {}).get('surplus_price', good['price'])
                if paid * SCALE < bought * minimum or spent * SCALE < last * minimum:
                    errors.append(f'actors.{aid}.{rid}: automatic payment below minimum price')
            if status != expected_status or (not available and (bought or paid or last or spent)):
                errors.append(f'actors.{aid}.{rid}: automatic status/market mismatch')
        if policy and (sum(record['auto_paid'].values()) > days * policy['daily_budget']
                       or sum(record['last_auto_paid'].values()) > policy['daily_budget']):
            errors.append(f'actors.{aid}: automatic spending exceeds daily budget')
    return errors
