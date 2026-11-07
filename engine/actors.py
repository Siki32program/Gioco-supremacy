"""Separate diagnostic agents; no implied state authority over private firms."""

TAX_FIELDS = ('wage_tax_paid', 'receipts_tax_paid')

EMPLOYMENT_FIELDS = ('wages_paid', 'wages_received', 'labor_supplied', 'labor_used',
                     'last_labor_supplied', 'last_labor_used')

FIRM_MAPS = ('firm_bought', 'firm_paid', 'firm_sold', 'firm_received',
             'last_firm_bought', 'last_firm_paid', 'last_firm_sold', 'last_firm_received')

MAPS = FIRM_MAPS + ('stocks', 'bought', 'sold', 'paid', 'received', 'consumed', 'unmet', 'last_consumed',
        'production_consumed', 'production_produced', 'auto_bought', 'auto_paid',
        'last_auto_bought', 'last_auto_paid', 'last_auto_shortfall', 'public_sold', 'public_aid')


def initialize_actors(scenario):
    resources = {r['id']: 0 for r in scenario['resources']}
    result = {}
    for aid, definition in scenario.get('economic_actors', {}).items():
        record = {key: resources.copy() for key in MAPS}
        record['stocks'].update(definition['stocks'])
        record['last_auto_status'] = {rid: 'inactive' for rid in resources}
        record['cash'] = definition['cash']
        record['operating_paid'] = record['operating_received'] = record['public_received'] = record['distribution_received'] = record['freight_received'] = 0
        record.update({key: 0 for key in EMPLOYMENT_FIELDS + TAX_FIELDS})
        result[aid] = record
    return result


def expected_enterprise_ledger(state):
    """Reconstruct resources, service payments and wages from batch totals."""
    from engine.production import units
    expected = initialize_actors(state['scenario'])
    recipes = {r['id']: r for r in state['scenario']['recipes']}
    for pid, lines in state['scenario'].get('enterprise_production', {}).items():
        for rid, assignment in lines.items():
            count = state['production']['batches'].get(pid, {}).get(rid, 0)
            owner = expected[assignment['actor_id']]
            recipient = expected[assignment['fee_recipient_id']]
            for direction, field in (('inputs', 'production_consumed'), ('outputs', 'production_produced')):
                for item in recipes[rid][direction]:
                    owner[field][item['resource_id']] += count * units(item['amount'])
            cost = count * assignment['fee_per_batch']
            owner['operating_paid'] += cost
            recipient['operating_received'] += cost
            contract = state['scenario'].get('employment', {}).get(pid, {}).get(rid)
            if contract:
                household = expected[contract['household_id']]
                last = state['production']['last_day_batches'].get(pid, {}).get(rid, 0)
                work = count * contract['labor_per_batch']
                last_work = last * contract['labor_per_batch']
                wages = count * contract['wage_per_batch']
                owner['labor_used'] += work
                owner['last_labor_used'] += last_work
                household['labor_supplied'] += work
                household['last_labor_supplied'] += last_work
                owner['wages_paid'] += wages
                household['wages_received'] += wages
    return expected


def consume_day(state):
    """After production: consume own inventory only, never buy or borrow implicitly."""
    for aid, definition in state['scenario'].get('economic_actors', {}).items():
        record = state['actors'][aid]
        for rid in record['stocks']:
            need = definition['daily_consumption'].get(rid, 0)
            actual = min(need, record['stocks'][rid])
            record['stocks'][rid] -= actual
            record['consumed'][rid] += actual
            record['unmet'][rid] += need - actual
            record['last_consumed'][rid] = actual


def validate_actors(state):
    initial = initialize_actors(state['scenario'])
    actual = state['actors']
    if set(actual) != set(initial):
        return ['actors: actor IDs mismatch']
    errors = []
    for aid, record in actual.items():
        for key in MAPS:
            if set(record[key]) != set(initial[aid][key]):
                errors.append(f'actors.{aid}.{key}: resource IDs mismatch')
        values = ([record['cash'], record['operating_paid'], record['operating_received'], record['public_received'], record['distribution_received'], record['freight_received']]
                  + [record[key] for key in EMPLOYMENT_FIELDS + TAX_FIELDS]
                  + [v for key in MAPS for v in record[key].values()])
        if any(type(v) is not int or v < 0 for v in values):
            errors.append(f'actors.{aid}: nonnegative integer balances required')
    if errors:
        return errors
    enterprise = expected_enterprise_ledger(state)
    days = state['clock']['days_elapsed']
    for aid, record in actual.items():
        definition = state['scenario']['economic_actors'][aid]
        goods = state['scenario'].get('local_market', {}).get('venues', {}).get(definition['province_id'], {}).get('goods', {})
        for field in ('production_consumed', 'production_produced', 'operating_paid', 'operating_received') + EMPLOYMENT_FIELDS:
            if record[field] != enterprise[aid][field]:
                errors.append(f'actors.{aid}.{field}: manufacturing ledger mismatch')
        if record['cash'] != (initial[aid]['cash'] - sum(record['paid'].values()) + sum(record['received'].values())
                              - record['operating_paid'] + record['operating_received']
                              - record['wages_paid'] + record['wages_received']
                              - record['wage_tax_paid'] - record['receipts_tax_paid'] + record['public_received'] + record['distribution_received'] + record['freight_received']):
            errors.append(f'actors.{aid}: cash ledger mismatch')
        capacity = definition.get('labor_capacity_per_day', 0)
        if record['labor_supplied'] > days * capacity or record['last_labor_supplied'] > capacity:
            errors.append(f'actors.{aid}: household labor capacity exceeded')
        for rid, opening in initial[aid]['stocks'].items():
            bought, sold = record['bought'][rid], record['sold'][rid]
            paid, received = record['paid'][rid], record['received'][rid]
            consumed, unmet, last = record['consumed'][rid], record['unmet'][rid], record['last_consumed'][rid]
            need = definition['daily_consumption'].get(rid, 0)
            if (record['stocks'][rid] != opening + bought + record['public_aid'][rid] - sold - record['public_sold'][rid] - consumed + record['production_produced'][rid] - record['production_consumed'][rid]
                    or consumed + unmet != days * need or last > min(need, consumed)
                    or (days == 0 and last)):
                errors.append(f'actors.{aid}.{rid}: stock/consumption ledger mismatch')
            if rid in goods:
                good = goods[rid]
                pricing = good.get('pricing', {})
                lower = pricing.get('surplus_price', good['price'])
                upper = pricing.get('scarcity_price', good['price'])
                if not (bought * lower <= paid * 1000000 <= bought * upper
                        and sold * lower <= received * 1000000 <= sold * upper):
                    errors.append(f'actors.{aid}.{rid}: payment outside price bounds')
            if (rid not in goods and (bought or sold or paid or received)
                    or bool(bought) != bool(paid) or bool(sold) != bool(received)):
                errors.append(f'actors.{aid}.{rid}: invalid trade ledger')
    return errors
