"""Regression coverage for scenario-defined networks, not engine constants."""
import copy
import tempfile
import unittest
from pathlib import Path

from jsonschema import Draft202012Validator

from engine.core import create_state, step_days, validate_state
from engine.persistence import load_game, save_game
from engine.transport import dispatch
from tools.validate_scenario import ROOT, load_json, validate_scenario


class ConfiguredTransportTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/synthetic-v2.json')

    def state(self):
        return create_state(self.scenario, 'ALBA', 42)

    def send(self, state=None, resource='GRAIN', amount=5, route_id=None):
        return dispatch(state or self.state(), 'ALBA_NORD', 'ALBA_SUD', resource, amount, route_id)

    def test_schema_and_fixture(self):
        Draft202012Validator.check_schema(load_json(ROOT / 'data/schema/scenario-v2.schema.json'))
        self.assertEqual(validate_scenario(self.scenario), [])

    def test_configured_durations_differ_by_mode(self):
        road = self.send()
        grid = self.send(road, resource='ENERGY', amount=1)
        self.assertEqual(grid['transport']['orders'][0]['arrival_day'], 2)
        self.assertEqual(grid['transport']['orders'][1]['arrival_day'], 1)
        next_day = step_days(grid)
        self.assertEqual([o['status'] for o in next_day['transport']['orders']], ['in_transit', 'delivered'])
        self.assertEqual(validate_state(next_day), [])

    def test_capacity_and_duration_come_from_scenario(self):
        route = self.scenario['transport_routes'][0]
        route['duration_days'] = 4
        route['resource_limits'][0]['daily_capacity'] = 3
        state = self.send(amount=3)
        self.assertEqual(state['transport']['orders'][0]['arrival_day'], 4)
        with self.assertRaises(ValueError):
            self.send(state, amount='0.000001')
        self.assertEqual(step_days(state, 3)['transport']['orders'][0]['status'], 'in_transit')
        self.assertEqual(step_days(state, 4)['transport']['orders'][0]['status'], 'delivered')

    def test_mode_selection_is_explicit_when_ambiguous(self):
        rail = copy.deepcopy(self.scenario['transport_routes'][0])
        rail.update(id='ALBA_RAIL', mode='rail', duration_days=3)
        self.scenario['transport_routes'].append(rail)
        with self.assertRaisesRegex(ValueError, 'univoca'):
            self.send()
        state = self.send(route_id='ALBA_RAIL')
        self.assertEqual(state['transport']['orders'][0]['route_id'], 'ALBA_RAIL')
        self.assertEqual(state['transport']['orders'][0]['arrival_day'], 3)
        state = self.send(state, amount=10, route_id='ALBA_ROAD')
        self.assertEqual(validate_state(state), [])

    def test_reverse_direction_shares_configured_route_capacity(self):
        state = step_days(self.send(amount=10), 2)
        state = dispatch(state, 'ALBA_SUD', 'ALBA_NORD', 'GRAIN', 7, 'ALBA_ROAD')
        with self.assertRaises(ValueError):
            self.send(state, amount=4, route_id='ALBA_ROAD')

    def test_closed_resource_and_no_network_have_no_implicit_fallback(self):
        self.scenario['transport_routes'][0]['resource_limits'][0]['daily_capacity'] = 0
        with self.assertRaises(ValueError):
            self.send(amount=1)
        self.scenario['transport_routes'] = []
        self.assertEqual(validate_scenario(self.scenario), [])
        with self.assertRaises(ValueError):
            self.send()

    def test_wrong_route_or_resource_is_rejected_without_mutating(self):
        state = self.state()
        before = copy.deepcopy(state)
        for resource, route in [('GRAIN', 'ALBA_GRID'), ('ENERGY', 'ALBA_ROAD'), ('GRAIN', 'MISSING')]:
            with self.subTest(resource=resource, route=route), self.assertRaises(ValueError):
                self.send(state, resource=resource, route_id=route)
        self.assertEqual(state, before)

    def test_snapshot_preserves_configured_network_on_resume(self):
        state = self.send()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'save.json'
            save_game(state, path)
            self.scenario['transport_routes'][0]['duration_days'] = 9
            resumed = load_game(path)
            self.assertEqual(resumed['scenario']['transport_routes'][0]['duration_days'], 2)
            self.assertEqual(step_days(resumed, 2), step_days(state, 2))

    def test_order_route_or_schedule_tampering_is_rejected(self):
        original = self.send()
        for key, value in [('route_id', 'ALBA_GRID'), ('arrival_day', 3)]:
            state = copy.deepcopy(original)
            state['transport']['orders'][0][key] = value
            self.assertTrue(validate_state(state))

    def test_legacy_scenario_validates_but_is_not_silently_converted(self):
        legacy = load_json(ROOT / 'data/scenarios/synthetic-v1.json')
        self.assertEqual(validate_scenario(legacy), [])
        with self.assertRaisesRegex(ValueError, 'scenario v2'):
            create_state(legacy, 'ALBA')

    def test_old_state_version_is_not_silently_loaded(self):
        state = self.state()
        state['schema_version'] = 3
        state['engine_version'] = 'transport-1'
        self.assertTrue(validate_state(state))


class NetworkValidationTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/synthetic-v2.json')

    def invalid(self, expected):
        errors = validate_scenario(self.scenario)
        self.assertTrue(any(expected in error for error in errors), errors)

    def test_missing_network(self):
        del self.scenario['transport_routes']
        self.invalid('transport_routes')

    def test_duplicate_id(self):
        self.scenario['transport_routes'].append(copy.deepcopy(self.scenario['transport_routes'][0]))
        self.invalid('duplicate ID')

    def test_duplicate_undirected_edge_and_mode(self):
        route = copy.deepcopy(self.scenario['transport_routes'][0])
        route.update(id='REVERSE', origin='ALBA_SUD', destination='ALBA_NORD')
        self.scenario['transport_routes'].append(route)
        self.invalid('duplicate undirected edge/mode')

    def test_unknown_province(self):
        self.scenario['transport_routes'][0]['origin'] = 'UNKNOWN'
        self.invalid('unknown provinces')

    def test_nonadjacent_or_self_route(self):
        for destination in ('ALBA_NORD', 'BRUMA_CENTRO'):
            self.scenario['transport_routes'][0]['destination'] = destination
            self.invalid('adjacent and distinct')

    def test_unknown_resource(self):
        self.scenario['transport_routes'][0]['resource_limits'][0]['resource_id'] = 'UNKNOWN'
        self.invalid('unknown resources')

    def test_duplicate_resource(self):
        limits = self.scenario['transport_routes'][0]['resource_limits']
        limits.append(copy.deepcopy(limits[0]))
        self.invalid('duplicate GRAIN')

    def test_duration(self):
        for value in (0, -1, 1.5, True, 3651, 2.0):
            self.scenario['transport_routes'][0]['duration_days'] = value
            self.invalid('duration_days')

    def test_capacity(self):
        for value in (-1, float('nan'), float('inf'), 0.0000001, True):
            self.scenario['transport_routes'][0]['resource_limits'][0]['daily_capacity'] = value
            self.assertTrue(validate_scenario(self.scenario))

    def test_missing_provenance_and_wrong_mode(self):
        del self.scenario['transport_routes'][0]['provenance']
        self.invalid('provenance')
        self.scenario['transport_routes'][0]['mode'] = 'teleport'
        self.invalid('mode')

    def test_foreign_route_can_exist_without_granting_player_access(self):
        route = self.scenario['transport_routes'][0]
        route.update(origin='ALBA_SUD', destination='BRUMA_CENTRO')
        self.assertEqual(validate_scenario(self.scenario), [])
        with self.assertRaisesRegex(ValueError, 'interne'):
            dispatch(create_state(self.scenario, 'ALBA'), 'ALBA_SUD', 'BRUMA_CENTRO', 'GRAIN', 1)


if __name__ == '__main__':
    unittest.main()
