import copy
import json
import random
import unittest

from engine.core import create_state, step_days, validate_state, set_paused, advance_elapsed
from engine.directives import preview_day, set_directive
from engine.households import choose_purchase
from engine.market import inventory_value_numerator, marginal_prices, trade
from engine.persistence import encode_save, decode_save
from tools.validate_scenario import ROOT, load_json, validate_scenario


class HouseholdPurchaseTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/diagnostic-household-purchases.json')
        self.house = 'ALBA_HOUSEHOLDS'
        self.firm = 'ALBA_ENTERPRISE'
        self.state = create_state(self.scenario, 'ALBA', 42)

    def create(self, scenario=None):
        return create_state(scenario or self.scenario, 'ALBA', 42)

    def ready(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['economic_actors'][self.house]['stocks']['FLOUR'] = 0
        return scenario

    def money(self, state):
        return (sum(state['market']['cash'].values()) + sum(a['cash'] for a in state['actors'].values())
                + sum(v['cash'] for v in state['market']['venues'].values()))

    def test_existing_stocks_prevent_stockpiling(self):
        state = step_days(self.state, 2)
        house = state['actors'][self.house]
        self.assertEqual(house['auto_bought']['FLOUR'], 0)
        self.assertEqual(house['last_auto_status']['FLOUR'], 'stock_sufficient')
        self.assertEqual(house['stocks']['FLOUR'], 0)
        self.assertEqual(house['wages_received'], 1000)
        self.assertEqual(validate_state(state), [])

    def test_shortfall_is_bought_and_consumed_with_real_payments(self):
        before = copy.deepcopy(self.state)
        state = step_days(self.state, 3)
        house = state['actors'][self.house]
        self.assertEqual(self.state, before)
        self.assertEqual(house['auto_bought']['FLOUR'], 1000000)
        self.assertEqual(house['auto_paid']['FLOUR'], 350)
        self.assertEqual(house['last_auto_status']['FLOUR'], 'filled')
        self.assertEqual(house['last_auto_shortfall']['FLOUR'], 1000000)
        self.assertEqual(house['consumed']['FLOUR'], 3000000)
        self.assertEqual(house['unmet']['FLOUR'], 0)
        self.assertEqual(house['cash'], 10650)
        self.assertEqual(state['market']['venues']['ALBA_NORD']['stock']['FLOUR'], 9000000)
        self.assertEqual(state['market']['cash'], self.state['market']['cash'])
        self.assertEqual(self.money(state), self.money(self.state))
        self.assertEqual(validate_state(state), [])

    def test_only_missing_need_is_ordered(self):
        scenario = self.ready()
        scenario['economic_actors'][self.house]['stocks']['FLOUR'] = 400000
        record = step_days(self.create(scenario))['actors'][self.house]
        self.assertEqual(record['last_auto_shortfall']['FLOUR'], 600000)
        self.assertEqual(record['last_auto_bought']['FLOUR'], 600000)
        self.assertEqual(record['consumed']['FLOUR'], 1000000)
        self.assertEqual(record['stocks']['FLOUR'], 0)

    def test_budget_limits_volume_not_whole_need_or_overdraft(self):
        scenario = self.ready()
        scenario['household_purchases'][self.house]['daily_budget'] = 140
        record = step_days(self.create(scenario))['actors'][self.house]
        self.assertEqual(record['last_auto_bought']['FLOUR'], 400000)
        self.assertEqual(record['last_auto_paid']['FLOUR'], 140)
        self.assertEqual(record['unmet']['FLOUR'], 600000)
        self.assertEqual(record['last_auto_status']['FLOUR'], 'limited')
        record = step_days(self.create(scenario),3)['actors'][self.house]
        self.assertEqual(record['auto_paid']['FLOUR'],420)
        self.assertEqual(record['last_auto_paid']['FLOUR'],140)
        self.assertEqual(record['unmet']['FLOUR'],1800000)

    def test_new_wages_are_available_before_essential_purchase(self):
        scenario = self.ready()
        scenario['economic_actors'][self.house]['cash'] = 0
        state = step_days(self.create(scenario))
        record = state['actors'][self.house]
        self.assertEqual(record['wages_received'], 500)
        self.assertEqual(record['auto_paid']['FLOUR'], 350)
        self.assertEqual(record['cash'], 150)
        self.assertEqual(record['unmet']['FLOUR'], 0)

    def test_no_income_or_budget_means_no_credit_or_public_advance(self):
        for constraint in ('cash','budget','price'):
            scenario = self.ready()
            if constraint == 'cash':
                scenario['economic_actors'][self.house]['cash'] = 0
            elif constraint == 'budget':
                scenario['household_purchases'][self.house]['daily_budget'] = 0
            else:
                scenario['household_purchases'][self.house]['basket'][0]['max_unit_price'] = 174
            state = self.create(scenario)
            state = set_directive(state,'ALBA_NORD','manufacturing','MILLING',False,3)
            state = step_days(state)
            self.assertEqual(state['actors'][self.house]['auto_bought']['FLOUR'], 0)
            self.assertEqual(state['actors'][self.house]['unmet']['FLOUR'], 1000000)
            self.assertEqual(state['market']['cash']['ALBA'], 100000)

    def test_price_cap_is_marginal_not_average_and_honors_boundary(self):
        good = {'price':350,'pricing':{'scarcity_below':5000000,'surplus_above':15000000,'scarcity_price':700,'surplus_price':175}}
        # 6 -> 4t costs 1050 (average 525), but 700 marginal exceeds cap 600.
        self.assertEqual(choose_purchase(good,6000000,2000000,100000,2000,600),(1000000,350))
        # Ending exactly on upper threshold traverses only the surplus band.
        self.assertEqual(choose_purchase(good,16000000,2000000,100000,2000,175),(1000000,175))
        self.assertEqual(choose_purchase(good,5000000,1000000,100000,2000,350),(0,0))

    def test_market_scarcity_raises_cost_without_minting_or_restocking(self):
        state = step_days(self.state, 8)
        record = state['actors'][self.house]
        self.assertEqual(record['auto_bought']['FLOUR'], 6000000)
        self.assertEqual(record['auto_paid']['FLOUR'], 2450)  # first 5t at 350, then 1t at 700
        self.assertEqual(record['last_auto_paid']['FLOUR'], 700)
        self.assertEqual(state['market']['venues']['ALBA_NORD']['stock']['FLOUR'], 4000000)
        state = step_days(state, 5)
        self.assertEqual(state['actors'][self.house]['auto_bought']['FLOUR'], 10000000)
        self.assertEqual(state['actors'][self.house]['unmet']['FLOUR'], 1000000)

    def test_market_stock_and_lot_limit_partial_fulfillment(self):
        scenario = self.ready()
        scenario['local_market']['venues']['ALBA_NORD']['goods']['FLOUR']['stock'] = 450000
        record = step_days(self.create(scenario))['actors'][self.house]
        self.assertEqual(record['last_auto_bought']['FLOUR'], 400000)
        self.assertEqual(record['last_auto_paid']['FLOUR'], 280)
        self.assertEqual(record['unmet']['FLOUR'], 600000)

    def test_unavailable_market_or_resource_does_not_use_country_or_other_actors(self):
        for missing in ('venue','resource'):
            scenario = self.ready()
            if missing == 'venue':
                scenario['local_market']['venues'] = {}
            else:
                del scenario['local_market']['venues']['ALBA_NORD']['goods']['FLOUR']
            state = step_days(self.create(scenario))
            self.assertEqual(state['actors'][self.house]['last_auto_status']['FLOUR'],'unavailable')
            self.assertEqual(state['actors'][self.house]['auto_bought']['FLOUR'],0)
            self.assertEqual(state['actors'][self.house]['unmet']['FLOUR'],1000000)
            self.assertEqual(state['actors'][self.firm]['stocks']['FLOUR'],4000000)

    def test_lot_size_never_buys_above_shortfall(self):
        scenario = self.ready()
        scenario['economic_actors'][self.house]['stocks']['FLOUR'] = 950000
        record = step_days(self.create(scenario))['actors'][self.house]
        self.assertEqual(record['last_auto_bought']['FLOUR'],0)
        self.assertEqual(record['last_auto_shortfall']['FLOUR'],50000)
        self.assertEqual(record['unmet']['FLOUR'],50000)

    def test_exact_settlement_can_skip_unsettleable_micro_lots(self):
        good = {'price':350}
        self.assertEqual(choose_purchase(good,1000000,30000,10000,11,350),(20000,7))
        self.assertEqual(choose_purchase({'price':175},1000000,99999,1,14,175),(80000,14))
        self.assertEqual(choose_purchase({'price':175},1000000,99999,1,3,175),(0,0))

    def test_huge_micro_lot_search_is_bounded_by_price_bands(self):
        quantity,cost = choose_purchase({'price':175},10**18,10**18,1,10**12,175)
        self.assertEqual(quantity % 40000,0)
        self.assertEqual(quantity * 175, cost * 1000000)
        self.assertLessEqual(cost,10**12)
        self.assertGreater(cost,10**12-7)

    def test_solver_matches_brute_force_oracle_across_bands_and_residues(self):
        rng = random.Random(42)
        for _ in range(600):
            low = rng.randint(1,20)
            high = low+rng.randint(1,20)
            prices = sorted([rng.choice([125000,175000,333333,350000,375000,700000]) for _ in range(3)],reverse=True)
            good = {'price':prices[1],'pricing':{'scarcity_below':low,'surplus_above':high,'scarcity_price':prices[0],'surplus_price':prices[2]}}
            stock,need,lot,budget,cap = rng.randint(0,60),rng.randint(0,60),rng.randint(1,7),rng.randint(0,40),rng.choice(prices)
            expected=(0,0)
            for quantity in range(lot,min(stock,need)+1,lot):
                value=inventory_value_numerator(good,stock)-inventory_value_numerator(good,stock-quantity)
                if value % 1000000==0 and value//1000000<=budget and marginal_prices(good,stock-quantity)['sell']<=cap:
                    expected=(quantity,value//1000000)
            self.assertEqual(choose_purchase(good,stock,need,lot,budget,cap),expected,(good,stock,need,lot,budget,cap))

    def test_basket_order_shares_one_daily_budget(self):
        scenario = self.ready()
        actor=scenario['economic_actors'][self.house]
        actor['daily_consumption']['GRAIN']=1000000
        policy=scenario['household_purchases'][self.house]
        policy['daily_budget']=350
        policy['basket'].append({'resource_id':'GRAIN','lot_size':100000,'max_unit_price':400})
        state=step_days(self.create(scenario))
        self.assertEqual(state['actors'][self.house]['last_auto_bought']['FLOUR'],1000000)
        self.assertEqual(state['actors'][self.house]['last_auto_bought']['GRAIN'],0)
        policy['basket'].reverse()
        state=step_days(self.create(scenario))
        self.assertEqual(state['actors'][self.house]['last_auto_bought']['GRAIN'],1000000)
        self.assertEqual(state['actors'][self.house]['last_auto_bought']['FLOUR'],400000)
        self.assertEqual(sum(state['actors'][self.house]['last_auto_paid'].values()),340)

    def test_competing_households_use_stable_id_order_not_json_order(self):
        scenario=self.ready()
        second=copy.deepcopy(scenario['economic_actors'][self.house])
        second['name']='Second household'
        scenario['economic_actors']['Z_HOUSEHOLDS']=second
        scenario['household_purchases']['Z_HOUSEHOLDS']=copy.deepcopy(scenario['household_purchases'][self.house])
        scenario['local_market']['venues']['ALBA_NORD']['goods']['FLOUR']['stock']=1000000
        state=step_days(self.create(scenario))
        self.assertEqual(state['actors'][self.house]['auto_bought']['FLOUR'],1000000)
        self.assertEqual(state['actors']['Z_HOUSEHOLDS']['auto_bought']['FLOUR'],0)
        scenario['household_purchases']=dict(reversed(list(scenario['household_purchases'].items())))
        self.assertEqual(step_days(self.create(scenario)),state)

    def test_autonomous_ai_purchases_follow_same_rules_without_manual_permission_bypass(self):
        scenario=self.ready()
        scenario['economic_actors']['BRUMA_HOUSEHOLDS']['stocks']['FLOUR']=0
        scenario['local_market']['venues']['BRUMA_CENTRO']=copy.deepcopy(scenario['local_market']['venues']['ALBA_NORD'])
        alba=step_days(self.create(scenario))
        bruma=step_days(create_state(scenario,'BRUMA',42))
        self.assertEqual(alba['actors'],bruma['actors'])
        self.assertEqual(alba['market'],bruma['market'])
        self.assertEqual(alba['actors']['BRUMA_HOUSEHOLDS']['auto_bought']['FLOUR'],1000000)
        with self.assertRaises(ValueError):
            trade(alba,'BRUMA_CENTRO','FLOUR','buy',100000,actor_id='BRUMA_HOUSEHOLDS')

    def test_no_backlog_catchup_or_daily_hoarding(self):
        scenario=self.ready()
        scenario['household_purchases'][self.house]['daily_budget']=0
        state=step_days(self.create(scenario),4)
        state=trade(state,'ALBA_NORD','FLOUR','buy',2000000,actor_id=self.house)
        state=step_days(state)
        self.assertEqual(state['actors'][self.house]['stocks']['FLOUR'],1000000)
        self.assertEqual(state['actors'][self.house]['unmet']['FLOUR'],4000000)
        self.assertEqual(state['actors'][self.house]['auto_bought']['FLOUR'],0)

    def test_preview_is_pure_and_accounts_for_gross_purchase_and_consumption(self):
        state=step_days(self.state,2)
        before=encode_save(state)
        preview=preview_day(state)['actors'][self.house]
        self.assertEqual(encode_save(state),before)
        self.assertEqual(preview['auto_bought']['FLOUR'],1000000)
        self.assertEqual(preview['auto_paid']['FLOUR'],350)
        self.assertEqual(preview['consumed']['FLOUR'],1000000)
        self.assertEqual(preview['stocks_delta']['FLOUR'],0)
        self.assertEqual(preview['cash_delta'],-350)
        self.assertEqual(preview['unmet_delta']['FLOUR'],0)
        self.assertEqual(preview['auto_status']['FLOUR'],'filled')

    def test_save_resume_partition_and_realtime(self):
        state=step_days(self.state,3)
        restored=decode_save(json.loads(encode_save(state)))
        self.assertEqual(step_days(restored,30),step_days(step_days(state,7),23))
        state=set_paused(state,False)
        self.assertEqual(advance_elapsed(state,9000),advance_elapsed(advance_elapsed(state,2000),7000))
        self.assertEqual(validate_state(step_days(state,30)),[])

    def test_legacy_scenarios_have_no_implicit_autonomy(self):
        state=create_state(load_json(ROOT/'data/scenarios/diagnostic-employment.json'),'ALBA')
        state=step_days(state,5)
        self.assertEqual(state['actors'][self.house]['auto_bought']['FLOUR'],0)
        self.assertEqual(state['actors'][self.house]['unmet']['FLOUR'],3000000)
        self.assertEqual(state['actors'][self.house]['last_auto_status']['FLOUR'],'inactive')

    def test_invalid_policies_are_rejected(self):
        for field,value in (('lot_size',0),('lot_size',True),('lot_size',100000.0),('max_unit_price',0),('max_unit_price',700.0),('resource_id','UNKNOWN'),('resource_id','GRAIN')):
            scenario=self.ready()
            scenario['household_purchases'][self.house]['basket'][0][field]=value
            self.assertTrue(validate_scenario(scenario),(field,value))
        for value in (True,-1,700.0):
            scenario=self.ready()
            scenario['household_purchases'][self.house]['daily_budget']=value
            self.assertTrue(validate_scenario(scenario))
        for aid in ('UNKNOWN',self.firm):
            scenario=self.ready()
            scenario['household_purchases'][aid]=scenario['household_purchases'].pop(self.house)
            self.assertTrue(validate_scenario(scenario))
        scenario=self.ready()
        scenario['household_purchases'][self.house]['basket']*=2
        self.assertTrue(validate_scenario(scenario))

    def test_tampered_automatic_ledgers_are_rejected(self):
        for key in ('auto_bought','auto_paid','last_auto_bought','last_auto_paid','last_auto_shortfall'):
            for value in (True,1.0,-1,99999999):
                state=step_days(self.state,3)
                state['actors'][self.house][key]['FLOUR']=value
                self.assertTrue(validate_state(state),(key,value))
        state=step_days(self.state,3)
        state['actors'][self.house]['last_auto_status']['FLOUR']='inactive'
        self.assertTrue(validate_state(state))
        state=step_days(self.state,3)
        state['actors'][self.house]['last_auto_status']['UNKNOWN']='filled'
        self.assertTrue(validate_state(state))
        state=step_days(self.state,3)
        state['actors'][self.firm]['auto_bought']['FLOUR']=100000
        self.assertTrue(validate_state(state))

    def test_conservation_with_payroll_production_market_and_domestic_consumption(self):
        def inventory(snapshot,rid):
            return (sum(p[rid] for p in snapshot['production']['stocks'].values())
                    +sum(v['stock'].get(rid,0) for v in snapshot['market']['venues'].values())
                    +sum(a['stocks'][rid]+a['consumed'][rid] for a in snapshot['actors'].values()))
        state=step_days(self.state,8)
        state=trade(state,'ALBA_NORD','FLOUR','sell',4000000,actor_id=self.firm)
        state=step_days(state,30)
        self.assertEqual(validate_state(state),[])
        self.assertEqual(self.money(state),self.money(self.state))
        for resource in self.scenario['resources']:
            rid=resource['id']
            delta=sum(p[rid] for p in state['production']['produced'].values())-sum(p[rid] for p in state['production']['consumed'].values())
            self.assertEqual(inventory(state,rid),inventory(self.state,rid)+delta)
