import copy
import json
import unittest
from unittest.mock import patch
from jsonschema import Draft202012Validator
from engine.core import create_state,step_days,validate_state,advance_elapsed,set_paused,STATE_SCHEMA
from engine.directives import preview_day
from engine.transport import dispatch,capacity_used
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json,validate_scenario


class PublicFreightTests(unittest.TestCase):
    def setUp(self):
        self.scenario=load_json(ROOT/'data/scenarios/diagnostic-public-freight.json')
        self.pid='ALBA_FLOUR_SOUTH';self.plan=self.scenario['public_freight'][self.pid]

    def create(self,country='ALBA'):return create_state(self.scenario,country,42)

    def money(self,s):
        return sum(t['cash'] for t in s['treasury'].values())+sum(a['cash'] for a in s['actors'].values())+sum(s['market']['cash'].values())+sum(v['cash'] for v in s['market']['venues'].values())

    def test_departure_arrival_and_inbound_target_no_teleport(self):
        state=step_days(self.create());self.assertEqual(state['public_freight']['orders'],[])
        state=step_days(state)
        o=state['public_freight']['orders'][0]
        self.assertEqual((o['departure_day'],o['arrival_day'],o['quantity'],o['fee']),(2,4,100000,1))
        self.assertEqual(state['ministries']['ALBA_SOUTH']['stocks']['FLOUR'],0)
        self.assertEqual(state['ministries']['ALBA_FOOD']['stocks']['FLOUR'],100000)
        self.assertEqual(state['actors']['ALBA_SERVICES']['freight_received'],1)
        state=step_days(state);self.assertEqual(len(state['public_freight']['orders']),2)
        self.assertEqual(state['ministries']['ALBA_SOUTH']['stocks']['FLOUR'],0)
        state=step_days(state)
        self.assertEqual(state['public_freight']['orders'][0]['status'],'delivered')
        self.assertEqual(state['ministries']['ALBA_SOUTH']['stocks']['FLOUR'],100000)
        state=step_days(state,20)
        self.assertEqual(len(state['public_freight']['orders']),2)
        self.assertEqual(state['ministries']['ALBA_SOUTH']['stocks']['FLOUR'],200000)
        self.assertEqual(validate_state(state),[])

    def test_shared_capacity_manual_opposite_direction_atomic_failure(self):
        self.scenario['provinces'][1]['stocks'].append({'resource_id':'FLOUR','amount':4})
        state=step_days(self.create(),2);before=copy.deepcopy(state)
        with self.assertRaises(ValueError):dispatch(state,'ALBA_SUD','ALBA_NORD','FLOUR',4,'ALBA_ROAD')
        self.assertEqual(state,before)
        state=dispatch(state,'ALBA_SUD','ALBA_NORD','FLOUR','3.9','ALBA_ROAD')
        self.assertEqual(capacity_used(state,'ALBA_ROAD','FLOUR',2),4000000)
        self.assertEqual(validate_state(state),[])

    def test_concurrent_plans_share_capacity_and_destination_reservation(self):
        self.scenario['public_freight']['Z_PLAN']=copy.deepcopy(self.plan)
        a=step_days(self.create(),3)
        self.assertEqual(len(a['public_freight']['orders']),2)
        self.assertTrue(all(o['plan_id']==self.pid for o in a['public_freight']['orders']))
        self.scenario['public_freight']=dict(reversed(list(self.scenario['public_freight'].items())))
        self.assertEqual(a,step_days(self.create(),3))
        self.scenario['transport_routes'][0]['resource_limits'][1]['daily_capacity']=0.05
        self.assertEqual(step_days(self.create(),3)['public_freight']['orders'],[])

    def test_reserve_target_budget_fee_and_no_stock_constraints(self):
        original=copy.deepcopy(self.scenario)
        for changes in ({'origin_reserve':10**9},{'target_stock':0},{'daily_budget':0},{'fee_per_lot':11},{'lot_size':200000}):
            self.scenario=copy.deepcopy(original);self.scenario['public_freight'][self.pid].update(changes)
            self.assertEqual(step_days(self.create(),3)['public_freight']['orders'],[])

    def test_explicit_free_fee_with_zero_budget(self):
        self.plan.update(fee_per_lot=0,daily_budget=0)
        state=step_days(self.create(),2)
        self.assertEqual(state['public_freight']['orders'][0]['fee'],0)
        self.assertEqual(state['treasury']['ALBA']['freight_paid'],0)
        self.assertEqual(validate_state(state),[])

    def test_combined_history_limit_skip_and_manual_reject(self):
        with patch('engine.public_freight.MAX_ORDERS',1),patch('engine.transport.MAX_ORDERS',1):
            state=step_days(self.create(),4)
            self.assertEqual(len(state['public_freight']['orders']),1)
            with self.assertRaises(ValueError):dispatch(state,'ALBA_NORD','ALBA_SUD','GRAIN',1,'ALBA_ROAD')
            self.assertEqual(validate_state(state),[])

    def test_taxed_freight_receipts_no_created_money(self):
        self.scenario['fiscal_policy']['ALBA']['enterprise_receipts_rate_bps']=10000
        initial=self.create();state=step_days(initial,5)
        a=state['actors']['ALBA_SERVICES']
        self.assertEqual(a['cash'],0)
        self.assertEqual(a['receipts_tax_paid'],a['operating_received']+a['freight_received']+a['distribution_received'])
        self.assertEqual(self.money(initial),self.money(state));self.assertEqual(validate_state(state),[])

    def test_money_and_physical_stock_including_transit(self):
        before=self.create()
        for day in (2,3,4,5,40):
            state=step_days(before,day)
            for rid in state['actors']['ALBA_ENTERPRISE']['stocks']:
                def stock(s):return (sum(a['stocks'][rid] for a in s['actors'].values())+sum(m['stocks'][rid] for m in s['ministries'].values())+sum(v['stock'].get(rid,0) for v in s['market']['venues'].values())+sum(o['quantity'] for o in s['public_freight']['orders'] if o['resource_id']==rid and o['status']=='in_transit'))
                made=sum(a['production_produced'][rid] for a in state['actors'].values())
                used=sum(a['production_consumed'][rid]+a['consumed'][rid] for a in state['actors'].values())
                self.assertEqual(stock(state),stock(before)+made-used)
            self.assertEqual(self.money(state),self.money(before));self.assertEqual(validate_state(state),[])

    def test_preview_pure_departure_arrival_realtime_save_ai_3650(self):
        initial=self.create();state=step_days(initial);before=copy.deepcopy(state)
        p=preview_day(state);self.assertEqual(len(p['public_freight']['departures']),1);self.assertEqual(state,before)
        state=step_days(state,2);p=preview_day(state)
        self.assertEqual(p['public_freight']['arrivals'][0]['arrival_day'],4)
        whole=step_days(initial,3650);resumed=step_days(decode_save(json.loads(encode_save(state))),3647)
        self.assertEqual(whole,resumed)
        ai=step_days(self.create('BRUMA'),3650)
        for key in ('actors','treasury','ministries','public_freight','market'):self.assertEqual(whole[key],ai[key])
        live=advance_elapsed(set_paused(initial,False),9000)
        self.assertEqual(live['public_freight'],step_days(initial,2)['public_freight'])
        self.assertEqual(validate_state(whole),[])

    def test_calendar_overflow_skips_shipment_without_payment(self):
        self.scenario['reference_date']='9999-12-29'
        state=step_days(self.create(),2)
        self.assertEqual(state['public_freight']['orders'],[])
        self.assertEqual(state['treasury']['ALBA']['freight_paid'],0)

    def test_bad_policies(self):
        original=copy.deepcopy(self.scenario)
        for change in ({'route_id':'MISSING'},{'resource_id':'ENERGY'},{'destination_ministry_id':'ALBA_FOOD'},
                       {'origin_ministry_id':'MISSING'},{'provider_id':'ALBA_HOUSEHOLDS'},
                       {'fee_per_lot':-1},{'daily_budget':1.0},{'lot_size':True}):
            self.scenario=copy.deepcopy(original);self.scenario['public_freight'][self.pid].update(change)
            self.assertTrue(validate_scenario(self.scenario))

    def test_tampering_order_fee_dates_status_and_capacity(self):
        state=step_days(self.create(),2)
        for key,value in [('quantity',1),('fee',2),('departure_day',0),('arrival_day',3),('status','delivered'),('plan_id','MISSING'),('id',True)]:
            x=copy.deepcopy(state);x['public_freight']['orders'][0][key]=value;self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['public_freight']['next_id']=3;self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['actors']['ALBA_SERVICES']['freight_received']+=1;x['actors']['ALBA_SERVICES']['cash']+=1;self.assertTrue(validate_state(x))
        x=copy.deepcopy(state);x['ministries']['ALBA_SOUTH']['stocks']['FLOUR']=100000;self.assertTrue(validate_state(x))

    def test_previous_fixture_and_schemas_no_implicit_freight(self):
        old=load_json(ROOT/'data/scenarios/diagnostic-public-distribution.json')
        state=step_days(create_state(old,'ALBA'),40)
        self.assertEqual(state['public_freight'],{'next_id':1,'orders':[]})
        self.assertEqual(state['treasury']['ALBA']['freight_paid'],0)
        Draft202012Validator.check_schema(load_json(ROOT/'data/schema/scenario-v14.schema.json'));Draft202012Validator.check_schema(load_json(STATE_SCHEMA))
        state['schema_version']=16;state['engine_version']='public-distribution-1';self.assertTrue(validate_state(state))

    def test_public_plans_share_capacity_not_independent_allowances(self):
        self.plan['origin_reserve']=0
        self.scenario['ministries']['ALBA_FOOD']['orders']['FLOUR_RESERVE']['unit_price']=100
        self.scenario['transport_routes'][0]['resource_limits'][1]['daily_capacity']=0.1
        self.scenario['public_freight']['Z_PLAN']=copy.deepcopy(self.plan)
        state=step_days(self.create())
        self.assertEqual(len(state['public_freight']['orders']),1)
        self.assertEqual(state['public_freight']['orders'][0]['plan_id'],self.pid)
        self.assertEqual(state['ministries']['ALBA_FOOD']['stocks']['FLOUR'],100000)
        self.assertEqual(capacity_used(state,'ALBA_ROAD','FLOUR',1),100000)
        self.assertEqual(validate_state(state),[])

    def test_fee_requires_actual_treasury_not_only_budget(self):
        self.plan.update(fee_per_lot=10000,daily_budget=10000)
        state=step_days(self.create(),3)
        self.assertEqual(state['public_freight']['orders'],[])
        self.assertEqual(state['treasury']['ALBA']['freight_paid'],0)

    def test_arrival_can_feed_local_relief_without_dummy_procurement_contract(self):
        self.scenario['economic_actors']['SOUTH_HOUSE']={'name':'Famiglie Sud','kind':'households','province_id':'ALBA_SUD','cash':0,'stocks':{},'daily_consumption':{'FLOUR':100000},'labor_capacity_per_day':0}
        self.scenario['economic_actors']['SOUTH_SERVICES']={'name':'Servizi Sud','kind':'enterprise','province_id':'ALBA_SUD','cash':0,'stocks':{},'daily_consumption':{},'labor_capacity_per_day':0}
        self.scenario['public_distribution']['ALBA_SOUTH']={'daily_budget':10,'reserves':{'FLOUR':0},'deliveries':{'SOUTH_RELIEF':{'household_id':'SOUTH_HOUSE','resource_id':'FLOUR','provider_id':'SOUTH_SERVICES','daily_limit':100000,'lot_size':100000,'fee_per_lot':1}}}
        state=step_days(self.create(),3)
        self.assertEqual(state['actors']['SOUTH_HOUSE']['public_aid']['FLOUR'],0)
        state=step_days(state)
        self.assertEqual(state['actors']['SOUTH_HOUSE']['public_aid']['FLOUR'],100000)
        self.assertEqual(state['actors']['SOUTH_HOUSE']['last_consumed']['FLOUR'],100000)
        self.assertEqual(state['ministries']['ALBA_SOUTH']['stocks']['FLOUR'],0)
        self.assertEqual(state['actors']['SOUTH_SERVICES']['distribution_received'],1)
        self.assertEqual(validate_state(state),[])
