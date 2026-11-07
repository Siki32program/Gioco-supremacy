import copy
import json
import unittest
from unittest.mock import patch
from engine.core import create_state,step_days,validate_state,advance_elapsed,set_paused
from engine.premier import appoint_prime_minister,dismiss_prime_minister,replace_prime_minister,preview_premier_change,government_report
from engine.politics import cancel_minister_decision
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json


class PremierCycleTests(unittest.TestCase):
    def setUp(self):self.scenario=load_json(ROOT/'data/scenarios/diagnostic-prime-minister.json')
    def create(self,country='ALBA'):return create_state(self.scenario,country,42)
    def office(self):return appoint_prime_minister(self.create(),'LUCIA_FERRI')

    def test_free_dismissal_changes_only_office_and_allows_new_nomination(self):
        state=step_days(self.office(),8);before=copy.deepcopy(state)
        after=dismiss_prime_minister(state);self.assertEqual(state,before)
        for key in state:
            if key!='prime_minister':self.assertEqual(state[key],after[key])
        self.assertIsNone(after['prime_minister']['holders']['ALBA'])
        self.assertNotIn('ALBA',after['prime_minister']['appointments'])
        after=appoint_prime_minister(after,'LUCIA_FERRI')
        self.assertEqual([e['action'] for e in after['prime_minister']['history']],['appoint','dismiss','appoint'])
        self.assertEqual(after['politics']['countries']['ALBA']['capital'],100)

    def test_atomic_replacement_preserves_all_other_fields_without_vacancy_event(self):
        state=self.office();before=copy.deepcopy(state);after=replace_prime_minister(state,'ELENA_RIVA')
        for key in state:
            if key!='prime_minister':self.assertEqual(state[key],after[key])
        self.assertEqual(state,before)
        e=after['prime_minister']['history'][-1]
        self.assertEqual((e['action'],e['before'],e['after']),('replace','LUCIA_FERRI','ELENA_RIVA'))
        self.assertEqual(after['cabinet']['holders']['ALBA_SUPPLY'],'ELENA_RIVA')
        self.assertEqual(validate_state(after),[])

    def test_actions_are_free_even_at_zero_political_capital(self):
        self.scenario['ministerial_governance']['countries']['ALBA']['initial_capital']=0
        state=replace_prime_minister(self.office(),'ELENA_RIVA');state=dismiss_prime_minister(state)
        state=appoint_prime_minister(state,'PAOLO_LAGO')
        self.assertEqual(state['politics']['countries']['ALBA']['capital'],0)

    def test_vacancy_does_not_stop_ministers_or_economic_time(self):
        vacant=dismiss_prime_minister(self.office())
        a=step_days(vacant,45);b=step_days(self.office(),45)
        for key in ('actors','treasury','politics','public_controls','ministries','public_freight','cabinet','clock','rng'):self.assertEqual(a[key],b[key])

    def test_initial_reference_holder_of_selected_country_can_be_removed(self):
        state=dismiss_prime_minister(self.create('BRUMA'))
        self.assertIsNone(state['prime_minister']['holders']['BRUMA'])
        self.assertIsNone(state['prime_minister']['holders']['ALBA'])
        state=appoint_prime_minister(state,'IRIS_NEVE');self.assertEqual(validate_state(state),[])

    def test_invalid_actions_duplicate_dismissal_same_person_foreign_candidate_atomic(self):
        state=self.office();before=copy.deepcopy(state)
        for candidate in ('LUCIA_FERRI','IRIS_NEVE','BAD',True,None,[]):
            with self.assertRaises(ValueError):replace_prime_minister(state,candidate)
            self.assertEqual(state,before)
        vacant=dismiss_prime_minister(state);before=copy.deepcopy(vacant)
        with self.assertRaises(ValueError):dismiss_prime_minister(vacant)
        with self.assertRaises(ValueError):replace_prime_minister(vacant,'ELENA_RIVA')
        self.assertEqual(vacant,before)

    def test_preview_pure_and_report_proposed_vacancy_or_new_holder(self):
        state=step_days(self.office(),7);before=copy.deepcopy(state)
        for action,candidate in [('dismiss',None),('replace','ELENA_RIVA')]:
            p=preview_premier_change(state,action,candidate)
            self.assertEqual(p['capital_cost'],0)
            self.assertEqual(p['government']['countries']['ALBA']['holder'],candidate)
            self.assertEqual(state,before)
        self.assertNotEqual(preview_premier_change(state,'dismiss')['basis'],preview_premier_change(state,'replace','ELENA_RIVA')['basis'])

    def test_dismissal_does_not_bypass_cost_of_economic_cancellation(self):
        state=dismiss_prime_minister(step_days(self.office(),8))
        state=cancel_minister_decision(state,6)
        self.assertEqual(state['politics']['countries']['ALBA']['capital'],90)
        self.assertIsNone(state['prime_minister']['holders']['ALBA'])

    def test_compaction_preserves_latest_event_id_and_final_holder(self):
        state=self.office()
        with patch('engine.premier.HISTORY_LIMIT',3):
            for i in range(8):state=replace_prime_minister(state,'ELENA_RIVA' if i%2==0 else 'LUCIA_FERRI')
        self.assertEqual(len(state['prime_minister']['history']),3)
        self.assertEqual(state['prime_minister']['next_id'],10)
        self.assertEqual(state['prime_minister']['holders']['ALBA'],'LUCIA_FERRI')
        self.assertEqual(validate_state(state),[])
        state=dismiss_prime_minister(state);self.assertEqual(validate_state(state),[])
        self.assertEqual(government_report(state)['countries']['ALBA']['history'][-1]['action'],'dismiss')

    def test_checkpoint_long_resume_and_realtime_after_dismissal(self):
        state=dismiss_prime_minister(step_days(replace_prime_minister(self.office(),'ELENA_RIVA'),7))
        state=appoint_prime_minister(state,'PAOLO_LAGO')
        state=decode_save(json.loads(encode_save(state)))
        halfway=decode_save(json.loads(encode_save(step_days(state,1821))))
        self.assertEqual(step_days(halfway,1822),step_days(state,3643))
        live=advance_elapsed(set_paused(state,False),4500)
        self.assertEqual(live['prime_minister'],state['prime_minister'])

    def test_tampered_chain_types_calendar_transition_holder_and_foreign_event_rejected(self):
        state=replace_prime_minister(self.office(),'ELENA_RIVA')
        for key,value in [('before',None),('after','LUCIA_FERRI'),('action','dismiss'),('day',1),('day',0.0),('country_id','BRUMA'),('id',2.0)]:
            bad=copy.deepcopy(state);bad['prime_minister']['history'][-1][key]=value;self.assertTrue(validate_state(bad),(key,value))
        bad=copy.deepcopy(state);bad['prime_minister']['next_id']=99;self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(state);bad['prime_minister']['appointments']['ALBA']['day']=0.0;self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(state);bad['schema_version']=22;bad['engine_version']='prime-minister-1';self.assertTrue(validate_state(bad))
