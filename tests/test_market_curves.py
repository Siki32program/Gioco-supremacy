import copy
import json
import random
import unittest

from engine.core import create_state, step_days, validate_state, advance_elapsed, set_paused
from engine.directives import preview_day
from engine.market import trade, quote_trade, marginal_prices, inventory_value_numerator
from engine.persistence import encode_save, decode_save
from engine.transport import dispatch
from tools.validate_scenario import ROOT, load_json, validate_scenario


class MarketCurveTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/diagnostic-market-curves.json')
        self.state = create_state(self.scenario, 'ALBA', 42)
        self.good = self.scenario['local_market']['venues']['ALBA_NORD']['goods']['GRAIN']

    def quote(self, state=None, side='buy', quantity=15000000, resource='GRAIN'):
        return quote_trade(state or self.state, 'ALBA_NORD', resource, side, quantity)

    def trade(self, state=None, side='buy', quantity=15000000, expected=None, resource='GRAIN'):
        return trade(state or self.state, 'ALBA_NORD', resource, side, quantity, expected)

    def test_initial_market_and_monotone_prices(self):
        self.assertEqual(marginal_prices(self.good, 20000000), {'buy':200,'sell':200,'pressure':'balanced','shortage':0,'surplus':0})
        for stock in (0, 1, 9999999, 10000000, 20000000, 30000000, 30000001, 100000000):
            prices = marginal_prices(self.good, stock)
            self.assertGreaterEqual(prices['buy'], prices['sell'])
        self.assertEqual(marginal_prices(self.good, 10000000)['buy'], 400)
        self.assertEqual(marginal_prices(self.good, 10000000)['sell'], 200)
        self.assertEqual(marginal_prices(self.good, 30000000)['buy'], 200)
        self.assertEqual(marginal_prices(self.good, 30000000)['sell'], 100)

    def test_buy_across_band_integrates_not_initial_price(self):
        q = self.quote()
        self.assertEqual(q['cost'], 4000)  # 10t at 2 SOL, 5t at 4 SOL
        self.assertEqual(q['stock_after'], 5000000)
        self.assertEqual(q['prices_after']['pressure'], 'scarcity')
        self.assertEqual(q['prices_after']['buy'], 400)
        self.assertEqual(q['prices_after']['shortage'], 5000000)
        state = self.trade(expected=q['cost'])
        self.assertEqual(state['market']['cash']['ALBA'], 96000)
        self.assertEqual(validate_state(state), [])

    def test_sell_across_band_reduces_price_and_payout(self):
        q = self.quote(side='sell', quantity=20000000)
        self.assertEqual(q['cost'], 3000)  # 10t at 2 SOL, 10t at 1 SOL
        self.assertEqual(q['prices_after']['sell'], 100)
        self.assertEqual(q['prices_after']['pressure'], 'surplus')
        self.assertEqual(q['prices_after']['surplus'], 10000000)
        state = self.trade(side='sell', quantity=20000000, expected=q['cost'])
        self.assertEqual(state['market']['cash']['ALBA'], 103000)
        self.assertEqual(validate_state(state), [])

    def test_order_crosses_both_thresholds(self):
        state = self.trade(side='sell', quantity=20000000)
        # Stock 40 -> 5: 10 at 1, 20 at 2, 5 at 4 SOL.
        self.assertEqual(self.quote(state, quantity=35000000)['cost'], 7000)
        self.assertEqual(validate_state(self.trade(state, quantity=35000000)), [])

    def test_buy_sell_round_trip_has_zero_profit_even_after_price_changes(self):
        state = self.trade()
        state = self.trade(state, side='sell')
        self.assertEqual(state['market']['cash'], self.state['market']['cash'])
        self.assertEqual(state['market']['venues']['ALBA_NORD']['stock'], self.state['market']['venues']['ALBA_NORD']['stock'])
        self.assertEqual(state['production'], self.state['production'])
        self.assertEqual(validate_state(state), [])

    def test_sell_buy_round_trip_has_zero_profit(self):
        state = self.trade(side='sell', quantity=35000000)
        state = self.trade(state, quantity=35000000)
        self.assertEqual(state['market']['cash'], self.state['market']['cash'])
        self.assertEqual(state['production'], self.state['production'])

    def test_partition_invariance_including_crossing_bands(self):
        bulk = self.trade()
        split = self.trade(quantity=3000000)
        split = self.trade(split, quantity=8000000)
        split = self.trade(split, quantity=4000000)
        self.assertEqual(split, bulk)
        bulk = self.trade(side='sell', quantity=35000000)
        split = self.trade(side='sell', quantity=15000000)
        split = self.trade(split, side='sell', quantity=20000000)
        self.assertEqual(split, bulk)

    def test_pure_quote_and_no_clock_rng_mutation(self):
        before = encode_save(self.state)
        self.assertEqual(self.quote(), self.quote())
        self.assertEqual(encode_save(self.state), before)
        state = self.trade()
        for key in ('clock','rng','supply','directives','transport'):
            self.assertEqual(state[key], self.state[key])

    def test_rounded_micro_trades_cannot_create_money(self):
        for side in ('buy', 'sell'):
            with self.assertRaises(ValueError):
                self.quote(side=side, quantity=1)
            with self.assertRaises(ValueError):
                self.trade(side=side, quantity=1)
        state = self.trade(quantity=5000)
        self.assertEqual(self.state['market']['cash']['ALBA'] - state['market']['cash']['ALBA'], 1)
        self.assertEqual(self.trade(state, side='sell', quantity=5000)['market']['cash'], self.state['market']['cash'])

    def test_round_only_after_integrating_all_bands(self):
        scenario = copy.deepcopy(self.scenario)
        good = scenario['local_market']['venues']['ALBA_NORD']['goods']['GRAIN']
        good['stock'] = 1001000
        good['pricing']['scarcity_below'] = 1000000
        state = create_state(scenario, 'ALBA')
        # 1000 micro-units * 200 + 2000 * 400 = 1,000,000: exactly one cent.
        self.assertEqual(self.quote(state, quantity=3000)['cost'], 1)
        self.assertEqual(validate_state(self.trade(state, quantity=3000)), [])

    def test_stale_quote_guard_rejects_without_mutation(self):
        q = self.quote()
        state = self.trade(quantity=1000000)
        before = copy.deepcopy(state)
        with self.assertRaises(ValueError):
            self.trade(state, expected=q['cost'])
        self.assertEqual(state, before)
        for cost in (True, 4000.0, -1, '4000'):
            with self.subTest(cost=cost), self.assertRaises(ValueError):
                self.trade(expected=cost)

    def test_current_quote_executes_exact_total(self):
        q = self.quote()
        state = self.trade(expected=q['cost'])
        self.assertEqual(self.state['market']['cash']['ALBA'] - state['market']['cash']['ALBA'], q['cost'])

    def test_finite_stock_and_cash_no_partial_fill(self):
        with self.assertRaises(ValueError):
            self.quote(quantity=21000000)
        for side in ('buy','sell'):
            scenario = copy.deepcopy(self.scenario)
            if side == 'buy':
                scenario['local_market']['country_cash']['ALBA'] = 3999
            else:
                scenario['local_market']['venues']['ALBA_NORD']['cash'] = 2999
            state = create_state(scenario, 'ALBA')
            quantity = 15000000 if side == 'buy' else 20000000
            q = self.quote(state, side=side, quantity=quantity)
            self.assertFalse(q['executable'])
            snapshot = copy.deepcopy(state)
            with self.assertRaises(ValueError):
                self.trade(state, side=side, quantity=quantity)
            self.assertEqual(state, snapshot)

    def test_seller_physical_stock_required(self):
        q = self.quote(side='sell', quantity=101000000)
        self.assertFalse(q['executable'])
        with self.assertRaises(ValueError):
            self.trade(side='sell', quantity=101000000)

    def test_prices_do_not_drift_or_restock_without_trades(self):
        state = self.trade()
        self.assertEqual(step_days(state, 365)['market'], state['market'])
        self.assertEqual(self.quote(step_days(state, 365), quantity=1000000), self.quote(state, quantity=1000000))

    def test_save_resume_transport_production_and_forecast(self):
        state = self.trade()
        state = dispatch(state, 'ALBA_NORD', 'ALBA_SUD', 'GRAIN', 2)
        before = encode_save(state)
        preview_day(state)
        self.assertEqual(encode_save(state), before)
        restored = decode_save(json.loads(before))
        self.assertEqual(self.quote(restored, quantity=1000000), self.quote(state, quantity=1000000))
        self.assertEqual(step_days(restored, 30), step_days(state, 30))
        self.assertEqual(validate_state(step_days(state, 30)), [])

    def test_realtime_partition_is_deterministic(self):
        state = set_paused(self.trade(), False)
        self.assertEqual(advance_elapsed(state, 9000), advance_elapsed(advance_elapsed(state, 3000), 6000))

    def test_invalid_curves_and_types_rejected(self):
        for key, value in (('scarcity_below', True), ('scarcity_below', 0), ('surplus_above', 10000000), ('scarcity_price', 199), ('surplus_price', 201), ('scarcity_price', 400.0)):
            scenario = copy.deepcopy(self.scenario)
            scenario['local_market']['venues']['ALBA_NORD']['goods']['GRAIN']['pricing'][key] = value
            with self.subTest(key=key, value=value):
                self.assertTrue(validate_scenario(scenario))
        scenario = copy.deepcopy(self.scenario)
        del scenario['local_market']['venues']['ALBA_NORD']['goods']['GRAIN']['pricing']
        self.assertTrue(validate_scenario(scenario))

    def test_invalid_quote_commands(self):
        for value in (True, 1.0, None, [], 0, -1):
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.quote(quantity=value)
        for args in (('NO','GRAIN','buy'), ('ALBA_NORD','NO','buy'), ('ALBA_NORD','GRAIN','gift'), ([], 'GRAIN','buy')):
            with self.assertRaises(ValueError):
                quote_trade(self.state, *args, 1000000)

    def test_foreign_permissions_and_same_rules_for_selected_bruma(self):
        scenario = copy.deepcopy(self.scenario)
        scenario['local_market']['venues']['BRUMA_CENTRO'] = copy.deepcopy(scenario['local_market']['venues']['ALBA_NORD'])
        alba = create_state(scenario, 'ALBA')
        with self.assertRaises(ValueError):
            quote_trade(alba, 'BRUMA_CENTRO', 'GRAIN', 'buy', 15000000)
        bruma = create_state(scenario, 'BRUMA')
        self.assertEqual(quote_trade(bruma, 'BRUMA_CENTRO', 'GRAIN', 'buy', 15000000)['cost'], 4000)
        self.assertEqual(validate_state(trade(bruma, 'BRUMA_CENTRO', 'GRAIN', 'buy', 15000000)), [])

    def test_equal_price_bands_reduce_to_fixed_price(self):
        good = copy.deepcopy(self.good)
        good['pricing']['scarcity_price'] = good['pricing']['surplus_price'] = good['price']
        for stock in (0, 100, 5000000, 10000000, 40000000):
            self.assertEqual(inventory_value_numerator(good, stock), stock * good['price'])
            self.assertEqual(marginal_prices(good, stock)['buy'], good['price'])

    def test_tampered_cash_and_inventory_rejected(self):
        state = self.trade()
        state['market']['cash']['ALBA'] += 1
        self.assertTrue(validate_state(state))
        state = self.trade()
        state['market']['venues']['ALBA_NORD']['stock']['GRAIN'] += 5000
        self.assertTrue(validate_state(state))
        state = self.trade()
        # Incorrect old flat-price accounting cannot pass the new validator.
        state['market']['cash']['ALBA'] += 1000
        state['market']['venues']['ALBA_NORD']['cash'] -= 1000
        self.assertTrue(validate_state(state))

    def test_old_fixed_scenarios_keep_their_contract(self):
        state = create_state(load_json(ROOT / 'data/scenarios/diagnostic-market.json'), 'ALBA')
        self.assertEqual(self.quote(state)['cost'], 3000)
        self.assertEqual(self.trade(state)['market']['cash']['ALBA'], 97000)

    def test_seeded_trades_preserve_money_and_physical_ledger(self):
        rng = random.Random(42)
        state = self.state
        executed = 0
        for _ in range(60):
            rid = rng.choice(['GRAIN','FLOUR','ENERGY'])
            side = rng.choice(['buy','sell'])
            quantity = rng.randint(1, 10) * 1000000
            try:
                state = self.trade(state, side=side, quantity=quantity, resource=rid)
                executed += 1
            except ValueError:
                pass
            self.assertEqual(validate_state(state), [])
            self.assertEqual(state['market']['cash']['ALBA'] + state['market']['venues']['ALBA_NORD']['cash'], 150000)
            for resource in ('GRAIN','FLOUR','ENERGY'):
                before = self.state['production']['stocks']['ALBA_NORD'][resource] + self.state['market']['venues']['ALBA_NORD']['stock'][resource]
                after = state['production']['stocks']['ALBA_NORD'][resource] + state['market']['venues']['ALBA_NORD']['stock'][resource]
                self.assertEqual(before, after)
        self.assertGreater(executed, 10)
