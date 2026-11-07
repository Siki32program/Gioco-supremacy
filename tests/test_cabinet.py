import copy
import json
import unittest
from unittest.mock import patch
from engine.core import create_state,step_days,validate_state,set_paused,advance_elapsed
from engine.cabinet import appoint_minister,preview_appointment
from engine.politics import cancel_minister_decision
from engine.directives import preview_day
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json,validate_scenario


class CabinetTests(unittest.TestCase):
    def setUp(self):self.scenario=load_json(ROOT/'data/scenarios/diagnostic-cabinet-appointments.json')
    def create(self,country='ALBA'):return create_state(self.scenario,country,42)

    def test_initial_composition_and_economic_endowments_unchanged(self):
        s=self.create();self.assertEqual(s['cabinet']['holders']['ALBA_SUPPLY'],'ELENA_RIVA')
        self.assertEqual(s['cabinet']['history'],[])
        old=create_state(load_json(ROOT/'data/scenarios/diagnostic-ministerial-decisions.json'),'ALBA',42)
        for key in ('actors','treasury','ministries','public_controls','politics','rng','clock'):self.assertEqual(s[key],old[key])

    def test_appointment_pure_only_changes_cabinet_and_no_vote_or_capital_cost(self):
        s=step_days(self.create());before=copy.deepcopy(s)
        after=appoint_minister(s,'ALBA_SUPPLY','LUCIA_FERRI')
        self.assertEqual(s,before)
        for key in s:
            if key!='cabinet':self.assertEqual(after[key],s[key])
        self.assertEqual(after['cabinet']['history'],[{'id':1,'portfolio_id':'ALBA_SUPPLY','before':'ELENA_RIVA','after':'LUCIA_FERRI','day':1}])
        self.assertEqual(validate_state(after),[])

    def test_no_capital_gate_even_when_zero(self):
        self.scenario['ministerial_governance']['countries']['ALBA']['initial_capital']=0
        s=appoint_minister(self.create(),'ALBA_SUPPLY','LUCIA_FERRI')
        self.assertEqual(s['politics']['countries']['ALBA']['capital'],0)
        self.assertEqual(s['cabinet']['holders']['ALBA_SUPPLY'],'LUCIA_FERRI')

    def test_cumulation_of_portfolios_is_allowed(self):
        s=appoint_minister(self.create(),'ALBA_SUPPLY','LUCIA_FERRI')
        s=appoint_minister(s,'ALBA_RELIEF','LUCIA_FERRI')
        self.assertEqual(s['cabinet']['holders']['ALBA_SUPPLY'],s['cabinet']['holders']['ALBA_RELIEF'])
        self.assertEqual(validate_state(s),[])

    def test_bad_references_types_duplicate_and_foreign_are_atomic(self):
        s=self.create();before=copy.deepcopy(s)
        for mid,cid in [('ALBA_SUPPLY','ELENA_RIVA'),('BAD','LUCIA_FERRI'),('ALBA_SUPPLY','BAD'),(True,'LUCIA_FERRI'),('ALBA_SUPPLY',[]),('ALBA_SUPPLY',None),('ALBA_SUPPLY','IRIS_NEVE')]:
            with self.assertRaises(ValueError):appoint_minister(s,mid,cid)
            self.assertEqual(s,before)
        with self.assertRaises(ValueError):appoint_minister(self.create('BRUMA'),'ALBA_SUPPLY','LUCIA_FERRI')

    def test_day_zero_appointment_attributes_first_review_to_new_holder(self):
        s=appoint_minister(self.create(),'ALBA_SUPPLY','LUCIA_FERRI');s=step_days(s)
        self.assertEqual(next(e for e in s['politics']['history'] if e['minister_id']=='ALBA_SUPPLY')['officeholder_id'],'LUCIA_FERRI')

    def test_old_authorship_immutable_new_review_has_new_holder_no_calendar_reset(self):
        s=step_days(self.create());old=copy.deepcopy(s['politics'])
        s=appoint_minister(s,'ALBA_SUPPLY','LUCIA_FERRI');self.assertEqual(s['politics'],old)
        s=step_days(s,6);self.assertEqual(s['politics']['reviews']['ALBA_SUPPLY'],1)
        s=step_days(s);events=[e for e in s['politics']['history'] if e['minister_id']=='ALBA_SUPPLY']
        self.assertEqual([(e['day'],e['officeholder_id']) for e in events],[(1,'ELENA_RIVA'),(8,'LUCIA_FERRI')])

    def test_same_day_replacements_do_not_rewrite_morning_decisions(self):
        s=appoint_minister(self.create(),'ALBA_SUPPLY','LUCIA_FERRI')
        s=appoint_minister(s,'ALBA_SUPPLY','PAOLO_LAGO');s=step_days(s)
        s=appoint_minister(s,'ALBA_SUPPLY','ELENA_RIVA')
        e=next(e for e in s['politics']['history'] if e['minister_id']=='ALBA_SUPPLY')
        self.assertEqual(e['officeholder_id'],'PAOLO_LAGO');self.assertEqual(validate_state(s),[])

    def test_appointments_do_not_bypass_political_cancellation_or_refund(self):
        s=step_days(self.create(),8);before=copy.deepcopy(s)
        s=appoint_minister(s,'ALBA_SUPPLY','LUCIA_FERRI')
        self.assertEqual(s['public_controls'],before['public_controls'])
        self.assertEqual(step_days(s)['ministries']['ALBA_FOOD']['last_spent'],0)
        s=cancel_minister_decision(s,6)
        self.assertEqual(s['politics']['countries']['ALBA']['capital'],90)
        self.assertEqual(s['treasury'],before['treasury'])
        self.assertEqual(step_days(s)['ministries']['ALBA_FOOD']['last_spent'],35)

    def test_preview_pure_exact_next_day_and_no_reroll(self):
        s=step_days(self.create(),7);before=copy.deepcopy(s)
        result=preview_appointment(s,'ALBA_SUPPLY','LUCIA_FERRI')
        self.assertEqual(result['capital_cost'],0);self.assertEqual(s,before)
        after=appoint_minister(s,'ALBA_SUPPLY','LUCIA_FERRI')
        self.assertEqual(result['preview'],preview_day(after))
        self.assertEqual(result['controls'],s['public_controls'])
        self.assertEqual(next(e for e in result['preview']['ministerial_decisions'] if e['minister_id']=='ALBA_SUPPLY')['officeholder_id'],'LUCIA_FERRI')

    def test_checkpoint_realtime_and_long_resume(self):
        s=appoint_minister(step_days(self.create(),7),'ALBA_SUPPLY','LUCIA_FERRI')
        restored=decode_save(json.loads(encode_save(s)));self.assertEqual(restored,s)
        midway=decode_save(json.loads(encode_save(step_days(s,1820))))
        self.assertEqual(step_days(midway,1823),step_days(s,3643))
        live=advance_elapsed(set_paused(s,False),4500)
        self.assertEqual(live['politics'],step_days(s)['politics'])

    def test_compaction_keeps_latest_holder_for_each_changed_portfolio(self):
        s=self.create()
        with patch('engine.cabinet.HISTORY_LIMIT',3):
            for mid in ('ALBA_SUPPLY','ALBA_RELIEF','ALBA_LOGISTICS'):
                s=appoint_minister(s,mid,'LUCIA_FERRI')
            for i in range(8):s=appoint_minister(s,'ALBA_SUPPLY','PAOLO_LAGO' if i%2==0 else 'LUCIA_FERRI')
        self.assertEqual(len(s['cabinet']['history']),3)
        self.assertEqual(len({e['portfolio_id'] for e in s['cabinet']['history']}),3)
        self.assertEqual(s['cabinet']['next_id'],12)
        self.assertEqual(validate_state(step_days(s,8)),[])

    def test_legacy_scenarios_have_no_roster_and_keep_decisions(self):
        s=create_state(load_json(ROOT/'data/scenarios/diagnostic-ministerial-decisions.json'),'ALBA')
        self.assertEqual(s['cabinet'],{'holders':{},'next_id':1,'history':[]})
        self.assertTrue(all(e['officeholder_id'] is None for e in step_days(s)['politics']['history']))
        with self.assertRaises(ValueError):appoint_minister(s,'ALBA_SUPPLY','LUCIA_FERRI')

    def test_invalid_scenario_roster_and_initial_composition(self):
        for change in ('missing','foreign','candidate_country','unknown','empty_id'):
            bad=copy.deepcopy(self.scenario)
            if change=='missing':del bad['cabinet']['initial_holders']['ALBA_SUPPLY']
            elif change=='foreign':bad['cabinet']['initial_holders']['ALBA_SUPPLY']='IRIS_NEVE'
            elif change=='candidate_country':bad['cabinet']['candidates']['ELENA_RIVA']['country_id']='BAD'
            elif change=='unknown':bad['cabinet']['initial_holders']['ALBA_SUPPLY']='BAD'
            else:bad['cabinet']['candidates']['']=bad['cabinet']['candidates']['ELENA_RIVA']
            self.assertTrue(validate_scenario(bad),change)

    def test_tampered_state_counter_timeline_holder_author_and_foreign_appointments(self):
        s=appoint_minister(step_days(self.create()),'ALBA_SUPPLY','LUCIA_FERRI')
        for key,value in [('next_id',2.0),('next_id',99)]:
            bad=copy.deepcopy(s);bad['cabinet'][key]=value;self.assertTrue(validate_state(bad))
        for key,value in [('day',2),('day',0.0),('before','BAD'),('after','ELENA_RIVA'),('portfolio_id','BAD')]:
            bad=copy.deepcopy(s);bad['cabinet']['history'][0][key]=value;self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(s);bad['cabinet']['holders']['ALBA_SUPPLY']='PAOLO_LAGO';self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(s);bad['politics']['history'][2]['officeholder_id']='LUCIA_FERRI';self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(s);bad['politics']['history'][2]['officeholder_id']='IRIS_NEVE';self.assertTrue(validate_state(bad))
        foreign=step_days(self.create('BRUMA'));foreign['cabinet']=copy.deepcopy(s['cabinet']);self.assertTrue(validate_state(foreign))

    def test_new_holder_does_not_get_economic_or_political_bonus(self):
        a=step_days(self.create(),45)
        b=step_days(appoint_minister(self.create(),'ALBA_SUPPLY','LUCIA_FERRI'),45)
        for key in ('treasury','actors','ministries','public_controls','public_freight','rng'):self.assertEqual(a[key],b[key])
        self.assertEqual(a['politics']['countries'],b['politics']['countries'])
