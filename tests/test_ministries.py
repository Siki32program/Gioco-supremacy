import copy
import json
import random
import unittest
from jsonschema import Draft202012Validator
from engine.core import create_state, step_days, validate_state, advance_elapsed, set_paused, STATE_SCHEMA
from engine.directives import preview_day, set_directive
from engine.ministries import choose_delivery
from engine.persistence import encode_save, decode_save
from tools.validate_scenario import ROOT, load_json, validate_scenario


class MinistryTests(unittest.TestCase):
    def setUp(self):
        self.scenario=load_json(ROOT/'data/scenarios/diagnostic-ministerial-procurement.json')
        self.mid='ALBA_FOOD';self.firm='ALBA_ENTERPRISE'
        self.policy=self.scenario['ministries'][self.mid]
        self.order=self.policy['orders']['FLOUR_RESERVE']

    def create(self,country='ALBA'):
        return create_state(self.scenario,country,42)

    def money(self,state):
        return (sum(t['cash'] for t in state['treasury'].values())+sum(a['cash'] for a in state['actors'].values())
                +sum(state['market']['cash'].values())+sum(v['cash'] for v in state['market']['venues'].values()))

    def test_first_day_delivery_gross_net_and_no_created_money(self):
        before=self.create();state=step_days(before);m=state['ministries'][self.mid]
        self.assertEqual((m['stocks']['FLOUR'],m['spent'],m['last_spent']),(100000,35,35))
        self.assertEqual(state['treasury']['ALBA'],{'cash':53,'wage_tax_received':50,'receipts_tax_received':38,'procurement_paid':35,'distribution_paid':0,'freight_paid':0})
        self.assertEqual(state['actors'][self.firm]['public_received'],35)
        self.assertEqual(state['actors'][self.firm]['public_sold']['FLOUR'],100000)
        self.assertEqual(state['actors'][self.firm]['cash'],20149)
        self.assertEqual(state['market']['cash'],before['market']['cash'])
        self.assertEqual(self.money(state),self.money(before));self.assertEqual(validate_state(state),[])

    def test_zero_revenue_no_spending_or_credit(self):
        for p in self.scenario['fiscal_policy'].values():p.update(wage_rate_bps=0,enterprise_receipts_rate_bps=0)
        state=step_days(self.create(),30)
        self.assertEqual(state['ministries'][self.mid]['spent'],0)
        self.assertEqual(state['treasury']['ALBA']['cash'],0)

    def test_current_production_receipts_available_but_later_sales_not_advanced(self):
        self.scenario['fiscal_policy']['ALBA']['wage_rate_bps']=0
        state=step_days(self.create())
        self.assertEqual(state['ministries'][self.mid]['spent'],0)
        self.assertEqual(state['treasury']['ALBA']['cash'],54)
        state=step_days(state)
        self.assertEqual(state['ministries'][self.mid]['spent'],35)

    def test_supplier_reserve_and_missing_output_no_fake_delivery(self):
        self.order['supplier_reserve']=100000000
        state=step_days(self.create(),30)
        self.assertEqual(state['ministries'][self.mid]['spent'],0)
        self.assertEqual(state['ministries'][self.mid]['stocks']['FLOUR'],0)

    def test_daily_budget_zero_and_lot_cost_above_ceiling(self):
        for budget in (0,34):
            self.policy['daily_budget']=budget
            state=step_days(self.create(),5)
            self.assertEqual(state['ministries'][self.mid]['spent'],0)

    def test_target_stops_stockpiling_and_last_fields_reset(self):
        self.order['target_stock']=200000
        state=step_days(self.create(),5);m=state['ministries'][self.mid]
        self.assertEqual(m['stocks']['FLOUR'],200000)
        self.assertEqual((m['spent'],m['last_spent']),(70,0))
        self.assertEqual(m['orders']['FLOUR_RESERVE']['last_bought'],0)
        self.assertEqual(validate_state(state),[])

    def test_shared_budget_sorted_orders_not_json_order(self):
        recipe=next(r for r in self.scenario['recipes'] if r['id']=='MILLING')
        recipe['outputs'].append({'resource_id':'ENERGY','amount':0.1})
        self.policy['orders']['Z_ENERGY']={**self.order,'resource_id':'ENERGY','unit_price':100,'supplier_reserve':0}
        a=step_days(self.create())
        self.assertEqual(a['ministries'][self.mid]['last_spent'],45)
        self.assertEqual(a['ministries'][self.mid]['stocks']['ENERGY'],100000)
        self.policy['orders']=dict(reversed(list(self.policy['orders'].items())))
        self.assertEqual(a,step_days(self.create()))

    def test_competing_ministries_share_cash_without_overdraft(self):
        self.scenario['ministries']['Z_FOOD']=copy.deepcopy(self.policy)
        a=step_days(self.create())
        self.assertEqual(a['ministries'][self.mid]['spent'],35)
        self.assertEqual(a['ministries']['Z_FOOD']['spent'],0)
        self.scenario['ministries']=dict(reversed(list(self.scenario['ministries'].items())))
        self.assertEqual(a,step_days(self.create()))
        self.assertGreaterEqual(a['treasury']['ALBA']['cash'],0)

    def test_no_free_spending_via_tax_recycling_same_ministry(self):
        self.policy['daily_budget']=1000
        self.scenario['fiscal_policy']['ALBA']['enterprise_receipts_rate_bps']=10000
        self.scenario['fiscal_policy']['ALBA']['wage_rate_bps']=0
        # Before purchases only services yield 50 cents; even though tax returns
        # all procurement cash immediately, gross spend cannot exceed opening 50.
        state=step_days(self.create())
        self.assertEqual(state['ministries'][self.mid]['last_spent'],35)
        self.assertEqual(validate_state(state),[])

    def test_supplier_delivery_without_market_and_gross_receipts_taxed(self):
        self.scenario['local_market']['venues']={}
        before=self.create();state=step_days(before)
        self.assertEqual(state['ministries'][self.mid]['spent'],35)
        self.assertEqual(state['actors'][self.firm]['receipts_tax_paid'],1)
        self.assertEqual(state['actors'][self.firm]['cash'],19484)
        self.assertEqual(self.money(state),self.money(before))
        self.assertEqual(validate_state(state),[])

    def test_physical_conservation_with_public_reserves(self):
        before=self.create();state=step_days(before,30)
        for rid in state['actors'][self.firm]['stocks']:
            def total(s):
                return (sum(a['stocks'][rid] for a in s['actors'].values())
                        +sum(v['stock'].get(rid,0) for v in s['market']['venues'].values())
                        +sum(m['stocks'][rid] for m in s['ministries'].values()))
            produced=sum(a['production_produced'][rid] for a in state['actors'].values())
            used=sum(a['production_consumed'][rid]+a['consumed'][rid] for a in state['actors'].values())
            self.assertEqual(total(state),total(before)+produced-used)
        self.assertEqual(validate_state(state),[])

    def test_preview_pure_save_realtime_and_ai_symmetry_3650(self):
        before=self.create();p=preview_day(before)
        self.assertEqual(p['ministries'][self.mid]['spent'],35)
        self.assertEqual(p['ministries'][self.mid]['stocks_delta']['FLOUR'],100000)
        self.assertEqual(p['actors'][self.firm]['public_received'],35)
        self.assertEqual(before,self.create())
        whole=step_days(before,3650);part=step_days(before,2)
        self.assertEqual(whole,step_days(decode_save(json.loads(encode_save(part))),3648))
        other=step_days(self.create('BRUMA'),3650)
        for field in ('ministries','actors','treasury','market','production'):self.assertEqual(whole[field],other[field])
        live=advance_elapsed(set_paused(before,False),9000)
        self.assertEqual(live['ministries'],part['ministries'])
        self.assertEqual(self.money(before),self.money(whole))
        self.assertEqual(validate_state(whole),[])

    def test_bad_definitions_rejected(self):
        original=copy.deepcopy(self.scenario)
        changes=[lambda p:p.update(daily_budget=True),lambda p:p.update(country_id='BRUMA'),
                 lambda p:p.update(province_id='MISSING'),
                 lambda p:p['orders']['FLOUR_RESERVE'].update(supplier_id='ALBA_HOUSEHOLDS'),
                 lambda p:p['orders']['FLOUR_RESERVE'].update(resource_id='GRAIN'),
                 lambda p:p['orders']['FLOUR_RESERVE'].update(unit_price=0),
                 lambda p:p['orders']['FLOUR_RESERVE'].update(lot_size=1.0),
                 lambda p:p['orders']['FLOUR_RESERVE'].update(daily_limit=-1),
                 lambda p:p['orders'].update(DUP=copy.deepcopy(p['orders']['FLOUR_RESERVE']))]
        for change in changes:
            self.scenario=copy.deepcopy(original);change(self.scenario['ministries'][self.mid])
            self.assertTrue(validate_scenario(self.scenario))

    def test_tampering_resource_ids_types_money_and_supplier_ledgers(self):
        state=step_days(self.create())
        for key,value in [('spent',34),('last_spent',36),('spent',35.0),('last_spent',True)]:
            x=copy.deepcopy(state);x['ministries'][self.mid][key]=value;self.assertTrue(validate_state(x))
        for key,value in [('bought',1),('paid',36),('last_bought',200000)]:
            x=copy.deepcopy(state);x['ministries'][self.mid]['orders']['FLOUR_RESERVE'][key]=value;self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['ministries'][self.mid]['stocks']['FLOUR']+=1;self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['ministries']['UNKNOWN']=x['ministries'].pop(self.mid);self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['actors'][self.firm]['public_received']+=1;x['actors'][self.firm]['cash']+=1
        self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['treasury']['ALBA']['procurement_paid']+=1;self.assertTrue(validate_state(x))

    def test_previous_fixture_unchanged_and_no_implicit_ministries(self):
        old=load_json(ROOT/'data/scenarios/diagnostic-fiscal-treasury.json')
        state=step_days(create_state(old,'ALBA'),30)
        self.assertEqual(state['ministries'],{})
        self.assertEqual(state['treasury']['ALBA']['procurement_paid'],0)
        self.assertTrue(all(a['public_received']==0 for a in state['actors'].values()))
        Draft202012Validator.check_schema(load_json(ROOT/'data/schema/scenario-v12.schema.json'))
        Draft202012Validator.check_schema(load_json(STATE_SCHEMA))
        state['schema_version']=14;state['engine_version']='fiscal-treasury-1'
        self.assertTrue(validate_state(state))

    def test_exact_solver_against_600_oracles_and_huge_amounts(self):
        rng=random.Random(124)
        for _ in range(600):
            available,lot,price,budget=rng.randrange(100),rng.randrange(1,12),rng.randrange(1,1000000),rng.randrange(20)
            best=(0,0)
            for q in range(lot,available+1,lot):
                if q*price%1000000==0 and q*price//1000000<=budget:best=(q,q*price//1000000)
            self.assertEqual(choose_delivery(available,lot,price,budget),best)
        q,paid=choose_delivery(10**30,1,350,10**20)
        self.assertEqual(q*350,paid*1000000);self.assertLessEqual(paid,10**20)
