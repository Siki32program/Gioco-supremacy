import copy
import json
import random
import unittest
from jsonschema import Draft202012Validator
from engine.core import create_state,step_days,validate_state,advance_elapsed,set_paused,STATE_SCHEMA
from engine.directives import preview_day
from engine.distribution import choose_relief
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json,validate_scenario


class DistributionTests(unittest.TestCase):
    def setUp(self):
        self.scenario=load_json(ROOT/'data/scenarios/diagnostic-public-distribution.json')
        self.mid='ALBA_FOOD';self.house='ALBA_HOUSEHOLDS';self.provider='ALBA_SERVICES'
        self.policy=self.scenario['public_distribution'][self.mid]
        self.delivery=self.policy['deliveries']['ALBA_FLOUR']

    def create(self,country='ALBA'):return create_state(self.scenario,country,42)

    def ready(self):
        self.scenario['household_purchases']={}
        self.scenario['economic_actors'][self.house]['stocks']={}
        self.policy['reserves']['FLOUR']=0

    def money(self,s):
        return sum(t['cash'] for t in s['treasury'].values())+sum(a['cash'] for a in s['actors'].values())+sum(s['market']['cash'].values())+sum(v['cash'] for v in s['market']['venues'].values())

    def test_default_no_aid_while_own_stocks_and_private_purchases_cover_need(self):
        state=step_days(self.create(),34)
        self.assertEqual(state['distributions'][self.mid]['distributed']['FLOUR'],0)
        self.assertEqual(state['actors'][self.house]['public_aid']['FLOUR'],0)
        self.assertEqual(validate_state(state),[])

    def test_default_exhaustion_real_relief_and_protected_reserve(self):
        state=step_days(self.create(),35)
        d=state['distributions'][self.mid]
        self.assertEqual((d['distributed']['FLOUR'],d['spent'],state['ministries'][self.mid]['stocks']['FLOUR']),(500000,5,500000))
        state=step_days(state)
        self.assertEqual(state['distributions'][self.mid]['distributed']['FLOUR'],900000)
        self.assertEqual(state['ministries'][self.mid]['stocks']['FLOUR'],100000)
        self.assertEqual(state['distributions'][self.mid]['spent'],9)
        state=step_days(state)
        self.assertEqual(state['distributions'][self.mid]['last_spent'],0)
        self.assertEqual(state['distributions'][self.mid]['deliveries']['ALBA_FLOUR']['last_quantity'],0)
        self.assertEqual(validate_state(state),[])

    def test_delivery_consumption_provider_payment_no_free_money(self):
        self.ready();before=self.create();state=step_days(before)
        self.assertEqual(state['actors'][self.house]['public_aid']['FLOUR'],100000)
        self.assertEqual(state['actors'][self.house]['last_consumed']['FLOUR'],100000)
        self.assertEqual(state['actors'][self.house]['unmet']['FLOUR'],900000)
        self.assertEqual(state['actors'][self.house]['stocks']['FLOUR'],0)
        self.assertEqual(state['actors'][self.provider]['distribution_received'],1)
        self.assertEqual(state['actors'][self.provider]['cash'],49)
        self.assertEqual(state['treasury']['ALBA']['distribution_paid'],1)
        self.assertEqual(self.money(state),self.money(before));self.assertEqual(validate_state(state),[])

    def test_budget_or_fee_blocks_delivery_without_spending(self):
        self.ready()
        for budget,fee in ((0,1),(10,11)):
            self.policy['daily_budget']=budget;self.delivery['fee_per_lot']=fee
            state=step_days(self.create())
            self.assertEqual(state['actors'][self.house]['public_aid']['FLOUR'],0)
            self.assertEqual(state['distributions'][self.mid]['spent'],0)
            self.assertEqual(state['ministries'][self.mid]['stocks']['FLOUR'],100000)

    def test_explicit_zero_fee_valid_and_zero_fee_not_an_implicit_default(self):
        self.ready();self.policy['daily_budget']=0;self.delivery['fee_per_lot']=0
        state=step_days(self.create())
        self.assertEqual(state['actors'][self.house]['public_aid']['FLOUR'],100000)
        self.assertEqual(state['distributions'][self.mid]['spent'],0)
        del self.delivery['fee_per_lot'];self.assertTrue(validate_scenario(self.scenario))

    def test_no_stock_or_lot_no_credit_no_delivery(self):
        self.ready();self.scenario['ministries'][self.mid]['daily_budget']=0
        state=step_days(self.create(),3)
        self.assertEqual(state['actors'][self.house]['public_aid']['FLOUR'],0)
        self.scenario['ministries'][self.mid]['daily_budget']=50;self.delivery['lot_size']=200000
        state=step_days(self.create())
        self.assertEqual(state['actors'][self.house]['public_aid']['FLOUR'],0)

    def test_after_partial_private_purchase_only_remaining_need(self):
        self.ready()
        # Own daily need is 0.15 t; 0.1 t relief lot cannot cover the final 0.05 t.
        self.scenario['economic_actors'][self.house]['daily_consumption']['FLOUR']=150000
        self.scenario['economic_actors'][self.house]['stocks']={'FLOUR':100000}
        state=step_days(self.create())
        self.assertEqual(state['distributions'][self.mid]['deliveries']['ALBA_FLOUR']['last_shortfall'],50000)
        self.assertEqual(state['actors'][self.house]['public_aid']['FLOUR'],0)

    def test_shared_budget_and_resource_priority_independent_json_order(self):
        self.ready()
        other=copy.deepcopy(self.scenario['economic_actors'][self.house]);other['stocks']={}
        self.scenario['economic_actors']['Z_HOUSE']=other
        self.policy['deliveries']['Z_FLOUR']={**self.delivery,'household_id':'Z_HOUSE'}
        self.policy['daily_budget']=1
        a=step_days(self.create(),2)
        self.assertGreater(a['actors'][self.house]['public_aid']['FLOUR'],0)
        self.assertEqual(a['actors']['Z_HOUSE']['public_aid']['FLOUR'],0)
        self.policy['deliveries']=dict(reversed(list(self.policy['deliveries'].items())))
        self.assertEqual(a,step_days(self.create(),2))

    def test_provider_tax_includes_distribution_gross(self):
        self.ready();self.scenario['fiscal_policy']['ALBA']['enterprise_receipts_rate_bps']=10000
        before=self.create();state=step_days(before)
        record=state['actors'][self.provider]
        self.assertEqual(record['receipts_tax_paid'],record['operating_received']+record['distribution_received'])
        self.assertEqual(record['cash'],0)
        self.assertEqual(self.money(state),self.money(before));self.assertEqual(validate_state(state),[])

    def test_preview_pure_real_flows_save_realtime_symmetry_3650(self):
        before=step_days(self.create(),34);snapshot=copy.deepcopy(before);p=preview_day(before)
        self.assertEqual(p['distributions'][self.mid]['distributed']['FLOUR'],500000)
        self.assertEqual(p['distributions'][self.mid]['spent'],5)
        self.assertEqual(p['actors'][self.house]['public_aid']['FLOUR'],500000)
        self.assertEqual(before,snapshot)
        whole=step_days(before,3616)
        half=step_days(before);self.assertEqual(whole,step_days(decode_save(json.loads(encode_save(half))),3615))
        ai=step_days(self.create('BRUMA'),3650)
        for field in ('actors','distributions','ministries','treasury','market'):self.assertEqual(whole[field],ai[field])
        live=advance_elapsed(set_paused(before,False),4500)
        self.assertEqual(live['actors'],half['actors'])
        self.assertEqual(self.money(whole),self.money(before));self.assertEqual(validate_state(whole),[])

    def test_physical_conservation_private_public_food_and_consumption(self):
        self.ready();before=self.create();state=step_days(before,30)
        for rid in state['actors'][self.house]['stocks']:
            def stock(s):return sum(a['stocks'][rid] for a in s['actors'].values())+sum(m['stocks'][rid] for m in s['ministries'].values())+sum(v['stock'].get(rid,0) for v in s['market']['venues'].values())
            made=sum(a['production_produced'][rid] for a in state['actors'].values())
            used=sum(a['production_consumed'][rid]+a['consumed'][rid] for a in state['actors'].values())
            self.assertEqual(stock(state),stock(before)+made-used)
        self.assertEqual(validate_state(state),[])

    def test_invalid_policies(self):
        original=copy.deepcopy(self.scenario)
        changes=[lambda p:p.update(daily_budget=True),lambda p:p['reserves'].update(FLOUR=1.0),
                 lambda p:p['deliveries']['ALBA_FLOUR'].update(household_id='BRUMA_HOUSEHOLDS'),
                 lambda p:p['deliveries']['ALBA_FLOUR'].update(provider_id=self.house),
                 lambda p:p['deliveries']['ALBA_FLOUR'].update(fee_per_lot=-1),
                 lambda p:p['deliveries']['ALBA_FLOUR'].update(lot_size=0),
                 lambda p:p['deliveries']['ALBA_FLOUR'].update(resource_id='GRAIN'),
                 lambda p:p['deliveries'].update(DUP=copy.deepcopy(p['deliveries']['ALBA_FLOUR'])),
                 lambda p:p['reserves'].update(UNKNOWN=0)]
        for f in changes:
            self.scenario=copy.deepcopy(original);f(self.scenario['public_distribution'][self.mid]);self.assertTrue(validate_scenario(self.scenario))
        self.scenario=copy.deepcopy(original);self.scenario['public_distribution']['MISSING']=self.scenario['public_distribution'].pop(self.mid)
        self.assertTrue(validate_scenario(self.scenario))

    def test_tampering_ids_types_receipts_and_stock(self):
        state=step_days(self.create(),35)
        for key,value in [('spent',6),('last_spent',5.0)]:
            x=copy.deepcopy(state);x['distributions'][self.mid][key]=value;self.assertTrue(validate_state(x))
        for key,value in [('quantity',1),('paid',99),('last_quantity',1000000),('last_shortfall',True)]:
            x=copy.deepcopy(state);x['distributions'][self.mid]['deliveries']['ALBA_FLOUR'][key]=value;self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['distributions']['MISSING']=x['distributions'].pop(self.mid);self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['actors'][self.provider]['distribution_received']+=1;x['actors'][self.provider]['cash']+=1;self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['ministries'][self.mid]['stocks']['FLOUR']+=1;self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['actors'][self.house]['public_aid']['FLOUR']+=1;x['actors'][self.house]['stocks']['FLOUR']+=1;self.assertTrue(validate_state(x))

    def test_old_fixture_no_implicit_aid_new_schema_old_state_rejected(self):
        old=load_json(ROOT/'data/scenarios/diagnostic-ministerial-procurement.json');state=step_days(create_state(old,'ALBA'),40)
        self.assertEqual(state['distributions'],{})
        self.assertTrue(all(not any(a['public_aid'].values()) and a['distribution_received']==0 for a in state['actors'].values()))
        Draft202012Validator.check_schema(load_json(ROOT/'data/schema/scenario-v13.schema.json'));Draft202012Validator.check_schema(load_json(STATE_SCHEMA))
        state['schema_version']=15;state['engine_version']='ministerial-procurement-1';self.assertTrue(validate_state(state))

    def test_solver_600_exhaustive_and_large_amounts(self):
        rng=random.Random(503)
        for _ in range(600):
            a,l,f,b=rng.randrange(100),rng.randrange(1,15),rng.randrange(12),rng.randrange(30)
            best=(0,0)
            for q in range(l,a+1,l):
                cost=q//l*f
                if cost<=b:best=(q,cost)
            self.assertEqual(choose_relief(a,l,f,b),best)
        self.assertEqual(choose_relief(10**30,1,1,10**20),(10**20,10**20))

    def test_tax_recycling_cannot_refill_gross_distribution_budget(self):
        self.ready()
        other=copy.deepcopy(self.scenario['economic_actors'][self.house]);other['stocks']={}
        self.scenario['economic_actors']['Z_HOUSE']=other
        self.policy['deliveries']['Z_FLOUR']={**self.delivery,'household_id':'Z_HOUSE'}
        self.policy['daily_budget']=1
        self.scenario['ministries'][self.mid]['daily_budget']=500
        self.scenario['fiscal_policy']['ALBA']['enterprise_receipts_rate_bps']=10000
        state=step_days(self.create())
        self.assertEqual(state['actors'][self.house]['public_aid']['FLOUR'],100000)
        self.assertEqual(state['actors']['Z_HOUSE']['public_aid']['FLOUR'],0)
        self.assertEqual(state['distributions'][self.mid]['spent'],1)
        self.assertEqual(state['ministries'][self.mid]['stocks']['FLOUR'],100000)

    def test_competing_ministries_recheck_need_no_duplicate_relief(self):
        self.ready();self.scenario['economic_actors'][self.house]['daily_consumption']['FLOUR']=100000
        self.scenario['ministries']['Z_FOOD']=copy.deepcopy(self.scenario['ministries'][self.mid])
        self.scenario['public_distribution']['Z_FOOD']=copy.deepcopy(self.policy)
        state=step_days(self.create(),3)
        self.assertEqual(state['actors'][self.house]['public_aid']['FLOUR'],300000)
        self.assertEqual(state['distributions']['Z_FOOD']['distributed']['FLOUR'],0)
        self.assertEqual(state['distributions']['Z_FOOD']['deliveries']['ALBA_FLOUR']['last_shortfall'],0)
        self.assertEqual(validate_state(state),[])

    def test_procurement_target_limits_current_stock_not_lifetime_replenishment(self):
        self.ready()
        self.scenario['ministries'][self.mid]['orders']['FLOUR_RESERVE']['target_stock']=100000
        state=step_days(self.create(),4)
        ministry=state['ministries'][self.mid]
        self.assertGreater(ministry['orders']['FLOUR_RESERVE']['bought'],100000)
        self.assertEqual(ministry['stocks']['FLOUR'],0)
        self.assertEqual(ministry['orders']['FLOUR_RESERVE']['bought'],state['distributions'][self.mid]['distributed']['FLOUR'])
        self.assertEqual(validate_state(state),[])
