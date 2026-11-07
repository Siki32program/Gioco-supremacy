import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer, Handler


class FiscalWebTests(unittest.TestCase):
    call = helpers.BrowserAdapterTests.call
    state = helpers.BrowserAdapterTests.state
    command = helpers.BrowserAdapterTests.command
    setUp = helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start()
        cls.server=DiagnosticServer(('127.0.0.1',0), 'diagnostic-fiscal-treasury.json')
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
        cls.base=f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()

    def test_default_forecast_gross_net_tax_and_checkpoint(self):
        before=self.state();self.assertEqual(before['scenario']['schema_version'],11)
        status,raw,_=self.call('/api/preview');self.assertEqual(status,200)
        p=json.loads(raw)['preview']
        self.assertEqual(p['treasury_delta']['ALBA']['cash'],104)
        self.assertEqual(p['actors']['ALBA_HOUSEHOLDS']['wage_tax_paid'],50)
        self.assertEqual(before,self.state())
        state=self.command(action='step',days=2)
        self.assertEqual(state['treasury']['ALBA']['cash'],210)
        self.assertEqual(state['actors']['ALBA_ENTERPRISE']['receipts_tax_paid'],105)
        status,save,_=self.call('/api/export');self.assertEqual(status,200)
        self.command(action='step',days=10)
        status,raw,_=self.call('/api/import',json.loads(save));self.assertEqual(status,200)
        self.assertEqual(json.loads(raw),state)

    def test_no_rate_change_spending_or_treasury_transfer_command(self):
        before=self.state()
        for command in ({'action':'tax_rate','wage_rate_bps':0},
                        {'action':'treasury_spend','amount':100},
                        {'action':'treasury_transfer','amount':100}):
            status,_,_=self.call('/api/command',command);self.assertEqual(status,400)
            self.assertEqual(before,self.state())
        state=self.command(action='step',days=30)
        self.assertEqual(state['market']['cash'],before['market']['cash'])
        self.assertEqual(state['treasury']['ALBA']['cash'],sum(a['wage_tax_paid']+a['receipts_tax_paid'] for a in state['actors'].values()))
