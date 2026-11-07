import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler


class PrimeMinisterWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start()
        cls.server=DiagnosticServer(('127.0.0.1',0),'diagnostic-prime-minister.json')
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
        cls.base=f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()

    def preview(self):
        status,raw,_=self.call('/api/prime-minister-preview',{'candidate_id':'LUCIA_FERRI'});self.assertEqual(status,200,raw)
        return json.loads(raw)

    def test_preview_appointment_readonly_report_checkpoint_and_reset(self):
        before=self.command(action='step',days=7);p=self.preview()
        self.assertEqual(self.state(),before);self.assertEqual(p['capital_cost'],0)
        self.assertEqual(p['government']['countries']['ALBA']['holder'],'LUCIA_FERRI')
        after=self.command(action='appoint_prime_minister',candidate_id='LUCIA_FERRI',preview_basis=p['basis'])
        for k in before:
            if k!='prime_minister':self.assertEqual(after[k],before[k])
        status,raw,_=self.call('/api/government');self.assertEqual(status,200)
        self.assertEqual(json.loads(raw)['government']['countries']['ALBA']['holder'],'LUCIA_FERRI');self.assertEqual(self.state(),after)
        status,save,_=self.call('/api/export');self.assertEqual(status,200)
        self.command(action='reset');status,raw,_=self.call('/api/import',json.loads(save));self.assertEqual(status,200);self.assertEqual(json.loads(raw),after)
        reset=self.command(action='reset');self.assertIsNone(reset['prime_minister']['holders']['ALBA'])
        self.assertEqual(reset['prime_minister']['holders']['BRUMA'],'IRIS_NEVE')

    def test_concurrent_change_or_different_candidate_fails_without_appointment(self):
        p=self.preview();before=self.command(action='step',days=1)
        def apply(candidate,basis):return self.call('/api/command',{'action':'appoint_prime_minister','candidate_id':candidate,'preview_basis':basis})
        self.assertEqual(apply('LUCIA_FERRI',p['basis'])[0],400);self.assertEqual(self.state(),before)
        p=self.preview();self.assertEqual(apply('ELENA_RIVA',p['basis'])[0],400);self.assertEqual(self.state(),before)
        self.assertEqual(apply('LUCIA_FERRI',p['basis'])[0],200);after=self.state()
        self.assertEqual(apply('LUCIA_FERRI',p['basis'])[0],400);self.assertEqual(self.state(),after)
        self.assertEqual(apply('ELENA_RIVA',p['basis'])[0],400);self.assertEqual(self.state(),after)

    def test_fields_types_foreign_country_and_origin_strict(self):
        before=self.state()
        for body in ({'candidate_id':False},{'candidate_id':[]},{'candidate_id':'IRIS_NEVE'},{'candidate_id':'UNKNOWN'},
                     {'candidate_id':'LUCIA_FERRI','country_id':'BRUMA'},{'candidate_id':'LUCIA_FERRI','confidence':True}):
            status,_,_=self.call('/api/prime-minister-preview',body);self.assertEqual(status,400);self.assertEqual(self.state(),before)
        status,_,_=self.call('/api/command',{'action':'appoint_prime_minister','candidate_id':'LUCIA_FERRI'})
        self.assertEqual(status,400);self.assertEqual(self.state(),before)
        status,_,_=self.call('/api/prime-minister-preview',{'candidate_id':'LUCIA_FERRI'},headers={'X-Regno-Client':'wrong'})
        self.assertEqual(status,403);self.assertEqual(self.state(),before)

    def test_filled_reference_office_is_readonly_not_silently_replaceable(self):
        before=self.state();self.assertEqual(before['prime_minister']['holders']['BRUMA'],'IRIS_NEVE')
        status,raw,_=self.call('/api/government');self.assertEqual(status,200)
        report=json.loads(raw)['government'];self.assertEqual(report['countries']['BRUMA']['title'],'Capo del governo')
        self.assertEqual(report['countries']['BRUMA']['portfolios'],{})
        self.assertEqual(report['countries']['ALBA']['portfolios']['ALBA_SUPPLY']['holder'],'ELENA_RIVA')
        self.assertEqual(self.state(),before)
