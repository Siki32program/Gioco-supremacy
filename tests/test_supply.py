import copy
import tempfile
import unittest
from pathlib import Path

from jsonschema import Draft202012Validator

from engine.core import create_state, step_days, validate_state, advance_elapsed, set_paused
from engine.persistence import load_game, save_game
from engine.production import SCALE
from engine.transport import dispatch
from tools.validate_scenario import ROOT, load_json, validate_scenario


class PrimarySupplyTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/synthetic-v3.json')

    def state(self):
        return create_state(self.scenario, 'ALBA', 42)

    def test_schema_and_initial_deposit(self):
        Draft202012Validator.check_schema(load_json(ROOT / 'data/schema/scenario-v3.schema.json'))
        self.assertEqual(validate_scenario(self.scenario), [])
        self.assertEqual(self.state()['supply']['ALBA_IRON'],
                         {'remaining': 30*SCALE, 'extracted': 0, 'batches': 0, 'last_day_batches': 0})

    def test_day_consumes_energy_and_natural_reserve(self):
        state = step_days(self.state())
        self.assertEqual(state['supply']['ALBA_IRON']['remaining'], 28*SCALE)
        self.assertEqual(state['supply']['ALBA_IRON']['extracted'], 2*SCALE)
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['ENERGY'], 5600000)
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['IRON_ORE'], 2*SCALE)
        self.assertEqual(state['production']['consumed']['ALBA_SUD']['ENERGY'], 400000)
        self.assertEqual(validate_state(state), [])

    def test_exhaustion_is_finite_and_stops(self):
        state = step_days(self.state(), 30)
        record = state['supply']['ALBA_IRON']
        self.assertEqual(record, {'remaining': 0, 'extracted': 30*SCALE, 'batches': 30, 'last_day_batches': 0})
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['ENERGY'], 0)
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['IRON_ORE'], 30*SCALE)
        self.assertEqual(step_days(state, 100)['supply'], state['supply'])

    def test_insufficient_input_does_not_deplete_deposit(self):
        self.scenario['provinces'][1]['stocks'] = []
        state = step_days(self.state(), 5)
        self.assertEqual(state['supply']['ALBA_IRON']['remaining'], 30*SCALE)
        self.assertEqual(state['supply']['ALBA_IRON']['batches'], 0)

    def test_arriving_energy_can_feed_extraction_on_arrival_day(self):
        self.scenario['provinces'][1]['stocks'] = []
        state = dispatch(self.state(), 'ALBA_NORD', 'ALBA_SUD', 'ENERGY', 1, 'ALBA_GRID')
        state = step_days(state)
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['ENERGY'], 600000)
        self.assertEqual(state['supply']['ALBA_IRON']['extracted'], 2*SCALE)
        self.assertEqual(validate_state(state), [])

    def test_partial_reserve_does_not_produce_partial_lots(self):
        self.scenario['primary_sources'][0]['reserve'] = 1.5
        state = step_days(self.state(), 10)
        self.assertEqual(state['supply']['ALBA_IRON']['remaining'], 500000)
        self.assertEqual(state['supply']['ALBA_IRON']['extracted'], SCALE)

    def test_subunit_output_is_exact(self):
        self.scenario['primary_sources'][0].update(reserve=1, output_per_batch=0.25)
        state = step_days(self.state(), 2)
        self.assertEqual(state['supply']['ALBA_IRON']['extracted'], SCALE)
        self.assertEqual(state['supply']['ALBA_IRON']['remaining'], 0)
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['ENERGY'], 5200000)

    def test_zero_capacity_and_missing_inactive_infrastructure(self):
        self.scenario['primary_sources'][0]['batches_per_day_capacity'] = 0
        self.scenario['provinces'][1]['infrastructure'] = []
        state = step_days(self.state())
        self.assertEqual(state['supply']['ALBA_IRON']['extracted'], 0)
        self.assertEqual(validate_state(state), [])

    def test_primary_and_manufacturing_share_capacity(self):
        source = self.scenario['primary_sources'][0]
        source.update(province_id='ALBA_NORD', required_infrastructure_ids=['MILL'], batches_per_day_capacity=4)
        state = step_days(self.state())
        self.assertEqual(state['supply']['ALBA_IRON']['batches'], 4)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 1)
        self.assertEqual(validate_state(state), [])

    def test_primary_sources_share_capacity_in_stable_order(self):
        second = copy.deepcopy(self.scenario['primary_sources'][0])
        second['id'] = 'SECOND_MINE'
        self.scenario['primary_sources'].append(second)
        state = step_days(self.state())
        self.assertEqual(state['supply']['ALBA_IRON']['batches'], 2)
        self.assertEqual(state['supply']['SECOND_MINE']['batches'], 0)
        self.scenario['primary_sources'].reverse()
        self.assertEqual(step_days(self.state())['supply'], state['supply'])

    def test_extracted_output_cannot_feed_same_day_manufacturing(self):
        recipe = copy.deepcopy(self.scenario['recipes'][0])
        recipe.update(id='ORE_PROCESSING', inputs=[{'resource_id':'IRON_ORE','amount':1}],
                      outputs=[{'resource_id':'FLOUR','amount':0.5}])
        self.scenario['recipes'].append(recipe)
        province = self.scenario['provinces'][1]
        province['infrastructure'].append({'infrastructure_id':'MILL','capacity':2})
        province['production'] = [{'recipe_id':'ORE_PROCESSING','batches_per_day_capacity':2}]
        state = step_days(self.state())
        self.assertEqual(state['production']['batches']['ALBA_SUD']['ORE_PROCESSING'], 0)
        state = step_days(state)
        self.assertEqual(state['production']['batches']['ALBA_SUD']['ORE_PROCESSING'], 2)
        self.assertEqual(validate_state(state), [])

    def test_transport_extracted_ore_and_global_conservation(self):
        state = step_days(self.state(), 2)
        state = dispatch(state, 'ALBA_SUD', 'ALBA_NORD', 'IRON_ORE', 3, 'ALBA_ROAD')
        for _ in range(5):
            stocks = sum(p['IRON_ORE'] for p in state['production']['stocks'].values())
            transit = sum(o['quantity'] for o in state['transport']['orders']
                          if o['resource_id']=='IRON_ORE' and o['status']=='in_transit')
            self.assertEqual(stocks + transit + state['supply']['ALBA_IRON']['remaining'], 30*SCALE)
            self.assertEqual(validate_state(state), [])
            state = step_days(state)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['IRON_ORE'], 3*SCALE)

    def test_save_resume_and_partition_equivalence(self):
        state = self.state()
        continuous = step_days(state, 15)
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/'save.json'
            save_game(step_days(state, 7), path)
            self.assertEqual(step_days(load_game(path), 8), continuous)
        one = state
        for _ in range(15):
            one = step_days(one)
        self.assertEqual(one, continuous)
        realtime = advance_elapsed(set_paused(state, False), 15*4500)
        self.assertEqual(realtime['supply'], continuous['supply'])
        self.assertEqual(realtime['production'], continuous['production'])
        self.assertEqual(realtime['rng'], state['rng'])

    def test_paused_and_zero_days_do_not_extract(self):
        state = self.state()
        self.assertEqual(advance_elapsed(state, 1000), state)
        self.assertEqual(step_days(state, 0), state)

    def test_tampered_counters_reserve_and_stock_are_rejected(self):
        original = step_days(self.state())
        for field, value in [('remaining',29*SCALE), ('extracted',1), ('batches',3),
                             ('last_day_batches',3), ('remaining',28.0*SCALE)]:
            state = copy.deepcopy(original)
            state['supply']['ALBA_IRON'][field] = value
            self.assertTrue(validate_state(state), field)
        state = copy.deepcopy(original)
        state['production']['stocks']['ALBA_SUD']['IRON_ORE'] += 1
        self.assertTrue(validate_state(state))
        state = copy.deepcopy(original)
        state['supply']['UNKNOWN'] = copy.deepcopy(state['supply']['ALBA_IRON'])
        self.assertTrue(validate_state(state))

    def test_v2_scenarios_remain_explicitly_supported_without_extraction(self):
        scenario = load_json(ROOT/'data/scenarios/synthetic-v2.json')
        state = create_state(scenario, 'ALBA')
        self.assertEqual(step_days(state, 5)['supply'], {})
        self.assertEqual(validate_state(state), [])


class PrimarySchemaTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT/'data/scenarios/synthetic-v3.json')

    def invalid(self, fragment):
        errors = validate_scenario(self.scenario)
        self.assertTrue(any(fragment in error for error in errors), errors)

    def test_source_ids_unique(self):
        self.scenario['primary_sources'].append(copy.deepcopy(self.scenario['primary_sources'][0]))
        self.invalid('duplicate ID')

    def test_references(self):
        for field in ('province_id','resource_id'):
            scenario = copy.deepcopy(self.scenario)
            scenario['primary_sources'][0][field] = 'UNKNOWN'
            self.assertTrue(validate_scenario(scenario))

    def test_reserve_output_and_capacity_limits(self):
        for field, value in [('reserve',-1),('reserve',float('nan')),('reserve',0.0000001),
                             ('output_per_batch',0),('batches_per_day_capacity',-1)]:
            scenario = copy.deepcopy(self.scenario)
            scenario['primary_sources'][0][field] = value
            self.assertTrue(validate_scenario(scenario))

    def test_input_is_required_not_free_creation(self):
        self.scenario['primary_sources'][0]['inputs'] = []
        self.invalid('inputs')

    def test_input_duplicates_and_unknown_resource(self):
        inputs = self.scenario['primary_sources'][0]['inputs']
        inputs.append(copy.deepcopy(inputs[0]))
        self.invalid('duplicate ENERGY')
        inputs[0]['resource_id'] = 'UNKNOWN'
        self.invalid('unknown resources')

    def test_missing_infrastructure_and_wrong_unit(self):
        self.scenario['provinces'][1]['infrastructure'] = []
        self.invalid('missing active infrastructure')
        self.scenario['infrastructure_types'][-1]['capacity_unit'] = 'MW'
        self.invalid('lotti/giorno')

    def test_provenance_required(self):
        del self.scenario['primary_sources'][0]['provenance']
        self.invalid('provenance')

    def test_zero_reserve_and_empty_sources_are_valid(self):
        self.scenario['primary_sources'][0]['reserve'] = 0
        self.assertEqual(validate_scenario(self.scenario), [])
        self.scenario['primary_sources'] = []
        self.assertEqual(validate_scenario(self.scenario), [])


if __name__ == '__main__':
    unittest.main()
