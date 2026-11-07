import copy
import json
import unittest
from unittest.mock import patch
from engine.core import create_state,step_days,validate_state,set_paused,advance_elapsed
from engine.cabinet import appoint_minister,preview_appointment
from engine.politics import cancel_minister_decision
from engine.programs import rules_for,forecast_summary
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json,validate_scenario


class CandidateProgramTests(unittest.TestCase):
    def setUp(self):self.scenario=load_json(ROOT/'data/scenarios/diagnostic-candidate-programs.json')
    def create(self,country='ALBA'):return create_state(self.scenario,country,42)

    def test_default_holders_keep_previous_economy_and_explicit_distinct_programs(self):
        s=step_days(self.create(),45)
        old=step_days(create_state(load_json(ROOT/'data/scenarios/diagnostic-cabinet-appointments.json'),'ALBA',42),45)
        for key in ('actors','treasury','ministries','public_controls','politics','rng'):self.assertEqual(s[key],old[key])
        self.assertEqual(rules_for(self.scenario,'ALBA_SUPPLY','LUCIA_FERRI')['low_stock'],1000000)
        self.assertEqual(rules_for(self.scenario,'ALBA_SUPPLY','PAOLO_LAGO')['urgent']['daily_budget'],35)

    def test_comparison_pure_same_horizon_real_tradeoff_and_actual_execution(self):
        state=step_days(self.create(),7);before=copy.deepcopy(state)
        result=preview_appointment(state,'ALBA_SUPPLY','LUCIA_FERRI');c=result['comparison']
        self.assertEqual(state,before);self.assertEqual(result['capital_cost'],0)
        self.assertEqual((c['through_day'],c['days']),(8,1))
        self.assertEqual(c['baseline']['ministries']['ALBA_FOOD']['spent'],0)
        self.assertEqual(c['proposed']['ministries']['ALBA_FOOD']['spent'],35)
        self.assertEqual(c['baseline']['ministries']['ALBA_FOOD']['stocks']['FLOUR'],500000)
        self.assertEqual(c['proposed']['ministries']['ALBA_FOOD']['stocks']['FLOUR'],600000)
        self.assertLess(c['proposed']['treasury']['ALBA']['cash'],c['baseline']['treasury']['ALBA']['cash'])
        proposed=appoint_minister(state,'ALBA_SUPPLY','LUCIA_FERRI')
        self.assertEqual(c['proposed'],forecast_summary(state,step_days(proposed)))
        self.assertEqual(c['baseline'],forecast_summary(state,step_days(state)))
        self.assertEqual(c['follow_up']['proposed'],forecast_summary(state,step_days(proposed,8)))
        result['comparison']['proposed_program']['normal']['priority']=5
        self.assertEqual(state,before)

    def test_nomination_free_no_immediate_change_or_schedule_reset(self):
        state=step_days(self.create());before=copy.deepcopy(state)
        proposed=appoint_minister(state,'ALBA_SUPPLY','LUCIA_FERRI')
        self.assertEqual(proposed['public_controls'],state['public_controls'])
        self.assertEqual(proposed['politics'],state['politics']);self.assertEqual(proposed['treasury'],state['treasury'])
        proposed=step_days(proposed,6);self.assertEqual(proposed['politics']['reviews']['ALBA_SUPPLY'],1)
        self.assertEqual(state,before)
        proposed=step_days(proposed);self.assertEqual(proposed['politics']['reviews']['ALBA_SUPPLY'],8)
        self.assertEqual(proposed['ministries']['ALBA_FOOD']['last_spent'],35)

    def test_unchanged_policy_not_duplicated_despite_different_programme_threshold(self):
        state=appoint_minister(step_days(self.create(),7),'ALBA_SUPPLY','LUCIA_FERRI');state=step_days(state)
        events=[e for e in state['politics']['history'] if e['minister_id']=='ALBA_SUPPLY']
        self.assertEqual(len(events),1);self.assertEqual(events[0]['officeholder_id'],'ELENA_RIVA')
        self.assertEqual(state['public_controls']['procurement']['ALBA_FOOD']['daily_budget'],50)
        self.assertEqual(validate_state(state),[])

    def test_old_decision_uses_author_programme_not_current_holder(self):
        state=appoint_minister(self.create(),'ALBA_SUPPLY','PAOLO_LAGO');state=step_days(state)
        event=next(e for e in state['politics']['history'] if e['minister_id']=='ALBA_SUPPLY')
        self.assertEqual(event['after']['daily_budget'],35)
        state=appoint_minister(state,'ALBA_SUPPLY','LUCIA_FERRI');self.assertEqual(validate_state(state),[])
        bad=copy.deepcopy(state)
        next(e for e in bad['politics']['history'] if e['minister_id']=='ALBA_SUPPLY')['after']['daily_budget']=50
        bad['public_controls']['procurement']['ALBA_FOOD']['daily_budget']=50
        self.assertTrue(validate_state(bad))

    def test_cancel_restores_previous_candidate_policy_with_cost_and_future_review(self):
        state=appoint_minister(step_days(self.create(),8),'ALBA_SUPPLY','LUCIA_FERRI');state=step_days(state,7)
        e=next(e for e in reversed(state['politics']['history']) if e['minister_id']=='ALBA_SUPPLY')
        self.assertEqual(e['officeholder_id'],'LUCIA_FERRI');self.assertEqual(e['after']['daily_budget'],50)
        state=appoint_minister(state,'ALBA_SUPPLY','PAOLO_LAGO');state=step_days(state,7)
        e=next(e for e in reversed(state['politics']['history']) if e['minister_id']=='ALBA_SUPPLY')
        self.assertEqual(e['officeholder_id'],'PAOLO_LAGO')
        after=cancel_minister_decision(state,e['id'])
        self.assertEqual(after['public_controls']['procurement']['ALBA_FOOD']['daily_budget'],50)
        self.assertEqual(after['politics']['countries']['ALBA']['capital'],90)
        self.assertEqual(after['treasury'],state['treasury']);self.assertEqual(validate_state(after),[])
        self.assertEqual(validate_state(step_days(after,7)),[])

    def test_frugal_programme_cuts_new_freight_not_in_transit_cargo(self):
        stopped=step_days(appoint_minister(self.create(),'ALBA_LOGISTICS','PAOLO_LAGO'),5)
        self.assertEqual(stopped['public_freight']['orders'],[])
        state=step_days(self.create(),2);self.assertTrue(state['public_freight']['orders'])
        state=appoint_minister(state,'ALBA_LOGISTICS','PAOLO_LAGO');state=step_days(state,6)
        self.assertTrue(all(o['status']=='delivered' for o in state['public_freight']['orders']))
        self.assertFalse(state['public_controls']['freight']['ALBA_FLOUR_SOUTH']['enabled'])

    def test_frugal_assistance_has_real_service_tradeoff_not_hidden_savings_bonus(self):
        baseline=step_days(self.create(),35)
        reduced=step_days(appoint_minister(self.create(),'ALBA_RELIEF','PAOLO_LAGO'),35)
        self.assertGreater(baseline['actors']['ALBA_HOUSEHOLDS']['public_aid']['FLOUR'],reduced['actors']['ALBA_HOUSEHOLDS']['public_aid']['FLOUR'])
        self.assertLess(baseline['actors']['ALBA_HOUSEHOLDS']['unmet']['FLOUR'],reduced['actors']['ALBA_HOUSEHOLDS']['unmet']['FLOUR'])
        self.assertEqual(validate_state(reduced),[])

    def test_threshold_cannot_raise_immutable_stock_target_or_create_resources(self):
        self.scenario['cabinet']['candidates']['LUCIA_FERRI']['programs']['ALBA_SUPPLY']['low_stock']=100000000
        state=step_days(appoint_minister(self.create(),'ALBA_SUPPLY','LUCIA_FERRI'),30)
        self.assertLessEqual(state['ministries']['ALBA_FOOD']['stocks']['FLOUR'],1000000)
        self.assertEqual(validate_state(state),[])

    def test_profiles_coverage_refs_types_and_original_caps(self):
        for field,value in [('low_stock',1.0),('low_stock',True),('low_stock',-1)]:
            bad=copy.deepcopy(self.scenario);bad['cabinet']['candidates']['LUCIA_FERRI']['programs']['ALBA_SUPPLY'][field]=value
            self.assertTrue(validate_scenario(bad))
        for field,value in [('daily_budget',51),('daily_budget',35.0),('daily_budget',True),('priority',6),('enabled',1)]:
            bad=copy.deepcopy(self.scenario);bad['cabinet']['candidates']['LUCIA_FERRI']['programs']['ALBA_SUPPLY']['urgent'][field]=value
            self.assertTrue(validate_scenario(bad))
        for mode in ('missing','extra','foreign'):
            bad=copy.deepcopy(self.scenario)
            if mode=='missing':del bad['cabinet']['candidates']['LUCIA_FERRI']['programs']['ALBA_SUPPLY']
            elif mode=='extra':bad['cabinet']['candidates']['LUCIA_FERRI']['programs']['UNKNOWN']=copy.deepcopy(bad['cabinet']['candidates']['LUCIA_FERRI']['programs']['ALBA_SUPPLY'])
            else:bad['cabinet']['candidates']['IRIS_NEVE']['programs']['ALBA_SUPPLY']=copy.deepcopy(bad['cabinet']['candidates']['LUCIA_FERRI']['programs']['ALBA_SUPPLY'])
            self.assertTrue(validate_scenario(bad))

    def test_foreign_ministers_use_same_programme_and_economic_rules(self):
        self.scenario['cabinet']['initial_holders']['ALBA_SUPPLY']='LUCIA_FERRI'
        a=step_days(self.create(),45);b=step_days(self.create('BRUMA'),45)
        for key in ('actors','treasury','ministries','public_controls','politics','rng'):self.assertEqual(a[key],b[key])
        with self.assertRaises(ValueError):appoint_minister(b,'ALBA_SUPPLY','PAOLO_LAGO')

    def test_horizon_includes_next_review_and_is_bounded_not_rescheduled_by_candidate(self):
        for days,through,span in [(0,1,1),(1,8,7),(7,8,1),(8,15,7)]:
            result=preview_appointment(step_days(self.create(),days),'ALBA_SUPPLY','LUCIA_FERRI')['comparison']
            self.assertEqual((result['through_day'],result['days']),(through,span))
        self.scenario['ministerial_governance']['ministers']['ALBA_SUPPLY']['review_interval_days']=365
        result=preview_appointment(step_days(self.create()),'ALBA_SUPPLY','LUCIA_FERRI')['comparison']
        self.assertEqual((result['through_day'],result['days']),(366,365))
        self.assertEqual((result['follow_up']['through_day'],result['follow_up']['days']),(731,730))

    def test_checkpoint_realtime_long_resume_after_real_programme_change(self):
        state=appoint_minister(step_days(self.create(),7),'ALBA_SUPPLY','LUCIA_FERRI')
        state=step_days(state,1);restored=decode_save(json.loads(encode_save(state)));self.assertEqual(state,restored)
        halfway=decode_save(json.loads(encode_save(step_days(state,1821))))
        self.assertEqual(step_days(halfway,1821),step_days(restored,3642))
        live=advance_elapsed(set_paused(state,False),4500)
        self.assertEqual(live['politics'],step_days(state)['politics'])

    def test_compacted_appointments_preserve_immutable_author_programmes(self):
        state=self.create()
        with patch('engine.cabinet.HISTORY_LIMIT',3):
            for mid in ('ALBA_SUPPLY','ALBA_RELIEF','ALBA_LOGISTICS'):state=appoint_minister(state,mid,'LUCIA_FERRI')
            state=step_days(state)
            for cid in ('PAOLO_LAGO','ELENA_RIVA','LUCIA_FERRI','PAOLO_LAGO'):
                state=appoint_minister(state,'ALBA_SUPPLY',cid);state=step_days(state,7)
        self.assertEqual(validate_state(state),[])
        self.assertGreater(state['cabinet']['next_id'],len(state['cabinet']['history'])+1)
        self.assertTrue(any(e['officeholder_id']=='LUCIA_FERRI' for e in state['politics']['history']))

    def test_old_scenario_retains_shared_profiles_and_no_programme_comparison(self):
        old=load_json(ROOT/'data/scenarios/diagnostic-cabinet-appointments.json');state=create_state(old,'ALBA')
        self.assertIsNone(preview_appointment(state,'ALBA_SUPPLY','LUCIA_FERRI')['comparison'])
        self.assertEqual(rules_for(old,'ALBA_SUPPLY','LUCIA_FERRI')['normal'],old['ministerial_governance']['ministers']['ALBA_SUPPLY']['normal'])
        old['cabinet']['candidates']['LUCIA_FERRI']['programs']={};self.assertTrue(validate_scenario(old))

    def test_tampered_state_programme_snapshot_rejected_without_migration(self):
        state=step_days(appoint_minister(self.create(),'ALBA_SUPPLY','PAOLO_LAGO'))
        bad=copy.deepcopy(state);bad['politics']['history'][-1]['observed_stock']=500000
        self.assertTrue(validate_state(bad))
        bad=copy.deepcopy(state);bad['schema_version']=20;bad['engine_version']='cabinet-appointments-1'
        self.assertTrue(validate_state(bad))
