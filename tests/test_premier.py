import copy
import json
import unittest
from engine.core import create_state,step_days,validate_state,set_paused,advance_elapsed
from engine.premier import appoint_prime_minister,preview_prime_minister,government_report
from engine.cabinet import appoint_minister
from engine.politics import cancel_minister_decision
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json,validate_scenario


class PrimeMinisterTests(unittest.TestCase):
    def setUp(self):self.scenario=load_json(ROOT/'data/scenarios/diagnostic-prime-minister.json')
    def create(self,country='ALBA'):return create_state(self.scenario,country,42)

    def test_explicit_initial_seats_no_forced_changes_to_other_governments_or_economy(self):
        state=self.create();self.assertIsNone(state['prime_minister']['holders']['ALBA'])
        self.assertEqual(state['prime_minister']['holders']['BRUMA'],'IRIS_NEVE')
        old=create_state(load_json(ROOT/'data/scenarios/diagnostic-candidate-programs.json'),'ALBA',42)
        for key in ('actors','treasury','cabinet','politics','public_controls','clock','rng'):self.assertEqual(old[key],state[key])
        self.assertEqual(old['control']['countries'],state['control']['countries'])

    def test_free_pure_appointment_changes_only_first_office_no_vote_or_reset(self):
        state=step_days(self.create(),7);before=copy.deepcopy(state)
        after=appoint_prime_minister(state,'LUCIA_FERRI');self.assertEqual(state,before)
        for key in state:
            if key!='prime_minister':self.assertEqual(after[key],state[key])
        self.assertEqual(after['prime_minister']['appointments']['ALBA'],{'candidate_id':'LUCIA_FERRI','day':7})
        self.assertEqual(after['prime_minister']['holders']['BRUMA'],'IRIS_NEVE');self.assertEqual(validate_state(after),[])

    def test_zero_capital_and_existing_minister_can_be_nominated(self):
        self.scenario['ministerial_governance']['countries']['ALBA']['initial_capital']=0
        state=appoint_prime_minister(self.create(),'ELENA_RIVA')
        self.assertEqual(state['prime_minister']['holders']['ALBA'],state['cabinet']['holders']['ALBA_SUPPLY'])
        self.assertEqual(state['politics']['countries']['ALBA']['capital'],0)

    def test_duplicate_direct_appointment_and_invalid_or_foreign_identity_atomic(self):
        state=self.create();before=copy.deepcopy(state)
        for candidate in (None,True,1,1.0,[],'UNKNOWN','IRIS_NEVE'):
            with self.assertRaises(ValueError):appoint_prime_minister(state,candidate)
            self.assertEqual(state,before)
        appointed=appoint_prime_minister(state,'ELENA_RIVA');before=copy.deepcopy(appointed)
        for candidate in ('ELENA_RIVA','LUCIA_FERRI'):
            with self.assertRaises(ValueError):appoint_prime_minister(appointed,candidate)
            self.assertEqual(appointed,before)

    def test_foreign_seat_remains_reference_initial_holder(self):
        self.scenario['premiership']['BRUMA']['initial_holder']=None
        state=self.create('BRUMA')
        with self.assertRaises(ValueError):appoint_prime_minister(state,'LUCIA_FERRI')
        state=appoint_prime_minister(state,'IRIS_NEVE')
        self.assertEqual(state['prime_minister']['holders']['BRUMA'],'IRIS_NEVE')
        self.assertIsNone(state['prime_minister']['holders']['ALBA'])

    def test_preview_no_commit_no_aliases_in_proposed_report(self):
        state=self.create();before=copy.deepcopy(state);p=preview_prime_minister(state,'LUCIA_FERRI')
        self.assertEqual(p['capital_cost'],0);self.assertEqual(state,before)
        self.assertEqual(p['government']['countries']['ALBA']['holder'],'LUCIA_FERRI')
        p['government']['countries']['ALBA']['portfolios']['ALBA_SUPPLY']['controls']['daily_budget']=0
        self.assertEqual(state,before)

    def test_government_overview_is_pure_and_matches_actual_ministers_programmes_and_decisions(self):
        state=appoint_minister(step_days(self.create(),7),'ALBA_SUPPLY','LUCIA_FERRI');state=step_days(state)
        state=appoint_prime_minister(state,'PAOLO_LAGO');before=copy.deepcopy(state)
        r=government_report(state);self.assertEqual(state,before)
        alba=r['countries']['ALBA'];self.assertEqual(alba['holder'],'PAOLO_LAGO')
        self.assertEqual(alba['portfolios']['ALBA_SUPPLY']['holder'],'LUCIA_FERRI')
        self.assertEqual(alba['portfolios']['ALBA_SUPPLY']['program']['low_stock'],1000000)
        self.assertEqual(alba['portfolios']['ALBA_SUPPLY']['next_review_day'],15)
        self.assertEqual(alba['treasury'],state['treasury']['ALBA'])
        self.assertEqual(alba['political_account'],state['politics']['countries']['ALBA'])
        r['countries']['ALBA']['treasury']['cash']=999;self.assertEqual(state,before)

    def test_nominee_programme_is_not_automatically_applied_to_portfolios_or_given_bonus(self):
        a=step_days(self.create(),45);b=step_days(appoint_prime_minister(self.create(),'LUCIA_FERRI'),45)
        for key in ('actors','treasury','cabinet','politics','public_controls','clock','rng','ministries','public_freight'):self.assertEqual(a[key],b[key])

    def test_political_cancellation_and_ministerial_appointments_stay_separate(self):
        state=appoint_prime_minister(step_days(self.create(),8),'LUCIA_FERRI')
        state=appoint_minister(state,'ALBA_SUPPLY','PAOLO_LAGO')
        before=copy.deepcopy(state['prime_minister']);state=cancel_minister_decision(state,6)
        self.assertEqual(state['prime_minister'],before)
        self.assertEqual(state['politics']['countries']['ALBA']['capital'],90)
        self.assertEqual(validate_state(state),[])

    def test_checkpoint_long_resume_realtime_and_unchanged_clock(self):
        state=appoint_prime_minister(step_days(self.create(),7),'LUCIA_FERRI')
        restored=decode_save(json.loads(encode_save(state)));self.assertEqual(restored,state)
        halfway=decode_save(json.loads(encode_save(step_days(state,1821))))
        self.assertEqual(step_days(halfway,1822),step_days(restored,3643))
        live=advance_elapsed(set_paused(state,False),4500)
        self.assertEqual(live['prime_minister'],state['prime_minister'])
        self.assertEqual(live['politics'],step_days(state)['politics'])

    def test_legacy_scenarios_have_no_invented_office_and_report_is_empty(self):
        state=create_state(load_json(ROOT/'data/scenarios/diagnostic-candidate-programs.json'),'ALBA')
        self.assertEqual(state['prime_minister'],{'holders':{},'appointments':{},'next_id':1,'history':[]})
        self.assertEqual(government_report(state)['countries'],{})
        with self.assertRaises(ValueError):appoint_prime_minister(state,'LUCIA_FERRI')

    def test_invalid_scenario_country_and_initial_holder(self):
        for cid,holder in [('UNKNOWN',None),('ALBA','IRIS_NEVE'),('ALBA','UNKNOWN'),('ALBA',False)]:
            bad=copy.deepcopy(self.scenario);bad['premiership'][cid]={'title':'Capo del governo','initial_holder':holder}
            self.assertTrue(validate_scenario(bad))

    def test_corrupted_saved_appointment_type_date_holder_and_foreign_mutation(self):
        state=appoint_prime_minister(self.create(),'LUCIA_FERRI')
        for key,value in [('day',1),('day',0.0),('candidate_id','PAOLO_LAGO')]:
            bad=copy.deepcopy(state);bad['prime_minister']['appointments']['ALBA'][key]=value;self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(state);del bad['prime_minister']['appointments']['ALBA'];self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(state);bad['prime_minister']['holders']['BRUMA']=None;self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(state);bad['prime_minister']['appointments']['BRUMA']={'candidate_id':'IRIS_NEVE','day':0};self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(state);bad['schema_version']=21;bad['engine_version']='candidate-programs-1';self.assertTrue(validate_state(bad))
