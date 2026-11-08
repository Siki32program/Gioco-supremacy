"""Deterministic daily production and transport; local markets; bounded ministerial political simulation."""
from copy import deepcopy
from datetime import date, timedelta

from jsonschema import Draft202012Validator, FormatChecker

from tools.validate_scenario import (
    ROOT, initialize_country_control, load_json, validate_scenario,
)

from engine.production import initialize_production, run_production_day, validate_production

from engine.commitments import review_commitments_day, validate_commitments
from engine.coalition import initialize_coalition, validate_coalition
from engine.parliament import initialize_parliament, validate_parliament
from engine.premier import initialize_prime_minister, validate_prime_minister
from engine.cabinet import initialize_cabinet, validate_cabinet
from engine.politics import initialize_politics, validate_politics, review_ministers_day
from engine.public_controls import initialize_public_controls, validate_public_controls
from engine.public_freight import initialize_public_freight, dispatch_public_day, deliver_public_day, validate_public_freight
from engine.delivery_audit import initialize_delivery_audit, validate_delivery_audit
from engine.distribution import initialize_distributions, distribute_day, validate_distributions
from engine.ministries import initialize_ministries, procure_day, validate_ministries
from engine.fiscal import initialize_treasury, collect_production_taxes, validate_fiscal
from engine.enterprises import trade_enterprises_day, validate_enterprise_trading
from engine.households import purchase_essentials_day, validate_household_purchases
from engine.actors import initialize_actors, validate_actors, consume_day
from engine.market import initialize_market, validate_market
from engine.directives import initialize_directives, validate_directives
from engine.supply import initialize_supply, validate_supply
from engine.transport import initialize_transport, deliver_day, validate_transport

DAY_UNITS = 45000
UNITS_PER_MS = {1: 10, 2: 18, 3: 45}  # 4500, 2500, 1000 ms per game day
UINT32_MAX = 2**32 - 1
STATE_SCHEMA = ROOT / 'data/schema/engine-state-v27.schema.json'


def _integer(value, name, minimum=0, maximum=None):
    # bool is an int in Python, but is never accepted as a clock/seed parameter.
    if type(value) is not int or value < minimum or (maximum is not None and value > maximum):
        raise ValueError(f'{name}: expected integer in [{minimum}, {maximum}]')


