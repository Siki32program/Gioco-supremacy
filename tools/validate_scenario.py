#!/usr/bin/env python3
"""Validate scenario structure and references; no downloads or file mutation."""
import argparse
import json
import math
import sys
from fractions import Fraction
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[1]
if __package__ in (None, ''):
    sys.path.insert(0, str(ROOT))
SCHEMA_PATH = ROOT / 'data/schema/scenario-v1.schema.json'
COLLECTIONS = (
    'sources', 'countries', 'central_banks', 'currencies', 'resources',
    'infrastructure_types', 'recipes', 'provinces',
)


def parse_json(text):
    """Reject duplicate object keys and non-standard NaN/Infinity literals."""
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError(f'Duplicate JSON key: {key}')
            result[key] = value
        return result

    def constant(value):
        raise ValueError(f'Non-finite JSON number: {value}')

    return json.loads(text, object_pairs_hook=pairs, parse_constant=constant)


def load_json(path):
    return parse_json(Path(path).read_text(encoding='utf-8'))


def validate_market_definition(scenario):
    definition = scenario['local_market']
    countries = {c['id'] for c in scenario['countries']}
    provinces = {p['id'] for p in scenario['provinces']}
    resources = {r['id'] for r in scenario['resources']}
    errors = []
    if set(definition['country_cash']) != countries:
        errors.append('local_market.country_cash: exact country IDs required')
    for value in definition['country_cash'].values():
        if type(value) is not int or value < 0:
            errors.append('local_market.country_cash: nonnegative integers required')
    for pid, venue in definition['venues'].items():
        if pid not in provinces:
            errors.append('local_market.venues: unknown province')
        if type(venue['cash']) is not int or venue['cash'] < 0:
            errors.append('local_market.venues.cash: nonnegative integer required')
        for rid, good in venue['goods'].items():
            if rid not in resources:
                errors.append('local_market.goods: unknown resource')
            if (type(good['stock']) is not int or good['stock'] < 0
                    or type(good['price']) is not int or good['price'] <= 0):
                errors.append('local_market.goods: integer stock and positive integer price required')
            if scenario['schema_version'] in (5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
                pricing = good['pricing']
                if (any(type(value) is not int or value <= 0 for value in pricing.values())
                        or pricing['scarcity_below'] >= pricing['surplus_above']
                        or not pricing['scarcity_price'] >= good['price'] >= pricing['surplus_price']):
                    errors.append('local_market.pricing: positive integer thresholds must increase and prices must not increase with inventory')

    return errors


def validate_scenario(document):
    """Return all actionable errors. Empty list means valid contract, not historic truth."""
    version = document.get("schema_version") if isinstance(document, dict) else None
    schema_path = (ROOT / f"data/schema/scenario-v{version}.schema.json"
                   if type(version) is int and version in (2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21) else SCHEMA_PATH)
    schema = load_json(schema_path)
    collections = (COLLECTIONS + (("transport_routes",) if version in (2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21) else ())
                   + (("primary_sources",) if version in (3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21) else ()))
    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    errors = []

    def finite(value, path='$'):
        if isinstance(value, float) and not math.isfinite(value):
            errors.append(f'{path}: non-finite number')
        elif isinstance(value, dict):
            for key, item in value.items():
                finite(item, f'{path}.{key}')
        elif isinstance(value, list):
            for i, item in enumerate(value):
                finite(item, f'{path}[{i}]')

    finite(document)
    for error in validator.iter_errors(document):
        path = '$' + ''.join(f'[{part}]' if isinstance(part, int) else f'.{part}'
                             for part in error.absolute_path)
        errors.append(f'{path}: {error.message}')
    if errors:
        return sorted(errors)

    indexes = {}
    for collection in collections:
        indexes[collection] = {}
        for i, entity in enumerate(document[collection]):
            if entity['id'] in indexes[collection]:
                errors.append(f'{collection}[{i}].id: duplicate ID {entity["id"]}')
            indexes[collection][entity['id']] = entity
    if errors:
        return sorted(errors)

    def reference(collection, value, path):
        if value not in indexes[collection]:
            errors.append(f'{path}: unknown {collection} ID {value}')
            return None
        return indexes[collection][value]

    def unique_values(items, field, path):
        seen = set()
        for i, item in enumerate(items):
            value = item[field]
            if value in seen:
                errors.append(f'{path}[{i}].{field}: duplicate {value}')
            seen.add(value)

    for collection in collections[1:]:
        for entity in document[collection]:
            path = f'{collection}.{entity["id"]}.provenance'
            for source in entity['provenance']['source_ids']:
                reference('sources', source, path)
            if (document['scenario_kind'] == 'historical'
                    and entity['provenance']['quality'] == 'synthetic'):
                errors.append(f'{path}: historical scenario contains synthetic data')

    if not any(country['playable'] for country in document['countries']):
        errors.append('countries: at least one playable country is required')

    for country in document['countries']:
        path = f'countries.{country["id"]}'
        currency = reference('currencies', country['currency_id'], path + '.currency_id')
        capital = reference('provinces', country['capital_province_id'], path + '.capital_province_id')
        if capital and capital['sovereign_country_id'] != country['id']:
            errors.append(f'{path}.capital_province_id: capital must belong to country')
        if currency:
            bank = indexes['central_banks'].get(currency['central_bank_id'])
            if bank and country['id'] not in bank['member_country_ids']:
                errors.append(f'{path}.currency_id: country not in issuing central bank members')

    for currency in document['currencies']:
        reference('central_banks', currency['central_bank_id'], f'currencies.{currency["id"]}.central_bank_id')
    for bank in document['central_banks']:
        for member in bank['member_country_ids']:
            country = reference('countries', member, f'central_banks.{bank["id"]}.member_country_ids')
            if country:
                currency = indexes['currencies'].get(country['currency_id'])
                if currency and currency['central_bank_id'] != bank['id']:
                    errors.append(f'central_banks.{bank["id"]}: member {member} uses another issuing bank')

    for recipe in document['recipes']:
        path = f'recipes.{recipe["id"]}'
        for direction in ('inputs', 'outputs'):
            unique_values(recipe[direction], 'resource_id', path + '.' + direction)
            for quantity in recipe[direction]:
                reference('resources', quantity['resource_id'], path + '.' + direction)
        for infrastructure in recipe['required_infrastructure_ids']:
            reference('infrastructure_types', infrastructure, path + '.required_infrastructure_ids')

    for province in document['provinces']:
        path = f'provinces.{province["id"]}'
        for field in ('sovereign_country_id', 'controller_country_id'):
            reference('countries', province[field], path + '.' + field)
        for neighbor_id in province['adjacent_province_ids']:
            neighbor = reference('provinces', neighbor_id, path + '.adjacent_province_ids')
            if neighbor_id == province['id']:
                errors.append(f'{path}: self adjacency is not allowed')
            elif neighbor and province['id'] not in neighbor['adjacent_province_ids']:
                errors.append(f'{path}: adjacency to {neighbor_id} must be reciprocal')
        for collection, field, target in (
            ('stocks', 'resource_id', 'resources'),
            ('infrastructure', 'infrastructure_id', 'infrastructure_types'),
            ('production', 'recipe_id', 'recipes'),
        ):
            unique_values(province[collection], field, path + '.' + collection)
            for item in province[collection]:
                reference(target, item[field], path + '.' + collection)
        available = {item['infrastructure_id'] for item in province['infrastructure']
                     if item['capacity'] > 0}
        for production in province['production']:
            recipe = indexes['recipes'].get(production['recipe_id'])
            if recipe and production['batches_per_day_capacity'] > 0:
                missing = set(recipe['required_infrastructure_ids']) - available
                if missing:
                    errors.append(f'{path}.production: missing active infrastructure {sorted(missing)}')
    seen_routes = set()
    for route in document.get('transport_routes', []):
        path = f'transport_routes.{route["id"]}'
        origin = reference('provinces', route['origin'], path + '.origin')
        destination = reference('provinces', route['destination'], path + '.destination')
        if origin and destination and (
            origin['id'] == destination['id']
            or destination['id'] not in origin['adjacent_province_ids']
        ):
            errors.append(f'{path}: route endpoints must be adjacent and distinct')
        key = (tuple(sorted((route['origin'], route['destination']))), route['mode'])
        if key in seen_routes:
            errors.append(f'{path}: duplicate undirected edge/mode')
        seen_routes.add(key)
        if type(route['duration_days']) is not int:
            errors.append(f'{path}.duration_days: expected integer')
        unique_values(route['resource_limits'], 'resource_id', path + '.resource_limits')
        for limit in route['resource_limits']:
            reference('resources', limit['resource_id'], path + '.resource_limits')
            if (Fraction(str(limit['daily_capacity'])) * 1000000).denominator != 1:
                errors.append(f'{path}: capacity requires at most six decimal places')
    for source in document.get('primary_sources', []):
        path = f'primary_sources.{source["id"]}'
        province = reference('provinces', source['province_id'], path + '.province_id')
        reference('resources', source['resource_id'], path + '.resource_id')
        unique_values(source['inputs'], 'resource_id', path + '.inputs')
        quantities = [source['reserve'], source['output_per_batch'], source['batches_per_day_capacity']]
        for item in source['inputs']:
            reference('resources', item['resource_id'], path + '.inputs')
            quantities.append(item['amount'])
        if any((Fraction(str(value)) * 1000000).denominator != 1 for value in quantities):
            errors.append(f'{path}: quantities require at most six decimal places')
        installed = {item['infrastructure_id']: item['capacity'] for item in province['infrastructure']} if province else {}
        for iid in source['required_infrastructure_ids']:
            infrastructure = reference('infrastructure_types', iid, path + '.required_infrastructure_ids')
            if infrastructure and infrastructure['capacity_unit'] != 'lotti/giorno':
                errors.append(f'{path}: primary extraction requires infrastructure unit lotti/giorno')
            if source['batches_per_day_capacity'] > 0 and installed.get(iid, 0) <= 0:
                errors.append(f'{path}: missing active infrastructure {iid}')
    if version in (4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
        errors.extend(validate_market_definition(document))
    if version in (6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
        provinces = {p['id'] for p in document['provinces']}
        resources = {r['id'] for r in document['resources']}
        for aid, actor in document['economic_actors'].items():
            if not aid or actor['province_id'] not in provinces:
                errors.append('economic_actors: invalid ID or province')
            if type(actor['cash']) is not int:
                errors.append('economic_actors.cash: integer required')
            for field in ('stocks', 'daily_consumption'):
                if not set(actor[field]) <= resources or any(type(v) is not int for v in actor[field].values()):
                    errors.append('economic_actors: unknown resource or noninteger quantity')
            if actor['kind'] == 'enterprise' and actor['daily_consumption']:
                errors.append('economic_actors: enterprises cannot have household consumption')
    if version in (7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
        provinces_by_id = {p['id']: p for p in document['provinces']}
        actors = document['economic_actors']
        for pid, lines in document['enterprise_production'].items():
            if pid not in provinces_by_id:
                errors.append('enterprise_production: unknown province')
                continue
            recipes = {line['recipe_id'] for line in provinces_by_id[pid]['production']}
            for rid, assignment in lines.items():
                if rid not in recipes or type(assignment['fee_per_batch']) is not int:
                    errors.append('enterprise_production: invalid line or noninteger fee')
                for field in ('actor_id', 'fee_recipient_id'):
                    actor = actors.get(assignment[field])
                    if actor is None or actor['kind'] != 'enterprise' or actor['province_id'] != pid:
                        errors.append('enterprise_production: owner and service recipient must be local enterprises')
                if assignment['actor_id'] == assignment['fee_recipient_id']:
                    errors.append('enterprise_production: service recipient must differ from payer')
    if version in (8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
        actors = document['economic_actors']
        for actor in actors.values():
            capacity = actor['labor_capacity_per_day']
            if type(capacity) is not int or (actor['kind'] != 'households' and capacity != 0):
                errors.append('employment: only households can supply integer labor capacity')
        assignments = document['enterprise_production']
        for pid, lines in document['employment'].items():
            if pid not in {p['id'] for p in document['provinces']}:
                errors.append('employment: unknown province')
            for rid, contract in lines.items():
                if rid not in assignments.get(pid, {}):
                    errors.append('employment: contract requires an enterprise-assigned manufacturing line')
                household = actors.get(contract['household_id'])
                if household is None or household['kind'] != 'households' or household['province_id'] != pid:
                    errors.append('employment: household must exist in the same province')
                if any(type(contract[key]) is not int for key in ('labor_per_batch', 'wage_per_batch')):
                    errors.append('employment: integer labor and wage required')
    if version in (9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
        for aid, policy in document['household_purchases'].items():
            actor = document['economic_actors'].get(aid)
            if actor is None or actor['kind'] != 'households':
                errors.append('household_purchases: policy requires an existing household')
                continue
            if type(policy['daily_budget']) is not int:
                errors.append('household_purchases: integer daily budget required')
            seen = set()
            for item in policy['basket']:
                rid = item['resource_id']
                if rid in seen or actor['daily_consumption'].get(rid, 0) <= 0:
                    errors.append('household_purchases: unique resources with positive daily need required')
                seen.add(rid)
                if any(type(item[key]) is not int for key in ('lot_size', 'max_unit_price')):
                    errors.append('household_purchases: integer lot and price cap required')
    if version in (10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
        recipes = {r['id']: r for r in document['recipes']}
        for aid, policy in document['enterprise_trading'].items():
            actor = document['economic_actors'].get(aid)
            if actor is None or actor['kind'] != 'enterprise':
                errors.append('enterprise_trading: existing enterprise required')
                continue
            allowed = {'purchases': set(), 'sales': set()}
            for pid, lines in document['enterprise_production'].items():
                for recipe_id, assignment in lines.items():
                    if assignment['actor_id'] == aid:
                        for side, direction in (('purchases', 'inputs'), ('sales', 'outputs')):
                            allowed[side].update(x['resource_id'] for x in recipes.get(recipe_id, {}).get(direction, []))
            if any(type(policy[k]) is not int for k in ('daily_budget', 'cash_reserve')):
                errors.append('enterprise_trading: integer budget and cash reserve required')
            seen = set()
            for side in ('purchases', 'sales'):
                for item in policy[side]:
                    rid = item['resource_id']
                    if rid in seen or rid not in allowed[side]:
                        errors.append('enterprise_trading: unique, disjoint assigned recipe inputs/outputs required')
                    seen.add(rid)
                    if any(type(v) is not int for k, v in item.items() if k != 'resource_id'):
                        errors.append('enterprise_trading: integer quantities and prices required')
    if version in (11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
        policies = document['fiscal_policy']
        if set(policies) != {c['id'] for c in document['countries']}:
            errors.append('fiscal_policy: exact country IDs required')
        for policy in policies.values():
            if any(type(rate) is not int for rate in policy.values()):
                errors.append('fiscal_policy: integer basis-point rates required')
    if version in (12, 13, 14, 15, 16, 17, 18, 19, 20, 21):
        provinces = {p['id']: p for p in document['provinces']}
        recipes = {r['id']: r for r in document['recipes']}
        resources = {r['id'] for r in document['resources']}
        for mid, ministry in document['ministries'].items():
            province = provinces.get(ministry['province_id'])
            if province is None or province['sovereign_country_id'] != ministry['country_id']:
                errors.append('ministries: province must belong to the declared country')
            if type(ministry['daily_budget']) is not int:
                errors.append('ministries: integer budget required')
            seen = set()
            for order in ministry['orders'].values():
                supplier = document['economic_actors'].get(order['supplier_id'])
                if supplier is None or supplier['kind'] != 'enterprise' or supplier['province_id'] != ministry['province_id']:
                    errors.append('ministries: local enterprise supplier required')
                outputs = set()
                for lines in document['enterprise_production'].values():
                    for recipe_id, assignment in lines.items():
                        if assignment['actor_id'] == order['supplier_id']:
                            outputs.update(x['resource_id'] for x in recipes.get(recipe_id, {}).get('outputs', []))
                rid = order['resource_id']
                if rid in seen or rid not in resources or rid not in outputs:
                    errors.append('ministries: unique resources produced by the supplier required')
                seen.add(rid)
                if any(type(v) is not int for k, v in order.items() if k not in ('supplier_id', 'resource_id')):
                    errors.append('ministries: integer contract quantities and prices required')
    if version in (13, 14, 15, 16, 17, 18, 19, 20, 21):
        for mid, policy in document['public_distribution'].items():
            ministry = document['ministries'].get(mid)
            if ministry is None:
                errors.append('public_distribution: existing ministry required')
                continue
            if type(policy['daily_budget']) is not int or any(type(v) is not int for v in policy['reserves'].values()):
                errors.append('public_distribution: integer budget and reserves required')
            available = {o['resource_id'] for o in ministry['orders'].values()}
            available.update(plan['resource_id'] for plan in document.get('public_freight', {}).values()
                             if plan['destination_ministry_id'] == mid)
            seen = set()
            resources = set()
            for delivery in policy['deliveries'].values():
                rid = delivery['resource_id']
                resources.add(rid)
                pair = (delivery['household_id'], rid)
                household = document['economic_actors'].get(delivery['household_id'])
                provider = document['economic_actors'].get(delivery['provider_id'])
                if (household is None or household['kind'] != 'households'
                        or household['province_id'] != ministry['province_id']
                        or household['daily_consumption'].get(rid, 0) <= 0):
                    errors.append('public_distribution: local household with positive need required')
                if provider is None or provider['kind'] != 'enterprise' or provider['province_id'] != ministry['province_id']:
                    errors.append('public_distribution: local enterprise service provider required')
                if pair in seen or rid not in available:
                    errors.append('public_distribution: unique household/resource and procured resource required')
                seen.add(pair)
                if any(type(delivery[k]) is not int for k in ('daily_limit', 'lot_size', 'fee_per_lot')):
                    errors.append('public_distribution: integer quantities and fees required')
            if set(policy['reserves']) != resources:
                errors.append('public_distribution: exact delivered resource reserves required')
    if version in (14, 15, 16, 17, 18, 19, 20, 21):
        ministries = document['ministries']
        provinces = {p['id']: p for p in document['provinces']}
        routes = {r['id']: r for r in document['transport_routes']}
        resources = {r['id'] for r in document['resources']}
        for plan in document['public_freight'].values():
            origin, dest = (ministries.get(plan[k]) for k in ('origin_ministry_id', 'destination_ministry_id'))
            if origin is None or dest is None:
                errors.append('public_freight: existing ministries required')
                continue
            op, dp = provinces.get(origin['province_id']), provinces.get(dest['province_id'])
            route = routes.get(plan['route_id'])
            if (op is None or dp is None or op['id'] == dp['id'] or origin['country_id'] != dest['country_id']
                    or dp['id'] not in op['adjacent_province_ids']
                    or any(p['sovereign_country_id'] != origin['country_id'] or p['controller_country_id'] != origin['country_id'] for p in (op, dp))):
                errors.append('public_freight: adjacent domestic controlled deposits required')
            if (route is None or {route['origin'], route['destination']} != {origin['province_id'], dest['province_id']}
                    or plan['resource_id'] not in resources
                    or not any(x['resource_id'] == plan['resource_id'] for x in route['resource_limits'])):
                errors.append('public_freight: configured route/resource required')
            provider = document['economic_actors'].get(plan['provider_id'])
            if provider is None or provider['kind'] != 'enterprise' or provider['province_id'] != origin['province_id']:
                errors.append('public_freight: local origin enterprise provider required')
            if any(type(plan[k]) is not int for k in ('daily_limit', 'origin_reserve', 'target_stock', 'daily_budget', 'fee_per_lot', 'lot_size')):
                errors.append('public_freight: integer limits and fees required')
    if version in (15, 16, 17, 18, 19, 20, 21) and not errors:
        from engine.politics import validate_governance
        errors.extend(validate_governance(document))
    if version in (16, 17, 18, 19, 20, 21) and not errors:
        from engine.cabinet import validate_cabinet_definition
        errors.extend(validate_cabinet_definition(document))
    if version in (17, 18, 19, 20, 21) and not errors:
        from engine.programs import validate_programs
        errors.extend(validate_programs(document))
    if version in (18, 19, 20, 21) and not errors:
        from engine.premier import validate_premiership_definition
        errors.extend(validate_premiership_definition(document))
    if version in (19, 20, 21) and not errors:
        from engine.parliament import validate_parliament_definition
        errors.extend(validate_parliament_definition(document))
    if version in (20, 21) and not errors:
        from engine.coalition import validate_coalition_definition
        errors.extend(validate_coalition_definition(document))
    if version == 21 and not errors:
        from engine.commitments import validate_commitment_definition
        errors.extend(validate_commitment_definition(document))
    return sorted(errors)


def initialize_country_control(document, player_country_id):
    """Minimal initialization contract, NOT a complete campaign/savegame.

    Copies validated scenario institutions; only the selected player country is
    converted. Reference government and the source document are never mutated.
    """
    from copy import deepcopy

    errors = validate_scenario(document)
    if errors:
        raise ValueError('Invalid scenario:\n' + '\n'.join(errors))
    countries = {country['id']: country for country in document['countries']}
    if player_country_id not in countries or not countries[player_country_id]['playable']:
        raise ValueError('Player country must exist and be playable')
    state = {
        'scenario_id': document['id'],
        'player_country_id': player_country_id,
        'countries': {
            key: {'control': 'ai', 'government': deepcopy(country['reference_government'])}
            for key, country in countries.items()
        },
    }
    state['countries'][player_country_id] = {
        'control': 'player',
        'government': {'kind': 'parliamentary_monarchy', 'label': 'Monarchia parlamentare'},
    }
    return state


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('scenario', type=Path)
    args = parser.parse_args(argv)
    try:
        document = load_json(args.scenario)
        errors = validate_scenario(document)
    except (OSError, ValueError) as error:
        print(f'ERRORE: {error}', file=sys.stderr)
        return 1
    if errors:
        for error in errors:
            print(f'ERRORE: {error}', file=sys.stderr)
        return 1
    print(f'VALIDO: {document["id"]} ({len(document["countries"])} Stati, '
          f'{len(document["provinces"])} province; {document["scenario_kind"]}).')
    print('Validità strutturale e referenziale, non certificazione storica o bilanciamento.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
