import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler


class CabinetWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start()
        cls.server=DiagnosticServer(('127.0.0.1',0),'diagnostic-cabinet-appointments.json')
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
        cls.base=f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()

    def preview(self,candidate='LUCIA_FERRI'):
        status,raw,_=self.call('/api/appointment-preview',{'portfolio_id':'ALBA_SUPPLY','candidate_id':candidate})
        self.assertEqual(status,200,raw);return json.loads(raw)

    def test_pure_preview_free_appointment_no_policy_rollback_checkpoint_reset(self):
        before=self.command(action='step',days=8);p=self.preview()
        self.assertEqual(self.state(),before);self.assertEqual(p['capital_cost'],0);self.assertEqual(p['state'],before)
        after=self.command(action='appoint_minister',portfolio_id='ALBA_SUPPLY',candidate_id='LUCIA_FERRI',preview_basis=p['basis'])
        for key in before:
            if key!='cabinet':self.assertEqual(after[key],before[key])
        self.assertEqual(after['cabinet']['holders']['ALBA_SUPPLY'],'LUCIA_FERRI')
        status,raw,_=self.call('/api/export');self.assertEqual(status,200)
        self.command(action='step',days=1)
        status,restored,_=self.call('/api/import',json.loads(raw));self.assertEqual(status,200);self.assertEqual(json.loads(restored),after)
        reset=self.command(action='reset');self.assertEqual(reset['cabinet']['holders']['ALBA_SUPPLY'],'ELENA_RIVA');self.assertEqual(reset['cabinet']['history'],[])

    def test_stale_fingerprint_different_candidate_and_duplicate_rejected(self):
        p=self.preview();before=self.command(action='step',days=1)
        def apply(cid,basis):return self.call('/api/command',{'action':'appoint_minister','portfolio_id':'ALBA_SUPPLY','candidate_id':cid,'preview_basis':basis})
        self.assertEqual(apply('LUCIA_FERRI',p['basis'])[0],400);self.assertEqual(self.state(),before)
        p=self.preview();self.assertEqual(apply('PAOLO_LAGO',p['basis'])[0],400);self.assertEqual(self.state(),before)
        self.assertEqual(apply('LUCIA_FERRI',p['basis'])[0],200);after=self.state()
        self.assertEqual(apply('LUCIA_FERRI',p['basis'])[0],400);self.assertEqual(self.state(),after)

    def test_strict_schema_foreign_candidate_and_origin(self):
        before=self.state()
        for body in ({'portfolio_id':'ALBA_SUPPLY','candidate_id':'IRIS_NEVE'},
                     {'portfolio_id':'ALBA_SUPPLY','candidate_id':[]},
                     {'portfolio_id':True,'candidate_id':'LUCIA_FERRI'},
                     {'portfolio_id':'ALBA_SUPPLY','candidate_id':'LUCIA_FERRI','extra':0}):
            status,_,_=self.call('/api/appointment-preview',body);self.assertEqual(status,400);self.assertEqual(self.state(),before)
        status,_,_=self.call('/api/command',{'action':'appoint_minister','portfolio_id':'ALBA_SUPPLY','candidate_id':'LUCIA_FERRI'})
        self.assertEqual(status,400);self.assertEqual(self.state(),before)
        status,_,_=self.call('/api/appointment-preview',{'portfolio_id':'ALBA_SUPPLY','candidate_id':'LUCIA_FERRI'},headers={'X-Regno-Client':'wrong'})
        self.assertEqual(status,403);self.assertEqual(self.state(),before)

    def test_future_review_author_without_rewriting_old_decisions_or_cost(self):
        before=self.command(action='step',days=7);p=self.preview()
        event=next(e for e in p['preview']['ministerial_decisions'] if e['minister_id']=='ALBA_SUPPLY')
        self.assertEqual(event['officeholder_id'],'LUCIA_FERRI');self.assertEqual(self.state(),before)
        self.command(action='appoint_minister',portfolio_id='ALBA_SUPPLY',candidate_id='LUCIA_FERRI',preview_basis=p['basis'])
        after=self.command(action='step',days=1)
        events=[e for e in after['politics']['history'] if e['minister_id']=='ALBA_SUPPLY']
        self.assertEqual([e['officeholder_id'] for e in events],['ELENA_RIVA','LUCIA_FERRI'])
        self.assertEqual(after['politics']['countries']['ALBA']['capital'],100)
