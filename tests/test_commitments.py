import copy
import json
import unittest
from engine.core import create_state,step_days,validate_state,advance_elapsed,set_paused
from engine.coalition import propose_coalition,preview_coalition,coalition_report
from engine.premier import appoint_prime_minister,replace_prime_minister
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json,validate_scenario

PARTIES=['PATTO_CIVICO','LEGA_SOCIALE','UNIONE_TERRITORIALE']
TERMS={'SOCIAL_SUPPORT':'EXTENDED','LOGISTICS':'CONNECTED'}

class CommitmentTests(unittest.TestCase):
    def setUp(self):self.scenario=load_json(ROOT/'data/scenarios/diagnostic-commitments.json')
    def ready(self):return appoint_prime_minister(create_state(self.scenario,'ALBA',42),'LUCIA_FERRI')
    def pact(self,state=None):return propose_coalition(state or self.ready(),PARTIES,TERMS)
    def parties(self,state):return state['coalition']['monitoring']['ALBA']['parties']

    def test_explicit_baseline_due_day_warning_then_withdrawal_no_premier_fall(self):
        state=self.pact();self.assertEqual(state['coalition']['monitoring']['ALBA']['last_review_day'],0)
        state=step_days(state,6);self.assertEqual(self.parties(state)['LEGA_SOCIALE']['status'],'supporting')
        state=step_days(state,1);self.assertEqual(self.parties(state)['LEGA_SOCIALE']['warning_day'],7)
        self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],55)
        state=step_days(state,7);self.assertEqual(self.parties(state)['LEGA_SOCIALE']['withdrawn_day'],14)
        self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],20)
        state=step_days(state,7);self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],0)
        self.assertEqual(state['prime_minister']['holders']['ALBA'],'LUCIA_FERRI');self.assertEqual(state['politics']['countries']['ALBA']['capital'],100)

    def test_monitoring_never_changes_economy_ministers_clock_rng_or_seats(self):
        tracked=step_days(self.pact(),35)
        plain_scenario=load_json(ROOT/'data/scenarios/diagnostic-coalition.json')
        plain=appoint_prime_minister(create_state(plain_scenario,'ALBA',42),'LUCIA_FERRI');plain=propose_coalition(plain,PARTIES,TERMS);plain=step_days(plain,35)
        for key in tracked:
            if key not in ('coalition','scenario','control'):self.assertEqual(tracked[key],plain[key],key)
        self.assertEqual(tracked['control']['countries'],plain['control']['countries'])

    def test_outcomes_count_only_real_new_distributions_not_prior_stock_or_deliveries(self):
        state=step_days(self.ready(),8);before=copy.deepcopy(state);p=preview_coalition(state,PARTIES,TERMS)
        self.assertEqual(state,before)
        baseline=state['distributions']['ALBA_FOOD']['distributed']['FLOUR']
        state=self.pact(state);self.assertEqual(state['coalition']['monitoring']['ALBA']['baselines']['SOCIAL_SUPPORT'],baseline)
        state=step_days(state,7);c=self.parties(state)['LEGA_SOCIALE']['checks']['SOCIAL_SUPPORT']
        self.assertEqual(c['actual'],state['distributions']['ALBA_FOOD']['distributed']['FLOUR']-baseline)
        self.assertEqual(p['coalition']['countries']['ALBA']['monitoring']['next_review_day'],15)

    def test_policy_recovery_clears_warning_and_does_not_withdraw(self):
        # Target a real freight setting that switches between reviews at days7/14.
        self.scenario['coalition_commitments']['ALBA']['criteria']['LOGISTICS']['CONNECTED']['enabled']=False
        state=step_days(self.pact(),7);self.assertEqual(self.parties(state)['UNIONE_TERRITORIALE']['status'],'warned')
        state=step_days(state,7);p=self.parties(state)['UNIONE_TERRITORIALE'];self.assertEqual(p['status'],'supporting');self.assertIsNone(p['warning_day'])

    def test_configurable_grace_rounds_up_to_next_scheduled_negative_review(self):
        self.scenario['coalition_commitments']['ALBA']['grace_days']=10
        state=step_days(self.pact(),14);self.assertEqual(self.parties(state)['LEGA_SOCIALE']['status'],'warned')
        state=step_days(state,7);self.assertEqual(self.parties(state)['LEGA_SOCIALE']['withdrawn_day'],21)

    def test_new_accepted_pact_resets_monitor_but_total_rejection_preserves_it(self):
        state=step_days(self.pact(),14);old=copy.deepcopy(state['coalition']['monitoring'])
        state=propose_coalition(state,['PATTO_CIVICO'],TERMS);self.assertEqual(state['coalition']['monitoring'],old)
        state=self.pact(state);self.assertEqual(self.parties(state)['LEGA_SOCIALE']['status'],'supporting')
        self.assertEqual(state['coalition']['monitoring']['ALBA']['start_day'],14)
        self.assertEqual(state['coalition']['monitoring']['ALBA']['agreement_id'],3)

    def test_replaced_premier_stops_checks_and_support_without_mutating_monitor(self):
        state=step_days(self.pact(),7);monitor=copy.deepcopy(state['coalition']['monitoring'])
        state=replace_prime_minister(state,'ELENA_RIVA');state=step_days(state,50)
        self.assertEqual(state['coalition']['monitoring'],monitor)
        report=coalition_report(state)['countries']['ALBA'];self.assertIsNone(report['monitoring']['next_review_day']);self.assertEqual(report['current_support_seats'],0)

    def test_realtime_checkpoint_mid_warning_and_long_resume(self):
        state=step_days(self.pact(),7);saved=decode_save(json.loads(encode_save(state)))
        self.assertEqual(state,saved);self.assertEqual(step_days(saved,3643),step_days(self.pact(),3650))
        live=advance_elapsed(set_paused(step_days(self.pact(),6),False),4500)
        self.assertEqual(live['coalition'],state['coalition'])

    def test_rules_country_topic_option_plan_resource_types_and_intervals_strict(self):
        for mutation in ('country','topic','option','plan','foreign','resource','float','interval','empty'):
            s=copy.deepcopy(self.scenario);r=s['coalition_commitments']['ALBA']
            if mutation=='country':s['coalition_commitments']['BRUMA']=s['coalition_commitments'].pop('ALBA')
            if mutation=='topic':r['criteria']['BAD']=r['criteria'].pop('LOGISTICS')
            if mutation=='option':r['criteria']['LOGISTICS'].pop('LOCAL')
            if mutation=='plan':r['criteria']['LOGISTICS']['CONNECTED']['plan_id']='BAD'
            if mutation=='foreign':r['criteria']['SOCIAL_SUPPORT']['TARGETED'].update(domain='procurement',plan_id='BRUMA_FOOD')
            if mutation=='resource':r['criteria']['SOCIAL_SUPPORT']['EXTENDED']['resource_id']='BAD'
            if mutation=='float':r['criteria']['SOCIAL_SUPPORT']['EXTENDED']['minimum']=100000.0
            if mutation=='interval':r['review_interval_days']=7.0
            if mutation=='empty':r['grace_days']=0
            self.assertTrue(validate_scenario(s),mutation)

    def test_tampered_monitor_dates_ids_parties_baselines_observations_and_status_rejected(self):
        for mutation in ('agreement','review','baseline','party','observed','met','withdrawal','missing','float','fabricated_success'):
            bad=step_days(self.pact(),7);m=bad['coalition']['monitoring']['ALBA'];p=m['parties']['LEGA_SOCIALE']
            if mutation=='agreement':m['agreement_id']=99
            if mutation=='review':m['last_review_day']=6
            if mutation=='baseline':m['baselines']['SOCIAL_SUPPORT']=999999999
            if mutation=='party':m['parties']['PATTO_CIVICO']=copy.deepcopy(p)
            if mutation=='observed':p['checks']['SOCIAL_SUPPORT']['actual']=True
            if mutation=='met':p['checks']['SOCIAL_SUPPORT']['met']=True
            if mutation=='withdrawal':p['status']='withdrawn';p['withdrawn_day']=7
            if mutation=='missing':bad['coalition']['monitoring']={}
            if mutation=='float':p['warning_day']=7.0
            if mutation=='fabricated_success':
                p.update(status='supporting',warning_day=None);p['checks']['SOCIAL_SUPPORT'].update(actual=100000,met=True)
            self.assertTrue(validate_state(bad),mutation)

    def test_report_detached_and_old_scenarios_have_no_retroactive_monitoring(self):
        state=step_days(self.pact(),7);before=copy.deepcopy(state);r=coalition_report(state);r['countries']['ALBA']['monitoring']['parties'].clear();self.assertEqual(state,before)
        old=load_json(ROOT/'data/scenarios/diagnostic-coalition.json');state=appoint_prime_minister(create_state(old,'ALBA',42),'LUCIA_FERRI');state=propose_coalition(state,PARTIES,TERMS);state=step_days(state,30)
        self.assertEqual(state['coalition']['monitoring'],{});self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],55)
