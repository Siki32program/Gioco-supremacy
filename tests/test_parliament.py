import copy
import json
import unittest
from engine.core import create_state,step_days,validate_state,set_paused,advance_elapsed
from engine.parliament import initialize_parliament,parliament_report
from engine.premier import appoint_prime_minister,replace_prime_minister,dismiss_prime_minister
from engine.cabinet import appoint_minister
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json,validate_scenario


class ParliamentTests(unittest.TestCase):
    def setUp(self):self.scenario=load_json(ROOT/'data/scenarios/diagnostic-parliament.json')
    def create(self,country='ALBA'):return create_state(self.scenario,country,42)

    def test_configured_parties_and_seats_persist_without_economic_or_regime_changes(self):
        new=self.create();old=create_state(load_json(ROOT/'data/scenarios/diagnostic-prime-minister.json'),'ALBA',42)
        for key in new:
            if key not in ('scenario','schema_version','engine_version','parliament','control'):self.assertEqual(new[key],old[key])
        self.assertEqual(new['control']['countries'],old['control']['countries'])
        self.assertEqual(new['parliament']['seats']['ALBA'],{'PATTO_CIVICO':45,'LEGA_SOCIALE':35,'UNIONE_TERRITORIALE':20})
        self.assertEqual(validate_state(new),[])

    def test_arithmetic_report_pure_and_detached_not_a_confidence_rule(self):
        state=self.create();before=copy.deepcopy(state);report=parliament_report(state)
        alba=report['countries']['ALBA'];self.assertEqual(alba['over_half_seats'],51)
        self.assertEqual(alba['parties']['PATTO_CIVICO']['missing_to_over_half'],6)
        self.assertFalse(any(p['over_half'] for p in alba['parties'].values()))
        report['countries']['ALBA']['parties']['PATTO_CIVICO']['seats']=99
        self.assertEqual(state,before)

    def test_zero_seat_party_and_one_seat_chamber_supported(self):
        chamber=self.scenario['parliaments']['ALBA'];chamber['total_seats']=1
        for p in chamber['parties'].values():p['initial_seats']=0
        chamber['parties']['LEGA_SOCIALE']['initial_seats']=1
        report=parliament_report(self.create())['countries']['ALBA']
        self.assertEqual(report['over_half_seats'],1)
        self.assertTrue(report['parties']['LEGA_SOCIALE']['over_half'])
        self.assertEqual(report['parties']['LEGA_SOCIALE']['missing_to_over_half'],0)

    def test_arithmetic_tie_even_and_odd_totals(self):
        chamber=self.scenario['parliaments']['ALBA'];chamber['parties']['PATTO_CIVICO']['initial_seats']=50
        chamber['parties']['LEGA_SOCIALE']['initial_seats']=30
        self.assertFalse(parliament_report(self.create())['countries']['ALBA']['parties']['PATTO_CIVICO']['over_half'])
        chamber['total_seats']=101;chamber['parties']['PATTO_CIVICO']['initial_seats']=51
        self.assertTrue(parliament_report(self.create())['countries']['ALBA']['parties']['PATTO_CIVICO']['over_half'])

    def test_party_count_is_scenario_data_not_a_three_party_rule(self):
        chamber=self.scenario['parliaments']['ALBA'];chamber['parties']={'ONE':{'name':'Gruppo unico di prova','initial_seats':100}}
        self.assertEqual(validate_scenario(self.scenario),[])
        self.assertTrue(parliament_report(self.create())['countries']['ALBA']['parties']['ONE']['over_half'])
        chamber['parties']={f'GROUP_{i}':{'name':f'Gruppo {i}','initial_seats':20} for i in range(5)}
        self.assertEqual(validate_scenario(self.scenario),[]);self.assertEqual(len(parliament_report(self.create())['countries']['ALBA']['parties']),5)

    def test_old_scenarios_have_no_invented_parliament(self):
        for name in ('synthetic-v2.json','diagnostic-prime-minister.json'):
            state=create_state(load_json(ROOT/'data/scenarios'/name),'ALBA',42)
            self.assertEqual(state['parliament'],{'seats':{}});self.assertEqual(parliament_report(state)['countries'],{})
        self.scenario['parliaments']={};self.assertEqual(validate_scenario(self.scenario),[])
        self.assertEqual(initialize_parliament(self.scenario),{'seats':{}})

    def test_foreign_representation_keeps_reference_regime_and_seats(self):
        state=self.create('BRUMA');control=state['control']['countries']
        self.assertEqual(control['ALBA']['government'],self.scenario['countries'][0]['reference_government'])
        self.assertEqual(parliament_report(state)['countries'],parliament_report(self.create())['countries'])
        self.assertEqual(state['parliament']['seats']['ALBA'],initialize_parliament(self.scenario)['seats']['ALBA'])

    def test_configuring_other_country_is_explicit_and_not_a_global_monarchy(self):
        self.scenario['parliaments']['BRUMA']={'title':'Assemblea di Bruma','total_seats':3,'parties':{'LOCAL':{'name':'Lista locale','initial_seats':3}}}
        state=self.create();self.assertEqual(validate_state(state),[])
        self.assertEqual(parliament_report(state)['countries']['BRUMA']['parties']['LOCAL']['seats'],3)
        self.assertEqual(state['control']['countries']['BRUMA']['government'],self.scenario['countries'][1]['reference_government'])

    def test_no_numerical_majority_does_not_block_free_royal_appointments(self):
        self.scenario['ministerial_governance']['countries']['ALBA']['initial_capital']=0
        state=self.create();initial=copy.deepcopy(state['parliament'])
        state=appoint_prime_minister(state,'LUCIA_FERRI');state=replace_prime_minister(state,'ELENA_RIVA');state=dismiss_prime_minister(state)
        state=appoint_prime_minister(state,'PAOLO_LAGO');state=appoint_minister(state,'ALBA_SUPPLY','LUCIA_FERRI')
        self.assertEqual(state['politics']['countries']['ALBA']['capital'],0);self.assertEqual(state['parliament'],initial)

    def test_no_calendar_election_term_or_economic_effects_on_daily_simulation(self):
        a=step_days(self.create(),73);b=step_days(create_state(load_json(ROOT/'data/scenarios/diagnostic-prime-minister.json'),'ALBA',42),73)
        for key in a:
            if key not in ('scenario','control','parliament'):self.assertEqual(a[key],b[key])
        self.assertEqual(a['parliament'],self.create()['parliament'])
        live=advance_elapsed(set_paused(self.create(),False),4500);self.assertEqual(live['parliament'],a['parliament'])

    def test_checkpoint_resume_deterministic_through_3650_and_no_implicit_payload_migration(self):
        state=appoint_prime_minister(self.create(),'LUCIA_FERRI');state=step_days(state,1825)
        restored=decode_save(json.loads(encode_save(state)));self.assertEqual(restored,state)
        end=step_days(restored,1825);self.assertEqual(end,step_days(appoint_prime_minister(self.create(),'LUCIA_FERRI'),3650))
        state['schema_version']=23;state['engine_version']='premier-cycle-1';self.assertTrue(validate_state(state))

    def test_scenario_bad_countries_counts_names_and_unspecified_powers_rejected(self):
        edits=[('country','UNKNOWN'),('total_seats',99),('total_seats',100.0),('title','  '),('name',' '),('duplicate_name','patto civico'),('initial_seats',45.0),('initial_seats',True),('initial_seats',-1),('initial_seats',1000001),('coalition',True),('confidence_required',True)]
        for key,value in edits:
            bad=copy.deepcopy(self.scenario);chamber=bad['parliaments']['ALBA']
            if key=='country':bad['parliaments'][value]=bad['parliaments'].pop('ALBA')
            elif key in ('initial_seats','name'):chamber['parties']['PATTO_CIVICO'][key]=value
            elif key=='duplicate_name':chamber['parties']['LEGA_SOCIALE']['name']=value
            else:chamber[key]=value
            self.assertTrue(validate_scenario(bad),(key,value))

    def test_state_seat_transfer_missing_extra_float_and_unknown_party_rejected(self):
        for mutation in ('transfer','missing','extra_country','extra_party','float','boolean','election'):
            bad=self.create();seats=bad['parliament']['seats']['ALBA']
            if mutation=='transfer':seats['PATTO_CIVICO']+=1;seats['LEGA_SOCIALE']-=1
            if mutation=='missing':seats.pop('UNIONE_TERRITORIALE')
            if mutation=='extra_country':bad['parliament']['seats']['BRUMA']={}
            if mutation=='extra_party':seats['UNKNOWN']=0
            if mutation=='float':seats['PATTO_CIVICO']=45.0
            if mutation=='boolean':seats['PATTO_CIVICO']=True
            if mutation=='election':bad['parliament']['next_election_day']=30
            self.assertTrue(validate_state(bad),mutation)
