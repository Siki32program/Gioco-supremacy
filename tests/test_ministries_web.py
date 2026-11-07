import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer, Handler


class MinistryWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start()
        cls.server=DiagnosticServer(('127.0.0.1',0), 'diagnostic-ministerial-procurement.json')
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
        cls.base=f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()

    def test_default_preview_delivery_checkpoint_and_reconcile(self):
        before=self.state();self.assertEqual(before['scenario']['schema_version'],12)
        status,raw,_=self.call('/api/preview');self.assertEqual(status,200)
        p=json.loads(raw)['preview']
        self.assertEqual(p['ministries']['ALBA_FOOD']['spent'],35)
        self.assertEqual(p['ministries']['ALBA_FOOD']['stocks_delta']['FLOUR'],100000)
        self.assertEqual(before,self.state())
        state=self.command(action='step',days=1)
        self.assertEqual(state['ministries']['ALBA_FOOD']['stocks']['FLOUR'],100000)
        self.assertEqual(state['treasury']['ALBA']['procurement_paid'],35)
        status,save,_=self.call('/api/export');self.assertEqual(status,200)
        self.command(action='step',days=10)
        status,raw,_=self.call('/api/import',json.loads(save));self.assertEqual(status,200)
        self.assertEqual(json.loads(raw),state)

    def test_no_budget_override_teleport_or_generic_transfer(self):
        before=self.state()
        for data in ({'action':'ministry_budget','ministry_id':'ALBA_FOOD','budget':999999},
                     {'action':'treasury_spend','amount':100},
                     {'action':'public_delivery','resource_id':'FLOUR','amount':1000000}):
            status,_,_=self.call('/api/command',data);self.assertEqual(status,400)
            self.assertEqual(self.state(),before)
        state=self.command(action='step',days=30)
        self.assertLessEqual(state['ministries']['ALBA_FOOD']['stocks']['FLOUR'],1000000)
        self.assertEqual(state['treasury']['ALBA']['cash'],
                         state['treasury']['ALBA']['wage_tax_received']+state['treasury']['ALBA']['receipts_tax_received']
                         -state['treasury']['ALBA']['procurement_paid'])
        self.assertEqual(before['market']['cash'],state['market']['cash'])
