import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler


class DistributionWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start()
        cls.server=DiagnosticServer(('127.0.0.1',0), 'diagnostic-public-distribution.json');cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
        cls.base=f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()

    def test_default_scarcity_preview_relief_checkpoint(self):
        self.assertEqual(self.state()['scenario']['schema_version'],13)
        self.command(action='step',days=30);self.command(action='step',days=4)
        before=self.state();status,raw,_=self.call('/api/preview');self.assertEqual(status,200)
        p=json.loads(raw)['preview'];self.assertEqual(p['distributions']['ALBA_FOOD']['spent'],5)
        self.assertEqual(p['actors']['ALBA_HOUSEHOLDS']['public_aid']['FLOUR'],500000)
        self.assertEqual(before,self.state())
        state=self.command(action='step',days=1)
        self.assertEqual(state['ministries']['ALBA_FOOD']['stocks']['FLOUR'],500000)
        self.assertEqual(state['treasury']['ALBA']['distribution_paid'],5)
        status,saved,_=self.call('/api/export');self.assertEqual(status,200)
        self.command(action='step',days=10)
        status,raw,_=self.call('/api/import',json.loads(saved));self.assertEqual(status,200)
        self.assertEqual(json.loads(raw),state)

    def test_no_policy_override_or_fabricated_aid(self):
        before=self.state()
        for data in ({'action':'distribution_budget','budget':999999},{'action':'public_aid','amount':1000000}):
            status,_,_=self.call('/api/command',data);self.assertEqual(status,400);self.assertEqual(before,self.state())
        self.command(action='step',days=30);state=self.command(action='step',days=10)
        self.assertEqual(state['distributions']['ALBA_FOOD']['distributed']['FLOUR'],900000)
        self.assertEqual(state['ministries']['ALBA_FOOD']['stocks']['FLOUR'],100000)
        self.assertEqual(state['treasury']['ALBA']['cash'],state['treasury']['ALBA']['wage_tax_received']+state['treasury']['ALBA']['receipts_tax_received']-state['treasury']['ALBA']['procurement_paid']-state['treasury']['ALBA']['distribution_paid'])
