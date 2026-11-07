import copy
import json
import unittest
from jsonschema import Draft202012Validator
from engine.core import create_state,step_days,validate_state,advance_elapsed,set_paused,STATE_SCHEMA
from engine.public_controls import initialize_public_controls,set_public_controls,preview_public_controls
from engine.directives import preview_day
from engine.persistence import encode_save,decode_save
from tools.validate_scenario import ROOT,load_json


class PublicControlTests(unittest.TestCase):
    def setUp(self):
        self.scenario=load_json(ROOT/'data/scenarios/diagnostic-public-freight.json')

    def create(self,country='ALBA'):return create_state(self.scenario,country,42)

    def change(self,kind='procurement',key='ALBA_FOOD',**settings):
        values=copy.deepcopy(initialize_public_controls(self.scenario)[kind][key]);values.update(settings)
        return {'kind':kind,'id':key,**values}

    def test_defaults_preserve_all_initial_economy_and_state_only(self):
        state=self.create();before=copy.deepcopy(state)
        after=set_public_controls(state,[self.change(daily_budget=34,priority=1)])
        self.assertEqual(state,before);self.assertEqual(state['scenario'],self.scenario)
        for key in state:
            if key!='public_controls':self.assertEqual(after[key],state[key])
        self.assertEqual(after['public_controls']['procurement']['ALBA_FOOD']['daily_budget'],34)
        self.assertEqual(validate_state(after),[])

    def test_procurement_cap_and_disable_reset_last_without_rewriting_history(self):
        state=step_days(self.create());self.assertEqual(state['ministries']['ALBA_FOOD']['last_spent'],35)
        state=set_public_controls(state,[self.change(daily_budget=0,enabled=False)])
        self.assertEqual(validate_state(state),[])
        self.assertEqual(state['ministries']['ALBA_FOOD']['last_spent'],35)
        state=step_days(state);self.assertEqual(state['ministries']['ALBA_FOOD']['last_spent'],0)
        self.assertEqual(state['ministries']['ALBA_FOOD']['spent'],35)
        state=set_public_controls(state,[self.change()]);state=step_days(state)
        self.assertEqual(state['ministries']['ALBA_FOOD']['last_spent'],35)
        blocked=step_days(set_public_controls(self.create(),[self.change(daily_budget=34)]))
        self.assertEqual(blocked['ministries']['ALBA_FOOD']['spent'],0)

    def test_procurement_priority_changes_competition_not_money(self):
        self.scenario['ministries']['Z_FOOD']=copy.deepcopy(self.scenario['ministries']['ALBA_FOOD'])
        initial=self.create();a=step_days(initial)
        b=step_days(set_public_controls(initial,[self.change(key='Z_FOOD',priority=1)]))
        self.assertEqual(a['ministries']['ALBA_FOOD']['spent'],35)
        self.assertEqual(b['ministries']['Z_FOOD']['spent'],35)
        self.assertEqual(b['ministries']['ALBA_FOOD']['spent'],0)
        self.assertEqual(a['treasury'],b['treasury']);self.assertEqual(a['actors'],b['actors'])
        self.assertEqual(validate_state(b),[])

    def test_freight_disable_preserves_in_transit_arrival(self):
        state=step_days(self.create(),2)
        state=set_public_controls(state,[self.change('freight','ALBA_FLOUR_SOUTH',enabled=False,daily_budget=0)])
        self.assertEqual(validate_state(state),[])
        state=step_days(state,3)
        self.assertEqual(len(state['public_freight']['orders']),1)
        self.assertEqual(state['public_freight']['orders'][0]['status'],'delivered')
        self.assertEqual(state['ministries']['ALBA_SOUTH']['stocks']['FLOUR'],100000)
        self.assertEqual(validate_state(state),[])

    def test_freight_priority_and_budget(self):
        self.scenario['public_freight']['Z_PLAN']=copy.deepcopy(self.scenario['public_freight']['ALBA_FLOUR_SOUTH'])
        state=set_public_controls(self.create(),[self.change('freight','Z_PLAN',priority=1)])
        state=step_days(state,2)
        self.assertEqual(state['public_freight']['orders'][0]['plan_id'],'Z_PLAN')
        changes=[self.change('freight',key,daily_budget=0) for key in self.scenario['public_freight']]
        self.assertEqual(step_days(set_public_controls(self.create(),changes),4)['public_freight']['orders'],[])

    def test_distribution_disable_and_later_resume_no_arrears_catchup(self):
        # Build the deterministic scarcity boundary from the same engine instead
        # of assuming the previous fixture's calendar after public exports.
        state=self.create()
        for _ in range(60):
            if preview_day(state)['distributions']['ALBA_FOOD']['spent']>0:break
            state=step_days(state)
        else:self.fail('No scarcity boundary')
        stopped=set_public_controls(state,[self.change('distribution',enabled=False)])
        stopped=step_days(stopped)
        self.assertEqual(stopped['distributions']['ALBA_FOOD']['last_spent'],0)
        self.assertEqual(stopped['actors']['ALBA_HOUSEHOLDS']['last_consumed']['FLOUR'],0)
        past_unmet=stopped['actors']['ALBA_HOUSEHOLDS']['unmet']['FLOUR']
        resumed=step_days(set_public_controls(stopped,[self.change('distribution')]))
        self.assertLessEqual(resumed['distributions']['ALBA_FOOD']['deliveries']['ALBA_FLOUR']['last_quantity'],500000)
        self.assertGreaterEqual(resumed['actors']['ALBA_HOUSEHOLDS']['unmet']['FLOUR'],past_unmet)
        self.assertEqual(validate_state(resumed),[])

    def test_disabled_free_services_do_not_execute(self):
        self.scenario['public_freight']['ALBA_FLOUR_SOUTH']['fee_per_lot']=0
        stopped=set_public_controls(self.create(),[self.change('freight','ALBA_FLOUR_SOUTH',enabled=False,daily_budget=0)])
        self.assertEqual(step_days(stopped,4)['public_freight']['orders'],[])
        enabled=set_public_controls(self.create(),[self.change('freight','ALBA_FLOUR_SOUTH',daily_budget=0)])
        self.assertGreater(len(step_days(enabled,4)['public_freight']['orders']),0)
        self.scenario['household_purchases']={}
        self.scenario['economic_actors']['ALBA_HOUSEHOLDS']['stocks']={}
        self.scenario['public_distribution']['ALBA_FOOD']['reserves']['FLOUR']=0
        self.scenario['public_distribution']['ALBA_FOOD']['deliveries']['ALBA_FLOUR']['fee_per_lot']=0
        stopped=set_public_controls(self.create(),[self.change('distribution',enabled=False)])
        self.assertEqual(step_days(stopped)['actors']['ALBA_HOUSEHOLDS']['public_aid']['FLOUR'],0)

    def test_distribution_priority(self):
        self.scenario['household_purchases']={}
        self.scenario['economic_actors']['ALBA_HOUSEHOLDS'].update(stocks={},daily_consumption={'FLOUR':100000})
        self.scenario['public_distribution']['ALBA_FOOD']['reserves']['FLOUR']=0
        self.scenario['ministries']['Z_FOOD']=copy.deepcopy(self.scenario['ministries']['ALBA_FOOD'])
        self.scenario['public_distribution']['Z_FOOD']=copy.deepcopy(self.scenario['public_distribution']['ALBA_FOOD'])
        state=step_days(self.create())
        state=set_public_controls(state,[self.change('distribution','Z_FOOD',priority=1)])
        state=step_days(state)
        self.assertEqual(state['distributions']['Z_FOOD']['deliveries']['ALBA_FLOUR']['last_quantity'],100000)
        self.assertEqual(state['distributions']['ALBA_FOOD']['deliveries']['ALBA_FLOUR']['last_quantity'],0)
        self.assertEqual(validate_state(state),[])

    def test_invalid_batch_atomic_types_limits_duplicates_and_unknown(self):
        state=self.create();before=copy.deepcopy(state)
        bad=[None,{},[],[self.change(),self.change()],
             [self.change(daily_budget=True)],[self.change(priority=1.0)],[self.change(enabled=1)],
             [self.change(daily_budget=51)],[self.change(daily_budget=-1)],[self.change(priority=6)],
             [dict(self.change(),extra=0)],[dict(self.change(),kind=[])],[dict(self.change(),id='MISSING')],
             [self.change()]*65]
        for changes in bad:
            with self.assertRaises(ValueError):set_public_controls(state,changes)
            self.assertEqual(state,before)
        with self.assertRaises(ValueError):set_public_controls(state,[self.change(daily_budget=0),self.change('freight','ALBA_FLOUR_SOUTH',priority=0)])
        self.assertEqual(state,before)

    def test_foreign_controls_immutable_and_cannot_be_smuggled_in_save(self):
        state=self.create('BRUMA')
        for kind,key in [('procurement','ALBA_FOOD'),('distribution','ALBA_FOOD'),('freight','ALBA_FLOUR_SOUTH')]:
            with self.assertRaises(ValueError):set_public_controls(state,[self.change(kind,key,daily_budget=0)])
            x=copy.deepcopy(state);x['public_controls'][kind][key]['daily_budget']=0
            self.assertTrue(validate_state(x))

    def test_preview_pure_matches_applied_next_day_and_no_scenario_edits(self):
        state=self.create();before=copy.deepcopy(state)
        changes=[self.change(daily_budget=34),self.change('freight','ALBA_FLOUR_SOUTH',enabled=False)]
        result=preview_public_controls(state,changes)
        applied=set_public_controls(state,changes)
        self.assertEqual(result['preview'],preview_day(applied))
        self.assertEqual(result['controls'],applied['public_controls'])
        self.assertEqual(result['preview']['ministries']['ALBA_FOOD']['spent'],0)
        self.assertEqual(state,before)
        self.assertEqual(state['scenario'],applied['scenario'])

    def test_checkpoint_realtime_and_resume_3650_with_changed_controls(self):
        state=set_public_controls(self.create(),[self.change(daily_budget=35),self.change('freight','ALBA_FLOUR_SOUTH',priority=1)])
        part=step_days(state,2);restored=decode_save(json.loads(encode_save(part)))
        self.assertEqual(part,restored)
        self.assertEqual(step_days(state,3650),step_days(restored,3648))
        live=advance_elapsed(set_paused(state,False),9000)
        self.assertEqual(live['ministries'],part['ministries'])
        self.assertEqual(validate_state(step_days(state,3650)),[])

    def test_schema_older_scenarios_empty_domains_and_old_state_rejected(self):
        old=load_json(ROOT/'data/scenarios/synthetic-v2.json');state=create_state(old,'ALBA')
        self.assertEqual(state['public_controls'],{'procurement':{},'distribution':{},'freight':{}})
        Draft202012Validator.check_schema(load_json(STATE_SCHEMA))
        state=self.create();state['schema_version']=17;state['engine_version']='public-freight-1'
        self.assertTrue(validate_state(state))
        state=self.create();state['public_controls']['procurement']['UNKNOWN']=self.change()
        self.assertTrue(validate_state(state))

    def test_tampered_control_state_strict_types_and_caps(self):
        state=self.create()
        for key,value in [('daily_budget',1.0),('daily_budget',51),('daily_budget',True),('priority',3.0),('enabled',1)]:
            bad=copy.deepcopy(state);bad['public_controls']['procurement']['ALBA_FOOD'][key]=value
            self.assertTrue(validate_state(bad),(key,value))
        bad=copy.deepcopy(state);del bad['public_controls']['freight']['ALBA_FLOUR_SOUTH']
        self.assertTrue(validate_state(bad))
