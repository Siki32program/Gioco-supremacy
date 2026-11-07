"""HTTP regression against the new default, plus old-fixture adapter coverage elsewhere."""
import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer, Handler


class EnterpriseWebTests(unittest.TestCase):
    call = helpers.BrowserAdapterTests.call
    state = helpers.BrowserAdapterTests.state
    command = helpers.BrowserAdapterTests.command
    setUp = helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging = patch.object(Handler, 'log_message')
        cls.logging.start()
        cls.server = DiagnosticServer(('127.0.0.1', 0), 'diagnostic-enterprise-trading.json')
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        cls.logging.stop()

    def test_default_preview_purchase_sale_checkpoint(self):
        before = self.state()
        self.assertEqual(before['scenario']['schema_version'],10)
        status,raw,_ = self.call('/api/preview')
        self.assertEqual(status,200)
        p = json.loads(raw)['preview']['actors']['ALBA_ENTERPRISE']
        self.assertEqual(p['firm_sold']['FLOUR'],3000000)
        self.assertEqual(p['firm_received']['FLOUR'],1050)
        self.assertEqual(before,self.state())
        state = self.command(action='step',days=2)
        self.assertEqual(state['actors']['ALBA_ENTERPRISE']['firm_bought']['GRAIN'],5000000)
        status,save,_ = self.call('/api/export')
        self.assertEqual(status,200)
        self.command(action='step',days=10)
        status,raw,_ = self.call('/api/import',json.loads(save))
        self.assertEqual(status,200)
        self.assertEqual(json.loads(raw),state)

    def test_no_policy_edit_and_no_fabricated_restock(self):
        before = self.state()
        status,_,_ = self.call('/api/command',{'action':'enterprise_budget','actor_id':'ALBA_ENTERPRISE','daily_budget':999999})
        self.assertEqual(status,400)
        self.assertEqual(before,self.state())
        state = self.command(action='step',days=30)
        firm = state['actors']['ALBA_ENTERPRISE']
        self.assertEqual(firm['last_firm_bought']['GRAIN'],0)
        self.assertLessEqual(firm['firm_bought']['GRAIN'],20000000)
        self.assertEqual(state['market']['cash'],before['market']['cash'])
