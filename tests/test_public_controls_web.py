import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler


class PublicControlsWebTests(unittest.TestCase):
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

    def change(self,kind='procurement',key='ALBA_FOOD',**values):
        return {'kind':kind,'id':key,**self.state()['public_controls'][kind][key],**values}

    def test_draft_preview_apply_checkpoint_reset(self):
        before=self.state();changes=[self.change(daily_budget=34,priority=1)]
        status,raw,_=self.call('/api/public-preview',{'changes':changes});self.assertEqual(status,200)
        data=json.loads(raw);self.assertEqual(data['state'],before)
        self.assertEqual(data['preview']['ministries']['ALBA_FOOD']['spent'],0)
        self.assertEqual(data['controls']['procurement']['ALBA_FOOD']['daily_budget'],34)
        self.assertEqual(self.state(),before)
        applied=self.command(action='public_controls',changes=changes)
        self.assertEqual(applied['scenario'],before['scenario']);self.assertEqual(applied['treasury'],before['treasury'])
        state=self.command(action='step',days=1);self.assertEqual(state['ministries']['ALBA_FOOD']['spent'],0)
        status,save,_=self.call('/api/export');self.assertEqual(status,200)
        reset=self.command(action='reset');self.assertEqual(reset['public_controls']['procurement']['ALBA_FOOD']['daily_budget'],50)
        status,raw,_=self.call('/api/import',json.loads(save));self.assertEqual(status,200);self.assertEqual(json.loads(raw),state)

    def test_rejected_batch_and_preview_are_atomic_strict_same_origin(self):
        before=self.state()
        changes=[self.change(daily_budget=0),self.change('freight','ALBA_FLOUR_SOUTH',daily_budget=11)]
        for path,body in [('/api/command',{'action':'public_controls','changes':changes}),
                          ('/api/public-preview',{'changes':changes}),('/api/public-preview',{'changes':[]}),
                          ('/api/public-preview',{'changes':[self.change()],'extra':1})]:
            status,_,_=self.call(path,body);self.assertEqual(status,400);self.assertEqual(self.state(),before)
        status,_,_=self.call('/api/public-preview',{'changes':[self.change()]},headers={'X-Regno-Client':'wrong'})
        self.assertEqual(status,403);self.assertEqual(self.state(),before)

    def test_disable_does_not_cancel_in_transit_and_no_cash_transfer(self):
        before=self.command(action='step',days=2)
        changes=[self.change('freight','ALBA_FLOUR_SOUTH',enabled=False,daily_budget=0)]
        after=self.command(action='public_controls',changes=changes)
        self.assertEqual(after['treasury'],before['treasury']);self.assertEqual(after['public_freight'],before['public_freight'])
        state=self.command(action='step',days=2)
        self.assertEqual(len(state['public_freight']['orders']),1)
        self.assertEqual(state['public_freight']['orders'][0]['status'],'delivered')
        self.assertEqual(state['ministries']['ALBA_SOUTH']['stocks']['FLOUR'],100000)

    def test_preview_basis_refuses_concurrent_change_and_mismatched_draft(self):
        changes=[self.change(daily_budget=34)]
        status,raw,_=self.call('/api/public-preview',{'changes':changes});self.assertEqual(status,200)
        basis=json.loads(raw)['basis']
        before=self.command(action='step',days=1)
        status,_,_=self.call('/api/command',{'action':'public_controls','changes':changes,'preview_basis':basis})
        self.assertEqual(status,400);self.assertEqual(self.state(),before)
        status,raw,_=self.call('/api/public-preview',{'changes':changes});self.assertEqual(status,200)
        basis=json.loads(raw)['basis']
        status,_,_=self.call('/api/command',{'action':'public_controls','changes':[self.change(daily_budget=35)],'preview_basis':basis})
        self.assertEqual(status,400);self.assertEqual(self.state(),before)
        applied=self.command(action='public_controls',changes=changes,preview_basis=basis)
        self.assertEqual(applied['public_controls']['procurement']['ALBA_FOOD']['daily_budget'],34)
