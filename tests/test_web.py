import copy
import http.cookiejar
import json
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, build_opener, HTTPCookieProcessor
from unittest.mock import patch

from engine.core import create_state
from engine.persistence import encode_save
from tools.validate_scenario import parse_json
from web.server import DiagnosticServer, Handler


class BrowserAdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.logging = patch.object(Handler, 'log_message')
        cls.logging.start()
        cls.server = DiagnosticServer(('127.0.0.1', 0), 'diagnostic-household-purchases.json')
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        cls.logging.stop()

    def setUp(self):
        self.jar = http.cookiejar.CookieJar()
        self.client = build_opener(HTTPCookieProcessor(self.jar))

    def call(self, path='/api/state', body=None, headers=None, client=None):
        h = {'Content-Type': 'application/json', 'X-Regno-Client': 'diagnostic-v1'}
        h.update(headers or {})
        data = body.encode() if isinstance(body, str) else json.dumps(body).encode() if body is not None else None
        request = Request(self.base + path, data=data, headers=h)
        try:
            response = (client or self.client).open(request, timeout=5)
        except HTTPError as error:
            response = error
        with response:
            raw = response.read().decode()
            return response.status, raw, response.headers

    def state(self):
        return json.loads(self.call()[1])

    def command(self, **body):
        status, raw, _ = self.call('/api/command', body)
        self.assertEqual(status, 200, raw)
        return json.loads(raw)

    def test_essential_purchases_preview_step_and_checkpoint(self):
        self.command(action='step',days=2)
        before = self.call('/api/export')[1]
        status, raw, _ = self.call('/api/preview')
        self.assertEqual(status,200,raw)
        household = json.loads(raw)['preview']['actors']['ALBA_HOUSEHOLDS']
        self.assertEqual(household['auto_bought']['FLOUR'],1000000)
        self.assertEqual(household['auto_paid']['FLOUR'],350)
        self.assertEqual(household['consumed']['FLOUR'],1000000)
        self.assertEqual(household['unmet_delta']['FLOUR'],0)
        self.assertEqual(self.call('/api/export')[1],before)
        state = self.command(action='step',days=1)
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['auto_paid']['FLOUR'],350)
        saved = json.loads(self.call('/api/export')[1])
        self.command(action='step',days=5)
        status, raw, _ = self.call('/api/import',saved)
        self.assertEqual(status,200,raw)
        self.assertEqual(json.loads(raw),state)

    def test_essential_purchase_exhaustion_and_no_policy_mutation_command(self):
        before = self.state()
        status, _, _ = self.call('/api/command',{'action':'household_budget','actor_id':'ALBA_HOUSEHOLDS','daily_budget':99999})
        self.assertEqual(status,400)
        self.assertEqual(self.state(),before)
        state = self.command(action='step',days=13)
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['auto_bought']['FLOUR'],10000000)
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['last_auto_status']['FLOUR'],'limited')
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['unmet']['FLOUR'],1000000)
        self.assertEqual(state['market']['cash'],before['market']['cash'])

    def test_wages_labor_and_household_purchase_survive_checkpoint(self):
        before = self.state()
        exported = self.call('/api/export')[1]
        status, raw, _ = self.call('/api/preview')
        self.assertEqual(status, 200, raw)
        household = json.loads(raw)['preview']['actors']['ALBA_HOUSEHOLDS']
        self.assertEqual(household['wages_received'], 500)
        self.assertEqual(household['labor_supplied'], 5)
        self.assertEqual(self.call('/api/export')[1], exported)
        state = self.command(action='step',days=1)
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['cash'], 10500)
        self.assertEqual(state['actors']['ALBA_ENTERPRISE']['cash'], 19450)
        self.assertEqual(state['market']['cash'], before['market']['cash'])
        state = self.command(action='trade',province_id='ALBA_NORD',resource_id='FLOUR',side='buy',quantity=1000000,actor_id='ALBA_HOUSEHOLDS')
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['cash'], 10150)
        saved = json.loads(self.call('/api/export')[1])
        self.command(action='reset')
        status, raw, _ = self.call('/api/import', saved)
        self.assertEqual(status, 200, raw)
        self.assertEqual(json.loads(raw), state)

    def test_suspended_contract_produces_no_income_or_labor(self):
        self.command(action='directive',province_id='ALBA_NORD',kind='manufacturing',line_id='MILLING',enabled=False,priority=3)
        state = self.command(action='step',days=1)
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['wages_received'], 0)
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['last_labor_supplied'], 0)
        self.assertEqual(state['actors']['ALBA_ENTERPRISE']['cash'], 20000)

    def test_enterprise_preview_settlement_and_checkpoint(self):
        self.state()
        before = self.call('/api/export')[1]
        status, raw, _ = self.call('/api/preview')
        self.assertEqual(status, 200, raw)
        private = json.loads(raw)['preview']['actors']['ALBA_ENTERPRISE']
        self.assertEqual(private['cash_delta'], -550)
        self.assertEqual(private['wages_paid'], 500)
        self.assertEqual(private['production_produced']['FLOUR'], 4000000)
        self.assertEqual(self.call('/api/export')[1], before)
        state = self.command(action='step', days=1)
        self.assertEqual(state['actors']['ALBA_SERVICES']['cash'], 50)
        state = self.command(action='trade',province_id='ALBA_NORD',resource_id='FLOUR',side='sell',quantity=1000000,actor_id='ALBA_ENTERPRISE')
        exported = json.loads(self.call('/api/export')[1])
        self.command(action='reset')
        status, raw, _ = self.call('/api/import', exported)
        self.assertEqual(status, 200, raw)
        self.assertEqual(json.loads(raw), state)

    def test_actor_quote_trade_and_checkpoint(self):
        before = self.state()
        body = {'province_id':'ALBA_NORD','resource_id':'FLOUR','side':'buy','quantity':1000000,'actor_id':'ALBA_HOUSEHOLDS'}
        status, raw, _ = self.call('/api/quote', body)
        self.assertEqual(status, 200, raw)
        quote = json.loads(raw)['quote']
        self.assertEqual(self.state(), before)
        state = self.command(action='trade', **body, expected_cost=quote['cost'])
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['cash'], 9650)
        self.assertEqual(state['market']['cash'], before['market']['cash'])
        exported = json.loads(self.call('/api/export')[1])
        self.command(action='step', days=4)
        status, raw, _ = self.call('/api/import', exported)
        self.assertEqual(status, 200, raw)
        self.assertEqual(json.loads(raw), state)

    def test_actor_wrong_province_rejected_and_consumption_visible(self):
        before = self.state()
        body = {'province_id':'ALBA_NORD','resource_id':'FLOUR','side':'buy','quantity':1000000,'actor_id':'BRUMA_HOUSEHOLDS'}
        status, _, _ = self.call('/api/command', {'action':'trade', **body})
        self.assertEqual(status, 400)
        self.assertEqual(self.state(), before)
        state = self.command(action='step', days=4)
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['unmet']['FLOUR'], 0)
        self.assertEqual(state['actors']['ALBA_HOUSEHOLDS']['auto_bought']['FLOUR'], 2000000)

    def test_market_quote_is_pure_and_matches_settlement(self):
        self.state()
        before = self.call('/api/export')[1]
        body = {'province_id':'ALBA_NORD','resource_id':'GRAIN','side':'buy','quantity':15000000}
        status, raw, _ = self.call('/api/quote', body)
        self.assertEqual(status, 200, raw)
        reply = json.loads(raw)
        self.assertEqual(reply['quote']['cost'], 4000)
        self.assertEqual(self.call('/api/export')[1], before)
        state = self.command(action='trade', **body, expected_cost=reply['quote']['cost'])
        self.assertEqual(state['market']['cash']['ALBA'], 96000)

    def test_market_stale_quote_rejected_atomically(self):
        self.state()
        body = {'province_id':'ALBA_NORD','resource_id':'GRAIN','side':'buy','quantity':15000000}
        quote = json.loads(self.call('/api/quote', body)[1])['quote']
        self.command(action='trade', province_id='ALBA_NORD',resource_id='GRAIN',side='buy',quantity=1000000)
        before = self.call('/api/export')[1]
        status, _, _ = self.call('/api/command', {'action':'trade', **body, 'expected_cost':quote['cost']})
        self.assertEqual(status, 400)
        self.assertEqual(self.call('/api/export')[1], before)
        for cost in (None, True, 4000.0):
            status, _, _ = self.call('/api/command', {'action':'trade', **body, 'expected_cost':cost})
            self.assertEqual(status, 400)

    def test_market_quote_errors_and_permissions_are_pure(self):
        before = self.state()
        base = {'province_id':'ALBA_NORD','resource_id':'GRAIN','side':'buy','quantity':15000000}
        for body in ({**base,'extra':True}, {**base,'province_id':'BRUMA_CENTRO'}, {**base,'quantity':1}, {**base,'quantity':21000000}, {**base,'quantity':True}):
            status, _, _ = self.call('/api/quote', body)
            self.assertEqual(status, 400)
            self.assertEqual(self.state(), before)
        status, _, _ = self.call('/api/quote', base, headers={'Origin':'https://untrusted.example'})
        self.assertEqual(status, 403)

    def test_market_trade_atomic_and_persistent(self):
        before = self.state()
        status, _, _ = self.call('/api/command', {'action':'trade', 'province_id':'ALBA_NORD', 'resource_id':'GRAIN', 'side':'buy', 'quantity':1})
        self.assertEqual(status, 400)
        self.assertEqual(self.state(), before)
        state = self.command(action='trade', province_id='ALBA_NORD', resource_id='GRAIN', side='buy', quantity=1000000)
        self.assertEqual(state['market']['cash']['ALBA'], 99800)
        exported = json.loads(self.call('/api/export')[1])
        self.command(action='reset')
        status, raw, _ = self.call('/api/import', exported)
        self.assertEqual(status, 200, raw)
        self.assertEqual(json.loads(raw), state)

    def test_assets_allowlist_and_security_headers(self):
        for path in ('/', '/style.css', '/app.js'):
            status, raw, headers = self.call(path)
            self.assertEqual(status, 200)
            self.assertIn('no-store', headers['Cache-Control'])
            self.assertEqual(headers['X-Content-Type-Options'], 'nosniff')
            self.assertNotIn('X-Frame-Options', headers)  # Preview iframe must work.
            self.assertTrue(raw)
        self.assertEqual(self.call('/../engine/core.py')[0], 404)
        self.assertEqual(self.call('/data/scenarios/synthetic-v1.json')[0], 404)

    def test_frontend_calls_same_origin_and_has_no_external_dependencies(self):
        script = self.call('/app.js')[1]
        self.assertNotIn('localhost', script)
        self.assertNotIn('127.0.0.1', script)
        self.assertNotIn('innerHTML', script)
        html = self.call('/')[1]
        self.assertIn('lang="it"', html)
        self.assertIn('Scenario sintetico', html)
        self.assertIn('aria-live="polite"', html)

    def test_paused_initial_state_and_session_cookie(self):
        status, raw, headers = self.call()
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(raw)['clock']['paused'])
        self.assertIn('HttpOnly', headers['Set-Cookie'])
        self.assertIn('SameSite=Strict', headers['Set-Cookie'])

    def test_sessions_are_isolated(self):
        self.command(action='step', days=1)
        other = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.assertEqual(json.loads(self.call(client=other)[1])['clock']['days_elapsed'], 0)
        self.assertEqual(self.state()['clock']['days_elapsed'], 1)

    def test_session_header_works_without_cookies_in_embedded_preview(self):
        cookie_free = build_opener()
        status, _, headers = self.call(client=cookie_free)
        token = headers['X-Regno-Session']
        self.assertEqual(status, 200)
        status, _, _ = self.call('/api/command', {'action':'step','days':1},
                                  {'X-Regno-Session':token}, client=cookie_free)
        self.assertEqual(status, 200)
        state = json.loads(self.call(headers={'X-Regno-Session':token}, client=cookie_free)[1])
        self.assertEqual(state['clock']['days_elapsed'], 1)

    def test_step_updates_production_and_reset(self):
        state = self.command(action='step', days=1)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['FLOUR'], 0)
        self.assertEqual(state['actors']['ALBA_ENTERPRISE']['stocks']['FLOUR'], 4000000)
        self.assertEqual(state['actors']['ALBA_ENTERPRISE']['operating_paid'], 50)
        self.assertEqual(state['actors']['ALBA_SERVICES']['cash'], 50)
        reset = self.command(action='reset')
        self.assertEqual(reset['clock']['days_elapsed'], 0)
        self.assertEqual(reset['production']['stocks']['ALBA_NORD']['FLOUR'], 0)

    def test_speed_and_real_time_tick(self):
        self.command(action='speed', speed=3)
        self.command(action='pause', paused=False)
        state = self.command(action='tick', elapsed_ms=1000)
        self.assertEqual(state['clock']['days_elapsed'], 1)
        status, _, _ = self.call('/api/command', {'action':'step','days':1})
        self.assertEqual(status, 400)
        self.command(action='pause', paused=True)
        frozen = self.command(action='tick', elapsed_ms=1000)
        self.assertEqual(frozen['clock']['days_elapsed'], 1)

    def test_command_limits_preserve_state(self):
        before = self.state()
        for body in ({'action':'step','days':31}, {'action':'step','days':True},
                     {'action':'tick','elapsed_ms':2001}, {'action':'speed','speed':0},
                     {'action':'pause','paused':'yes'}, {'action':'reset','extra':1}):
            self.assertEqual(self.call('/api/command', body)[0], 400)
            self.assertEqual(self.state(), before)

    def test_custom_header_required(self):
        self.assertEqual(self.call('/api/command', {'action':'reset'}, {'X-Regno-Client':''})[0], 403)

    def test_origin_checks(self):
        self.assertEqual(self.call('/api/command', {'action':'reset'}, {'Origin':'https://untrusted.example'})[0], 403)
        self.assertEqual(self.call('/api/command', {'action':'reset'}, {'Origin':self.base})[0], 200)
        # Proxied preview hosts are accepted without a hardcoded development allowlist.
        self.assertEqual(self.call('/api/command', {'action':'reset'},
                                  {'Host':'8000-preview.e2b.app', 'Origin':'https://8000-preview.e2b.app'})[0], 200)

    def test_wrong_content_type_and_oversize(self):
        self.assertEqual(self.call('/api/command', '{}', {'Content-Type':'text/plain'})[0], 415)
        self.assertEqual(self.call('/api/command', '{}', {'Content-Length':'1000001'})[0], 413)

    def test_malformed_duplicate_nonfinite_json(self):
        for text in ('{', '[]', '{"action":"reset","action":"pause"}', '{"x":NaN}'):
            self.assertEqual(self.call('/api/command', text)[0], 400)

    def test_export_and_import_roundtrip(self):
        expected = self.command(action='step', days=7)
        exported = self.call('/api/export')[1]
        self.command(action='step', days=20)
        status, raw, _ = self.call('/api/import', exported)
        self.assertEqual(status, 200, raw)
        self.assertEqual(json.loads(raw), expected)
        self.assertEqual(json.loads(self.call('/api/export')[1]), parse_json(exported))

    def test_bad_import_is_atomic(self):
        before = self.state()
        envelope = json.loads(self.call('/api/export')[1])
        envelope['state']['clock']['days_elapsed'] = 4
        self.assertEqual(self.call('/api/import', envelope)[0], 400)
        self.assertEqual(self.state(), before)

    def test_other_scenario_import_is_rejected(self):
        scenario = copy.deepcopy(self.server.scenario)
        scenario['name'] = 'Different scenario'
        raw = encode_save(create_state(scenario, 'ALBA')).decode()
        self.assertEqual(self.call('/api/import', raw)[0], 400)

    def test_expired_session_restarts_paused(self):
        self.command(action='step', days=1)
        token = next(iter(self.jar)).value
        with self.server.lock:
            self.server.sessions[token]['seen'] -= 3601
        self.assertEqual(self.state()['clock']['days_elapsed'], 0)
        self.assertTrue(self.state()['clock']['paused'])

    def test_dispatch_and_delivery_through_api(self):
        state=self.command(action='dispatch',origin='ALBA_NORD',destination='ALBA_SUD',resource='GRAIN',amount='5')
        self.assertEqual(state['transport']['orders'][0]['status'],'in_transit')
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['GRAIN'],95000000)
        state=self.command(action='step',days=2)
        self.assertEqual(state['transport']['orders'][0]['status'],'delivered')
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['GRAIN'],5000000)
        before=self.state()
        self.assertEqual(self.call('/api/command', {'action':'dispatch','origin':'ALBA_NORD','destination':'BRUMA_CENTRO','resource':'GRAIN','amount':'5'})[0],400)
        self.assertEqual(self.state(),before)

    def test_dispatch_requires_configured_route_resource_combination(self):
        state=self.command(action='dispatch',origin='ALBA_NORD',destination='ALBA_SUD',resource='ENERGY',amount='2',route_id='ALBA_GRID')
        self.assertEqual(state['transport']['orders'][0]['arrival_day'],1)
        self.assertEqual(state['transport']['orders'][0]['route_id'],'ALBA_GRID')
        before=self.state()
        self.assertEqual(self.call('/api/command',{'action':'dispatch','origin':'ALBA_NORD','destination':'ALBA_SUD','resource':'GRAIN','amount':'1','route_id':'ALBA_GRID'})[0],400)
        self.assertEqual(self.state(),before)

    def test_primary_supply_and_checkpoint_through_api(self):
        initial=self.state()
        self.assertEqual(initial['supply']['ALBA_IRON']['remaining'],30000000)
        state=self.command(action='step',days=1)
        self.assertEqual(state['supply']['ALBA_IRON']['extracted'],2000000)
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['ENERGY'],5600000)
        raw=self.call('/api/export')[1]
        self.command(action='step',days=30)
        self.assertEqual(self.state()['supply']['ALBA_IRON']['remaining'],0)
        status,restored,_=self.call('/api/import',raw)
        self.assertEqual(status,200)
        self.assertEqual(json.loads(restored),state)

    def test_directive_commands_and_preview_are_consistent(self):
        before=self.state()
        status,raw,_=self.call('/api/preview')
        self.assertEqual(status,200)
        result=json.loads(raw)
        self.assertEqual(result['state'],before)
        self.assertEqual(self.state(),before)
        self.assertEqual(result['preview']['manufacturing']['ALBA_NORD']['MILLING'],5)
        state=self.command(action='directive',province_id='ALBA_NORD',kind='manufacturing',line_id='SECOND_MILLING',enabled=True,priority=1)
        status,raw,_=self.call('/api/preview')
        self.assertEqual(status,200)
        projected=json.loads(raw)['preview']
        self.assertEqual(self.state(),state)
        self.assertEqual(projected['manufacturing']['ALBA_NORD']['SECOND_MILLING'],5)
        actual=self.command(action='step',days=1)
        self.assertEqual(actual['production']['last_day_batches'],projected['manufacturing'])
        exported=self.call('/api/export')[1]
        self.command(action='reset')
        self.assertEqual(self.call('/api/import',exported)[0],200)
        self.assertEqual(self.state(),actual)

    def test_invalid_directive_commands_are_atomic(self):
        before=self.state()
        base={'action':'directive','province_id':'ALBA_NORD','kind':'manufacturing','line_id':'MILLING','enabled':True,'priority':3}
        for field,value in [('priority',0),('priority',True),('province_id','BRUMA_CENTRO'),('kind','unknown'),('enabled',1)]:
            command=base.copy();command[field]=value
            self.assertEqual(self.call('/api/command',command)[0],400)
            self.assertEqual(self.state(),before)

    def test_unknown_endpoint(self):
        self.assertEqual(self.call('/api/unknown', {})[0], 404)


if __name__ == '__main__':
    unittest.main()
