import copy
import json
import unittest

from engine.core import create_state, step_days, validate_state, set_paused, advance_elapsed
from engine.market import trade, quote_trade
from engine.persistence import encode_save, decode_save
from engine.directives import preview_day
from tools.validate_scenario import ROOT, load_json, validate_scenario


class ActorTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/diagnostic-actors.json')
        self.state = create_state(self.scenario, 'ALBA', 42)
        self.house = 'ALBA_HOUSEHOLDS'
        self.firm = 'ALBA_ENTERPRISE'

    def trade(self, state=None, actor='ALBA_HOUSEHOLDS', resource='FLOUR', side='buy', quantity=1000000):
        return trade(state or self.state, 'ALBA_NORD', resource, side, quantity, actor_id=actor)

    def money(self, state):
        return sum(state['market']['cash'].values()) + sum(v['cash'] for v in state['market']['venues'].values()) + sum(a['cash'] for a in state['actors'].values())

    def test_explicit_accounts_without_reallocation(self):
        self.assertEqual(self.state['actors'][self.house]['cash'], 10000)
        self.assertEqual(self.state['actors'][self.firm]['cash'], 20000)
        self.assertEqual(self.state['market']['cash']['ALBA'], 100000)
        self.assertEqual(self.state['production']['stocks']['ALBA_NORD']['GRAIN'], 100000000)
        self.assertEqual(validate_state(self.state), [])

    def test_household_trade_uses_only_own_cash_and_inventory(self):
        before = copy.deepcopy(self.state)
        state = self.trade()
        self.assertEqual(self.state, before)
        self.assertEqual(state['actors'][self.house]['cash'], 9650)
        self.assertEqual(state['actors'][self.house]['stocks']['FLOUR'], 3000000)
        self.assertEqual(state['actors'][self.house]['paid']['FLOUR'], 350)
        self.assertEqual(state['production'], self.state['production'])
        self.assertEqual(state['market']['cash'], self.state['market']['cash'])
        self.assertEqual(state['market']['venues']['ALBA_NORD']['bought']['FLOUR'], 0)
        self.assertEqual(self.money(state), self.money(self.state))

    def test_enterprise_sells_own_goods_not_provincial_goods(self):
        state = self.trade(actor=self.firm, resource='GRAIN', side='sell', quantity=5000000)
        self.assertEqual(state['actors'][self.firm]['cash'], 21000)
        self.assertEqual(state['actors'][self.firm]['stocks']['GRAIN'], 0)
        self.assertEqual(state['production'], self.state['production'])
        with self.assertRaises(ValueError):
            self.trade(state, actor=self.firm, resource='GRAIN', side='sell')

    def test_multiple_participants_reconcile_one_market(self):
        state = self.trade(resource='GRAIN', quantity=15000000)
        state = trade(state, 'ALBA_NORD', 'GRAIN', 'buy', 1000000)
        state = self.trade(state, actor=self.firm, resource='GRAIN', side='sell', quantity=5000000)
        self.assertEqual(validate_state(state), [])
        self.assertEqual(state['market']['cash']['ALBA'], 99600)
        self.assertEqual(state['actors'][self.house]['cash'], 6000)
        self.assertEqual(state['actors'][self.firm]['cash'], 22000)
        self.assertEqual(self.money(state), self.money(self.state))

    def test_roundtrip_does_not_transfer_wealth_between_subjects(self):
        state = self.trade(resource='GRAIN', quantity=15000000)
        state = self.trade(state, resource='GRAIN', side='sell', quantity=15000000)
        self.assertEqual(state['actors'][self.house]['cash'], 10000)
        self.assertEqual(state['actors'][self.house]['stocks'], self.state['actors'][self.house]['stocks'])
        self.assertEqual(state['market']['cash'], self.state['market']['cash'])

    def test_consumption_and_unmet_need_are_explicit(self):
        state = step_days(self.state, 5)
        record = state['actors'][self.house]
        self.assertEqual(record['stocks']['FLOUR'], 0)
        self.assertEqual(record['consumed']['FLOUR'], 2000000)
        self.assertEqual(record['unmet']['FLOUR'], 3000000)
        self.assertEqual(record['last_consumed']['FLOUR'], 0)
        self.assertEqual(record['cash'], 10000)
        self.assertEqual(validate_state(state), [])

    def test_no_catchup_consumption_after_shortage(self):
        state = step_days(self.state, 10)
        state = self.trade(state)
        state = step_days(state)
        record = state['actors'][self.house]
        self.assertEqual(record['consumed']['FLOUR'], 3000000)
        self.assertEqual(record['unmet']['FLOUR'], 8000000)
        self.assertEqual(record['last_consumed']['FLOUR'], 1000000)

    def test_no_shared_pantry_or_implicit_purchases(self):
        state = step_days(self.state, 4)
        self.assertGreater(state['production']['stocks']['ALBA_NORD']['FLOUR'], 0)
        self.assertEqual(state['actors'][self.house]['unmet']['FLOUR'], 2000000)
        self.assertEqual(state['actors'][self.house]['bought']['FLOUR'], 0)
        self.assertEqual(state['actors'][self.firm]['stocks'], self.state['actors'][self.firm]['stocks'])

    def test_production_cannot_use_enterprise_inputs(self):
        state = trade(self.state, 'ALBA_NORD', 'GRAIN', 'sell', 100000000)
        state = step_days(state)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 0)
        self.assertEqual(state['actors'][self.firm]['stocks']['GRAIN'], 5000000)

    def test_no_bailout_from_country_cash(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['economic_actors'][self.house]['cash'] = 349
        state = create_state(scenario, 'ALBA')
        quote = quote_trade(state, 'ALBA_NORD', 'FLOUR', 'buy', 1000000, self.house)
        self.assertFalse(quote['executable'])
        before = encode_save(state)
        with self.assertRaises(ValueError):
            self.trade(state)
        self.assertEqual(encode_save(state), before)

    def test_quote_purity_and_stale_price_guard(self):
        before = encode_save(self.state)
        q = quote_trade(self.state, 'ALBA_NORD', 'GRAIN', 'buy', 15000000, self.house)
        self.assertEqual(q['actor_id'], self.house)
        self.assertEqual(encode_save(self.state), before)
        state = self.trade(actor=self.firm, resource='GRAIN', quantity=1000000)
        with self.assertRaises(ValueError):
            trade(state, 'ALBA_NORD', 'GRAIN', 'buy', 15000000, q['cost'], self.house)

    def test_foreign_or_wrong_province_actor_cannot_be_selected(self):
        for aid in ('BRUMA_HOUSEHOLDS', 'UNKNOWN', [], True):
            with self.subTest(aid=aid), self.assertRaises(ValueError):
                self.trade(actor=aid)

    def test_ai_consumption_uses_identical_rules(self):
        state = step_days(self.state, 5)
        bruma = state['actors']['BRUMA_HOUSEHOLDS']
        alba = state['actors'][self.house]
        self.assertEqual(bruma['consumed'], alba['consumed'])
        self.assertEqual(bruma['unmet'], alba['unmet'])
        selected = step_days(create_state(self.scenario, 'BRUMA'), 5)
        self.assertEqual(selected['actors'], state['actors'])

    def test_preview_includes_consumption_without_mutation(self):
        before = encode_save(self.state)
        preview = preview_day(self.state)
        self.assertEqual(preview['actors'][self.house]['consumed']['FLOUR'], 1000000)
        self.assertEqual(preview['actors'][self.house]['stocks_delta']['FLOUR'], -1000000)
        self.assertEqual(before, encode_save(self.state))

    def test_save_resume_partition_and_realtime(self):
        state = self.trade()
        restored = decode_save(json.loads(encode_save(state)))
        self.assertEqual(step_days(restored, 10), step_days(step_days(state, 3), 7))
        state = set_paused(state, False)
        self.assertEqual(advance_elapsed(state, 9000), advance_elapsed(advance_elapsed(state, 3000), 6000))

    def test_partial_consumption_fixed_point(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['economic_actors'][self.house]['stocks']['FLOUR'] = 500001
        record = step_days(create_state(scenario, 'ALBA'))['actors'][self.house]
        self.assertEqual(record['consumed']['FLOUR'], 500001)
        self.assertEqual(record['unmet']['FLOUR'], 499999)

    def test_tampered_actor_ledgers_rejected(self):
        for field in ('stocks','bought','sold','paid','received','consumed','unmet','last_consumed'):
            state = self.trade()
            state['actors'][self.house][field]['FLOUR'] += 1
            self.assertTrue(validate_state(state), field)
        for value in (True, 10000.0, -1, 10001):
            state = copy.deepcopy(self.state)
            state['actors'][self.house]['cash'] = value
            self.assertTrue(validate_state(state))
        state = copy.deepcopy(self.state)
        state['actors'][self.house]['stocks']['UNKNOWN'] = 0
        self.assertTrue(validate_state(state))

    def test_invalid_actor_definitions_rejected(self):
        for field, value in (('province_id','UNKNOWN'),('cash',True),('cash',1.0),('cash',-1),('kind','bank'),('stocks',{'UNKNOWN':1}),('daily_consumption',{'FLOUR':True})):
            scenario = copy.deepcopy(self.scenario)
            scenario['economic_actors'][self.house][field] = value
            self.assertTrue(validate_scenario(scenario), (field,value))
        scenario = copy.deepcopy(self.scenario)
        scenario['economic_actors'][self.firm]['daily_consumption'] = {'FLOUR':1}
        self.assertTrue(validate_scenario(scenario))

    def test_legacy_scenarios_have_no_implicit_actors(self):
        for filename in ('synthetic-v2.json','synthetic-v3.json','diagnostic-market.json','diagnostic-market-curves.json'):
            state = create_state(load_json(ROOT / 'data/scenarios' / filename), 'ALBA')
            self.assertEqual(state['actors'], {})

    def test_world_goods_plus_consumption_are_conserved(self):
        def inventory(state, rid):
            return (sum(p[rid] for p in state['production']['stocks'].values())
                    + sum(v['stock'].get(rid,0) for v in state['market']['venues'].values())
                    + sum(a['stocks'][rid] + a['consumed'][rid] for a in state['actors'].values()))
        state = self.trade()
        state = self.trade(state, actor=self.firm, resource='GRAIN', side='sell')
        state = step_days(state, 8)
        for resource in self.scenario['resources']:
            rid = resource['id']
            delta = sum(p[rid] for p in state['production']['produced'].values()) - sum(p[rid] for p in state['production']['consumed'].values())
            self.assertEqual(inventory(state,rid), inventory(self.state,rid) + delta)
        self.assertEqual(self.money(state), self.money(self.state))
