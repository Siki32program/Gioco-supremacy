import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler


class PublicFreightWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start()
        cls.server=DiagnosticServer(('127.0.0.1',0));cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
        cls.base=f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()

    def test_departure_preview_transit_save_and_delivery(self):
        self.assertEqual(self.state()['scenario']['schema_version'],14)
        self.command(action='step',days=1);before=self.state()
        status,raw,_=self.call('/api/preview');self.assertEqual(status,200)
        self.assertEqual(json.loads(raw)['preview']['public_freight']['departures'][0]['arrival_day'],4)
        self.assertEqual(before,self.state())
        state=self.command(action='step',days=1)
        self.assertEqual(state['ministries']['ALBA_SOUTH']['stocks']['FLOUR'],0)
        self.assertEqual(state['public_freight']['orders'][0]['status'],'in_transit')
        status,saved,_=self.call('/api/export');self.assertEqual(status,200)
        delivered=self.command(action='step',days=2)
        self.assertEqual(delivered['ministries']['ALBA_SOUTH']['stocks']['FLOUR'],100000)
        status,raw,_=self.call('/api/import',json.loads(saved));self.assertEqual(status,200)
        self.assertEqual(json.loads(raw),state)
        self.assertEqual(self.command(action='step',days=2),delivered)

    def test_no_public_teleport_or_budget_override_commands(self):
        before=self.state()
        for data in ({'action':'public_dispatch','quantity':1000000},{'action':'public_freight_budget','budget':999999}):
            status,_,_=self.call('/api/command',data);self.assertEqual(status,400);self.assertEqual(before,self.state())
        state=self.command(action='step',days=30)
        self.assertEqual(state['ministries']['ALBA_SOUTH']['stocks']['FLOUR'],200000)
        self.assertEqual(state['treasury']['ALBA']['freight_paid'],2)
        self.assertEqual(state['market']['cash'],before['market']['cash'])
