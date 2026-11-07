"""Diagnostic production controls. Not ministerial directives or political actions."""
from copy import deepcopy


def initialize_directives(scenario):
    result = {}
    for province in scenario['provinces']:
        result[province['id']] = {
            'manufacturing': {line['recipe_id']: {'enabled': True, 'priority': 3}
                              for line in province['production']},
            'primary': {source['id']: {'enabled': True, 'priority': 2}
                        for source in scenario.get('primary_sources', [])
                        if source['province_id'] == province['id']},
        }
    return result


def validate_directives(state):
    expected = initialize_directives(state['scenario'])
    actual = state['directives']
    if set(actual) != set(expected):
        return ['directives: province IDs mismatch']
    errors = []
    provinces = {p['id']: p for p in state['scenario']['provinces']}
    player = state['control']['player_country_id']
    for pid, kinds in expected.items():
        for kind, entries in kinds.items():
            if set(actual[pid][kind]) != set(entries):
                errors.append(f'directives.{pid}.{kind}: line IDs mismatch')
            for entry in actual[pid][kind].values():
                if (type(entry['enabled']) is not bool or type(entry['priority']) is not int
                        or not 1 <= entry['priority'] <= 5):
                    errors.append(f'directives.{pid}.{kind}: invalid setting')
        if (provinces[pid]['sovereign_country_id'] != player
                or provinces[pid]['controller_country_id'] != player):
            if actual[pid] != kinds:
                errors.append(f'directives.{pid}: foreign diagnostic controls must remain default')
    return errors


def set_directive(state, province_id, kind, line_id, enabled, priority):
    from engine.core import _require
    _require(state)
    if (not all(isinstance(value, str) for value in (province_id, kind, line_id))
            or province_id not in state['directives'] or kind not in ('primary', 'manufacturing')
            or line_id not in state['directives'][province_id][kind]):
        raise ValueError('Provincia, tipo o linea produttiva non validi.')
    if type(enabled) is not bool or type(priority) is not int or not 1 <= priority <= 5:
        raise ValueError('Attività booleana e priorità intera da 1 (alta) a 5 (bassa) richieste.')
    province = next(p for p in state['scenario']['provinces'] if p['id'] == province_id)
    player = state['control']['player_country_id']
    if province['sovereign_country_id'] != player or province['controller_country_id'] != player:
        raise ValueError('Puoi modificare soltanto impianti nelle province interne controllate.')
    result = deepcopy(state)
    result['directives'][province_id][kind][line_id] = {'enabled': enabled, 'priority': priority}
    _require(result)
    return result


def preview_day(state):
    """Exact conditional projection: same current state, no additional future commands."""
    from engine.core import step_days
    projected = step_days(state, 1)
    scale = state['production']['scale']
    stocks_delta = {
        pid: {rid: projected['production']['stocks'][pid][rid] - quantity
              for rid, quantity in stocks.items()}
        for pid, stocks in state['production']['stocks'].items()
    }
    return {
        'ministerial_decisions': [e for e in projected['politics']['history'] if e['id'] >= state['politics']['next_id']],
        'public_freight': {
            'departures': projected['public_freight']['orders'][len(state['public_freight']['orders']):],
            'arrivals': [o for o in projected['public_freight']['orders'][:len(state['public_freight']['orders'])]
                         if o['status'] == 'delivered' and state['public_freight']['orders'][o['id']-1]['status'] == 'in_transit']},
        'distributions': {mid: {'distributed': {rid: q - state['distributions'][mid]['distributed'][rid]
                                               for rid, q in record['distributed'].items()},
                                'spent': record['last_spent'], 'deliveries': record['deliveries']}
                          for mid, record in projected['distributions'].items()},
        'ministries': {mid: {'spent': record['last_spent'],
                             'procured': {rid: sum(o['last_bought'] for oid, o in record['orders'].items()
                                                   if state['scenario']['ministries'][mid]['orders'][oid]['resource_id'] == rid)
                                          for rid in record['stocks']},
                             'stocks_delta': {rid: amount - state['ministries'][mid]['stocks'][rid]
                                              for rid, amount in record['stocks'].items()}}
                       for mid, record in projected['ministries'].items()},
        'treasury_delta': {cid: {key: value - state['treasury'][cid][key] for key, value in record.items()}
                           for cid, record in projected['treasury'].items()},
        'base_days_elapsed': state['clock']['days_elapsed'],
        'base_date': state['clock']['date'],
        'date': projected['clock']['date'],
        'scale': scale,
        'manufacturing': projected['production']['last_day_batches'],
        'primary': {sid: record['last_day_batches'] for sid, record in projected['supply'].items()},
        'stocks_delta': stocks_delta,
        'actors': {aid: {'consumed': record['last_consumed'],
                         'auto_bought': record['last_auto_bought'],
                         'auto_paid': record['last_auto_paid'],
                         **{key: record['last_' + key] for key in ('firm_bought', 'firm_paid', 'firm_sold', 'firm_received')},
                         'auto_shortfall': record['last_auto_shortfall'],
                         'auto_status': record['last_auto_status'],
                         'unmet_delta': {rid: amount - state['actors'][aid]['unmet'][rid]
                                         for rid, amount in record['unmet'].items()},
                         **{key: record[key] - state['actors'][aid][key] for key in ('wage_tax_paid', 'receipts_tax_paid')},
                         'public_aid': {rid: q - state['actors'][aid]['public_aid'][rid] for rid, q in record['public_aid'].items()},
                         'freight_received': record['freight_received'] - state['actors'][aid]['freight_received'],
                         'distribution_received': record['distribution_received'] - state['actors'][aid]['distribution_received'],
                         'public_received': record['public_received'] - state['actors'][aid]['public_received'],
                         'cash_delta': record['cash'] - state['actors'][aid]['cash'],
                         'wages_paid': record['wages_paid'] - state['actors'][aid]['wages_paid'],
                         'wages_received': record['wages_received'] - state['actors'][aid]['wages_received'],
                         'labor_supplied': record['last_labor_supplied'],
                         'labor_used': record['last_labor_used'],
                         'operating_paid': record['operating_paid'] - state['actors'][aid]['operating_paid'],
                         'operating_received': record['operating_received'] - state['actors'][aid]['operating_received'],
                         'production_produced': {rid: amount - state['actors'][aid]['production_produced'][rid]
                                                 for rid, amount in record['production_produced'].items()},
                         'stocks_delta': {rid: amount - state['actors'][aid]['stocks'][rid]
                                          for rid, amount in record['stocks'].items()}}
                   for aid, record in projected['actors'].items()},
        'note': 'Proiezione condizionata a stato e direttive attuali, incluse consegne previste; non è una garanzia dopo ulteriori comandi.',
    }
