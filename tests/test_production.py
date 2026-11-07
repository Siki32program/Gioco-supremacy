import copy
import tempfile
import unittest
from pathlib import Path

from engine.core import advance_elapsed, create_state, set_paused, step_days, validate_state
from engine.persistence import load_game, save_game
from engine.production import SCALE, units
from tools.validate_scenario import ROOT, load_json


class ProductionTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/synthetic-v2.json')

    def state(self):
        return create_state(self.scenario, 'ALBA', 42)

    def test_opening_stocks_and_zero_ledger(self):
        production = self.state()['production']
        self.assertEqual(production['stocks']['ALBA_NORD']['GRAIN'], 100 * SCALE)
        self.assertEqual(production['consumed']['ALBA_NORD']['GRAIN'], 0)
        self.assertEqual(production['stocks']['BRUMA_CENTRO']['GRAIN'], 80 * SCALE)

    def test_one_day_consumes_inputs_and_produces_outputs(self):
        state = step_days(self.state())
        p = state['production']
        self.assertEqual(p['stocks']['ALBA_NORD'], {'ENERGY': 49500000, 'FLOUR': 4000000, 'GRAIN': 95000000})
        self.assertEqual(p['consumed']['ALBA_NORD']['GRAIN'], 5 * SCALE)
        self.assertEqual(p['produced']['ALBA_NORD']['FLOUR'], 4 * SCALE)
        self.assertEqual(p['last_day_batches']['ALBA_NORD']['MILLING'], 5)
        self.assertEqual(validate_state(state), [])

    def test_stops_when_inputs_run_out(self):
        state = step_days(self.state(), 100)
        p = state['production']
        self.assertEqual(p['batches']['ALBA_NORD']['MILLING'], 100)
        self.assertEqual(p['last_day_batches']['ALBA_NORD']['MILLING'], 0)
        self.assertEqual(p['stocks']['ALBA_NORD']['GRAIN'], 0)
        self.assertEqual(p['stocks']['ALBA_NORD']['FLOUR'], 80 * SCALE)
        self.assertEqual(p['stocks']['ALBA_NORD']['ENERGY'], 40 * SCALE)
        self.assertEqual(validate_state(state), [])

    def test_capacity_shared_between_recipes_and_stable_order(self):
        second = copy.deepcopy(self.scenario['recipes'][0])
        second['id'] = 'SECOND'
        self.scenario['recipes'].append(second)
        province = self.scenario['provinces'][0]
        province['production'].append({'recipe_id': 'SECOND', 'batches_per_day_capacity': 5})
        province['infrastructure'][0]['capacity'] = 7
        state = step_days(self.state())
        self.assertEqual(state['production']['batches']['ALBA_NORD'], {'MILLING': 5, 'SECOND': 2})
        self.assertEqual(validate_state(state), [])
        self.scenario['recipes'].reverse()
        province['production'].reverse()
        self.scenario['provinces'].reverse()
        reordered = step_days(self.state())
        self.assertEqual(state['production'], reordered['production'])

    def test_input_competition_uses_reservations(self):
        second = copy.deepcopy(self.scenario['recipes'][0])
        second['id'] = 'SECOND'
        self.scenario['recipes'].append(second)
        p = self.scenario['provinces'][0]
        p['production'].append({'recipe_id': 'SECOND', 'batches_per_day_capacity': 5})
        p['infrastructure'][0]['capacity'] = 20
        p['stocks'][0]['amount'] = 7
        result = step_days(self.state())['production']
        self.assertEqual(result['batches']['ALBA_NORD'], {'MILLING': 5, 'SECOND': 2})
        self.assertEqual(result['stocks']['ALBA_NORD']['GRAIN'], 0)

    def test_outputs_only_available_next_day(self):
        second = copy.deepcopy(self.scenario['recipes'][0])
        second.update(id='SECOND', inputs=[{'resource_id': 'FLOUR', 'amount': 1}],
                      outputs=[{'resource_id': 'ENERGY', 'amount': 0.1}])
        self.scenario['recipes'].append(second)
        p = self.scenario['provinces'][0]
        p['production'].append({'recipe_id': 'SECOND', 'batches_per_day_capacity': 5})
        p['infrastructure'][0]['capacity'] = 20
        day_one = step_days(self.state())
        self.assertEqual(day_one['production']['last_day_batches']['ALBA_NORD']['SECOND'], 0)
        day_two = step_days(day_one)
        self.assertEqual(day_two['production']['last_day_batches']['ALBA_NORD']['SECOND'], 4)
        self.assertEqual(validate_state(day_two), [])

    def test_same_resource_input_and_output_is_safe(self):
        self.scenario['recipes'][0]['outputs'] = [{'resource_id': 'GRAIN', 'amount': 1}]
        result = step_days(self.state(), 5)
        self.assertEqual(result['production']['stocks']['ALBA_NORD']['GRAIN'], 100 * SCALE)
        self.assertEqual(result['production']['batches']['ALBA_NORD']['MILLING'], 25)
        self.assertEqual(validate_state(result), [])

    def test_missing_input_and_no_cross_province_teleport(self):
        self.scenario['provinces'][0]['stocks'] = []
        result = step_days(self.state(), 10)
        self.assertEqual(result['production']['batches']['ALBA_NORD']['MILLING'], 0)
        self.assertEqual(result['production']['stocks']['BRUMA_CENTRO']['GRAIN'], 80 * SCALE)

    def test_limiting_input_and_partial_batch_policy(self):
        self.scenario['provinces'][0]['stocks'][1]['amount'] = 0.25
        result = step_days(self.state())
        self.assertEqual(result['production']['batches']['ALBA_NORD']['MILLING'], 2)
        self.assertEqual(result['production']['stocks']['ALBA_NORD']['ENERGY'], 50000)

    def test_fractional_and_zero_capacity(self):
        for capacity, expected in ((0, 0), (0.5, 0), (2.9, 2)):
            with self.subTest(capacity=capacity):
                self.scenario['provinces'][0]['production'][0]['batches_per_day_capacity'] = capacity
                result = step_days(self.state())
                self.assertEqual(result['production']['batches']['ALBA_NORD']['MILLING'], expected)

    def test_zero_infrastructure_capacity(self):
        # Scenario contract permits absent active infrastructure only on inactive lines.
        p = self.scenario['provinces'][0]
        p['infrastructure'][0]['capacity'] = 0
        p['production'][0]['batches_per_day_capacity'] = 0
        self.assertEqual(step_days(self.state())['production']['batches']['ALBA_NORD']['MILLING'], 0)

    def test_exact_precision(self):
        self.assertEqual(units(0.1), 100000)
        self.assertEqual(units(0.000001), 1)
        with self.assertRaises(ValueError):
            units(0.0000001)
        self.scenario['recipes'][0]['inputs'][0]['amount'] = 0.0000001
        with self.assertRaises(ValueError):
            self.state()

    def test_unsupported_infrastructure_units_rejected(self):
        self.scenario['infrastructure_types'][0]['capacity_unit'] = 'MW'
        with self.assertRaisesRegex(ValueError, 'lotti/giorno'):
            self.state()

    def test_partition_invariance_and_no_rng_consumption(self):
        state = self.state()
        batch = step_days(state, 25)
        single = state
        for _ in range(25):
            single = step_days(single)
        self.assertEqual(batch, single)
        realtime = advance_elapsed(set_paused(state, False), 25 * 4500)
        self.assertEqual(realtime['production'], batch['production'])
        self.assertEqual(realtime['rng'], state['rng'])

    def test_pause_and_zero_ticks_do_not_produce(self):
        state = self.state()
        self.assertEqual(advance_elapsed(state, 100000), state)
        self.assertEqual(step_days(state, 0), state)

    def test_save_resume_produces_same_ledger(self):
        state = self.state()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'save.json'
            save_game(step_days(state, 7), path)
            resumed = step_days(load_game(path), 23)
        self.assertEqual(resumed, step_days(state, 30))

    def test_tampered_ledger_stocks_and_ids_rejected(self):
        original = step_days(self.state(), 2)
        for key in ('stocks', 'consumed', 'produced'):
            state = copy.deepcopy(original)
            state['production'][key]['ALBA_NORD']['GRAIN'] += 1
            self.assertTrue(validate_state(state))
        state = copy.deepcopy(original)
        state['production']['stocks']['UNKNOWN'] = {}
        self.assertTrue(validate_state(state))
        state = copy.deepcopy(original)
        state['production']['stocks']['ALBA_NORD']['GRAIN'] = 1.0
        self.assertTrue(validate_state(state))

    def test_over_capacity_batches_rejected(self):
        state = step_days(self.state())
        state['production']['last_day_batches']['ALBA_NORD']['MILLING'] = 6
        self.assertTrue(validate_state(state))

    def test_legacy_state_not_silently_migrated(self):
        state = self.state()
        state['schema_version'] = 1
        state['engine_version'] = 'foundation-1'
        del state['production']
        self.assertTrue(validate_state(state))

    def test_original_fixture_not_mutated(self):
        original = copy.deepcopy(self.scenario)
        step_days(self.state(), 40)
        self.assertEqual(self.scenario, original)


if __name__ == '__main__':
    unittest.main()
