import copy
import json
import random
import unittest

from engine.core import create_state, step_days, validate_state, advance_elapsed, set_paused
from engine.directives import preview_day, set_directive
from engine.enterprises import choose_sale
from engine.market import inventory_value_numerator, trade
from engine.persistence import encode_save, decode_save
from tools.validate_scenario import ROOT, load_json, validate_scenario


class EnterpriseTradingTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/diagnostic-enterprise-trading.json')
        self.aid = 'ALBA_ENTERPRISE'
        self.policy = self.scenario['enterprise_trading'][self.aid]

    def create(self, country='ALBA'):
        return create_state(self.scenario, country, 42)

    def money(self, state):
        return sum(state['market']['cash'].values()) + sum(x['cash'] for x in state['actors'].values()) + sum(x['cash'] for x in state['market']['venues'].values())

    def test_first_day_sale_reserve_and_next_day_inputs(self):
        state = step_days(self.create())
        firm = state['actors'][self.aid]
        self.assertEqual(firm['firm_bought']['GRAIN'], 0)
        self.assertEqual(firm['firm_sold']['FLOUR'], 3000000)
        self.assertEqual(firm['firm_received']['FLOUR'], 1050)
        self.assertEqual(firm['stocks']['FLOUR'], 1000000)
        self.assertEqual(firm['cash'], 20500)
        state = step_days(state)
        firm = state['actors'][self.aid]
        self.assertEqual(firm['last_firm_bought']['GRAIN'], 5000000)
        self.assertEqual(firm['last_firm_bought']['ENERGY'], 0)
        self.assertEqual(sum(firm['last_firm_paid'].values()), 1000)
        self.assertEqual(validate_state(state), [])

    def test_shared_budget_priority_and_cash_reserve(self):
        self.scenario['economic_actors'][self.aid]['stocks'] = {}
        self.policy.update(daily_budget=700, cash_reserve=19500)
        state = step_days(self.create())
        firm = state['actors'][self.aid]
        self.assertEqual(firm['firm_bought']['GRAIN'], 2000000)
        self.assertEqual(firm['firm_bought']['ENERGY'], 1000000)
        self.assertEqual(sum(firm['firm_paid'].values()), 500)
        self.assertEqual(validate_state(state), [])

    def test_no_spend_at_or_below_reserve(self):
        self.policy['cash_reserve'] = 30000
        self.scenario['economic_actors'][self.aid]['stocks'] = {}
        firm = step_days(self.create())['actors'][self.aid]
        self.assertEqual(sum(firm['firm_bought'].values()), 0)
        self.assertEqual(firm['cash'], 20000)

    def test_purchase_cap_no_free_inputs(self):
        self.scenario['economic_actors'][self.aid]['stocks'] = {}
        self.policy['purchases'][0]['max_unit_price'] = 1
        firm = step_days(self.create())['actors'][self.aid]
        self.assertEqual(firm['firm_bought']['GRAIN'], 0)
        self.assertEqual(firm['production_produced']['FLOUR'], 0)

    def test_sales_minimum_price_and_reserve(self):
        self.policy['sales'][0]['min_unit_price'] = 400
        firm = step_days(self.create())['actors'][self.aid]
        self.assertEqual(firm['firm_sold']['FLOUR'], 0)
        self.assertEqual(firm['stocks']['FLOUR'], 4000000)

    def test_merchant_cash_limits_sale_exactly(self):
        self.scenario['local_market']['venues']['ALBA_NORD']['cash'] = 350
        firm = step_days(self.create())['actors'][self.aid]
        self.assertEqual(firm['firm_sold']['FLOUR'], 1000000)
        self.assertEqual(firm['firm_received']['FLOUR'], 350)

    def test_missing_market_no_hidden_sourcing_or_sales(self):
        self.scenario['local_market']['venues'] = {}
        state = step_days(self.create(), 5)
        firm = state['actors'][self.aid]
        self.assertEqual(sum(firm['firm_bought'].values()), 0)
        self.assertEqual(sum(firm['firm_sold'].values()), 0)
        self.assertEqual(validate_state(state), [])

    def test_no_same_day_financing_from_sales(self):
        self.policy['cash_reserve'] = 0
        self.scenario['economic_actors'][self.aid].update(cash=0, stocks={'FLOUR':6000000})
        state = step_days(self.create())
        firm = state['actors'][self.aid]
        self.assertEqual(sum(firm['firm_bought'].values()), 0)
        self.assertGreater(firm['firm_received']['FLOUR'], 0)
        self.assertGreater(sum(step_days(state)['actors'][self.aid]['firm_bought'].values()), 0)

    def test_household_demand_sees_sales_and_no_public_money(self):
        self.scenario['local_market']['venues']['ALBA_NORD']['goods']['FLOUR']['stock'] = 0
        self.scenario['economic_actors']['ALBA_HOUSEHOLDS']['stocks'] = {}
        state = self.create()
        result = step_days(state)
        self.assertEqual(result['actors']['ALBA_HOUSEHOLDS']['last_auto_bought']['FLOUR'], 1000000)
        self.assertEqual(result['market']['cash'], state['market']['cash'])
        self.assertEqual(self.money(result), self.money(state))
        self.assertEqual(validate_state(result), [])

    def test_symmetry_order_and_conservation_3650_days(self):
        initial = self.create()
        a = step_days(initial, 3650)
        self.scenario['economic_actors'] = dict(reversed(list(self.scenario['economic_actors'].items())))
        b = step_days(self.create('BRUMA'), 3650)
        for field in ('actors', 'market', 'production'):
            self.assertEqual(a[field], b[field])
        self.assertEqual(validate_state(a), [])
        self.assertEqual(self.money(a), self.money(initial))
        self.assertLessEqual(a['actors'][self.aid]['firm_bought']['GRAIN'], 20000000)

    def test_preview_pure_and_save_resume(self):
        state = self.create()
        before = copy.deepcopy(state)
        forecast = preview_day(state)['actors'][self.aid]
        after = step_days(state)
        self.assertEqual(state, before)
        self.assertEqual(forecast['firm_sold'], after['actors'][self.aid]['last_firm_sold'])
        self.assertEqual(forecast['firm_received'], after['actors'][self.aid]['last_firm_received'])
        self.assertEqual(step_days(decode_save(json.loads(encode_save(after))), 20), step_days(state, 21))
        live = advance_elapsed(set_paused(state, False), 9000)
        self.assertEqual(live['actors'], step_days(state, 2)['actors'])

    def test_last_fields_reset_and_manual_is_separate(self):
        state = trade(self.create(), 'ALBA_NORD', 'GRAIN', 'buy', 1000000, actor_id=self.aid)
        self.assertEqual(state['actors'][self.aid]['firm_bought']['GRAIN'], 0)
        state = step_days(state, 30)
        self.assertEqual(sum(state['actors'][self.aid]['last_firm_bought'].values()), 0)
        self.assertEqual(validate_state(state), [])

    def test_legacy_fixture_inactive(self):
        old = load_json(ROOT / 'data/scenarios/diagnostic-household-purchases.json')
        state = step_days(create_state(old, 'ALBA'), 15)
        for actor in state['actors'].values():
            for key in ('firm_bought', 'firm_paid', 'firm_sold', 'firm_received'):
                self.assertFalse(any(actor[key].values()))

    def test_bad_policy_rejected(self):
        original = copy.deepcopy(self.scenario)
        mutations = [
            lambda p:p.update(daily_budget=1.0),
            lambda p:p.update(cash_reserve=True),
            lambda p:p['purchases'][0].update(target_stock=-1),
            lambda p:p['purchases'][0].update(lot_size=0),
            lambda p:p['sales'][0].update(min_unit_price=0),
            lambda p:p['sales'][0].update(resource_id='GRAIN'),
            lambda p:p['purchases'].append(copy.deepcopy(p['purchases'][0])),
        ]
        for change in mutations:
            self.scenario = copy.deepcopy(original)
            change(self.scenario['enterprise_trading'][self.aid])
            self.assertTrue(validate_scenario(self.scenario))
        self.scenario = copy.deepcopy(original)
        self.scenario['enterprise_trading']['ALBA_HOUSEHOLDS'] = self.scenario['enterprise_trading'].pop(self.aid)
        self.assertTrue(validate_scenario(self.scenario))

    def test_tampered_ledgers_rejected(self):
        state = step_days(self.create())
        for actor, key, rid, value in (
            (self.aid, 'firm_sold', 'FLOUR', 1),
            (self.aid, 'last_firm_received', 'FLOUR', 1751),
            (self.aid, 'firm_bought', 'FLOUR', 1000000),
            ('ALBA_HOUSEHOLDS', 'firm_bought', 'FLOUR', 1),
            (self.aid, 'last_firm_bought', 'GRAIN', True),
        ):
            changed = copy.deepcopy(state)
            changed['actors'][actor][key][rid] = value
            self.assertTrue(validate_state(changed), (key, value))

    def test_sale_solver_against_600_exhaustive_oracles(self):
        rng = random.Random(113)
        for _ in range(600):
            prices = sorted([rng.choice([125000,175000,333333,350000,700000]) for _ in range(3)], reverse=True)
            low, high = sorted(rng.sample(range(1,40),2))
            good = {'price':prices[1], 'pricing':{'scarcity_below':low,'surplus_above':high,'scarcity_price':prices[0],'surplus_price':prices[2]}}
            stock, available, lot, cash, floor = rng.randrange(60),rng.randrange(1,60),rng.randrange(1,9),rng.randrange(1,30),rng.choice(prices)
            expected = (0,0)
            for q in range(lot, available+1, lot):
                numerator = inventory_value_numerator(good,stock+q)-inventory_value_numerator(good,stock)
                endpoint = stock+q-1
                price = prices[0] if endpoint<low else prices[1] if endpoint<high else prices[2]
                if numerator%1000000==0 and numerator//1000000<=cash and price>=floor:
                    expected=(q,numerator//1000000)
            self.assertEqual(choose_sale(good,stock,available,lot,cash,floor),expected)

    def test_sale_boundary_and_huge_lots(self):
        good = {'price':200,'pricing':{'scarcity_below':5000000,'surplus_above':10000000,'scarcity_price':400,'surplus_price':100}}
        self.assertEqual(choose_sale(good,0,10000000,1000000,10000,400),(5000000,2000))
        q,cost=choose_sale({'price':175},0,10**18,1,10**12,175)
        self.assertGreater(q,0)
        self.assertLessEqual(cost,10**12)
        self.assertEqual(q*175,cost*1000000)

    def competing(self):
        other = 'ALBA_SERVICES'
        recipe = copy.deepcopy(next(r for r in self.scenario['recipes'] if r['id']=='MILLING'))
        recipe['id'] = 'OTHER_MILL'
        self.scenario['recipes'].append(recipe)
        province = next(p for p in self.scenario['provinces'] if p['id']=='ALBA_NORD')
        line = copy.deepcopy(next(x for x in province['production'] if x['recipe_id']=='MILLING'))
        line['recipe_id'] = 'OTHER_MILL'
        province['production'].append(line)
        self.scenario['enterprise_production']['ALBA_NORD']['OTHER_MILL'] = {
            'actor_id':other, 'fee_recipient_id':self.aid, 'fee_per_batch':0}
        self.scenario['enterprise_trading'][other] = copy.deepcopy(self.policy)
        self.scenario['economic_actors'][other].update(cash=20000, stocks={'FLOUR':2000000})
        self.scenario['economic_actors'][self.aid]['stocks'] = {'FLOUR':2000000}
        return other

    def test_competing_enterprises_stable_priority_finite_stock(self):
        other = self.competing()
        goods = self.scenario['local_market']['venues']['ALBA_NORD']['goods']
        goods['GRAIN']['stock'] = 1000000
        result = step_days(self.create())
        self.assertEqual(result['actors'][self.aid]['firm_bought']['GRAIN'],1000000)
        self.assertEqual(result['actors'][other]['firm_bought']['GRAIN'],0)
        self.scenario['enterprise_trading'] = dict(reversed(list(self.scenario['enterprise_trading'].items())))
        self.assertEqual(result,step_days(self.create()))
        self.assertEqual(validate_state(result),[])

    def test_competing_sales_merchant_cash_not_reused(self):
        other = self.competing()
        for policy in self.scenario['enterprise_trading'].values():
            policy['daily_budget'] = 0
        self.scenario['local_market']['venues']['ALBA_NORD']['cash'] = 350
        result = step_days(self.create())
        self.assertEqual(result['actors'][self.aid]['firm_sold']['FLOUR'],1000000)
        self.assertEqual(result['actors'][other]['firm_sold']['FLOUR'],0)
        self.assertEqual(validate_state(result),[])

    def test_bad_recipe_reference_does_not_crash_validator(self):
        assignment = self.scenario['enterprise_production']['ALBA_NORD'].pop('MILLING')
        self.scenario['enterprise_production']['ALBA_NORD']['MISSING'] = assignment
        self.assertTrue(validate_scenario(self.scenario))

    def test_targets_reserves_and_budgets_not_implicit_stockpiling(self):
        self.scenario['economic_actors'][self.aid]['stocks'] = {}
        self.policy['daily_budget'] = 1200
        state = set_directive(self.create(),'ALBA_NORD','manufacturing','MILLING',False,3)
        result = step_days(state, 10)
        firm = result['actors'][self.aid]
        self.assertEqual(firm['stocks']['GRAIN'],10000000)
        self.assertEqual(firm['stocks']['ENERGY'],2000000)
        self.assertEqual(firm['firm_bought']['GRAIN'],10000000)
        self.assertEqual(firm['firm_bought']['ENERGY'],2000000)
        self.assertEqual(sum(firm['last_firm_paid'].values()),0)
        self.assertEqual(validate_state(result),[])

    def test_new_schemas_and_previous_checkpoint_explicit_rejection(self):
        from jsonschema import Draft202012Validator
        from engine.core import STATE_SCHEMA
        Draft202012Validator.check_schema(load_json(ROOT / 'data/schema/scenario-v10.schema.json'))
        Draft202012Validator.check_schema(load_json(STATE_SCHEMA))
        state = self.create()
        state['schema_version'] = 12
        state['engine_version'] = 'household-purchases-1'
        self.assertTrue(validate_state(state))
