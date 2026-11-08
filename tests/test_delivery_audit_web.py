import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler
from engine.delivery_audit import delivery_audit_report

class DeliveryAuditWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp
    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start();cls.server=DiagnosticServer(('127.0.0.1',0),'diagnostic-commitments.json');cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start();cls.base=f'http://127.0.0.1:{cls.server.server_port}'
    @classmethod
    def tearDownClass(cls):cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()
    def test_report_is_pure_matches_engine_and_displays_absence_of_need_not_minister_blame(self):
        before=self.command(action='step',days=7)
        status,raw,_=self.call('/api/delivery-audit');self.assertEqual(status,200);body=json.loads(raw)
        self.assertEqual(body,{'state':before,'delivery_audit':delivery_audit_report(before)})
        self.assertEqual(self.state(),before);self.assertEqual(body['delivery_audit']['plans']['ALBA_FOOD']['deliveries']['ALBA_FLOUR']['totals']['no_need_days'],7)
        self.assertEqual(self.call('/api/delivery-audit',{})[0],404);self.assertEqual(self.state(),before)
    def test_checkpoint_roundtrip_restores_evidence_and_no_override_command(self):
        before=self.command(action='step',days=7);status,raw,_=self.call('/api/export');self.assertEqual(status,200);saved=json.loads(raw)
        for action in ('set_delivery_cause','change_delivery_audit'):
            self.assertEqual(self.call('/api/command',{'action':action,'plan_id':'ALBA_FOOD','cash':99999})[0],400);self.assertEqual(self.state(),before)
        self.command(action='step',days=7);status,raw,_=self.call('/api/import',saved);self.assertEqual(status,200);self.assertEqual(json.loads(raw),before)
    def test_outcome_check_report_contains_only_its_observed_period(self):
        status,raw,_=self.call('/api/prime-minister-preview',{'candidate_id':'LUCIA_FERRI'});self.assertEqual(status,200)
        self.command(action='appoint_prime_minister',candidate_id='LUCIA_FERRI',preview_basis=json.loads(raw)['basis'])
        self.command(action='step',days=3);body={'parties':['LEGA_SOCIALE'],'terms':{'SOCIAL_SUPPORT':'EXTENDED','LOGISTICS':'CONNECTED'}}
        status,raw,_=self.call('/api/coalition-preview',body);self.assertEqual(status,200);self.command(action='propose_coalition',**body,preview_basis=json.loads(raw)['basis'])
        before=self.command(action='step',days=7);status,raw,_=self.call('/api/coalition');self.assertEqual(status,200)
        c=json.loads(raw)['coalition']['countries']['ALBA']['monitoring']['parties']['LEGA_SOCIALE']['checks']['SOCIAL_SUPPORT']
        self.assertEqual((c['explanation']['start_day'],c['explanation']['end_day']),(4,10));self.assertEqual(c['explanation']['deliveries']['ALBA_FLOUR']['totals']['observations'],7)
        self.assertEqual(self.state(),before)
