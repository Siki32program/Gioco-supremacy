import copy
import json
import unittest

from engine.core import create_state, step_days, validate_state
from engine.directives import preview_day
from engine.market import trade
from engine.persistence import encode_save, decode_save
from engine.transport import dispatch
from tools.validate_scenario import ROOT, load_json, validate_scenario


class MarketTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/diagnostic-market.json')
        self.state = create_state(self.scenario, 'ALBA', 42)

    def trade(self, state=None, side='buy', quantity=1000000, resource='GRAIN', province='ALBA_NORD'):
        return trade(state or self.state, province, resource, side, quantity)

    def test_buy_conserves_money_and_goods_without_time_or_rng(self):
        before = copy.deepcopy(self.state)
        state = self.trade()
        self.assertEqual(self.state, before)
        self.assertEqual(state['market']['cash']['ALBA'], 99800)
        self.assertEqual(state['market']['venues']['ALBA_NORD']['cash'], 50200)
        self.assertEqual(state['market']['venues']['ALBA_NORD']['stock']['GRAIN'], 19000000)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['GRAIN'], 101000000)
        for key in ('rng', 'clock', 'supply', 'transport', 'directives'):
            self.assertEqual(state[key], before[key])
        self.assertEqual(validate_state(state), [])

    def test_sell_and_round_trip_have_no_arbitrage(self):
        state = self.trade(self.trade(), side='sell')
        self.assertEqual(state['market']['cash'], self.state['market']['cash'])
        self.assertEqual(state['production'], self.state['production'])
        self.assertEqual(validate_state(state), [])

    def test_fractional_exact_settlement(self):
        state = self.trade(quantity=5000)
        self.assertEqual(state['market']['cash']['ALBA'], 99999)

    def test_rejects_rounding_without_mutation(self):
        snapshot = copy.deepcopy(self.state)
        with self.assertRaises(ValueError):
            self.trade(quantity=1)
        self.assertEqual(snapshot, self.state)

    def test_invalid_commands(self):
        for value in (True, 1.0, '1000000', 0, -1, None):
            with self.subTest(quantity=value), self.assertRaises(ValueError):
                self.trade(quantity=value)
        for kwargs in ({'side':'gift'}, {'resource':'UNKNOWN'}, {'province':'ALBA_SUD'}, {'province':[]}, {'resource':True}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                self.trade(**kwargs)

    def test_no_partial_fill_or_unlimited_stock(self):
        with self.assertRaises(ValueError):
            self.trade(quantity=21000000)
        state = self.trade(quantity=20000000)
        with self.assertRaises(ValueError):
            self.trade(state)
        self.assertEqual(step_days(state, 30)['market'], state['market'])

    def test_buyer_cash_is_finite(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['local_market']['country_cash']['ALBA'] = 199
        state = create_state(scenario, 'ALBA')
        with self.assertRaises(ValueError):
            self.trade(state)

    def test_counterparty_cash_and_seller_stock_are_finite(self):
        with self.assertRaises(ValueError):
            self.trade(side='sell', quantity=101000000)
        scenario = copy.deepcopy(self.scenario)
        scenario['local_market']['venues']['ALBA_NORD']['cash'] = 199
        with self.assertRaises(ValueError):
            self.trade(create_state(scenario, 'ALBA'), side='sell')

    def test_foreign_market_permission(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['local_market']['venues']['BRUMA_CENTRO'] = copy.deepcopy(scenario['local_market']['venues']['ALBA_NORD'])
        state = create_state(scenario, 'ALBA')
        with self.assertRaises(ValueError):
            self.trade(state, province='BRUMA_CENTRO')
        # Same finite balances, prices and accounting when Bruma is selected.
        state = self.trade(create_state(scenario, 'BRUMA'), province='BRUMA_CENTRO')
        self.assertEqual(state['market']['cash']['BRUMA'], 99800)

    def test_save_resume_production_transport_and_preview(self):
        state = self.trade(quantity=2000000)
        state = dispatch(state, 'ALBA_NORD', 'ALBA_SUD', 'GRAIN', 2)
        saved = encode_save(state)
        self.assertEqual(preview_day(state)['stocks_delta']['ALBA_NORD']['FLOUR'], 4000000)
        self.assertEqual(encode_save(state), saved)
        restored = decode_save(json.loads(saved))
        self.assertEqual(step_days(restored, 30), step_days(state, 30))
        self.assertEqual(validate_state(step_days(state, 30)), [])

    def test_tampered_ledgers_and_balances_rejected(self):
        for key in ('cash', 'stock', 'bought', 'sold'):
            state = self.trade()
            venue = state['market']['venues']['ALBA_NORD']
            if key == 'cash':
                venue[key] += 1
            else:
                venue[key]['GRAIN'] += 1
            self.assertTrue(validate_state(state), key)
        for value in (True, 100000.0, -1):
            state = copy.deepcopy(self.state)
            state['market']['cash']['ALBA'] = value
            self.assertTrue(validate_state(state))
        state = copy.deepcopy(self.state)
        state['production']['stocks']['ALBA_NORD']['GRAIN'] += 1
        self.assertTrue(validate_state(state))

    def test_bad_definition_rejected(self):
        for field, value in (('price', True), ('price', 0), ('price', 2.0), ('stock', -1)):
            scenario = copy.deepcopy(self.scenario)
            scenario['local_market']['venues']['ALBA_NORD']['goods']['GRAIN'][field] = value
            self.assertTrue(validate_scenario(scenario))
        for key in ('country_cash', 'venues'):
            scenario = copy.deepcopy(self.scenario)
            scenario['local_market'][key]['UNKNOWN'] = copy.deepcopy(next(iter(scenario['local_market'][key].values())))
            self.assertTrue(validate_scenario(scenario))

    def test_legacy_scenarios_have_no_implicit_cash_or_market(self):
        for filename in ('synthetic-v2.json', 'synthetic-v3.json', 'diagnostic-directives.json'):
            state = create_state(load_json(ROOT / 'data/scenarios' / filename), 'ALBA')
            self.assertEqual(state['market']['venues'], {})
            self.assertEqual(set(state['market']['cash'].values()), {0})

    def test_wrong_ids_or_types_in_state_rejected(self):
        for key in ('stock', 'bought', 'sold'):
            state = copy.deepcopy(self.state)
            state['market']['venues']['ALBA_NORD'][key]['UNKNOWN'] = 0
            self.assertTrue(validate_state(state))
        state = copy.deepcopy(self.state)
        state['market']['venues']['UNKNOWN'] = copy.deepcopy(state['market']['venues']['ALBA_NORD'])
        self.assertTrue(validate_state(state))

    def test_selling_inputs_stops_production_buying_restores_it(self):
        state = self.trade(side='sell', quantity=100000000)
        stopped = step_days(state)
        self.assertEqual(stopped['production']['last_day_batches']['ALBA_NORD']['MILLING'], 0)
        state = self.trade(stopped, quantity=5000000)
        projected = preview_day(state)
        self.assertEqual(projected['manufacturing']['ALBA_NORD']['MILLING'], 5)
        self.assertEqual(validate_state(step_days(state)), [])

    def test_multiple_venues_share_one_country_account(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['local_market']['venues']['ALBA_SUD'] = copy.deepcopy(scenario['local_market']['venues']['ALBA_NORD'])
        state = create_state(scenario, 'ALBA')
        state = self.trade(self.trade(state), province='ALBA_SUD')
        self.assertEqual(state['market']['cash']['ALBA'], 99600)
        self.assertEqual(validate_state(state), [])
        state['market']['cash']['BRUMA'] += 1
        self.assertTrue(validate_state(state))
