import copy
import json
import unittest

from engine.core import create_state, step_days, validate_state, set_paused, advance_elapsed
from engine.directives import set_directive, preview_day
from engine.market import trade
from engine.persistence import encode_save, decode_save
from tools.validate_scenario import ROOT, load_json, validate_scenario


class EmploymentTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/diagnostic-employment.json')
        self.state = create_state(self.scenario, 'ALBA', 42)
        self.firm, self.house, self.service = 'ALBA_ENTERPRISE', 'ALBA_HOUSEHOLDS', 'ALBA_SERVICES'

    def create(self, scenario=None):
        return create_state(scenario or self.scenario, 'ALBA', 42)

    def money(self, state):
        return (sum(state['market']['cash'].values()) + sum(a['cash'] for a in state['actors'].values())
                + sum(v['cash'] for v in state['market']['venues'].values()))

    def test_first_day_wages_are_transferred_not_created(self):
        before = copy.deepcopy(self.state)
        state = step_days(self.state)
        self.assertEqual(self.state, before)
        firm, house, services = (state['actors'][aid] for aid in (self.firm, self.house, self.service))
        self.assertEqual(firm['cash'], 19450)
        self.assertEqual(firm['wages_paid'], 500)
        self.assertEqual(house['cash'], 10500)
        self.assertEqual(house['wages_received'], 500)
        self.assertEqual(services['cash'], 50)
        self.assertEqual(firm['labor_used'], 5)
        self.assertEqual(firm['last_labor_used'], 5)
        self.assertEqual(house['labor_supplied'], 5)
        self.assertEqual(house['last_labor_supplied'], 5)
        self.assertEqual(state['market'], before['market'])
        self.assertEqual(self.money(state), self.money(before))
        self.assertEqual(validate_state(state), [])

    def test_wages_and_service_fee_use_one_combined_budget(self):
        for cash, batches in ((100,0),(109,0),(110,1),(329,2),(550,5)):
            scenario = copy.deepcopy(self.scenario)
            scenario['economic_actors'][self.firm]['cash'] = cash
            state = step_days(self.create(scenario))
            self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], batches)
            self.assertEqual(state['actors'][self.firm]['cash'], cash - batches * 110)
            self.assertEqual(state['actors'][self.house]['wages_received'], batches * 100)
            self.assertEqual(state['actors'][self.service]['cash'], batches * 10)
            self.assertEqual(validate_state(state), [])

    def test_labor_capacity_limits_batches_and_leaves_capacity_for_other_lines(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['economic_actors'][self.house]['labor_capacity_per_day'] = 3
        state = step_days(self.create(scenario))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD'], {'MILLING':3,'SECOND_MILLING':2})
        self.assertEqual(state['actors'][self.house]['last_labor_supplied'], 3)
        self.assertEqual(state['actors'][self.house]['wages_received'], 300)

    def test_whole_labor_requirements_do_not_round_up(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['employment']['ALBA_NORD']['MILLING']['labor_per_batch'] = 2
        state = step_days(self.create(scenario))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 2)
        self.assertEqual(state['actors'][self.house]['last_labor_supplied'], 4)
        self.assertEqual(state['actors'][self.firm]['wages_paid'], 200)

    def test_no_work_no_pay_without_automatic_bailout(self):
        for restriction in ('cash','labor','inputs','disabled','infrastructure'):
            scenario = copy.deepcopy(self.scenario)
            if restriction == 'cash':
                scenario['economic_actors'][self.firm]['cash'] = 0
            elif restriction == 'labor':
                scenario['economic_actors'][self.house]['labor_capacity_per_day'] = 0
            elif restriction == 'inputs':
                scenario['economic_actors'][self.firm]['stocks']['GRAIN'] = 0
            elif restriction == 'infrastructure':
                scenario['provinces'][0]['infrastructure'][0]['capacity'] = 0
                # Scenario permits zero installed capacity only with zero nominal lines.
                for line in scenario['provinces'][0]['production']:
                    line['batches_per_day_capacity'] = 0
            state = self.create(scenario)
            if restriction == 'disabled':
                state = set_directive(state,'ALBA_NORD','manufacturing','MILLING',False,3)
            state = step_days(state)
            self.assertEqual(state['actors'][self.firm]['wages_paid'], 0, restriction)
            self.assertEqual(state['actors'][self.house]['wages_received'], 0, restriction)
            self.assertEqual(state['actors'][self.house]['last_labor_supplied'], 0, restriction)
            self.assertEqual(state['market']['cash']['ALBA'], 100000)

    def test_no_wages_when_another_line_uses_the_infrastructure(self):
        state = set_directive(self.state,'ALBA_NORD','manufacturing','SECOND_MILLING',True,1)
        state = step_days(state)
        self.assertEqual(state['actors'][self.house]['wages_received'], 0)
        self.assertEqual(state['actors'][self.firm]['cash'], 20000)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['SECOND_MILLING'], 5)

    def two_contracts(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['provinces'][0]['infrastructure'][0]['capacity'] = 10
        scenario['enterprise_production']['ALBA_NORD']['SECOND_MILLING'] = {
            'actor_id': self.service, 'fee_per_batch':10, 'fee_recipient_id':self.firm}
        scenario['economic_actors'][self.service]['cash'] = 10000
        scenario['economic_actors'][self.service]['stocks'] = {'GRAIN':10000000,'ENERGY':2000000}
        scenario['employment']['ALBA_NORD']['SECOND_MILLING'] = {
            'household_id':self.house,'labor_per_batch':1,'wage_per_batch':150}
        return scenario

    def test_multiple_employers_share_one_household_labor_pool(self):
        state = step_days(self.create(self.two_contracts()))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD'], {'MILLING':5,'SECOND_MILLING':0})
        self.assertEqual(state['actors'][self.house]['labor_supplied'], 5)
        self.assertEqual(state['actors'][self.house]['wages_received'], 500)
        self.assertEqual(validate_state(state), [])
        scenario = self.two_contracts()
        scenario['economic_actors'][self.firm]['cash'] = 220
        state = step_days(self.create(scenario))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD'], {'MILLING':2,'SECOND_MILLING':3})
        self.assertEqual(state['actors'][self.house]['wages_received'], 650)
        self.assertEqual(state['actors'][self.house]['last_labor_supplied'], 5)
        self.assertEqual(validate_state(state), [])

    def test_priority_reallocates_work_without_hidden_wage_priority(self):
        state = self.create(self.two_contracts())
        state = set_directive(state,'ALBA_NORD','manufacturing','SECOND_MILLING',True,1)
        state = step_days(state)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD'], {'MILLING':0,'SECOND_MILLING':5})
        self.assertEqual(state['actors'][self.house]['wages_received'], 750)
        self.assertEqual(state['actors'][self.house]['last_labor_supplied'], 5)

    def test_multiple_lines_of_same_owner_share_cash_and_labor(self):
        scenario = self.two_contracts()
        scenario['enterprise_production']['ALBA_NORD']['SECOND_MILLING']['actor_id'] = self.firm
        scenario['enterprise_production']['ALBA_NORD']['SECOND_MILLING']['fee_recipient_id'] = self.service
        scenario['provinces'][0]['production'][0]['batches_per_day_capacity'] = 2
        scenario['economic_actors'][self.firm]['cash'] = 500
        state = step_days(self.create(scenario))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD'], {'MILLING':2,'SECOND_MILLING':1})
        self.assertEqual(state['actors'][self.firm]['cash'], 120)
        self.assertEqual(state['actors'][self.house]['wages_received'], 350)
        self.assertEqual(state['actors'][self.house]['last_labor_supplied'], 3)
        self.assertEqual(validate_state(state), [])

    def test_incoming_service_cash_cannot_fund_payroll_same_day(self):
        scenario = self.two_contracts()
        scenario['economic_actors'][self.house]['labor_capacity_per_day'] = 10
        scenario['economic_actors'][self.service]['cash'] = 0
        scenario['enterprise_production']['ALBA_NORD']['MILLING']['fee_per_batch'] = 200
        state = step_days(self.create(scenario))
        self.assertEqual(state['actors'][self.service]['cash'], 1000)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['SECOND_MILLING'], 0)
        state = step_days(state)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['SECOND_MILLING'], 5)
        self.assertEqual(validate_state(state), [])

    def test_zero_service_fee_still_requires_funded_wages(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['enterprise_production']['ALBA_NORD']['MILLING']['fee_per_batch'] = 0
        scenario['economic_actors'][self.firm]['cash'] = 250
        state = step_days(self.create(scenario))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 2)
        self.assertEqual(state['actors'][self.firm]['cash'], 50)
        self.assertEqual(state['actors'][self.service]['cash'], 0)

    def test_minimum_monetary_unit_is_settled_exactly(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['employment']['ALBA_NORD']['MILLING']['wage_per_batch'] = 1
        scenario['enterprise_production']['ALBA_NORD']['MILLING']['fee_per_batch'] = 0
        scenario['economic_actors'][self.firm]['cash'] = 3
        state = step_days(self.create(scenario))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 3)
        self.assertEqual(state['actors'][self.firm]['cash'], 0)
        self.assertEqual(state['actors'][self.house]['wages_received'], 3)
        self.assertEqual(validate_state(state), [])

    def test_daily_capacity_resets_but_unproduced_batches_are_not_owed(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['economic_actors'][self.house]['labor_capacity_per_day'] = 2
        state = step_days(self.create(scenario), 3)
        self.assertEqual(state['actors'][self.house]['labor_supplied'], 6)
        self.assertEqual(state['actors'][self.house]['last_labor_supplied'], 2)
        self.assertEqual(state['actors'][self.house]['wages_received'], 600)
        self.assertEqual(state['actors'][self.firm]['production_produced']['FLOUR'], 4800000)

    def test_last_day_resets_and_no_income_without_actual_production(self):
        state = step_days(self.state, 2)
        state = set_directive(state,'ALBA_NORD','manufacturing','MILLING',False,3)
        self.assertEqual(state['actors'][self.house]['last_labor_supplied'], 5)
        self.assertEqual(validate_state(state), [])
        state = step_days(state)
        self.assertEqual(state['actors'][self.house]['wages_received'], 1000)
        self.assertEqual(state['actors'][self.house]['last_labor_supplied'], 0)
        self.assertEqual(state['actors'][self.firm]['last_labor_used'], 0)
        self.assertEqual(state['actors'][self.house]['unmet']['FLOUR'], 1000000)
        self.assertEqual(state['actors'][self.house]['bought']['FLOUR'], 0)

    def test_household_can_spend_earned_cash_but_not_firm_money(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['economic_actors'][self.house]['cash'] = 0
        state = self.create(scenario)
        with self.assertRaises(ValueError):
            trade(state,'ALBA_NORD','FLOUR','buy',1000000,actor_id=self.house)
        state = step_days(state)
        self.assertEqual(state['actors'][self.house]['cash'], 500)
        state = trade(state,'ALBA_NORD','FLOUR','buy',1000000,actor_id=self.house)
        self.assertEqual(state['actors'][self.house]['cash'], 150)
        self.assertEqual(state['market']['cash']['ALBA'], 100000)
        self.assertEqual(validate_state(state), [])

    def test_preview_is_pure_and_includes_work_and_wage_flows(self):
        before = encode_save(self.state)
        preview = preview_day(self.state)
        self.assertEqual(encode_save(self.state), before)
        self.assertEqual(preview['actors'][self.firm]['wages_paid'], 500)
        self.assertEqual(preview['actors'][self.firm]['cash_delta'], -550)
        self.assertEqual(preview['actors'][self.house]['wages_received'], 500)
        self.assertEqual(preview['actors'][self.house]['cash_delta'], 500)
        self.assertEqual(preview['actors'][self.house]['labor_supplied'], 5)
        self.assertEqual(preview['actors'][self.firm]['labor_used'], 5)

    def test_checkpoint_partition_and_realtime(self):
        state = step_days(self.state)
        restored = decode_save(json.loads(encode_save(state)))
        self.assertEqual(step_days(restored,30), step_days(step_days(state,7),23))
        state = set_paused(state, False)
        self.assertEqual(advance_elapsed(state,9000), advance_elapsed(advance_elapsed(state,2000),7000))

    def test_control_selection_does_not_change_wage_or_labor_rules(self):
        alba = step_days(self.state, 5)
        bruma = step_days(create_state(self.scenario,'BRUMA',42), 5)
        self.assertEqual(alba['actors'], bruma['actors'])
        self.assertEqual(alba['production'], bruma['production'])

    def test_old_scenarios_have_no_implied_contracts_or_wages(self):
        for filename in ('diagnostic-actors.json','diagnostic-enterprise-production.json'):
            state = create_state(load_json(ROOT / 'data/scenarios' / filename),'ALBA')
            state = step_days(state)
            self.assertEqual(state['actors'][self.firm]['wages_paid'], 0)
            self.assertEqual(state['actors'][self.house]['labor_supplied'], 0)
        self.assertEqual(state['actors'][self.firm]['cash'], 19950)

    def test_invalid_contracts_and_capacity_are_rejected(self):
        for field,value in (('household_id','UNKNOWN'),('household_id',self.firm),('household_id','BRUMA_HOUSEHOLDS'),('labor_per_batch',True),('labor_per_batch',0),('labor_per_batch',1.0),('wage_per_batch',0),('wage_per_batch',-1),('wage_per_batch',100.0)):
            scenario = copy.deepcopy(self.scenario)
            scenario['employment']['ALBA_NORD']['MILLING'][field] = value
            self.assertTrue(validate_scenario(scenario), (field,value))
        for value in (True,-1,5.0):
            scenario = copy.deepcopy(self.scenario)
            scenario['economic_actors'][self.house]['labor_capacity_per_day'] = value
            self.assertTrue(validate_scenario(scenario))
        scenario = copy.deepcopy(self.scenario)
        scenario['economic_actors'][self.firm]['labor_capacity_per_day'] = 1
        self.assertTrue(validate_scenario(scenario))
        for pid,rid in (('ALBA_NORD','SECOND_MILLING'),('ALBA_NORD','UNKNOWN'),('UNKNOWN','MILLING')):
            scenario = copy.deepcopy(self.scenario)
            contract = scenario['employment']['ALBA_NORD'].pop('MILLING')
            scenario['employment'].setdefault(pid,{})[rid] = contract
            self.assertTrue(validate_scenario(scenario))

    def test_tampered_wage_and_labor_ledgers_are_rejected(self):
        for aid,field in ((self.firm,'wages_paid'),(self.house,'wages_received'),(self.firm,'labor_used'),(self.house,'labor_supplied'),(self.firm,'last_labor_used'),(self.house,'last_labor_supplied')):
            for value in (True,1.0,-1,999):
                state = step_days(self.state)
                state['actors'][aid][field] = value
                self.assertTrue(validate_state(state), (aid,field,value))
        state = step_days(self.state)
        state['actors'][self.house]['cash'] += 500
        self.assertTrue(validate_state(state))

    def test_exact_reconstruction_still_enforces_shared_labor_capacity(self):
        # Rebuild all ledgers consistently for an impossible two-employer day;
        # the household capacity check, not just equality with batches, must reject it.
        scenario = self.two_contracts()
        scenario['economic_actors'][self.house]['labor_capacity_per_day'] = 10
        state = step_days(self.create(scenario))
        self.assertEqual(state['actors'][self.house]['last_labor_supplied'], 10)
        state['scenario']['economic_actors'][self.house]['labor_capacity_per_day'] = 5
        self.assertTrue(validate_state(state))

    def test_no_money_emission_after_production_market_and_consumption(self):
        state = step_days(self.state, 2)
        state = trade(state,'ALBA_NORD','FLOUR','buy',1000000,actor_id=self.house)
        state = trade(state,'ALBA_NORD','FLOUR','sell',4000000,actor_id=self.firm)
        state = trade(state,'ALBA_NORD','GRAIN','buy',5000000,actor_id=self.firm)
        state = step_days(state,30)
        self.assertEqual(self.money(state), self.money(self.state))
        def inventory(snapshot, rid):
            return (sum(p[rid] for p in snapshot['production']['stocks'].values())
                    + sum(v['stock'].get(rid,0) for v in snapshot['market']['venues'].values())
                    + sum(a['stocks'][rid] + a['consumed'][rid] for a in snapshot['actors'].values()))
        for resource in self.scenario['resources']:
            rid = resource['id']
            delta = sum(p[rid] for p in state['production']['produced'].values()) - sum(p[rid] for p in state['production']['consumed'].values())
            self.assertEqual(inventory(state,rid), inventory(self.state,rid) + delta)
        self.assertEqual(validate_state(state), [])
