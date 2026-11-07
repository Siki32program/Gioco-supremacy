"""Finite-market enterprise procurement and sales; no credit or state transfers."""
from math import gcd

from engine.households import choose_purchase
from engine.market import inventory_value_numerator, _settle_trade_in_place
from engine.production import SCALE


def choose_sale(good, stock, available, lot_size, merchant_cash, min_unit_price):
    """Largest exact-cent lot order, bounded by cash and lowest marginal bid.

    Three affine bands at most. Endpoints use the price immediately BELOW the
    resulting stock, unlike purchases. No search over micro-lots or rounding.
    """
    max_lots = available // lot_size
    if max_lots <= 0 or merchant_cash <= 0:
        return 0, 0
    ceiling = stock + max_lots * lot_size
    pricing = good.get('pricing')
    if pricing:
        low, high = pricing['scarcity_below'], pricing['surplus_above']
        bands = [(0, low, pricing['scarcity_price']),
                 (low + 1, high, good['price']),
                 (high + 1, ceiling, pricing['surplus_price'])]
    else:
        bands = [(0, ceiling, good['price'])]
    opening = inventory_value_numerator(good, stock)
    best, proceeds = 0, 0
    for end_min, end_max, price in bands:
        if price < min_unit_price:
            continue
        lower = max(1, (end_min - stock + lot_size - 1) // lot_size)
        upper = min(max_lots, (end_max - stock) // lot_size)
        if lower > upper:
            continue
        coefficient = lot_size * price
        offset = inventory_value_numerator(good, stock + lower * lot_size) - opening - coefficient * lower
        upper = min(upper, (merchant_cash * SCALE - offset) // coefficient)
        if lower > upper:
            continue
        divisor = gcd(coefficient, SCALE)
        if offset % divisor:
            continue
        modulus = SCALE // divisor
        residue = 0 if modulus == 1 else ((-offset // divisor) * pow(coefficient // divisor, -1, modulus)) % modulus
        lots = upper - (upper - residue) % modulus
        if lots >= lower and lots > best:
            best = lots
            proceeds = (offset + coefficient * lots) // SCALE
    return best * lot_size, proceeds


def trade_enterprises_day(state, side):
    """Procure before production; sell after payroll, before household demand.

    Procurement cannot use same-day sales receipts. Each stage sorts actor IDs;
    list order is explicit resource priority. Reserves are not cash escrow for
    wages/fees: they constrain procurement only. Manual trade remains unchanged.
    """
    buying = side == 'purchases'
    quantity_key, money_key = ('firm_bought', 'firm_paid') if buying else ('firm_sold', 'firm_received')
    for record in state['actors'].values():
        for key in (quantity_key, money_key):
            record['last_' + key] = {rid: 0 for rid in record['stocks']}
    for aid, policy in sorted(state['scenario'].get('enterprise_trading', {}).items()):
        record = state['actors'][aid]
        pid = state['scenario']['economic_actors'][aid]['province_id']
        venue = state['market']['venues'].get(pid)
        goods = state['scenario'].get('local_market', {}).get('venues', {}).get(pid, {}).get('goods', {})
        remaining = min(policy['daily_budget'], max(0, record['cash'] - policy['cash_reserve']))
        for item in policy[side]:
            rid = item['resource_id']
            if venue is None or rid not in goods:
                continue
            if buying:
                missing = max(0, item['target_stock'] - record['stocks'][rid])
                quantity, amount = choose_purchase(goods[rid], venue['stock'][rid], missing,
                                                  item['lot_size'], remaining, item['max_unit_price'])
            else:
                available = min(item['daily_limit'], max(0, record['stocks'][rid] - item['reserve_stock']))
                quantity, amount = choose_sale(goods[rid], venue['stock'][rid], available,
                                              item['lot_size'], venue['cash'], item['min_unit_price'])
            if not quantity:
                continue
            _settle_trade_in_place(state, pid, rid, 'buy' if buying else 'sell', quantity, amount, aid)
            if buying:
                remaining -= amount
            record[quantity_key][rid] += quantity
            record[money_key][rid] += amount
            record['last_' + quantity_key][rid] = quantity
            record['last_' + money_key][rid] = amount


def validate_enterprise_trading(state):
    """Accounting bounds, not authenticated reconstruction of historical orders."""
    errors = []
    days = state['clock']['days_elapsed']
    policies = state['scenario'].get('enterprise_trading', {})
    for aid, record in state['actors'].items():
        policy = policies.get(aid)
        pid = state['scenario']['economic_actors'][aid]['province_id']
        goods = state['scenario'].get('local_market', {}).get('venues', {}).get(pid, {}).get('goods', {})
        for side, qkey, mkey, manual_q, manual_m in (
            ('purchases', 'firm_bought', 'firm_paid', 'bought', 'paid'),
            ('sales', 'firm_sold', 'firm_received', 'sold', 'received'),
        ):
            configured = {x['resource_id']: x for x in policy[side]} if policy else {}
            for rid in record['stocks']:
                item = configured.get(rid)
                for prefix, multiplier in (('', days), ('last_', min(1, days))):
                    q, amount = record[prefix + qkey][rid], record[prefix + mkey][rid]
                    bad = q > record[manual_q][rid] or amount > record[manual_m][rid]
                    bad |= q > record[qkey][rid] or amount > record[mkey][rid]
                    if not item or rid not in goods or not multiplier:
                        bad |= bool(q or amount)
                    else:
                        limit = item['target_stock'] if side == 'purchases' else item['daily_limit']
                        bad |= q % item['lot_size'] != 0 or q > multiplier * (limit // item['lot_size']) * item['lot_size']
                        bad |= (q == 0) != (amount == 0)
                        good = goods[rid]
                        prices = [good['price']]
                        if good.get('pricing'):
                            prices += [good['pricing']['scarcity_price'], good['pricing']['surplus_price']]
                        floor = min(prices) if side == 'purchases' else max(min(prices), item['min_unit_price'])
                        cap = min(max(prices), item['max_unit_price']) if side == 'purchases' else max(prices)
                        bad |= amount * SCALE < q * floor or amount * SCALE > q * cap
                    if bad:
                        errors.append(f'actors.{aid}.{prefix + qkey}.{rid}: invalid enterprise trade ledger')
            if policy and side == 'purchases':
                if sum(record[mkey].values()) > days * policy['daily_budget'] or sum(record['last_' + mkey].values()) > min(1, days) * policy['daily_budget']:
                    errors.append(f'actors.{aid}: enterprise purchase budget exceeded')
    return errors
