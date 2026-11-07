import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler
from tests.test_coalition import PARTIES,TERMS

class CoalitionWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp
    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start();cls.server=DiagnosticServer(('127.0.0.1',0),'diagnostic-coalition.json');cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start();cls.base=f'http://127.0.0.1:{cls.server.server_port}'
    @classmethod
    def tearDownClass(cls):cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()
    def ready(self):
        status,raw,_=self.call('/api/prime-minister-preview',{'candidate_id':'LUCIA_FERRI'});self.assertEqual(status,200)
        return self.command(action='appoint_prime_minister',candidate_id='LUCIA_FERRI',preview_basis=json.loads(raw)['basis'])
    def preview(self):
        status,raw,_=self.call('/api/coalition-preview',{'parties':PARTIES,'terms':TERMS});self.assertEqual(status,200,raw);return json.loads(raw)
    def test_pure_preview_confirmation_report_checkpoint_and_reset(self):
        before=self.ready();p=self.preview();self.assertEqual(self.state(),before)
        self.assertEqual(p['coalition']['countries']['ALBA']['current_support_seats'],65)
        after=self.command(action='propose_coalition',parties=PARTIES,terms=TERMS,preview_basis=p['basis'])
        for key in before:
            if key!='coalition':self.assertEqual(before[key],after[key])
        status,raw,_=self.call('/api/coalition');self.assertEqual(status,200);self.assertEqual(json.loads(raw)['coalition'],p['coalition'])
        status,raw,_=self.call('/api/export');self.assertEqual(status,200);saved=json.loads(raw)
        self.command(action='reset');status,raw,_=self.call('/api/import',saved);self.assertEqual(status,200);self.assertEqual(json.loads(raw),after)
        self.assertEqual(self.command(action='reset')['coalition'],{'next_id':1,'proposals':{},'agreements':{},'monitoring':{}})
    def test_stale_changed_terms_invites_and_duplicate_confirmations_atomic(self):
        self.ready();p=self.preview();before=self.command(action='step',days=1)
        body={'action':'propose_coalition','parties':PARTIES,'terms':TERMS,'preview_basis':p['basis']}
        self.assertEqual(self.call('/api/command',body)[0],400);self.assertEqual(self.state(),before)
        body['preview_basis']=self.preview()['basis']
        self.assertEqual(self.call('/api/command',{**body,'terms':{**TERMS,'LOGISTICS':'LOCAL'}})[0],400)
        self.assertEqual(self.call('/api/command',{**body,'parties':['PATTO_CIVICO']})[0],400);self.assertEqual(self.state(),before)
        self.assertEqual(self.call('/api/command',body)[0],200);after=self.state()
        self.assertEqual(self.call('/api/command',body)[0],400);self.assertEqual(self.state(),after)
    def test_strict_types_fields_and_no_forced_adhesion_foreign_country_or_origin(self):
        before=self.ready()
        for body in ({'parties':PARTIES,'terms':TERMS,'accepted':PARTIES},{'parties':PARTIES,'terms':TERMS,'country_id':'BRUMA'}, {'parties':True,'terms':TERMS},{'parties':PARTIES,'terms':[]},{'parties':['FOREIGN'],'terms':TERMS}):
            self.assertEqual(self.call('/api/coalition-preview',body)[0],400);self.assertEqual(self.state(),before)
        self.assertEqual(self.call('/api/coalition-preview',{'parties':PARTIES,'terms':TERMS},headers={'X-Regno-Client':'wrong'})[0],403);self.assertEqual(self.state(),before)
    def test_replacing_premier_invalidates_preview_and_existing_support_without_touching_records(self):
        self.ready();p=self.preview();self.command(action='propose_coalition',parties=PARTIES,terms=TERMS,preview_basis=p['basis']);p=self.preview()
        status,raw,_=self.call('/api/premier-change-preview',{'action':'replace','candidate_id':'ELENA_RIVA'});self.assertEqual(status,200)
        after=self.command(action='change_prime_minister',change='replace',candidate_id='ELENA_RIVA',preview_basis=json.loads(raw)['basis'])
        self.assertEqual(self.call('/api/command',{'action':'propose_coalition','parties':PARTIES,'terms':TERMS,'preview_basis':p['basis']})[0],400);self.assertEqual(self.state(),after)
        status,raw,_=self.call('/api/coalition');self.assertEqual(status,200);self.assertEqual(json.loads(raw)['coalition']['countries']['ALBA']['current_support_seats'],0)
