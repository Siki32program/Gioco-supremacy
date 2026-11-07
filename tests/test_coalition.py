import copy
import json
import unittest
from unittest.mock import patch
from engine.core import create_state,step_days,validate_state,set_paused,advance_elapsed
from engine.coalition import propose_coalition,preview_coalition,coalition_report
from engine.premier import appoint_prime_minister,replace_prime_minister,dismiss_prime_minister
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json,validate_scenario

PARTIES=['PATTO_CIVICO','LEGA_SOCIALE','UNIONE_TERRITORIALE']
TERMS={'SOCIAL_SUPPORT':'TARGETED','LOGISTICS':'CONNECTED'}

class CoalitionTests(unittest.TestCase):
    def setUp(self):self.scenario=load_json(ROOT/'data/scenarios/diagnostic-coalition.json')
    def create(self):return create_state(self.scenario,'ALBA',42)
    def ready(self):return appoint_prime_minister(self.create(),'LUCIA_FERRI')
    def propose(self,state=None,parties=None,terms=None):return propose_coalition(state or self.ready(),PARTIES if parties is None else parties,TERMS if terms is None else terms)

    def test_acceptance_reasons_are_explicit_deterministic_and_no_economic_changes(self):
        state=self.ready();before=copy.deepcopy(state);after=self.propose(state)
        self.assertEqual(state,before)
        for key in state:
            if key!='coalition':self.assertEqual(state[key],after[key])
        r=coalition_report(after)['countries']['ALBA'];self.assertEqual(r['current_support_seats'],65)
        decisions=r['proposal']['decisions'];self.assertTrue(decisions['PATTO_CIVICO']['accepted']);self.assertTrue(decisions['UNIONE_TERRITORIALE']['accepted'])
        self.assertEqual(decisions['LEGA_SOCIALE']['unmet'],[{'topic':'SOCIAL_SUPPORT','proposed':'TARGETED','allowed':['EXTENDED']}])
        self.assertEqual(after,self.propose(state));self.assertEqual(validate_state(after),[])

    def test_alternative_programme_accepts_different_parties_no_personal_bonus(self):
        state=self.propose(terms={'SOCIAL_SUPPORT':'EXTENDED','LOGISTICS':'CONNECTED'})
        r=coalition_report(state)['countries']['ALBA'];self.assertEqual(r['current_support_seats'],55)
        self.assertFalse(r['proposal']['decisions']['PATTO_CIVICO']['accepted'])
        self.assertTrue(r['proposal']['decisions']['LEGA_SOCIALE']['accepted'])

    def test_minority_pact_is_allowed_and_no_confidence_required(self):
        state=self.propose(parties=['PATTO_CIVICO']);r=coalition_report(state)['countries']['ALBA']
        self.assertEqual(r['current_support_seats'],45);self.assertFalse(r['agreement']['over_half'])
        self.assertEqual(state['prime_minister']['holders']['ALBA'],'LUCIA_FERRI')

    def test_total_rejection_records_attempt_without_destroying_previous_agreement(self):
        first=self.propose();agreement=copy.deepcopy(first['coalition']['agreements'])
        after=self.propose(first,['LEGA_SOCIALE']);self.assertEqual(after['coalition']['agreements'],agreement)
        r=coalition_report(after)['countries']['ALBA'];self.assertEqual(r['proposal']['accepted_seats'],0);self.assertEqual(r['current_support_seats'],65)
        rejected=self.propose(self.ready(),['LEGA_SOCIALE']);self.assertEqual(rejected['coalition']['agreements'],{})

    def test_new_accepted_agreement_explicitly_replaces_old_and_uninvited_not_counted(self):
        state=self.propose(self.propose(),['PATTO_CIVICO'])
        self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],45)
        self.assertEqual(state['coalition']['agreements']['ALBA']['parties'],['PATTO_CIVICO'])

    def test_preview_report_pure_copies_and_fingerprint_binds_terms_and_invites(self):
        state=self.ready();before=copy.deepcopy(state);p=preview_coalition(state,PARTIES,TERMS)
        self.assertEqual(state,before);self.assertEqual(p['capital_cost'],0)
        self.assertEqual(p['basis'],preview_coalition(state,list(reversed(PARTIES)),TERMS)['basis'])
        self.assertNotEqual(p['basis'],preview_coalition(state,['PATTO_CIVICO'],TERMS)['basis'])
        self.assertNotEqual(p['basis'],preview_coalition(state,PARTIES,{**TERMS,'LOGISTICS':'LOCAL'})['basis'])
        p['coalition']['countries']['ALBA']['agreement']['record']['terms'].clear();self.assertEqual(state,before)

    def test_replacement_revocation_and_renomination_do_not_transfer_support(self):
        original=self.propose();record=copy.deepcopy(original['coalition'])
        state=replace_prime_minister(original,'ELENA_RIVA');self.assertEqual(state['coalition'],record)
        self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],0)
        state=dismiss_prime_minister(state);state=appoint_prime_minister(state,'LUCIA_FERRI')
        self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],0)
        state=self.propose(state);self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],65)

    def test_zero_capital_no_policies_applied_and_no_need_for_party_affiliation(self):
        self.scenario['ministerial_governance']['countries']['ALBA']['initial_capital']=0
        state=self.propose();self.assertEqual(state['politics']['countries']['ALBA']['capital'],0)
        self.assertEqual(state['public_controls'],self.ready()['public_controls'])
        self.assertEqual(state['cabinet'],self.ready()['cabinet'])

    def test_vacancy_bad_parties_terms_types_foreign_or_unsupported_rejected_atomically(self):
        with self.assertRaises(ValueError):self.propose(self.create())
        state=self.ready();before=copy.deepcopy(state)
        for parties,terms in [([],TERMS),(['FOREIGN'],TERMS),([PARTIES[0],PARTIES[0]],TERMS),([[]],TERMS),(PARTIES,{}),(PARTIES,{**TERMS,'BAD':'X'}),(PARTIES,{**TERMS,'LOGISTICS':True}),(True,TERMS),(PARTIES,[]),(PARTIES,{**TERMS,'LOGISTICS':'BAD'})]:
            with self.assertRaises(ValueError):propose_coalition(state,parties,terms)
            self.assertEqual(state,before)
        old=create_state(load_json(ROOT/'data/scenarios/diagnostic-parliament.json'),'ALBA',42)
        with self.assertRaises(ValueError):self.propose(old)
        self.assertEqual(coalition_report(old)['countries'],{})

    def test_initial_reference_premier_can_receive_support_without_fake_appointment(self):
        self.scenario['premiership']['ALBA']['initial_holder']='LUCIA_FERRI'
        state=self.propose(self.create());self.assertEqual(validate_state(state),[])
        self.assertEqual(state['coalition']['agreements']['ALBA']['premier_event_id'],0)
        self.assertEqual(state['prime_minister']['history'],[])
        self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],65)

    def test_calendar_realtime_economy_and_long_checkpoint_resume(self):
        state=self.propose();saved=decode_save(json.loads(encode_save(state)))
        a=step_days(saved,3650);b=step_days(decode_save(json.loads(encode_save(step_days(state,1825)))),1825)
        self.assertEqual(a,b);self.assertEqual(a['coalition'],state['coalition'])
        live=advance_elapsed(set_paused(state,False),4500);self.assertEqual(live['coalition'],state['coalition'])
        control=step_days(self.ready(),3650)
        for key in a:
            if key!='coalition':self.assertEqual(a[key],control[key])

    def test_old_tenure_after_office_history_compaction_remains_historical_not_active(self):
        state=self.propose()
        with patch('engine.premier.HISTORY_LIMIT',3):
            for i in range(8):state=replace_prime_minister(state,'ELENA_RIVA' if i%2==0 else 'LUCIA_FERRI')
        self.assertEqual(validate_state(state),[]);self.assertEqual(coalition_report(state)['countries']['ALBA']['current_support_seats'],0)

    def test_bad_scenario_requirements_country_chamber_party_or_option_rejected(self):
        for mutation in ('country','missing_party','topic','option','empty','blank','premier'):
            bad=copy.deepcopy(self.scenario);rules=bad['coalition_rules']['ALBA']
            if mutation=='country':bad['coalition_rules']['BRUMA']=bad['coalition_rules'].pop('ALBA')
            if mutation=='missing_party':rules['parties'].pop('PATTO_CIVICO')
            if mutation=='topic':rules['parties']['PATTO_CIVICO']['requirements']={'BAD':['TARGETED']}
            if mutation=='option':rules['parties']['PATTO_CIVICO']['requirements']={'SOCIAL_SUPPORT':['BAD']}
            if mutation=='empty':rules['parties']['PATTO_CIVICO']['requirements']={'SOCIAL_SUPPORT':[]}
            if mutation=='blank':rules['topics']['LOGISTICS']['label']='  '
            if mutation=='premier':bad['premiership'].pop('ALBA')
            self.assertTrue(validate_scenario(bad),mutation)

    def test_state_rejects_tampered_counter_day_tenure_terms_and_agreement(self):
        for field,value in [('id',1.0),('day',True),('day',1),('premier_event_id',0),('premier_id','IRIS_NEVE'),('parties',['BAD']),('terms',{}),('premier_event_id',2)]:
            bad=self.propose();bad['coalition']['proposals']['ALBA'][field]=value;self.assertTrue(validate_state(bad),(field,value))
        bad=self.propose();bad['coalition']['next_id']=False;self.assertTrue(validate_state(bad))
        bad=self.propose();bad['coalition']['agreements']={};self.assertTrue(validate_state(bad))
        bad=self.propose();bad['coalition']['proposals']['BRUMA']=bad['coalition']['proposals'].pop('ALBA');self.assertTrue(validate_state(bad))
