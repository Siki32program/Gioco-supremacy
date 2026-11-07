"""Source-based taxes in local currency; funded procurement reconciled separately.

Rates are immutable scenario basis points. Cumulative bases retain fractional
cents across payments and saves, without storing a rounding residue separately.
"""
RATE_SCALE = 10000


def initialize_treasury(scenario):
    return {c['id']: {'cash': 0, 'wage_tax_received': 0, 'receipts_tax_received': 0, 'procurement_paid': 0, 'distribution_paid': 0, 'freight_paid': 0}
            for c in scenario['countries']}


def jurisdiction(state, actor_id):
    pid = state['scenario']['economic_actors'][actor_id]['province_id']
    return next(p['sovereign_country_id'] for p in state['scenario']['provinces'] if p['id'] == pid)


def tax_liability(state, actor_id):
    definition = state['scenario']['economic_actors'][actor_id]
    record = state['actors'][actor_id]
    rates = state['scenario'].get('fiscal_policy', {}).get(jurisdiction(state, actor_id), {})
    return {
        'wage_tax_paid': (record['wages_received'] * rates.get('wage_rate_bps', 0) // RATE_SCALE
                          if definition['kind'] == 'households' else 0),
        'receipts_tax_paid': ((sum(record['received'].values()) + record['operating_received'] + record.get('public_received', 0) + record.get('distribution_received', 0) + record.get('freight_received', 0))
                              * rates.get('enterprise_receipts_rate_bps', 0) // RATE_SCALE
                              if definition['kind'] == 'enterprise' else 0),
    }


def quote_receipts_tax(state, actor_id, gross_increment):
    """Pure tax increment for a hypothetical private sale; price quote stays gross."""
    if actor_id is None or state['scenario']['economic_actors'][actor_id]['kind'] != 'enterprise':
        return 0
    rate = state['scenario'].get('fiscal_policy', {}).get(jurisdiction(state, actor_id), {}).get('enterprise_receipts_rate_bps', 0)
    record = state['actors'][actor_id]
    base = sum(record['received'].values()) + record['operating_received'] + record.get('public_received', 0) + record.get('distribution_received', 0) + record.get('freight_received', 0)
    return (base + gross_increment) * rate // RATE_SCALE - base * rate // RATE_SCALE


def collect_actor_taxes(state, actor_id):
    """Trusted in-place withholding AFTER crediting gross income, before reuse.

    Every increment is <= the corresponding fresh gross receipt at rates <=100%.
    Never drain prior savings, forgive a due amount or create a tax receivable.
    """
    record = state['actors'][actor_id]
    liability = tax_liability(state, actor_id)
    increments = {key: amount - record[key] for key, amount in liability.items()}
    amount = sum(increments.values())
    if any(x < 0 for x in increments.values()) or amount > record['cash']:
        raise ValueError('Inconsistent source withholding: no debt or tax forgiveness allowed')
    record['cash'] -= amount
    record.update(liability)
    treasury = state['treasury'][jurisdiction(state, actor_id)]
    treasury['wage_tax_received'] += increments['wage_tax_paid']
    treasury['receipts_tax_received'] += increments['receipts_tax_paid']
    treasury['cash'] += amount


def collect_production_taxes(state):
    """Before sales/household demand, after production's quarantined income settles.

    Existing production cannot spend same-stage incoming services or wages, so
    gross receipts are still available at this boundary. No public command can
    interleave with the daily dispatcher or observe an untaxed intermediate state.
    """
    for aid in sorted(state['actors']):
        collect_actor_taxes(state, aid)


def validate_fiscal(state):
    errors = []
    expected = initialize_treasury(state['scenario'])
    actual = state['treasury']
    if set(actual) != set(expected):
        return ['treasury: exact country IDs required']
    for cid, record in actual.items():
        if any(type(value) is not int or value < 0 for value in record.values()):
            errors.append(f'treasury.{cid}: nonnegative JSON integers required')
    for aid, record in state['actors'].items():
        liability = tax_liability(state, aid)
        if any(record[key] != value for key, value in liability.items()):
            errors.append(f'actors.{aid}: source-tax liability mismatch')
        treasury = expected[jurisdiction(state, aid)]
        treasury['wage_tax_received'] += liability['wage_tax_paid']
        treasury['receipts_tax_received'] += liability['receipts_tax_paid']
        treasury['cash'] += sum(liability.values())
    for mid, ministry in state['ministries'].items():
        cid = state['scenario']['ministries'][mid]['country_id']
        expected[cid]['procurement_paid'] += ministry['spent']
        expected[cid]['cash'] -= ministry['spent']
    for mid, distribution in state['distributions'].items():
        cid = state['scenario']['ministries'][mid]['country_id']
        expected[cid]['distribution_paid'] += distribution['spent']
        expected[cid]['cash'] -= distribution['spent']
    for order in state['public_freight']['orders']:
        cid = state['scenario']['ministries'][order['origin_ministry_id']]['country_id']
        expected[cid]['freight_paid'] += order['fee']
        expected[cid]['cash'] -= order['fee']
    if actual != expected:
        errors.append('treasury: source-tax cash/receipt ledger mismatch')
    return errors
