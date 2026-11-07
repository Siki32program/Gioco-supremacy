import copy
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from jsonschema import Draft202012Validator
from tools.validate_scenario import (
    ROOT, SCHEMA_PATH, initialize_country_control, load_json, validate_scenario,
)

FIXTURE = ROOT / 'data/scenarios/synthetic-v1.json'


class ScenarioTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(FIXTURE)

    def invalid(self, fragment):
        errors = validate_scenario(self.scenario)
        self.assertTrue(any(fragment in error for error in errors), errors)

    def test_schema_itself_is_valid(self):
        Draft202012Validator.check_schema(load_json(SCHEMA_PATH))

    def test_fixture_is_valid_and_validation_does_not_mutate(self):
        before = copy.deepcopy(self.scenario)
        self.assertEqual(validate_scenario(self.scenario), [])
        self.assertEqual(self.scenario, before)

    def test_schema_version(self):
        self.scenario['schema_version'] = 999
        self.invalid('schema_version')

    def test_unknown_properties(self):
        self.scenario['countries'][0]['free_money'] = True
        self.invalid('free_money')

    def test_missing_required_field(self):
        del self.scenario['provinces'][0]['population']
        self.invalid('population')

    def test_invalid_date(self):
        self.scenario['reference_date'] = '2000-02-30'
        self.invalid('reference_date')

    def test_duplicate_id(self):
        self.scenario['countries'].append(copy.deepcopy(self.scenario['countries'][0]))
        self.invalid('duplicate ID')

    def test_missing_reference(self):
        self.scenario['countries'][0]['currency_id'] = 'MISSING'
        self.invalid('unknown currencies')

    def test_missing_source(self):
        self.scenario['countries'][0]['provenance']['source_ids'] = ['UNKNOWN']
        self.invalid('unknown sources')

    def test_historical_cannot_hide_synthetic_data(self):
        self.scenario['scenario_kind'] = 'historical'
        self.invalid('synthetic data')

    def test_capital_must_be_sovereign_territory(self):
        self.scenario['countries'][0]['capital_province_id'] = 'BRUMA_CENTRO'
        self.invalid('capital must belong')

    def test_occupation_can_differ_from_sovereignty(self):
        self.scenario['provinces'][1]['controller_country_id'] = 'BRUMA'
        self.assertEqual(validate_scenario(self.scenario), [])

    def test_nonreciprocal_adjacency(self):
        self.scenario['provinces'][1]['adjacent_province_ids'] = ['ALBA_NORD']
        self.invalid('reciprocal')

    def test_self_adjacency(self):
        self.scenario['provinces'][0]['adjacent_province_ids'].append('ALBA_NORD')
        self.invalid('self adjacency')

    def test_negative_population(self):
        self.scenario['provinces'][0]['population'] = -1
        self.invalid('population')

    def test_nonfinite_values(self):
        for value in (float('inf'), float('nan')):
            with self.subTest(value=value):
                self.scenario['provinces'][0]['production'][0]['batches_per_day_capacity'] = value
                self.invalid('non-finite')

    def test_positive_recipe_quantities(self):
        self.scenario['recipes'][0]['inputs'][0]['amount'] = 0
        self.invalid('amount')

    def test_recipe_references(self):
        self.scenario['recipes'][0]['inputs'][0]['resource_id'] = 'UNKNOWN'
        self.invalid('unknown resources')

    def test_duplicate_stock(self):
        stock = self.scenario['provinces'][0]['stocks']
        stock.append(copy.deepcopy(stock[0]))
        self.invalid('duplicate GRAIN')

    def test_recipe_requires_infrastructure(self):
        self.scenario['provinces'][0]['infrastructure'] = []
        self.invalid('missing active infrastructure')

    def test_zero_production_can_be_inactive(self):
        self.scenario['provinces'][0]['infrastructure'] = []
        self.scenario['provinces'][0]['production'][0]['batches_per_day_capacity'] = 0
        self.assertEqual(validate_scenario(self.scenario), [])

    def test_bank_membership(self):
        self.scenario['central_banks'][0]['member_country_ids'] = ['BRUMA']
        self.invalid('country not in issuing')

    def test_currency_union_supported(self):
        self.scenario['central_banks'] = [self.scenario['central_banks'][0]]
        self.scenario['central_banks'][0]['member_country_ids'] = ['ALBA', 'BRUMA']
        self.scenario['currencies'] = [self.scenario['currencies'][0]]
        self.scenario['countries'][1]['currency_id'] = 'SOL'
        self.assertEqual(validate_scenario(self.scenario), [])

    def test_only_player_is_converted_and_source_is_preserved(self):
        before = copy.deepcopy(self.scenario)
        for player in ('ALBA', 'BRUMA'):
            with self.subTest(player=player):
                state = initialize_country_control(self.scenario, player)
                self.assertEqual(state['countries'][player]['government']['kind'], 'parliamentary_monarchy')
                self.assertEqual(sum(c['control'] == 'player' for c in state['countries'].values()), 1)
                for country in self.scenario['countries']:
                    if country['id'] != player:
                        self.assertEqual(state['countries'][country['id']]['government'], country['reference_government'])
                state['countries']['ALBA']['government']['label'] = 'mutated'
                self.assertEqual(self.scenario, before)

    def test_nonplayable_country_cannot_be_selected(self):
        self.scenario['countries'][0]['playable'] = False
        with self.assertRaisesRegex(ValueError, 'playable'):
            initialize_country_control(self.scenario, 'ALBA')

    def test_unknown_player_rejected(self):
        with self.assertRaises(ValueError):
            initialize_country_control(self.scenario, 'UNKNOWN')

    def test_initialization_rejects_invalid_scenario(self):
        del self.scenario['schema_version']
        with self.assertRaisesRegex(ValueError, 'Invalid scenario'):
            initialize_country_control(self.scenario, 'ALBA')

    def test_no_playable_country(self):
        for country in self.scenario['countries']:
            country['playable'] = False
        self.invalid('at least one playable')

    def test_loader_rejects_duplicate_keys_and_nonfinite_literals(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'bad.json'
            for content in ('{"id":1,"id":2}', '{"amount":NaN}', '{"amount":Infinity}'):
                with self.subTest(content=content):
                    path.write_text(content)
                    with self.assertRaises(ValueError):
                        load_json(path)

    def test_cli_success(self):
        result = subprocess.run([sys.executable, str(ROOT / 'tools/validate_scenario.py'), str(FIXTURE)], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('synthetic_fixture', result.stdout)

    def test_cli_failures(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'bad.json'
            for content in ('{', '{}'):
                path.write_text(content)
                result = subprocess.run([sys.executable, str(ROOT / 'tools/validate_scenario.py'), str(path)], capture_output=True, text=True)
                self.assertEqual(result.returncode, 1)
                self.assertIn('ERRORE', result.stderr)


if __name__ == '__main__':
    unittest.main()