def validate_state(state):
    errors = [f'{list(error.absolute_path)}: {error.message}' for error in
              Draft202012Validator(load_json(STATE_SCHEMA), format_checker=FormatChecker()).iter_errors(state)]
    if errors:
        return sorted(errors)
    for path, value in (
        ('schema_version', state['schema_version']),
        *[(f'clock.{key}', state['clock'][key]) for key in ('days_elapsed', 'speed', 'progress_units')],
        *[(f'rng.{key}', state['rng'][key]) for key in ('initial_seed', 'state', 'draws')],
    ):
        if type(value) is not int:
            errors.append(f'{path}: expected JSON integer, not boolean or float')
    errors.extend(validate_scenario(state['scenario']))
    if errors:
        return errors
    if state['scenario']['schema_version'] not in (2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
        return ['Engine requires scenario v2 through v21 with explicit domains']
    try:
        expected_control = initialize_country_control(state['scenario'], state['control']['player_country_id'])
    except ValueError as error:
        return [str(error)]
    # This diagnostic engine has no institutional mutations or throne transfer yet.
    if state['control'] != expected_control:
        errors.append('control: inconsistent with scenario initialization')
    try:
        expected_date = (date.fromisoformat(state['scenario']['reference_date'])
                         + timedelta(days=state['clock']['days_elapsed'])).isoformat()
        if state['clock']['date'] != expected_date:
            errors.append('clock.date: inconsistent with elapsed days')
    except (OverflowError, ValueError):
        errors.append('clock.days_elapsed: date outside supported calendar')
    if state['rng']['draws'] == 0 and state['rng']['state'] != state['rng']['initial_seed']:
        errors.append('rng.state: must equal seed before first draw')
    audit_errors = validate_delivery_audit(state)
    if audit_errors:
        return errors + audit_errors
    errors.extend(validate_prime_minister(state))
    errors.extend(validate_parliament(state))
    errors.extend(validate_coalition(state))
    errors.extend(validate_commitments(state))
    errors.extend(validate_public_controls(state))
    cabinet_errors = validate_cabinet(state)
    if cabinet_errors:
        return errors + cabinet_errors
    errors.extend(validate_politics(state))
    errors.extend(validate_transport(state))
    errors.extend(validate_supply(state))
    errors.extend(validate_directives(state))
    errors.extend(validate_actors(state))
    if not errors:
        errors.extend(validate_public_freight(state))
    if not errors:
        errors.extend(validate_household_purchases(state))
        errors.extend(validate_enterprise_trading(state))
        errors.extend(validate_distributions(state))
    if not errors:
        errors.extend(validate_ministries(state))
    if not errors:
        errors.extend(validate_fiscal(state))
    if not errors:
        errors.extend(validate_market(state))
    if not errors:
        errors.extend(validate_production(state))
    return errors


def _require(state):
    errors = validate_state(state)
    if errors:
        raise ValueError('Invalid engine state:\n' + '\n'.join(errors))


def create_state(scenario, player_country_id, seed=1):
    _integer(seed, 'seed', 1, UINT32_MAX)
    control = initialize_country_control(scenario, player_country_id)
    if scenario['schema_version'] not in (2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
        raise ValueError('Engine requires scenario v2 through v21 with explicit domains')
    state = {
        'schema_version': 27,
        'engine_version': 'delivery-audit-1',
        'actors': initialize_actors(scenario),
        'market': initialize_market(scenario),
        'treasury': initialize_treasury(scenario),
        'ministries': initialize_ministries(scenario),
        'distributions': initialize_distributions(scenario),
        'delivery_audit': initialize_delivery_audit(scenario),
        'public_freight': initialize_public_freight(),
        'public_controls': initialize_public_controls(scenario),
        'politics': initialize_politics(scenario),
        'cabinet': initialize_cabinet(scenario),
        'prime_minister': initialize_prime_minister(scenario),
        'parliament': initialize_parliament(scenario),
        'coalition': initialize_coalition(),
        'directives': initialize_directives(scenario),
        'supply': initialize_supply(scenario),
        'transport': initialize_transport(),
        'production': initialize_production(scenario),
        'scenario': deepcopy(scenario),
        'control': control,
        'clock': {'date': scenario['reference_date'], 'days_elapsed': 0,
                  'paused': True, 'speed': 1, 'progress_units': 0},
        'rng': {'algorithm': 'xorshift32-v1', 'initial_seed': seed,
                'state': seed, 'draws': 0},
    }
    _require(state)
    return state


def set_paused(state, paused):
    _require(state)
    if type(paused) is not bool:
        raise ValueError('paused must be boolean')
    result = deepcopy(state)
    result['clock']['paused'] = paused
    return result


def set_speed(state, speed):
    _require(state)
    _integer(speed, 'speed', 1, 3)
    result = deepcopy(state)
    result['clock']['speed'] = speed
    # Progress is in game-day units; changing speed preserves fractional progress.
    return result


def _advance_days_in_place(state, days):
    try:
        new_date = date.fromisoformat(state['clock']['date']) + timedelta(days=days)
    except (OverflowError, ValueError) as error:
        raise ValueError('Requested advance exceeds supported calendar') from error
    # Preflight above avoids partial dispatch even on calendar overflow.
    for _ in range(days):
        state['clock']['date'] = (date.fromisoformat(state['clock']['date'])
                                  + timedelta(days=1)).isoformat()
        review_ministers_day(state)
        deliver_day(state)
        deliver_public_day(state)
        trade_enterprises_day(state, 'purchases')
        run_production_day(state)
        collect_production_taxes(state)
        procure_day(state)
        dispatch_public_day(state)
        trade_enterprises_day(state, 'sales')
        purchase_essentials_day(state)
        distribute_day(state)
        consume_day(state)
        state['clock']['days_elapsed'] += 1
        review_commitments_day(state)
    assert state['clock']['date'] == new_date.isoformat()


def step_days(state, days=1):
    """Explicit headless stepping, independent of pause. Not the UI real-time path."""
    _require(state)
    _integer(days, 'days')
    result = deepcopy(state)
    _advance_days_in_place(result, days)
    return result


def advance_elapsed(state, elapsed_ms):
    """Caller supplies elapsed integer milliseconds; no wall clock or offline catchup."""
    _require(state)
    _integer(elapsed_ms, 'elapsed_ms')
    result = deepcopy(state)
    if result['clock']['paused']:
        return result
    total = result['clock']['progress_units'] + elapsed_ms * UNITS_PER_MS[result['clock']['speed']]
    days, remainder = divmod(total, DAY_UNITS)
    _advance_days_in_place(result, days)
    result['clock']['progress_units'] = remainder
    return result


def draw_u32(state):
    """Return (new state, deterministic integer). Not cryptographic randomness."""
    _require(state)
    result = deepcopy(state)
    value = result['rng']['state']
    value ^= (value << 13) & UINT32_MAX
    value ^= value >> 17
    value ^= (value << 5) & UINT32_MAX
    result['rng']['state'] = value
    result['rng']['draws'] += 1
    return result, value
