import copy
import json
import random
import unittest
from jsonschema import Draft202012Validator

from engine.core import create_state, step_days, validate_state, advance_elapsed, set_paused, STATE_SCHEMA
from engine.directives import preview_day
from engine.fiscal import tax_liability, quote_receipts_tax
from engine.market import quote_trade, trade
from engine.persistence import encode_save, decode_save
from tools.validate_scenario import ROOT, load_json, validate_scenario


class FiscalTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/diagnostic-fiscal-treasury.json')
        self.firm = 'ALBA_ENTERPRISE'
        self.house = 'ALBA_HOUSEHOLDS'

    def create(self, country='ALBA'):
        return create_state(self.scenario, country, 42)

    def money(self, state):
        return (sum(state['market']['cash'].values()) + sum(x['cash'] for x in state['market']['venues'].values())
                + sum(x['cash'] for x in state['actors'].values()) + sum(x['cash'] for x in state['treasury'].values()))

    def test_first_day_exact_gross_net_and_separate_treasury(self):
        initial = self.create()
        self.assertFalse(any(t['cash'] for t in initial['treasury'].values()))
        self.assertFalse(any(a['wage_tax_paid']+a['receipts_tax_paid'] for a in initial['actors'].values()))
        state = step_days(initial)
        self.assertEqual(state['treasury']['ALBA'], {'freight_paid':0,'distribution_paid':0,'procurement_paid':0,'cash':104,'wage_tax_received':50,'receipts_tax_received':54})
        self.assertEqual(state['actors'][self.house]['wages_received'],500)
        self.assertEqual(state['actors'][self.house]['cash'],10450)
        self.assertEqual(state['actors'][self.firm]['cash'],20448)
        self.assertEqual(state['actors']['ALBA_SERVICES']['cash'],48)
        self.assertEqual(state['market']['cash'], initial['market']['cash'])
        self.assertEqual(self.money(state),self.money(initial))
        self.assertEqual(validate_state(state),[])

    def test_cumulative_fractional_cents_retained_not_daily_rounded(self):
        state = step_days(self.create())
        self.assertEqual(state['actors']['ALBA_SERVICES']['receipts_tax_paid'],2)
        state = step_days(state)
        self.assertEqual(state['actors']['ALBA_SERVICES']['receipts_tax_paid'],5)
        self.assertEqual(state['actors'][self.firm]['receipts_tax_paid'],105)
        self.assertEqual(state['treasury']['ALBA']['cash'],210)

    def test_manual_sale_quote_gross_withholding_net_pure_and_immediate(self):
        self.scenario['economic_actors'][self.firm]['stocks']['FLOUR']=1000000
        state=self.create();before=copy.deepcopy(state)
        quote=quote_trade(state,'ALBA_NORD','FLOUR','sell',1000000,self.firm)
        self.assertEqual((quote['cost'],quote['withholding'],quote['net_receipt']),(350,17,333))
        self.assertEqual(state,before)
        after=trade(state,'ALBA_NORD','FLOUR','sell',1000000,350,self.firm)
        self.assertEqual(after['actors'][self.firm]['cash'],20333)
        self.assertEqual(after['treasury']['ALBA']['cash'],17)
        self.assertEqual(after['clock']['days_elapsed'],0)
        self.assertEqual(after['actors'][self.firm]['firm_received']['FLOUR'],0)
        self.assertEqual(self.money(state),self.money(after))
        self.assertEqual(validate_state(after),[])
        with self.assertRaises(ValueError):
            trade(state,'ALBA_NORD','FLOUR','sell',1000000,333,self.firm)

    def test_split_orders_and_save_cannot_avoid_rounding_tax(self):
        self.scenario['economic_actors'][self.firm]['stocks']['FLOUR']=2000000
        state=self.create()
        whole=trade(state,'ALBA_NORD','FLOUR','sell',2000000,actor_id=self.firm)
        split=trade(state,'ALBA_NORD','FLOUR','sell',1000000,actor_id=self.firm)
        split=decode_save(json.loads(encode_save(split)))
        split=trade(split,'ALBA_NORD','FLOUR','sell',1000000,actor_id=self.firm)
        self.assertEqual(split,whole)
        self.assertEqual(whole['actors'][self.firm]['receipts_tax_paid'],35)

    def test_purchase_and_household_sale_and_country_sale_untaxed(self):
        state=self.create()
        for aid in (None,self.house,self.firm):
            quote=quote_trade(state,'ALBA_NORD','GRAIN','buy',1000000,aid)
            self.assertEqual(quote['withholding'],0)
        for aid in (None,self.house):
            quote=quote_trade(state,'ALBA_NORD','FLOUR','sell',1000000,aid)
            self.assertEqual(quote['withholding'],0)
        state=trade(state,'ALBA_NORD','FLOUR','sell',1000000,actor_id=self.house)
        self.assertEqual(state['treasury']['ALBA']['cash'],0)

    def test_zero_rates_match_previous_economy(self):
        for rates in self.scenario['fiscal_policy'].values():
            rates.update(wage_rate_bps=0,enterprise_receipts_rate_bps=0)
        old=load_json(ROOT / 'data/scenarios/diagnostic-enterprise-trading.json')
        a=step_days(self.create(),30);b=step_days(create_state(old,'ALBA',42),30)
        for field in ('actors','production','market','treasury'):
            self.assertEqual(a[field],b[field])

    def test_hundred_percent_withholding_no_negative_cash_or_free_money(self):
        for rates in self.scenario['fiscal_policy'].values():
            rates.update(wage_rate_bps=10000,enterprise_receipts_rate_bps=10000)
        initial=self.create();state=step_days(initial,30)
        for aid,record in state['actors'].items():
            self.assertGreaterEqual(record['cash'],0)
            self.assertEqual({k:record[k] for k in ('wage_tax_paid','receipts_tax_paid')},tax_liability(state,aid))
        self.assertEqual(state['actors'][self.house]['wage_tax_paid'],state['actors'][self.house]['wages_received'])
        self.assertEqual(self.money(state),self.money(initial))
        self.assertEqual(validate_state(state),[])

    def test_tax_reduces_same_day_family_spending(self):
        self.scenario['economic_actors'][self.house].update(cash=0,stocks={})
        self.scenario['fiscal_policy']['ALBA']['wage_rate_bps']=10000
        state=step_days(self.create())
        self.assertEqual(state['actors'][self.house]['auto_bought']['FLOUR'],0)
        self.assertEqual(state['actors'][self.house]['unmet']['FLOUR'],1000000)
        self.assertEqual(state['actors'][self.house]['cash'],0)
        self.assertEqual(validate_state(state),[])

    def test_services_and_sales_share_one_cumulative_receipts_base(self):
        self.scenario['enterprise_production']['ALBA_NORD']['MILLING']['actor_id']='ALBA_SERVICES'
        self.scenario['enterprise_production']['ALBA_NORD']['MILLING']['fee_recipient_id']=self.firm
        self.scenario['enterprise_trading']={}
        self.scenario['economic_actors']['ALBA_SERVICES'].update(cash=10000,stocks={'GRAIN':1000000,'ENERGY':100000})
        self.scenario['economic_actors'][self.firm]['stocks']['FLOUR']=1000000
        state=step_days(self.create())
        self.assertEqual(state['actors'][self.firm]['operating_received'],10)
        q=quote_trade(state,'ALBA_NORD','FLOUR','sell',1000000,self.firm)
        state=trade(state,'ALBA_NORD','FLOUR','sell',1000000,actor_id=self.firm)
        self.assertEqual(q['withholding'],18)
        self.assertEqual(state['actors'][self.firm]['receipts_tax_paid'],18)
        self.assertEqual(validate_state(state),[])

    def test_ai_symmetry_deterministic_resume_and_conservation_3650(self):
        initial=self.create()
        whole=step_days(initial,3650)
        half=step_days(initial,1000)
        resumed=step_days(decode_save(json.loads(encode_save(half))),2650)
        self.assertEqual(whole,resumed)
        ai=step_days(self.create('BRUMA'),3650)
        for key in ('actors','treasury','market','production'):
            self.assertEqual(whole[key],ai[key])
        self.assertEqual(self.money(initial),self.money(whole))
        self.assertEqual(validate_state(whole),[])

    def test_preview_gross_tax_net_and_treasury_pure(self):
        state=self.create();before=copy.deepcopy(state)
        preview=preview_day(state)
        self.assertEqual(state,before)
        self.assertEqual(preview['treasury_delta']['ALBA']['cash'],104)
        self.assertEqual(preview['actors'][self.house]['wages_received'],500)
        self.assertEqual(preview['actors'][self.house]['wage_tax_paid'],50)
        self.assertEqual(preview['actors'][self.house]['cash_delta'],450)
        self.assertEqual(preview['actors'][self.firm]['receipts_tax_paid'],52)
        live=advance_elapsed(set_paused(state,False),9000)
        manual=step_days(state,2)
        for field in ('actors','treasury','market'):
            self.assertEqual(live[field],manual[field])

    def test_invalid_policy_rates_and_country_ids(self):
        original=copy.deepcopy(self.scenario)
        for value in (-1,10001,True,1.0,'1000'):
            self.scenario=copy.deepcopy(original)
            self.scenario['fiscal_policy']['ALBA']['wage_rate_bps']=value
            self.assertTrue(validate_scenario(self.scenario))
        for key in ('ALBA','BRUMA'):
            self.scenario=copy.deepcopy(original);self.scenario['fiscal_policy'].pop(key)
            self.assertTrue(validate_scenario(self.scenario))
        self.scenario=copy.deepcopy(original);self.scenario['fiscal_policy']['UNKNOWN']=self.scenario['fiscal_policy']['ALBA']
        self.assertTrue(validate_scenario(self.scenario))

    def test_tampering_strict_types_and_no_treasury_spending(self):
        state=step_days(self.create())
        for value in (True,104.0,-1,0,105):
            changed=copy.deepcopy(state);changed['treasury']['ALBA']['cash']=value
            self.assertTrue(validate_state(changed),value)
        for key in ('wage_tax_paid','receipts_tax_paid'):
            changed=copy.deepcopy(state);changed['actors'][self.house][key]+=1
            self.assertTrue(validate_state(changed))
        changed=copy.deepcopy(state);changed['treasury']['ALBA']['receipts_tax_received']+=1
        self.assertTrue(validate_state(changed))
        changed=copy.deepcopy(state);changed['treasury']['UNKNOWN']=changed['treasury'].pop('BRUMA')
        self.assertTrue(validate_state(changed))

    def test_new_schema_and_old_version_rejection(self):
        Draft202012Validator.check_schema(load_json(ROOT / 'data/schema/scenario-v11.schema.json'))
        Draft202012Validator.check_schema(load_json(STATE_SCHEMA))
        state=self.create();state['schema_version']=13;state['engine_version']='enterprise-trading-1'
        self.assertTrue(validate_state(state))

    def test_cumulative_tax_increment_600_integer_oracles(self):
        rng=random.Random(912)
        for _ in range(600):
            rate,base,increment=rng.randrange(10001),rng.randrange(10**18),rng.randrange(10**12)
            self.scenario['fiscal_policy']['ALBA']['enterprise_receipts_rate_bps']=rate
            # Pure quote helper needs only the gross base; this synthetic record
            # is not submitted as a checkpoint or used for execution.
            state={'scenario':self.scenario,'actors':{self.firm:{'received':{'FLOUR':base},'operating_received':0}}}
            actual=quote_receipts_tax(state,self.firm,increment)
            self.assertEqual(actual,((base+increment)*rate)//10000-(base*rate)//10000)
            self.assertTrue(0<=actual<=increment)

    def money_by_currency(self,state):
        countries={c['id']:c['currency_id'] for c in state['scenario']['countries']}
        provinces={p['id']:p['sovereign_country_id'] for p in state['scenario']['provinces']}
        result={currency:0 for currency in countries.values()}
        for cid,cash in state['market']['cash'].items():
            result[countries[cid]]+=cash+state['treasury'][cid]['cash']
        for pid,venue in state['market']['venues'].items():
            result[countries[provinces[pid]]]+=venue['cash']
        for aid,record in state['actors'].items():
            pid=state['scenario']['economic_actors'][aid]['province_id']
            result[countries[provinces[pid]]]+=record['cash']
        return result

    def test_foreign_domicile_rates_and_currency_conservation(self):
        provinces={p['id']:p for p in self.scenario['provinces']}
        for key in ('infrastructure','production'):
            provinces['BRUMA_CENTRO'][key]=provinces['ALBA_NORD'][key]
            provinces['ALBA_NORD'][key]=[]
        for actor in self.scenario['economic_actors'].values():
            if actor['province_id']=='ALBA_NORD':actor['province_id']='BRUMA_CENTRO'
        self.scenario['enterprise_production']['BRUMA_CENTRO']=self.scenario['enterprise_production'].pop('ALBA_NORD')
        self.scenario['employment']['BRUMA_CENTRO']=self.scenario['employment'].pop('ALBA_NORD')
        self.scenario['local_market']['venues']['BRUMA_CENTRO']=self.scenario['local_market']['venues'].pop('ALBA_NORD')
        self.scenario['fiscal_policy']['BRUMA']={'wage_rate_bps':2000,'enterprise_receipts_rate_bps':1000}
        initial=self.create();state=step_days(initial)
        self.assertEqual(state['treasury']['ALBA']['cash'],0)
        self.assertEqual(state['treasury']['BRUMA'],{'freight_paid':0,'distribution_paid':0,'procurement_paid':0,'cash':210,'wage_tax_received':100,'receipts_tax_received':110})
        self.assertEqual(self.money_by_currency(initial),self.money_by_currency(state))
        self.assertEqual(validate_state(state),[])
        ai=step_days(self.create('BRUMA'))
        self.assertEqual(state['actors'],ai['actors'])
        self.assertEqual(state['treasury'],ai['treasury'])

    def test_no_income_no_tax_on_existing_savings(self):
        self.scenario['enterprise_production']={}
        self.scenario['employment']={}
        self.scenario['enterprise_trading']={}
        self.scenario['household_purchases']={}
        state=step_days(self.create(),30)
        for record in state['actors'].values():
            self.assertEqual(record['wage_tax_paid']+record['receipts_tax_paid'],0)
        self.assertEqual(state['treasury']['ALBA']['cash'],0)
        self.assertEqual(state['actors'][self.firm]['cash'],20000)

    def test_tax_collected_even_if_business_loses_money(self):
        self.scenario['economic_actors'][self.firm]['stocks']['FLOUR']=1000000
        self.scenario['enterprise_trading']={}
        state=self.create()
        state=trade(state,'ALBA_NORD','ENERGY','buy',4000000,actor_id=self.firm)
        state=trade(state,'ALBA_NORD','FLOUR','sell',1000000,actor_id=self.firm)
        self.assertEqual(state['actors'][self.firm]['receipts_tax_paid'],17)
        self.assertEqual(state['treasury']['ALBA']['cash'],17)
        self.assertLess(state['actors'][self.firm]['cash'],20000)

    def test_fractional_wage_tax_carries_between_days(self):
        self.scenario['fiscal_policy']['ALBA']['wage_rate_bps']=3333
        state=step_days(self.create())
        self.assertEqual(state['actors'][self.house]['wage_tax_paid'],166)
        state=step_days(decode_save(json.loads(encode_save(state))))
        self.assertEqual(state['actors'][self.house]['wage_tax_paid'],333)
        self.assertEqual(validate_state(state),[])

    def test_balanced_tax_forgery_still_fails_liability_reconstruction(self):
        state=step_days(self.create())
        state['actors'][self.house]['wage_tax_paid']-=1
        state['actors'][self.house]['cash']+=1
        state['treasury']['ALBA']['cash']-=1
        state['treasury']['ALBA']['wage_tax_received']-=1
        self.assertTrue(any('source-tax liability' in message for message in validate_state(state)))
