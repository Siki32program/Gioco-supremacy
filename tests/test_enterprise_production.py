import copy
import json
import unittest

from engine.core import create_state, step_days, validate_state, set_paused, advance_elapsed
from engine.directives import set_directive, preview_day
from engine.market import trade
from engine.persistence import encode_save, decode_save
from tools.validate_scenario import ROOT, load_json, validate_scenario


class EnterpriseProductionTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/diagnostic-enterprise-production.json')
        self.state = create_state(self.scenario, 'ALBA', 42)
        self.firm = 'ALBA_ENTERPRISE'
        self.service = 'ALBA_SERVICES'

    def create(self, scenario=None):
        return create_state(scenario or self.scenario, 'ALBA', 42)

    def money(self, state):
        return (sum(state['market']['cash'].values()) + sum(a['cash'] for a in state['actors'].values())
                + sum(v['cash'] for v in state['market']['venues'].values()))

    def test_owned_inputs_outputs_and_fees(self):
        before = copy.deepcopy(self.state)
        state = step_days(self.state)
        firm = state['actors'][self.firm]
        self.assertEqual(self.state, before)
        self.assertEqual(firm['stocks']['GRAIN'], 5000000)
        self.assertEqual(firm['stocks']['ENERGY'], 1500000)
        self.assertEqual(firm['stocks']['FLOUR'], 4000000)
        self.assertEqual(firm['production_consumed']['GRAIN'], 5000000)
        self.assertEqual(firm['production_produced']['FLOUR'], 4000000)
        self.assertEqual(firm['cash'], 19950)
        self.assertEqual(firm['operating_paid'], 50)
        self.assertEqual(state['actors'][self.service]['cash'], 50)
        self.assertEqual(state['actors'][self.service]['operating_received'], 50)
        self.assertEqual(state['production']['stocks']['ALBA_NORD'], before['production']['stocks']['ALBA_NORD'])
        self.assertEqual(state['market'], before['market'])
        self.assertEqual(self.money(state), self.money(before))
        self.assertEqual(validate_state(state), [])

    def test_territorial_ledgers_count_private_production_once(self):
        state = step_days(self.state)
        self.assertEqual(state['production']['produced']['ALBA_NORD']['FLOUR'], 4000000)
        self.assertEqual(state['production']['consumed']['ALBA_NORD']['GRAIN'], 5000000)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['FLOUR'], 0)
        self.assertEqual(validate_state(state), [])

    def test_cash_limits_whole_batches_and_does_not_reserve_unused_capacity(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['economic_actors'][self.firm]['cash'] = 25
        state = step_days(self.create(scenario))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD'], {'MILLING':2,'SECOND_MILLING':3})
        self.assertEqual(state['actors'][self.firm]['cash'], 5)
        self.assertEqual(state['actors'][self.service]['cash'], 20)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['FLOUR'], 3000000)
        self.assertEqual(validate_state(state), [])

    def test_no_country_bailout_for_empty_private_inputs_or_cash(self):
        for field in ('GRAIN','ENERGY','cash'):
            scenario = copy.deepcopy(self.scenario)
            if field == 'cash':
                scenario['economic_actors'][self.firm]['cash'] = 0
            else:
                scenario['economic_actors'][self.firm]['stocks'][field] = 0
            state = step_days(self.create(scenario))
            self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 0)
            self.assertEqual(state['actors'][self.firm]['operating_paid'], 0)
            self.assertEqual(state['market']['cash']['ALBA'], 100000)

    def test_country_cannot_take_private_output_or_inputs(self):
        state = step_days(self.state, 2)
        self.assertEqual(state['actors'][self.firm]['stocks']['FLOUR'], 8000000)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['FLOUR'], 0)
        with self.assertRaises(ValueError):
            trade(state, 'ALBA_NORD', 'FLOUR', 'sell', 1000000)
        state = trade(state, 'ALBA_NORD', 'FLOUR', 'sell', 1000000, actor_id=self.firm)
        self.assertEqual(validate_state(state), [])

    def test_production_stops_then_resumes_after_funded_input_purchase(self):
        state = step_days(self.state, 3)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 0)
        state = trade(state, 'ALBA_NORD', 'GRAIN', 'buy', 5000000, actor_id=self.firm)
        state = step_days(state)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 5)
        self.assertEqual(state['actors'][self.firm]['production_produced']['FLOUR'], 12000000)
        self.assertEqual(validate_state(state), [])

    def test_disabled_line_pays_nothing_and_preserves_its_stocks(self):
        state = set_directive(self.state,'ALBA_NORD','manufacturing','MILLING',False,3)
        state = step_days(state)
        self.assertEqual(state['actors'][self.firm], self.state['actors'][self.firm])
        self.assertEqual(state['actors'][self.service], self.state['actors'][self.service])
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['SECOND_MILLING'], 5)

    def test_country_priority_competes_with_firm_for_shared_capacity(self):
        state = set_directive(self.state,'ALBA_NORD','manufacturing','SECOND_MILLING',True,1)
        state = step_days(state)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 0)
        self.assertEqual(state['actors'][self.firm], self.state['actors'][self.firm])
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['FLOUR'], 5000000)

    def two_owned_lines(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['provinces'][0]['infrastructure'][0]['capacity'] = 10
        scenario['enterprise_production']['ALBA_NORD']['SECOND_MILLING'] = copy.deepcopy(scenario['enterprise_production']['ALBA_NORD']['MILLING'])
        return scenario

    def test_same_owner_lines_share_opening_stock_and_cash(self):
        scenario = self.two_owned_lines()
        scenario['economic_actors'][self.firm]['cash'] = 25
        state = step_days(self.create(scenario))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD'], {'MILLING':2,'SECOND_MILLING':0})
        self.assertEqual(state['actors'][self.firm]['cash'], 5)
        self.assertEqual(validate_state(state), [])

    def test_no_same_day_goods_cascade(self):
        scenario = self.two_owned_lines()
        recipe = next(r for r in scenario['recipes'] if r['id'] == 'SECOND_MILLING')
        recipe['inputs'][0]['resource_id'] = 'FLOUR'
        recipe['outputs'][0]['resource_id'] = 'GRAIN'
        state = step_days(self.create(scenario))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['SECOND_MILLING'], 0)
        state = step_days(state)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['SECOND_MILLING'], 4)
        self.assertEqual(validate_state(state), [])

    def test_no_same_day_service_cash_cascade(self):
        scenario = self.two_owned_lines()
        scenario['economic_actors'][self.service]['stocks'] = {'GRAIN':5000000,'ENERGY':1000000}
        assignment = scenario['enterprise_production']['ALBA_NORD']['SECOND_MILLING']
        assignment['actor_id'] = self.service
        assignment['fee_recipient_id'] = self.firm
        state = step_days(self.create(scenario))
        self.assertEqual(state['actors'][self.service]['cash'], 50)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['SECOND_MILLING'], 0)
        state = step_days(state)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['SECOND_MILLING'], 5)
        self.assertEqual(validate_state(state), [])

    def test_zero_fee_does_not_require_cash(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['enterprise_production']['ALBA_NORD']['MILLING']['fee_per_batch'] = 0
        scenario['economic_actors'][self.firm]['cash'] = 0
        state = step_days(self.create(scenario))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 5)
        self.assertEqual(state['actors'][self.firm]['cash'], 0)
        self.assertEqual(state['actors'][self.service]['cash'], 0)

    def test_preview_is_pure_and_matches_private_stock_and_cash(self):
        before = encode_save(self.state)
        preview = preview_day(self.state)
        self.assertEqual(encode_save(self.state), before)
        private = preview['actors'][self.firm]
        self.assertEqual(private['stocks_delta']['FLOUR'], 4000000)
        self.assertEqual(private['cash_delta'], -50)
        self.assertEqual(private['operating_paid'], 50)
        self.assertEqual(preview['actors'][self.service]['operating_received'], 50)
        self.assertEqual(preview['stocks_delta']['ALBA_NORD']['FLOUR'], 0)
        after = step_days(self.state)
        self.assertEqual(after['actors'][self.firm]['cash'] - self.state['actors'][self.firm]['cash'], private['cash_delta'])

    def test_checkpoint_partition_and_realtime(self):
        state = step_days(self.state)
        restored = decode_save(json.loads(encode_save(state)))
        self.assertEqual(step_days(restored, 30), step_days(step_days(state, 7), 23))
        state = set_paused(state, False)
        self.assertEqual(advance_elapsed(state, 9000), advance_elapsed(advance_elapsed(state, 2000), 7000))

    def test_tampering_private_ledgers_and_service_balances_rejected(self):
        for key in ('production_consumed','production_produced'):
            state = step_days(self.state)
            state['actors'][self.firm][key]['FLOUR'] += 1
            self.assertTrue(validate_state(state))
        for aid, key in ((self.firm,'operating_paid'),(self.service,'operating_received'),(self.firm,'cash'),(self.service,'cash')):
            state = step_days(self.state)
            state['actors'][aid][key] += 1
            self.assertTrue(validate_state(state))
        state = step_days(self.state)
        state['production']['stocks']['ALBA_NORD']['FLOUR'] += 4000000
        self.assertTrue(validate_state(state))
        state = step_days(self.state)
        state['production']['batches']['ALBA_NORD'].pop('MILLING')
        self.assertTrue(validate_state(state))

    def test_invalid_assignments_rejected(self):
        for field, value in (('actor_id','UNKNOWN'),('actor_id','ALBA_HOUSEHOLDS'),('actor_id','BRUMA_HOUSEHOLDS'),('fee_recipient_id','ALBA_HOUSEHOLDS'),('fee_recipient_id',self.firm),('fee_per_batch',True),('fee_per_batch',1.0),('fee_per_batch',-1)):
            scenario = copy.deepcopy(self.scenario)
            scenario['enterprise_production']['ALBA_NORD']['MILLING'][field] = value
            self.assertTrue(validate_scenario(scenario), (field,value))
        scenario = copy.deepcopy(self.scenario)
        scenario['enterprise_production']['ALBA_NORD']['UNKNOWN'] = scenario['enterprise_production']['ALBA_NORD'].pop('MILLING')
        self.assertTrue(validate_scenario(scenario))
        scenario = copy.deepcopy(self.scenario)
        scenario['enterprise_production']['UNKNOWN'] = scenario['enterprise_production'].pop('ALBA_NORD')
        self.assertTrue(validate_scenario(scenario))

    def test_control_selection_does_not_change_physical_or_accounting_rules(self):
        alba = step_days(self.state, 10)
        bruma = step_days(create_state(self.scenario, 'BRUMA', 42), 10)
        self.assertEqual(alba['actors'], bruma['actors'])
        self.assertEqual(alba['production'], bruma['production'])

    def test_old_scenario_production_stays_in_provincial_stocks(self):
        state = create_state(load_json(ROOT / 'data/scenarios/diagnostic-actors.json'), 'ALBA')
        state = step_days(state)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['FLOUR'], 4000000)
        self.assertEqual(state['actors'][self.firm]['production_produced']['FLOUR'], 0)
        self.assertEqual(state['actors'][self.firm]['operating_paid'], 0)

    def test_world_physical_and_money_conservation(self):
        def inventory(state, rid):
            return (sum(p[rid] for p in state['production']['stocks'].values())
                    + sum(v['stock'].get(rid,0) for v in state['market']['venues'].values())
                    + sum(a['stocks'][rid] + a['consumed'][rid] for a in state['actors'].values()))
        state = step_days(self.state, 2)
        state = trade(state,'ALBA_NORD','FLOUR','sell',4000000,actor_id=self.firm)
        state = trade(state,'ALBA_NORD','GRAIN','buy',5000000,actor_id=self.firm)
        state = step_days(state, 30)
        self.assertEqual(validate_state(state), [])
        for resource in self.scenario['resources']:
            rid = resource['id']
            delta = sum(p[rid] for p in state['production']['produced'].values()) - sum(p[rid] for p in state['production']['consumed'].values())
            self.assertEqual(inventory(state,rid), inventory(self.state,rid) + delta)
        self.assertEqual(self.money(state), self.money(self.state))
