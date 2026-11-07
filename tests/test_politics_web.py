import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler


class MinisterialWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start()
        cls.server=DiagnosticServer(('127.0.0.1',0),'diagnostic-ministerial-decisions.json')
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
        cls.base=f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()

    def preview(self,id):
        status,raw,_=self.call('/api/minister-preview',{'decision_id':id});self.assertEqual(status,200,raw)
        return json.loads(raw)

    def test_review_preview_cancel_funds_unchanged_save_and_reset(self):
        self.assertEqual(self.state()['scenario']['schema_version'],15)
        before=self.command(action='step',days=2);p=self.preview(1)
        self.assertEqual(p['state'],before);self.assertEqual(self.state(),before)
        self.assertEqual(p['cost'],10);self.assertEqual(p['capital_after'],90)
        after=self.command(action='cancel_minister_decision',decision_id=1,preview_basis=p['basis'])
        self.assertEqual(after['treasury'],before['treasury']);self.assertEqual(after['public_freight'],before['public_freight'])
        self.assertEqual(after['politics']['countries']['ALBA']['capital'],90)
        status,save,_=self.call('/api/export');self.assertEqual(status,200)
        delivered=self.command(action='step',days=2);self.assertEqual(delivered['public_freight']['orders'][0]['status'],'delivered')
        status,raw,_=self.call('/api/import',json.loads(save));self.assertEqual(status,200);self.assertEqual(json.loads(raw),after)
        reset=self.command(action='reset');self.assertEqual(reset['politics']['history'],[])
        self.assertEqual(reset['politics']['countries']['ALBA']['capital'],100)

    def test_concurrent_change_different_decision_and_repeat_are_rejected_atomic(self):
        self.command(action='step',days=1);p=self.preview(1)
        before=self.command(action='step',days=1)
        status,_,_=self.call('/api/command',{'action':'cancel_minister_decision','decision_id':1,'preview_basis':p['basis']})
        self.assertEqual(status,400);self.assertEqual(self.state(),before)
        p=self.preview(1)
        status,_,_=self.call('/api/command',{'action':'cancel_minister_decision','decision_id':2,'preview_basis':p['basis']})
        self.assertEqual(status,400);self.assertEqual(self.state(),before)
        after=self.command(action='cancel_minister_decision',decision_id=1,preview_basis=p['basis'])
        status,_,_=self.call('/api/command',{'action':'cancel_minister_decision','decision_id':1,'preview_basis':p['basis']})
        self.assertEqual(status,400);self.assertEqual(self.state(),after)

    def test_strict_ids_fields_and_no_diagnostic_bypass(self):
        before=self.command(action='step',days=1)
        for body in ({'decision_id':True},{'decision_id':1.0},{'decision_id':1,'extra':1},{'decision_id':999}):
            status,_,_=self.call('/api/minister-preview',body);self.assertEqual(status,400);self.assertEqual(self.state(),before)
        for body in ({'action':'cancel_minister_decision','decision_id':1},
                     {'action':'public_controls','changes':[{'kind':'procurement','id':'ALBA_FOOD','enabled':False,'priority':5,'daily_budget':0}]}):
            status,_,_=self.call('/api/command',body);self.assertEqual(status,400);self.assertEqual(self.state(),before)
        status,_,_=self.call('/api/minister-preview',{'decision_id':1},headers={'X-Regno-Client':'wrong'})
        self.assertEqual(status,403);self.assertEqual(self.state(),before)
