import copy
import json
import unittest
from unittest.mock import patch
from engine.core import create_state,step_days,validate_state,set_paused,advance_elapsed
from engine.directives import preview_day
from engine.politics import cancel_minister_decision,preview_minister_cancellation
from engine.public_controls import set_public_controls
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json,validate_scenario


class MinisterialTests(unittest.TestCase):
    def setUp(self):self.scenario=load_json(ROOT/'data/scenarios/diagnostic-ministerial-decisions.json')
    def create(self,country='ALBA'):return create_state(self.scenario,country,42)

    def test_explicit_initial_parameters_no_initial_decision_no_money_creation(self):
        s=self.create();self.assertEqual(s['politics']['countries']['ALBA'],{'capital':100,'spent':0,'cancelled_count':0})
        self.assertEqual(s['politics']['history'],[])
        old=load_json(ROOT/'data/scenarios/diagnostic-public-freight.json');old=create_state(old,'ALBA',42)
        for field in ('treasury','actors','ministries','public_freight','public_controls','rng'):self.assertEqual(s[field],old[field])
        self.assertEqual(self.scenario,load_json(ROOT/'data/scenarios/diagnostic-ministerial-decisions.json'))

    def test_first_review_sorted_decisions_evidence_before_after_and_exact_cap(self):
        s=step_days(self.create());events=s['politics']['history']
        self.assertEqual([e['minister_id'] for e in events],['ALBA_LOGISTICS','ALBA_RELIEF','ALBA_SUPPLY'])
        for e in events:
            self.assertEqual((e['day'],e['observed_stock'],e['profile'],e['status']),(1,0,'urgent','applied'))
        self.assertEqual(s['ministries']['ALBA_FOOD']['spent'],35)
        self.assertEqual(s['politics']['countries']['ALBA']['capital'],100)
        self.assertEqual(validate_state(s),[])

    def test_review_only_on_schedule_normal_profile_and_no_duplicate_decision(self):
        s=step_days(self.create(),7);self.assertEqual(len(s['politics']['history']),3)
        s=step_days(s);self.assertEqual(len(s['politics']['history']),6)
        self.assertEqual(s['public_controls']['procurement']['ALBA_FOOD']['daily_budget'],0)
        self.assertFalse(s['public_controls']['freight']['ALBA_FLOUR_SOUTH']['enabled'])
        self.assertTrue(all(e['status']=='superseded' for e in s['politics']['history'][:3]))
        s=step_days(s,7);self.assertEqual(s['politics']['reviews']['ALBA_SUPPLY'],15)
        self.assertEqual(len(s['politics']['history']),6)

    def test_threshold_equality_selects_normal(self):
        self.scenario['ministerial_governance']['ministers']['ALBA_SUPPLY']['low_stock']=0
        s=step_days(self.create());e=next(e for e in s['politics']['history'] if e['minister_id']=='ALBA_SUPPLY')
        self.assertEqual(e['profile'],'normal');self.assertEqual(e['after']['daily_budget'],0)

    def test_cancel_exact_political_cost_pure_and_prospective_no_economic_refund(self):
        s=step_days(self.create(),2);before=copy.deepcopy(s)
        after=cancel_minister_decision(s,1)
        self.assertEqual(s,before)
        self.assertEqual(after['politics']['countries']['ALBA'],{'capital':90,'spent':10,'cancelled_count':1})
        for key in s:
            if key not in ('politics','public_controls'):self.assertEqual(after[key],s[key])
        self.assertEqual(after['public_controls']['freight']['ALBA_FLOUR_SOUTH'],s['politics']['history'][0]['before'])
        after=step_days(after,2);self.assertEqual(after['public_freight']['orders'][0]['status'],'delivered')
        self.assertEqual(validate_state(after),[])

    def test_cancel_preview_pure_and_equals_actual_next_day(self):
        s=step_days(self.create());before=copy.deepcopy(s)
        result=preview_minister_cancellation(s,3)
        self.assertEqual(s,before);self.assertEqual(result['cost'],10);self.assertEqual(result['capital_after'],90)
        self.assertEqual(result['preview'],preview_day(cancel_minister_decision(s,3)))
        self.assertEqual(len(result['basis']),64)

    def test_review_can_reassert_after_cancellation_not_permanent_veto(self):
        s=cancel_minister_decision(step_days(self.create()),1)
        s=step_days(s,6);self.assertEqual(s['public_controls']['freight']['ALBA_FLOUR_SOUTH']['priority'],3)
        p=preview_day(s);self.assertTrue(any(e['minister_id']=='ALBA_LOGISTICS' for e in p['ministerial_decisions']))
        s=step_days(s);self.assertEqual(s['politics']['history'][0]['status'],'cancelled')
        self.assertEqual(s['politics']['countries']['ALBA']['spent'],10)

    def test_duplicate_obsolete_bad_type_and_foreign_cancel_atomic(self):
        s=step_days(self.create());s=cancel_minister_decision(s,1);before=copy.deepcopy(s)
        for value in (1,True,1.0,0,-1,'1',999):
            with self.assertRaises(ValueError):cancel_minister_decision(s,value)
            self.assertEqual(s,before)
        s=step_days(self.create(),8)
        with self.assertRaises(ValueError):cancel_minister_decision(s,3)
        foreign=step_days(self.create('BRUMA'))
        with self.assertRaises(ValueError):cancel_minister_decision(foreign,1)

    def test_insufficient_capital_never_changes_policy_or_debt(self):
        self.scenario['ministerial_governance']['countries']['ALBA']['initial_capital']=10
        s=cancel_minister_decision(step_days(self.create()),1);before=copy.deepcopy(s)
        with self.assertRaises(ValueError):cancel_minister_decision(s,2)
        with self.assertRaises(ValueError):preview_minister_cancellation(s,2)
        self.assertEqual(s,before);self.assertEqual(s['politics']['countries']['ALBA']['capital'],0)

    def test_diagnostic_setter_cannot_bypass_governed_political_controls(self):
        s=step_days(self.create());before=copy.deepcopy(s)
        with self.assertRaises(ValueError):set_public_controls(s,[{'kind':'procurement','id':'ALBA_FOOD','enabled':False,'priority':5,'daily_budget':0}])
        self.assertEqual(s,before)
        bad=copy.deepcopy(s);bad['public_controls']['procurement']['ALBA_FOOD']['daily_budget']=0
        self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(s);del bad['public_controls']['procurement']['ALBA_FOOD']
        self.assertTrue(validate_state(bad))

    def test_foreign_autonomy_uses_same_rules_cash_and_stocks_not_player_bonus(self):
        a=step_days(self.create(),45);b=step_days(self.create('BRUMA'),45)
        for key in ('politics','public_controls','treasury','actors','ministries','public_freight'):self.assertEqual(a[key],b[key])
        self.assertEqual(validate_state(b),[])

    def test_old_scenarios_have_no_politics_and_keep_diagnostic_controls(self):
        s=create_state(load_json(ROOT/'data/scenarios/diagnostic-public-freight.json'),'ALBA')
        self.assertEqual(s['politics'],{'countries':{},'reviews':{},'next_id':1,'history':[]})
        s=set_public_controls(s,[{'kind':'procurement','id':'ALBA_FOOD','enabled':False,'priority':5,'daily_budget':0}])
        self.assertEqual(step_days(s)['ministries']['ALBA_FOOD']['spent'],0)

    def test_save_resume_realtime_and_3650_day_determinism(self):
        s=cancel_minister_decision(step_days(self.create()),1)
        restored=decode_save(json.loads(encode_save(s)));self.assertEqual(restored,s)
        continuous=step_days(s,3649)
        midway=decode_save(json.loads(encode_save(step_days(restored,1824))))
        self.assertEqual(step_days(midway,1825),continuous)
        self.assertEqual(validate_state(continuous),[])
        live=advance_elapsed(set_paused(self.create(),False),4500)
        self.assertEqual(live['politics'],step_days(self.create())['politics'])

    def test_history_compaction_preserves_latest_and_cumulative_costs(self):
        s=step_days(self.create());s=cancel_minister_decision(s,1)
        with patch('engine.politics.HISTORY_LIMIT',3):s=step_days(s,14)
        self.assertEqual(len(s['politics']['history']),3)
        self.assertEqual(s['politics']['countries']['ALBA']['spent'],10)
        self.assertEqual(len({e['minister_id'] for e in s['politics']['history']}),3)
        self.assertEqual(validate_state(s),[])
        latest=next(e for e in s['politics']['history'] if e['status']=='applied')
        s=cancel_minister_decision(s,latest['id']);self.assertEqual(s['politics']['countries']['ALBA']['spent'],20)

    def test_invalid_scenario_refs_caps_types_duplicate_plan_and_cross_border(self):
        for key,value in [('plan_id','MISSING'),('monitor_ministry_id','MISSING'),('resource_id','MISSING'),('country_id','BRUMA'),('review_interval_days',1.0),('low_stock',False)]:
            bad=copy.deepcopy(self.scenario);bad['ministerial_governance']['ministers']['ALBA_SUPPLY'][key]=value
            self.assertTrue(validate_scenario(bad),(key,value))
        bad=copy.deepcopy(self.scenario);bad['ministerial_governance']['ministers']['ALBA_SUPPLY']['urgent']['daily_budget']=51
        self.assertTrue(validate_scenario(bad))
        bad=copy.deepcopy(self.scenario);bad['ministerial_governance']['ministers']['DUPLICATE']=copy.deepcopy(bad['ministerial_governance']['ministers']['ALBA_SUPPLY'])
        self.assertTrue(validate_scenario(bad))
        bad=copy.deepcopy(self.scenario);bad['public_freight']['ALBA_FLOUR_SOUTH']['origin_ministry_id']='BAD'
        self.assertTrue(validate_scenario(bad))

    def test_invalid_saved_political_ledger_calendar_status_and_snapshot(self):
        s=step_days(self.create())
        for key,value in [('next_id',4.0),('next_id',99)]:
            bad=copy.deepcopy(s);bad['politics'][key]=value;self.assertTrue(validate_state(bad))
        for key,value in [('capital',101),('spent',10),('cancelled_count',1)]:
            bad=copy.deepcopy(s);bad['politics']['countries']['ALBA'][key]=value;self.assertTrue(validate_state(bad))
        for key,value in [('day',2),('profile','normal'),('observed_stock',200000),('status','superseded'),('cancel_day',1)]:
            bad=copy.deepcopy(s);bad['politics']['history'][0][key]=value;self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(s);bad['politics']['reviews']['ALBA_LOGISTICS']=2;self.assertTrue(validate_state(bad))

    def test_budget_decision_changes_real_procurement_and_cancellation_changes_future_only(self):
        state=step_days(self.create(),8)
        self.assertEqual(state['ministries']['ALBA_FOOD']['last_spent'],0)
        decision=next(e for e in state['politics']['history'] if e['minister_id']=='ALBA_SUPPLY' and e['status']=='applied')
        proposed=cancel_minister_decision(state,decision['id'])
        self.assertEqual(proposed['treasury'],state['treasury'])
        self.assertEqual(proposed['ministries'],state['ministries'])
        self.assertEqual(preview_minister_cancellation(state,decision['id'])['preview']['ministries']['ALBA_FOOD']['spent'],35)
        self.assertEqual(step_days(proposed)['ministries']['ALBA_FOOD']['last_spent'],35)
        self.assertEqual(step_days(state)['ministries']['ALBA_FOOD']['last_spent'],0)
