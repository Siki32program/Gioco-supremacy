import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler


class PremierCycleWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start()
        cls.server=DiagnosticServer(('127.0.0.1',0),'diagnostic-prime-minister.json')
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start();cls.base=f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()

    def nominate(self,candidate='LUCIA_FERRI'):
        status,raw,_=self.call('/api/prime-minister-preview',{'candidate_id':candidate});self.assertEqual(status,200)
        return self.command(action='appoint_prime_minister',candidate_id=candidate,preview_basis=json.loads(raw)['basis'])

    def preview(self,action,candidate=None):
        status,raw,_=self.call('/api/premier-change-preview',{'action':action,'candidate_id':candidate});self.assertEqual(status,200,raw);return json.loads(raw)

    def test_dismiss_reappoint_replace_save_and_report_without_other_changes(self):
        before=self.nominate();p=self.preview('dismiss');self.assertEqual(self.state(),before)
        after=self.command(action='change_prime_minister',change='dismiss',candidate_id=None,preview_basis=p['basis'])
        for key in before:
            if key!='prime_minister':self.assertEqual(before[key],after[key])
        self.assertIsNone(after['prime_minister']['holders']['ALBA'])
        self.nominate('ELENA_RIVA');p=self.preview('replace','PAOLO_LAGO')
        after=self.command(action='change_prime_minister',change='replace',candidate_id='PAOLO_LAGO',preview_basis=p['basis'])
        self.assertEqual(after['prime_minister']['holders']['ALBA'],'PAOLO_LAGO')
        self.assertEqual([e['action'] for e in after['prime_minister']['history']],['appoint','dismiss','appoint','replace'])
        status,raw,_=self.call('/api/government');self.assertEqual(status,200)
        self.assertEqual(json.loads(raw)['government']['countries']['ALBA']['history'][-1]['action'],'replace')
        status,save,_=self.call('/api/export');self.assertEqual(status,200)
        self.command(action='reset');status,raw,_=self.call('/api/import',json.loads(save));self.assertEqual(status,200);self.assertEqual(json.loads(raw),after)

    def test_stale_or_changed_action_and_duplicate_dismissal_are_atomic(self):
        self.nominate();p=self.preview('dismiss');before=self.command(action='step',days=1)
        body={'action':'change_prime_minister','change':'dismiss','candidate_id':None,'preview_basis':p['basis']}
        self.assertEqual(self.call('/api/command',body)[0],400);self.assertEqual(self.state(),before)
        p=self.preview('dismiss')
        self.assertEqual(self.call('/api/command',{'action':'change_prime_minister','change':'replace','candidate_id':'ELENA_RIVA','preview_basis':p['basis']})[0],400)
        self.assertEqual(self.state(),before)
        body['preview_basis']=p['basis'];self.assertEqual(self.call('/api/command',body)[0],200);after=self.state()
        self.assertEqual(self.call('/api/command',body)[0],400);self.assertEqual(self.state(),after)

    def test_strict_request_no_foreign_or_confidence_override_and_same_origin(self):
        before=self.nominate()
        for body in ({'action':'dismiss','candidate_id':'ELENA_RIVA'},{'action':'replace','candidate_id':'IRIS_NEVE'},
                     {'action':'replace','candidate_id':False},{'action':'appoint','candidate_id':'ELENA_RIVA'},
                     {'action':'dismiss','candidate_id':None,'country_id':'BRUMA'},
                     {'action':'dismiss','candidate_id':None,'confidence':False}):
            self.assertEqual(self.call('/api/premier-change-preview',body)[0],400);self.assertEqual(self.state(),before)
        self.assertEqual(self.call('/api/premier-change-preview',{'action':'dismiss','candidate_id':None},headers={'X-Regno-Client':'wrong'})[0],403)
        self.assertEqual(self.state(),before)

    def test_direct_replacement_keeps_ministers_decisions_and_full_cash(self):
        self.nominate();before=self.command(action='step',days=8);p=self.preview('replace','ELENA_RIVA')
        after=self.command(action='change_prime_minister',change='replace',candidate_id='ELENA_RIVA',preview_basis=p['basis'])
        for key in before:
            if key!='prime_minister':self.assertEqual(before[key],after[key])
        self.assertEqual(after['politics']['countries']['ALBA']['capital'],100)
        self.assertEqual(after['prime_minister']['holders']['BRUMA'],'IRIS_NEVE')
