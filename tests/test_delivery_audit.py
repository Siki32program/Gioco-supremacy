import copy
import itertools
import json
import unittest
from unittest.mock import patch
from engine.core import create_state,step_days,validate_state,advance_elapsed,set_paused
from engine.delivery_audit import breakdown,delivery_audit_report,LOSSES
from engine.distribution import choose_relief
from engine.premier import appoint_prime_minister
from engine.coalition import propose_coalition,coalition_report
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json

class DeliveryAuditTests(unittest.TestCase):
    def setUp(self):self.scenario=load_json(ROOT/'data/scenarios/diagnostic-commitments.json')
    def create(self):return create_state(self.scenario,'ALBA',42)
    def pact(self,state=None):
        state=state or self.create();state=appoint_prime_minister(state,'LUCIA_FERRI')
        return propose_coalition(state,['LEGA_SOCIALE','UNIONE_TERRITORIALE'],{'SOCIAL_SUPPORT':'EXTENDED','LOGISTICS':'CONNECTED'})

    def test_disjoint_accounting_matches_native_allocator_even_zero_fee_or_disabled(self):
        for need,stock,limit,lot,fee,budget,cash,enabled in itertools.product((0,3,10),(0,5,11),(4,10),(1,3),(0,2),(0,7),(0,5),(False,True)):
            delivery={'daily_limit':limit,'lot_size':lot,'fee_per_lot':fee}
            snap={'shortfall':need,'stock':stock,'enabled':enabled,'budget_remaining':budget,'cash_remaining':cash}
            r=breakdown(snap,delivery,1)
            native=choose_relief(min(need,limit,max(0,stock-1)) if enabled else 0,lot,fee,min(budget,cash))[0]
            self.assertEqual(r['delivered'],native)
            self.assertEqual(need,r['delivered']+sum(r[k] for k in LOSSES));self.assertTrue(all(v>=0 for v in r.values()))

    def test_recorded_at_service_and_pure_report_does_not_infer_from_final_stocks(self):
        state=step_days(self.create(),7);before=copy.deepcopy(state);r=delivery_audit_report(state)
        evidence=r['plans']['ALBA_FOOD']['deliveries']['ALBA_FLOUR'];self.assertEqual(evidence['totals']['no_need_days'],7)
        self.assertEqual(evidence['last']['day'],7);self.assertEqual(evidence['last']['shortfall'],0)
        r['plans']['ALBA_FOOD']['deliveries']['ALBA_FLOUR']['totals'].clear();self.assertEqual(state,before)

    def test_need_stock_fee_and_liquidity_causes_keep_real_ledger_quantities(self):
        self.scenario=load_json(ROOT/'data/scenarios/diagnostic-public-distribution.json')
        self.scenario['household_purchases']={};self.scenario['economic_actors']['ALBA_HOUSEHOLDS']['stocks']={};self.scenario['public_distribution']['ALBA_FOOD']['reserves']['FLOUR']=0
        state=step_days(self.create(),8);record=state['delivery_audit']['ALBA_FOOD']['ALBA_FLOUR']
        self.assertGreater(record['totals']['need'],0)
        self.assertGreater(record['totals']['delivered'],0)
        self.assertEqual(record['totals']['delivered'],state['distributions']['ALBA_FOOD']['deliveries']['ALBA_FLOUR']['quantity'])
        self.assertEqual(validate_state(state),[])

    def test_native_economy_unchanged_when_observer_is_disabled_in_control_path(self):
        self.scenario=load_json(ROOT/'data/scenarios/diagnostic-coalition.json');initial=self.create()
        actual=step_days(initial,35)
        with patch('engine.distribution.observe_delivery',lambda *a,**kw:None):control=step_days(initial,35)
        for key in actual:
            if key!='delivery_audit':self.assertEqual(actual[key],control[key],key)
        self.assertEqual(validate_state(actual),[])

    def test_period_evidence_is_frozen_after_check_and_excludes_pre_signature_days(self):
        state=self.pact(step_days(self.create(),3));state=step_days(state,7)
        m=state['coalition']['monitoring']['ALBA'];c=m['parties']['LEGA_SOCIALE']['checks']['SOCIAL_SUPPORT']
        self.assertEqual((c['explanation']['start_day'],c['explanation']['end_day']),(4,10))
        self.assertEqual(c['explanation']['deliveries']['ALBA_FLOUR']['totals']['observations'],7)
        before=copy.deepcopy(c['explanation']);later=step_days(state,2)
        self.assertEqual(later['coalition']['monitoring']['ALBA']['parties']['LEGA_SOCIALE']['checks']['SOCIAL_SUPPORT']['explanation'],before)
        self.assertEqual(before['deliveries']['ALBA_FLOUR']['last']['day'],10)

    def test_checkpoint_realtime_and_long_resume_preserve_evidence(self):
        state=step_days(self.pact(),7);saved=decode_save(json.loads(encode_save(state)));self.assertEqual(saved,state)
        self.assertEqual(step_days(saved,3643),step_days(self.pact(),3650))
        live=advance_elapsed(set_paused(step_days(self.pact(),6),False),4500);self.assertEqual(live['delivery_audit'],state['delivery_audit'])
        self.assertEqual(live['coalition'],state['coalition'])

    def test_multiple_contracts_keep_separate_opportunities_and_shared_funding_envelope(self):
        self.scenario=load_json(ROOT/'data/scenarios/diagnostic-public-distribution.json');self.scenario['household_purchases']={};self.scenario['economic_actors']['ALBA_HOUSEHOLDS']['stocks']={}
        policy=self.scenario['public_distribution']['ALBA_FOOD'];policy['reserves']['FLOUR']=0;policy['deliveries']['SECOND']=copy.deepcopy(policy['deliveries']['ALBA_FLOUR'])
        self.scenario['economic_actors']['ALBA_SECOND_HOUSEHOLDS']=copy.deepcopy(self.scenario['economic_actors']['ALBA_HOUSEHOLDS'])
        policy['deliveries']['SECOND']['household_id']='ALBA_SECOND_HOUSEHOLDS'
        state=step_days(self.create(),8);self.assertEqual(validate_state(state),[])
        a=state['delivery_audit']['ALBA_FOOD']['ALBA_FLOUR']['last'];b=state['delivery_audit']['ALBA_FOOD']['SECOND']['last']
        self.assertEqual(a['budget_remaining']-a['paid'],b['budget_remaining'])
        self.assertEqual(a['cash_remaining']-a['paid'],b['cash_remaining'])
        self.assertEqual(a['stock']-a['quantity'],b['stock'])

    def test_invalid_ids_types_counter_algebra_snapshot_and_window_rejected_without_crash(self):
        for mutation in ('ids','ledger','float','day','counter','snapshot','baseline','window','window_quantity'):
            bad=step_days(self.pact(),7);r=bad['delivery_audit']['ALBA_FOOD']['ALBA_FLOUR'];m=bad['coalition']['monitoring']['ALBA'];c=m['parties']['LEGA_SOCIALE']['checks']['SOCIAL_SUPPORT']
            if mutation=='ids':bad['delivery_audit']={}
            if mutation=='ledger':bad['distributions']['ALBA_FOOD']['deliveries']={}
            if mutation=='float':r['last']['day']=7.0
            if mutation=='day':r['last']['day']=6
            if mutation=='counter':r['totals']['need']=1
            if mutation=='snapshot':r['last']['quantity']=100000
            if mutation=='baseline':m['diagnostic_baselines']['SOCIAL_SUPPORT']['ALBA_FLOUR']['observations']=0
            if mutation=='window':c['explanation']['start_day']=2
            if mutation=='window_quantity':c['explanation']['deliveries']['ALBA_FLOUR']['totals']['delivered']=100000
            self.assertTrue(validate_state(bad),mutation)

    def test_scenarios_without_distribution_have_empty_report_not_invented_causes(self):
        self.scenario=load_json(ROOT/'data/scenarios/synthetic-v2.json');state=step_days(self.create(),8)
        self.assertEqual(state['delivery_audit'],{});self.assertEqual(delivery_audit_report(state)['plans'],{})

    def test_observation_alone_does_not_change_reactions_or_political_costs(self):
        state=step_days(self.pact(),14);self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],20)
        self.assertEqual(state['politics']['countries']['ALBA']['capital'],100);self.assertEqual(state['prime_minister']['holders']['ALBA'],'LUCIA_FERRI')
